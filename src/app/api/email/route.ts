import { NextResponse } from "next/server";
import { Resend } from "resend";
import type { Lang } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DAILY_LIMIT = 100;
const MONTHLY_LIMIT = 3000;

const globalQuota = globalThis as typeof globalThis & {
  __resendQuotaState?: {
    dayKey: string;
    dayCount: number;
    monthKey: string;
    monthCount: number;
    exhaustedUntilMs: number;
  };
};

function getQuotaState() {
  const now = new Date();
  const dayKey = now.toISOString().slice(0, 10);
  const monthKey = now.toISOString().slice(0, 7);

  if (!globalQuota.__resendQuotaState) {
    globalQuota.__resendQuotaState = {
      dayKey,
      dayCount: 0,
      monthKey,
      monthCount: 0,
      exhaustedUntilMs: 0,
    };
  }

  const state = globalQuota.__resendQuotaState;
  if (state.dayKey !== dayKey) {
    state.dayKey = dayKey;
    state.dayCount = 0;
  }
  if (state.monthKey !== monthKey) {
    state.monthKey = monthKey;
    state.monthCount = 0;
  }
  return state;
}

function isEmailAvailable(): boolean {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) return false;

  const state = getQuotaState();
  if (Date.now() < state.exhaustedUntilMs) return false;
  if (state.dayCount >= DAILY_LIMIT || state.monthCount >= MONTHLY_LIMIT) return false;
  return true;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildSealSvg(lang: Lang, kind: "reindeer" | "globe"): string {
  const topText =
    kind === "reindeer"
      ? lang === "en"
        ? "NORTH POLE"
        : "POLO NORTE"
      : lang === "en"
        ? "GLOBAL MAIL"
        : "CORREO GLOBAL";
  const bottomText =
    kind === "reindeer"
      ? lang === "en"
        ? "EXPRESS MAIL"
        : "CORREO EXPRÉS"
      : lang === "en"
        ? "EXPRESS SERVICE"
        : "SERVICIO EXPRÉS";

  const icon =
    kind === "reindeer"
      ? `<g transform="translate(80,82) scale(0.85)" fill="none" stroke="#3A2621" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
        <path d="M-22 4 C-18 -8, 4 -8, 14 -2 C18 -10, 22 -16, 25 -18 C32 -18, 34 -12, 29 -8 C24 -5, 20 2, 14 8 C4 13, -12 12, -22 4 Z" />
        <path d="M-16 8 L-30 18 M-12 10 L-24 22 M12 8 L24 22 M16 6 L30 15" />
        <path d="M25 -18 L23 -32 M24 -24 L30 -29 M23 -28 L18 -31" />
      </g>`
      : `<g transform="translate(80,80)" fill="none" stroke="#3A2621" stroke-width="2.4">
        <circle cx="0" cy="0" r="26" />
        <line x1="0" y1="-26" x2="0" y2="26" />
        <ellipse cx="0" cy="0" rx="13" ry="26" />
        <line x1="-26" y1="0" x2="26" y2="0" />
        <line x1="-22" y1="-13" x2="22" y2="-13" />
        <line x1="-22" y1="13" x2="22" y2="13" />
      </g>`;

  return `
    <svg width="112" height="112" viewBox="0 0 160 160" xmlns="http://www.w3.org/2000/svg" style="display:block;opacity:0.84;transform:rotate(-5deg);">
      <defs>
        <path id="sealTop-${kind}" d="M 22,80 A 58,58 0 0,1 138,80" />
        <path id="sealBottom-${kind}" d="M 22,80 A 58,58 0 0,0 138,80" />
      </defs>
      <circle cx="80" cy="80" r="74" fill="none" stroke="#3A2621" stroke-width="2.4" />
      <circle cx="80" cy="80" r="46" fill="none" stroke="#3A2621" stroke-width="1.6" />
      <text fill="#3A2621" font-family="Arial, sans-serif" font-size="11" font-weight="700" letter-spacing="1.2">
        <textPath href="#sealTop-${kind}" startOffset="50%" text-anchor="middle">${topText}</textPath>
      </text>
      <text fill="#3A2621" font-family="Arial, sans-serif" font-size="11" font-weight="700" letter-spacing="1.2">
        <textPath href="#sealBottom-${kind}" startOffset="50%" text-anchor="middle">${bottomText}</textPath>
      </text>
      ${icon}
    </svg>
  `;
}

function buildParchmentCard(
  headerHtml: string,
  bodyText: string,
  sealSvg: string
): string {
  const sideOrnamentLeft = `<svg width="16" height="56" viewBox="0 0 24 84" xmlns="http://www.w3.org/2000/svg" style="display:block;"><path d="M12 24 C4 32, 4 52, 12 60 Z" fill="#7d5a2b"/><path d="M12 20 C2 10, 2 34, 12 42 C2 50, 2 74, 12 64" fill="none" stroke="#335c67" stroke-width="2.2"/><circle cx="12" cy="18" r="2.5" fill="#335c67"/><circle cx="12" cy="66" r="2.5" fill="#335c67"/></svg>`;
  const sideOrnamentRight = `<svg width="16" height="56" viewBox="0 0 24 84" xmlns="http://www.w3.org/2000/svg" style="display:block;"><path d="M12 24 C20 32, 20 52, 12 60 Z" fill="#7d5a2b"/><path d="M12 20 C22 10, 22 34, 12 42 C22 50, 22 74, 12 64" fill="none" stroke="#335c67" stroke-width="2.2"/><circle cx="12" cy="18" r="2.5" fill="#335c67"/><circle cx="12" cy="66" r="2.5" fill="#335c67"/></svg>`;

  return `
    <div style="font-family: 'Inter', Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 14px; background: #f6e7c8; color: #2b1b17;">
      <div style="padding: 8px; border: 2px solid #335c67;">
        <div style="position: relative; padding: 24px 28px; border: 1px solid #335c67;">
          <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom: 12px;">
            <tr>
              <td valign="top">${headerHtml}</td>
              <td width="116" align="right" valign="top">${sealSvg}</td>
            </tr>
          </table>
          <hr style="border: 0; border-top: 1px solid #c7a26f; margin: 14px 0;" />
          <table width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <td width="16" valign="middle">${sideOrnamentLeft}</td>
              <td style="padding: 0 10px; font-family: 'Tangerine', Georgia, cursive; font-weight: 700; white-space: pre-line; font-size: 28px; line-height: 1.35;">${escapeHtml(
                bodyText
              )}</td>
              <td width="16" valign="middle" align="right">${sideOrnamentRight}</td>
            </tr>
          </table>
        </div>
      </div>
    </div>
  `;
}

function buildEmailHtml(params: {
  nombre: string;
  ciudad: string;
  santaReply: string;
  userLetter: string;
  lang: Lang;
}): string {
  const { nombre, ciudad, santaReply, userLetter, lang } = params;

  const santaHeader = `
    <p style="margin: 0 0 4px; font-weight: bold; color: #a31b32;">${
      lang === "en" ? "From: Santa Claus" : "De: Santa Claus"
    }</p>
    <p style="margin: 0 0 4px; font-size: 13px; color: #5e4439;">${
      lang === "en" ? "Origin: North Pole" : "Desde: Polo Norte"
    }</p>
    <p style="margin: 0 0 4px; font-weight: bold;">${
      lang === "en" ? "To:" : "Para:"
    } ${escapeHtml(nombre)}</p>
    <p style="margin: 0; font-size: 13px; color: #5e4439;">${
      lang === "en" ? "Destination:" : "Hacia:"
    } ${escapeHtml(ciudad)}</p>
  `;

  const userHeader = `
    <p style="margin: 0 0 4px; font-weight: bold; color: #2b1b17;">${
      lang === "en" ? "From:" : "De:"
    } ${escapeHtml(nombre)}</p>
    <p style="margin: 0 0 4px; font-size: 13px; color: #5e4439;">${
      lang === "en" ? "City:" : "Desde:"
    } ${escapeHtml(ciudad)}</p>
    <p style="margin: 0 0 4px; font-weight: bold; color: #a31b32;">${
      lang === "en" ? "To: Santa Claus" : "Para: Santa Claus"
    }</p>
    <p style="margin: 0; font-size: 13px; color: #5e4439;">${
      lang === "en" ? "Destination: North Pole" : "Hacia: Polo Norte"
    }</p>
  `;

  const santaCard = buildParchmentCard(santaHeader, santaReply, buildSealSvg(lang, "reindeer"));
  const userCard = buildParchmentCard(userHeader, userLetter, buildSealSvg(lang, "globe"));

  return `${santaCard}<div style="height: 24px;"></div>${userCard}`;
}

export async function GET() {
  return NextResponse.json(
    { available: isEmailAvailable() },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: Request) {
  if (!isEmailAvailable()) {
    return NextResponse.json(
      { error: "Email quota reached", available: false },
      { status: 429 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const email = typeof body.email === "string" ? body.email.trim() : "";
  const nombre = typeof body.nombre === "string" ? body.nombre.trim() : "";
  const ciudad = typeof body.ciudad === "string" ? body.ciudad.trim() : "";
  const userLetter = typeof body.userLetter === "string" ? body.userLetter.trim() : "";
  const santaReply = typeof body.santaReply === "string" ? body.santaReply.trim() : "";
  const santaPngBase64 =
    typeof body.santaPngBase64 === "string" ? body.santaPngBase64.trim() : "";
  const userPngBase64 =
    typeof body.userPngBase64 === "string" ? body.userPngBase64.trim() : "";
  const lang: Lang = body.lang === "en" ? "en" : "es";

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 160) {
    return NextResponse.json(
      {
        error:
          lang === "en"
            ? "Please enter a valid email address."
            : "Escribe un correo electrónico válido.",
      },
      { status: 400 }
    );
  }

  if (!userLetter || !santaReply) {
    return NextResponse.json(
      { error: lang === "en" ? "Missing letter content." : "Falta el contenido de la carta." },
      { status: 400 }
    );
  }

  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json({ error: "Resend not configured", available: false }, { status: 503 });
  }

  const fromAddress =
    process.env.RESEND_FROM_EMAIL?.trim() || "Santa Claus <onboarding@resend.dev>";
  const subject =
    lang === "en"
      ? `Santa Claus replied to your letter, ${nombre || "Friend"}`
      : `Santa Claus respondió tu carta, ${nombre || "Amigo"}`;

  const hasInlineImages = Boolean(santaPngBase64 && userPngBase64);
  const replyHeading = lang === "en" ? "In reply to your letter:" : "En respuesta a tu carta:";
  const footerText =
    lang === "en"
      ? "North Pole Postal Service by CyberPenguin"
      : "Servicio postal del Polo Norte by CyberPenguin";

  const html = hasInlineImages
    ? `
      <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#2e141c;padding:24px 12px;font-family:Arial,sans-serif;">
        <tr>
          <td align="center">
            <table width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:580px;">
              <tr>
                <td align="center" style="padding-bottom:20px;">
                  <img src="cid:santa-reply" alt="${escapeHtml(subject)}" style="display:block;width:100%;max-width:560px;height:auto;border-radius:14px;" />
                </td>
              </tr>
              <tr>
                <td align="center" style="padding:4px 0 14px;font-size:14px;font-weight:700;color:#fff4d2;">
                  ${replyHeading}
                </td>
              </tr>
              <tr>
                <td align="center" style="padding-bottom:20px;">
                  <img src="cid:user-letter" alt="${escapeHtml(replyHeading)}" style="display:block;width:100%;max-width:560px;height:auto;border-radius:14px;" />
                </td>
              </tr>
              <tr>
                <td align="center" style="padding-top:8px;font-size:12px;color:#e6d5c3;">
                  &copy; 2026 ${footerText}
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    `
    : `
      <div style="font-family: Georgia, serif; max-width: 600px; margin: 0 auto; padding: 24px; background: #fbf1dc; color: #2b1b17; border-radius: 16px; border: 1px solid #c7a26f;">
        <p style="margin: 0 0 4px; font-weight: bold; color: #a31b32;">${
          lang === "en" ? "From: Santa Claus" : "De: Santa Claus"
        }</p>
        <p style="margin: 0 0 4px; font-size: 13px; color: #5e4439;">${
          lang === "en" ? "Origin: North Pole" : "Desde: Polo Norte"
        }</p>
        <p style="margin: 0 0 4px; font-weight: bold;">${
          lang === "en" ? "To:" : "Para:"
        } ${escapeHtml(nombre)}</p>
        <p style="margin: 0 0 16px; font-size: 13px; color: #5e4439;">${
          lang === "en" ? "Destination:" : "Hacia:"
        } ${escapeHtml(ciudad)}</p>
        <hr style="border: 0; border-top: 1px solid #c7a26f; margin: 16px 0;" />
        <div style="white-space: pre-line; font-size: 17px; line-height: 1.6;">${escapeHtml(
          santaReply
        )}</div>
        <hr style="border: 0; border-top: 1px solid #c7a26f; margin: 24px 0 16px;" />
        <p style="margin: 0 0 8px; font-size: 12px; font-weight: bold; text-transform: uppercase; color: #5e4439;">${
          lang === "en" ? "Your letter to Santa" : "Tu carta para Santa"
        }</p>
        <div style="white-space: pre-line; font-size: 15px; line-height: 1.5; color: #5e4439;">${escapeHtml(
          userLetter
        )}</div>
      </div>
    `;

  const attachments: { filename: string; content: Buffer; contentId?: string }[] = [];
  if (santaPngBase64) {
    attachments.push({
      filename: "respuesta-santa.png",
      content: Buffer.from(santaPngBase64, "base64"),
      contentId: "santa-reply",
    });
  }
  if (userPngBase64) {
    attachments.push({
      filename: "mi-carta-santa.png",
      content: Buffer.from(userPngBase64, "base64"),
      contentId: "user-letter",
    });
  }

  try {
    const resend = new Resend(apiKey);
    const { error } = await resend.emails.send({
      from: fromAddress,
      to: [email],
      subject,
      html,
      attachments: attachments.length > 0 ? attachments : undefined,
    });

    if (error) {
      const msg = error.message?.toLowerCase() || "";
      console.error("[/api/email] Resend error:", error.message);
      if (msg.includes("quota") || msg.includes("limit") || msg.includes("rate")) {
        const state = getQuotaState();
        state.exhaustedUntilMs = Date.now() + 3600_000;
        return NextResponse.json(
          {
            error:
              lang === "en"
                ? "Email service is temporarily unavailable."
                : "El servicio de correo no está disponible temporalmente.",
            available: false,
          },
          { status: 429 }
        );
      }
      return NextResponse.json(
        {
          error:
            lang === "en"
              ? "Could not send email right now."
              : "No se pudo enviar el correo en este momento.",
        },
        { status: 500 }
      );
    }

    const state = getQuotaState();
    state.dayCount += 1;
    state.monthCount += 1;

    return NextResponse.json(
      { ok: true, available: isEmailAvailable() },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[/api/email] Error:", err);
    return NextResponse.json(
      { error: lang === "en" ? "Could not send email." : "No se pudo enviar el correo." },
      { status: 500 }
    );
  }
}
