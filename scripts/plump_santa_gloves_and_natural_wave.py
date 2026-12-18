"""
Camino 1:
  1. Engrosa los guantes de Santa (`Left_Male_Hand_Mesh_Right`, `Right_Male_Hand_Mesh_Left`)
     inflando sus vértices a lo largo de sus normales (+4.5 mm) y ajustando su escala a [0.66, 0.58, 0.74]
     para dar volumen acolchado de guante invernal (sin tocar `mrs-claus`, `christmas-elf` ni `christmas-fairy`).
  2. Aplica en `north-pole-finale-scene.glb` el saludo humano natural con flexión real de codo en -X:
     codo abajo cerca del torso, antebrazo arriba frente al hombro, palma mirando hacia el espectador (+Z)
     y pulgar hacia adentro (sin giro forzado de 180° en la muñeca).

Uso:
  python3 scripts/plump_santa_gloves_and_natural_wave.py
"""

from __future__ import annotations

import json
import math
from pathlib import Path
import struct

ROOT_DIR = Path(__file__).resolve().parent.parent
ORIG_DIR = ROOT_DIR / "assets" / "models" / "original"

INFLATE_DIST = 0.0045
SANTA_GLOVE_SCALE = [0.66, 0.58, 0.74]


def pad4(buf: bytearray, pad_byte: bytes) -> bytes:
    rem = len(buf) % 4
    if rem:
        buf.extend(pad_byte * (4 - rem))
    return bytes(buf)


def read_glb(path: Path) -> tuple[dict, bytearray]:
    raw = path.read_bytes()
    json_len, _ = struct.unpack_from("<II", raw, 12)
    gltf = json.loads(raw[20 : 20 + json_len].decode("utf-8"))
    bin_off = 20 + json_len
    bin_len, _ = struct.unpack_from("<II", raw, bin_off)
    return gltf, bytearray(raw[bin_off + 8 : bin_off + 8 + bin_len])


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


def inflate_santa_gloves(gltf: dict, bin_data: bytearray) -> int:
    """Infla los vértices de los guantes de Santa a lo largo de NORMAL para dar volumen acolchado."""
    nodes = gltf["nodes"]
    meshes = gltf["meshes"]
    accessors = gltf["accessors"]
    buffer_views = gltf["bufferViews"]
    inflated_meshes = 0
    seen_pos_accs: set[int] = set()

    for idx, node in enumerate(nodes):
        if node.get("name") != "SantaRoot":
            continue
        for desc_idx in collect_descendants(nodes, idx):
            dn = nodes[desc_idx]
            dname = dn.get("name", "")
            if dname.endswith("RealisticHandMount"):
                old_sy = dn.get("scale", [0.64, 0.59, 0.68])[1]
                old_ty = dn.get("translation", [0.0, 0.06962, 0.0])[1]
                wrist_y = old_ty / old_sy if old_sy else 0.118
                dn["scale"] = SANTA_GLOVE_SCALE
                dn["translation"] = [0.0, round(wrist_y * SANTA_GLOVE_SCALE[1], 6), 0.0]

            if "Male_Hand_Mesh" in dname and "mesh" in dn:
                mesh = meshes[dn["mesh"]]
                for prim in mesh.get("primitives", []):
                    attrs = prim.get("attributes", {})
                    if "POSITION" not in attrs or "NORMAL" not in attrs:
                        continue
                    p_idx = attrs["POSITION"]
                    n_idx = attrs["NORMAL"]
                    if p_idx in seen_pos_accs:
                        continue
                    seen_pos_accs.add(p_idx)

                    p_acc = accessors[p_idx]
                    n_acc = accessors[n_idx]
                    p_bv = buffer_views[p_acc["bufferView"]]
                    n_bv = buffer_views[n_acc["bufferView"]]
                    p_stride = p_bv.get("byteStride") or 12
                    n_stride = n_bv.get("byteStride") or 12
                    p_base = p_bv.get("byteOffset", 0) + p_acc.get("byteOffset", 0)
                    n_base = n_bv.get("byteOffset", 0) + n_acc.get("byteOffset", 0)
                    count = p_acc["count"]

                    mn = [float("inf"), float("inf"), float("inf")]
                    mx = [float("-inf"), float("-inf"), float("-inf")]
                    for i in range(count):
                        poff = p_base + i * p_stride
                        noff = n_base + i * n_stride
                        x, y, z = struct.unpack_from("<fff", bin_data, poff)
                        nx, ny, nz = struct.unpack_from("<fff", bin_data, noff)
                        # Acolchar menos en el borde del antebrazo (y < 0.11) para que entre limpio en el puño
                        factor = 0.35 if y < 0.11 else 1.0
                        d = INFLATE_DIST * factor
                        x += nx * d
                        y += ny * d
                        z += nz * d
                        struct.pack_into("<fff", bin_data, poff, x, y, z)
                        mn[0], mx[0] = min(mn[0], x), max(mx[0], x)
                        mn[1], mx[1] = min(mn[1], y), max(mx[1], y)
                        mn[2], mx[2] = min(mn[2], z), max(mx[2], z)

                    p_acc["min"] = [round(v, 6) for v in mn]
                    p_acc["max"] = [round(v, 6) for v in mx]
                    inflated_meshes += 1
    return inflated_meshes


def get_arm_map(nodes: list[dict], root_idx: int, side: str) -> dict[str, int]:
    res: dict[str, int] = {}
    for idx in collect_descendants(nodes, root_idx):
        nm = nodes[idx].get("name", "")
        for key in ("Arm", "Elbow1", "Elbow2", "Forearm", "Hand"):
            if nm == f"{side}{key}":
                res[key] = idx
    return res


def apply_low_elbow_wave_poses(gltf: dict) -> None:
    """
    Saludo humano natural con flexión real del codo en -X:
      - Brazo superior bajo, ligeramente separado de las costillas (rz = ±0.48, rx = -0.22).
      - Codo flexionado hacia adelante y arriba (-0.68 rad por segmento = ~117° total),
        lo que gira la palma naturalmente hacia +Z (hacia el espectador) con el pulgar hacia la cara.
      - Sin giro antinatural de 180° en la muñeca.
    """
    nodes = gltf["nodes"]
    by_name = {n.get("name"): i for i, n in enumerate(nodes) if n.get("name")}

    def pose(
        inst: str,
        w_side: str,
        r_side: str,
        w_arm: tuple[float, float, float],
        w_each: tuple[float, float, float],
        w_hand: tuple[float, float, float],
        r_arm: tuple[float, float, float],
        r_each: tuple[float, float, float],
    ) -> None:
        idx = by_name[inst]
        wm = get_arm_map(nodes, idx, w_side)
        rm = get_arm_map(nodes, idx, r_side)
        nodes[wm["Arm"]]["rotation"] = euler_xyz_to_quat(*w_arm)
        for k in ("Elbow1", "Elbow2", "Forearm"):
            if k in wm:
                nodes[wm[k]]["rotation"] = euler_xyz_to_quat(*w_each)
        nodes[wm["Hand"]]["rotation"] = euler_xyz_to_quat(*w_hand)

        nodes[rm["Arm"]]["rotation"] = euler_xyz_to_quat(*r_arm)
        for k in ("Elbow1", "Elbow2", "Forearm"):
            if k in rm:
                nodes[rm[k]]["rotation"] = euler_xyz_to_quat(*r_each)
        nodes[rm["Hand"]].pop("rotation", None)

    # Saludo fiel a la referencia: codo afuera a la altura del pecho (rz ±0.72), antebrazo vertical junto a la cara/oreja
    # con palma abierta al frente (+Z) y pulgar apuntando hacia la cara.
    pose("SantaInSleigh", "Right", "Left", (-0.18, 0.0, 0.72), (-0.42, 0.0, 0.34), (0.04, 0.0, 0.06), (-0.34, 0.08, -0.32), (-0.08, 0.0, 0.0))
    pose("MrsClausInstance", "Right", "Left", (-0.18, 0.0, 0.68), (-0.42, 0.0, 0.34), (0.04, 0.0, 0.06), (0.04, 0.0, -0.20), (-0.06, 0.0, 0.0))
    pose("ElfHelperLeft", "Left", "Right", (-0.18, 0.0, -0.66), (-0.42, 0.0, -0.34), (0.04, 0.0, -0.06), (0.04, 0.0, 0.16), (-0.06, 0.0, 0.0))
    pose("ElfCheererRight", "Right", "Left", (-0.18, 0.0, 0.66), (-0.42, 0.0, 0.34), (0.04, 0.0, 0.06), (0.04, 0.0, -0.16), (-0.06, 0.0, 0.0))


def main() -> None:
    santa_targets = [
        ORIG_DIR / "elementos" / "santa-claus.glb",
        ORIG_DIR / "escenas" / "santa-scene-waiting.glb",
        ORIG_DIR / "escenas" / "santa-scene-writing.glb",
        ORIG_DIR / "escenas" / "north-pole-finale-scene.glb",
    ]
    for p in santa_targets:
        gltf, bin_data = read_glb(p)
        extras = gltf.setdefault("extras", {})
        if not extras.get("plump_santa_gloves_v1"):
            cnt = inflate_santa_gloves(gltf, bin_data)
            extras["plump_santa_gloves_v1"] = True
            print(f"[GLOVES] {p.relative_to(ROOT_DIR)}: {cnt} primitivas de guante engrosadas")
        if p.name == "north-pole-finale-scene.glb":
            apply_low_elbow_wave_poses(gltf)
            print(f"[POSES] {p.relative_to(ROOT_DIR)}: saludo natural con codo bajo aplicado")
        write_glb(p, gltf, bin_data)


if __name__ == "__main__":
    main()
