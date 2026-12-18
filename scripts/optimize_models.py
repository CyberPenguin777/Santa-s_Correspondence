"""
Script reproducible para optimizar los modelos 3D navideños (.glb) con Meshopt.

Lee los archivos originales desde:
  - assets/models/original/elementos/*.glb
  - assets/models/original/escenas/*.glb

Genera versiones comprimidas conservando nodos y pivotes (--no-join --no-flatten --compress meshopt) en:
  - public/assets/models/optimized/elementos/*.glb
  - public/assets/models/optimized/escenas/*.glb

Valida cada salida comprobando la firma binaria glTF 2.0 y la extensión EXT_meshopt_compression.

Uso:
  python3 scripts/optimize_models.py
"""

from __future__ import annotations

import json
from pathlib import Path
import shutil
import struct
import subprocess
import sys

ROOT_DIR = Path(__file__).resolve().parent.parent
ORIGINAL_DIR = ROOT_DIR / "assets" / "models" / "original"
OPTIMIZED_DIR = ROOT_DIR / "public" / "assets" / "models" / "optimized"
SUBDIRS = ("elementos", "escenas")


def resolve_gltf_transform_cmd() -> list[str]:
    """Localiza gltf-transform en PATH, node_modules o vía npx."""
    local_bin = ROOT_DIR / "node_modules" / ".bin" / "gltf-transform"
    if local_bin.exists():
        return [str(local_bin)]
    global_bin = shutil.which("gltf-transform")
    if global_bin:
        return [global_bin]
    npx_bin = shutil.which("npx")
    if npx_bin:
        return [npx_bin, "--yes", "@gltf-transform/cli"]
    raise RuntimeError(
        "No se encontró gltf-transform ni npx en el sistema. Instala Node.js o @gltf-transform/cli."
    )


def inspect_glb(glb_path: Path) -> tuple[bool, bool, str]:
    """Verifica firma glTF y presencia de EXT_meshopt_compression en el bloque JSON."""
    data = glb_path.read_bytes()
    if len(data) < 20:
        return False, False, "Archivo demasiado pequeño"
    magic, version, _length = struct.unpack_from("<III", data, 0)
    if magic != 0x46546C67 or version != 2:
        return False, False, f"Cabecera glTF inválida (magic={hex(magic)}, version={version})"
    chunk_len, chunk_type = struct.unpack_from("<II", data, 12)
    if chunk_type != 0x4E4F534A or 20 + chunk_len > len(data):
        return False, False, "Bloque JSON glTF inválido"
    json_bytes = data[20 : 20 + chunk_len]
    try:
        meta = json.loads(json_bytes.decode("utf-8"))
    except Exception as exc:
        return False, False, f"JSON corrupto: {exc}"
    used = set(meta.get("extensionsUsed", []))
    required = set(meta.get("extensionsRequired", []))
    has_meshopt = "EXT_meshopt_compression" in used or "EXT_meshopt_compression" in required
    return True, has_meshopt, "OK"


def optimize_file(cli_cmd: list[str], src: Path, dst: Path) -> None:
    """Comprime un archivo .glb preservando nodos articulados y pivotes con Meshopt."""
    dst.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        *cli_cmd,
        "optimize",
        str(src),
        str(dst),
        "--no-join",
        "--no-flatten",
        "--compress",
        "meshopt",
    ]
    res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    if res.returncode != 0 or not dst.exists():
        detail = (res.stderr or res.stdout or "").strip()
        raise RuntimeError(f"Falló la optimización de {src.name}: {detail}")


def main() -> int:
    try:
        cli_cmd = resolve_gltf_transform_cmd()
    except RuntimeError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    rows: list[tuple[str, int, int, bool]] = []
    total_src = 0
    total_dst = 0

    for sub in SUBDIRS:
        src_dir = ORIGINAL_DIR / sub
        dst_dir = OPTIMIZED_DIR / sub
        if not src_dir.exists():
            print(f"Error: no existe {src_dir}", file=sys.stderr)
            return 1

        glb_files = sorted(src_dir.glob("*.glb"))
        if not glb_files:
            print(f"Error: no hay archivos .glb en {src_dir}", file=sys.stderr)
            return 1

        for src in glb_files:
            valid_src, _, msg_src = inspect_glb(src)
            if not valid_src:
                print(f"Error en original {src}: {msg_src}", file=sys.stderr)
                return 1

            dst = dst_dir / src.name
            optimize_file(cli_cmd, src, dst)

            valid_dst, has_meshopt, msg_dst = inspect_glb(dst)
            if not valid_dst or not has_meshopt:
                print(
                    f"Error de validación en {dst}: valid={valid_dst}, meshopt={has_meshopt}, {msg_dst}",
                    file=sys.stderr,
                )
                return 1

            s_size = src.stat().st_size
            d_size = dst.stat().st_size
            total_src += s_size
            total_dst += d_size
            rows.append((f"{sub}/{src.name}", s_size, d_size, has_meshopt))

    print(f"\n{'Archivo':<42} {'Original':>10} {'Optimizado':>11} {'Reducción':>10} {'Meshopt':>8}")
    print("-" * 86)
    for name, s_size, d_size, has_meshopt in rows:
        pct = (1.0 - d_size / s_size) * 100.0 if s_size else 0.0
        print(
            f"{name:<42} {s_size / 1024:>8.1f} KB {d_size / 1024:>9.1f} KB {pct:>8.1f}% {'Sí' if has_meshopt else 'No':>8}"
        )

    total_pct = (1.0 - total_dst / total_src) * 100.0 if total_src else 0.0
    print("-" * 86)
    print(
        f"{'TOTAL (' + str(len(rows)) + ' modelos)':<42} {total_src / 1024:>8.1f} KB {total_dst / 1024:>9.1f} KB {total_pct:>8.1f}%"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
