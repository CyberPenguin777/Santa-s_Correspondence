"""
Ajusta únicamente las rotaciones/posiciones de nodos (sin modificar ninguna malla, vértice ni skin)
en:
  - assets/models/original/escenas/north-pole-finale-scene.glb (saludo natural con curva suave de codo)
  - assets/models/original/escenas/santa-scene-writing.glb (Santa escribiendo sin atravesar el escritorio)

Uso:
  python3 scripts/update_scene_poses_only.py
"""

from __future__ import annotations

import json
import math
from pathlib import Path
import struct

ROOT_DIR = Path(__file__).resolve().parent.parent
ESCENAS_DIR = ROOT_DIR / "assets" / "models" / "original" / "escenas"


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


def update_finale_scene() -> None:
    p = ESCENAS_DIR / "north-pole-finale-scene.glb"
    gltf, bin_data = read_glb(p)
    nodes = gltf["nodes"]
    by_name = {n.get("name"): i for i, n in enumerate(nodes) if n.get("name")}

    def pose(inst: str, w_side: str, r_side: str, w_arm: tuple[float, float, float], w_each: tuple[float, float, float], r_arm: tuple[float, float, float], r_each: tuple[float, float, float]) -> None:
        idx = by_name[inst]
        wm = get_arm_map(nodes, idx, w_side)
        rm = get_arm_map(nodes, idx, r_side)
        nodes[wm["Arm"]]["rotation"] = euler_xyz_to_quat(*w_arm)
        for k in ("Elbow1", "Elbow2", "Forearm"):
            if k in wm:
                nodes[wm[k]]["rotation"] = euler_xyz_to_quat(*w_each)
        nodes[wm["Hand"]]["rotation"] = [0.0, 1.0, 0.0, 0.0]

        nodes[rm["Arm"]]["rotation"] = euler_xyz_to_quat(*r_arm)
        for k in ("Elbow1", "Elbow2", "Forearm"):
            if k in rm:
                nodes[rm[k]]["rotation"] = euler_xyz_to_quat(*r_each)
        nodes[rm["Hand"]].pop("rotation", None)

    # Curva natural de codo (~55-60° repartidos en 3 segmentos, sin doblado en L brusco)
    pose("SantaInSleigh", "Right", "Left", (-0.22, 0.0, 0.94), (-0.05, 0.0, 0.34), (-0.32, 0.08, -0.34), (-0.08, 0.0, 0.0))
    pose("MrsClausInstance", "Right", "Left", (-0.22, 0.0, 0.94), (-0.05, 0.0, 0.34), (0.04, 0.0, -0.22), (-0.06, 0.0, 0.0))
    pose("ElfHelperLeft", "Left", "Right", (-0.22, 0.0, -0.86), (-0.05, 0.0, -0.36), (0.04, 0.0, 0.16), (-0.06, 0.0, 0.0))
    pose("ElfCheererRight", "Right", "Left", (-0.22, 0.0, 0.86), (-0.05, 0.0, 0.36), (0.04, 0.0, -0.16), (-0.06, 0.0, 0.0))

    write_glb(p, gltf, bin_data)
    print(f"[OK] Poses actualizadas en {p.relative_to(ROOT_DIR)}")


def update_writing_scene() -> None:
    p = ESCENAS_DIR / "santa-scene-writing.glb"
    gltf, bin_data = read_glb(p)
    nodes = gltf["nodes"]
    by_name = {n.get("name"): i for i, n in enumerate(nodes) if n.get("name")}
    santa_idx = by_name["SantaInstance"]
    nodes[santa_idx]["translation"] = [0.0, 0.202, -0.285]
    nodes[santa_idx]["rotation"] = euler_xyz_to_quat(0.085, 0.0, 0.0)

    lm = get_arm_map(nodes, santa_idx, "Left")
    rm = get_arm_map(nodes, santa_idx, "Right")

    nodes[lm["Arm"]]["rotation"] = euler_xyz_to_quat(-1.23, 0.06, 0.30)
    for k in ("Elbow1", "Elbow2", "Forearm"):
        if k in lm:
            nodes[lm[k]]["rotation"] = euler_xyz_to_quat(-0.015, 0.0, 0.09)
    nodes[lm["Hand"]]["rotation"] = euler_xyz_to_quat(-0.04, -0.34, 0.24)

    nodes[rm["Arm"]]["rotation"] = euler_xyz_to_quat(-1.16, -0.16, 0.02)
    for k in ("Elbow1", "Elbow2", "Forearm"):
        if k in rm:
            nodes[rm[k]]["rotation"] = euler_xyz_to_quat(-0.02, 0.0, -0.06)
    nodes[rm["Hand"]]["rotation"] = euler_xyz_to_quat(0.04, 0.0, 0.12)

    write_glb(p, gltf, bin_data)
    print(f"[OK] Pose de escritura actualizada en {p.relative_to(ROOT_DIR)}")


if __name__ == "__main__":
    update_finale_scene()
    update_writing_scene()
