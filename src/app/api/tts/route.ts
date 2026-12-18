import { NextResponse } from "next/server";
import { checkRateLimit, extractClientIp } from "@/lib/rateLimit";
import type { Lang } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_TTS_CHARS = 800;
const DAILY_GEMINI_TTS_LIMIT = 200;
const KEY_COOLDOWN_MS = 3600_000;

interface GeminiKeyEntry {
  envName: string;
  apiKey: string;
  voices: Record<Lang, string>;
}

const KEY_SPECS: { envName: string; voices: Record<Lang, string> }[] = [
  {
    envName: "GEMINI_API_KEY_PRINCIPAL",
    voices: { es: "voice_0lo3h1vzl97v", en: "voice_34hnwkea2pzm" },
  },
  {
    envName: "GEMINI_API_KEY_SECONDARY",
    voices: { es: "voice_nzpg0iitc9iu", en: "voice_l86ldanmxv3h" },
  },
  {
    envName: "GEMINI_API_KEY",
    voices: { es: "voice_xj32cii0tqwa", en: "voice_9cekm09zbsz7" },
  },
];

const STYLE_PROMPTS: Record<Lang, string> = {
  es: "classic Latin American movie dubbing Santa Claus, warm, affectionate grandfather, slightly raspy and joyful",
  en: "classic holiday movie Santa Claus, warm, affectionate grandfather, slightly raspy and joyful",
};

const globalTtsQuota = globalThis as typeof globalThis & {
  __geminiTtsDaily?: { dayKey: string; count: number };
  __geminiTtsExhaustedKeys?: Record<string, number>;
};

function getExhaustedMap(): Record<string, number> {
  if (!globalTtsQuota.__geminiTtsExhaustedKeys) {
    globalTtsQuota.__geminiTtsExhaustedKeys = {};
  }
  return globalTtsQuota.__geminiTtsExhaustedKeys;
}

function getActiveGeminiEntries(): GeminiKeyEntry[] {
  const now = Date.now();
  const exhausted = getExhaustedMap();
  const entries: GeminiKeyEntry[] = [];
  const seenKeys = new Set<string>();

  for (const spec of KEY_SPECS) {
    const raw = process.env[spec.envName]?.trim();
    if (!raw || seenKeys.has(raw)) continue;
    seenKeys.add(raw);
    const until = exhausted[spec.envName] ?? 0;
    if (now < until) continue;
    entries.push({ envName: spec.envName, apiKey: raw, voices: spec.voices });
  }
  return entries;
}

function isGeminiTtsAvailable(): boolean {
  if (getActiveGeminiEntries().length === 0) return false;
  const dayKey = new Date().toISOString().slice(0, 10);
  if (!globalTtsQuota.__geminiTtsDaily || globalTtsQuota.__geminiTtsDaily.dayKey !== dayKey) {
    globalTtsQuota.__geminiTtsDaily = { dayKey, count: 0 };
  }
  return globalTtsQuota.__geminiTtsDaily.count < DAILY_GEMINI_TTS_LIMIT;
}

function consumeGeminiTtsQuota(): void {
  const dayKey = new Date().toISOString().slice(0, 10);
  if (!globalTtsQuota.__geminiTtsDaily || globalTtsQuota.__geminiTtsDaily.dayKey !== dayKey) {
    globalTtsQuota.__geminiTtsDaily = { dayKey, count: 0 };
  }
  globalTtsQuota.__geminiTtsDaily.count += 1;
}

function sanitizeTtsText(value: unknown): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/\s+\n/g, "\n")
    .trim();
}

async function synthesizeWithGeminiTts(
  text: string,
  lang: Lang
): Promise<{ wav: Buffer | null; allExhausted: boolean }> {
  const entries = getActiveGeminiEntries();
  if (entries.length === 0) {
    return { wav: null, allExhausted: true };
  }

  const exhausted = getExhaustedMap();
  const style = STYLE_PROMPTS[lang];
  let quotaFailures = 0;

  for (const entry of entries) {
    try {
      const res = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": entry.apiKey,
        },
        body: JSON.stringify({
          model: "gemini-3.8-flash-tts",
          input: [
            {
              type: "user_input",
              content: [
                {
                  type: "text",
                  text,
                  annotations: [{ type: "speech_metadata", style }],
                },
              ],
            },
          ],
          response_format: { type: "audio" },
          generation_config: {
            speech_config: [{ voice: entry.voices[lang] }],
          },
        }),
      });

      if (res.status === 429) {
        exhausted[entry.envName] = Date.now() + KEY_COOLDOWN_MS;
        quotaFailures += 1;
        console.warn(`[/api/tts] Cuota agotada (429) en ${entry.envName}; pasando a la siguiente.`);
        continue;
      }

      if (!res.ok) {
        console.warn(`[/api/tts] Error HTTP ${res.status} en ${entry.envName}; probando siguiente.`);
        continue;
      }

      const data = (await res.json()) as {
        steps?: { type?: string; content?: { type?: string; data?: string }[] }[];
      };
      for (const step of data.steps ?? []) {
        if (step.type === "model_output") {
          for (const c of step.content ?? []) {
            if (c.type === "audio" && c.data) {
              return { wav: Buffer.from(c.data, "base64"), allExhausted: false };
            }
          }
        }
      }
    } catch (err) {
      console.warn(`[/api/tts] Error de red en ${entry.envName}:`, err);
    }
  }

  const remaining = getActiveGeminiEntries().length;
  return { wav: null, allExhausted: remaining === 0 || quotaFailures === entries.length };
}

export async function GET() {
  return NextResponse.json(
    { available: isGeminiTtsAvailable() },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: Request) {
  const ip = extractClientIp(request);
  const limit = checkRateLimit(`tts:${ip}`, 4);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Demasiadas solicitudes de audio. Espera unos segundos." },
      {
        status: 429,
        headers: {
          "Retry-After": String(limit.retryAfterSec),
          "X-Content-Type-Options": "nosniff",
        },
      }
    );
  }

  if (!isGeminiTtsAvailable()) {
    return NextResponse.json(
      { error: "Daily voice quota reached", available: false },
      { status: 429 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const lang: Lang = body.lang === "en" ? "en" : "es";
  const text = sanitizeTtsText(body.text);

  if (!text) {
    return NextResponse.json(
      { error: lang === "en" ? "Text is required" : "Se requiere texto para leer" },
      { status: 400 }
    );
  }

  if (text.length > MAX_TTS_CHARS) {
    return NextResponse.json(
      {
        error:
          lang === "en"
            ? "Text exceeds maximum length"
            : "El texto supera el límite permitido",
      },
      { status: 400 }
    );
  }

  const { wav, allExhausted } = await synthesizeWithGeminiTts(text, lang);
  if (!wav || wav.length < 44) {
    if (allExhausted) {
      return NextResponse.json(
        { error: "Daily voice quota reached", available: false },
        { status: 429 }
      );
    }
    return NextResponse.json(
      {
        error:
          lang === "en"
            ? "Could not synthesize audio right now"
            : "No se pudo sintetizar el audio en este momento",
      },
      { status: 500 }
    );
  }

  consumeGeminiTtsQuota();

  return new NextResponse(new Uint8Array(wav), {
    status: 200,
    headers: {
      "Content-Type": "audio/wav",
      "Content-Length": String(wav.length),
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
