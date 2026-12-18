"""
Sincroniza los modelos reparados en `Fixed/` hacia `assets/models/original/elementos/`
y reconstruye los personajes (`MrsClausInstance`, `ElfHelperLeft`, `ElfCheererRight`)
dentro de `assets/models/original/escenas/north-pole-finale-scene.glb` conservando
sus posiciones de instancia y poses de saludo con codo curvo.

Uso:
  python3 scripts/sync_fixed_models_and_scenes.py
"""

from __future__ import annotations

import copy
import json
import math
from pathlib import Path
import shutil
import struct

ROOT_DIR = Path(__file__).resolve().parent.parent
FIXED_DIR = ROOT_DIR / "Fixed"
ELEM_DIR = ROOT_DIR / "assets" / "models" / "original" / "elementos"
FINALE_SCENE = ROOT_DIR / "assets" / "models" / "original" / "escenas" / "north-pole-finale-scene.glb"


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


def euler_xyz_to_quat(rx: float, ry: float, rz: float) -> list[float]:
    cx, sx = math.cos(rx / 2.0), math.sin(rx / 2.0)
    cy, sy = math.cos(ry / 2.0), math.sin(ry / 2.0)
    cz, sz = math.cos(rz / 2.0), math.sin(rz / 2.0)
    return [
        round(sx * cy * cz + cx * sy * sz, 6),
        round(cx * sy * cz - sx * cy * sz, 6),
        round(cx * cy * sz + sx * sy * cz, 6),
        round(cx * cy * cz - sx * sy * sz, 6),
    ]


def append_buffer_slice(dst_gltf: dict, dst_bin: bytearray, src_bytes: bytes, target: int | None = None) -> int:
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


def merge_character_into_instance(
    dst_gltf: dict,
    dst_bin: bytearray,
    char_path: Path,
    instance_name: str,
) -> None:
    """Importa toda la escena raíz de `char_path` y la coloca como único hijo de `instance_name`."""
    src_gltf, src_bin = read_glb(char_path)

    # 1. BufferViews
    bv_map: dict[int, int] = {}
    for i, bv in enumerate(src_gltf.get("bufferViews", [])):
        start = bv.get("byteOffset", 0)
        length = bv["byteLength"]
        raw_slice = bytes(src_bin[start : start + length])
        new_bv = append_buffer_slice(dst_gltf, dst_bin, raw_slice, bv.get("target"))
        if "byteStride" in bv:
            dst_gltf["bufferViews"][new_bv]["byteStride"] = bv["byteStride"]
        bv_map[i] = new_bv

    # 2. Accessors
    acc_map: dict[int, int] = {}
    dst_accs = dst_gltf.setdefault("accessors", [])
    for i, acc in enumerate(src_gltf.get("accessors", [])):
        new_acc = copy.deepcopy(acc)
        if "bufferView" in new_acc:
            new_acc["bufferView"] = bv_map[new_acc["bufferView"]]
        acc_map[i] = len(dst_accs)
        dst_accs.append(new_acc)

    # 3. Images, Samplers, Textures, Materials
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

    # 4. Meshes
    mesh_map: dict[int, int] = {}
    dst_meshes = dst_gltf.setdefault("meshes", [])
    for i, mesh in enumerate(src_gltf.get("meshes", [])):
        new_mesh = copy.deepcopy(mesh)
        for prim in new_mesh.get("primitives", []):
            if "material" in prim:
                prim["material"] = mat_map[prim["material"]]
            if "indices" in prim:
                prim["indices"] = acc_map[prim["indices"]]
            for attr_k, attr_v in list(prim.get("attributes", {}).items()):
                prim["attributes"][attr_k] = acc_map[attr_v]
        mesh_map[i] = len(dst_meshes)
        dst_meshes.append(new_mesh)

    # 5. Nodes (copiar todos los nodos del personaje)
    src_nodes = src_gltf["nodes"]
    dst_nodes = dst_gltf["nodes"]
    node_map: dict[int, int] = {}
    for i, n in enumerate(src_nodes):
        new_n = copy.deepcopy(n)
        if "mesh" in new_n:
            new_n["mesh"] = mesh_map[new_n["mesh"]]
        node_map[i] = len(dst_nodes)
        dst_nodes.append(new_n)

    for src_i, dst_i in node_map.items():
        n = dst_nodes[dst_i]
        if "children" in n:
            n["children"] = [node_map[c] for c in n["children"] if c in node_map]

    # 6. Skins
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

    # 7. Reemplazar los hijos del nodo instancia en la escena
    scene_roots = [node_map[r] for r in src_gltf["scenes"][0]["nodes"]]
    inst_idx = next(i for i, n in enumerate(dst_nodes) if n.get("name") == instance_name)
    dst_nodes[inst_idx]["children"] = scene_roots


def collect_descendants(nodes: list[dict], root_idx: int) -> list[int]:
    res: list[int] = []
    stack = [root_idx]
    while stack:
        cur = stack.pop(0)
        res.append(cur)
        for c in nodes[cur].get("children", []):
            stack.append(c)
    return res


def get_char_arm_map(nodes: list[dict], char_root_idx: int, side: str) -> dict[str, int]:
    res: dict[str, int] = {}
    for idx in collect_descendants(nodes, char_root_idx):
        nm = nodes[idx].get("name", "")
        for key in ("Arm", "Elbow1", "Elbow2", "Forearm", "Hand"):
            if nm == f"{side}{key}":
                res[key] = idx
    return res


def apply_finale_poses(gltf: dict) -> None:
    nodes = gltf["nodes"]
    by_name_idx = {n.get("name"): i for i, n in enumerate(nodes) if n.get("name")}

    def pose_char(
        inst_name: str,
        wave_side: str,
        rest_side: str,
        wave_arm_euler: tuple[float, float, float],
        wave_bend_each: tuple[float, float, float],
        rest_arm_euler: tuple[float, float, float],
        rest_bend_each: tuple[float, float, float],
    ) -> None:
        inst_idx = by_name_idx[inst_name]
        w_map = get_char_arm_map(nodes, inst_idx, wave_side)
        r_map = get_char_arm_map(nodes, inst_idx, rest_side)

        if "Arm" in w_map:
            nodes[w_map["Arm"]]["rotation"] = euler_xyz_to_quat(*wave_arm_euler)
        for jkey in ("Elbow1", "Elbow2", "Forearm"):
            if jkey in w_map:
                nodes[w_map[jkey]]["rotation"] = euler_xyz_to_quat(*wave_bend_each)
        if "Hand" in w_map:
            nodes[w_map["Hand"]]["rotation"] = [0.0, 1.0, 0.0, 0.0]

        if "Arm" in r_map:
            nodes[r_map["Arm"]]["rotation"] = euler_xyz_to_quat(*rest_arm_euler)
        for jkey in ("Elbow1", "Elbow2", "Forearm"):
            if jkey in r_map:
                nodes[r_map[jkey]]["rotation"] = euler_xyz_to_quat(*rest_bend_each)
        if "Hand" in r_map:
            nodes[r_map["Hand"]].pop("rotation", None)

    pose_char("SantaInSleigh", "Right", "Left", (-0.15, 0.0, 0.85), (-0.08, 0.0, 0.56), (-0.32, 0.08, -0.34), (-0.12, 0.0, 0.0))
    pose_char("MrsClausInstance", "Right", "Left", (-0.15, 0.0, 0.85), (-0.08, 0.0, 0.56), (0.04, 0.0, -0.22), (-0.08, 0.0, 0.0))
    pose_char("ElfHelperLeft", "Left", "Right", (-0.15, 0.0, -0.76), (-0.08, 0.0, -0.58), (0.04, 0.0, 0.16), (-0.07, 0.0, 0.0))
    pose_char("ElfCheererRight", "Right", "Left", (-0.15, 0.0, 0.76), (-0.08, 0.0, 0.58), (0.04, 0.0, -0.16), (-0.07, 0.0, 0.0))


def main() -> None:
    copies = [
        ("mrs-claus-fixed.glb", "mrs-claus.glb"),
        ("christmas-elf-fixed.glb", "christmas-elf.glb"),
        ("christmas-fairy-fixed.glb", "christmas-fairy.glb"),
    ]
    for src_name, dst_name in copies:
        src = FIXED_DIR / src_name
        dst = ELEM_DIR / dst_name
        shutil.copy2(src, dst)
        print(f"[COPY] {src.name} -> {dst.relative_to(ROOT_DIR)}")

    gltf, bin_data = read_glb(FINALE_SCENE)
    merge_character_into_instance(gltf, bin_data, ELEM_DIR / "mrs-claus.glb", "MrsClausInstance")
    merge_character_into_instance(gltf, bin_data, ELEM_DIR / "christmas-elf.glb", "ElfHelperLeft")
    merge_character_into_instance(gltf, bin_data, ELEM_DIR / "christmas-elf.glb", "ElfCheererRight")
    apply_finale_poses(gltf)

    if gltf.get("buffers"):
        rem = len(bin_data) % 4
        if rem:
            bin_data.extend(b"\x00" * (4 - rem))
        gltf["buffers"][0]["byteLength"] = len(bin_data)

    write_glb(FINALE_SCENE, gltf, bin_data)
    print(f"[OK] {FINALE_SCENE.relative_to(ROOT_DIR)} reconstruida con modelos Fixed")


if __name__ == "__main__":
    main()
