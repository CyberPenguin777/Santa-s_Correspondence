"""
Ajuste anatómico idempotente de los brazos de Santa en `assets/models/original/elementos/santa-claus.glb`.

Conserva intactos el hombro, las palmas y los dedos articulados, pero alarga el brazo
inferior y traslada los puños y pivotes de manos (`LeftHand` / `RightHand`) para que Santa
alcance las hojas encima del escritorio sin atravesar la madera ni quedar corto.

Uso:
  python3 scripts/lengthen_santa_arms.py
"""

from __future__ import annotations

import json
from pathlib import Path
import shutil
import struct

ROOT_DIR = Path(__file__).resolve().parent.parent
TARGET_GLB = ROOT_DIR / "assets" / "models" / "original" / "elementos" / "santa-claus.glb"
BACKUP_GLB = ROOT_DIR / "assets" / "models" / "santa-claus.orig.glb"

ARM_SCALE_Y = 1.36
CUFF_AND_HAND_DY = -0.078
ARM_MESHES = ("LeftBaseArmMesh", "LeftSleeveMesh", "RightBaseArmMesh", "RightSleeveMesh")
CUFF_MESHES = ("LeftCuffMesh", "RightCuffMesh")


def pad4(buf: bytearray, pad_byte: bytes) -> bytes:
    """Rellena un bloque hasta múltiplo de 4 bytes conforme al estándar glTF 2.0."""
    rem = len(buf) % 4
    if rem:
        buf.extend(pad_byte * (4 - rem))
    return bytes(buf)


def main() -> None:
    if not BACKUP_GLB.exists():
        shutil.copy2(TARGET_GLB, BACKUP_GLB)

    raw = BACKUP_GLB.read_bytes()
    magic, version, _total_len = struct.unpack_from("<III", raw, 0)
    if magic != 0x46546C67 or version != 2:
        raise ValueError("Cabecera GLB inválida.")

    json_len, json_type = struct.unpack_from("<II", raw, 12)
    if json_type != 0x4E4F534A:
        raise ValueError("Primer bloque no es JSON.")

    gltf = json.loads(raw[20 : 20 + json_len].decode("utf-8"))

    bin_header_off = 20 + json_len
    bin_len, bin_type = struct.unpack_from("<II", raw, bin_header_off)
    if bin_type != 0x004E4942:
        raise ValueError("Segundo bloque no es BIN.")

    bin_data = bytearray(raw[bin_header_off + 8 : bin_header_off + 8 + bin_len])

    accessors = gltf["accessors"]
    buffer_views = gltf["bufferViews"]
    meshes_by_name = {m.get("name"): m for m in gltf.get("meshes", []) if m.get("name")}

    def transform_mesh_y(mesh_name: str, mode: str) -> int:
        mesh = meshes_by_name[mesh_name]
        count_total = 0
        seen_accs: set[int] = set()
        for prim in mesh["primitives"]:
            acc_idx = prim["attributes"]["POSITION"]
            if acc_idx in seen_accs:
                continue
            seen_accs.add(acc_idx)
            acc = accessors[acc_idx]
            if acc.get("componentType") != 5126 or acc.get("type") != "VEC3":
                raise ValueError(f"Formato no soportado en {mesh_name}")

            bv = buffer_views[acc["bufferView"]]
            stride = bv.get("byteStride") or 12
            base = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
            count = acc["count"]

            mn = [float("inf"), float("inf"), float("inf")]
            mx = [float("-inf"), float("-inf"), float("-inf")]

            for i in range(count):
                off = base + i * stride
                x, y, z = struct.unpack_from("<fff", bin_data, off)
                if mode == "arm":
                    if y < 0.0:
                        y *= ARM_SCALE_Y
                else:
                    y += CUFF_AND_HAND_DY
                struct.pack_into("<fff", bin_data, off, x, y, z)
                mn[0], mx[0] = min(mn[0], x), max(mx[0], x)
                mn[1], mx[1] = min(mn[1], y), max(mx[1], y)
                mn[2], mx[2] = min(mn[2], z), max(mx[2], z)

            acc["min"] = [round(v, 6) for v in mn]
            acc["max"] = [round(v, 6) for v in mx]
            count_total += count
        return count_total

    for name in ARM_MESHES:
        cnt = transform_mesh_y(name, "arm")
        print(f"Alargado brazo {name}: {cnt} vértices")

    for name in CUFF_MESHES:
        cnt = transform_mesh_y(name, "cuff")
        print(f"Trasladado puño {name}: {cnt} vértices")

    for node in gltf.get("nodes", []):
        if node.get("name") in ("LeftHand", "RightHand"):
            tr = list(node.get("translation", [0.0, -0.222, 0.046]))
            tr[1] = round(tr[1] + CUFF_AND_HAND_DY, 6)
            node["translation"] = tr
            print(f"Actualizado pivote {node['name']}: translation={tr}")

    json_padded = pad4(bytearray(json.dumps(gltf, separators=(",", ":")).encode("utf-8")), b" ")
    bin_padded = pad4(bin_data, b"\x00")
    total_len = 12 + 8 + len(json_padded) + 8 + len(bin_padded)

    out = bytearray()
    out.extend(struct.pack("<III", 0x46546C67, 2, total_len))
    out.extend(struct.pack("<II", len(json_padded), 0x4E4F534A))
    out.extend(json_padded)
    out.extend(struct.pack("<II", len(bin_padded), 0x004E4942))
    out.extend(bin_padded)

    TARGET_GLB.write_bytes(bytes(out))
    print(f"Guardado GLB modificado: {TARGET_GLB} ({len(out)} bytes)")


if __name__ == "__main__":
    main()
