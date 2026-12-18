"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

export type FairyMagicAction = "open-chest" | "deliver-letter" | null;

interface FairyGuide3DProps {
  magicAction: FairyMagicAction;
  onMagicComplete?: (action: Exclude<FairyMagicAction, null>) => void;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
}

function damp(current: number, target: number, lambda: number, dt: number): number {
  return THREE.MathUtils.lerp(current, target, 1 - Math.exp(-lambda * dt));
}

/**
 * Hada navideña 3D dedicada únicamente al acto de abrir el cofre de escritura
 * y entregar la carta con su varita y chispas doradas, evitando consumo continuo fuera de ese acto.
 */
export default function FairyGuide3D({ magicAction, onMagicComplete }: FairyGuide3DProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const sparkCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const onCompleteRef = useRef(onMagicComplete);

  useEffect(() => {
    onCompleteRef.current = onMagicComplete;
  }, [onMagicComplete]);

  useEffect(() => {
    if (!magicAction) return;

    const host = wrapRef.current;
    const sparkCanvas = sparkCanvasRef.current;
    if (!host || !sparkCanvas) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) {
      const quick = window.setTimeout(() => onCompleteRef.current?.(magicAction), 200);
      return () => window.clearTimeout(quick);
    }

    const durationMs = magicAction === "open-chest" ? 2350 : 1550;
    const sparkDelayMs = magicAction === "open-chest" ? 1150 : 520;

    // 1. Chispas doradas en Canvas 2D
    const ctx = sparkCanvas.getContext("2d");
    const sparks: Spark[] = [];
    if (ctx) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      sparkCanvas.width = Math.floor(window.innerWidth * dpr);
      sparkCanvas.height = Math.floor(window.innerHeight * dpr);
      sparkCanvas.style.width = `${window.innerWidth}px`;
      sparkCanvas.style.height = `${window.innerHeight}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    // 2. Escena Three.js puntual del hada con su varita
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.24;
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.1, 30);
    camera.position.set(0, 0.35, 4.4);

    scene.add(new THREE.AmbientLight("#FFF1D6", 1.2));
    scene.add(new THREE.HemisphereLight("#FFF5DF", "#4A2030", 1.2));
    const frontLight = new THREE.DirectionalLight("#FFE4B8", 1.35);
    frontLight.position.set(1.5, 2.5, 4.0);
    scene.add(frontLight);
    const wandGlow = new THREE.PointLight("#FFD275", 2.8, 5.0, 1.4);
    scene.add(wandGlow);

    const fairyHolder = new THREE.Group();
    fairyHolder.position.set(-2.4, 0.55, 0);
    scene.add(fairyHolder);

    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);

    let wingL: THREE.Object3D | null = null;
    let wingR: THREE.Object3D | null = null;
    let armR: THREE.Object3D | null = null;
    let armL: THREE.Object3D | null = null;
    let restArmRQ: THREE.Quaternion | null = null;
    let restArmLQ: THREE.Quaternion | null = null;
    const armDeltaQ = new THREE.Quaternion();
    const armDeltaEuler = new THREE.Euler();
    let fairyReady = false;
    let disposed = false;

    let animStartTime: number | null = null;
    let sparkTriggered = false;
    let doneTriggered = false;
    let lastTime = performance.now();
    let rafId = 0;

    // Respaldo de seguridad si la red falla o tarda demasiado
    const safetyTimer = window.setTimeout(() => {
      if (!disposed && !doneTriggered) {
        doneTriggered = true;
        onCompleteRef.current?.(magicAction);
      }
    }, 6500);

    Promise.all([
      loader.loadAsync("/assets/models/optimized/elementos/christmas-fairy.glb"),
      loader.loadAsync("/assets/models/optimized/elementos/fairy-wand.glb"),
    ])
      .then(([fairyGltf, wandGltf]) => {
        if (disposed) return;
        const fairy = fairyGltf.scene;
        fairy.scale.setScalar(1.0);
        fairy.position.set(0, -0.34, 0);

        wingL = fairy.getObjectByName("WingLeft") ?? null;
        wingR = fairy.getObjectByName("WingRight") ?? null;
        armR = fairy.getObjectByName("ArmRight") ?? null;
        armL = fairy.getObjectByName("ArmLeft") ?? null;
        if (armR) restArmRQ = armR.quaternion.clone();
        if (armL) restArmLQ = armL.quaternion.clone();

        const rightPalm = fairy.getObjectByName("Right_Palm");
        const handRight = fairy.getObjectByName("HandRight");
        const wand = wandGltf.scene;
        const fingerNames = ["Index", "Middle", "Ring", "Pinky"] as const;
        for (const f of fingerNames) {
          const mcp = fairy.getObjectByName(`Right_${f}_MCP`);
          const pip = fairy.getObjectByName(`Right_${f}_PIP`);
          const dip = fairy.getObjectByName(`Right_${f}_DIP`);
          if (mcp) mcp.rotation.z += 0.95;
          if (pip) pip.rotation.z += 1.15;
          if (dip) dip.rotation.z += 0.8;
        }
        const thumbMcp = fairy.getObjectByName("Right_Thumb_MCP");
        const thumbIp = fairy.getObjectByName("Right_Thumb_IP");
        if (thumbMcp) {
          thumbMcp.rotation.x += 0.55;
          thumbMcp.rotation.z += 0.35;
        }
        if (thumbIp) thumbIp.rotation.x += 0.45;

        const gripParent = rightPalm ?? handRight;
        if (gripParent) {
          wand.position.set(0.014, -0.024, 0.006);
          wand.rotation.set(1.38, 0, 0);
          gripParent.add(wand);
        } else {
          fairy.add(wand);
        }
        fairyHolder.add(fairy);
        fairyReady = true;
        animStartTime = performance.now();
      })
      .catch(() => {
        fairyReady = false;
        if (!disposed && !doneTriggered) {
          doneTriggered = true;
          onCompleteRef.current?.(magicAction);
        }
      });

    const animate = (now: number) => {
      if (disposed) return;
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (fairyReady && animStartTime !== null) {
        const elapsedMs = now - animStartTime;
        const elapsed = elapsedMs / 1000;
        const progress = Math.min(1, elapsedMs / durationMs);

        const isMobile = window.innerWidth < 768;
        const targetX = progress < 0.8 ? (isMobile ? -0.05 : -0.78) : (isMobile ? 1.8 : 2.3);
        const targetY = progress < 0.8 ? -0.05 : 0.45;
        const targetYaw = progress < 0.8 ? 0.35 : 0.8;

        fairyHolder.position.x = damp(fairyHolder.position.x, targetX, 4.2, dt);
        fairyHolder.position.y = damp(fairyHolder.position.y, targetY + Math.sin(elapsed * 3.8) * 0.05, 4.4, dt);
        fairyHolder.rotation.y = damp(fairyHolder.rotation.y, targetYaw, 4.8, dt);

        const flap = Math.sin(elapsed * 22.0) * 0.48;
        if (wingL) wingL.rotation.y = 0.42 + flap;
        if (wingR) wingR.rotation.y = -0.42 - flap;
        if (armR && restArmRQ) {
          armDeltaEuler.set(
            -0.62 + Math.sin(elapsed * 12.0) * 0.32,
            0,
            0.12 + Math.cos(elapsed * 12.0) * 0.14
          );
          armDeltaQ.setFromEuler(armDeltaEuler);
          armR.quaternion.copy(armDeltaQ).multiply(restArmRQ);
        }
        if (armL && restArmLQ) {
          armDeltaEuler.set(-0.12 - Math.sin(elapsed * 3.5) * 0.06, 0, 0);
          armDeltaQ.setFromEuler(armDeltaEuler);
          armL.quaternion.copy(armDeltaQ).multiply(restArmLQ);
        }
        wandGlow.position.set(fairyHolder.position.x + 0.16, fairyHolder.position.y + 0.08, 0.45);
        renderer.render(scene, camera);

        if (elapsedMs >= sparkDelayMs && !sparkTriggered) {
          sparkTriggered = true;
          const originX = window.innerWidth * (window.innerWidth < 768 ? 0.5 : 0.30);
          const originY = window.innerHeight * 0.52;
          for (let i = 0; i < 42; i += 1) {
            const ang = (Math.PI * 2 * i) / 42 + Math.random() * 0.3;
            const speed = 75 + Math.random() * 190;
            sparks.push({
              x: originX,
              y: originY,
              vx: Math.cos(ang) * speed,
              vy: Math.sin(ang) * speed - 40,
              life: 0,
              maxLife: 0.75 + Math.random() * 0.45,
              size: 2.2 + Math.random() * 3.4,
            });
          }
        }

        if (elapsedMs >= durationMs && !doneTriggered) {
          doneTriggered = true;
          onCompleteRef.current?.(magicAction);
          return;
        }
      }

      if (ctx) {
        ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
        for (let i = sparks.length - 1; i >= 0; i -= 1) {
          const s = sparks[i];
          s.life += dt;
          if (s.life >= s.maxLife) {
            sparks.splice(i, 1);
            continue;
          }
          s.vy += 120 * dt;
          s.x += s.vx * dt;
          s.y += s.vy * dt;
          const alpha = 1 - s.life / s.maxLife;
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.size * alpha, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(255, 224, 130, ${alpha})`;
          ctx.fill();
        }
      }

      rafId = window.requestAnimationFrame(animate);
    };

    rafId = window.requestAnimationFrame(animate);

    return () => {
      disposed = true;
      window.clearTimeout(safetyTimer);
      window.cancelAnimationFrame(rafId);
      if (ctx) ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      renderer.dispose();
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
    };
  }, [magicAction]);

  if (!magicAction) return null;

  return (
    <>
      <div ref={wrapRef} aria-hidden="true" className="pointer-events-none fixed inset-0 z-40" />
      <canvas ref={sparkCanvasRef} aria-hidden="true" className="pointer-events-none fixed inset-0 z-50" />
    </>
  );
}
