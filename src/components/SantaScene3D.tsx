"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

export type SantaStage =
  | "waiting"
  | "receiving"
  | "picking-read"
  | "reading"
  | "placing-read"
  | "thinking"
  | "fetching-blank"
  | "writing"
  | "finished";

interface SantaScene3DProps {
  stage: SantaStage;
  writeProgress?: number;
  panLeft?: boolean;
  className?: string;
  loadingText?: string;
  children?: ReactNode;
}

interface FingerJoints {
  mcp: THREE.Object3D | null;
  pip: THREE.Object3D | null;
  dip: THREE.Object3D | null;
}

interface HandFingers {
  thumbCmc: THREE.Object3D | null;
  thumbMcp: THREE.Object3D | null;
  thumbIp: THREE.Object3D | null;
  index: FingerJoints;
  middle: FingerJoints;
  ring: FingerJoints;
  pinky: FingerJoints;
}

const ROW_WIDTHS = [0.135, 0.118, 0.140, 0.125, 0.095];

function damp(current: number, target: number, lambda: number, dt: number): number {
  return THREE.MathUtils.lerp(current, target, 1 - Math.exp(-lambda * dt));
}

function getFingerJoints(root: THREE.Object3D, side: "Left" | "Right", finger: string): FingerJoints {
  return {
    mcp: root.getObjectByName(`${side}_${finger}_MCP`) ?? root.getObjectByName(`${side}${finger}Finger`) ?? null,
    pip: root.getObjectByName(`${side}_${finger}_PIP`) ?? null,
    dip: root.getObjectByName(`${side}_${finger}_DIP`) ?? null,
  };
}

function getFingers(root: THREE.Object3D, side: "Left" | "Right"): HandFingers {
  return {
    thumbCmc: root.getObjectByName(`${side}_Thumb_CMC`) ?? null,
    thumbMcp: root.getObjectByName(`${side}_Thumb_MCP`) ?? root.getObjectByName(`${side}Thumb`) ?? null,
    thumbIp: root.getObjectByName(`${side}_Thumb_IP`) ?? null,
    index: getFingerJoints(root, side, "Index"),
    middle: getFingerJoints(root, side, "Middle"),
    ring: getFingerJoints(root, side, "Ring"),
    pinky: getFingerJoints(root, side, "Pinky"),
  };
}

function dampFinger(finger: FingerJoints, curl: number, lambda: number, dt: number): void {
  if (finger.pip || finger.dip) {
    if (finger.mcp) finger.mcp.rotation.x = damp(finger.mcp.rotation.x, -curl * 0.42, lambda, dt);
    if (finger.pip) finger.pip.rotation.x = damp(finger.pip.rotation.x, -curl * 0.60, lambda, dt);
    if (finger.dip) finger.dip.rotation.x = damp(finger.dip.rotation.x, -curl * 0.30, lambda, dt);
  } else if (finger.mcp) {
    finger.mcp.rotation.x = damp(finger.mcp.rotation.x, curl, lambda, dt);
  }
}

function dampFingers(
  fingers: HandFingers,
  frontCurl: number,
  backCurl: number,
  thumbCurl: number,
  lambda: number,
  dt: number,
  tripodGrip = false
): void {
  if (tripodGrip && fingers.index.pip && fingers.middle.pip && fingers.thumbIp) {
    // Agarre trípode de lápiz: pulgar cerrado hacia el índice, índice arqueado arriba, dedo medio apoyando debajo, anular y meñique recogidos
    if (fingers.thumbCmc) {
      fingers.thumbCmc.rotation.x = damp(fingers.thumbCmc.rotation.x, 0.14, lambda, dt);
      fingers.thumbCmc.rotation.y = damp(fingers.thumbCmc.rotation.y, 0.32, lambda, dt);
      fingers.thumbCmc.rotation.z = damp(fingers.thumbCmc.rotation.z, -0.34, lambda, dt);
    }
    if (fingers.thumbMcp) fingers.thumbMcp.rotation.x = damp(fingers.thumbMcp.rotation.x, -0.58, lambda, dt);
    fingers.thumbIp.rotation.x = damp(fingers.thumbIp.rotation.x, -0.45, lambda, dt);

    if (fingers.index.mcp) fingers.index.mcp.rotation.x = damp(fingers.index.mcp.rotation.x, -0.64, lambda, dt);
    fingers.index.pip.rotation.x = damp(fingers.index.pip.rotation.x, -0.82, lambda, dt);
    if (fingers.index.dip) fingers.index.dip.rotation.x = damp(fingers.index.dip.rotation.x, -0.32, lambda, dt);

    if (fingers.middle.mcp) fingers.middle.mcp.rotation.x = damp(fingers.middle.mcp.rotation.x, -0.78, lambda, dt);
    fingers.middle.pip.rotation.x = damp(fingers.middle.pip.rotation.x, -0.92, lambda, dt);
    if (fingers.middle.dip) fingers.middle.dip.rotation.x = damp(fingers.middle.dip.rotation.x, -0.38, lambda, dt);

    dampFinger(fingers.ring, 1.9, lambda, dt);
    dampFinger(fingers.pinky, 2.0, lambda, dt);
    return;
  }

  if (fingers.thumbCmc) {
    fingers.thumbCmc.rotation.x = damp(fingers.thumbCmc.rotation.x, 0, lambda, dt);
    fingers.thumbCmc.rotation.y = damp(fingers.thumbCmc.rotation.y, 0, lambda, dt);
    fingers.thumbCmc.rotation.z = damp(fingers.thumbCmc.rotation.z, 0, lambda, dt);
  }
  dampFinger(fingers.index, frontCurl, lambda, dt);
  dampFinger(fingers.middle, frontCurl, lambda, dt);
  dampFinger(fingers.ring, backCurl, lambda, dt);
  dampFinger(fingers.pinky, backCurl, lambda, dt);
  if (fingers.thumbIp) {
    if (fingers.thumbMcp) fingers.thumbMcp.rotation.x = damp(fingers.thumbMcp.rotation.x, -thumbCurl * 0.45, lambda, dt);
    fingers.thumbIp.rotation.x = damp(fingers.thumbIp.rotation.x, -thumbCurl * 0.40, lambda, dt);
  } else if (fingers.thumbMcp) {
    fingers.thumbMcp.rotation.x = damp(fingers.thumbMcp.rotation.x, thumbCurl, lambda, dt);
  }
}

/**
 * Escena híbrida ultra-ancha (2700x900, 3:1) de Santa dentro de un único squircle:
 *   - El lienzo interno mantiene un tamaño fijo proporcional a la altura (3:1) para que
 *     expandir el squircle o desplazar a la izquierda no provoque saltos ni franjas oscuras.
 *   - En espera y al terminar, los brazos reposan a los costados sin atravesar el escritorio.
 *   - La escritura avanza línea por línea de arriba a abajo sin que el meñique toque el papel.
 */
export default function SantaScene3D({
  stage,
  writeProgress = 0,
  panLeft = false,
  className = "",
  loadingText = "Preparando escritorio...",
  children,
}: SantaScene3DProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<SantaStage>(stage);
  const writeProgressRef = useRef<number>(writeProgress);
  const stageStartedAtRef = useRef<number>(performance.now());

  const [inView, setInView] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (stageRef.current !== stage) {
      stageRef.current = stage;
      stageStartedAtRef.current = performance.now();
    }
  }, [stage]);

  useEffect(() => {
    writeProgressRef.current = writeProgress;
  }, [writeProgress]);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: "200px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!inView || !hostRef.current) return;
    const container = hostRef.current;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const width = Math.max(container.clientWidth, 480);
    const height = Math.max(container.clientHeight, 160);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 40);
    camera.position.set(0.06, 1.28, 2.52);
    camera.lookAt(0.0, 0.72, 0.06);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.26;
    container.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight("#FFE4C4", 1.15));
    scene.add(new THREE.HemisphereLight("#FFF0D4", "#6B2E38", 1.25));

    const frontWarm = new THREE.DirectionalLight("#FFD8A8", 1.45);
    frontWarm.position.set(1.3, 2.2, 3.4);
    scene.add(frontWarm);

    const candleLight = new THREE.PointLight("#FFB84D", 4.2, 8.5, 1.0);
    candleLight.position.set(-0.42, 0.85, 0.25);
    scene.add(candleLight);

    const fillLeft = new THREE.PointLight("#FFCA7A", 1.35, 6.5, 1.2);
    fillLeft.position.set(0.95, 1.25, 1.55);
    scene.add(fillLeft);

    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);

    let disposed = false;
    let santaRoot: THREE.Object3D | null = null;
    let headNode: THREE.Object3D | null = null;
    let leftArmNode: THREE.Object3D | null = null;
    let rightArmNode: THREE.Object3D | null = null;
    let leftElbowNodes: THREE.Object3D[] = [];
    let rightElbowNodes: THREE.Object3D[] = [];
    let leftHandNode: THREE.Object3D | null = null;
    let rightHandNode: THREE.Object3D | null = null;
    const emptyFingers = (): HandFingers => ({
      thumbCmc: null,
      thumbMcp: null,
      thumbIp: null,
      index: { mcp: null, pip: null, dip: null },
      middle: { mcp: null, pip: null, dip: null },
      ring: { mcp: null, pip: null, dip: null },
      pinky: { mcp: null, pip: null, dip: null },
    });
    let leftFingers: HandFingers = emptyFingers();
    let rightFingers: HandFingers = emptyFingers();
    let quillScene: THREE.Object3D | null = null;
    let quillAttachedToHand = false;

    // 1. Hoja en blanco (reposa dentro del área libre del tapete sin tocar letter-stack)
    const blankSheet = new THREE.Mesh(
      new THREE.BoxGeometry(0.19, 0.004, 0.24),
      new THREE.MeshStandardMaterial({ color: "#FBF1DC", roughness: 0.86 })
    );
    blankSheet.position.set(0.17, 0.631, 0.12);
    blankSheet.rotation.set(0, -0.06, 0);
    scene.add(blankSheet);

    // 5 renglones de tinta hijos directos de `blankSheet` desde la perspectiva de Santa:
    // renglón 0 arriba (más cercano a nosotros, +Z) bajando hacia Santa (-Z), de su izquierda (+X) a su derecha (-X)
    const inkMat = new THREE.MeshStandardMaterial({ color: "#4A251B", roughness: 0.9 });
    const inkRows: THREE.Mesh[] = [];
    for (let i = 0; i < ROW_WIDTHS.length; i += 1) {
      const line = new THREE.Mesh(new THREE.BoxGeometry(ROW_WIDTHS[i], 0.002, 0.0065), inkMat);
      line.position.set(0.070 - ROW_WIDTHS[i] * 0.5, 0.0035, 0.072 - i * 0.036);
      line.visible = false;
      blankSheet.add(line);
      inkRows.push(line);
    }

    // 2. Hoja leída del usuario (colocada en área libre del tapete lejos del platillo de la vela)
    const incomingSheet = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.004, 0.23),
      new THREE.MeshStandardMaterial({ color: "#F2D9B1", roughness: 0.85 })
    );
    incomingSheet.visible = false;
    scene.add(incomingSheet);

    const userInkMat = new THREE.MeshStandardMaterial({ color: "#74503E", roughness: 0.9 });
    for (let i = 0; i < 5; i += 1) {
      const uLine = new THREE.Mesh(
        new THREE.BoxGeometry(0.12 - (i % 3) * 0.018, 0.0018, 0.0045),
        userInkMat
      );
      uLine.position.set(0.0, 0.0032, -0.064 + i * 0.031);
      incomingSheet.add(uLine);
    }

    // Destellos dorados cuando llega la carta al escritorio
    const magicSparkles: { mesh: THREE.Mesh; baseX: number; baseZ: number; phase: number }[] = [];
    const sparkleGeo = new THREE.SphereGeometry(0.012, 8, 8);
    const sparkleMat = new THREE.MeshBasicMaterial({ color: "#FFE28A" });
    for (let i = 0; i < 12; i += 1) {
      const m = new THREE.Mesh(sparkleGeo, sparkleMat);
      const ang = (Math.PI * 2 * i) / 12;
      const bx = Math.cos(ang) * 0.12;
      const bz = 0.14 + Math.sin(ang) * 0.11;
      m.position.set(bx, 0.67, bz);
      m.visible = false;
      scene.add(m);
      magicSparkles.push({ mesh: m, baseX: bx, baseZ: bz, phase: i * 0.55 });
    }

    const leftHandWorld = new THREE.Vector3();
    const rightHandWorld = new THREE.Vector3();
    const quillTipWorld = new THREE.Vector3();
    const quillLocalTarget = new THREE.Vector3();

    Promise.all([
      loader.loadAsync("/assets/models/optimized/elementos/santa-desk.glb"),
      loader.loadAsync("/assets/models/optimized/elementos/santa-candle.glb"),
      loader.loadAsync("/assets/models/optimized/elementos/letter-stack.glb"),
      loader.loadAsync("/assets/models/optimized/elementos/santa-chair.glb"),
      loader.loadAsync("/assets/models/optimized/elementos/santa-claus.glb"),
      loader.loadAsync("/assets/models/optimized/elementos/santa-glasses.glb"),
      loader.loadAsync("/assets/models/optimized/elementos/santa-quill.glb"),
    ])
      .then(([deskGltf, candleGltf, stackGltf, chairGltf, santaGltf, glassesGltf, quillGltf]) => {
        if (disposed) return;

        const occluderMat = new THREE.MeshBasicMaterial({
          colorWrite: false,
          depthWrite: true,
        });
        const applyOccluder = (obj: THREE.Object3D) => {
          obj.traverse((child) => {
            const mesh = child as THREE.Mesh;
            if (mesh.isMesh) {
              mesh.material = occluderMat;
              mesh.renderOrder = -1;
            }
          });
        };

        const deskMask = deskGltf.scene;
        deskMask.position.set(0.0, 0.0, 0.26);
        deskMask.rotation.set(0.0, Math.PI, 0.0);
        applyOccluder(deskMask);
        scene.add(deskMask);

        const candleMask = candleGltf.scene;
        candleMask.position.set(-0.44, 0.62, 0.18);
        candleMask.rotation.set(0.0, -0.55, 0.0);
        applyOccluder(candleMask);
        scene.add(candleMask);

        const stackMask = stackGltf.scene;
        stackMask.position.set(0.42, 0.62, 0.24);
        stackMask.rotation.set(0.0, 0.35, 0.0);
        applyOccluder(stackMask);
        scene.add(stackMask);

        const chair = chairGltf.scene;
        chair.position.set(0.0, 0.0, -0.34);
        scene.add(chair);

        const santa = santaGltf.scene;
        santa.position.set(0.0, 0.202, -0.295);
        santaRoot = santa;
        scene.add(santa);

        const leftLeg = santa.getObjectByName("LeftLeg");
        const rightLeg = santa.getObjectByName("RightLeg");
        if (leftLeg) leftLeg.rotation.set(-1.28, -0.1, 0);
        if (rightLeg) rightLeg.rotation.set(-1.28, 0.1, 0);

        headNode = santa.getObjectByName("Head") ?? null;
        leftArmNode = santa.getObjectByName("LeftArm") ?? null;
        rightArmNode = santa.getObjectByName("RightArm") ?? null;
        leftElbowNodes = ["LeftElbow1", "LeftElbow2", "LeftForearm"]
          .map((n) => santa.getObjectByName(n))
          .filter((o): o is THREE.Object3D => Boolean(o));
        rightElbowNodes = ["RightElbow1", "RightElbow2", "RightForearm"]
          .map((n) => santa.getObjectByName(n))
          .filter((o): o is THREE.Object3D => Boolean(o));
        leftHandNode = santa.getObjectByName("LeftHand") ?? null;
        rightHandNode = santa.getObjectByName("RightHand") ?? null;
        leftFingers = getFingers(santa, "Left");
        rightFingers = getFingers(santa, "Right");

        const glasses = glassesGltf.scene;
        glasses.position.set(0.0, 0.184, 0.186);
        if (headNode) {
          headNode.add(glasses);
        } else {
          santa.add(glasses);
        }

        const quill = quillGltf.scene;
        quill.rotation.order = "YXZ";
        quill.position.set(0.16, 0.640, 0.25);
        quill.rotation.set(1.50, -0.55, 0.18);
        quillScene = quill;
        scene.add(quill);

        setLoaded(true);
      })
      .catch(() => setLoaded(true));

    const handleResize = () => {
      if (!hostRef.current) return;
      const w = Math.max(hostRef.current.clientWidth, 480);
      const h = Math.max(hostRef.current.clientHeight, 160);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);
    window.addEventListener("resize", handleResize);

    let rafId = 0;
    let paused = document.hidden;
    let lastTime = performance.now();
    let elapsed = 0;
    const beatFreq = (130 / 60) * Math.PI;

    const animate = (now: number) => {
      if (paused || disposed) return;
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      elapsed += dt;

      const curStage = stageRef.current;
      const stageAge = (now - stageStartedAtRef.current) / 1000;
      const wp = THREE.MathUtils.clamp(writeProgressRef.current, 0, 1);

      if (!reducedMotion) {
        candleLight.intensity = 4.2 + Math.sin(elapsed * 5.2) * 0.25 + Math.sin(elapsed * 11.4) * 0.12;
      }

      if (santaRoot && headNode && leftArmNode && rightArmNode && leftHandNode && rightHandNode) {
        // Postura relajada en espera y al terminar: brazos descansando a los costados del torso
        let pitchTarget = 0.015;
        let headX = 0.04;
        let headY = 0.04;
        let headZ = -0.025;

        let lArmX = -0.22;
        let lArmY = 0.08;
        let lArmZ = -0.28;
        let rArmX = -0.22;
        let rArmY = -0.08;
        let rArmZ = 0.28;

        let lHandX = 0.04;
        let lHandY = 0.0;
        let lHandZ = 0.06;
        let rHandX = 0.04;
        let rHandY = 0.0;
        let rHandZ = -0.06;
        let lElbowX = -0.03;
        let lElbowZ = 0.0;
        let rElbowX = -0.03;
        let rElbowZ = 0.0;

        let lFrontCurl = 0.32;
        let lBackCurl = 0.36;
        let lThumbCurl = 0.20;
        let rFrontCurl = 0.32;
        let rBackCurl = 0.36;
        let rThumbCurl = 0.20;

        if (curStage === "waiting" || curStage === "finished") {
          const sway = reducedMotion ? 0 : Math.sin(elapsed * beatFreq);
          headZ = -0.025 + sway * 0.036;
          headY = 0.04 + Math.cos(elapsed * beatFreq * 0.5) * 0.04;
          santaRoot.rotation.z = sway * 0.016;
        } else {
          santaRoot.rotation.z = damp(santaRoot.rotation.z, 0, 6, dt);
        }

        if (curStage === "receiving") {
          pitchTarget = 0.04;
          headX = 0.22;
          lArmX = -0.26;
          lArmZ = -0.32;
          rArmX = -0.26;
          rArmZ = 0.32;
        } else if (curStage === "picking-read") {
          const t = Math.min(1, stageAge / 0.75);
          pitchTarget = 0.06;
          headX = 0.22;
          lArmX = THREE.MathUtils.lerp(-1.18, -1.48, t);
          lArmY = 0.12;
          lArmZ = THREE.MathUtils.lerp(0.16, 0.24, t);
          rArmX = THREE.MathUtils.lerp(-1.18, -1.48, t);
          rArmY = -0.12;
          rArmZ = THREE.MathUtils.lerp(-0.16, -0.24, t);
          lElbowX = -0.04;
          rElbowX = -0.04;
          lHandY = THREE.MathUtils.lerp(0.10, 0.24, t);
          rHandY = THREE.MathUtils.lerp(-0.10, -0.24, t);
          lFrontCurl = 0.56;
          lBackCurl = 0.62;
          lThumbCurl = 0.22;
          rFrontCurl = 0.56;
          rBackCurl = 0.62;
          rThumbCurl = 0.22;
        } else if (curStage === "reading") {
          pitchTarget = 0.03;
          headX = 0.16;
          headY = Math.sin(elapsed * 2.1) * 0.04;
          lArmX = -1.48;
          lArmY = 0.10;
          lArmZ = 0.24;
          rArmX = -1.48;
          rArmY = -0.10;
          rArmZ = -0.24;
          lElbowX = -0.05;
          rElbowX = -0.05;
          lHandX = -0.35;
          lHandY = 0.25;
          lHandZ = 0.08;
          rHandX = -0.35;
          rHandY = -0.25;
          rHandZ = -0.08;
          lFrontCurl = 0.68;
          lBackCurl = 0.72;
          lThumbCurl = 0.45;
          rFrontCurl = 0.68;
          rBackCurl = 0.72;
          rThumbCurl = 0.45;
        } else if (curStage === "placing-read") {
          pitchTarget = 0.06;
          headX = 0.24;
          headY = 0.20;
          if (stageAge < 0.7) {
            lArmX = -1.20;
            lArmY = 0.02;
            lArmZ = -0.18;
            lElbowX = -0.03;
            lHandX = -0.02;
            lHandY = -0.22;
            lFrontCurl = 0.48;
            lBackCurl = 0.52;
          } else {
            lArmX = -0.28;
            lArmY = 0.08;
            lArmZ = -0.36;
          }
          rArmX = -0.28;
          rArmZ = 0.36;
        } else if (curStage === "thinking") {
          pitchTarget = 0.02;
          headX = -0.05;
          headY = 0.14;
          lArmX = -0.24;
          lArmZ = -0.30;
          rArmX = -0.24;
          rArmZ = 0.30;
        } else if (curStage === "fetching-blank") {
          pitchTarget = 0.06;
          headX = 0.22;
          headY = stageAge < 0.5 ? -0.18 : -0.06;
          if (stageAge < 0.5) {
            rArmX = -1.20;
            rArmY = -0.26;
            rArmZ = 0.08;
            rElbowX = -0.03;
            lArmX = -0.28;
            lArmZ = -0.36;
          } else {
            rArmX = -1.18;
            rArmY = -0.16;
            rArmZ = -0.08;
            rElbowX = -0.03;
            lArmX = -1.18;
            lArmY = 0.14;
            lArmZ = 0.20;
            lElbowX = -0.03;
          }
          rFrontCurl = 0.44;
        } else if (curStage === "writing") {
          pitchTarget = 0.095;
          const rowFloat = THREE.MathUtils.clamp(wp, 0, 0.999) * ROW_WIDTHS.length;
          const rowIdx = Math.floor(rowFloat);
          const colFrac = rowFloat - rowIdx;

          // Cabeza baja mirando desde el borde superior (+Z) hacia Santa (-Z)
          headX = 0.34 - rowIdx * 0.012;
          headY = 0.02 - (colFrac - 0.5) * 0.08;

          // Mano izquierda de Santa (+X) en pronación (-1.35 rad Y) apoyada plana sobre el borde derecho de la hoja
          rArmX = -1.16;
          rArmY = -0.14;
          rArmZ = -0.22;
          rElbowX = -0.02;
          rElbowZ = -0.08;
          rHandX = 0.20;
          rHandY = -1.35;
          rHandZ = 0.08;
          rFrontCurl = 0.12;
          rBackCurl = 0.15;

          // Mano derecha (-X, LeftArm) en pronación (+1.28 rad Y) sujetando la pluma con agarre trípode
          const wobbleX = reducedMotion ? 0 : Math.cos(elapsed * 20.0) * 0.009;
          const wobbleZ = reducedMotion ? 0 : Math.sin(elapsed * 15.0) * 0.016;
          lArmX = -1.08 + rowIdx * 0.020 + wobbleX;
          lArmY = 0.06;
          lArmZ = 0.50 - colFrac * 0.22 + wobbleZ;
          lElbowX = 0.0;
          lElbowZ = 0.05;

          lHandX = 0.10;
          lHandY = 1.28;
          lHandZ = 0.14;
          lFrontCurl = 0.82;
          lBackCurl = 1.48;
          lThumbCurl = 0.72;
        }

        santaRoot.rotation.x = damp(santaRoot.rotation.x, pitchTarget, 6, dt);
        headNode.rotation.x = damp(headNode.rotation.x, headX, 7, dt);
        headNode.rotation.y = damp(headNode.rotation.y, headY, 7, dt);
        headNode.rotation.z = damp(headNode.rotation.z, headZ, 7, dt);

        leftArmNode.rotation.x = damp(leftArmNode.rotation.x, lArmX, 8, dt);
        leftArmNode.rotation.y = damp(leftArmNode.rotation.y, lArmY, 8, dt);
        // Al subir o bajar entre costado y escritorio, abrir lateralmente para rodear el tablero sin atravesarlo
        const lBypassOut =
          leftArmNode.rotation.x > -0.92 && leftArmNode.rotation.x < -0.38
            ? Math.min(lArmZ, -0.46)
            : lArmZ;
        leftArmNode.rotation.z = damp(leftArmNode.rotation.z, lBypassOut, 9, dt);

        rightArmNode.rotation.x = damp(rightArmNode.rotation.x, rArmX, 8, dt);
        rightArmNode.rotation.y = damp(rightArmNode.rotation.y, rArmY, 8, dt);
        const rBypassOut =
          rightArmNode.rotation.x > -0.92 && rightArmNode.rotation.x < -0.38
            ? Math.max(rArmZ, 0.46)
            : rArmZ;
        rightArmNode.rotation.z = damp(rightArmNode.rotation.z, rBypassOut, 9, dt);

        leftHandNode.rotation.x = damp(leftHandNode.rotation.x, lHandX, 8, dt);
        leftHandNode.rotation.y = damp(leftHandNode.rotation.y, lHandY, 8, dt);
        leftHandNode.rotation.z = damp(leftHandNode.rotation.z, lHandZ, 8, dt);
        rightHandNode.rotation.x = damp(rightHandNode.rotation.x, rHandX, 8, dt);
        rightHandNode.rotation.y = damp(rightHandNode.rotation.y, rHandY, 8, dt);
        rightHandNode.rotation.z = damp(rightHandNode.rotation.z, rHandZ, 8, dt);

        for (const ej of leftElbowNodes) {
          ej.rotation.x = damp(ej.rotation.x, lElbowX, 8, dt);
          ej.rotation.z = damp(ej.rotation.z, lElbowZ, 8, dt);
        }
        for (const ej of rightElbowNodes) {
          ej.rotation.x = damp(ej.rotation.x, rElbowX, 8, dt);
          ej.rotation.z = damp(ej.rotation.z, rElbowZ, 8, dt);
        }

        dampFingers(leftFingers, lFrontCurl, lBackCurl, lThumbCurl, 10, dt, curStage === "writing");
        dampFingers(rightFingers, rFrontCurl, rBackCurl, rThumbCurl, 10, dt, false);
      }

      // Pluma con tallo inferior alargado sujeta entre pulgar, índice y dedo medio tocando el papel (Y = 0.633)
      if (quillScene && leftHandNode) {
        const shouldHoldQuill = curStage === "writing";
        if (shouldHoldQuill && !quillAttachedToHand) {
          quillAttachedToHand = true;
          leftHandNode.add(quillScene);
          quillScene.rotation.order = "XYZ";
          quillScene.position.set(0.032, -0.088, 0.022);
          quillScene.rotation.set(0.12, -0.22, 0.72);
        } else if (!shouldHoldQuill && quillAttachedToHand) {
          quillAttachedToHand = false;
          scene.add(quillScene);
          quillScene.rotation.order = "YXZ";
          quillScene.position.set(0.16, 0.640, 0.25);
          quillScene.rotation.set(1.50, -0.55, 0.18);
        }
        if (shouldHoldQuill) {
          if (!reducedMotion) {
            quillScene.rotation.z = 0.72 + Math.sin(elapsed * 15.0) * 0.04;
          }
          // Ajustar la punta de la pluma en espacio mundial para tocar exactamente la superficie del papel
          quillScene.position.set(0.032, -0.088, 0.022);
          leftHandNode.updateWorldMatrix(true, true);
          quillScene.getWorldPosition(quillTipWorld);
          const dy = THREE.MathUtils.clamp(0.633 - quillTipWorld.y, -0.065, 0.065);
          quillLocalTarget.set(quillTipWorld.x, quillTipWorld.y + dy, quillTipWorld.z);
          leftHandNode.worldToLocal(quillLocalTarget);
          quillScene.position.copy(quillLocalTarget);
        }
      }

      // Destellos mágicos al llegar la hoja
      const showSparkles = curStage === "receiving" && !reducedMotion;
      for (const sp of magicSparkles) {
        sp.mesh.visible = showSparkles;
        if (showSparkles) {
          sp.mesh.position.x = sp.baseX + Math.sin(elapsed * 4.5 + sp.phase) * 0.025;
          sp.mesh.position.y = 0.66 + ((elapsed * 0.24 + sp.phase * 0.1) % 0.16);
          sp.mesh.position.z = sp.baseZ + Math.cos(elapsed * 4.5 + sp.phase) * 0.025;
        }
      }

      // Trayectoria continua sin teletransporte entre ambas hojas
      if (curStage === "waiting") {
        incomingSheet.visible = false;
        blankSheet.position.x = damp(blankSheet.position.x, 0.17, 6, dt);
        blankSheet.position.y = damp(blankSheet.position.y, 0.631, 6, dt);
        blankSheet.position.z = damp(blankSheet.position.z, 0.12, 6, dt);
        blankSheet.rotation.set(0, damp(blankSheet.rotation.y, -0.06, 6, dt), 0);
      } else if (curStage === "receiving") {
        incomingSheet.visible = true;
        incomingSheet.position.x = damp(incomingSheet.position.x, 0.0, 6, dt);
        incomingSheet.position.y = damp(incomingSheet.position.y, 0.634, 6, dt);
        incomingSheet.position.z = damp(incomingSheet.position.z, 0.13, 6, dt);
        incomingSheet.rotation.set(damp(incomingSheet.rotation.x, 0, 6, dt), damp(incomingSheet.rotation.y, 0, 6, dt), 0);
        blankSheet.position.set(0.17, 0.631, 0.12);
      } else if (curStage === "picking-read" && leftHandNode && rightHandNode) {
        incomingSheet.visible = true;
        const t = Math.min(1, stageAge / 0.75);
        leftHandNode.getWorldPosition(leftHandWorld);
        rightHandNode.getWorldPosition(rightHandWorld);
        const targetX = THREE.MathUtils.lerp(0.0, (leftHandWorld.x + rightHandWorld.x) * 0.5, t);
        const targetY = THREE.MathUtils.lerp(0.634, (leftHandWorld.y + rightHandWorld.y) * 0.5 + 0.015, t);
        const targetZ = THREE.MathUtils.lerp(0.13, (leftHandWorld.z + rightHandWorld.z) * 0.5 + 0.025, t);
        incomingSheet.position.set(targetX, targetY, targetZ);
        incomingSheet.rotation.set(THREE.MathUtils.lerp(0, 1.32, t), 0, 0);
        blankSheet.position.set(0.17, 0.631, 0.12);
      } else if (curStage === "reading" && leftHandNode && rightHandNode) {
        incomingSheet.visible = true;
        leftHandNode.getWorldPosition(leftHandWorld);
        rightHandNode.getWorldPosition(rightHandWorld);
        incomingSheet.position.set(
          (leftHandWorld.x + rightHandWorld.x) * 0.5,
          (leftHandWorld.y + rightHandWorld.y) * 0.5 + 0.02,
          (leftHandWorld.z + rightHandWorld.z) * 0.5 - 0.012
        );
        incomingSheet.rotation.x = damp(incomingSheet.rotation.x, 1.32, 8, dt);
        incomingSheet.rotation.y = damp(incomingSheet.rotation.y, 0.0, 8, dt);
        blankSheet.position.set(0.17, 0.631, 0.12);
      } else if (curStage === "placing-read") {
        incomingSheet.visible = true;
        incomingSheet.position.x = damp(incomingSheet.position.x, -0.21, 7, dt);
        incomingSheet.position.y = damp(incomingSheet.position.y, 0.633, 7, dt);
        incomingSheet.position.z = damp(incomingSheet.position.z, 0.20, 7, dt);
        incomingSheet.rotation.x = damp(incomingSheet.rotation.x, 0, 7, dt);
        incomingSheet.rotation.y = damp(incomingSheet.rotation.y, 0.10, 7, dt);
        blankSheet.position.set(0.17, 0.631, 0.12);
      } else if (curStage === "thinking") {
        incomingSheet.visible = true;
        incomingSheet.position.set(-0.21, 0.633, 0.20);
        incomingSheet.rotation.set(0, 0.10, 0);
        blankSheet.position.set(0.17, 0.631, 0.12);
      } else if (curStage === "fetching-blank") {
        incomingSheet.visible = true;
        incomingSheet.position.set(-0.21, 0.633, 0.20);
        incomingSheet.rotation.set(0, 0.10, 0);
        if (stageAge >= 0.45) {
          blankSheet.position.x = damp(blankSheet.position.x, 0.03, 7, dt);
          blankSheet.position.y = damp(blankSheet.position.y, 0.631, 7, dt);
          blankSheet.position.z = damp(blankSheet.position.z, 0.11, 7, dt);
          blankSheet.rotation.y = damp(blankSheet.rotation.y, 0.0, 7, dt);
        } else {
          blankSheet.position.set(0.17, 0.631, 0.12);
        }
      } else if (curStage === "writing" || curStage === "finished") {
        incomingSheet.visible = true;
        incomingSheet.position.set(-0.21, 0.633, 0.20);
        incomingSheet.rotation.set(0, 0.10, 0);
        blankSheet.position.set(0.03, 0.631, 0.11);
        blankSheet.rotation.set(0, 0, 0);
      }

      // Renglones progresivos: arriba (+Z) hacia abajo (-Z), y desde su izquierda (+X) a su derecha (-X)
      const progressActive = curStage === "writing" ? wp : curStage === "finished" ? 1.0 : 0.0;
      inkRows.forEach((line, idx) => {
        if (progressActive <= 0) {
          line.visible = false;
          return;
        }
        const frac = THREE.MathUtils.clamp(progressActive * ROW_WIDTHS.length - idx, 0, 1);
        line.visible = frac > 0.01;
        if (line.visible) {
          line.scale.x = frac;
          line.position.x = 0.070 - ROW_WIDTHS[idx] * frac * 0.5;
        }
      });

      renderer.render(scene, camera);
      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(animate);
      }
    };

    const handleVisibility = () => {
      paused = document.hidden;
      if (!paused && !reducedMotion) {
        lastTime = performance.now();
        rafId = window.requestAnimationFrame(animate);
      } else {
        window.cancelAnimationFrame(rafId);
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    rafId = window.requestAnimationFrame(animate);

    return () => {
      disposed = true;
      resizeObserver.disconnect();
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", handleResize);
      document.removeEventListener("visibilitychange", handleVisibility);
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [inView]);

  return (
    <div
      className={`squircle-panel relative overflow-hidden border border-[#ffb84d]/30 bg-[#3d1821] shadow-2xl ${className}`}
    >
      {/* Lienzo panorámico 3:1 (2700x900) de ancho estable respecto a la altura: expande y panea sin saltos ni franjas */}
      <div
        className={`absolute top-1/2 left-1/2 aspect-[3/1] h-full min-w-[118%] -translate-y-1/2 transition-transform duration-[850ms] ease-in-out ${
          panLeft ? "-translate-x-1/2 lg:-translate-x-[57%]" : "-translate-x-1/2"
        }`}
      >
        <img
          src="/assets/images/workshop-backdrop.webp"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-fill"
        />
        <div
          ref={hostRef}
          role="region"
          aria-label="Escena 3D de Santa en su escritorio iluminado por vela"
          className="pointer-events-none absolute inset-0 z-10 h-full w-full touch-pan-y"
        />
      </div>

      {children}
    </div>
  );
}
