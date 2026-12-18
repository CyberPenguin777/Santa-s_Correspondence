"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

interface FairyChestStage3DProps {
  active: boolean;
  onOpened: () => void;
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
 * Escenario 3D puro del cofre navideño (`christmas-chest.glb`) sin texto ni botones:
 * la cámara se encuadra para que el hada completa (cabeza, corona, alas y varita)
 * entre, agite su varita con chispas doradas y abra el cofre sin recortarse.
 */
export default function FairyChestStage3D({ active, onOpened }: FairyChestStage3DProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const sparkRef = useRef<HTMLCanvasElement | null>(null);
  const activeRef = useRef(active);
  const onOpenedRef = useRef(onOpened);

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  useEffect(() => {
    onOpenedRef.current = onOpened;
  }, [onOpened]);

  useEffect(() => {
    const container = hostRef.current;
    const sparkCanvas = sparkRef.current;
    if (!container || !sparkCanvas) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion && active) {
      const quick = window.setTimeout(() => onOpenedRef.current(), 150);
      return () => window.clearTimeout(quick);
    }

    const width = Math.max(container.clientWidth, 300);
    const height = Math.max(container.clientHeight, 440);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.25;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 30);
    camera.position.set(0.0, 0.44, width / height < 0.85 ? 2.85 : 2.38);
    camera.lookAt(0.0, 0.22, 0.0);

    scene.add(new THREE.AmbientLight("#FFEBD2", 1.2));
    scene.add(new THREE.HemisphereLight("#FFF5E1", "#3D1821", 1.25));
    const keyLight = new THREE.DirectionalLight("#FFE2B2", 1.45);
    keyLight.position.set(1.6, 2.8, 2.4);
    scene.add(keyLight);

    const magicLight = new THREE.PointLight("#FFB84D", 1.6, 4.5, 1.3);
    magicLight.position.set(0, 0.45, 0.35);
    scene.add(magicLight);

    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);

    let disposed = false;
    let chestLid: THREE.Object3D | null = null;
    const chestGroup = new THREE.Group();
    chestGroup.position.set(0, -0.14, 0);
    chestGroup.rotation.y = 0.24;
    scene.add(chestGroup);

    // Rollo de pergamino que emerge del cofre y se desenrolla verticalmente
    const emergingScroll = new THREE.Group();
    emergingScroll.position.set(0, 0.12, 0.04);
    emergingScroll.scale.setScalar(0.36);
    emergingScroll.visible = false;

    const scrollPaper = new THREE.Mesh(
      new THREE.BoxGeometry(0.31, 0.36, 0.008),
      new THREE.MeshStandardMaterial({
        color: "#F6E7C8",
        emissive: "#FFB84D",
        emissiveIntensity: 0.12,
        roughness: 0.78,
      })
    );
    scrollPaper.scale.y = 0.25;
    emergingScroll.add(scrollPaper);

    const scrollInner = new THREE.Mesh(
      new THREE.BoxGeometry(0.25, 0.28, 0.004),
      new THREE.MeshStandardMaterial({ color: "#FBF1DC", roughness: 0.85 })
    );
    scrollInner.position.set(0, 0, 0.004);
    scrollPaper.add(scrollInner);

    const scrollLineMat = new THREE.MeshStandardMaterial({
      color: "#9C4F1E",
      transparent: true,
      opacity: 0.35,
      roughness: 0.9,
    });
    for (let i = 0; i < 4; i += 1) {
      const sLine = new THREE.Mesh(new THREE.BoxGeometry(0.18 - (i % 2) * 0.03, 0.007, 0.003), scrollLineMat);
      sLine.position.set(0, 0.075 - i * 0.048, 0.003);
      scrollInner.add(sLine);
    }

    const rollMat = new THREE.MeshStandardMaterial({
      color: "#DFC295",
      emissive: "#FFB84D",
      emissiveIntensity: 0.08,
      roughness: 0.65,
    });
    const capMat = new THREE.MeshStandardMaterial({ color: "#9C4F1E", roughness: 0.55 });
    const createScrollRoller = (yPos: number) => {
      const grp = new THREE.Group();
      grp.position.set(0, yPos, 0.004);
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.34, 18), rollMat);
      cyl.rotation.z = Math.PI * 0.5;
      grp.add(cyl);
      for (const sx of [-1, 1]) {
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.02, 16), capMat);
        cap.rotation.z = Math.PI * 0.5;
        cap.position.x = sx * 0.175;
        grp.add(cap);
      }
      return grp;
    };
    const topRoller = createScrollRoller(0.045);
    const botRoller = createScrollRoller(-0.045);
    emergingScroll.add(topRoller, botRoller);
    chestGroup.add(emergingScroll);

    const fairyHolder = new THREE.Group();
    fairyHolder.position.set(-0.78, 0.28, 0.16);
    fairyHolder.visible = false;
    scene.add(fairyHolder);

    let wingL: THREE.Object3D | null = null;
    let wingR: THREE.Object3D | null = null;
    let armR: THREE.Object3D | null = null;
    let armL: THREE.Object3D | null = null;
    let restArmRQ: THREE.Quaternion | null = null;
    let restArmLQ: THREE.Quaternion | null = null;
    const armDeltaQ = new THREE.Quaternion();
    const armDeltaEuler = new THREE.Euler();
    let modelsReady = false;

    Promise.all([
      loader.loadAsync("/assets/models/optimized/elementos/christmas-chest.glb"),
      loader.loadAsync("/assets/models/optimized/elementos/christmas-fairy.glb"),
      loader.loadAsync("/assets/models/optimized/elementos/fairy-wand.glb"),
    ])
      .then(([chestGltf, fairyGltf, wandGltf]) => {
        if (disposed) return;

        const chest = chestGltf.scene;
        chest.scale.setScalar(1.04);
        chestLid = chest.getObjectByName("ChestLid") ?? null;
        chestGroup.add(chest);

        const fairy = fairyGltf.scene;
        fairy.scale.setScalar(0.54);
        fairy.position.set(0, -0.22, 0);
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
        modelsReady = true;
      })
      .catch(() => {
        modelsReady = true;
      });

    const sparkCtx = sparkCanvas.getContext("2d");
    const sparks: Spark[] = [];
    const syncSparkSize = () => {
      if (!sparkCtx) return;
      const w = Math.max(container.clientWidth, 300);
      const h = Math.max(container.clientHeight, 440);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      sparkCanvas.width = Math.floor(w * dpr);
      sparkCanvas.height = Math.floor(h * dpr);
      sparkCanvas.style.width = `${w}px`;
      sparkCanvas.style.height = `${h}px`;
      sparkCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    syncSparkSize();

    const emitSparks = (count: number) => {
      const w = container.clientWidth || 400;
      const h = container.clientHeight || 460;
      const cx = w * 0.5;
      const cy = h * 0.54;
      for (let i = 0; i < count; i += 1) {
        const ang = (Math.PI * 2 * i) / count + Math.random() * 0.35;
        const speed = 55 + Math.random() * 165;
        sparks.push({
          x: cx,
          y: cy,
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed - 45,
          life: 0,
          maxLife: 0.75 + Math.random() * 0.45,
          size: 2 + Math.random() * 3.4,
        });
      }
    };

    const handleResize = () => {
      if (!hostRef.current) return;
      const w = Math.max(hostRef.current.clientWidth, 300);
      const h = Math.max(hostRef.current.clientHeight, 440);
      camera.aspect = w / h;
      camera.position.z = camera.aspect < 0.85 ? 2.85 : 2.38;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      syncSparkSize();
    };
    window.addEventListener("resize", handleResize);

    let rafId = 0;
    let lastTime = performance.now();
    let actStartTime: number | null = null;
    let sparked = false;
    let openedTriggered = false;

    const animate = (now: number) => {
      if (disposed) return;
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (activeRef.current && modelsReady && actStartTime === null) {
        actStartTime = now;
      }

      if (actStartTime !== null) {
        const elapsed = (now - actStartTime) / 1000;
        fairyHolder.visible = true;

        if (elapsed < 1.55) {
          fairyHolder.position.x = damp(fairyHolder.position.x, -0.56, 4.2, dt);
          fairyHolder.position.y = damp(fairyHolder.position.y, 0.30 + Math.sin(elapsed * 4.5) * 0.03, 4.5, dt);
          fairyHolder.rotation.y = damp(fairyHolder.rotation.y, 0.52, 5, dt);
        } else {
          fairyHolder.position.x = damp(fairyHolder.position.x, 0.44, 2.5, dt);
          fairyHolder.position.y = damp(fairyHolder.position.y, 0.38 + Math.sin(elapsed * 4.5) * 0.03, 3.5, dt);
          fairyHolder.rotation.y = damp(fairyHolder.rotation.y, -0.35, 4, dt);
        }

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

        if (elapsed >= 1.1 && !sparked) {
          sparked = true;
          emitSparks(44);
        }

        if (elapsed >= 1.25 && chestLid) {
          chestLid.rotation.x = damp(chestLid.rotation.x, -1.62, 4.2, dt);
          magicLight.intensity = damp(magicLight.intensity, 4.2, 5, dt);
        }

        if (elapsed >= 1.65) {
          emergingScroll.visible = true;
          emergingScroll.position.y = damp(emergingScroll.position.y, 0.36, 3.6, dt);
          const sc = damp(emergingScroll.scale.x, 1.0, 3.8, dt);
          emergingScroll.scale.setScalar(sc);
          const unrollY = damp(scrollPaper.scale.y, 1.0, 3.4, dt);
          scrollPaper.scale.y = unrollY;
          topRoller.position.y = 0.18 * unrollY;
          botRoller.position.y = -0.18 * unrollY;
        }

        if (elapsed >= 2.95 && !openedTriggered) {
          openedTriggered = true;
          onOpenedRef.current();
        }
      } else {
        chestGroup.rotation.y = 0.24 + Math.sin(now * 0.0012) * 0.04;
      }

      if (sparkCtx) {
        const w = container.clientWidth || 400;
        const h = container.clientHeight || 460;
        sparkCtx.clearRect(0, 0, w, h);
        for (let i = sparks.length - 1; i >= 0; i -= 1) {
          const s = sparks[i];
          s.life += dt;
          if (s.life >= s.maxLife) {
            sparks.splice(i, 1);
            continue;
          }
          s.vy += 110 * dt;
          s.x += s.vx * dt;
          s.y += s.vy * dt;
          const alpha = 1 - s.life / s.maxLife;
          sparkCtx.beginPath();
          sparkCtx.arc(s.x, s.y, s.size * alpha, 0, Math.PI * 2);
          sparkCtx.fillStyle = `rgba(255, 224, 130, ${alpha})`;
          sparkCtx.fill();
        }
      }

      renderer.render(scene, camera);
      rafId = window.requestAnimationFrame(animate);
    };

    rafId = window.requestAnimationFrame(animate);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", handleResize);
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div className="relative -mx-6 flex min-h-[460px] w-[calc(100%+3rem)] items-center justify-center md:mx-0 md:w-full">
      <div
        ref={hostRef}
        role="region"
        aria-label="Cofre navideño 3D"
        className="pointer-events-none h-[460px] w-full"
      />
      <canvas
        ref={sparkRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
      />
    </div>
  );
}
