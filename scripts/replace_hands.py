"""
Sustituye las manos primitivas de Santa, la Señora Claus y el Duende por los modelos
anatómicos realistas con skinning y textura PBR de `hands/`.

Aplica el reemplazo tanto en los elementos individuales:
  - assets/models/original/elementos/santa-claus.glb
  - assets/models/original/elementos/mrs-claus.glb
  - assets/models/original/elementos/christmas-elf.glb

como en las escenas compuestas:
  - assets/models/original/escenas/santa-scene-waiting.glb
  - assets/models/original/escenas/santa-scene-writing.glb
  - assets/models/original/escenas/north-pole-finale-scene.glb

Uso:
  python3 scripts/replace_hands.py
"""

from __future__ import annotations

import copy
import json
import math
from pathlib import Path
import struct

ROOT_DIR = Path(__file__).resolve().parent.parent
HANDS_DIR = ROOT_DIR / "hands"
ORIG_DIR = ROOT_DIR / "assets" / "models" / "original"

OLD_HAND_PREFIXES = (
    "LeftPalm",
    "LeftThumb",
    "LeftIndexFinger",
    "LeftMiddleFinger",
    "LeftRingFinger",
    "LeftPinkyFinger",
    "RightPalm",
    "RightThumb",
    "RightIndexFinger",
    "RightMiddleFinger",
    "RightRingFinger",
    "RightPinkyFinger",
)

# Nota de orientación del esqueleto de los personajes:
#   Los personajes miran hacia +Z.
#   `LeftArm` está en -X (lado derecho anatómico del personaje) -> usa mano derecha (`*-right.glb`).
#   `RightArm` está en +X (lado izquierdo anatómico del personaje) -> usa mano izquierda (`*-left.glb`).
#   Al rotar 180° en Z (quat [0, 0, 1, 0]), +Y pasa a -Y (hacia abajo), el pulgar queda medial
#   hacia el torso y la palma (-Z) queda mirando hacia atrás / abajo al extender el brazo.
CHARACTER_HAND_SPECS = {
    "SantaRoot": {
        "LeftHand": {"file": "human-hand-male-right.glb", "scale": 0.56, "side": "Left"},
        "RightHand": {"file": "human-hand-male-left.glb", "scale": 0.56, "side": "Right"},
    },
    "MrsClausRoot": {
        "LeftHand": {"file": "human-hand-female.glb", "scale": 0.46, "side": "Left"},
        "RightHand": {"file": "human-hand-female-left.glb", "scale": 0.46, "side": "Right"},
    },
    "ElfRoot": {
        "LeftHand": {"file": "human-hand-child-right.glb", "scale": 0.58, "side": "Left"},
        "RightHand": {"file": "human-hand-child-left.glb", "scale": 0.58, "side": "Right"},
    },
}


def pad4(buf: bytearray, pad_byte: bytes) -> bytes:
    rem = len(buf) % 4
    if rem:
        buf.extend(pad_byte * (4 - rem))
    return bytes(buf)


def read_glb(path: Path) -> tuple[dict, bytearray]:
    raw = path.read_bytes()
    magic, version, _total = struct.unpack_from("<III", raw, 0)
    if magic != 0x46546C67 or version != 2:
        raise ValueError(f"Cabecera GLB inválida en {path}")
    json_len, json_type = struct.unpack_from("<II", raw, 12)
    if json_type != 0x4E4F534A:
        raise ValueError(f"Chunk JSON inválido en {path}")
    gltf = json.loads(raw[20 : 20 + json_len].decode("utf-8"))
    bin_off = 20 + json_len
    bin_len, bin_type = struct.unpack_from("<II", raw, bin_off)
    if bin_type != 0x004E4942:
        raise ValueError(f"Chunk BIN inválido en {path}")
    bin_data = bytearray(raw[bin_off + 8 : bin_off + 8 + bin_len])
    return gltf, bin_data


def write_glb(path: Path, gltf: dict, bin_data: bytearray) -> None:
    json_bytes = pad4(bytearray(json.dumps(gltf, separators=(",", ":")).encode("utf-8")), b" ")
    bin_bytes = pad4(bytearray(bin_data), b"\x00")
    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_bytes)
    out = bytearray()
    out.extend(struct.pack("<III", 0x46546C67, 2, total_len))
    out.extend(struct.pack("<II", len(json_bytes), 0x4E4F534A))
    out.extend(json_bytes)
    out.extend(struct.pack("<II", len(bin_bytes), 0x004E4942))
    out.extend(bin_bytes)
    path.write_bytes(bytes(out))


def append_buffer_slice(dst_gltf: dict, dst_bin: bytearray, src_bytes: bytes, target: int | None = None) -> int:
    # Alinear a 4 bytes
    rem = len(dst_bin) % 4
    if rem:
        dst_bin.extend(b"\x00" * (4 - rem))
    offset = len(dst_bin)
    dst_bin.extend(src_bytes)
    bv = {"buffer": 0, "byteOffset": offset, "byteLength": len(src_bytes)}
    if target is not None:
        bv["target"] = target
    bvs = dst_gltf.setdefault("bufferViews", [])
    idx = len(bvs)
    bvs.append(bv)
    return idx


def merge_hand_into_gltf(
    dst_gltf: dict,
    dst_bin: bytearray,
    hand_path: Path,
    side: str,
    scale: float,
    hand_node_idx: int,
    curl_for_writing: bool = False,
) -> None:
    src_gltf, src_bin = read_glb(hand_path)

    # 1. Copiar bufferViews necesarios del archivo de mano
    bv_map: dict[int, int] = {}
    for i, bv in enumerate(src_gltf.get("bufferViews", [])):
        start = bv.get("byteOffset", 0)
        length = bv["byteLength"]
        raw_slice = bytes(src_bin[start : start + length])
        new_bv_idx = append_buffer_slice(dst_gltf, dst_bin, raw_slice, bv.get("target"))
        if "byteStride" in bv:
            dst_gltf["bufferViews"][new_bv_idx]["byteStride"] = bv["byteStride"]
        bv_map[i] = new_bv_idx

    # 2. Copiar accessors
    acc_map: dict[int, int] = {}
    dst_accs = dst_gltf.setdefault("accessors", [])
    for i, acc in enumerate(src_gltf.get("accessors", [])):
        new_acc = copy.deepcopy(acc)
        if "bufferView" in new_acc:
            new_acc["bufferView"] = bv_map[new_acc["bufferView"]]
        acc_map[i] = len(dst_accs)
        dst_accs.append(new_acc)

    # 3. Copiar images, samplers, textures, materials
    img_map: dict[int, int] = {}
    dst_imgs = dst_gltf.setdefault("images", [])
    for i, img in enumerate(src_gltf.get("images", [])):
        new_img = copy.deepcopy(img)
        if "bufferView" in new_img:
            new_img["bufferView"] = bv_map[new_img["bufferView"]]
        img_map[i] = len(dst_imgs)
        dst_imgs.append(new_img)

    samp_map: dict[int, int] = {}
    dst_samps = dst_gltf.setdefault("samplers", [])
    for i, samp in enumerate(src_gltf.get("samplers", [])):
        samp_map[i] = len(dst_samps)
        dst_samps.append(copy.deepcopy(samp))

    tex_map: dict[int, int] = {}
    dst_texs = dst_gltf.setdefault("textures", [])
    for i, tex in enumerate(src_gltf.get("textures", [])):
        new_tex = copy.deepcopy(tex)
        if "source" in new_tex:
            new_tex["source"] = img_map[new_tex["source"]]
        if "sampler" in new_tex:
            new_tex["sampler"] = samp_map[new_tex["sampler"]]
        tex_map[i] = len(dst_texs)
        dst_texs.append(new_tex)

    def remap_tex_refs(obj: object) -> None:
        if isinstance(obj, dict):
            for k, v in obj.items():
                if k == "index" and isinstance(v, int) and "texCoord" in obj or k == "index" and isinstance(v, int):
                    pass
                if isinstance(v, (dict, list)):
                    remap_tex_refs(v)
        elif isinstance(obj, list):
            for item in obj:
                remap_tex_refs(item)

    mat_map: dict[int, int] = {}
    dst_mats = dst_gltf.setdefault("materials", [])
    for i, mat in enumerate(src_gltf.get("materials", [])):
        new_mat = copy.deepcopy(mat)
        for tex_key in ("normalTexture", "occlusionTexture", "emissiveTexture"):
            if tex_key in new_mat and "index" in new_mat[tex_key]:
                new_mat[tex_key]["index"] = tex_map[new_mat[tex_key]["index"]]
        pbr = new_mat.get("pbrMetallicRoughness", {})
        for tex_key in ("baseColorTexture", "metallicRoughnessTexture"):
            if tex_key in pbr and "index" in pbr[tex_key]:
                pbr[tex_key]["index"] = tex_map[pbr[tex_key]["index"]]
        mat_map[i] = len(dst_mats)
        dst_mats.append(new_mat)

    # 4. Copiar meshes
    mesh_map: dict[int, int] = {}
    dst_meshes = dst_gltf.setdefault("meshes", [])
    for i, mesh in enumerate(src_gltf.get("meshes", [])):
        new_mesh = copy.deepcopy(mesh)
        new_mesh["name"] = f"{side}_{mesh.get('name', f'HandMesh_{i}')}"
        for prim in new_mesh.get("primitives", []):
            if "material" in prim:
                prim["material"] = mat_map[prim["material"]]
            if "indices" in prim:
                prim["indices"] = acc_map[prim["indices"]]
            for attr_k, attr_v in list(prim.get("attributes", {}).items()):
                prim["attributes"][attr_k] = acc_map[attr_v]
        mesh_map[i] = len(dst_meshes)
        dst_meshes.append(new_mesh)

    # 5. Copiar nodos de la mano (saltando el nodo raíz envolvente y montando sus hijos en HandMount)
    src_nodes = src_gltf["nodes"]
    dst_nodes = dst_gltf["nodes"]

    # Encontrar raíz del GLB de mano y la altura Y de Wrist
    src_children_set = {c for n in src_nodes for c in n.get("children", [])}
    src_roots = [i for i in range(len(src_nodes)) if i not in src_children_set]
    if len(src_roots) != 1:
        raise ValueError(f"Se esperaba 1 raíz en {hand_path}, encontradas {len(src_roots)}")
    src_root_idx = src_roots[0]

    wrist_y = 0.118
    for n in src_nodes:
        if n.get("name") == "Wrist":
            wrist_y = n.get("translation", [0.0, 0.118, 0.0])[1]
            break

    # Copiar todos los nodos excepto src_root_idx (o copiar todos y montar los hijos de src_root_idx)
    node_map: dict[int, int] = {}
    for i, n in enumerate(src_nodes):
        if i == src_root_idx:
            continue
        new_n = copy.deepcopy(n)
        orig_name = new_n.get("name", f"Node_{i}")
        new_n["name"] = f"{side}_{orig_name}"
        if "mesh" in new_n:
            new_n["mesh"] = mesh_map[new_n["mesh"]]
        node_map[i] = len(dst_nodes)
        dst_nodes.append(new_n)

    # Remapear children y skins
    for src_i, dst_i in node_map.items():
        n = dst_nodes[dst_i]
        if "children" in n:
            n["children"] = [node_map[c] for c in n["children"] if c in node_map]

    # Posar dedos suavemente si es la escena estática de escritura
    if curl_for_writing and side == "Left":
        # Mano derecha (-X) sujetando la pluma: flexión natural hacia -Z local
        curl_map = {
            f"{side}_Thumb_MCP": -0.38,
            f"{side}_Thumb_IP": -0.32,
            f"{side}_Index_MCP": -0.42,
            f"{side}_Index_PIP": -0.55,
            f"{side}_Index_DIP": -0.28,
            f"{side}_Middle_MCP": -0.48,
            f"{side}_Middle_PIP": -0.60,
            f"{side}_Middle_DIP": -0.32,
            f"{side}_Ring_MCP": -0.68,
            f"{side}_Ring_PIP": -0.85,
            f"{side}_Ring_DIP": -0.45,
            f"{side}_Pinky_MCP": -0.72,
            f"{side}_Pinky_PIP": -0.88,
            f"{side}_Pinky_DIP": -0.45,
        }
        for dst_i in node_map.values():
            nm = dst_nodes[dst_i].get("name", "")
            if nm in curl_map:
                ang = curl_map[nm]
                dst_nodes[dst_i]["rotation"] = [math.sin(ang / 2.0), 0.0, 0.0, math.cos(ang / 2.0)]

    skin_map: dict[int, int] = {}
    dst_skins = dst_gltf.setdefault("skins", [])
    for i, sk in enumerate(src_gltf.get("skins", [])):
        new_sk = copy.deepcopy(sk)
        if "inverseBindMatrices" in new_sk:
            new_sk["inverseBindMatrices"] = acc_map[new_sk["inverseBindMatrices"]]
        if "skeleton" in new_sk:
            new_sk["skeleton"] = node_map[new_sk["skeleton"]]
        new_sk["joints"] = [node_map[j] for j in new_sk["joints"]]
        skin_map[i] = len(dst_skins)
        dst_skins.append(new_sk)

    for src_i, dst_i in node_map.items():
        n = dst_nodes[dst_i]
        if "skin" in n:
            n["skin"] = skin_map[n["skin"]]

    # Crear nodo HandMount que alinea Wrist a (0,0,0) de LeftHand/RightHand, rota 180° en Z y escala
    mount_children = [node_map[c] for c in src_nodes[src_root_idx].get("children", []) if c in node_map]
    mount_node = {
        "name": f"{side}RealisticHandMount",
        "translation": [0.0, round(scale * wrist_y, 6), 0.0],
        "rotation": [0.0, 0.0, 1.0, 0.0],
        "scale": [scale, scale, scale],
        "children": mount_children,
    }
    mount_idx = len(dst_nodes)
    dst_nodes.append(mount_node)

    # Limpiar hijos antiguos de mano en hand_node_idx (conservando otros adjuntos como la pluma)
    hand_node = dst_nodes[hand_node_idx]
    kept_children = []
    for c_idx in hand_node.get("children", []):
        cname = dst_nodes[c_idx].get("name", "")
        if cname.startswith(OLD_HAND_PREFIXES) or cname.endswith("RealisticHandMount"):
            continue
        kept_children.append(c_idx)
    kept_children.append(mount_idx)
    hand_node["children"] = kept_children


def find_descendant_hands(nodes: list[dict], root_idx: int) -> dict[str, int]:
    found: dict[str, int] = {}
    stack = [root_idx]
    while stack:
        cur = stack.pop()
        nm = nodes[cur].get("name", "")
        if nm in ("LeftHand", "RightHand"):
            found[nm] = cur
        for c in nodes[cur].get("children", []):
            stack.append(c)
    return found


def process_glb(glb_path: Path) -> None:
    gltf, bin_data = read_glb(glb_path)
    nodes = gltf.get("nodes", [])

    # Detectar si ya tiene RealisticHandMount para evitar duplicar trabajo si se re-ejecuta
    already = any("RealisticHandMount" in (n.get("name") or "") for n in nodes)
    if already:
        print(f"[SKIP] {glb_path.relative_to(ROOT_DIR)} ya contiene RealisticHandMount")
        return

    is_writing_scene = glb_path.name == "santa-scene-writing.glb"
    replaced_count = 0

    for idx, node in enumerate(nodes):
        root_name = node.get("name", "")
        if root_name not in CHARACTER_HAND_SPECS:
            continue
        specs = CHARACTER_HAND_SPECS[root_name]
        hand_nodes = find_descendant_hands(nodes, idx)
        for hand_key, spec in specs.items():
            if hand_key not in hand_nodes:
                print(f"  [WARN] {root_name} en {glb_path.name} no tiene {hand_key}")
                continue
            hand_path = HANDS_DIR / spec["file"]
            merge_hand_into_gltf(
                gltf,
                bin_data,
                hand_path=hand_path,
                side=spec["side"],
                scale=spec["scale"],
                hand_node_idx=hand_nodes[hand_key],
                curl_for_writing=is_writing_scene and root_name == "SantaRoot",
            )
            replaced_count += 1

    # Actualizar byteLength del buffer 0
    if gltf.get("buffers"):
        rem = len(bin_data) % 4
        if rem:
            bin_data.extend(b"\x00" * (4 - rem))
        gltf["buffers"][0]["byteLength"] = len(bin_data)

    write_glb(glb_path, gltf, bin_data)
    print(f"[OK] {glb_path.relative_to(ROOT_DIR)}: {replaced_count} manos reemplazadas")


def main() -> None:
    targets = [
        ORIG_DIR / "elementos" / "santa-claus.glb",
        ORIG_DIR / "elementos" / "mrs-claus.glb",
        ORIG_DIR / "elementos" / "christmas-elf.glb",
        ORIG_DIR / "escenas" / "santa-scene-waiting.glb",
        ORIG_DIR / "escenas" / "santa-scene-writing.glb",
        ORIG_DIR / "escenas" / "north-pole-finale-scene.glb",
    ]
    for target in targets:
        process_glb(target)


if __name__ == "__main__":
    main()
