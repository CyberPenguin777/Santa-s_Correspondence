import type { CartaRegistro, Lang } from "./types";

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const paragraphs = text.split(/\n+/);
  const lines: string[] = [];

  for (let p = 0; p < paragraphs.length; p += 1) {
    const words = paragraphs[p].trim().split(/\s+/);
    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
    if (p < paragraphs.length - 1) lines.push("");
  }
  return lines;
}

function toSlug(value: string): string {
  return (
    value
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "amigo"
  );
}

/** Dibuja un motivo floral simétrico en uno de los 4 puntos medios del marco postal. */
function drawSideOrnament(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  angle: number
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);

  ctx.fillStyle = "#7D5A2B";
  ctx.beginPath();
  ctx.moveTo(0, 6);
  ctx.bezierCurveTo(-12, 18, -10, 34, 0, 42);
  ctx.bezierCurveTo(10, 34, 12, 18, 0, 6);
  ctx.fill();

  ctx.strokeStyle = "#335C67";
  ctx.fillStyle = "#335C67";
  ctx.lineWidth = 2.6;

  for (const dir of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(dir * 6, 4);
    ctx.bezierCurveTo(dir * 32, -8, dir * 56, 18, dir * 24, 24);
    ctx.bezierCurveTo(dir * 16, 26, dir * 12, 16, dir * 18, 12);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(dir * 26, 2);
    ctx.bezierCurveTo(dir * 62, -6, dir * 96, 12, dir * 122, 4);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(dir * 124, 4, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/** Dibuja una filigrana floral en tono vino antiguo en la esquina del papel. */
function drawCornerFlourish(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rot: number
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);

  ctx.fillStyle = "#8B1E2E";
  ctx.strokeStyle = "#8B1E2E";
  ctx.lineWidth = 2.2;

  for (const ang of [-0.65, -0.25, 0.15, 0.55]) {
    ctx.save();
    ctx.rotate(ang);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-8, 16, -6, 36, 0, 44);
    ctx.bezierCurveTo(6, 36, 8, 16, 0, 0);
    ctx.fill();
    ctx.restore();
  }

  for (const [cx1, cy1, cx2, cy2, ex, ey] of [
    [24, -6, 56, 14, 76, 3],
    [-6, 24, 14, 56, 3, 76],
  ]) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(cx1, cy1, cx2, cy2, ex, ey);
    ctx.stroke();
  }

  ctx.restore();
}

/** Dibuja silueta lineal de reno saltando en el centro del sello. */
function drawReindeerIcon(ctx: CanvasRenderingContext2D, scale: number): void {
  ctx.save();
  ctx.scale(scale, scale);
  ctx.strokeStyle = "#3A2621";
  ctx.lineWidth = 2.5;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // Lomo, cuello, cabeza y pecho
  ctx.beginPath();
  ctx.moveTo(-24, 2);
  ctx.bezierCurveTo(-16, -10, 4, -10, 14, -3);
  ctx.bezierCurveTo(19, -8, 22, -14, 24, -16);
  ctx.bezierCurveTo(31, -16, 35, -11, 30, -7);
  ctx.bezierCurveTo(26, -4, 22, -5, 19, -6);
  ctx.bezierCurveTo(18, 0, 14, 6, 10, 9);
  ctx.stroke();

  // Cola y vientre
  ctx.beginPath();
  ctx.moveTo(-24, 2);
  ctx.bezierCurveTo(-28, -2, -26, -6, -21, -2);
  ctx.moveTo(-16, 8);
  ctx.bezierCurveTo(-6, 12, 4, 12, 10, 9);
  ctx.stroke();

  // Patas traseras
  ctx.beginPath();
  ctx.moveTo(-22, 3);
  ctx.lineTo(-34, 14);
  ctx.lineTo(-31, 17);
  ctx.lineTo(-18, 8);
  ctx.moveTo(-18, 8);
  ctx.lineTo(-28, 20);
  ctx.lineTo(-25, 22);
  ctx.lineTo(-13, 10);
  ctx.stroke();

  // Patas delanteras
  ctx.beginPath();
  ctx.moveTo(10, 9);
  ctx.lineTo(21, 22);
  ctx.lineTo(24, 20);
  ctx.lineTo(14, 6);
  ctx.moveTo(14, 6);
  ctx.lineTo(28, 15);
  ctx.lineTo(30, 12);
  ctx.lineTo(17, 2);
  ctx.stroke();

  // Oreja
  ctx.beginPath();
  ctx.moveTo(21, -15);
  ctx.bezierCurveTo(18, -21, 22, -24, 24, -18);
  ctx.closePath();
  ctx.stroke();

  // Asta curva de 3 puntas
  ctx.beginPath();
  ctx.moveTo(25, -17);
  ctx.bezierCurveTo(27, -24, 23, -31, 21, -34);
  ctx.moveTo(26, -24);
  ctx.bezierCurveTo(29, -27, 30, -31, 30, -33);
  ctx.moveTo(25, -21);
  ctx.bezierCurveTo(28, -22, 31, -24, 32, -26);
  ctx.stroke();

  // Líneas interiores
  ctx.beginPath();
  ctx.moveTo(-12, 6);
  ctx.bezierCurveTo(-9, 3, -6, 1, -4, 0);
  ctx.moveTo(6, 5);
  ctx.lineTo(4, 1);
  ctx.stroke();

  ctx.restore();
}

/** Dibuja el ícono de globo de internet en el centro del sello. */
function drawGlobeIcon(ctx: CanvasRenderingContext2D, radius: number): void {
  ctx.save();
  ctx.strokeStyle = "#3A2621";
  ctx.lineWidth = 2.6;

  // Círculo exterior del globo
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.stroke();

  // Eje vertical y meridianos elípticos
  ctx.beginPath();
  ctx.moveTo(0, -radius);
  ctx.lineTo(0, radius);
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(0, 0, radius * 0.5, radius, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Ecuador y paralelos
  ctx.beginPath();
  ctx.moveTo(-radius, 0);
  ctx.lineTo(radius, 0);
  ctx.stroke();

  for (const dir of [-1, 1]) {
    const y = dir * radius * 0.48;
    const halfW = Math.sqrt(Math.max(0, radius * radius - y * y));
    ctx.beginPath();
    ctx.moveTo(-halfW, y);
    ctx.lineTo(halfW, y);
    ctx.stroke();
  }

  ctx.restore();
}

/** Dibuja texto curvo en el arco superior o inferior de un círculo centrado en (0, 0). */
function drawCircularArcText(
  ctx: CanvasRenderingContext2D,
  text: string,
  radius: number,
  arcHalfSpan: number,
  bottom: boolean
): void {
  const chars = Array.from(text);
  if (chars.length === 0) return;

  ctx.save();
  ctx.fillStyle = "#3A2621";
  ctx.font = '700 13px "Inter", system-ui, sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const step = (arcHalfSpan * 2) / Math.max(1, chars.length);
  for (let i = 0; i < chars.length; i += 1) {
    const offset = -arcHalfSpan + (i + 0.5) * step;
    ctx.save();
    if (bottom) {
      ctx.rotate(Math.PI - offset);
      ctx.translate(0, -radius);
      ctx.rotate(Math.PI);
    } else {
      ctx.rotate(offset);
      ctx.translate(0, -radius);
    }
    ctx.fillText(chars[i], 0, 0);
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Dibuja el sello circular único: círculo exterior + texto curvo superior/inferior + círculo interior + ícono central.
 */
function loadReindeerImage(): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = "/assets/brand/reindeer-seal.png";
  });
}

function drawCircularSeal(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  topText: string,
  bottomText: string,
  iconKind: "reindeer" | "globe",
  reindeerImg?: HTMLImageElement | null
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.08);
  ctx.globalAlpha = 0.84;

  const outerR = 78;
  const innerR = 48;
  const textR = (outerR + innerR) / 2;

  ctx.strokeStyle = "#3A2621";
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(0, 0, outerR, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, innerR, 0, Math.PI * 2);
  ctx.stroke();

  drawCircularArcText(ctx, topText, textR, Math.PI * 0.34, false);
  drawCircularArcText(ctx, bottomText, textR, Math.PI * 0.38, true);

  if (iconKind === "reindeer") {
    if (reindeerImg) {
      ctx.drawImage(reindeerImg, -36, -36, 72, 72);
    } else {
      drawReindeerIcon(ctx, 0.95);
    }
  } else {
    drawGlobeIcon(ctx, 29);
  }

  ctx.restore();
}

function createVerticalParchmentCanvas(
  headerLines: { text: string; color: string; bold?: boolean }[],
  bodyText: string,
  sealTopText: string,
  sealBottomText: string,
  sealIcon: "reindeer" | "globe",
  reindeerImg?: HTMLImageElement | null
): HTMLCanvasElement {
  const width = 1100;
  const minHeight = 820;
  const maxHeight = 1900;
  const canvas = document.createElement("canvas");
  canvas.width = width;

  const measureCtx = canvas.getContext("2d");
  let lines: string[] = [];
  if (measureCtx) {
    measureCtx.font = '700 62px "Tangerine", "Brush Script MT", cursive';
    lines = wrapText(measureCtx, bodyText, width - 216);
  }

  const headerEndY = 128 + headerLines.length * 38;
  const textStartY = headerEndY + 68;
  let textHeight = 0;
  for (const line of lines) {
    textHeight += line === "" ? 28 : 50;
  }

  const height = Math.max(minHeight, Math.min(maxHeight, textStartY + textHeight + 100));
  canvas.height = height;

  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  // Fondo de pergamino cálido vertical
  const bg = ctx.createRadialGradient(
    width * 0.5,
    height * 0.45,
    80,
    width * 0.5,
    height * 0.5,
    width * 0.85
  );
  bg.addColorStop(0, "#fbf1dc");
  bg.addColorStop(0.65, "#f6e7c8");
  bg.addColorStop(1, "#eddab3");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Marco doble de hoja vertical
  ctx.strokeStyle = "#335C67";
  ctx.lineWidth = 2.2;
  ctx.strokeRect(36, 36, width - 72, height - 72);
  ctx.lineWidth = 1.1;
  ctx.strokeRect(46, 46, width - 92, height - 92);

  // Ornamentos laterales y esquineros
  drawSideOrnament(ctx, width / 2, 40, 0);
  drawSideOrnament(ctx, width / 2, height - 40, Math.PI);
  drawSideOrnament(ctx, 40, height / 2, -Math.PI / 2);
  drawSideOrnament(ctx, width - 40, height / 2, Math.PI / 2);

  drawCornerFlourish(ctx, 48, 48, 0);
  drawCornerFlourish(ctx, width - 48, 48, Math.PI / 2);
  drawCornerFlourish(ctx, width - 48, height - 48, Math.PI);
  drawCornerFlourish(ctx, 48, height - 48, -Math.PI / 2);

  // Sello circular único en esquina superior derecha
  drawCircularSeal(ctx, width - 172, 168, sealTopText, sealBottomText, sealIcon, reindeerImg);

  // Encabezado igual que la interfaz (De / Para / A)
  let headerY = 128;
  for (const line of headerLines) {
    ctx.fillStyle = line.color;
    ctx.font = `${line.bold ? "700" : "500"} 26px "Inter", system-ui, sans-serif`;
    ctx.fillText(line.text, 108, headerY);
    headerY += 38;
  }

  // Línea divisoria sutil
  ctx.strokeStyle = "rgba(156, 79, 30, 0.25)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(108, headerY + 6);
  ctx.lineTo(width - 108, headerY + 6);
  ctx.stroke();

  // Cuerpo de la carta con la misma tipografía Tangerine y color #2b1b17
  ctx.fillStyle = "#2b1b17";
  ctx.font = '700 62px "Tangerine", "Brush Script MT", cursive';
  let y = headerY + 68;
  const maxY = height - 90;
  for (const line of lines) {
    if (y > maxY) break;
    if (line === "") {
      y += 28;
    } else {
      ctx.fillText(line, 108, y);
      y += 50;
    }
  }

  return canvas;
}

async function triggerCanvasDownload(
  canvas: HTMLCanvasElement,
  filename: string
): Promise<void> {
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), "image/png")
  );
  if (!blob) return;

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

async function canvasToBase64Png(canvas: HTMLCanvasElement): Promise<string | null> {
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), "image/png")
  );
  if (!blob) return null;
  const buffer = await blob.arrayBuffer();
  let binary = "";
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Genera la respuesta de Santa en PNG base64 (sin encabezado data:).
 */
export async function renderSantaPostcardBase64(
  registro: CartaRegistro,
  lang: Lang
): Promise<string | null> {
  if (typeof document === "undefined") return null;
  if (document.fonts?.ready) {
    await document.fonts.ready;
  }
  const headerLines =
    lang === "en"
      ? [
          { text: "From: Santa Claus", color: "#a31b32", bold: true },
          { text: "Origin: North Pole", color: "#5e4439" },
          { text: `To: ${registro.nombre}`, color: "#2b1b17", bold: true },
          { text: `Destination: ${registro.ciudad}`, color: "#5e4439" },
        ]
      : [
          { text: "De: Santa Claus", color: "#a31b32", bold: true },
          { text: "Desde: Polo Norte", color: "#5e4439" },
          { text: `Para: ${registro.nombre}`, color: "#2b1b17", bold: true },
          { text: `Hacia: ${registro.ciudad}`, color: "#5e4439" },
        ];
  const sealTop = lang === "en" ? "NORTH POLE" : "POLO NORTE";
  const sealBottom = lang === "en" ? "EXPRESS MAIL" : "CORREO EXPRÉS";
  const reindeerImg = await loadReindeerImage();
  const canvas = createVerticalParchmentCanvas(
    headerLines,
    registro.respuesta.textoCompleto,
    sealTop,
    sealBottom,
    "reindeer",
    reindeerImg
  );
  return canvasToBase64Png(canvas);
}

/**
 * Genera la carta del usuario en PNG base64 (sin encabezado data:).
 */
export async function renderUserLetterBase64(
  nombre: string,
  ciudad: string,
  carta: string,
  lang: Lang
): Promise<string | null> {
  if (typeof document === "undefined") return null;
  if (document.fonts?.ready) {
    await document.fonts.ready;
  }
  const safeName = nombre.trim() || (lang === "en" ? "Friend" : "Amigo");
  const safeCity = ciudad.trim() || (lang === "en" ? "Your city" : "Tu ciudad");
  const headerLines =
    lang === "en"
      ? [
          { text: `From: ${safeName}`, color: "#2b1b17", bold: true },
          { text: `City: ${safeCity}`, color: "#5e4439" },
          { text: "To: Santa Claus", color: "#a31b32", bold: true },
          { text: "Destination: North Pole", color: "#5e4439" },
        ]
      : [
          { text: `De: ${safeName}`, color: "#2b1b17", bold: true },
          { text: `Desde: ${safeCity}`, color: "#5e4439" },
          { text: "Para: Santa Claus", color: "#a31b32", bold: true },
          { text: "Hacia: Polo Norte", color: "#5e4439" },
        ];
  const sealTop = lang === "en" ? "GLOBAL MAIL" : "CORREO GLOBAL";
  const sealBottom = lang === "en" ? "EXPRESS SERVICE" : "SERVICIO EXPRÉS";
  const canvas = createVerticalParchmentCanvas(
    headerLines,
    carta.trim(),
    sealTop,
    sealBottom,
    "globe"
  );
  return canvasToBase64Png(canvas);
}

/**
 * Genera y descarga en PNG la respuesta de Santa en hoja vertical con sello de reno.
 */
export async function downloadPostcardPng(
  registro: CartaRegistro,
  lang: Lang
): Promise<void> {
  if (typeof document === "undefined") return;
  if (document.fonts?.ready) {
    await document.fonts.ready;
  }

  const headerLines =
    lang === "en"
      ? [
          { text: "From: Santa Claus", color: "#a31b32", bold: true },
          { text: "Origin: North Pole", color: "#5e4439" },
          { text: `To: ${registro.nombre}`, color: "#2b1b17", bold: true },
          { text: `Destination: ${registro.ciudad}`, color: "#5e4439" },
        ]
      : [
          { text: "De: Santa Claus", color: "#a31b32", bold: true },
          { text: "Desde: Polo Norte", color: "#5e4439" },
          { text: `Para: ${registro.nombre}`, color: "#2b1b17", bold: true },
          { text: `Hacia: ${registro.ciudad}`, color: "#5e4439" },
        ];

  const sealTop = lang === "en" ? "NORTH POLE" : "POLO NORTE";
  const sealBottom = lang === "en" ? "EXPRESS MAIL" : "CORREO EXPRÉS";

  const reindeerImg = await loadReindeerImage();
  const canvas = createVerticalParchmentCanvas(
    headerLines,
    registro.respuesta.textoCompleto,
    sealTop,
    sealBottom,
    "reindeer",
    reindeerImg
  );

  await triggerCanvasDownload(canvas, `respuesta-santa-${toSlug(registro.nombre)}.png`);
}

/**
 * Genera y descarga en PNG una copia de la carta enviada por el usuario en hoja vertical con sello global.
 */
export async function downloadUserLetterPng(
  nombre: string,
  ciudad: string,
  carta: string,
  lang: Lang
): Promise<void> {
  if (typeof document === "undefined") return;
  if (document.fonts?.ready) {
    await document.fonts.ready;
  }

  const safeName = nombre.trim() || (lang === "en" ? "Friend" : "Amigo");
  const safeCity = ciudad.trim() || (lang === "en" ? "Your city" : "Tu ciudad");

  const headerLines =
    lang === "en"
      ? [
          { text: `From: ${safeName}`, color: "#2b1b17", bold: true },
          { text: `City: ${safeCity}`, color: "#5e4439" },
          { text: "To: Santa Claus", color: "#a31b32", bold: true },
          { text: "Destination: North Pole", color: "#5e4439" },
        ]
      : [
          { text: `De: ${safeName}`, color: "#2b1b17", bold: true },
          { text: `Desde: ${safeCity}`, color: "#5e4439" },
          { text: "Para: Santa Claus", color: "#a31b32", bold: true },
          { text: "Hacia: Polo Norte", color: "#5e4439" },
        ];

  const sealTop = lang === "en" ? "GLOBAL MAIL" : "CORREO GLOBAL";
  const sealBottom = lang === "en" ? "EXPRESS SERVICE" : "SERVICIO EXPRÉS";

  const canvas = createVerticalParchmentCanvas(
    headerLines,
    carta.trim(),
    sealTop,
    sealBottom,
    "globe"
  );

  await triggerCanvasDownload(canvas, `mi-carta-para-santa-${toSlug(safeName)}.png`);
}
