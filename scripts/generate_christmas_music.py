#!/usr/bin/env python3
"""
Sintetizador procedural bailable en estéreo (48 kHz, 128 kbps MP3):
Interpretación instrumental original de "Jingle Bells" (dominio público, 1857)
a 130 BPM en Do mayor con tres secciones variadas y bucle perfecto.

Secciones (16 compases = 64 tiempos = 29.54 s):
  - Compases 1-4: Estrofa animada ("Dashing through the snow...")
  - Compases 5-8: Estribillo bailable ("Jingle bells, jingle bells...")
  - Compases 9-12: Estribillo con variación una octava arriba y arpegios de celesta
  - Compases 13-16: Puente festivo con acorde navideño Fm6 -> G7 -> Cmaj7 en bucle limpio

Uso:
  python3 scripts/generate_christmas_music.py
"""

from __future__ import annotations

from array import array
import math
from pathlib import Path
import random
import shutil
import subprocess
import tempfile
import wave

SAMPLE_RATE = 48000
BPM = 130.0
ROOT_DIR = Path(__file__).resolve().parent.parent
OUT_MP3 = ROOT_DIR / "public" / "assets" / "audio" / "christmas-ambient.mp3"

NOTE_HZ = {
    "C2": 65.41, "D2": 73.42, "E2": 82.41, "F2": 87.31, "G2": 98.00, "A2": 110.00, "B2": 123.47,
    "C3": 130.81, "D3": 146.83, "E3": 164.81, "F3": 174.61, "G3": 196.00, "Ab3": 207.65, "A3": 220.00, "B3": 246.94,
    "C4": 261.63, "D4": 293.66, "E4": 329.63, "F4": 349.23, "G4": 392.00, "Ab4": 415.30, "A4": 440.00, "B4": 493.88,
    "C5": 523.25, "D5": 587.33, "E5": 659.25, "F5": 698.46, "G5": 783.99, "Ab5": 830.61, "A5": 880.00, "B5": 987.77,
    "C6": 1046.50, "D6": 1174.66, "E6": 1318.51, "F6": 1396.91, "G6": 1567.98,
}


def add_stereo(
    buf_l: list[float],
    buf_r: list[float],
    start_s: float,
    samples: list[float],
    pan: float = 0.0,
) -> None:
    idx = int(round(start_s * SAMPLE_RATE))
    total = len(buf_l)
    if idx >= total or idx + len(samples) <= 0:
        return
    src_start = max(0, -idx)
    dst_start = max(0, idx)
    count = min(len(samples) - src_start, total - dst_start)
    angle = (pan + 1.0) * 0.25 * math.pi
    gl = math.cos(angle)
    gr = math.sin(angle)
    for k in range(count):
        v = samples[src_start + k]
        buf_l[dst_start + k] += v * gl
        buf_r[dst_start + k] += v * gr


def synth_kick(dur_s: float = 0.22, amp: float = 0.34) -> list[float]:
    n = int(round(dur_s * SAMPLE_RATE))
    out = [0.0] * n
    phase = 0.0
    two_pi_sr = 2.0 * math.pi / SAMPLE_RATE
    for i in range(n):
        t = i / SAMPLE_RATE
        freq = 48.0 + 96.0 * math.exp(-t * 28.0)
        phase += two_pi_sr * freq
        env = math.exp(-t * 14.0)
        out[i] = math.sin(phase) * env * amp
    return out


def synth_snare_clap(rng: random.Random, dur_s: float = 0.14, amp: float = 0.14) -> list[float]:
    n = int(round(dur_s * SAMPLE_RATE))
    out = [0.0] * n
    two_pi_sr = 2.0 * math.pi / SAMPLE_RATE
    prev = 0.0
    for i in range(n):
        t = i / SAMPLE_RATE
        env = math.exp(-t * 24.0)
        raw = rng.random() * 2.0 - 1.0
        hp = raw - prev * 0.72
        prev = raw
        tone = math.sin(two_pi_sr * 195.0 * i) * math.exp(-t * 32.0) * 0.45
        out[i] = (hp * 0.65 + tone) * env * amp
    return out


def synth_sleigh_bell(rng: random.Random, dur_s: float = 0.18, amp: float = 0.068) -> list[float]:
    n = int(round(dur_s * SAMPLE_RATE))
    atk = min(int(0.004 * SAMPLE_RATE), n)
    two_pi_sr = 2.0 * math.pi / SAMPLE_RATE
    modes = [2580.0, 3420.0, 4490.0, 5620.0]
    phases = [rng.uniform(0.0, 2.0 * math.pi) for _ in modes]
    out = [0.0] * n
    for i in range(n):
        t = i / SAMPLE_RATE
        env = math.exp(-t * 21.0)
        if i < atk:
            env *= i / atk
        shimmer = 0.0
        for f, p0 in zip(modes, phases):
            shimmer += math.sin(two_pi_sr * f * i + p0)
        noise = (rng.random() * 2.0 - 1.0) * 0.14 * math.exp(-t * 30.0)
        out[i] = (shimmer * 0.24 + noise) * env * amp
    return out


def synth_bass(freq: float, dur_s: float = 0.38, amp: float = 0.24) -> list[float]:
    n = int(round(dur_s * SAMPLE_RATE))
    atk = min(int(0.008 * SAMPLE_RATE), n)
    two_pi_sr = 2.0 * math.pi / SAMPLE_RATE
    out = [0.0] * n
    for i in range(n):
        t = i / SAMPLE_RATE
        env = math.exp(-t * 5.4)
        if i < atk:
            env *= i / atk
        ph = two_pi_sr * freq * i
        out[i] = (0.76 * math.sin(ph) + 0.24 * math.sin(ph * 2.0)) * env * amp
    return out


def synth_offbeat_chord(freqs: list[float], dur_s: float = 0.26, amp: float = 0.15) -> list[float]:
    n = int(round(dur_s * SAMPLE_RATE))
    atk = min(int(0.008 * SAMPLE_RATE), n)
    two_pi_sr = 2.0 * math.pi / SAMPLE_RATE
    inv_f = amp / max(1, len(freqs))
    out = [0.0] * n
    for i in range(n):
        t = i / SAMPLE_RATE
        env = math.exp(-t * 9.5)
        if i < atk:
            env *= i / atk
        acc = 0.0
        for f in freqs:
            ph = two_pi_sr * f * i
            acc += 0.65 * math.sin(ph) + 0.25 * math.sin(ph * 2.0) + 0.10 * math.sin(ph * 3.0)
        out[i] = acc * env * inv_f
    return out


def synth_lead_bell(freq: float, dur_s: float = 0.42, amp: float = 0.24, bright: bool = False) -> list[float]:
    n = int(round(dur_s * SAMPLE_RATE))
    atk = min(int(0.004 * SAMPLE_RATE), n)
    two_pi_sr = 2.0 * math.pi / SAMPLE_RATE
    out = [0.0] * n
    for i in range(n):
        t = i / SAMPLE_RATE
        env = math.exp(-t * 6.2)
        if i < atk:
            env *= i / atk
        ph = two_pi_sr * freq * i
        sig = (
            0.66 * math.sin(ph)
            + 0.24 * math.sin(ph * 2.0) * math.exp(-t * 7.5)
            + (0.14 if bright else 0.08) * math.sin(ph * 3.0) * math.exp(-t * 12.0)
        )
        out[i] = sig * env * amp
    return out


def build_track_wav(wav_path: Path) -> None:
    beat_s = 60.0 / BPM
    total_beats = 64  # 16 compases en 4/4
    total_dur = total_beats * beat_s
    n_total = int(round(total_dur * SAMPLE_RATE))

    buf_l = [0.0] * n_total
    buf_r = [0.0] * n_total
    rng = random.Random(20261225)

    # Melodía de Jingle Bells: (beat_inicio, nota, dur_en_beats, brillo)
    melody = [
        # Compases 1-4: Estrofa ("Dashing through the snow...")
        (0.0, "G4", 0.5, False), (0.5, "E5", 0.5, False), (1.0, "D5", 0.5, False), (1.5, "C5", 0.5, False), (2.0, "G4", 1.5, False),
        (4.0, "G4", 0.5, False), (4.5, "E5", 0.5, False), (5.0, "D5", 0.5, False), (5.5, "C5", 0.5, False), (6.0, "A4", 1.5, False),
        (8.0, "A4", 0.5, False), (8.5, "F5", 0.5, False), (9.0, "E5", 0.5, False), (9.5, "D5", 0.5, False), (10.0, "B4", 1.5, False),
        (12.0, "G5", 0.5, False), (12.5, "G5", 0.5, False), (13.0, "F5", 0.5, False), (13.5, "D5", 0.5, False), (14.0, "E5", 1.5, False),

        # Compases 5-8: Estribillo bailable ("Jingle bells, jingle bells...")
        (16.0, "E5", 0.5, True), (16.5, "E5", 0.5, True), (17.0, "E5", 1.0, True),
        (18.0, "E5", 0.5, True), (18.5, "E5", 0.5, True), (19.0, "E5", 1.0, True),
        (20.0, "E5", 0.5, True), (20.5, "G5", 0.5, True), (21.0, "C5", 0.75, True), (21.75, "D5", 0.25, True), (22.0, "E5", 1.5, True),
        (24.0, "F5", 0.5, True), (24.5, "F5", 0.5, True), (25.0, "F5", 0.75, True), (25.75, "F5", 0.25, True),
        (26.0, "F5", 0.5, True), (26.5, "E5", 0.5, True), (27.0, "E5", 0.5, True), (27.5, "E5", 0.5, True),
        (28.0, "E5", 0.5, True), (28.5, "D5", 0.5, True), (29.0, "D5", 0.5, True), (29.5, "E5", 0.5, True), (30.0, "D5", 1.0, True), (31.0, "G5", 1.0, True),

        # Compases 9-12: Variación energética una octava arriba + respuestas rápidas
        (32.0, "E6", 0.5, True), (32.5, "E6", 0.5, True), (33.0, "E6", 1.0, True),
        (34.0, "E6", 0.5, True), (34.5, "E6", 0.5, True), (35.0, "E6", 1.0, True),
        (36.0, "E6", 0.5, True), (36.5, "G6", 0.5, True), (37.0, "C6", 0.75, True), (37.75, "D6", 0.25, True), (38.0, "E6", 1.5, True),
        (40.0, "F6", 0.5, True), (40.5, "F6", 0.5, True), (41.0, "F6", 0.75, True), (41.75, "F6", 0.25, True),
        (42.0, "F6", 0.5, True), (42.5, "E6", 0.5, True), (43.0, "E6", 0.5, True), (43.5, "E6", 0.5, True),
        (44.0, "G6", 0.5, True), (44.5, "G6", 0.5, True), (45.0, "F6", 0.5, True), (45.5, "D6", 0.5, True), (46.0, "C6", 1.5, True),

        # Compases 13-16: Puente festivo con giro navideño Fm6 -> G7 -> Cmaj7
        (48.0, "G5", 0.5, False), (48.5, "E5", 0.5, False), (49.0, "C5", 0.5, False), (49.5, "E5", 0.5, False),
        (50.0, "G5", 0.5, False), (50.5, "E5", 0.5, False), (51.0, "C5", 1.0, False),
        (52.0, "Ab5", 0.5, True), (52.5, "F5", 0.5, True), (53.0, "D5", 0.5, True), (53.5, "F5", 0.5, True),
        (54.0, "G5", 0.5, True), (54.5, "F5", 0.5, True), (55.0, "D5", 1.0, True),
        (56.0, "E5", 0.5, True), (56.5, "G5", 0.5, True), (57.0, "C6", 1.0, True),
        (58.0, "B5", 0.5, True), (58.5, "A5", 0.5, True), (59.0, "G5", 1.0, True),
        (60.0, "G5", 0.5, True), (60.5, "F5", 0.5, True), (61.0, "D5", 0.5, True), (61.5, "B4", 0.5, True),
        (62.0, "C5", 1.0, True), (63.0, "B4", 0.5, False), (63.5, "D5", 0.5, False),
    ]

    # Progresión por compás (16 compases): bajo + acorde offbeat
    bar_chords = [
        ("C2", "G2", ["C4", "E4", "G4"]),   # 1: C
        ("C2", "G2", ["C4", "E4", "G4"]),   # 2: C -> Am
        ("F2", "C3", ["F4", "A4", "C5"]),   # 3: F / Dm
        ("G2", "D3", ["G4", "B4", "D5"]),   # 4: G7
        ("C2", "G2", ["C4", "E4", "G4"]),   # 5: C
        ("C2", "E2", ["C4", "E4", "G4"]),   # 6: C
        ("F2", "C3", ["F4", "A4", "C5"]),   # 7: F
        ("G2", "D3", ["G4", "B4", "D5"]),   # 8: G7
        ("C2", "G2", ["C4", "E4", "G4"]),   # 9: C
        ("A2", "E2", ["A3", "C4", "E4"]),   # 10: Am
        ("F2", "C3", ["F4", "A4", "C5"]),   # 11: F
        ("G2", "C2", ["G4", "B4", "C5"]),   # 12: G -> C
        ("C2", "G2", ["C4", "E4", "G4"]),   # 13: C
        ("F2", "C3", ["F4", "Ab4", "C5"]),  # 14: Fm6 (acorde navideño)
        ("A2", "E2", ["A3", "C4", "E4"]),   # 15: Am -> F
        ("G2", "D2", ["G4", "B4", "F5"]),   # 16: G7 -> retorno a C
    ]

    kick = synth_kick()
    snare = synth_snare_clap(rng)

    for bar_idx in range(16):
        b0 = bar_idx * 4
        bass_a, bass_b, chord_notes = bar_chords[bar_idx]
        chord_hz = [NOTE_HZ[n] for n in chord_notes]

        for beat in range(4):
            t_beat = (b0 + beat) * beat_s

            # Bombo bailable en los 4 tiempos o 1 y 3 en la estrofa
            if bar_idx >= 4 or beat in (0, 2):
                add_stereo(buf_l, buf_r, t_beat, kick, pan=0.0)

            # Palmada/caja en 2 y 4
            if beat in (1, 3):
                add_stereo(buf_l, buf_r, t_beat, snare, pan=0.05)

            # Bajo caminante
            b_hz = NOTE_HZ[bass_a if beat in (0, 1) else bass_b] * (1.0 if beat % 2 == 0 else 1.5)
            add_stereo(buf_l, buf_r, t_beat, synth_bass(b_hz, dur_s=beat_s * 0.85), pan=0.0)

            # Acorde en contratiempo ("y") para ritmo bailable
            ch_sig = synth_offbeat_chord(chord_hz, dur_s=beat_s * 0.55)
            add_stereo(buf_l, buf_r, t_beat + beat_s * 0.5, ch_sig, pan=-0.18 if beat % 2 == 0 else 0.18)

            # Cascabeles rítmicos en corcheas
            bell_main = synth_sleigh_bell(rng, amp=0.072)
            bell_sub = synth_sleigh_bell(rng, amp=0.042)
            add_stereo(buf_l, buf_r, t_beat, bell_main, pan=-0.26 if beat % 2 == 0 else 0.26)
            add_stereo(buf_l, buf_r, t_beat + beat_s * 0.5, bell_sub, pan=0.22 if beat % 2 == 0 else -0.22)

    # Melodía protagonista con variación de timbre
    for beat_pos, note_name, dur_beats, bright in melody:
        hz = NOTE_HZ[note_name]
        sig = synth_lead_bell(hz, dur_s=max(0.24, dur_beats * beat_s * 1.15), amp=0.23, bright=bright)
        pan = math.sin(beat_pos * 0.45) * 0.22
        add_stereo(buf_l, buf_r, beat_pos * beat_s, sig, pan=pan)

    # Eco ping-pong circular para continuidad infinita sin costura entre final e inicio
    delay_samples = int(round(beat_s * 0.75 * SAMPLE_RATE))
    wet = 0.16
    src_l = buf_l[:]
    src_r = buf_r[:]
    for i in range(n_total):
        j = (i + delay_samples) % n_total
        buf_l[j] += src_r[i] * wet
        buf_r[j] += src_l[i] * wet

    interleaved = array("h")
    for i in range(n_total):
        sl = math.tanh(buf_l[i] * 1.12)
        sr = math.tanh(buf_r[i] * 1.12)
        interleaved.append(int(max(-32767, min(32767, round(sl * 32767.0)))))
        interleaved.append(int(max(-32767, min(32767, round(sr * 32767.0)))))

    with wave.open(str(wav_path), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SAMPLE_RATE)
        wf.writeframes(interleaved.tobytes())


def main() -> int:
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise RuntimeError("Se requiere ffmpeg instalado para exportar y normalizar a MP3.")

    OUT_MP3.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmpdir:
        raw_wav = Path(tmpdir) / "jingle_raw.wav"
        build_track_wav(raw_wav)
        subprocess.run(
            [
                ffmpeg,
                "-y",
                "-i",
                str(raw_wav),
                "-af",
                "loudnorm=I=-15:TP=-1.5:LRA=9",
                "-ar",
                "48000",
                "-ac",
                "2",
                "-b:a",
                "128k",
                str(OUT_MP3),
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
        )
    print(f"Generado {OUT_MP3} ({OUT_MP3.stat().st_size / 1024:.1f} KB)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
