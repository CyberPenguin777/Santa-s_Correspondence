import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const pwPath = process.env.PW_CORE_PATH || "/tmp/pw-demo/node_modules/playwright-core";
const { chromium } = require(pwPath);

const TARGET_URL =
  process.env.DEMO_URL || "https://correspondencia-santa-i6jfi7tywq-uc.a.run.app";

const DEMO_DIR = path.resolve(process.cwd(), "demo");
const RAW_VIDEO_DIR = path.join(DEMO_DIR, "raw");
const FINAL_MP4 = path.join(DEMO_DIR, "demo-correspondencia-santa.mp4");

const DEMO_DATA = {
  nombre: "Cyber Penguin",
  ciudad: "Yucatán",
  carta:
    "Hola Santa, paso a saludarte desde Yucatán y desearte un viaje tranquilo junto a Rodolfo y los elfos.",
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function smoothScrollToY(page, targetY, durationMs = 950) {
  await page.evaluate(
    async ({ y, duration }) => {
      const startY = window.scrollY;
      const delta = y - startY;
      const startTime = performance.now();
      await new Promise((resolve) => {
        const step = (now) => {
          const p = Math.min(1, (now - startTime) / duration);
          const eased = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
          window.scrollTo({ top: startY + delta * eased, behavior: "auto" });
          if (p < 1) {
            requestAnimationFrame(step);
          } else {
            resolve();
          }
        };
        requestAnimationFrame(step);
      });
    },
    { y: targetY, duration: durationMs }
  );
}

async function run() {
  fs.mkdirSync(RAW_VIDEO_DIR, { recursive: true });

  const browser = await chromium.launch({
    channel: "chrome",
    headless: false,
    args: ["--window-size=1280,760", "--autoplay-policy=no-user-gesture-required"],
  });

  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    acceptDownloads: true,
    recordVideo: {
      dir: RAW_VIDEO_DIR,
      size: { width: 1280, height: 720 },
    },
  });

  const page = await context.newPage();
  const video = page.video();

  try {
    console.log(`Abriendo ${TARGET_URL}...`);
    await page.goto(TARGET_URL, { waitUntil: "networkidle", timeout: 45000 });
    await sleep(2200);

    // 1. Bajar a la sección #escribir para activar el acto del hada y el cofre
    const writeTop = await page.evaluate(() => {
      const el = document.querySelector("#escribir");
      return el ? Math.round(el.getBoundingClientRect().top + window.scrollY) : 720;
    });
    await smoothScrollToY(page, writeTop, 1000);

    // Esperar a que el hada abra el cofre y aparezca el formulario en el pergamino
    await page.waitForSelector("#campo-nombre", { state: "visible", timeout: 25000 });
    await sleep(900);

    // 2. Escribir los datos solicitados: Cyber Penguin / Yucatán / carta breve original
    await page.click("#campo-nombre");
    await page.type("#campo-nombre", DEMO_DATA.nombre, { delay: 55 });
    await sleep(300);

    await page.click("#campo-ciudad");
    await page.type("#campo-ciudad", DEMO_DATA.ciudad, { delay: 55 });
    await sleep(350);

    await page.click("#campo-carta");
    await page.type("#campo-carta", DEMO_DATA.carta, { delay: 32 });
    await sleep(1000);

    // 3. Enviar carta a Santa y esperar toda la animación hasta que termine de escribir
    const sendBtn = page.locator("#escribir button", { hasText: "Enviar a Santa" });
    await sendBtn.click();

    const sceneSaveBtn = page.locator("#escribir button", {
      hasText: "Guardar la respuesta de Santa",
    });
    await sceneSaveBtn.waitFor({ state: "visible", timeout: 45000 });
    await sleep(2400);

    // 4. Bajar a #buzon ("Cartas recientes en el buzón de Santa"), abrir la carta y cerrarla
    const buzonTop = await page.evaluate(() => {
      const el = document.querySelector("#buzon");
      return el ? Math.round(el.getBoundingClientRect().top + window.scrollY) : 1440;
    });
    await smoothScrollToY(page, buzonTop, 1000);
    await sleep(1400);

    const readFirstBtn = page.locator("#buzon article button", { hasText: "Leer completa" }).first();
    await readFirstBtn.click();
    await page.waitForSelector('[role="dialog"]', { state: "visible", timeout: 8000 });
    await sleep(2600);

    await page.click('[role="dialog"] button[aria-label="Cerrar"]');
    await page.waitForSelector('[role="dialog"]', { state: "hidden", timeout: 5000 });
    await sleep(900);

    // 5. Bajar a #trineo ("Santa ya viene"), ver el video y guardar con el botón de abajo
    const trineoTop = await page.evaluate(() => {
      const el = document.querySelector("#trineo");
      return el ? Math.round(el.getBoundingClientRect().top + window.scrollY) : 2160;
    });
    await smoothScrollToY(page, trineoTop, 1000);
    await sleep(2600);

    // Asegurar que la pregunta final y los botones queden visibles abajo
    await smoothScrollToY(page, trineoTop + 170, 750);
    await sleep(1100);

    const bottomSaveReplyBtn = page.locator("#trineo button", {
      hasText: "Guardar la respuesta de Santa",
    });
    await bottomSaveReplyBtn.waitFor({ state: "visible", timeout: 5000 });

    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 10000 }),
      bottomSaveReplyBtn.click(),
    ]);
    const savedPng = path.join(DEMO_DIR, download.suggestedFilename() || "respuesta-santa.png");
    await download.saveAs(savedPng);
    console.log(`Postal guardada en: ${savedPng}`);

    await sleep(1800);
  } finally {
    await context.close();
    await browser.close();
  }

  const rawWebm = await video.path();
  execFileSync(
    "ffmpeg",
    [
      "-y",
      "-i",
      rawWebm,
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-crf",
      "20",
      "-preset",
      "medium",
      "-movflags",
      "+faststart",
      FINAL_MP4,
    ],
    { stdio: "inherit" }
  );

  fs.rmSync(RAW_VIDEO_DIR, { recursive: true, force: true });
  console.log(`Video MP4 listo en: ${FINAL_MP4}`);
}

run().catch((err) => {
  console.error("Error grabando la demostración:", err);
  process.exit(1);
});
