#!/usr/bin/env node
/**
 * Renderiza mediante Google Chrome Headless + Three.js:
 *   1. public/favicon.ico (64x64 ICO con ícono de pluma carmesí)
 *   2. public/assets/images/hero-north-pole.webp (1600x900)
 *   3. public/assets/images/workshop-backdrop.webp (1280x900)
 *   4. public/assets/images/reindeer-snowman-poster.webp + public/assets/video/reindeer-snowman.mp4 (760x760, 30 fps)
 *   5. public/assets/images/santa-sleigh-finale-poster.webp + public/assets/video/santa-sleigh-finale.mp4 (1280x720, 30 fps, 8 s)
 *
 * Uso:
 *   node scripts/render_media_assets.mjs
 */

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn, execFileSync } from "node:child_process";

const ROOT = process.cwd();
const WORKSHOP_ONLY = process.argv.includes("--workshop-only");
const FINALE_ONLY = process.argv.includes("--finale-only");
const HERO_ONLY = process.argv.includes("--hero-only");
const CHROME_BIN = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const MODELS_DIR = path.join(ROOT, "public", "assets", "models", "optimized");
const THREE_DIR = path.join(ROOT, "node_modules", "three");

const OUT_FAVICON_ICO = path.join(ROOT, "public", "favicon.ico");
const OUT_HERO = path.join(ROOT, "public", "assets", "images", "hero-north-pole.webp");
const OUT_WORKSHOP = path.join(ROOT, "public", "assets", "images", "workshop-backdrop.webp");
const OUT_REINDEER_POSTER = path.join(ROOT, "public", "assets", "images", "reindeer-snowman-poster.webp");
const OUT_REINDEER_VIDEO = path.join(ROOT, "public", "assets", "video", "reindeer-snowman.mp4");
const OUT_FINALE_POSTER = path.join(ROOT, "public", "assets", "images", "santa-sleigh-finale-poster.webp");
const OUT_FINALE_VIDEO = path.join(ROOT, "public", "assets", "video", "santa-sleigh-finale.mp4");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".glb": "model/gltf-binary",
  ".wasm": "application/wasm",
  ".json": "application/json",
  ".png": "image/png",
};

const RENDER_HTML = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <script type="importmap">
    {
      "imports": {
        "three": "/three/build/three.module.js",
        "three/addons/": "/three/examples/jsm/"
      }
    }
  </script>
</head>
<body style="margin:0;background:#120810;overflow:hidden;">
<script type="module">
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);

async function postBlob(name, canvas, mime = "image/png", quality = 0.92) {
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, mime, quality));
  const res = await fetch("/frame?name=" + encodeURIComponent(name), {
    method: "POST",
    body: blob,
  });
  if (!res.ok) throw new Error("Upload failed: " + name);
}

function cloneWithShadows(sceneObj) {
  const clone = SkeletonUtils.clone(sceneObj);
  clone.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return clone;
}

function tintGift(giftObj, boxHex, ribbonHex) {
  giftObj.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const mat = o.material.clone();
    const n = o.name.toLowerCase();
    if (n.includes("ribbon") || n.includes("bow")) {
      mat.color.set(ribbonHex);
    } else {
      mat.color.set(boxHex);
    }
    o.material = mat;
  });
}

function addHarnessStrap(parent, startVec, endVec, sag = 0.025) {
  const mid = startVec.clone().lerp(endVec, 0.5);
  mid.y -= sag;
  const curve = new THREE.QuadraticBezierCurve3(startVec, mid, endVec);
  const geo = new THREE.TubeGeometry(curve, 16, 0.0085, 6, false);
  const mat = new THREE.MeshStandardMaterial({ color: "#B82936", roughness: 0.45 });
  parent.add(new THREE.Mesh(geo, mat));
}

function addReindeerHarness(reindeerRoot) {
  const strapMat = new THREE.MeshStandardMaterial({ color: "#A31B32", roughness: 0.5 });
  const bellMat = new THREE.MeshStandardMaterial({ color: "#E6B655", metalness: 0.65, roughness: 0.25 });

  // Cincha vertical abrazando el torso en el plano XY (rotation.x = 0)
  const girth = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.013, 10, 26), strapMat);
  girth.position.set(0, 0.495, 0.04);
  girth.scale.set(1.0, 1.07, 1.0);
  reindeerRoot.add(girth);

  // Pechera ajustada en la base del cuello
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.116, 0.013, 10, 26), strapMat);
  collar.position.set(0, 0.515, 0.215);
  collar.rotation.x = 0.42;
  reindeerRoot.add(collar);

  // Correas laterales cortas uniendo pechera y cincha, más aros dorados de amarre exterior
  for (const sx of [-1, 1]) {
    addHarnessStrap(
      reindeerRoot,
      new THREE.Vector3(sx * 0.114, 0.505, 0.21),
      new THREE.Vector3(sx * 0.145, 0.495, 0.04),
      0.008
    );
    const bell = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 8), bellMat);
    bell.position.set(sx * 0.146, 0.495, 0.04);
    reindeerRoot.add(bell);
  }
}

function waveCycle(p, offset) {
  const u = (p + offset) % 1;
  if (u < 0.34) {
    const s = Math.sin((u / 0.34) * Math.PI);
    return {
      lift: s,
      osc: s * Math.sin(u * Math.PI * 16),
      look: s,
    };
  }
  if (u > 0.54 && u < 0.86) {
    const k = (u - 0.54) / 0.32;
    const s = Math.sin(k * Math.PI);
    return {
      lift: s,
      osc: s * Math.sin(k * Math.PI * 16),
      look: s,
    };
  }
  return { lift: 0, osc: 0, look: 0 };
}

function createPeriodicSnow(count, width, height, depth, seedOffset = 0) {
  const items = [];
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const s1 = Math.abs(Math.sin((i + seedOffset) * 12.9898) * 43758.5453) % 1;
    const s2 = Math.abs(Math.sin((i + seedOffset) * 78.233) * 19341.12) % 1;
    const s3 = Math.abs(Math.sin((i + seedOffset) * 39.425) * 28411.77) % 1;
    items.push({
      x0: (s1 - 0.5) * width,
      y0: s2 * height,
      z0: (s3 - 0.5) * depth,
      cycles: 1 + (i % 2),
      phase: s1 * Math.PI * 2,
    });
    positions[i * 3] = items[i].x0;
    positions[i * 3 + 1] = items[i].y0;
    positions[i * 3 + 2] = items[i].z0;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color: "#FFF9EE",
    size: 0.085,
    transparent: true,
    opacity: 0.86,
  });
  const points = new THREE.Points(geo, mat);
  return {
    points,
    update(p) {
      const attr = geo.getAttribute("position");
      for (let i = 0; i < count; i++) {
        const it = items[i];
        const y = ((it.y0 - p * height * it.cycles) % height + height) % height - height * 0.15;
        const x = it.x0 + Math.sin(p * Math.PI * 2 + it.phase) * 0.25;
        attr.setXYZ(i, x, y, it.z0);
      }
      attr.needsUpdate = true;
    },
  };
}

async function renderFaviconPng() {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext("2d");
  ctx.clearRect(0, 0, 64, 64);
  ctx.beginPath();
  ctx.arc(32, 32, 30, 0, Math.PI * 2);
  ctx.fillStyle = "#A31B32";
  ctx.fill();

  const img = new Image();
  const svgStr = \`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">
    <circle cx="32" cy="32" r="30" fill="#A31B32" />
    <g fill="none" stroke="#FFF4D2" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" transform="translate(14 14) scale(1.5)">
      <path d="M12.67 19a2 2 0 0 0 1.416-.588l6.154-6.172a6 6 0 0 0-8.49-8.49L5.586 9.914A2 2 0 0 0 5 11.328V18a1 1 0 0 0 1 1z" />
      <path d="M16 8 2 22" />
      <path d="M17.5 15H9" />
    </g>
  </svg>\`;
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svgStr);
  await new Promise((res) => { img.onload = res; });
  ctx.drawImage(img, 0, 0, 64, 64);
  await postBlob("favicon64.png", c, "image/png");
}

async function run() {
  await renderFaviconPng();

  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.24;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  document.body.appendChild(renderer.domElement);

  const [
    finaleGltf,
    waitSceneGltf,
    sleighGltf,
    santaGltf,
    mrsGltf,
    elfGltf,
    reindeerGltf,
    snowmanGltf,
    giftGltf,
    pineGltf,
  ] = await Promise.all([
    loader.loadAsync("/models/escenas/north-pole-finale-scene.glb"),
    loader.loadAsync("/models/escenas/santa-scene-waiting.glb"),
    loader.loadAsync("/models/elementos/sleigh.glb"),
    loader.loadAsync("/models/elementos/santa-claus.glb"),
    loader.loadAsync("/models/elementos/mrs-claus.glb"),
    loader.loadAsync("/models/elementos/christmas-elf.glb"),
    loader.loadAsync("/models/elementos/reindeer.glb"),
    loader.loadAsync("/models/elementos/snowman.glb"),
    loader.loadAsync("/models/elementos/gift-box.glb"),
    loader.loadAsync("/models/elementos/snowy-pine.glb"),
  ]);

  // 1. Hero estático (1600x900) usando los pinos redondeados snowy-pine.glb y arnés bilateral simétrico
  if (!${WORKSHOP_ONLY || FINALE_ONLY ? "true" : "false"}) {
  renderer.setSize(1600, 900, false);
  const heroScene = new THREE.Scene();
  heroScene.background = new THREE.Color("#130B14");
  heroScene.fog = new THREE.FogExp2("#130B14", 0.036);
  const heroCam = new THREE.PerspectiveCamera(42, 1600 / 900, 0.1, 60);
  heroCam.position.set(0.5, 1.5, 4.3);
  heroCam.lookAt(0, 0.65, 0.05);

  heroScene.add(new THREE.HemisphereLight("#FFD9B3", "#2A1526", 1.25));
  const heroDir = new THREE.DirectionalLight("#FFE7C4", 1.35);
  heroDir.position.set(2.8, 4.2, 3.6);
  heroDir.castShadow = true;
  heroScene.add(heroDir);
  const heroLamp = new THREE.PointLight("#FFB84D", 3.6, 10, 1.3);
  heroLamp.position.set(-1.1, 1.5, 1.1);
  heroScene.add(heroLamp);

  const heroBase = cloneWithShadows(finaleGltf.scene);
  let heroSleighObj = null;
  let heroReindeerObj = null;
  heroBase.traverse((o) => {
    if (o.name.startsWith("PineTree") || o.name === "GoldenReins") o.visible = false;
    if (o.name === "SleighInstance") heroSleighObj = o;
    if (o.name === "ReindeerInstance") heroReindeerObj = o;
  });
  heroScene.add(heroBase);

  if (heroSleighObj && heroReindeerObj) {
    addReindeerHarness(heroReindeerObj);
    heroBase.updateMatrixWorld(true);
    for (const sx of [-1, 1]) {
      const startW = new THREE.Vector3(sx * 0.385, 0.31, 0.85).applyMatrix4(heroSleighObj.matrixWorld);
      const endW = new THREE.Vector3(sx * 0.146, 0.495, 0.04).applyMatrix4(heroReindeerObj.matrixWorld);
      addHarnessStrap(heroScene, startW, endW, 0.024);
    }
  }

  const heroPines = [
    [-2.7, 0.0, -2.2, 1.35],
    [-1.4, 0.0, -2.8, 1.55],
    [-0.1, 0.0, -3.1, 1.25],
    [1.4, 0.0, -2.5, 1.65],
    [2.7, 0.0, -2.1, 1.30],
  ];
  for (const [x, y, z, s] of heroPines) {
    const p = cloneWithShadows(pineGltf.scene);
    p.position.set(x, y, z);
    p.scale.setScalar(s);
    heroScene.add(p);
  }
  renderer.render(heroScene, heroCam);
  await postBlob("hero.webp", renderer.domElement, "image/webp", 0.86);
  if (${HERO_ONLY ? "true" : "false"}) {
    await fetch("/done", { method: "POST" });
    return;
  }
  }

  // 2. Fondo estático panorámico ultra-ancho del taller de Santa (2700x900, 3:1)
  // Cámara idéntica a SantaScene3D.tsx: fov 36, pos (0.06, 1.28, 2.52), lookAt (0, 0.72, 0.06)
  if (!${FINALE_ONLY || HERO_ONLY ? "true" : "false"}) {
  renderer.setSize(2700, 900, false);
  const wsScene = new THREE.Scene();
  wsScene.background = new THREE.Color("#3D1821");
  const wsCam = new THREE.PerspectiveCamera(36, 2700 / 900, 0.1, 40);
  wsCam.position.set(0.06, 1.28, 2.52);
  wsCam.lookAt(0, 0.72, 0.06);

  wsScene.add(new THREE.AmbientLight("#FFE4C4", 1.15));
  wsScene.add(new THREE.HemisphereLight("#FFF0D4", "#6B2E38", 1.25));
  const wsDir = new THREE.DirectionalLight("#FFD8A8", 1.45);
  wsDir.position.set(1.3, 2.2, 3.4);
  wsDir.castShadow = true;
  wsScene.add(wsDir);
  const wsCandleLight = new THREE.PointLight("#FFB84D", 4.4, 8.5, 1.0);
  wsCandleLight.position.set(-0.42, 0.85, 0.25);
  wsScene.add(wsCandleLight);
  const wsFill = new THREE.PointLight("#FFCA7A", 1.35, 6.5, 1.2);
  wsFill.position.set(0.95, 1.25, 1.55);
  wsScene.add(wsFill);

  const wsRoot = cloneWithShadows(waitSceneGltf.scene);
  const hidePrefixes = ["SantaInstance", "ChairInstance", "SantaQuillInstance", "ActiveParchment", "WrittenInkLines"];
  wsRoot.traverse((o) => {
    if (hidePrefixes.some((pfx) => o.name.startsWith(pfx))) {
      o.visible = false;
    }
    if (!o.isMesh || !o.material) return;
    const n = o.name.toLowerCase();
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const mat of mats) {
      if (!mat.isMeshStandardMaterial) continue;
      if (n.includes("wall")) {
        mat.color.set("#6B2433");
        mat.roughness = 0.85;
      } else if (n.includes("wainscot")) {
        mat.color.set("#521B27");
        mat.roughness = 0.78;
      } else if (n.includes("tabletop") || n.includes("desk")) {
        mat.color.set("#9C4F1E");
        mat.roughness = 0.56;
      } else if (n.includes("candleflame")) {
        mat.emissive.set("#FFB84D");
        mat.emissiveIntensity = 1.9;
      }
    }
  });
  wsScene.add(wsRoot);

  // Extensión continua de pared trasera, pared derecha, zócalo y suelo para cerrar el cuarto en 16:9
  const extWallMat = new THREE.MeshStandardMaterial({ color: "#6B2433", roughness: 0.85 });
  const extWainMat = new THREE.MeshStandardMaterial({ color: "#521B27", roughness: 0.78 });

  const extWall = new THREE.Mesh(new THREE.BoxGeometry(10, 3.2, 0.08), extWallMat);
  extWall.position.set(0, 1.6, -1.21);
  extWall.receiveShadow = true;
  wsScene.add(extWall);

  const extWainscot = new THREE.Mesh(new THREE.BoxGeometry(10, 0.815, 0.10), extWainMat);
  extWainscot.position.set(0, 0.4075, -1.20);
  extWainscot.receiveShadow = true;
  wsScene.add(extWainscot);

  const extRightWall = new THREE.Mesh(new THREE.BoxGeometry(0.10, 3.2, 5.2), extWallMat);
  extRightWall.position.set(1.74, 1.6, 0.9);
  extRightWall.receiveShadow = true;
  wsScene.add(extRightWall);

  const extRightWainscot = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.815, 5.2), extWainMat);
  extRightWainscot.position.set(1.72, 0.4075, 0.9);
  extRightWainscot.receiveShadow = true;
  wsScene.add(extRightWainscot);

  const extLeftWall = new THREE.Mesh(new THREE.BoxGeometry(0.10, 3.2, 5.2), extWallMat);
  extLeftWall.position.set(-1.74, 1.6, 0.9);
  extLeftWall.receiveShadow = true;
  wsScene.add(extLeftWall);

  const extLeftWainscot = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.815, 5.2), extWainMat);
  extLeftWainscot.position.set(-1.72, 0.4075, 0.9);
  extLeftWainscot.receiveShadow = true;
  wsScene.add(extLeftWainscot);

  const extFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(10, 6),
    new THREE.MeshStandardMaterial({ color: "#68131A", roughness: 0.88 })
  );
  extFloor.rotation.x = -Math.PI / 2;
  extFloor.position.set(0, -0.004, 0.2);
  extFloor.receiveShadow = true;
  wsScene.add(extFloor);

  // Muchos regalos apilados detrás y a ambos costados para llenar la vista panorámica 16:9
  const workshopGifts = [
    { pos: [-1.05, 0.0, -0.75], rot: 0.3, sc: 1.05, box: "#B8253A", rib: "#F4C95D" },
    { pos: [-0.82, 0.0, -0.92], rot: -0.25, sc: 1.15, box: "#3F5E3A", rib: "#FFF3D6" },
    { pos: [-0.88, 0.42, -0.82], rot: 0.18, sc: 0.78, box: "#D97B29", rib: "#A31B32" },
    { pos: [0.76, 0.0, -0.88], rot: -0.4, sc: 1.12, box: "#A31B32", rib: "#F4C95D" },
    { pos: [1.08, 0.0, -0.68], rot: 0.25, sc: 0.96, box: "#3F5E3A", rib: "#F4C95D" },
    { pos: [0.92, 0.40, -0.78], rot: 0.5, sc: 0.72, box: "#E6A23C", rib: "#A31B32" },
    { pos: [-1.18, 0.0, 0.18], rot: 0.42, sc: 0.86, box: "#3F5E3A", rib: "#F4C95D" },
    { pos: [1.14, 0.0, 0.24], rot: -0.35, sc: 0.88, box: "#B8253A", rib: "#FFF3D6" },
    { pos: [0.68, 0.0, 0.64], rot: -0.45, sc: 0.75, box: "#D97B29", rib: "#FFF3D6" },
    { pos: [-1.52, 0.0, -0.35], rot: 0.22, sc: 1.02, box: "#A31B32", rib: "#F4C95D" },
    { pos: [-1.42, 0.0, 0.52], rot: -0.30, sc: 0.88, box: "#E6A23C", rib: "#A31B32" },
    { pos: [1.50, 0.0, -0.32], rot: -0.24, sc: 1.04, box: "#3F5E3A", rib: "#FFF3D6" },
    { pos: [1.46, 0.0, 0.54], rot: 0.36, sc: 0.90, box: "#B8253A", rib: "#F4C95D" },
  ];
  for (const gSpec of workshopGifts) {
    const g = cloneWithShadows(giftGltf.scene);
    tintGift(g, gSpec.box, gSpec.rib);
    g.position.set(gSpec.pos[0], gSpec.pos[1], gSpec.pos[2]);
    g.rotation.set(0, gSpec.rot, 0);
    g.scale.setScalar(gSpec.sc);
    wsScene.add(g);
  }

  renderer.render(wsScene, wsCam);
  await postBlob("workshop-backdrop.webp", renderer.domElement, "image/webp", 0.88);
  }

  if (${WORKSHOP_ONLY ? "true" : "false"}) {
    await fetch("/done", { method: "POST" });
    return;
  }

  // 3. Video de Reno + Muñeco de nieve + Regalos + Pinos + Nieve cayendo (760x760, 166 frames)
  if (!${FINALE_ONLY ? "true" : "false"}) {
  renderer.setSize(760, 760, false);
  const rsScene = new THREE.Scene();
  rsScene.background = new THREE.Color("#140D1A");
  rsScene.fog = new THREE.FogExp2("#140D1A", 0.045);

  const rsCam = new THREE.PerspectiveCamera(40, 760 / 760, 0.1, 45);
  rsCam.position.set(0.0, 1.38, 3.85);
  rsCam.lookAt(0.0, 0.62, 0.0);

  rsScene.add(new THREE.AmbientLight("#FFE8CC", 1.1));
  rsScene.add(new THREE.HemisphereLight("#FFF1D6", "#2B1D33", 1.25));
  const rsKey = new THREE.DirectionalLight("#FFE4B8", 1.45);
  rsKey.position.set(2.4, 4.0, 3.6);
  rsKey.castShadow = true;
  rsScene.add(rsKey);

  // Suelo de nieve blanco amplio
  const rsSnowFloor = new THREE.Mesh(
    new THREE.CircleGeometry(7.5, 48),
    new THREE.MeshStandardMaterial({ color: "#F5F2EE", roughness: 0.92 })
  );
  rsSnowFloor.rotation.x = -Math.PI / 2;
  rsSnowFloor.receiveShadow = true;
  rsScene.add(rsSnowFloor);

  // Pinos snowy-pine.glb detrás
  for (const [px, pz, sc] of [
    [-2.4, -2.5, 1.25],
    [-1.1, -3.0, 1.45],
    [0.3, -3.1, 1.35],
    [1.7, -2.6, 1.50],
    [2.7, -2.2, 1.15],
  ]) {
    const pine = cloneWithShadows(pineGltf.scene);
    pine.position.set(px, 0, pz);
    pine.scale.setScalar(sc);
    rsScene.add(pine);
  }

  // Muchos regalos alrededor del reno y el muñeco de nieve
  const rsGifts = [
    { pos: [-1.25, 0, 0.55], rot: 0.35, sc: 0.85, box: "#A31B32", rib: "#F4C95D" },
    { pos: [-1.05, 0, -0.35], rot: -0.2, sc: 0.95, box: "#3F5E3A", rib: "#FFF3D6" },
    { pos: [-1.15, 0.34, -0.35], rot: 0.4, sc: 0.65, box: "#D97B29", rib: "#A31B32" },
    { pos: [0.02, 0, 0.92], rot: 0.25, sc: 0.72, box: "#D97B29", rib: "#FFF3D6" },
    { pos: [0.38, 0, 0.88], rot: -0.45, sc: 0.64, box: "#A31B32", rib: "#F4C95D" },
    { pos: [1.18, 0, 0.45], rot: -0.3, sc: 0.90, box: "#3F5E3A", rib: "#F4C95D" },
    { pos: [1.12, 0.34, 0.42], rot: 0.22, sc: 0.62, box: "#A31B32", rib: "#FFF3D6" },
    { pos: [1.35, 0, -0.32], rot: 0.5, sc: 0.82, box: "#E6A23C", rib: "#A31B32" },
    { pos: [-0.22, 0, -0.95], rot: 0.15, sc: 0.98, box: "#B8253A", rib: "#F4C95D" },
  ];
  for (const gSpec of rsGifts) {
    const g = cloneWithShadows(giftGltf.scene);
    tintGift(g, gSpec.box, gSpec.rib);
    g.position.set(gSpec.pos[0], gSpec.pos[1], gSpec.pos[2]);
    g.rotation.set(0, gSpec.rot, 0);
    g.scale.setScalar(gSpec.sc);
    rsScene.add(g);
  }

  const rsReindeer = cloneWithShadows(reindeerGltf.scene);
  rsReindeer.position.set(-0.52, 0, 0.05);
  rsReindeer.rotation.y = 0.42;
  rsReindeer.scale.setScalar(0.95);
  rsScene.add(rsReindeer);
  const rsNeck = rsReindeer.getObjectByName("Neck");
  const rsHead = rsReindeer.getObjectByName("Head") || rsReindeer.getObjectByName("HeadCranium");
  const rsTail = rsReindeer.getObjectByName("Tail");
  const rsFL = rsReindeer.getObjectByName("FrontLeftLeg");
  const rsFR = rsReindeer.getObjectByName("FrontRightLeg");
  const rsBL = rsReindeer.getObjectByName("BackLeftLeg");
  const rsBR = rsReindeer.getObjectByName("BackRightLeg");
  const rsFLL = rsReindeer.getObjectByName("FrontLeftLowerLeg");
  const rsFRL = rsReindeer.getObjectByName("FrontRightLowerLeg");
  const rsBLL = rsReindeer.getObjectByName("BackLeftLowerLeg");
  const rsBRL = rsReindeer.getObjectByName("BackRightLowerLeg");

  const rsSnowman = cloneWithShadows(snowmanGltf.scene);
  rsSnowman.position.set(0.62, 0, 0.02);
  rsSnowman.rotation.y = -0.35;
  rsSnowman.scale.setScalar(1.02);
  rsScene.add(rsSnowman);

  const rsSnow = createPeriodicSnow(150, 7.5, 4.2, 6.0, 11);
  rsScene.add(rsSnow.points);

  const RS_FRAMES = 166; // ~5.54 s = 12 beats a 130 BPM
  for (let f = 0; f < RS_FRAMES; f++) {
    const p = f / RS_FRAMES;
    const beatAngle = p * Math.PI * 2 * 6; // 6 ciclos completos en loop
    // Reno apoyado en las patas traseras: flexiona las patas delanteras por turnos, ladea cuello/cabeza y menea la colita
    rsReindeer.position.y = 0;
    const sway = Math.sin(beatAngle);
    const liftL = Math.max(0, sway);
    const liftR = Math.max(0, -sway);
    rsReindeer.rotation.y = 0.42 + sway * 0.06;
    if (rsFL) rsFL.rotation.x = -liftL * 0.52;
    if (rsFLL) rsFLL.rotation.x = liftL * 0.92;
    if (rsFR) rsFR.rotation.x = -liftR * 0.52;
    if (rsFRL) rsFRL.rotation.x = liftR * 0.92;
    if (rsBL) rsBL.rotation.x = 0;
    if (rsBLL) rsBLL.rotation.x = 0;
    if (rsBR) rsBR.rotation.x = 0;
    if (rsBRL) rsBRL.rotation.x = 0;
    if (rsNeck) {
      rsNeck.rotation.z = sway * 0.12;
      rsNeck.rotation.y = sway * 0.10;
      rsNeck.rotation.x = Math.abs(sway) * 0.06;
    }
    if (rsHead) {
      rsHead.rotation.y = sway * 0.18;
      rsHead.rotation.z = sway * 0.10;
      rsHead.rotation.x = Math.sin(beatAngle * 2) * 0.05;
    }
    if (rsTail) {
      rsTail.rotation.y = Math.sin(beatAngle * 2) * 0.45;
      rsTail.rotation.z = sway * 0.18;
    }

    // Muñeco de nieve sin despegarse del suelo, balanceándose de un lado a otro
    rsSnowman.position.y = 0;
    rsSnowman.rotation.z = Math.sin(beatAngle * 0.5) * 0.09;
    rsSnowman.rotation.y = -0.35 + Math.cos(beatAngle * 0.5) * 0.12;

    rsSnow.update(p);
    renderer.render(rsScene, rsCam);
    if (f === 0) {
      await postBlob("reindeer_poster.webp", renderer.domElement, "image/webp", 0.84);
    }
    await postBlob("rs_" + String(f).padStart(4, "0") + ".png", renderer.domElement);
  }

  // 4. Video final "Santa ya viene" (1280x720, 240 frames)
  }
  renderer.setSize(1280, 720, false);
  const skyScene = new THREE.Scene();
  skyScene.background = new THREE.Color("#0D1022");
  skyScene.fog = new THREE.FogExp2("#151128", 0.025);

  const skyCam = new THREE.PerspectiveCamera(40, 1280 / 720, 0.1, 80);
  skyCam.position.set(0.0, 1.32, 8.2);
  skyCam.lookAt(0.0, 0.88, 0.0);

  skyScene.add(new THREE.AmbientLight("#D6DFFF", 1.0));
  skyScene.add(new THREE.HemisphereLight("#FFE4B8", "#1F2040", 1.2));
  const key = new THREE.DirectionalLight("#FFF0D2", 1.55);
  key.position.set(3.0, 5.2, 5.5);
  skyScene.add(key);
  const rim = new THREE.DirectionalLight("#9FC4FF", 0.9);
  rim.position.set(-4.0, 3.0, -3.5);
  skyScene.add(rim);

  // Suelo de nieve continuo debajo del bosque
  const snowGround = new THREE.Mesh(
    new THREE.PlaneGeometry(46, 22),
    new THREE.MeshStandardMaterial({ color: "#EDEBF2", roughness: 0.95 })
  );
  snowGround.rotation.x = -Math.PI / 2;
  snowGround.position.set(0, -1.62, -4.5);
  skyScene.add(snowGround);

  // Estrellas desplazándose suavemente para dar sensación de vuelo
  const STAR_SPAN = 28;
  const starCount = 240;
  const starSeeds = [];
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const x0 = ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1 * STAR_SPAN - STAR_SPAN * 0.5;
    const y0 = Math.abs((Math.sin(i * 78.233) * 19341.12) % 1) * 8.2 - 0.2;
    const z0 = -11 - (i % 7);
    starSeeds.push({ x0, y0, z0 });
    starPos[i * 3] = x0;
    starPos[i * 3 + 1] = y0;
    starPos[i * 3 + 2] = z0;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
  skyScene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: "#FFF6DB", size: 0.085 })));

  const mc = document.createElement("canvas");
  mc.width = 512;
  mc.height = 256;
  const mctx = mc.getContext("2d");
  mctx.fillStyle = "#D4D9E2";
  mctx.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 65; i++) {
    const cx = ((i * 97) % 490) + 11;
    const cy = ((i * 53) % 234) + 11;
    const cr = 4 + (i % 18);
    mctx.fillStyle = i % 2 === 0 ? "rgba(155,164,178,0.32)" : "rgba(235,239,245,0.28)";
    mctx.beginPath();
    mctx.arc(cx, cy, cr, 0, Math.PI * 2);
    mctx.fill();
  }
  const moonTexture = new THREE.CanvasTexture(mc);
  moonTexture.colorSpace = THREE.SRGBColorSpace;
  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(0.85, 36, 28),
    new THREE.MeshStandardMaterial({
      map: moonTexture,
      color: "#CFD4DC",
      roughness: 0.96,
      metalness: 0.0,
    })
  );
  moon.position.set(0.35, 3.05, -11.5);
  moon.rotation.y = -0.8;
  skyScene.add(moon);

  // Bosque móvil periódico de snowy-pine.glb (simula avance hacia la derecha)
  const PINE_SPAN = 18.0;
  const scrollingPines = [];
  for (let i = 0; i < 15; i++) {
    const p = cloneWithShadows(pineGltf.scene);
    const x0 = -PINE_SPAN * 0.5 + (i / 15) * PINE_SPAN;
    const z0 = -2.2 - (i % 3) * 1.15;
    const sc = 0.86 + (i % 4) * 0.14;
    p.position.set(x0, -1.62, z0);
    p.rotation.set(0, i * 0.7, 0);
    p.scale.setScalar(sc);
    skyScene.add(p);
    scrollingPines.push({ mesh: p, x0 });
  }

  const finaleSnow = createPeriodicSnow(180, 14, 7.5, 8.0, 99);
  skyScene.add(finaleSnow.points);

  function buildGiftPile(targetGroup, extraSpread = 1.0) {
    const specs = [
      { pos: [-0.18 * extraSpread, 0.30, -0.45], rot: 0.25, sc: 0.88, box: "#B8253A", rib: "#F4C95D" },
      { pos: [0.16 * extraSpread, 0.30, -0.43], rot: -0.35, sc: 0.84, box: "#3E704A", rib: "#F4C95D" },
      { pos: [0.0, 0.30, -0.62], rot: 0.12, sc: 0.92, box: "#D97B29", rib: "#FFF3D6" },
      { pos: [-0.20 * extraSpread, 0.56, -0.52], rot: -0.2, sc: 0.68, box: "#588157", rib: "#A31B32" },
      { pos: [0.14 * extraSpread, 0.55, -0.50], rot: 0.4, sc: 0.64, box: "#A31B32", rib: "#FFF3D6" },
      { pos: [-0.02, 0.76, -0.54], rot: 0.18, sc: 0.54, box: "#E6A23C", rib: "#A31B32" },
      { pos: [0.22 * extraSpread, 0.29, -0.18], rot: 0.55, sc: 0.56, box: "#D97B29", rib: "#FFF3D6" },
      { pos: [-0.22 * extraSpread, 0.29, -0.18], rot: -0.4, sc: 0.56, box: "#3E704A", rib: "#F4C95D" },
    ];
    for (const sp of specs) {
      const g = cloneWithShadows(giftGltf.scene);
      tintGift(g, sp.box, sp.rib);
      g.position.set(sp.pos[0], sp.pos[1], sp.pos[2]);
      g.rotation.set(0, sp.rot, 0);
      g.scale.setScalar(sp.sc);
      targetGroup.add(g);
    }
  }

  function createReindeerRig(zOffset, xOffset = 0) {
    const r = cloneWithShadows(reindeerGltf.scene);
    r.position.set(xOffset, 0.04, zOffset);
    r.scale.setScalar(0.92);
    addReindeerHarness(r);
    return {
      root: r,
      fl: r.getObjectByName("FrontLeftLeg"),
      fr: r.getObjectByName("FrontRightLeg"),
      bl: r.getObjectByName("BackLeftLeg"),
      br: r.getObjectByName("BackRightLeg"),
      fll: r.getObjectByName("FrontLeftLowerLeg"),
      frl: r.getObjectByName("FrontRightLowerLeg"),
      bll: r.getObjectByName("BackLeftLowerLeg"),
      brl: r.getObjectByName("BackRightLowerLeg"),
      neck: r.getObjectByName("Neck"),
      head: r.getObjectByName("Head"),
    };
  }

  // Trineo 1: Santa Claus + regalos + 2 renos
  const sleigh1Rig = new THREE.Group();
  sleigh1Rig.add(cloneWithShadows(sleighGltf.scene));
  buildGiftPile(sleigh1Rig, 1.0);

  const santa = cloneWithShadows(santaGltf.scene);
  santa.position.set(0.0, 0.24, 0.06);
  const santaLA = santa.getObjectByName("LeftArm");
  const santaRA = santa.getObjectByName("RightArm");
  const santaRE1 = santa.getObjectByName("RightElbow1");
  const santaRE2 = santa.getObjectByName("RightElbow2");
  const santaRF = santa.getObjectByName("RightForearm");
  const santaRH = santa.getObjectByName("RightHand");
  const santaHead = santa.getObjectByName("Head");
  const santaLL = santa.getObjectByName("LeftLeg");
  const santaRL = santa.getObjectByName("RightLeg");
  if (santaLL) santaLL.rotation.x = -1.25;
  if (santaRL) santaRL.rotation.x = -1.25;
  if (santaLA) santaLA.rotation.set(-0.55, 0.15, -0.2);
  sleigh1Rig.add(santa);

  // Dos renos en pareja lado a lado para mostrar claramente ambos lados amarrados al trineo
  const r1a = createReindeerRig(1.62, -0.28);
  const r1b = createReindeerRig(1.56, 0.28);
  sleigh1Rig.add(r1a.root, r1b.root);
  addHarnessStrap(sleigh1Rig, new THREE.Vector3(-0.385, 0.31, 0.85), new THREE.Vector3(-0.28 - 0.134, 0.495, 1.66), 0.022);
  addHarnessStrap(sleigh1Rig, new THREE.Vector3(-0.10, 0.34, 0.72), new THREE.Vector3(-0.28 + 0.134, 0.495, 1.66), 0.022);
  addHarnessStrap(sleigh1Rig, new THREE.Vector3(0.10, 0.34, 0.72), new THREE.Vector3(0.28 - 0.134, 0.495, 1.60), 0.022);
  addHarnessStrap(sleigh1Rig, new THREE.Vector3(0.385, 0.31, 0.85), new THREE.Vector3(0.28 + 0.134, 0.495, 1.60), 0.022);
  addHarnessStrap(sleigh1Rig, new THREE.Vector3(-0.28 + 0.134, 0.495, 1.66), new THREE.Vector3(0.28 - 0.134, 0.495, 1.60), 0.012);

  sleigh1Rig.position.set(-1.95, 1.38, 0.25);
  sleigh1Rig.rotation.set(0.05, 0.76, -0.04);
  sleigh1Rig.scale.setScalar(0.84);
  skyScene.add(sleigh1Rig);

  // Trineo 2: Señora Claus + Duende + trineo más ancho + regalos + 2 renos
  const sleigh2Rig = new THREE.Group();
  const s2Body = cloneWithShadows(sleighGltf.scene);
  s2Body.scale.set(1.36, 1.0, 1.08);
  sleigh2Rig.add(s2Body);
  buildGiftPile(sleigh2Rig, 1.25);

  const mrs = cloneWithShadows(mrsGltf.scene);
  mrs.position.set(-0.24, 0.24, 0.08);
  const mrsRA = mrs.getObjectByName("RightArm");
  const mrsRE1 = mrs.getObjectByName("RightElbow1");
  const mrsRE2 = mrs.getObjectByName("RightElbow2");
  const mrsRF = mrs.getObjectByName("RightForearm");
  const mrsRH = mrs.getObjectByName("RightHand");
  const mrsLA = mrs.getObjectByName("LeftArm");
  const mrsHead = mrs.getObjectByName("Head");
  const mrsLL = mrs.getObjectByName("LeftLeg");
  const mrsRL = mrs.getObjectByName("RightLeg");
  if (mrsLL) mrsLL.rotation.x = -1.2;
  if (mrsRL) mrsRL.rotation.x = -1.2;
  if (mrsLA) mrsLA.rotation.set(-0.4, 0.1, -0.2);
  sleigh2Rig.add(mrs);

  const elf = cloneWithShadows(elfGltf.scene);
  elf.position.set(0.25, 0.22, 0.12);
  elf.scale.setScalar(0.94);
  const elfLA = elf.getObjectByName("LeftArm");
  const elfLE1 = elf.getObjectByName("LeftElbow1");
  const elfLE2 = elf.getObjectByName("LeftElbow2");
  const elfLF = elf.getObjectByName("LeftForearm");
  const elfLH = elf.getObjectByName("LeftHand");
  const elfRA = elf.getObjectByName("RightArm");
  const elfHead = elf.getObjectByName("Head");
  const elfLL = elf.getObjectByName("LeftLeg");
  const elfRL = elf.getObjectByName("RightLeg");
  if (elfLL) elfLL.rotation.x = -1.2;
  if (elfRL) elfRL.rotation.x = -1.2;
  if (elfRA) elfRA.rotation.set(-0.35, 0, 0.25);
  sleigh2Rig.add(elf);

  const r2a = createReindeerRig(1.68, -0.32);
  const r2b = createReindeerRig(1.62, 0.32);
  sleigh2Rig.add(r2a.root, r2b.root);
  addHarnessStrap(sleigh2Rig, new THREE.Vector3(-0.52, 0.31, 0.92), new THREE.Vector3(-0.32 - 0.134, 0.495, 1.72), 0.022);
  addHarnessStrap(sleigh2Rig, new THREE.Vector3(-0.14, 0.34, 0.78), new THREE.Vector3(-0.32 + 0.134, 0.495, 1.72), 0.022);
  addHarnessStrap(sleigh2Rig, new THREE.Vector3(0.14, 0.34, 0.78), new THREE.Vector3(0.32 - 0.134, 0.495, 1.66), 0.022);
  addHarnessStrap(sleigh2Rig, new THREE.Vector3(0.52, 0.31, 0.92), new THREE.Vector3(0.32 + 0.134, 0.495, 1.66), 0.022);
  addHarnessStrap(sleigh2Rig, new THREE.Vector3(-0.32 + 0.134, 0.495, 1.72), new THREE.Vector3(0.32 - 0.134, 0.495, 1.66), 0.012);

  sleigh2Rig.position.set(1.65, 0.76, -0.35);
  sleigh2Rig.rotation.set(0.05, 0.62, -0.03);
  sleigh2Rig.scale.setScalar(0.84);
  skyScene.add(sleigh2Rig);

  const TOTAL_FRAMES = 240;
  for (let f = 0; f < TOTAL_FRAMES; f++) {
    const p = f / TOTAL_FRAMES;
    const gallop = p * Math.PI * 2 * 6;

    // Desplazamiento periódico del bosque y estrellas para simular vuelo
    for (const sp of scrollingPines) {
      const shifted = ((sp.x0 - p * PINE_SPAN) % PINE_SPAN + PINE_SPAN) % PINE_SPAN;
      sp.mesh.position.x = shifted - PINE_SPAN * 0.5;
    }
    const sAttr = starGeo.getAttribute("position");
    for (let i = 0; i < starCount; i++) {
      const sd = starSeeds[i];
      const sx = ((sd.x0 - p * STAR_SPAN * 0.25) % STAR_SPAN + STAR_SPAN) % STAR_SPAN - STAR_SPAN * 0.5;
      sAttr.setX(i, sx);
    }
    sAttr.needsUpdate = true;
    finaleSnow.update(p);

    sleigh1Rig.position.y = 1.38 + Math.sin(gallop) * 0.05;
    sleigh2Rig.position.y = 0.76 + Math.sin(gallop + 1.2) * 0.05;

    for (const [rig, ph] of [[r1a, 0], [r1b, 0.45], [r2a, 0.9], [r2b, 1.35]]) {
      const a = gallop + ph;
      const frontSwing = Math.sin(a) * 0.62;
      const backSwing = Math.sin(a + Math.PI * 0.85) * 0.62;
      if (rig.fl) rig.fl.rotation.x = frontSwing;
      if (rig.fr) rig.fr.rotation.x = Math.sin(a + 0.35) * 0.58;
      if (rig.bl) rig.bl.rotation.x = backSwing;
      if (rig.br) rig.br.rotation.x = Math.sin(a + Math.PI * 1.1) * 0.58;
      if (rig.fll) rig.fll.rotation.x = Math.max(0, -frontSwing) * 0.75;
      if (rig.frl) rig.frl.rotation.x = Math.max(0, -Math.sin(a + 0.35)) * 0.75;
      if (rig.bll) rig.bll.rotation.x = Math.max(0, backSwing) * 0.55;
      if (rig.brl) rig.brl.rotation.x = Math.max(0, Math.sin(a + Math.PI * 1.1)) * 0.55;
      if (rig.neck) rig.neck.rotation.x = Math.sin(a) * 0.08;
      if (rig.head) rig.head.rotation.x = -Math.sin(a) * 0.06;
      rig.root.position.y = 0.04 + Math.sin(a) * 0.012;
    }

    // Saludo estilo image.png: brazo al costado en Z, codo doblado hacia arriba en el plano frontal, muñeca supinada a cámara y vaivén lateral
    const sWave = waveCycle(p, 0.0);
    if (santaRA) santaRA.rotation.set(-0.12 * sWave.lift, -0.35 * sWave.lift, 0.20 + sWave.lift * 0.85);
    if (santaRE1) santaRE1.rotation.set(-0.04 * sWave.lift, 0.0, sWave.lift * 0.52);
    if (santaRE2) santaRE2.rotation.set(-0.04 * sWave.lift, 0.0, sWave.lift * 0.52 + sWave.osc * 0.06);
    if (santaRF) santaRF.rotation.set(-0.04 * sWave.lift, 0.0, sWave.lift * 0.52 + sWave.osc * 0.14);
    if (santaRH) santaRH.rotation.set(0.0, 1.52 * sWave.lift, sWave.osc * 0.22);
    if (santaHead) santaHead.rotation.y = -0.68 * sWave.look;

    const mWave = waveCycle(p, 0.18);
    if (mrsRA) mrsRA.rotation.set(-0.12 * mWave.lift, -0.30 * mWave.lift, 0.20 + mWave.lift * 0.82);
    if (mrsRE1) mrsRE1.rotation.set(-0.04 * mWave.lift, 0.0, mWave.lift * 0.52);
    if (mrsRE2) mrsRE2.rotation.set(-0.04 * mWave.lift, 0.0, mWave.lift * 0.52 + mWave.osc * 0.06);
    if (mrsRF) mrsRF.rotation.set(-0.04 * mWave.lift, 0.0, mWave.lift * 0.52 + mWave.osc * 0.14);
    if (mrsRH) mrsRH.rotation.set(0.0, 1.52 * mWave.lift, mWave.osc * 0.22);
    if (mrsHead) mrsHead.rotation.y = -0.58 * mWave.look;

    const eWave = waveCycle(p, 0.32);
    if (elfLA) elfLA.rotation.set(-0.12 * eWave.lift, -0.25 * eWave.lift, -0.18 - eWave.lift * 0.80);
    if (elfLE1) elfLE1.rotation.set(-0.04 * eWave.lift, 0.0, -eWave.lift * 0.52);
    if (elfLE2) elfLE2.rotation.set(-0.04 * eWave.lift, 0.0, -eWave.lift * 0.52 - eWave.osc * 0.06);
    if (elfLF) elfLF.rotation.set(-0.04 * eWave.lift, 0.0, -eWave.lift * 0.52 - eWave.osc * 0.14);
    if (elfLH) elfLH.rotation.set(0.0, -1.52 * eWave.lift, -eWave.osc * 0.22);
    if (elfHead) elfHead.rotation.y = -0.58 * eWave.look;

    renderer.render(skyScene, skyCam);
    if (f === 0) {
      await postBlob("finale_poster.webp", renderer.domElement, "image/webp", 0.84);
    }
    await postBlob("fn_" + String(f).padStart(4, "0") + ".png", renderer.domElement);
  }

  await fetch("/done", { method: "POST" });
}

run().catch((err) => {
  fetch("/error?msg=" + encodeURIComponent(String(err)), { method: "POST" });
});
</script>
</body>
</html>`;

function writePngAsIco(pngBytes, outPath) {
  // ICO header (6 bytes) + 1 ICONDIRENTRY (16 bytes) + PNG payload
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type 1 = ICO
  header.writeUInt16LE(1, 4); // count = 1

  const entry = Buffer.alloc(16);
  entry.writeUInt8(64, 0); // width
  entry.writeUInt8(64, 1); // height
  entry.writeUInt8(0, 2);  // color count
  entry.writeUInt8(0, 3);  // reserved
  entry.writeUInt16LE(1, 4); // color planes
  entry.writeUInt16LE(32, 6); // bpp
  entry.writeUInt32LE(pngBytes.length, 8); // bytes in res
  entry.writeUInt32LE(22, 12); // image offset (6 + 16)

  fs.writeFileSync(outPath, Buffer.concat([header, entry, pngBytes]));
}

async function main() {
  if (!fs.existsSync(CHROME_BIN)) {
    throw new Error("No se encontró Google Chrome en " + CHROME_BIN);
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "santa-render-v2-"));
  let resolveDone;
  let rejectDone;
  const donePromise = new Promise((resolve, reject) => {
    resolveDone = resolve;
    rejectDone = reject;
  });

  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url || "/", "http://127.0.0.1");

    if (req.method === "POST" && reqUrl.pathname === "/frame") {
      const name = path.basename(reqUrl.searchParams.get("name") || "");
      const chunks = [];
      req.on("data", (c) => chunks.push(c));
      req.on("end", () => {
        fs.writeFileSync(path.join(tmpDir, name), Buffer.concat(chunks));
        res.writeHead(200);
        res.end("ok");
      });
      return;
    }

    if (req.method === "POST" && reqUrl.pathname === "/done") {
      res.writeHead(200);
      res.end("ok");
      resolveDone();
      return;
    }

    if (req.method === "POST" && reqUrl.pathname === "/error") {
      const msg = reqUrl.searchParams.get("msg") || "Error desconocido en WebGL";
      res.writeHead(500);
      res.end("err");
      rejectDone(new Error(msg));
      return;
    }

    if (reqUrl.pathname === "/render.html") {
      res.writeHead(200, { "Content-Type": MIME[".html"] });
      res.end(RENDER_HTML);
      return;
    }

    let filePath = null;
    if (reqUrl.pathname === "/moon-texture.png") {
      filePath = path.join(ROOT, "image.png");
    } else if (reqUrl.pathname.startsWith("/three/")) {
      filePath = path.join(THREE_DIR, reqUrl.pathname.slice("/three/".length));
    } else if (reqUrl.pathname.startsWith("/models/")) {
      filePath = path.join(MODELS_DIR, reqUrl.pathname.slice("/models/".length));
    }

    if (filePath && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
      fs.createReadStream(filePath).pipe(res);
      return;
    }

    res.writeHead(404);
    res.end("Not found");
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();

  const chrome = spawn(
    CHROME_BIN,
    [
      "--headless=new",
      "--disable-gpu-sandbox",
      "--enable-webgl",
      "--ignore-gpu-blocklist",
      "--no-sandbox",
      "--window-size=1600,900",
      "--user-data-dir=" + path.join(tmpDir, "chrome-profile"),
      `http://127.0.0.1:${port}/render.html`,
    ],
    { stdio: "ignore" }
  );

  const timeoutMs = WORKSHOP_ONLY || HERO_ONLY ? 25000 : FINALE_ONLY ? 120000 : 180000;
  const safetyTimer = setTimeout(() => {
    rejectDone(new Error(`Timeout de renderizado tras ${timeoutMs} ms`));
  }, timeoutMs);

  try {
    await donePromise;
  } finally {
    clearTimeout(safetyTimer);
    chrome.kill("SIGTERM");
    server.close();
  }

  fs.mkdirSync(path.dirname(OUT_HERO), { recursive: true });
  fs.mkdirSync(path.dirname(OUT_FINALE_VIDEO), { recursive: true });

  if (!WORKSHOP_ONLY && !FINALE_ONLY && !HERO_ONLY) {
    writePngAsIco(fs.readFileSync(path.join(tmpDir, "favicon64.png")), OUT_FAVICON_ICO);
  }
  if (!WORKSHOP_ONLY && !FINALE_ONLY) {
    fs.copyFileSync(path.join(tmpDir, "hero.webp"), OUT_HERO);
  }
  if (!FINALE_ONLY && !HERO_ONLY) {
    fs.copyFileSync(path.join(tmpDir, "workshop-backdrop.webp"), OUT_WORKSHOP);
  }
  if (!WORKSHOP_ONLY && !HERO_ONLY) {
    if (!FINALE_ONLY) {
      fs.copyFileSync(path.join(tmpDir, "reindeer_poster.webp"), OUT_REINDEER_POSTER);
    }
    fs.copyFileSync(path.join(tmpDir, "finale_poster.webp"), OUT_FINALE_POSTER);

    if (!FINALE_ONLY) {
      execFileSync("ffmpeg", [
        "-y", "-framerate", "30",
        "-i", path.join(tmpDir, "rs_%04d.png"),
        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "24", "-preset", "medium", "-movflags", "+faststart", "-an",
        OUT_REINDEER_VIDEO,
      ], { stdio: "ignore" });
    }

    execFileSync("ffmpeg", [
      "-y", "-framerate", "30",
      "-i", path.join(tmpDir, "fn_%04d.png"),
      "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "24", "-preset", "medium", "-movflags", "+faststart", "-an",
      OUT_FINALE_VIDEO,
    ], { stdio: "ignore" });
  }

  try {
    fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 120 });
  } catch {
    // Chrome puede tardar unos milisegundos más en liberar archivos del perfil temporal
  }
  console.log("Activos renderizados con éxito:");
  const list = WORKSHOP_ONLY
    ? [OUT_WORKSHOP]
    : HERO_ONLY
      ? [OUT_HERO]
      : FINALE_ONLY
        ? [OUT_FINALE_POSTER, OUT_FINALE_VIDEO]
        : [OUT_FAVICON_ICO, OUT_HERO, OUT_WORKSHOP, OUT_REINDEER_POSTER, OUT_REINDEER_VIDEO, OUT_FINALE_POSTER, OUT_FINALE_VIDEO];
  for (const p of list) {
    console.log(" ", path.relative(ROOT, p), (fs.statSync(p).size / 1024).toFixed(1), "KB");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
