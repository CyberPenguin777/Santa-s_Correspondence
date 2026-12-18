"""
Corrige de raíz los problemas de brazos y codos detectados en la revisión visual:
  1. Reemplaza el codo de 2 huesos por una cadena curva de 4 huesos (`*Arm -> *Elbow1 -> *Elbow2 -> *Forearm`)
     con pesos suaves distribuidos a lo largo del codo para evitar pliegues tipo cartón.
  2. Duende (`ElfRoot`): acerca los hombros (`x = ±0.096`) y limita la abducción del hombro para que
     el brazo nunca se separe del torso al saludar.
  3. Señora Claus (`MrsClausRoot`): adelgaza la manga superior roja (deja de verse gorda),
     baja la manga 3/4 hasta conectar con el antebrazo de la mano realista y oculta el cilindro
     `BaseArm` fuera del puño para eliminar la costura doble en la piel.
  4. Santa (`SantaRoot`): separa el brazo en reposo del torso y aplica el saludo curvo.

Uso:
  python3 scripts/fix_arms_and_elbows.py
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


def append_accessor(gltf: dict, bv_idx: int, component_type: int, acc_type: str, count: int) -> int:
    accs = gltf.setdefault("accessors", [])
    idx = len(accs)
    accs.append({"bufferView": bv_idx, "componentType": component_type, "count": count, "type": acc_type})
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
        for key in ("Arm", "BaseArm", "Sleeve", "Cuff", "Hand", "Forearm", "Elbow1", "Elbow2"):
            if nm == f"{side}{key}":
                res[key] = idx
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


def fix_mrs_claus_arm_geometry(gltf: dict, bin_data: bytearray, amap: dict[str, int], forearm_offset: list[float]) -> None:
    """Adelgaza la manga superior de Sra. Claus, la baja hasta el antebrazo realista y oculta BaseArm."""
    nodes = gltf["nodes"]
    accessors = gltf["accessors"]
    buffer_views = gltf["bufferViews"]

    # 1. Adelgazar Sleeve (0.68 en X/Z) y alargar su parte baja hasta y = -0.200 para cubrir el borde de la mano
    if "Sleeve" in amap and "mesh" in nodes[amap["Sleeve"]]:
        mesh = gltf["meshes"][nodes[amap["Sleeve"]]["mesh"]]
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
                # Adelgazar X/Z alrededor de la línea central del brazo
                t_y = min(1.0, max(0.0, (-y) / 0.20))
                cx = -0.012 * t_y
                cz = 0.028 * t_y
                sc = 0.68 - 0.08 * t_y
                x = cx + (x - cx) * sc
                z = cz + (z - cz) * sc
                if y < -0.04:
                    # Estirar manga 3/4 de -0.175 hasta -0.202 para conectar con el antebrazo de la mano
                    y = -0.04 + (y + 0.04) * 1.20
                struct.pack_into("<fff", bin_data, off, x, y, z)
                mn[0], mx[0] = min(mn[0], x), max(mx[0], x)
                mn[1], mx[1] = min(mn[1], y), max(mx[1], y)
                mn[2], mx[2] = min(mn[2], z), max(mx[2], z)
            acc["min"] = [round(v, 6) for v in mn]
            acc["max"] = [round(v, 6) for v in mx]

    # 2. Adelgazar Cuff y bajarlo para que abrace el inicio del antebrazo de Female_Hand_Mesh (-0.205)
    if "Cuff" in amap and "mesh" in nodes[amap["Cuff"]]:
        mesh = gltf["meshes"][nodes[amap["Cuff"]]["mesh"]]
        seen = set()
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
            mn_x, mx_x = float("inf"), float("-inf")
            mn_z, mx_z = float("inf"), float("-inf")
            for i in range(count):
                x, _y, z = struct.unpack_from("<fff", bin_data, base + i * stride)
                mn_x, mx_x = min(mn_x, x), max(mx_x, x)
                mn_z, mx_z = min(mn_z, z), max(mx_z, z)
            cx, cz = (mn_x + mx_x) * 0.5, (mn_z + mx_z) * 0.5
            mn = [float("inf"), float("inf"), float("inf")]
            mx = [float("-inf"), float("-inf"), float("-inf")]
            for i in range(count):
                off = base + i * stride
                x, y, z = struct.unpack_from("<fff", bin_data, off)
                x = cx + (x - cx) * 0.68
                z = cz + (z - cz) * 0.68
                y -= 0.042
                struct.pack_into("<fff", bin_data, off, x, y, z)
                mn[0], mx[0] = min(mn[0], x), max(mx[0], x)
                mn[1], mx[1] = min(mn[1], y), max(mx[1], y)
                mn[2], mx[2] = min(mn[2], z), max(mx[2], z)
            acc["min"] = [round(v, 6) for v in mn]
            acc["max"] = [round(v, 6) for v in mx]

    # 3. Ocultar BaseArm fuera de la manga comprimiéndolo dentro de la manga (elimina costura doble en piel)
    if "BaseArm" in amap and "mesh" in nodes[amap["BaseArm"]]:
        mesh = gltf["meshes"][nodes[amap["BaseArm"]]["mesh"]]
        seen = set()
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
                if y < -0.18:
                    y = -0.18
                    x *= 0.4
                    z *= 0.4
                struct.pack_into("<fff", bin_data, off, x, y, z)
                mn[0], mx[0] = min(mn[0], x), max(mx[0], x)
                mn[1], mx[1] = min(mn[1], y), max(mx[1], y)
                mn[2], mx[2] = min(mn[2], z), max(mx[2], z)
            acc["min"] = [round(v, 6) for v in mn]
            acc["max"] = [round(v, 6) for v in mx]


def compute_4bone_weights(u: float) -> tuple[float, float, float, float]:
    """
    Pesos suaves de 4 huesos [Arm, Elbow1, Elbow2, Forearm] según fracción u in [0, 1] del brazo.
    Centros: Arm<=0.20, Elbow1=0.34, Elbow2=0.48, Forearm>=0.62.
    """
    centers = (0.20, 0.34, 0.48, 0.62)
    if u <= centers[0]:
        return (1.0, 0.0, 0.0, 0.0)
    if u >= centers[3]:
        return (0.0, 0.0, 0.0, 1.0)
    for k in range(3):
        if centers[k] <= u <= centers[k + 1]:
            t = (u - centers[k]) / (centers[k + 1] - centers[k])
            s = t * t * (3.0 - 2.0 * t)
            w = [0.0, 0.0, 0.0, 0.0]
            w[k] = 1.0 - s
            w[k + 1] = s
            return (w[0], w[1], w[2], w[3])
    return (0.0, 0.0, 0.0, 1.0)


def upgrade_to_4bone_elbow(gltf: dict, bin_data: bytearray, amap: dict[str, int], side: str, is_mrs: bool = False) -> None:
    nodes = gltf["nodes"]
    arm_idx = amap["Arm"]
    old_forearm_idx = amap["Forearm"]
    hand_idx = amap["Hand"]

    # Reconstruir posición absoluta de Hand en Arm-space
    old_f_tr = nodes[old_forearm_idx].get("translation", [0.0, 0.0, 0.0])
    hand_rel = nodes[hand_idx].get("translation", [0.0, 0.0, 0.0])
    hx = old_f_tr[0] + hand_rel[0]
    hy = old_f_tr[1] + hand_rel[1]
    hz = old_f_tr[2] + hand_rel[2]

    if is_mrs:
        fix_mrs_claus_arm_geometry(gltf, bin_data, amap, old_f_tr)

    # Tres articulaciones a lo largo del codo (0.34, 0.48, 0.62) para curvatura suave
    t1, t2, t3 = 0.34, 0.48, 0.62
    p1 = [round(hx * t1, 6), round(hy * t1, 6), round(hz * t1, 6)]
    p2 = [round(hx * t2, 6), round(hy * t2, 6), round(hz * t2, 6)]
    p3 = [round(hx * t3, 6), round(hy * t3, 6), round(hz * t3, 6)]

    # Crear Elbow1 y Elbow2 en cadena: Arm -> Elbow1 -> Elbow2 -> Forearm
    elbow2_idx = len(nodes)
    nodes.append(
        {
            "name": f"{side}Elbow2",
            "translation": [round(p2[0] - p1[0], 6), round(p2[1] - p1[1], 6), round(p2[2] - p1[2], 6)],
            "children": [old_forearm_idx],
        }
    )
    elbow1_idx = len(nodes)
    nodes.append(
        {
            "name": f"{side}Elbow1",
            "translation": p1,
            "children": [elbow2_idx],
        }
    )

    # Ajustar Forearm a p3 (relativo a Elbow2)
    nodes[old_forearm_idx]["translation"] = [round(p3[0] - p2[0], 6), round(p3[1] - p2[1], 6), round(p3[2] - p2[2], 6)]
    nodes[old_forearm_idx].pop("rotation", None)

    # Ajustar Hand relativo a nuevo Forearm (p3)
    nodes[hand_idx]["translation"] = [round(hx - p3[0], 6), round(hy - p3[1], 6), round(hz - p3[2], 6)]

    # Ajustar vértices de Cuff de old_f_tr -> p3
    if "Cuff" in amap and "mesh" in nodes[amap["Cuff"]]:
        shift_mesh_positions(gltf, bin_data, nodes[amap["Cuff"]]["mesh"], [old_f_tr[0] - p3[0], old_f_tr[1] - p3[1], old_f_tr[2] - p3[2]])

    # Reemplazar old_forearm_idx en Arm.children por elbow1_idx
    nodes[arm_idx]["children"] = [elbow1_idx if c == old_forearm_idx else c for c in nodes[arm_idx].get("children", [])]

    # Actualizar skin existente con los 4 joints y sus IBMs
    ibm0 = [1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0]
    ibm1 = [1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, -p1[0], -p1[1], -p1[2], 1.0]
    ibm2 = [1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, -p2[0], -p2[1], -p2[2], 1.0]
    ibm3 = [1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, -p3[0], -p3[1], -p3[2], 1.0]
    ibm_bytes = struct.pack("<64f", *(ibm0 + ibm1 + ibm2 + ibm3))
    ibm_bv = append_buffer_view(gltf, bin_data, ibm_bytes)
    ibm_acc = append_accessor(gltf, ibm_bv, 5126, "MAT4", 4)

    skin_idx = nodes[amap["Sleeve"]]["skin"]
    skin = gltf["skins"][skin_idx]
    skin["inverseBindMatrices"] = ibm_acc
    skin["joints"] = [arm_idx, elbow1_idx, elbow2_idx, old_forearm_idx]

    # Recalcular JOINTS_0 y WEIGHTS_0 en BaseArm y Sleeve
    accessors = gltf["accessors"]
    buffer_views = gltf["bufferViews"]
    arm_len = max(abs(hy), 0.05)

    for key in ("BaseArm", "Sleeve"):
        if key not in amap or "mesh" not in nodes[amap[key]]:
            continue
        mesh = gltf["meshes"][nodes[amap[key]]["mesh"]]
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
                u = min(1.0, max(0.0, (-y) / arm_len))
                w0, w1, w2, w3 = compute_4bone_weights(u)
                joints_buf.extend(struct.pack("<BBBB", 0, 1, 2, 3))
                weights_buf.extend(struct.pack("<ffff", w0, w1, w2, w3))
            j_bv = append_buffer_view(gltf, bin_data, bytes(joints_buf), target=34962)
            w_bv = append_buffer_view(gltf, bin_data, bytes(weights_buf), target=34962)
            prim["attributes"]["JOINTS_0"] = append_accessor(gltf, j_bv, 5121, "VEC4", count)
            prim["attributes"]["WEIGHTS_0"] = append_accessor(gltf, w_bv, 5126, "VEC4", count)


def fix_elf_shoulders(gltf: dict, char_root_idx: int) -> None:
    nodes = gltf["nodes"]
    for side, sx in (("Left", -0.096), ("Right", 0.096)):
        amap = get_char_arm_map(nodes, char_root_idx, side)
        if "Arm" in amap:
            tr = list(nodes[amap["Arm"]].get("translation", [sx, 0.402, 0.006]))
            tr[0] = sx
            nodes[amap["Arm"]]["translation"] = tr


def fix_finale_curved_poses(gltf: dict) -> None:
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
        if inst_name not in by_name_idx:
            return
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

    # Curva suave en 3 segmentos (Elbow1, Elbow2, Forearm) + hombro moderado para no separar del cuerpo
    pose_char("SantaInSleigh", "Right", "Left", (-0.15, 0.0, 0.85), (-0.08, 0.0, 0.56), (-0.32, 0.08, -0.34), (-0.12, 0.0, 0.0))
    pose_char("MrsClausInstance", "Right", "Left", (-0.15, 0.0, 0.85), (-0.08, 0.0, 0.56), (0.04, 0.0, -0.22), (-0.08, 0.0, 0.0))
    pose_char("ElfHelperLeft", "Left", "Right", (-0.15, 0.0, -0.76), (-0.08, 0.0, -0.58), (0.04, 0.0, 0.16), (-0.07, 0.0, 0.0))
    pose_char("ElfCheererRight", "Right", "Left", (-0.15, 0.0, 0.76), (-0.08, 0.0, 0.58), (0.04, 0.0, -0.16), (-0.07, 0.0, 0.0))


def process_glb(glb_path: Path) -> None:
    gltf, bin_data = read_glb(glb_path)
    extras = gltf.setdefault("extras", {})
    if extras.get("curved_elbow_v2"):
        print(f"[SKIP] {glb_path.relative_to(ROOT_DIR)} ya tiene codo curvo (v2)")
        return

    nodes = gltf["nodes"]
    orig_count = len(nodes)
    for idx in range(orig_count):
        nm = nodes[idx].get("name", "")
        if nm in ("SantaRoot", "MrsClausRoot", "ElfRoot"):
            if nm == "ElfRoot":
                fix_elf_shoulders(gltf, idx)
            for side in ("Left", "Right"):
                amap = get_char_arm_map(nodes, idx, side)
                if "Forearm" in amap and "Elbow1" not in amap:
                    upgrade_to_4bone_elbow(gltf, bin_data, amap, side, is_mrs=(nm == "MrsClausRoot"))

    if glb_path.name == "north-pole-finale-scene.glb":
        fix_finale_curved_poses(gltf)

    if gltf.get("buffers"):
        rem = len(bin_data) % 4
        if rem:
            bin_data.extend(b"\x00" * (4 - rem))
        gltf["buffers"][0]["byteLength"] = len(bin_data)

    extras["curved_elbow_v2"] = True
    write_glb(glb_path, gltf, bin_data)
    print(f"[OK] {glb_path.relative_to(ROOT_DIR)} codo curvo aplicado")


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
