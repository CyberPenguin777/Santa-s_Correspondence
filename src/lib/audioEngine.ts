/**
 * Motor de audio basado en Web Audio API para bucle continuo sin cortes en la música navideña,
 * efectos procedurales de chispas y sonido de lápiz sobre papel, con fallback a HTMLAudioElement.
 */

let audioCtx: AudioContext | null = null;
let musicBuffer: AudioBuffer | null = null;
let musicLoadPromise: Promise<AudioBuffer | null> | null = null;
let musicSource: AudioBufferSourceNode | null = null;
let musicGain: GainNode | null = null;
let musicIsPlaying = false;
let musicFallbackAudio: HTMLAudioElement | null = null;

let pencilAudio: HTMLAudioElement | null = null;
let pencilBuffer: AudioBuffer | null = null;
let pencilLoadPromise: Promise<AudioBuffer | null> | null = null;
let pencilSource: AudioBufferSourceNode | null = null;
let pencilGain: GainNode | null = null;
let pencilIsPlaying = false;
let ttsAudio: HTMLAudioElement | null = null;
let santaIntroAudio: HTMLAudioElement | null = null;
let ttsActive = false;
let currentTargetVolume = 0.65;

function getMusicGainMultiplier(): number {
  return ttsActive ? 0.1 : 0.34;
}

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!audioCtx) {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Ctx) {
      audioCtx = new Ctx();
    }
  }
  return audioCtx;
}

export function ensureAudioContext(): AudioContext | null {
  const ctx = getAudioContext();
  if (ctx && ctx.state === "suspended") {
    ctx.resume().catch(() => undefined);
  }
  return ctx;
}

export function isMusicPlaying(): boolean {
  return musicIsPlaying;
}

export function preloadMusic(): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  if (!musicBuffer && !musicLoadPromise) {
    musicLoadPromise = fetch("/assets/audio/christmas-ambient.mp3")
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((arr) => (arr ? ctx.decodeAudioData(arr) : null))
      .then((decoded) => {
        musicBuffer = decoded;
        return decoded;
      })
      .catch(() => null);
  }

  if (!pencilBuffer && !pencilLoadPromise) {
    pencilLoadPromise = fetch("/assets/audio/pencil-writing.mp3")
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((arr) => (arr ? ctx.decodeAudioData(arr) : null))
      .then((decoded) => {
        pencilBuffer = decoded;
        return decoded;
      })
      .catch(() => null);
  }
}

function startWebAudioBufferLoop(ctx: AudioContext, buf: AudioBuffer, volume01: number): boolean {
  if (musicIsPlaying) {
    if (musicGain) {
      musicGain.gain.setTargetAtTime(volume01 * getMusicGainMultiplier(), ctx.currentTime, 0.08);
    }
    return true;
  }

  try {
    const source = ctx.createBufferSource();
    source.buffer = buf;
    source.loop = true;

    const gain = ctx.createGain();
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(
      Math.max(0.0001, volume01 * getMusicGainMultiplier()),
      now + 0.45
    );

    source.connect(gain);
    gain.connect(ctx.destination);
    source.start(0);

    musicSource = source;
    musicGain = gain;
    musicIsPlaying = true;
    return true;
  } catch {
    return false;
  }
}

function startFallbackElement(volume01: number, onStarted?: () => void): void {
  if (!musicFallbackAudio) {
    const el = new Audio("/assets/audio/christmas-ambient.mp3");
    el.loop = true;
    musicFallbackAudio = el;
  }
  musicFallbackAudio.volume = volume01 * getMusicGainMultiplier();
  musicFallbackAudio
    .play()
    .then(() => {
      musicIsPlaying = true;
      onStarted?.();
    })
    .catch(() => undefined);
}

export function unlockAndStartMusic(volume01: number, onStarted?: () => void): void {
  currentTargetVolume = volume01;
  if (volume01 <= 0) return;

  preloadMusic();
  const ctx = ensureAudioContext();

  if (ctx && ctx.state === "running" && musicBuffer) {
    if (startWebAudioBufferLoop(ctx, musicBuffer, volume01)) {
      onStarted?.();
    }
    return;
  }

  if (ctx) {
    const tryAttach = () => {
      if (ctx.state !== "running" || currentTargetVolume <= 0) return;
      if (musicBuffer) {
        if (startWebAudioBufferLoop(ctx, musicBuffer, currentTargetVolume)) {
          onStarted?.();
        }
      } else if (musicLoadPromise) {
        void musicLoadPromise.then((buf) => {
          if (buf && ctx.state === "running" && currentTargetVolume > 0) {
            if (startWebAudioBufferLoop(ctx, buf, currentTargetVolume)) {
              onStarted?.();
            }
          }
        });
      }
    };

    if (ctx.state === "suspended") {
      ctx
        .resume()
        .then(tryAttach)
        .catch(() => startFallbackElement(volume01, onStarted));
    } else {
      tryAttach();
    }
    return;
  }

  startFallbackElement(volume01, onStarted);
}

export function setMusicVolume(volume01: number): void {
  currentTargetVolume = volume01;
  const ctx = getAudioContext();

  if (musicGain && ctx) {
    const now = ctx.currentTime;
    musicGain.gain.cancelScheduledValues(now);
    if (volume01 <= 0) {
      musicGain.gain.setTargetAtTime(0.0, now, 0.06);
    } else {
      if (ctx.state === "suspended") {
        ctx.resume().catch(() => undefined);
      }
      musicGain.gain.setTargetAtTime(volume01 * getMusicGainMultiplier(), now, 0.08);
    }
  }

  if (musicFallbackAudio) {
    musicFallbackAudio.volume = volume01 * getMusicGainMultiplier();
    if (volume01 <= 0) {
      musicFallbackAudio.pause();
    } else if (musicIsPlaying && !document.hidden) {
      musicFallbackAudio.play().catch(() => undefined);
    }
  }
}

export function pauseAllAudio(): void {
  if (audioCtx && audioCtx.state === "running") {
    audioCtx.suspend().catch(() => undefined);
  }
  musicFallbackAudio?.pause();
  pencilAudio?.pause();
  santaIntroAudio?.pause();
  ttsAudio?.pause();
}

export function resumeMusicIfActive(volume01: number): void {
  if (volume01 <= 0 || !musicIsPlaying) return;
  if (audioCtx && audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => undefined);
  }
  if (musicFallbackAudio) {
    musicFallbackAudio.volume = volume01 * getMusicGainMultiplier();
    musicFallbackAudio.play().catch(() => undefined);
  }
}

export function playSparkleTone(volume01: number): void {
  if (volume01 <= 0) return;
  const ctx = ensureAudioContext();
  if (!ctx || ctx.state !== "running") return;

  const now = ctx.currentTime;
  const notes = [659.25, 880, 1046.5, 1318.5];
  notes.forEach((f, idx) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(f, now + idx * 0.055);
    gain.gain.setValueAtTime(0.0001, now + idx * 0.055);
    gain.gain.exponentialRampToValueAtTime(0.045 * volume01, now + idx * 0.055 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.055 + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + idx * 0.055);
    osc.stop(now + idx * 0.055 + 0.3);
  });
}

export function startPencilSound(volume01: number): void {
  if (volume01 <= 0) return;
  preloadMusic();
  const ctx = ensureAudioContext();

  const startWebAudioPencil = (buf: AudioBuffer) => {
    if (!ctx || pencilIsPlaying) return;
    try {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(Math.max(0.0001, volume01 * 0.72), ctx.currentTime);
      src.connect(gain);
      gain.connect(ctx.destination);
      src.start(0);
      pencilSource = src;
      pencilGain = gain;
      pencilIsPlaying = true;
    } catch {
      // Fallback below
    }
  };

  if (ctx && ctx.state === "running") {
    if (pencilBuffer) {
      startWebAudioPencil(pencilBuffer);
      return;
    }
    if (pencilLoadPromise) {
      pencilIsPlaying = false;
      void pencilLoadPromise.then((buf) => {
        if (buf && ctx.state === "running") {
          startWebAudioPencil(buf);
        }
      });
      return;
    }
  }

  if (!pencilAudio) {
    const a = new Audio("/assets/audio/pencil-writing.mp3");
    a.loop = true;
    pencilAudio = a;
  }
  pencilAudio.volume = Math.min(1, volume01 * 0.72);
  pencilAudio.play().catch(() => undefined);
}

export function setPencilVolume(volume01: number, isWriting: boolean): void {
  const ctx = getAudioContext();
  if (pencilGain && ctx) {
    pencilGain.gain.setTargetAtTime(volume01 <= 0 ? 0.0 : volume01 * 0.72, ctx.currentTime, 0.05);
  }
  if (!pencilAudio) return;
  pencilAudio.volume = Math.min(1, volume01 * 0.72);
  if (volume01 <= 0) {
    pencilAudio.pause();
  } else if (isWriting && !document.hidden) {
    pencilAudio.play().catch(() => undefined);
  }
}

export function stopPencilSound(): void {
  pencilIsPlaying = false;
  if (pencilSource) {
    try {
      pencilSource.stop();
      pencilSource.disconnect();
    } catch {
      // Already stopped
    }
    pencilSource = null;
  }
  if (pencilGain) {
    try {
      pencilGain.disconnect();
    } catch {
      // Ignore
    }
    pencilGain = null;
  }
  if (!pencilAudio) return;
  pencilAudio.pause();
  pencilAudio.currentTime = 0;
}

export function stopTtsAudio(): void {
  if (santaIntroAudio) {
    santaIntroAudio.onended = null;
    santaIntroAudio.onerror = null;
    santaIntroAudio.pause();
    santaIntroAudio.currentTime = 0;
    santaIntroAudio = null;
  }
  if (ttsAudio) {
    ttsAudio.onended = null;
    ttsAudio.onerror = null;
    ttsAudio.pause();
    ttsAudio.currentTime = 0;
    ttsAudio = null;
  }
  if (ttsActive) {
    ttsActive = false;
    setMusicVolume(currentTargetVolume);
  }
}

export function setTtsVolume(volume01: number): void {
  const clamped = Math.min(1, Math.max(0, volume01));
  if (santaIntroAudio) {
    santaIntroAudio.volume = clamped * 0.85;
  }
  if (ttsAudio) {
    ttsAudio.volume = clamped;
  }
}

export function playSantaIntroEffect(volume01: number): Promise<void> {
  return new Promise((resolve) => {
    if (volume01 <= 0) {
      resolve();
      return;
    }
    const audio = new Audio("/assets/audio/santa-hohoho.mp3");
    audio.volume = Math.min(1, volume01) * 0.85;
    santaIntroAudio = audio;
    ttsActive = true;
    setMusicVolume(currentTargetVolume);

    const done = () => {
      if (santaIntroAudio === audio) {
        santaIntroAudio = null;
      }
      resolve();
    };

    audio.onended = done;
    audio.onerror = done;
    audio.play().catch(done);
  });
}

export async function playTtsAudio(
  audioUrl: string,
  volume01: number,
  onEnded?: () => void
): Promise<boolean> {
  stopTtsAudio();
  const audio = new Audio(audioUrl);
  audio.volume = volume01 > 0 ? Math.min(1, volume01) : 0.85;
  ttsAudio = audio;
  ttsActive = true;
  setMusicVolume(currentTargetVolume);

  const finish = () => {
    if (ttsAudio === audio) {
      ttsAudio = null;
    }
    if (ttsActive) {
      ttsActive = false;
      setMusicVolume(currentTargetVolume);
    }
    onEnded?.();
  };

  audio.onended = finish;
  audio.onerror = finish;

  try {
    await audio.play();
    return true;
  } catch {
    finish();
    return false;
  }
}

export function disposeAudioEngine(): void {
  try {
    musicSource?.stop();
  } catch {
    // ya detenido
  }
  musicSource = null;
  musicGain = null;
  musicIsPlaying = false;
  musicFallbackAudio?.pause();
  pencilAudio?.pause();
  stopTtsAudio();
}
