"""
Agrega articulación real de codo (`LeftForearm` / `RightForearm`) mediante skinning de 2 huesos
(`*Arm` + `*Forearm`) en `LeftBaseArm`, `LeftSleeve`, `RightBaseArm`, `RightSleeve`,
y traslada `*Cuff` y `*Hand` como hijos del antebrazo.

También actualiza las poses de saludo en `north-pole-finale-scene.glb` para que todos los
personajes flexionen el codo (~85°) con el brazo superior abierto hacia el costado y la palma
hacia el frente, logrando un saludo natural y amigable.

Uso:
  python3 scripts/add_elbow_rig.py
"""

from __future__ import annotations

import json
import math
from pathlib import Path
import struct

ROOT_DIR = Path(__file__).resolve().parent.parent
ORIG_DIR = ROOT_DIR / "assets" / "models" / "original"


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


def append_buffer_view(gltf: dict, bin_data: bytearray, raw_bytes: bytes, target: int | None = None) -> int:
    rem = len(bin_data) % 4
    if rem:
        bin_data.extend(b"\x00" * (4 - rem))
    offset = len(bin_data)
    bin_data.extend(raw_bytes)
    bv = {"buffer": 0, "byteOffset": offset, "byteLength": len(raw_bytes)}
    if target is not None:
        bv["target"] = target
    bvs = gltf.setdefault("bufferViews", [])
    idx = len(bvs)
    bvs.append(bv)
    return idx


def append_accessor(
    gltf: dict,
    bv_idx: int,
    component_type: int,
    acc_type: str,
    count: int,
) -> int:
    accs = gltf.setdefault("accessors", [])
    idx = len(accs)
    accs.append(
        {
            "bufferView": bv_idx,
            "componentType": component_type,
            "count": count,
            "type": acc_type,
        }
    )
    return idx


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
        if nm == f"{side}Arm":
            res["Arm"] = idx
        elif nm == f"{side}BaseArm":
            res["BaseArm"] = idx
        elif nm == f"{side}Sleeve":
            res["Sleeve"] = idx
        elif nm == f"{side}Cuff":
            res["Cuff"] = idx
        elif nm == f"{side}Hand":
            res["Hand"] = idx
        elif nm == f"{side}Forearm":
            res["Forearm"] = idx
    return res


def shift_mesh_positions(gltf: dict, bin_data: bytearray, mesh_idx: int, delta: list[float]) -> None:
    dx, dy, dz = delta
    mesh = gltf["meshes"][mesh_idx]
    accessors = gltf["accessors"]
    buffer_views = gltf["bufferViews"]
    seen: set[int] = set()
    for prim in mesh["primitives"]:
        acc_idx = prim["attributes"]["POSITION"]
        if acc_idx in seen:
            continue
        seen.add(acc_idx)
        acc = accessors[acc_idx]
        bv = buffer_views[acc["bufferView"]]
        stride = bv.get("byteStride") or 12
        base = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
        count = acc["count"]
        mn = [float("inf"), float("inf"), float("inf")]
        mx = [float("-inf"), float("-inf"), float("-inf")]
        for i in range(count):
            off = base + i * stride
            x, y, z = struct.unpack_from("<fff", bin_data, off)
            x += dx
            y += dy
            z += dz
            struct.pack_into("<fff", bin_data, off, x, y, z)
            mn[0], mx[0] = min(mn[0], x), max(mx[0], x)
            mn[1], mx[1] = min(mn[1], y), max(mx[1], y)
            mn[2], mx[2] = min(mn[2], z), max(mx[2], z)
        acc["min"] = [round(v, 6) for v in mn]
        acc["max"] = [round(v, 6) for v in mx]


def skin_arm_mesh(
    gltf: dict,
    bin_data: bytearray,
    mesh_node_idx: int,
    skin_idx: int,
    elbow_y: float,
    band: float,
) -> None:
    nodes = gltf["nodes"]
    mesh_idx = nodes[mesh_node_idx]["mesh"]
    mesh = gltf["meshes"][mesh_idx]
    accessors = gltf["accessors"]
    buffer_views = gltf["bufferViews"]

    for prim in mesh["primitives"]:
        pos_acc = accessors[prim["attributes"]["POSITION"]]
        pos_bv = buffer_views[pos_acc["bufferView"]]
        stride = pos_bv.get("byteStride") or 12
        base = pos_bv.get("byteOffset", 0) + pos_acc.get("byteOffset", 0)
        count = pos_acc["count"]

        joints_buf = bytearray()
        weights_buf = bytearray()
        for i in range(count):
            _x, y, _z = struct.unpack_from("<fff", bin_data, base + i * stride)
            if y >= elbow_y + band:
                w_fore = 0.0
            elif y <= elbow_y - band:
                w_fore = 1.0
            else:
                t = (elbow_y + band - y) / (2.0 * band)
                w_fore = t * t * (3.0 - 2.0 * t)
            w_up = 1.0 - w_fore
            joints_buf.extend(struct.pack("<BBBB", 0, 1, 0, 0))
            weights_buf.extend(struct.pack("<ffff", w_up, w_fore, 0.0, 0.0))

        j_bv = append_buffer_view(gltf, bin_data, bytes(joints_buf), target=34962)
        w_bv = append_buffer_view(gltf, bin_data, bytes(weights_buf), target=34962)
        j_acc = append_accessor(gltf, j_bv, 5121, "VEC4", count)   # UNSIGNED_BYTE
        w_acc = append_accessor(gltf, w_bv, 5126, "VEC4", count)   # FLOAT
        prim["attributes"]["JOINTS_0"] = j_acc
        prim["attributes"]["WEIGHTS_0"] = w_acc

    nodes[mesh_node_idx]["skin"] = skin_idx


def add_elbow_to_arm(gltf: dict, bin_data: bytearray, amap: dict[str, int], side: str) -> None:
    nodes = gltf["nodes"]
    arm_idx = amap["Arm"]
    hand_idx = amap["Hand"]

    hand_tr = list(nodes[hand_idx].get("translation", [0.0, -0.25, 0.04]))
    hx, hy, hz = hand_tr[0], hand_tr[1], hand_tr[2]

    t_elbow = 0.46
    ex = round(hx * t_elbow, 6)
    ey = round(hy * t_elbow, 6)
    ez = round(hz * t_elbow, 6)
    band = max(0.015, abs(hy) * 0.12)

    # Crear nodo Forearm en el codo como hijo de Arm
    forearm_node = {
        "name": f"{side}Forearm",
        "translation": [ex, ey, ez],
        "children": [],
    }
    forearm_idx = len(nodes)
    nodes.append(forearm_node)

    # Mover Hand y Cuff bajo Forearm ajustando sus coordenadas locales
    nodes[hand_idx]["translation"] = [
        round(hx - ex, 6),
        round(hy - ey, 6),
        round(hz - ez, 6),
    ]
    forearm_children = [hand_idx]
    if "Cuff" in amap:
        cuff_idx = amap["Cuff"]
        if "mesh" in nodes[cuff_idx]:
            shift_mesh_positions(gltf, bin_data, nodes[cuff_idx]["mesh"], [-ex, -ey, -ez])
        forearm_children.append(cuff_idx)
    nodes[forearm_idx]["children"] = forearm_children

    # Quitar Hand y Cuff de los hijos directos de Arm y añadir Forearm
    remove_set = set(forearm_children)
    arm_children = [c for c in nodes[arm_idx].get("children", []) if c not in remove_set]
    arm_children.append(forearm_idx)
    nodes[arm_idx]["children"] = arm_children

    # Crear Skin de 2 huesos: [Arm, Forearm]
    # IBM[0] = Identity, IBM[1] = translate(-ex, -ey, -ez) (column-major)
    ibm0 = [
        1.0, 0.0, 0.0, 0.0,
        0.0, 1.0, 0.0, 0.0,
        0.0, 0.0, 1.0, 0.0,
        0.0, 0.0, 0.0, 1.0,
    ]
    ibm1 = [
        1.0, 0.0, 0.0, 0.0,
        0.0, 1.0, 0.0, 0.0,
        0.0, 0.0, 1.0, 0.0,
        -ex, -ey, -ez, 1.0,
    ]
    ibm_bytes = struct.pack("<32f", *(ibm0 + ibm1))
    ibm_bv = append_buffer_view(gltf, bin_data, ibm_bytes)
    ibm_acc = append_accessor(gltf, ibm_bv, 5126, "MAT4", 2)

    skins = gltf.setdefault("skins", [])
    skin_idx = len(skins)
    skins.append(
        {
            "name": f"{side}ArmElbowSkin",
            "inverseBindMatrices": ibm_acc,
            "skeleton": arm_idx,
            "joints": [arm_idx, forearm_idx],
        }
    )

    for key in ("BaseArm", "Sleeve"):
        if key in amap and "mesh" in nodes[amap[key]]:
            skin_arm_mesh(gltf, bin_data, amap[key], skin_idx, ey, band)


def fix_finale_bent_poses(gltf: dict) -> None:
    nodes = gltf["nodes"]
    by_name_idx = {n.get("name"): i for i, n in enumerate(nodes) if n.get("name")}

    def pose_char(
        inst_name: str,
        wave_side: str,
        rest_side: str,
        wave_arm_euler: tuple[float, float, float],
        wave_forearm_euler: tuple[float, float, float],
        rest_arm_euler: tuple[float, float, float],
        rest_forearm_euler: tuple[float, float, float],
    ) -> None:
        if inst_name not in by_name_idx:
            return
        inst_idx = by_name_idx[inst_name]
        w_map = get_char_arm_map(nodes, inst_idx, wave_side)
        r_map = get_char_arm_map(nodes, inst_idx, rest_side)

        if "Arm" in w_map:
            nodes[w_map["Arm"]]["rotation"] = euler_xyz_to_quat(*wave_arm_euler)
        if "Forearm" in w_map:
            nodes[w_map["Forearm"]]["rotation"] = euler_xyz_to_quat(*wave_forearm_euler)
        if "Hand" in w_map:
            nodes[w_map["Hand"]]["rotation"] = [0.0, 1.0, 0.0, 0.0]

        if "Arm" in r_map:
            nodes[r_map["Arm"]]["rotation"] = euler_xyz_to_quat(*rest_arm_euler)
        if "Forearm" in r_map:
            nodes[r_map["Forearm"]]["rotation"] = euler_xyz_to_quat(*rest_forearm_euler)
        if "Hand" in r_map:
            nodes[r_map["Hand"]].pop("rotation", None)

    # Saludo natural con codo doblado (~85°): brazo superior abierto al costado, antebrazo arriba y palma al frente
    pose_char("SantaInSleigh", "Right", "Left", (-0.18, 0.0, 1.15), (-0.25, 0.0, 1.48), (-0.42, 0.10, -0.18), (-0.32, 0.0, 0.0))
    pose_char("MrsClausInstance", "Right", "Left", (-0.18, 0.0, 1.12), (-0.25, 0.0, 1.48), (0.04, 0.0, -0.18), (-0.20, 0.0, 0.0))
    pose_char("ElfHelperLeft", "Left", "Right", (-0.18, 0.0, -1.12), (-0.25, 0.0, -1.48), (0.04, 0.0, 0.16), (-0.20, 0.0, 0.0))
    pose_char("ElfCheererRight", "Right", "Left", (-0.18, 0.0, 1.12), (-0.25, 0.0, 1.48), (0.04, 0.0, -0.16), (-0.20, 0.0, 0.0))


def process_glb(glb_path: Path) -> None:
    gltf, bin_data = read_glb(glb_path)
    extras = gltf.setdefault("extras", {})
    if extras.get("elbow_rig_v1"):
        print(f"[SKIP] {glb_path.relative_to(ROOT_DIR)} ya tiene codos (v1)")
        return

    nodes = gltf["nodes"]
    # Iterar sobre snapshot de índices originales
    orig_count = len(nodes)
    for idx in range(orig_count):
        nm = nodes[idx].get("name", "")
        if nm in ("SantaRoot", "MrsClausRoot", "ElfRoot"):
            for side in ("Left", "Right"):
                amap = get_char_arm_map(nodes, idx, side)
                if "Arm" in amap and "Hand" in amap and "Forearm" not in amap:
                    add_elbow_to_arm(gltf, bin_data, amap, side)

    if glb_path.name == "north-pole-finale-scene.glb":
        fix_finale_bent_poses(gltf)

    if gltf.get("buffers"):
        rem = len(bin_data) % 4
        if rem:
            bin_data.extend(b"\x00" * (4 - rem))
        gltf["buffers"][0]["byteLength"] = len(bin_data)

    extras["elbow_rig_v1"] = True
    write_glb(glb_path, gltf, bin_data)
    print(f"[OK] {glb_path.relative_to(ROOT_DIR)} codos agregados")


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
