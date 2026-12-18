import { NextResponse } from "next/server";
import { checkRateLimit, extractClientIp } from "@/lib/rateLimit";
import { getRecentCartas, saveCarta } from "@/lib/cartasStore";
import {
  calcularNivelEspirituNavideno,
  detectarIdiomaCarta,
  esContenidoInapropiado,
  generarRespuestaConIA,
} from "@/lib/santa";
import type { CartaRegistro, Lang } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_CARTA_LEN = 300;
const VALID_NAME_RE = /^(?=(?:.*\p{L}){2})[\p{L}\s.'-]+$/u;
const VALID_CITY_RE = /^(?=(?:.*\p{L}){2})[\p{L}\s.,'-]+$/u;

function sanitizeText(value: unknown): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/[<>]/g, "")
    .trim();
}

export async function GET() {
  const cartas = await getRecentCartas(5);
  return NextResponse.json(
    { cartas },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    }
  );
}

export async function POST(request: Request) {
  const ip = extractClientIp(request);
  const limit = checkRateLimit(`carta:${ip}`, 12);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Enviaste varias cartas seguidas. Espera unos segundos antes de intentar de nuevo." },
      {
        status: 429,
        headers: {
          "Retry-After": String(limit.retryAfterSec),
          "X-Content-Type-Options": "nosniff",
        },
      }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: "El formato de la solicitud no es válido." },
      { status: 400, headers: { "X-Content-Type-Options": "nosniff" } }
    );
  }

  const nombre = sanitizeText(body.nombre);
  const ciudad = sanitizeText(body.ciudad);
  const carta = sanitizeText(body.carta);
  const lang: Lang = body.lang === "en" ? "en" : "es";
  const cartaLang: Lang = detectarIdiomaCarta(carta, lang);
  const shareInMailbox = body.shareInMailbox !== false;
  const rawSpirit = Number(body.nivelEspirituNavideno);
  const nivelEspirituNavideno =
    Number.isFinite(rawSpirit) && rawSpirit >= 1 && rawSpirit <= 10
      ? Math.round(rawSpirit)
      : calcularNivelEspirituNavideno(carta);

  if (!nombre || !ciudad || !carta) {
    return NextResponse.json(
      {
        error:
          lang === "en"
            ? "Please complete your name, city, and letter before sending."
            : "Completa tu nombre, tu ciudad y tu carta para Santa antes de enviarla.",
      },
      { status: 400, headers: { "X-Content-Type-Options": "nosniff" } }
    );
  }

  if (nombre.length < 2 || nombre.length > 60 || !VALID_NAME_RE.test(nombre)) {
    return NextResponse.json(
      {
        error:
          lang === "en"
            ? "Please enter a valid name (2 to 60 letters, no numbers or symbols)."
            : "Escribe un nombre válido (entre 2 y 60 letras, sin números ni símbolos).",
      },
      { status: 400, headers: { "X-Content-Type-Options": "nosniff" } }
    );
  }

  if (ciudad.length < 2 || ciudad.length > 80 || !VALID_CITY_RE.test(ciudad)) {
    return NextResponse.json(
      {
        error:
          lang === "en"
            ? "Please enter a valid city (2 to 80 letters, no numbers or symbols)."
            : "Escribe una ciudad válida (entre 2 y 80 letras, sin números ni símbolos).",
      },
      { status: 400, headers: { "X-Content-Type-Options": "nosniff" } }
    );
  }

  if (carta.length > MAX_CARTA_LEN) {
    return NextResponse.json(
      {
        error:
          lang === "en"
            ? "Your letter cannot exceed 500 characters."
            : "Tu carta no puede superar los 500 caracteres.",
      },
      { status: 400, headers: { "X-Content-Type-Options": "nosniff" } }
    );
  }

  const respuesta = await generarRespuestaConIA({
    nombre,
    ciudad,
    carta,
    lang: cartaLang,
    nivelEspirituNavideno,
  });
  const registro: CartaRegistro = {
    id: crypto.randomUUID(),
    nombre,
    ciudad,
    carta,
    respuesta,
    creadaEn: new Date().toISOString(),
    lang: cartaLang,
    nivelEspirituNavideno,
  };

  const inapropiada = esContenidoInapropiado(carta) || esContenidoInapropiado(nombre);
  if (!inapropiada && shareInMailbox) {
    await saveCarta(registro);
  }

  return NextResponse.json(
    { carta: registro },
    {
      status: 201,
      headers: {
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    }
  );
}
