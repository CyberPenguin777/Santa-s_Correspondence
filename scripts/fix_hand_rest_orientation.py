"""
Corrige la orientación base de las manos en reposo (`RealisticHandMount`) a postura anatómica
natural (`image copy.png`):
  - Con los brazos a los costados, la palma mira hacia el cuerpo/pierna (±X) y el pulgar apunta
    hacia adelante (+Z), en lugar de tener el dorso hacia el frente (+Z) y la palma atrás (-Z).
  - LeftRealisticHandMount  (-X, mano derecha anatómica): R_y(-pi/2) * R_z(pi) = [ 0.707107, 0, 0.707107, 0]
  - RightRealisticHandMount (+X, mano izquierda anatómica): R_y(+pi/2) * R_z(pi) = [-0.707107, 0, 0.707107, 0]

También actualiza las poses de saludo en `north-pole-finale-scene.glb` al estilo de `image.png`:
brazo superior abierto al costado, codo doblado hacia arriba en el plano frontal (Z), antebrazo/muñeca
supinados (±pi/2 en Y) mostrando la palma al frente (+Z) con el pulgar hacia la cabeza.

Uso:
  python3 scripts/fix_hand_rest_orientation.py
"""

from __future__ import annotations

import json
import math
from pathlib import Path
import struct

ROOT_DIR = Path(__file__).resolve().parent.parent
ORIG_DIR = ROOT_DIR / "assets" / "models" / "original"

QUAT_LEFT_MOUNT = [-0.707107, 0.0, 0.707107, 0.0]
QUAT_RIGHT_MOUNT = [0.707107, 0.0, 0.707107, 0.0]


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


def get_arm_map(nodes: list[dict], root_idx: int, side: str) -> dict[str, int]:
    res: dict[str, int] = {}
    for idx in collect_descendants(nodes, root_idx):
        nm = nodes[idx].get("name", "")
        for key in ("Arm", "Elbow1", "Elbow2", "Forearm", "Hand"):
            if nm == f"{side}{key}":
                res[key] = idx
    return res


def fix_mounts(gltf: dict) -> int:
    count = 0
    for n in gltf.get("nodes", []):
        nm = n.get("name", "")
        if nm == "LeftRealisticHandMount":
            n["rotation"] = QUAT_LEFT_MOUNT
            count += 1
        elif nm == "RightRealisticHandMount":
            n["rotation"] = QUAT_RIGHT_MOUNT
            count += 1
    return count


def apply_frontal_wave_poses(gltf: dict) -> None:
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

    # Saludo estilo image.png: brazo al costado (rz ±1.05), codo doblado hacia arriba en Z (rz ±0.52 c/u),
    # muñeca supinada ±pi/2 en Y para mostrar la palma al frente (+Z) con el pulgar hacia la cabeza.
    pose("SantaInSleigh", "Right", "Left", (-0.12, 0.0, 1.05), (-0.04, 0.0, 0.52), (0.0, 1.52, 0.0), (-0.34, 0.08, -0.32), (-0.08, 0.0, 0.0))
    pose("MrsClausInstance", "Right", "Left", (-0.12, 0.0, 1.02), (-0.04, 0.0, 0.52), (0.0, 1.52, 0.0), (0.04, 0.0, -0.20), (-0.06, 0.0, 0.0))
    pose("ElfHelperLeft", "Left", "Right", (-0.12, 0.0, -1.00), (-0.04, 0.0, -0.52), (0.0, -1.52, 0.0), (0.04, 0.0, 0.16), (-0.06, 0.0, 0.0))
    pose("ElfCheererRight", "Right", "Left", (-0.12, 0.0, 1.00), (-0.04, 0.0, 0.52), (0.0, 1.52, 0.0), (0.04, 0.0, -0.16), (-0.06, 0.0, 0.0))


def main() -> None:
    targets = [
        ORIG_DIR / "elementos" / "santa-claus.glb",
        ORIG_DIR / "elementos" / "mrs-claus.glb",
        ORIG_DIR / "elementos" / "christmas-elf.glb",
        ORIG_DIR / "escenas" / "santa-scene-waiting.glb",
        ORIG_DIR / "escenas" / "santa-scene-writing.glb",
        ORIG_DIR / "escenas" / "north-pole-finale-scene.glb",
    ]
    for p in targets:
        gltf, bin_data = read_glb(p)
        cnt = fix_mounts(gltf)
        if p.name == "north-pole-finale-scene.glb":
            apply_frontal_wave_poses(gltf)
        write_glb(p, gltf, bin_data)
        print(f"[OK] {p.relative_to(ROOT_DIR)}: {cnt} mounts orientados anatómicamente")


if __name__ == "__main__":
    main()
