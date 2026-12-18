"""
Refina la anatomía de brazos y manos en los modelos y escenas ya actualizados:
  1. Adelgaza progresivamente mangas y antebrazos desde el hombro hasta la muñeca
     (hombro ancho -> muñeca delgada) y ajusta los puños al ancho real de la muñeca.
  2. Alarga los brazos de Santa (en escenas que aún tenían -0.222) y de la Señora Claus.
  3. Engrosa ligeramente las manos realistas para armonizar con los personajes.
  4. Aplica material de guante de cuero cálido (BrownLeather) a las manos de Santa.
  5. Corrige las poses de saludo en `north-pole-finale-scene.glb` para que cada personaje
     tenga un brazo descansando junto al cuerpo/pierna y salude con el otro mostrando la palma (+Z).

Uso:
  python3 scripts/refine_arms_and_hands.py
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


def collect_descendants(nodes: list[dict], root_idx: int) -> list[int]:
    res: list[int] = []
    stack = [root_idx]
    while stack:
        cur = stack.pop(0)
        res.append(cur)
        for c in nodes[cur].get("children", []):
            stack.append(c)
    return res


def get_mesh_positions(gltf: dict, bin_data: bytearray, mesh_idx: int) -> list[tuple[int, int, int, int]]:
    """Devuelve lista de (acc_idx, base, stride, count) para las posiciones de un mesh."""
    mesh = gltf["meshes"][mesh_idx]
    accessors = gltf["accessors"]
    buffer_views = gltf["bufferViews"]
    seen: set[int] = set()
    out = []
    for prim in mesh["primitives"]:
        acc_idx = prim["attributes"]["POSITION"]
        if acc_idx in seen:
            continue
        seen.add(acc_idx)
        acc = accessors[acc_idx]
        bv = buffer_views[acc["bufferView"]]
        stride = bv.get("byteStride") or 12
        base = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
        out.append((acc_idx, base, stride, acc["count"]))
    return out


def update_accessor_minmax(gltf: dict, bin_data: bytearray, acc_idx: int, base: int, stride: int, count: int) -> None:
    mn = [float("inf"), float("inf"), float("inf")]
    mx = [float("-inf"), float("-inf"), float("-inf")]
    for i in range(count):
        x, y, z = struct.unpack_from("<fff", bin_data, base + i * stride)
        mn[0], mx[0] = min(mn[0], x), max(mx[0], x)
        mn[1], mx[1] = min(mn[1], y), max(mx[1], y)
        mn[2], mx[2] = min(mn[2], z), max(mx[2], z)
    acc = gltf["accessors"][acc_idx]
    acc["min"] = [round(v, 6) for v in mn]
    acc["max"] = [round(v, 6) for v in mx]


def lengthen_arm_and_shift_cuff(
    gltf: dict,
    bin_data: bytearray,
    arm_nodes: dict[str, int],
    scale_y: float,
    dy: float,
    shift_cuff: bool = True,
) -> None:
    nodes = gltf["nodes"]
    for key in ("BaseArm", "Sleeve"):
        if key not in arm_nodes or "mesh" not in nodes[arm_nodes[key]]:
            continue
        for acc_idx, base, stride, count in get_mesh_positions(gltf, bin_data, nodes[arm_nodes[key]]["mesh"]):
            for i in range(count):
                off = base + i * stride
                x, y, z = struct.unpack_from("<fff", bin_data, off)
                if y < 0.0:
                    y *= scale_y
                struct.pack_into("<fff", bin_data, off, x, y, z)
            update_accessor_minmax(gltf, bin_data, acc_idx, base, stride, count)

    if shift_cuff and "Cuff" in arm_nodes and "mesh" in nodes[arm_nodes["Cuff"]]:
        for acc_idx, base, stride, count in get_mesh_positions(gltf, bin_data, nodes[arm_nodes["Cuff"]]["mesh"]):
            for i in range(count):
                off = base + i * stride
                x, y, z = struct.unpack_from("<fff", bin_data, off)
                y += dy
                struct.pack_into("<fff", bin_data, off, x, y, z)
            update_accessor_minmax(gltf, bin_data, acc_idx, base, stride, count)

    if "Hand" in arm_nodes:
        hand_n = nodes[arm_nodes["Hand"]]
        tr = list(hand_n.get("translation", [0.0, -0.2, 0.04]))
        tr[1] = round(tr[1] + dy, 6)
        hand_n["translation"] = tr


def taper_arm_and_cuff(
    gltf: dict,
    bin_data: bytearray,
    arm_nodes: dict[str, int],
    end_taper_base: float,
    end_taper_sleeve: float,
    cuff_scale: float,
) -> None:
    nodes = gltf["nodes"]
    hand_tr = nodes[arm_nodes["Hand"]].get("translation", [0.0, -0.25, 0.04])
    hx, hy, hz = hand_tr[0], hand_tr[1], hand_tr[2]
    arm_len = max(abs(hy), 0.05)

    for key, end_taper in (("BaseArm", end_taper_base), ("Sleeve", end_taper_sleeve)):
        if key not in arm_nodes or "mesh" not in nodes[arm_nodes[key]]:
            continue
        for acc_idx, base, stride, count in get_mesh_positions(gltf, bin_data, nodes[arm_nodes[key]]["mesh"]):
            for i in range(count):
                off = base + i * stride
                x, y, z = struct.unpack_from("<fff", bin_data, off)
                if y < 0.0:
                    t = min(1.0, (-y) / arm_len)
                    s = t * t * (3.0 - 2.0 * t)
                    sc = 1.0 + (end_taper - 1.0) * s
                    cx = hx * t
                    cz = hz * t
                    x = cx + (x - cx) * sc
                    z = cz + (z - cz) * sc
                    struct.pack_into("<fff", bin_data, off, x, y, z)
            update_accessor_minmax(gltf, bin_data, acc_idx, base, stride, count)

    if "Cuff" in arm_nodes and "mesh" in nodes[arm_nodes["Cuff"]]:
        for acc_idx, base, stride, count in get_mesh_positions(gltf, bin_data, nodes[arm_nodes["Cuff"]]["mesh"]):
            # Usar el centro X/Z del propio puño para no desplazarlo lateralmente
            mn_x, mx_x = float("inf"), float("-inf")
            mn_z, mx_z = float("inf"), float("-inf")
            for i in range(count):
                x, _y, z = struct.unpack_from("<fff", bin_data, base + i * stride)
                mn_x, mx_x = min(mn_x, x), max(mx_x, x)
                mn_z, mx_z = min(mn_z, z), max(mx_z, z)
            cx = (mn_x + mx_x) * 0.5
            cz = (mn_z + mx_z) * 0.5
            for i in range(count):
                off = base + i * stride
                x, y, z = struct.unpack_from("<fff", bin_data, off)
                x = cx + (x - cx) * cuff_scale
                z = cz + (z - cz) * cuff_scale
                struct.pack_into("<fff", bin_data, off, x, y, z)
            update_accessor_minmax(gltf, bin_data, acc_idx, base, stride, count)


def apply_santa_gloves(gltf: dict) -> None:
    """Convierte los materiales de las manos de Santa en guantes de cuero cálido."""
    for mat in gltf.get("materials", []):
        nm = mat.get("name", "")
        if nm in ("Male_Skin_PBR", "Male_Nail_PBR"):
            mat["name"] = "SantaGloveLeather" if nm == "Male_Skin_PBR" else "SantaGloveSeam"
            pbr = mat.setdefault("pbrMetallicRoughness", {})
            pbr.pop("baseColorTexture", None)
            pbr.pop("metallicRoughnessTexture", None)
            mat.pop("normalTexture", None)
            mat.pop("occlusionTexture", None)
            # Cuero marrón cálido a juego con cinturón y botas (BrownLeather)
            pbr["baseColorFactor"] = [0.145, 0.050, 0.036, 1.0]
            pbr["metallicFactor"] = 0.03
            pbr["roughnessFactor"] = 0.56


def set_hand_scale(gltf: dict, char_root_idx: int, scale_xyz: list[float]) -> None:
    nodes = gltf["nodes"]
    for idx in collect_descendants(nodes, char_root_idx):
        n = nodes[idx]
        if n.get("name", "").endswith("RealisticHandMount"):
            cur_s = n.get("scale", [0.56, 0.56, 0.56])[1]
            # Recalcular translation.y manteniendo Wrist en 0: old_ty / old_sy * new_sy
            old_ty = n.get("translation", [0.0, 0.06608, 0.0])[1]
            wrist_y = old_ty / cur_s if cur_s else 0.118
            n["scale"] = scale_xyz
            n["translation"] = [0.0, round(wrist_y * scale_xyz[1], 6), 0.0]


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
    return res


def fix_finale_poses(gltf: dict) -> None:
    nodes = gltf["nodes"]
    by_name_idx = {n.get("name"): i for i, n in enumerate(nodes) if n.get("name")}

    def pose_character(inst_name: str, wave_side: str, rest_side: str, rest_euler: tuple[float, float, float], wave_euler: tuple[float, float, float]) -> None:
        if inst_name not in by_name_idx:
            return
        inst_idx = by_name_idx[inst_name]
        w_map = get_char_arm_map(nodes, inst_idx, wave_side)
        r_map = get_char_arm_map(nodes, inst_idx, rest_side)

        if "Arm" in w_map:
            nodes[w_map["Arm"]]["rotation"] = euler_xyz_to_quat(*wave_euler)
        if "Hand" in w_map:
            # Mostrar la palma hacia +Z al saludar de frente
            nodes[w_map["Hand"]]["rotation"] = [0.0, 1.0, 0.0, 0.0]

        if "Arm" in r_map:
            nodes[r_map["Arm"]]["rotation"] = euler_xyz_to_quat(*rest_euler)
        if "Hand" in r_map:
            nodes[r_map["Hand"]].pop("rotation", None)

    # Santa en trineo: mano izquierda (-X) descansando en el regazo, derecha (+X) saludando con la palma
    pose_character("SantaInSleigh", "Right", "Left", (-0.42, 0.10, -0.18), (-0.25, 0.0, 2.24))
    # Señora Claus: brazo izquierdo (-X) pegado al costado/falda, derecho (+X) saludando con la palma
    pose_character("MrsClausInstance", "Right", "Left", (0.04, 0.0, -0.18), (-0.26, 0.0, 2.22))
    # Duende izquierdo: brazo derecho (+X) pegado a la pierna, izquierdo (-X) saludando con la palma
    pose_character("ElfHelperLeft", "Left", "Right", (0.04, 0.0, 0.16), (-0.26, 0.0, -2.22))
    # Duende derecho: brazo izquierdo (-X) pegado a la pierna, derecho (+X) saludando con la palma
    pose_character("ElfCheererRight", "Right", "Left", (0.04, 0.0, -0.16), (-0.26, 0.0, 2.22))


def process_glb(glb_path: Path) -> None:
    gltf, bin_data = read_glb(glb_path)
    extras = gltf.setdefault("extras", {})
    if extras.get("refined_arms_v2"):
        print(f"[SKIP] {glb_path.relative_to(ROOT_DIR)} ya refinado (v2)")
        return

    nodes = gltf["nodes"]
    for idx, node in enumerate(nodes):
        nm = node.get("name", "")
        if nm == "SantaRoot":
            for side in ("Left", "Right"):
                amap = get_char_arm_map(nodes, idx, side)
                hand_y = nodes[amap["Hand"]].get("translation", [0.0, -0.222, 0.0])[1]
                # Si aún tenía brazos cortos (-0.222 en escenas), alargarlos a -0.300
                if hand_y > -0.26:
                    lengthen_arm_and_shift_cuff(gltf, bin_data, amap, scale_y=1.36, dy=-0.078, shift_cuff=True)
                taper_arm_and_cuff(gltf, bin_data, amap, end_taper_base=0.62, end_taper_sleeve=0.60, cuff_scale=0.64)
            set_hand_scale(gltf, idx, [0.64, 0.59, 0.68])
            apply_santa_gloves(gltf)

        elif nm == "MrsClausRoot":
            for side in ("Left", "Right"):
                amap = get_char_arm_map(nodes, idx, side)
                # Alargar brazos de Señora Claus (de -0.205 a -0.254) dejando su manga 3/4 y adelgazando el antebrazo
                lengthen_arm_and_shift_cuff(gltf, bin_data, amap, scale_y=1.24, dy=-0.049, shift_cuff=False)
                taper_arm_and_cuff(gltf, bin_data, amap, end_taper_base=0.58, end_taper_sleeve=0.78, cuff_scale=0.78)
            set_hand_scale(gltf, idx, [0.52, 0.49, 0.56])

        elif nm == "ElfRoot":
            for side in ("Left", "Right"):
                amap = get_char_arm_map(nodes, idx, side)
                taper_arm_and_cuff(gltf, bin_data, amap, end_taper_base=0.66, end_taper_sleeve=0.66, cuff_scale=0.68)
            set_hand_scale(gltf, idx, [0.64, 0.60, 0.68])

    if glb_path.name == "north-pole-finale-scene.glb":
        fix_finale_poses(gltf)

    extras["refined_arms_v2"] = True
    write_glb(glb_path, gltf, bin_data)
    print(f"[OK] {glb_path.relative_to(ROOT_DIR)} refinado")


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
