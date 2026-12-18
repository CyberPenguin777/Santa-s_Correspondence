"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  Home,
  Info,
  Languages,
  Mail,
  Square,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { SnowCanvas } from "./SnowCanvas";
import { ParchmentScroll } from "./ParchmentScroll";
import { Footer } from "./Footer";
import type { FairyMagicAction } from "./FairyGuide3D";
import type { SantaStage } from "./SantaScene3D";
import { SITE_STRINGS } from "@/lib/i18n";
import {
  disposeAudioEngine,
  isMusicPlaying,
  pauseAllAudio,
  playSantaIntroEffect,
  playSparkleTone,
  playTtsAudio,
  preloadMusic,
  resumeMusicIfActive,
  setMusicVolume,
  setPencilVolume,
  setTtsVolume,
  startPencilSound,
  stopPencilSound,
  stopTtsAudio,
  unlockAndStartMusic,
} from "@/lib/audioEngine";
import {
  downloadPostcardPng,
  downloadUserLetterPng,
  renderSantaPostcardBase64,
  renderUserLetterBase64,
} from "@/lib/postcardExport";
import type { CartaRegistro, GeocodeResult, Lang } from "@/lib/types";

const SantaScene3D = dynamic(() => import("./SantaScene3D"), {
  ssr: false,
  loading: () => (
    <div
      aria-hidden="true"
      className="h-[460px] w-full sm:h-[520px] lg:h-[560px]"
    />
  ),
});

const FairyChestStage3D = dynamic(() => import("./FairyChestStage3D"), {
  ssr: false,
  loading: () => (
    <div
      aria-hidden="true"
      className="squircle-panel h-[460px] w-full animate-pulse border border-[#ffb84d]/15 bg-[#2e141c]/70"
    />
  ),
});

const FairyGuide3D = dynamic(() => import("./FairyGuide3D"), {
  ssr: false,
});

const MAX_CARTA_LEN = 300;
const MIN_READY_CHARS = 4;
const VALID_NAME_RE = /^(?=(?:.*\p{L}){2})[\p{L}\s.'-]+$/u;
const VALID_CITY_RE = /^(?=(?:.*\p{L}){2})[\p{L}\s.,'-]+$/u;

type ActiveTab = "home" | "mailbox" | "about";

const TAB_HASHES: Record<Lang, Record<ActiveTab, string>> = {
  es: { home: "inicio", mailbox: "buzon", about: "acerca-de" },
  en: { home: "home", mailbox: "mailbox", about: "about" },
};

function parseTabFromHash(hash: string): ActiveTab | null {
  const clean = hash.replace(/^#/, "").trim().toLowerCase();
  if (clean === "inicio" || clean === "home") return "home";
  if (clean === "buzon" || clean === "mailbox") return "mailbox";
  if (clean === "acerca-de" || clean === "acerca" || clean === "about") return "about";
  return null;
}

interface ChristmasWorkbenchProps {
  initialCartas: CartaRegistro[];
  initialLang?: Lang;
  initialTab?: ActiveTab;
}

function renderPostalSealSvg(kind: "reindeer" | "globe", lang: Lang, prefix: string) {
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

  return (
    <svg
      width="72"
      height="72"
      viewBox="0 0 160 160"
      aria-hidden="true"
      className="shrink-0 -rotate-6 opacity-85"
    >
      <defs>
        <path id={`${prefix}-top`} d="M 22,80 A 58,58 0 0,1 138,80" />
        <path id={`${prefix}-bot`} d="M 22,80 A 58,58 0 0,0 138,80" />
      </defs>
      <circle cx="80" cy="80" r="74" fill="none" stroke="#3A2621" strokeWidth="2.4" />
      <circle cx="80" cy="80" r="46" fill="none" stroke="#3A2621" strokeWidth="1.6" />
      <text fill="#3A2621" fontSize="11" fontWeight="700" letterSpacing="1.1">
        <textPath href={`#${prefix}-top`} startOffset="50%" textAnchor="middle">
          {topText}
        </textPath>
      </text>
      <text fill="#3A2621" fontSize="11" fontWeight="700" letterSpacing="1.1">
        <textPath href={`#${prefix}-bot`} startOffset="50%" textAnchor="middle">
          {bottomText}
        </textPath>
      </text>
      {kind === "reindeer" ? (
        <image href="/assets/brand/reindeer-seal.png" x="42" y="42" width="76" height="76" />
      ) : (
        <g transform="translate(80,80)" fill="none" stroke="#3A2621" strokeWidth="2.4">
          <circle cx="0" cy="0" r="26" />
          <line x1="0" y1="-26" x2="0" y2="26" />
          <ellipse cx="0" cy="0" rx="13" ry="26" />
          <line x1="-26" y1="0" x2="26" y2="0" />
          <line x1="-22" y1="-13" x2="22" y2="-13" />
          <line x1="-22" y1="13" x2="22" y2="13" />
        </g>
      )}
    </svg>
  );
}

export function ChristmasWorkbench({
  initialCartas,
  initialLang = "es",
  initialTab = "home",
}: ChristmasWorkbenchProps) {
  const writeSectionRef = useRef<HTMLElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const cityInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const langMenuRef = useRef<HTMLDivElement | null>(null);
  const volumeMenuRef = useRef<HTMLDivElement | null>(null);
  const emailBoxRef = useRef<HTMLDivElement | null>(null);

  const typingTimerRef = useRef<number | null>(null);
  const stageTimersRef = useRef<number[]>([]);
  const pendingSendPromiseRef = useRef<Promise<CartaRegistro> | null>(null);
  const pendingPayloadRef = useRef<{
    nombre: string;
    ciudad: string;
    carta: string;
    lang: Lang;
    shareInMailbox: boolean;
    nivelEspirituNavideno: number;
  } | null>(null);

  const [lang, setLang] = useState<Lang>(initialLang);
  const [activeTab, setActiveTab] = useState<ActiveTab>(initialTab);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [volumeMenuOpen, setVolumeMenuOpen] = useState(false);
  const tabScrollYRef = useRef<Record<ActiveTab, number>>({
    home: 0,
    mailbox: 0,
    about: 0,
  });
  const t = SITE_STRINGS[lang];

  // Control unificado de volumen (0..100) y silencio
  const [volume, setVolume] = useState(65);
  const [muted, setMuted] = useState(false);
  const [musicStarted, setMusicStarted] = useState(false);

  // Estado del cofre y acto del hada (con bloqueo de scroll durante la animación)
  const [chestOpened, setChestOpened] = useState(false);
  const [chestActActive, setChestActActive] = useState(false);
  const [chestActLocked, setChestActLocked] = useState(false);
  const [magicAction, setMagicAction] = useState<FairyMagicAction>(null);
  const autoOpenedOnceRef = useRef(false);
  const lockedScrollYRef = useRef<number | null>(null);
  const lastFormFocusAtRef = useRef<number>(0);

  // Campos del formulario dentro del pergamino
  const [nombre, setNombre] = useState("");
  const [ciudad, setCiudad] = useState("");
  const [carta, setCarta] = useState("");
  const [nivelEspirituNavideno, setNivelEspirituNavideno] = useState(9);
  const [shareInMailbox, setShareInMailbox] = useState(true);
  const [mobileSharePromptOpen, setMobileSharePromptOpen] = useState(false);
  const [isMobileKeyboardOpen, setIsMobileKeyboardOpen] = useState(false);
  const [letterScrollRatio, setLetterScrollRatio] = useState(0);
  const [locating, setLocating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Modo del escritorio de Santa en #escribir (compose -> santa-receiving -> santa-expanded)
  const [deskMode, setDeskMode] = useState<"compose" | "santa-receiving" | "santa-expanded">("compose");
  const [santaStage, setSantaStage] = useState<SantaStage>("waiting");
  const [showReplyScroll, setShowReplyScroll] = useState(false);
  const [activeRegistro, setActiveRegistro] = useState<CartaRegistro | null>(null);
  const [revealedText, setRevealedText] = useState("");
  const [slowConnection, setSlowConnection] = useState(false);

  // Copia guardada del flujo completado para envío por correo o descargas
  const [lastCompletedLetter, setLastCompletedLetter] = useState<{
    nombre: string;
    ciudad: string;
    carta: string;
    lang: Lang;
  } | null>(null);

  // Buzón de cartas recientes y modal centrado
  const [cartasRecientes, setCartasRecientes] = useState<CartaRegistro[]>(initialCartas);
  const [modalRegistro, setModalRegistro] = useState<CartaRegistro | null>(null);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  // Lectura de carta en voz alta con Piper TTS local
  const [ttsTargetId, setTtsTargetId] = useState<string | null>(null);
  const [ttsState, setTtsState] = useState<"idle" | "loading" | "playing">("idle");
  const [ttsError, setTtsError] = useState<string | null>(null);
  const ttsCacheRef = useRef<Map<string, string>>(new Map());
  const ttsAbortRef = useRef<AbortController | null>(null);
  const ttsSessionIdRef = useRef(0);

  // Modal propio de descarga (imagen vs voz de Santa) y barra de progreso
  const [saveChoiceTarget, setSaveChoiceTarget] = useState<"user" | "santa" | null>(null);
  const [voiceDownloadProgress, setVoiceDownloadProgress] = useState<number | null>(null);
  const voiceDownloadAbortRef = useRef<AbortController | null>(null);
  const voiceDownloadingRef = useRef(false);
  const submittingRef = useRef(false);

  // Envío opcional por correo (se oculta si no hay cuota o no está configurado)
  const [emailAvailable, setEmailAvailable] = useState(false);
  const [ttsAvailable, setTtsAvailable] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);
  const [emailValue, setEmailValue] = useState("");
  const [emailSending, setEmailSending] = useState(false);
  const [emailStatus, setEmailStatus] = useState<{ ok: boolean; msg: string } | null>(null);

  useEffect(() => {
    const syncFromQuery = () => {
      const params = new URLSearchParams(window.location.search);
      const parsed = parseTabFromHash(params.get("tab") ?? "");
      if (parsed) {
        setActiveTab(parsed);
      }
    };
    window.addEventListener("popstate", syncFromQuery);
    return () => window.removeEventListener("popstate", syncFromQuery);
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    const expectedTab = TAB_HASHES[lang][activeTab];
    const url = new URL(window.location.href);
    if (url.searchParams.get("tab") !== expectedTab) {
      url.searchParams.set("tab", expectedTab);
      window.history.replaceState(null, "", `${url.pathname}${url.search}`);
    }
  }, [lang, activeTab]);

  useEffect(() => {
    setPrefersReducedMotion(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    fetch("/api/email")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { available?: boolean } | null) => {
        if (data?.available) setEmailAvailable(true);
      })
      .catch(() => undefined);
    fetch("/api/tts")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { available?: boolean } | null) => {
        if (data?.available) setTtsAvailable(true);
      })
      .catch(() => undefined);
  }, []);

  const effectiveVolume = muted ? 0 : volume / 100;
  const replyFinished =
    Boolean(activeRegistro) &&
    revealedText.length >= (activeRegistro?.respuesta.textoCompleto.length ?? 1);
  const isWritingFlowActive =
    Boolean(magicAction) || (deskMode !== "compose" && !replyFinished);
  const isNavigationLocked = chestActLocked || isWritingFlowActive;
  const isHeaderHidden = isNavigationLocked || isMobileKeyboardOpen;
  const isModalOpen =
    Boolean(modalRegistro) ||
    Boolean(saveChoiceTarget) ||
    voiceDownloadProgress !== null ||
    mobileSharePromptOpen;
  const isScrollLocked = isNavigationLocked || isModalOpen;

  const clearStageTimers = useCallback(() => {
    for (const id of stageTimersRef.current) {
      window.clearTimeout(id);
    }
    stageTimersRef.current = [];
  }, []);

  const startMusicNow = useCallback(() => {
    if (muted || volume === 0) return;
    unlockAndStartMusic(volume / 100, () => setMusicStarted(true));
    if (isMusicPlaying()) setMusicStarted(true);
  }, [muted, volume]);

  // Precarga el búfer Web Audio al montar e intenta desbloquear al primer wheel o gesto del usuario
  useEffect(() => {
    preloadMusic();
    startMusicNow();

    const onUnlock = () => {
      startMusicNow();
    };
    window.addEventListener("wheel", onUnlock, { passive: true });
    window.addEventListener("pointerdown", onUnlock, { passive: true });
    window.addEventListener("click", onUnlock, { passive: true });
    window.addEventListener("touchstart", onUnlock, { passive: true });
    window.addEventListener("keydown", onUnlock, { passive: true });
    return () => {
      window.removeEventListener("wheel", onUnlock);
      window.removeEventListener("pointerdown", onUnlock);
      window.removeEventListener("click", onUnlock);
      window.removeEventListener("touchstart", onUnlock);
      window.removeEventListener("keydown", onUnlock);
    };
  }, [startMusicNow]);

  useEffect(() => {
    setMusicVolume(effectiveVolume);
    setPencilVolume(effectiveVolume, santaStage === "writing" && deskMode === "santa-expanded");
    setTtsVolume(effectiveVolume);
  }, [effectiveVolume, santaStage, deskMode]);

  useEffect(() => {
    const handleVis = () => {
      if (document.hidden) {
        pauseAllAudio();
      } else if (effectiveVolume > 0) {
        resumeMusicIfActive(effectiveVolume);
        if (santaStage === "writing" && deskMode === "santa-expanded") {
          startPencilSound(effectiveVolume);
        }
      }
    };
    document.addEventListener("visibilitychange", handleVis);
    return () => document.removeEventListener("visibilitychange", handleVis);
  }, [effectiveVolume, santaStage, deskMode]);

  useEffect(() => {
    const cache = ttsCacheRef.current;
    return () => {
      if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
      clearStageTimers();
      ttsAbortRef.current?.abort();
      for (const url of cache.values()) {
        URL.revokeObjectURL(url);
      }
      cache.clear();
      disposeAudioEngine();
    };
  }, [clearStageTimers]);

  // Bloqueo silencioso de scroll global (durante acto del cofre, escritura de Santa o modal de lectura)
  useEffect(() => {
    if (!isScrollLocked) {
      lockedScrollYRef.current = null;
      document.documentElement.style.overflow = "";
      document.body.style.overflow = "";
      document.body.style.touchAction = "";
      return;
    }

    if (lockedScrollYRef.current === null) {
      lockedScrollYRef.current = Math.round(window.scrollY);
    }

    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    document.body.style.touchAction = isModalOpen ? "" : "none";

    const blockWheelOrTouch = (e: Event) => {
      if (isModalOpen) {
        const target = e.target as HTMLElement | null;
        if (target?.closest("[data-modal-parchment] .parchment-scroll-area")) {
          return;
        }
      }
      e.preventDefault();
    };
    const blockScrollKeys = (e: KeyboardEvent) => {
      if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(e.key)) {
        e.preventDefault();
      }
    };
    const pinScroll = () => {
      if (isModalOpen || lockedScrollYRef.current === null) return;
      if (Math.abs(window.scrollY - lockedScrollYRef.current) > 1) {
        const prevBehavior = document.documentElement.style.scrollBehavior;
        document.documentElement.style.scrollBehavior = "auto";
        window.scrollTo(0, lockedScrollYRef.current);
        document.documentElement.style.scrollBehavior = prevBehavior;
      }
    };

    window.addEventListener("wheel", blockWheelOrTouch, { passive: false, capture: true });
    window.addEventListener("touchmove", blockWheelOrTouch, { passive: false, capture: true });
    window.addEventListener("keydown", blockScrollKeys, { capture: true });
    window.addEventListener("scroll", pinScroll, { passive: true });

    return () => {
      document.documentElement.style.overflow = "";
      document.body.style.overflow = "";
      document.body.style.touchAction = "";
      window.removeEventListener("wheel", blockWheelOrTouch, { capture: true });
      window.removeEventListener("touchmove", blockWheelOrTouch, { capture: true });
      window.removeEventListener("keydown", blockScrollKeys, { capture: true });
      window.removeEventListener("scroll", pinScroll);
    };
  }, [isScrollLocked, isModalOpen]);

  const handleLockedNavClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (isNavigationLocked) {
      e.preventDefault();
    }
  };

  const handleSelectTab = useCallback(
    (tab: ActiveTab) => {
      if (isNavigationLocked) return;
      setLangMenuOpen(false);
      setVolumeMenuOpen(false);
      if (tab === activeTab) return;
      tabScrollYRef.current[activeTab] = window.scrollY;
      const targetY = tabScrollYRef.current[tab] ?? 0;
      setActiveTab(tab);
      window.requestAnimationFrame(() => {
        const prevBehavior = document.documentElement.style.scrollBehavior;
        document.documentElement.style.scrollBehavior = "auto";
        window.scrollTo({ top: targetY, behavior: "instant" as ScrollBehavior });
        document.documentElement.style.scrollBehavior = prevBehavior;
      });
      if (tab === "mailbox") {
        fetch("/api/carta")
          .then((res) => (res.ok ? res.json() : null))
          .then((data: { cartas?: CartaRegistro[] } | null) => {
            if (Array.isArray(data?.cartas)) {
              setCartasRecientes(data.cartas);
            }
          })
          .catch(() => undefined);
      }
    },
    [activeTab, isNavigationLocked]
  );

  useEffect(() => {
    if (isNavigationLocked) {
      setLangMenuOpen(false);
      setVolumeMenuOpen(false);
    }
  }, [isNavigationLocked]);

  useEffect(() => {
    if (!langMenuOpen && !volumeMenuOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (langMenuOpen && !langMenuRef.current?.contains(target)) {
        setLangMenuOpen(false);
      }
      if (volumeMenuOpen && !volumeMenuRef.current?.contains(target)) {
        setVolumeMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setLangMenuOpen(false);
        setVolumeMenuOpen(false);
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [langMenuOpen, volumeMenuOpen]);

  useEffect(() => {
    if (activeTab !== "home") return;
    const el = writeSectionRef.current;
    if (!el) return;
    let delayTimer: number | null = null;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting) && !autoOpenedOnceRef.current && !chestOpened) {
          autoOpenedOnceRef.current = true;
          const targetTop = Math.max(0, el.offsetTop);
          lockedScrollYRef.current = targetTop;
          const prevBehavior = document.documentElement.style.scrollBehavior;
          document.documentElement.style.scrollBehavior = "auto";
          window.scrollTo(0, targetTop);
          document.documentElement.style.overflow = "hidden";
          document.body.style.overflow = "hidden";
          document.body.style.touchAction = "none";
          document.documentElement.style.scrollBehavior = prevBehavior;
          setChestActLocked(true);
          delayTimer = window.setTimeout(() => {
            setChestActActive(true);
          }, 180);
          observer.disconnect();
        }
      },
      { threshold: 0.6 }
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      if (delayTimer) window.clearTimeout(delayTimer);
    };
  }, [chestOpened, activeTab]);

  const handleChestOpened = useCallback(() => {
    playSparkleTone(effectiveVolume);
    setChestOpened(true);
    setChestActActive(false);
    setChestActLocked(false);
  }, [effectiveVolume]);

  // Posiciona automáticamente el cursor real en "Tu nombre" al desplegarse el pergamino (solo en escritorio)
  useEffect(() => {
    if (chestOpened && deskMode === "compose") {
      if (window.matchMedia("(max-width: 767px)").matches) return;
      const id = window.setTimeout(() => {
        nameInputRef.current?.focus({ preventScroll: true });
      }, 60);
      return () => window.clearTimeout(id);
    }
  }, [chestOpened, deskMode]);

  // Detecta teclado móvil de forma confiable en iOS y Android (focusin/focusout + visualViewport)
  useEffect(() => {
    const isEditableInForm = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      if (tag !== "INPUT" && tag !== "TEXTAREA") return false;
      if (target instanceof HTMLInputElement && target.type === "range") return false;
      return Boolean(writeSectionRef.current?.contains(target));
    };

    const syncMobileKeyboard = () => {
      const isMobile = window.matchMedia("(max-width: 767px)").matches;
      if (!isMobile) {
        setIsMobileKeyboardOpen(false);
        return;
      }
      const focusedEditable = isEditableInForm(document.activeElement);
      const vv = window.visualViewport;
      const shrunkViewport = vv ? vv.height < window.innerHeight * 0.78 : false;
      setIsMobileKeyboardOpen(focusedEditable || shrunkViewport);
    };

    const handleFocusIn = (e: FocusEvent) => {
      if (!window.matchMedia("(max-width: 767px)").matches) return;
      if (isEditableInForm(e.target)) {
        lastFormFocusAtRef.current = Date.now();
        setIsMobileKeyboardOpen(true);
      }
    };

    const handleFocusOut = () => {
      window.setTimeout(syncMobileKeyboard, 60);
    };

    syncMobileKeyboard();
    document.addEventListener("focusin", handleFocusIn);
    document.addEventListener("focusout", handleFocusOut);
    window.visualViewport?.addEventListener("resize", syncMobileKeyboard);
    window.addEventListener("resize", syncMobileKeyboard);
    return () => {
      document.removeEventListener("focusin", handleFocusIn);
      document.removeEventListener("focusout", handleFocusOut);
      window.visualViewport?.removeEventListener("resize", syncMobileKeyboard);
      window.removeEventListener("resize", syncMobileKeyboard);
    };
  }, []);

  // Al subir hacia la portada con un campo enfocado en móvil, cierra el teclado y restaura la barra superior
  useEffect(() => {
    if (activeTab !== "home" || !chestOpened) return;
    const handleScrollCloseKeyboard = () => {
      if (Date.now() - lastFormFocusAtRef.current < 450) return;
      const el = writeSectionRef.current;
      if (!el) return;
      if (window.scrollY < el.offsetTop - 140) {
        const active = document.activeElement;
        if (
          active instanceof HTMLElement &&
          (active.tagName === "INPUT" || active.tagName === "TEXTAREA") &&
          el.contains(active)
        ) {
          active.blur();
          setIsMobileKeyboardOpen(false);
        }
      }
    };
    window.addEventListener("scroll", handleScrollCloseKeyboard, { passive: true });
    return () => window.removeEventListener("scroll", handleScrollCloseKeyboard);
  }, [activeTab, chestOpened]);

  useEffect(() => {
    if (activeTab !== "home" || !chestOpened || isScrollLocked || isMobileKeyboardOpen) return;
    let settleTimer: number | null = null;
    let lastY = window.scrollY;
    let lastDirection: "up" | "down" | null = null;

    const cancelPending = () => {
      if (settleTimer) {
        window.clearTimeout(settleTimer);
        settleTimer = null;
      }
    };

    const handleSnapSettle = () => {
      const currentY = window.scrollY;
      if (currentY > lastY + 1) lastDirection = "down";
      else if (currentY < lastY - 1) lastDirection = "up";
      lastY = currentY;

      cancelPending();
      settleTimer = window.setTimeout(() => {
        const el = writeSectionRef.current;
        if (!el) return;
        const targetTop = Math.max(0, el.offsetTop);
        const y = window.scrollY;
        if (y > 8 && y < targetTop - 2) {
          if (lastDirection === "up") {
            window.scrollTo({
              top: y <= targetTop * 0.88 ? 0 : targetTop,
              behavior: "smooth",
            });
          } else {
            window.scrollTo({
              top: y >= targetTop * 0.12 ? targetTop : 0,
              behavior: "smooth",
            });
          }
        }
      }, 240);
    };

    window.addEventListener("touchstart", cancelPending, { passive: true });
    window.addEventListener("scroll", handleSnapSettle, { passive: true });
    return () => {
      window.removeEventListener("touchstart", cancelPending);
      window.removeEventListener("scroll", handleSnapSettle);
      cancelPending();
    };
  }, [activeTab, chestOpened, isScrollLocked, isMobileKeyboardOpen]);

  useEffect(() => {
    if (emailOpen || emailStatus) {
      const id = window.setTimeout(() => {
        emailBoxRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }, 40);
      return () => window.clearTimeout(id);
    }
  }, [emailOpen, emailStatus]);

  useEffect(() => {
    if (!modalRegistro) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setModalRegistro(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modalRegistro]);

  const handleTextareaScroll = () => {
    const el = textareaRef.current;
    if (!el) return;
    const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
    setLetterScrollRatio(maxScroll <= 2 ? 0 : Math.min(1, Math.max(0, el.scrollTop / maxScroll)));
  };

  const startTypewriter = useCallback(
    (registro: CartaRegistro) => {
      if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
      const full = registro.respuesta.textoCompleto;
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      if (reduced) {
        setRevealedText(full);
        setSantaStage("finished");
        stopPencilSound();
        return;
      }

      setRevealedText("");
      setSantaStage("writing");
      startPencilSound(effectiveVolume);

      let index = 0;
      const step = () => {
        index += 1;
        setRevealedText(full.slice(0, index));
        if (index >= full.length) {
          stopPencilSound();
          // Al terminar de escribir, Santa baja los brazos a los costados manteniendo ambas hojas intactas
          setSantaStage("finished");
          return;
        }
        const ch = full[index - 1];
        const delay = ch === "." || ch === ":" || ch === "\n" ? 70 : ch === "," ? 42 : 18;
        typingTimerRef.current = window.setTimeout(step, delay);
      };
      typingTimerRef.current = window.setTimeout(step, 180);
    },
    [effectiveVolume]
  );

  const runDeliveryToSanta = useCallback(
    async (
      payload: {
        nombre: string;
        ciudad: string;
        carta: string;
        lang: Lang;
        shareInMailbox: boolean;
        nivelEspirituNavideno: number;
      },
      requestPromise: Promise<CartaRegistro>
    ) => {
      clearStageTimers();
      // 1. La hoja aparece en el escritorio con destellos mientras la escena conserva su tamaño inicial
      setDeskMode("santa-receiving");
      setShowReplyScroll(false);
      setRevealedText("");
      setSantaStage("receiving");

      try {
        const registro = await requestPromise;
        setActiveRegistro(registro);
        setLastCompletedLetter(payload);
        if (payload.shareInMailbox) {
          setCartasRecientes((prev) => [registro, ...prev].slice(0, 50));
        }

        if (prefersReducedMotion) {
          setDeskMode("santa-expanded");
          setShowReplyScroll(true);
          startTypewriter(registro);
          return;
        }

        // 2. Pausa visible de 1.1 s con la carta sobre el escritorio -> expansión suave (850 ms) ->
        // pausa antes de tomarla (2500 ms) -> recoge y lee -> coloca a la izquierda -> piensa -> toma hoja en blanco -> escribe
        stageTimersRef.current.push(
          window.setTimeout(() => setDeskMode("santa-expanded"), 1100),
          window.setTimeout(() => setSantaStage("picking-read"), 2500),
          window.setTimeout(() => setSantaStage("reading"), 3250),
          window.setTimeout(() => setSantaStage("placing-read"), 6450),
          window.setTimeout(() => setSantaStage("thinking"), 7500),
          window.setTimeout(() => {
            setSantaStage("fetching-blank");
            setShowReplyScroll(true);
          }, 8900),
          window.setTimeout(() => startTypewriter(registro), 10050)
        );
      } catch (err) {
        setDeskMode("compose");
        setShowReplyScroll(false);
        setSantaStage("waiting");
        setFormError(err instanceof Error ? err.message : t.form.errorSend);
      } finally {
        setSubmitting(false);
      }
    },
    [clearStageTimers, prefersReducedMotion, startTypewriter, t.form.errorSend]
  );

  const handleFairyMagicComplete = useCallback(
    (action: Exclude<FairyMagicAction, null>) => {
      setMagicAction(null);
      if (action === "deliver-letter") {
        playSparkleTone(effectiveVolume);
        const payload = pendingPayloadRef.current;
        const reqPromise = pendingSendPromiseRef.current;
        pendingPayloadRef.current = null;
        pendingSendPromiseRef.current = null;
        if (payload && reqPromise) {
          void runDeliveryToSanta(payload, reqPromise);
        }
      }
    },
    [effectiveVolume, runDeliveryToSanta]
  );

  const handleUseLocation = () => {
    if (!navigator.geolocation) {
      setFormError(t.form.errorGeoUnsupported);
      return;
    }
    setLocating(true);
    setFormError(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const lat = pos.coords.latitude.toFixed(5);
          const lon = pos.coords.longitude.toFixed(5);
          const res = await fetch(`/api/geocode?lat=${lat}&lon=${lon}`);
          if (!res.ok) {
            const errData = (await res.json().catch(() => ({}))) as { error?: string };
            throw new Error(errData.error || t.form.errorGeoDenied);
          }
          const data = (await res.json()) as GeocodeResult;
          setCiudad(data.ciudad);
        } catch (err) {
          setFormError(err instanceof Error ? err.message : t.form.errorGeoDenied);
        } finally {
          setLocating(false);
        }
      },
      () => {
        setLocating(false);
        setFormError(t.form.errorGeoDenied);
      },
      { timeout: 8000 }
    );
  };

  const submitLetter = (n: string, c: string, m: string, shareChoice: boolean) => {
    if (submitting || submittingRef.current) return;
    submittingRef.current = true;
    startMusicNow();
    setFormError(null);
    setSlowConnection(false);
    setSubmitting(true);

    const payload = {
      nombre: n,
      ciudad: c,
      carta: m,
      lang,
      shareInMailbox: shareChoice,
      nivelEspirituNavideno,
    };
    const slowTimer = window.setTimeout(() => {
      setSlowConnection(true);
    }, 8000);

    const reqPromise = fetch("/api/carta", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
      .then(async (res) => {
        const data = (await res.json()) as { carta?: CartaRegistro; error?: string };
        if (!res.ok || !data.carta) {
          throw new Error(data.error || t.form.errorSend);
        }
        return data.carta;
      })
      .finally(() => {
        window.clearTimeout(slowTimer);
        setSlowConnection(false);
        submittingRef.current = false;
      });

    if (prefersReducedMotion) {
      void runDeliveryToSanta(payload, reqPromise);
      return;
    }
    pendingPayloadRef.current = payload;
    pendingSendPromiseRef.current = reqPromise;
    setMagicAction("deliver-letter");
  };

  const handleSendClick = () => {
    if (submitting) return;

    const n = (nameInputRef.current?.value ?? nombre).trim();
    const c = (cityInputRef.current?.value ?? ciudad).trim();
    const m = (textareaRef.current?.value ?? carta).trim();
    if (n !== nombre.trim()) setNombre(n);
    if (c !== ciudad.trim()) setCiudad(c);
    if (!n || !c || m.length < MIN_READY_CHARS) {
      setFormError(t.form.errorMissing);
      return;
    }
    if (!VALID_NAME_RE.test(n) || !VALID_CITY_RE.test(c) || n.length > 60 || c.length > 80) {
      setFormError(t.form.errorInvalidNameCity);
      return;
    }
    if (m.length > MAX_CARTA_LEN) {
      setFormError(t.form.errorTooLong);
      return;
    }

    if (window.matchMedia("(max-width: 767px)").matches) {
      (document.activeElement as HTMLElement | null)?.blur();
      setFormError(null);
      setMobileSharePromptOpen(true);
      return;
    }

    submitLetter(n, c, m, shareInMailbox);
  };

  const stopReadingAloud = useCallback(() => {
    ttsSessionIdRef.current += 1;
    ttsAbortRef.current?.abort();
    ttsAbortRef.current = null;
    stopTtsAudio();
    setTtsState("idle");
    setTtsTargetId(null);
  }, []);

  const handleToggleReadAloud = useCallback(
    async (registro: CartaRegistro, targetKey: string) => {
      setTtsError(null);
      if (ttsTargetId === targetKey && ttsState !== "idle") {
        stopReadingAloud();
        return;
      }

      stopReadingAloud();
      const sessionId = ++ttsSessionIdRef.current;
      setTtsTargetId(targetKey);
      setTtsState("loading");

      const cacheKey = `${registro.id}:${lang}`;
      let audioUrl = ttsCacheRef.current.get(cacheKey);
      const introPromise = playSantaIntroEffect(effectiveVolume);

      if (!audioUrl) {
        const controller = new AbortController();
        ttsAbortRef.current = controller;
        try {
          const res = await fetch("/api/tts", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              text: registro.respuesta.textoCompleto,
              lang,
            }),
            signal: controller.signal,
          });
          if (!res.ok) {
            throw new Error(`TTS HTTP ${res.status}`);
          }
          const blob = await res.blob();
          if (controller.signal.aborted || ttsSessionIdRef.current !== sessionId) return;
          audioUrl = URL.createObjectURL(blob);
          ttsCacheRef.current.set(cacheKey, audioUrl);
        } catch (err) {
          if ((err as { name?: string })?.name === "AbortError" || ttsSessionIdRef.current !== sessionId) {
            return;
          }
          stopTtsAudio();
          setTtsState("idle");
          setTtsTargetId(null);
          setTtsError(t.readingModal.ttsError);
          return;
        } finally {
          if (ttsAbortRef.current === controller) {
            ttsAbortRef.current = null;
          }
        }
      }

      await introPromise;
      if (ttsSessionIdRef.current !== sessionId || !audioUrl) return;

      setTtsState("playing");
      const started = await playTtsAudio(audioUrl, effectiveVolume, () => {
        if (ttsSessionIdRef.current === sessionId) {
          setTtsState("idle");
          setTtsTargetId(null);
        }
      });
      if (!started && ttsSessionIdRef.current === sessionId) {
        setTtsState("idle");
        setTtsTargetId(null);
        setTtsError(t.readingModal.ttsError);
      }
    },
    [effectiveVolume, lang, stopReadingAloud, t.readingModal.ttsError, ttsState, ttsTargetId]
  );

  const handleCancelVoiceDownload = useCallback(() => {
    voiceDownloadAbortRef.current?.abort();
    voiceDownloadAbortRef.current = null;
    voiceDownloadingRef.current = false;
    setVoiceDownloadProgress(null);
  }, []);

  const handleDownloadWithVoice = useCallback(
    async (textToRead: string, filename: string, targetLang: Lang) => {
      if (voiceDownloadingRef.current) return;
      setTtsError(null);
      setSaveChoiceTarget(null);

      const cacheKey = `${targetLang}:${textToRead}`;
      const cachedUrl = ttsCacheRef.current.get(cacheKey);
      if (cachedUrl) {
        const a = document.createElement("a");
        a.href = cachedUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        return;
      }

      voiceDownloadingRef.current = true;
      voiceDownloadAbortRef.current?.abort();

      const controller = new AbortController();
      voiceDownloadAbortRef.current = controller;
      setVoiceDownloadProgress(12);

      const progressTimer = window.setInterval(() => {
        setVoiceDownloadProgress((prev) => {
          if (prev === null) return null;
          if (prev >= 88) return prev;
          return Math.min(88, prev + 7);
        });
      }, 320);

      try {
        const res = await fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: textToRead, lang: targetLang }),
          signal: controller.signal,
        });
        if (!res.ok) {
          if (res.status === 429) {
            setTtsAvailable(false);
          }
          throw new Error(`TTS HTTP ${res.status}`);
        }
        const blob = await res.blob();
        if (controller.signal.aborted) return;

        setVoiceDownloadProgress(100);
        const url = URL.createObjectURL(blob);
        ttsCacheRef.current.set(cacheKey, url);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.setTimeout(() => setVoiceDownloadProgress(null), 400);
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") return;
        setVoiceDownloadProgress(null);
        setTtsError(t.readingModal.ttsError);
      } finally {
        window.clearInterval(progressTimer);
        voiceDownloadingRef.current = false;
        if (voiceDownloadAbortRef.current === controller) {
          voiceDownloadAbortRef.current = null;
        }
      }
    },
    [t.readingModal.ttsError]
  );

  const handleWriteAgain = () => {
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    clearStageTimers();
    stopPencilSound();
    stopReadingAloud();
    setTtsError(null);
    setDeskMode("compose");
    setShowReplyScroll(false);
    setSantaStage("waiting");
    setCarta("");
    setLetterScrollRatio(0);
    setFormError(null);
    setEmailOpen(false);
    setEmailStatus(null);
  };

  const handleToggleMute = () => {
    if (muted) {
      setMuted(false);
      const next = volume === 0 ? 60 : volume;
      if (volume === 0) setVolume(60);
      unlockAndStartMusic(next / 100, () => setMusicStarted(true));
    } else {
      setMuted(true);
    }
  };

  const handleVolumeChange = (nextVal: number) => {
    setVolume(nextVal);
    if (nextVal > 0 && muted) setMuted(false);
    if (nextVal > 0) {
      unlockAndStartMusic(nextVal / 100, () => setMusicStarted(true));
    }
  };

  const canSendOrCopy = carta.trim().length >= MIN_READY_CHARS;
  const writeProgress = activeRegistro
    ? revealedText.length / Math.max(1, activeRegistro.respuesta.textoCompleto.length)
    : 0;

  return (
    <div className="relative min-h-screen flex flex-col">
      <SnowCanvas />
      <FairyGuide3D magicAction={magicAction} onMagicComplete={handleFairyMagicComplete} />

      {/* Barra superior unificada (móvil y escritorio); desaparece en los actos bloqueados o con teclado móvil */}
      <header
        aria-hidden={isHeaderHidden}
        className={`fixed inset-x-0 top-0 z-40 w-full bg-[#1a0c12]/95 backdrop-blur-md transition-all duration-300 ${
          isHeaderHidden
            ? "pointer-events-none -translate-y-full opacity-0"
            : "translate-y-0 opacity-100"
        }`}
      >
        <nav
          aria-label={t.nav.ariaLabel}
          className={`mx-auto grid max-w-md grid-cols-4 items-center px-2 pt-[calc(0.45rem+env(safe-area-inset-top))] pb-2 md:max-w-lg md:grid-cols-5 ${
            isNavigationLocked ? "pointer-events-none" : "pointer-events-auto"
          }`}
        >
          {(
            [
              { id: "home", label: t.nav.home, Icon: Home },
              { id: "mailbox", label: t.nav.mailbox, Icon: Mail },
              { id: "about", label: t.nav.about, Icon: Info },
            ] as const
          ).map(({ id, label, Icon }) => {
            const highlighted = !langMenuOpen && !volumeMenuOpen && activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleSelectTab(id)}
                aria-current={activeTab === id ? "page" : undefined}
                className={`flex cursor-pointer flex-col items-center justify-center gap-0.5 py-1 transition ${
                  highlighted
                    ? "text-[#ffb84d]"
                    : "text-[#e6d5c3]/65 hover:text-[#fff9f0]"
                }`}
              >
                <Icon
                  className={`h-5 w-5 ${highlighted ? "fill-[#ffb84d]/25" : ""}`}
                  strokeWidth={highlighted ? 2.2 : 1.8}
                  aria-hidden="true"
                />
                <span className="text-[11px] font-medium leading-tight">{label}</span>
              </button>
            );
          })}

          {/* Volumen desplegable (solo escritorio) */}
          <div ref={volumeMenuRef} className="relative hidden md:block">
            <button
              type="button"
              onClick={() => {
                setLangMenuOpen(false);
                setVolumeMenuOpen((prev) => !prev);
              }}
              aria-expanded={volumeMenuOpen}
              aria-label={t.audio.volumeAria}
              className={`flex w-full cursor-pointer flex-col items-center justify-center gap-0.5 py-1 transition ${
                volumeMenuOpen
                  ? "text-[#ffb84d]"
                  : "text-[#e6d5c3]/65 hover:text-[#fff9f0]"
              }`}
            >
              {muted || volume === 0 ? (
                <VolumeX
                  className={`h-5 w-5 ${volumeMenuOpen ? "fill-[#ffb84d]/25" : ""}`}
                  strokeWidth={volumeMenuOpen ? 2.2 : 1.8}
                  aria-hidden="true"
                />
              ) : (
                <Volume2
                  className={`h-5 w-5 ${volumeMenuOpen ? "fill-[#ffb84d]/25" : ""}`}
                  strokeWidth={volumeMenuOpen ? 2.2 : 1.8}
                  aria-hidden="true"
                />
              )}
              <span className="text-[11px] font-medium leading-tight">{t.nav.volume}</span>
            </button>

            {volumeMenuOpen && (
              <div className="absolute left-1/2 top-full mt-2.5 flex -translate-x-1/2 items-center gap-2.5 rounded-xl bg-[#241018]/95 px-3 py-2.5 shadow-2xl backdrop-blur-md">
                <button
                  type="button"
                  onClick={handleToggleMute}
                  aria-label={muted || volume === 0 ? t.audio.unmute : t.audio.mute}
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[#ffb84d] transition hover:bg-[#2e141c]"
                >
                  {muted || volume === 0 ? (
                    <VolumeX className="h-4 w-4 text-[#e6d5c3]" strokeWidth={1.85} aria-hidden="true" />
                  ) : (
                    <Volume2 className="h-4 w-4 text-[#ffb84d]" strokeWidth={1.85} aria-hidden="true" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={muted ? 0 : volume}
                  onChange={(e) => handleVolumeChange(Number(e.target.value))}
                  aria-label={t.audio.volumeAria}
                  className="volume-slider"
                />
              </div>
            )}
          </div>

          {/* Selector desplegable de idioma (móvil y escritorio) */}
          <div ref={langMenuRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setVolumeMenuOpen(false);
                setLangMenuOpen((prev) => !prev);
              }}
              aria-expanded={langMenuOpen}
              aria-label={t.langLabel}
              className={`flex w-full cursor-pointer flex-col items-center justify-center gap-0.5 py-1 transition ${
                langMenuOpen
                  ? "text-[#ffb84d]"
                  : "text-[#e6d5c3]/65 hover:text-[#fff9f0]"
              }`}
            >
              <Languages
                className="h-5 w-5"
                strokeWidth={langMenuOpen ? 2.2 : 1.8}
                aria-hidden="true"
              />
              <span className="text-[11px] font-medium leading-tight">{t.nav.language}</span>
            </button>

            {langMenuOpen && (
              <div
                role="group"
                aria-label={t.langLabel}
                className="absolute left-1/2 top-full mt-2.5 flex w-[132px] -translate-x-1/2 flex-col gap-1 rounded-xl bg-[#241018]/95 p-1.5 shadow-2xl backdrop-blur-md"
              >
                {(
                  [
                    { code: "es", label: "Español" },
                    { code: "en", label: "English" },
                  ] as const
                ).map(({ code, label }) => {
                  const active = lang === code;
                  return (
                    <button
                      key={code}
                      type="button"
                      onClick={() => {
                        setLang(code);
                        setLangMenuOpen(false);
                      }}
                      aria-pressed={active}
                      className={`w-full cursor-pointer rounded-lg px-3 py-2 text-center text-sm font-semibold transition ${
                        active
                          ? "bg-[#a31b32] text-[#fff9f0]"
                          : "text-[#e6d5c3] hover:bg-[#2e141c] hover:text-[#fff9f0]"
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </nav>
      </header>

      <main className="relative z-20 flex flex-1 flex-col">
        <div className={activeTab === "home" ? "w-full" : "hidden"}>
          {/* Sección 1: Portada a pantalla completa (100svh) */}
            <section
              id="inicio"
              className="relative flex h-[100svh] w-full items-center justify-center overflow-hidden px-6 text-center"
            >
              <img
                src="/assets/images/hero-north-pole.webp"
                alt={t.hero.title}
                fetchPriority="high"
                className="pointer-events-none absolute inset-0 h-full w-full object-cover"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#1a0c12]/65 via-[#1a0c12]/52 to-[#1a0c12]"
              />

              <div className="relative z-10 mx-auto flex max-w-3xl flex-col items-center pt-4 md:pt-12">
                <h1 className="whitespace-pre-line text-[32px] font-bold tracking-tight text-[#fff9f0] drop-shadow-lg sm:text-6xl sm:leading-[1.06]">
                  {t.hero.title}
                </h1>
                <p className="mt-5 max-w-xl text-base leading-relaxed text-[#f6e7c8] sm:text-lg">
                  {t.hero.subtitle}
                </p>

                <a
                  href="#escribir"
                  onClick={handleLockedNavClick}
                  className="scroll-invite-bounce mt-10 inline-flex flex-col items-center gap-1.5 text-base font-semibold tracking-wide text-[#fff4d2] sm:text-lg"
                >
                  <span>{t.hero.scrollInvite}</span>
                  <ChevronDown className="h-6 w-6 text-[#ffb84d]" strokeWidth={2} aria-hidden="true" />
                </a>
              </div>
            </section>

            {/* Sección 2: Cofre/carta + un único squircle de Santa que se expande suavemente con overlays encima */}
            <section
              id="escribir"
              ref={writeSectionRef}
              className="mx-auto flex min-h-[100lvh] w-full max-w-7xl flex-col justify-start px-6 pt-16 pb-10 md:min-h-[100svh] md:justify-center md:pt-[74px] md:pb-3"
            >
          <div className="flex w-full flex-col items-center lg:flex-row">
            {/* Columna izquierda: cofre / pergamino (se contrae suavemente al expandirse Santa, sin rebote) */}
            <div
              aria-hidden={deskMode === "santa-expanded"}
              className={`transition-all duration-[850ms] ease-in-out ${
                deskMode === "santa-expanded"
                  ? "pointer-events-none m-0 h-0 max-h-0 w-0 overflow-hidden p-0 opacity-0"
                  : deskMode === "santa-receiving"
                    ? "hidden w-full opacity-100 lg:block lg:w-1/2 lg:pr-8"
                    : "w-full opacity-100 lg:w-1/2 lg:pr-8"
              }`}
            >
              {!chestOpened ? (
                <FairyChestStage3D active={chestActActive} onOpened={handleChestOpened} />
              ) : (
                <ParchmentScroll scrollable={false} externalScrollRatio={letterScrollRatio}>
                  <form onSubmit={(e) => e.preventDefault()} className="space-y-3" noValidate>
                    {/* Línea: Tu nombre */}
                    <div className="flex flex-wrap items-baseline justify-center gap-2 sm:justify-start">
                      <label htmlFor="campo-nombre" className="w-full text-center text-sm font-semibold text-[#2b1b17] sm:w-auto sm:text-left">
                        {t.form.nameLabel}
                      </label>
                      <div className="ink-line-wrap relative flex min-w-[160px] flex-1 items-center">
                        <input
                          ref={nameInputRef}
                          id="campo-nombre"
                          type="text"
                          required
                          maxLength={60}
                          value={nombre}
                          onChange={(e) => {
                            setNombre(e.target.value);
                            if (formError) setFormError(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              cityInputRef.current?.focus();
                            }
                          }}
                          placeholder={t.form.namePlaceholder}
                          className="ink-line-field w-full text-sm"
                        />
                      </div>
                    </div>

                    {/* Línea: Tu ciudad + botón Usar mi ubicación */}
                    <div className="flex flex-wrap items-center gap-2">
                      <label htmlFor="campo-ciudad" className="text-sm font-semibold text-[#2b1b17]">
                        {t.form.cityLabel}
                      </label>
                      <div className="ink-line-wrap relative flex min-w-[130px] flex-1 items-center">
                        <input
                          ref={cityInputRef}
                          id="campo-ciudad"
                          type="text"
                          required
                          maxLength={80}
                          value={ciudad}
                          onChange={(e) => {
                            setCiudad(e.target.value);
                            if (formError) setFormError(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              textareaRef.current?.focus();
                            }
                          }}
                          placeholder={t.form.cityPlaceholder}
                          className="ink-line-field w-full text-sm"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={handleUseLocation}
                        disabled={locating}
                        className="retro-btn retro-btn-sm mx-auto min-w-[156px] shrink-0 justify-center sm:mx-0"
                      >
                        {locating ? t.form.locating : t.form.useLocation}
                      </button>
                    </div>

                    {/* Sugerencias rápidas: 2 arriba y 2 abajo */}
                    <div>
                      <p className="mb-1.5 whitespace-pre-line text-center text-xs font-semibold text-[#5e4439] sm:whitespace-normal">
                        {t.form.ideasPrompt}
                      </p>
                      <div className="grid grid-cols-2 grid-rows-2 gap-2" role="group" aria-label={t.form.ideasPrompt}>
                        {t.form.ideas.map((idea) => (
                          <button
                            key={idea.label}
                            type="button"
                            onClick={() => setCarta(idea.text)}
                            className="retro-btn retro-btn-sm h-9 w-full justify-center text-center whitespace-nowrap"
                          >
                            {idea.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Cuadro squircle de tamaño fijo + espacio fijo reservado */}
                    <div>
                      <div className="letter-squircle-box relative p-3.5">
                        <textarea
                          ref={textareaRef}
                          id="campo-carta"
                          aria-label={t.form.letterPlaceholder}
                          required
                          rows={5}
                          maxLength={MAX_CARTA_LEN}
                          value={carta}
                          onScroll={handleTextareaScroll}
                          onChange={(e) => {
                            setCarta(e.target.value);
                            if (formError) setFormError(null);
                            handleTextareaScroll();
                          }}
                          placeholder={t.form.letterPlaceholder}
                          className="parchment-scroll-area font-handwriting h-[136px] w-full resize-none border-0 bg-transparent text-[28px] leading-snug text-[#2b1b17] placeholder:font-sans placeholder:text-sm placeholder:text-[#5e4439]/60 focus:outline-none"
                        />
                      </div>

                      <div
                        className={`mt-2 flex items-center gap-3 px-1 ${
                          carta.length > 0 ? "justify-between" : "justify-center"
                        }`}
                      >
                        <label
                          htmlFor="campo-espiritu"
                          className="flex items-center gap-2 text-xs font-semibold text-[#2b1b17]"
                        >
                          <span className="whitespace-nowrap">{t.mailbox.spiritLabel}:</span>
                          <input
                            id="campo-espiritu"
                            type="range"
                            min={1}
                            max={10}
                            value={nivelEspirituNavideno}
                            onChange={(e) => setNivelEspirituNavideno(Number(e.target.value))}
                            className="h-1.5 w-20 cursor-pointer accent-[#3f5e3a] sm:w-36"
                          />
                          <span className="font-mono-num min-w-[18px] text-center font-bold text-[#3f5e3a]">
                            {nivelEspirituNavideno}
                          </span>
                        </label>

                        {carta.length > 0 && (
                          <p className="font-mono-num shrink-0 text-[11px] font-medium text-[#5e4439]">
                            {carta.length}/{MAX_CARTA_LEN}
                          </p>
                        )}
                      </div>
                    </div>

                    <div
                      aria-hidden={!canSendOrCopy}
                      className={`hidden flex-wrap items-center justify-center gap-3 pt-3 pb-1 text-sm text-[#2b1b17] transition-opacity duration-200 md:flex ${
                        canSendOrCopy ? "opacity-100" : "pointer-events-none opacity-0"
                      }`}
                    >
                      <span className="font-semibold text-[#2b1b17]">{t.form.shareLabel}</span>
                      <div
                        role="radiogroup"
                        aria-label={t.form.shareLabel}
                        className="inline-flex items-center gap-1.5"
                      >
                        {[
                          { value: true, label: t.form.shareYes },
                          { value: false, label: t.form.shareNo },
                        ].map((opt) => {
                          const selected = shareInMailbox === opt.value;
                          return (
                            <button
                              key={opt.label}
                              type="button"
                              role="radio"
                              aria-checked={selected}
                              onClick={() => setShareInMailbox(opt.value)}
                              className={`min-w-[46px] cursor-pointer rounded-full border px-3 py-0.5 text-center text-sm font-semibold transition ${
                                selected
                                  ? "border-[#3f5e3a] bg-[#3f5e3a] text-[#fff9f0]"
                                  : "border-[#9c4f1e]/35 bg-transparent text-[#2b1b17] hover:border-[#3f5e3a]/60"
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Mensaje de error limpio: solo texto rojo centrado sin recuadro */}
                    <div className="flex min-h-[22px] items-center justify-center">
                      {formError && (
                        <p role="alert" className="text-center text-xs font-semibold text-[#a31b32] text-balance">
                          {formError}
                        </p>
                      )}
                    </div>

                    {/* Espacio siempre reservado para los botones */}
                    <div
                      className={`grid min-h-[42px] grid-cols-2 items-center gap-2 pt-1 transition-opacity sm:flex sm:justify-between ${
                        canSendOrCopy ? "opacity-100" : "pointer-events-none opacity-0"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => downloadUserLetterPng(nombre, ciudad, carta, lang)}
                        className="retro-btn retro-btn-sm w-full justify-center sm:w-auto sm:min-w-[144px]"
                        tabIndex={canSendOrCopy ? 0 : -1}
                      >
                        {t.form.saveCopyBefore}
                      </button>

                      <button
                        type="button"
                        onClick={handleSendClick}
                        disabled={submitting || !canSendOrCopy}
                        className="retro-btn retro-btn-primary retro-btn-sm w-full justify-center sm:w-auto sm:min-w-[144px] sm:px-6"
                        tabIndex={canSendOrCopy ? 0 : -1}
                      >
                        {submitting ? t.form.sending : t.form.sendToSanta}
                      </button>
                    </div>
                  </form>
                </ParchmentScroll>
              )}
            </div>

            {/* Único squircle de Santa: en móvil oculto mientras se escribe, en escritorio crece suavemente al 100% */}
            <div
              className={`transition-all duration-[850ms] ease-in-out ${
                deskMode === "compose"
                  ? "hidden lg:block lg:w-1/2"
                  : deskMode === "santa-receiving"
                    ? "w-full lg:w-1/2"
                    : "w-full"
              }`}
            >
              <SantaScene3D
                stage={santaStage}
                writeProgress={writeProgress}
                panLeft={deskMode === "santa-expanded" && showReplyScroll}
                className={`w-full transition-[height] duration-700 ease-in-out ${
                  deskMode === "santa-expanded" && replyFinished
                    ? "h-[min(450px,calc(100svh-146px))] sm:h-[min(490px,calc(100svh-142px))] lg:h-[min(410px,calc(100svh-245px))]"
                    : "h-[min(450px,calc(100svh-146px))] sm:h-[min(490px,calc(100svh-142px))] lg:h-[min(515px,calc(100svh-138px))]"
                }`}
                loadingText=""
              >
                {deskMode === "santa-expanded" && santaStage === "thinking" && (
                  <div className="pointer-events-none absolute top-4 left-1/2 z-30 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 text-center">
                    <p className="text-sm font-semibold text-[#ffb84d] drop-shadow-[0_2px_6px_rgba(16,6,10,0.92)]">
                      {t.readingModal.thinkingStatus}
                    </p>
                    {slowConnection && (
                      <p className="mt-1.5 rounded-lg bg-[#1a0c12]/80 px-3 py-1 text-xs text-[#fff4d2] shadow">
                        {t.readingModal.slowConnectionWarning}
                      </p>
                    )}
                  </div>
                )}

                {deskMode === "santa-expanded" && showReplyScroll && (
                  <div className="absolute top-1/2 right-4 z-20 w-[calc(100%-2rem)] -translate-y-1/2 sm:right-6 sm:w-[390px] lg:w-[420px]">
                    <ParchmentScroll
                      maxBodyHeightClass="h-[205px] sm:h-[245px] lg:h-[275px]"
                      scrollable
                      autoScrollToBottom={!replyFinished}
                      autoScrollTrigger={revealedText.length}
                      lockUserScroll={isWritingFlowActive}
                    >
                      <div className="flex items-start justify-between gap-2 border-b border-[#9c4f1e]/25 pb-2">
                        <div className="space-y-0.5 text-xs">
                          <p className="font-bold text-[#a31b32]">{t.readingModal.fromLabel}</p>
                          <p className="text-[#5e4439]">{t.readingModal.originLabel}</p>
                          {activeRegistro && (
                            <>
                              <p className="font-semibold text-[#2b1b17]">
                                {t.readingModal.toLabel} {activeRegistro.nombre}
                              </p>
                              <p className="text-[#5e4439]">
                                {t.readingModal.destLabel} {activeRegistro.ciudad}
                              </p>
                            </>
                          )}
                        </div>
                        {renderPostalSealSvg("reindeer", lang, "reply-seal")}
                      </div>

                      <div className="font-handwriting mt-3 whitespace-pre-line text-[30px] leading-snug text-[#2b1b17]">
                        {santaStage === "writing" || santaStage === "finished"
                          ? revealedText
                          : activeRegistro && replyFinished
                            ? activeRegistro.respuesta.textoCompleto
                            : "..."}
                      </div>
                    </ParchmentScroll>
                  </div>
                )}

              </SantaScene3D>
            </div>
          </div>

          {deskMode === "santa-expanded" && (
            <div className="mt-4 flex flex-col items-center gap-3 text-center">
              {showReplyScroll && replyFinished && activeRegistro && (
                <>
                  <div className="flex flex-col items-center justify-center gap-2.5 sm:flex-row sm:flex-wrap">
                    <button
                      type="button"
                      onClick={() => downloadPostcardPng(activeRegistro, lang)}
                      className="retro-btn retro-btn-sm sm:min-w-[200px]"
                    >
                      {t.readingModal.saveAsImage}
                    </button>
                    {ttsAvailable && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleDownloadWithVoice(
                            activeRegistro.respuesta.textoCompleto,
                            `respuesta-santa-${activeRegistro.nombre.toLowerCase().replace(/[^a-z0-9]+/gi, "-") || "amigo"}.wav`,
                            lang
                          )
                        }
                        className="retro-btn retro-btn-primary retro-btn-sm sm:min-w-[200px]"
                      >
                        <Volume2 className="h-4 w-4" aria-hidden="true" />
                        {t.readingModal.saveWithVoice}
                      </button>
                    )}
                    {emailAvailable && lastCompletedLetter && (
                      <button
                        type="button"
                        onClick={() => {
                          setEmailOpen((prev) => !prev);
                          setEmailStatus(null);
                        }}
                        className="retro-btn retro-btn-sm sm:min-w-[200px]"
                      >
                        <Mail className="h-4 w-4" aria-hidden="true" />
                        {t.reminder.sendByEmail}
                      </button>
                    )}
                  </div>

                  {emailAvailable && emailOpen && lastCompletedLetter && (
                    <div
                      ref={emailBoxRef}
                      className="mx-auto w-full max-w-md rounded-2xl border border-[#ffb84d]/25 bg-[#2e141c]/90 p-4 text-left"
                    >
                      <form
                        className="flex flex-col gap-2 sm:flex-row"
                        onSubmit={async (e) => {
                          e.preventDefault();
                          if (emailSending) return;
                          setEmailSending(true);
                          setEmailStatus(null);
                          try {
                            const [santaPngBase64, userPngBase64] = await Promise.all([
                              renderSantaPostcardBase64(activeRegistro, lang),
                              renderUserLetterBase64(
                                lastCompletedLetter.nombre,
                                lastCompletedLetter.ciudad,
                                lastCompletedLetter.carta,
                                lastCompletedLetter.lang
                              ),
                            ]);
                            const res = await fetch("/api/email", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                email: emailValue,
                                nombre: lastCompletedLetter.nombre,
                                ciudad: lastCompletedLetter.ciudad,
                                userLetter: lastCompletedLetter.carta,
                                santaReply: activeRegistro.respuesta.textoCompleto,
                                santaPngBase64,
                                userPngBase64,
                                lang,
                              }),
                            });
                            const data = (await res.json()) as {
                              ok?: boolean;
                              available?: boolean;
                              error?: string;
                            };
                            if (data.available === false || res.status === 429) {
                              setEmailAvailable(false);
                              setEmailOpen(false);
                              return;
                            }
                            if (!res.ok || !data.ok) {
                              setEmailStatus({ ok: false, msg: data.error || t.form.errorSend });
                            } else {
                              setEmailStatus({ ok: true, msg: t.reminder.emailSent });
                              setEmailValue("");
                              window.setTimeout(() => {
                                setEmailStatus(null);
                                setEmailOpen(false);
                              }, 4000);
                            }
                          } catch {
                            setEmailStatus({ ok: false, msg: t.form.errorSend });
                          } finally {
                            setEmailSending(false);
                          }
                        }}
                      >
                        <input
                          type="email"
                          required
                          value={emailValue}
                          onChange={(e) => setEmailValue(e.target.value)}
                          placeholder={t.reminder.emailPlaceholder}
                          className="w-full rounded-lg border border-[#ffb84d]/30 bg-[#1a0c12] px-3 py-1.5 text-sm text-[#fff9f0] placeholder:text-[#e6d5c3]/50 focus:border-[#ffb84d] focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={emailSending}
                          className="retro-btn retro-btn-sm shrink-0 !border-[#5f8558] !bg-[#3f5e3a] !text-[#fff9f0] hover:!bg-[#324c2e] disabled:!bg-[#3f5e3a]/80"
                        >
                          {emailSending ? t.reminder.emailSending : t.reminder.emailSend}
                        </button>
                      </form>
                      <div className="mt-2 flex min-h-[20px] items-center justify-center text-center text-xs">
                        {emailStatus ? (
                          <p
                            className={`font-medium ${
                              emailStatus.ok ? "text-[#a3e635]" : "text-[#ffb84d]"
                            }`}
                          >
                            {emailStatus.msg}
                          </p>
                        ) : emailSending ? (
                          <span aria-hidden="true">&nbsp;</span>
                        ) : (
                          <p className="text-[#e6d5c3]/80">{t.reminder.emailPrivacyNote}</p>
                        )}
                      </div>
                    </div>
                  )}
                </>
              )}
              {ttsError && (
                <p className="text-xs font-medium text-[#ffb84d]">{ttsError}</p>
              )}
              {showReplyScroll && replyFinished && (
                <div className="flex flex-wrap items-center justify-center gap-5 pt-1">
                  <button
                    type="button"
                    onClick={() => handleSelectTab("mailbox")}
                    className="cursor-pointer border-b border-current bg-transparent pb-0.5 text-sm font-medium text-[#fff4d2] transition hover:text-[#ffb84d]"
                  >
                    {t.readingModal.viewMailbox}
                  </button>
                  <button
                    type="button"
                    onClick={handleWriteAgain}
                    className="cursor-pointer border-b border-current bg-transparent pb-0.5 text-sm font-medium text-[#fff4d2] transition hover:text-[#ffb84d]"
                  >
                    {t.readingModal.writeAgain}
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
        </div>

        {/* Pestaña 2: Buzón de cartas recientes (siempre visible) */}
        {activeTab === "mailbox" && (
          <section
            id="buzon"
            className="mx-auto flex w-full max-w-7xl flex-1 items-center px-6 pt-[76px] pb-4"
          >
            <div className="grid w-full grid-cols-1 items-center gap-8 lg:grid-cols-12">
              <div className="order-2 lg:order-1 lg:col-span-5">
                <div className="squircle-panel overflow-hidden border border-[#ffb84d]/30 bg-[#140d1a] shadow-2xl">
                  {prefersReducedMotion ? (
                    <img
                      src="/assets/images/reindeer-snowman-poster.webp"
                      alt="Reno y muñeco de nieve entre regalos y pinos nevados"
                      className="aspect-square w-full object-cover"
                    />
                  ) : (
                    <video
                      src="/assets/video/reindeer-snowman.mp4"
                      poster="/assets/images/reindeer-snowman-poster.webp"
                      autoPlay
                      loop
                      muted
                      playsInline
                      aria-label="Reno y muñeco de nieve bailando entre regalos bajo la nieve"
                      className="aspect-square w-full object-cover"
                    />
                  )}
                </div>
              </div>

              <div className="order-1 lg:order-2 lg:col-span-7">
                <h2 className="mb-4 whitespace-pre-line text-center text-2xl font-bold text-[#fff9f0] sm:text-3xl">
                  {t.mailbox.title}
                </h2>

                {cartasRecientes.length === 0 ? (
                  <p className="squircle-card border border-[#9c4f1e]/35 bg-[#2e141c]/80 p-6 text-center text-sm text-[#e6d5c3]">
                    {t.mailbox.empty}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {cartasRecientes.slice(0, 5).map((item) => (
                      <article
                        key={item.id}
                        className="squircle-card flex flex-col justify-between gap-2.5 border border-[#9c4f1e]/35 bg-[#2e141c]/85 p-3 sm:flex-row sm:items-center sm:gap-5 sm:px-5 sm:py-2.5"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-baseline gap-2">
                            <h3 className="text-sm font-bold text-[#fff4d2]">{item.nombre}</h3>
                            <span className="text-xs text-[#e6d5c3]">{item.ciudad}</span>
                            <span className="font-mono-num ml-auto text-[11px] font-medium text-[#9fd397]">
                              {t.mailbox.spiritLabel}: {item.nivelEspirituNavideno ?? 9}
                            </span>
                          </div>
                          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#e6d5c3]">
                            {item.carta}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => setModalRegistro(item)}
                          className="retro-btn retro-btn-sm shrink-0"
                        >
                          {t.mailbox.readFull}
                        </button>
                      </article>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>
        )}

        {/* Pestaña 3: Acerca de (siempre visible, sin squircles ni descargas) */}
        {activeTab === "about" && (
          <section
            id="acerca"
            className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-6 pt-[76px] pb-6"
          >
            <div
              className="squircle-panel mx-auto aspect-video w-full overflow-hidden border border-[#ffb84d]/30 bg-[#0d1022] shadow-2xl"
              style={{ maxWidth: "min(860px, calc(41svh * 16 / 9))" }}
            >
              {prefersReducedMotion ? (
                <img
                  src="/assets/images/santa-sleigh-finale-poster.webp"
                  alt={t.finale.videoAria}
                  className="h-full w-full object-contain"
                />
              ) : (
                <video
                  src="/assets/video/santa-sleigh-finale.mp4"
                  poster="/assets/images/santa-sleigh-finale-poster.webp"
                  autoPlay
                  loop
                  muted
                  playsInline
                  aria-label={t.finale.videoAria}
                  className="h-full w-full object-contain"
                />
              )}
            </div>

            <div className="mx-auto mt-5 grid w-full max-w-4xl grid-cols-1 gap-8 md:grid-cols-2">
              <article>
                <h3 className="text-center text-lg font-bold text-[#fff4d2]">
                  {t.about.storyTitle}
                </h3>
                <p className="mt-2 text-justify text-sm leading-relaxed text-[#e6d5c3] sm:text-base">
                  {t.about.storyBody}
                </p>
              </article>

              <article>
                <h3 className="text-center text-lg font-bold text-[#fff4d2]">
                  {t.about.privacyTitle}
                </h3>
                <p className="mt-2 text-justify text-sm leading-relaxed text-[#e6d5c3] sm:text-base">
                  {t.about.privacyBody}
                </p>
              </article>
            </div>

            <Footer
              embedded
              copyright={t.footer.copyright}
              socialAria={t.footer.socialAria}
              socialTitle={t.footer.socialTitle}
              className="mt-8 md:hidden"
            />
          </section>
        )}
      </main>

      <Footer
        copyright={t.footer.copyright}
        socialAria={t.footer.socialAria}
        className="hidden md:block"
      />

      {/* Modal en móvil tras cerrar teclado para confirmar si desea compartir la carta */}
      {mobileSharePromptOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#12070c]/80 p-4 backdrop-blur-sm md:hidden"
          role="dialog"
          aria-modal="true"
        >
          <div className="squircle-card relative w-full max-w-sm bg-[#2e141c] p-6 text-center text-[#fff9f0] shadow-2xl">
            <button
              type="button"
              onClick={() => setMobileSharePromptOpen(false)}
              aria-label={t.mailbox.close}
              className="absolute top-4 right-4 flex h-8 w-8 cursor-pointer items-center justify-center rounded-[10px] bg-[#a31b32] text-[#fff9f0] transition hover:bg-[#871427]"
            >
              <X className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
            </button>

            <h3 className="px-8 text-base font-bold text-[#fff4d2] text-balance">{t.form.shareLabel}</h3>
            <p className="mt-2 text-xs leading-relaxed text-[#e6d5c3] text-balance">{t.form.shareHint}</p>

            <div className="mt-5 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setShareInMailbox(true);
                  setMobileSharePromptOpen(false);
                  const n = (nameInputRef.current?.value ?? nombre).trim();
                  const c = (cityInputRef.current?.value ?? ciudad).trim();
                  const m = (textareaRef.current?.value ?? carta).trim();
                  submitLetter(n, c, m, true);
                }}
                className="retro-btn min-w-[96px] !border-[#5f8558] !bg-[#3f5e3a] !text-[#fff9f0] hover:!bg-[#324c2e]"
              >
                {t.form.shareYes}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShareInMailbox(false);
                  setMobileSharePromptOpen(false);
                  const n = (nameInputRef.current?.value ?? nombre).trim();
                  const c = (cityInputRef.current?.value ?? ciudad).trim();
                  const m = (textareaRef.current?.value ?? carta).trim();
                  submitLetter(n, c, m, false);
                }}
                className="retro-btn min-w-[96px]"
              >
                {t.form.shareNo}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal propio para elegir entre guardar como imagen o con la voz de Santa */}
      {saveChoiceTarget && activeRegistro && lastCompletedLetter && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#12070c]/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="squircle-card relative w-full max-w-md border border-[#ffb84d]/35 bg-[#2e141c] p-6 text-[#fff9f0] shadow-2xl">
            <button
              type="button"
              onClick={() => setSaveChoiceTarget(null)}
              aria-label={t.mailbox.close}
              className="absolute top-4 right-4 flex h-8 w-8 cursor-pointer items-center justify-center rounded-[10px] bg-[#a31b32] text-[#fff9f0] transition hover:bg-[#871427]"
            >
              <X className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
            </button>

            <h3 className="px-8 text-center text-base font-bold text-[#fff4d2]">
              {t.reminder.chooseTitle}
            </h3>

            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => {
                  if (saveChoiceTarget === "user") {
                    void downloadUserLetterPng(
                      lastCompletedLetter.nombre,
                      lastCompletedLetter.ciudad,
                      lastCompletedLetter.carta,
                      lastCompletedLetter.lang
                    );
                  } else {
                    void downloadPostcardPng(activeRegistro, lang);
                  }
                  setSaveChoiceTarget(null);
                }}
                className="retro-btn"
              >
                {t.reminder.asImage}
              </button>

              <button
                type="button"
                onClick={() => {
                  const textToRead =
                    saveChoiceTarget === "user"
                      ? lastCompletedLetter.carta
                      : activeRegistro.respuesta.textoCompleto;
                  const targetLang =
                    saveChoiceTarget === "user" ? lastCompletedLetter.lang : lang;
                  const filePrefix =
                    saveChoiceTarget === "user" ? "mi-carta-santa" : "respuesta-santa";
                  const slug =
                    (lastCompletedLetter.nombre || "amigo")
                      .toLowerCase()
                      .replace(/[^a-z0-9]+/gi, "-") || "amigo";
                  void handleDownloadWithVoice(textToRead, `${filePrefix}-${slug}.wav`, targetLang);
                }}
                className="retro-btn retro-btn-primary"
              >
                <Volume2 className="h-4 w-4" aria-hidden="true" />
                {t.reminder.withSantaVoice}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal con barra de progreso mientras se genera el audio con la voz de Santa */}
      {voiceDownloadProgress !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#12070c]/85 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="squircle-card w-full max-w-md border border-[#ffb84d]/35 bg-[#2e141c] p-6 text-center text-[#fff9f0] shadow-2xl">
            <h3 className="text-center text-base font-bold text-[#fff4d2]">
              {t.reminder.generatingVoiceTitle}
            </h3>

            <div className="mt-4 h-3 w-full overflow-hidden rounded-full bg-[#1a0c12]">
              <div
                className="h-full rounded-full bg-[#ffb84d] transition-all duration-300"
                style={{ width: `${voiceDownloadProgress}%` }}
              />
            </div>
            <p className="font-mono-num mt-2 text-xs font-semibold text-[#fff4d2]">
              {Math.round(voiceDownloadProgress)}%
            </p>

            <button
              type="button"
              onClick={handleCancelVoiceDownload}
              className="retro-btn retro-btn-sm mt-5"
            >
              {t.reminder.cancel}
            </button>
          </div>
        </div>
      )}

      {/* Modal centrado con pergamino en rollo al pulsar "Leer completa" en Cartas recientes */}
      {modalRegistro && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${modalRegistro.nombre} - ${modalRegistro.ciudad}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#12070c]/85 p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalRegistro(null);
          }}
        >
          <div
            data-modal-parchment="true"
            className="relative w-full max-w-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <ParchmentScroll
              maxBodyHeightClass="max-h-[68vh]"
              scrollable
              topRightAction={
                <button
                  type="button"
                  onClick={() => {
                    stopReadingAloud();
                    setModalRegistro(null);
                  }}
                  aria-label={t.mailbox.close}
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-[10px] bg-[#a31b32] text-[#fff9f0] shadow-md transition hover:bg-[#871427] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ffb84d]"
                >
                  <X className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
                </button>
              }
            >
              {/* Bloque 1: Carta enviada con sello global */}
              <div className="flex items-start justify-between gap-3 border-b border-[#9c4f1e]/25 pb-3 pr-10">
                <div className="space-y-0.5 text-xs">
                  <p className="font-semibold text-[#2b1b17]">
                    {modalRegistro.lang === "en" ? "From:" : "De:"} {modalRegistro.nombre}
                  </p>
                  <p className="text-[#5e4439]">
                    {modalRegistro.lang === "en" ? "City:" : "Desde:"} {modalRegistro.ciudad}
                  </p>
                  <p className="font-bold text-[#a31b32]">
                    {modalRegistro.lang === "en" ? "To: Santa Claus" : "Para: Santa Claus"}
                  </p>
                  <p className="text-[#5e4439]">
                    {modalRegistro.lang === "en"
                      ? "Destination: North Pole"
                      : "Hacia: Polo Norte"}
                  </p>
                </div>
                {renderPostalSealSvg("globe", modalRegistro.lang ?? lang, "mb-user-seal")}
              </div>
              <p className="font-handwriting mt-3 whitespace-pre-line text-[28px] leading-snug text-[#2b1b17]">
                {modalRegistro.carta}
              </p>

              {/* División muy visible entre ambas cartas: dos líneas verdes + adorno al centro */}
              <div className="my-6 flex items-center gap-3" aria-hidden="true">
                <span className="h-[2px] flex-1 bg-[#3f5e3a]" />
                <svg width="26" height="18" viewBox="0 0 26 18" className="shrink-0">
                  <path d="M13 1 C16 6, 16 12, 13 17 C10 12, 10 6, 13 1 Z" fill="#7d5a2b" />
                  <path d="M2 9 C6 4, 10 4, 13 9 C16 4, 20 4, 24 9" fill="none" stroke="#3f5e3a" strokeWidth="2" strokeLinecap="round" />
                </svg>
                <span className="h-[2px] flex-1 bg-[#3f5e3a]" />
              </div>

              <div>
                {/* Bloque 2: Respuesta de Santa con sello de reno */}
                <div className="flex items-start justify-between gap-3 border-b border-[#9c4f1e]/25 pb-3 pr-10">
                  <div className="space-y-0.5 text-xs">
                    <p className="font-bold text-[#a31b32]">{t.readingModal.fromLabel}</p>
                    <p className="text-[#5e4439]">{t.readingModal.originLabel}</p>
                    <p className="font-semibold text-[#2b1b17]">
                      {t.readingModal.toLabel} {modalRegistro.nombre}
                    </p>
                    <p className="text-[#5e4439]">
                      {t.readingModal.destLabel} {modalRegistro.ciudad}
                    </p>
                  </div>
                  {renderPostalSealSvg("reindeer", modalRegistro.lang ?? lang, "mb-santa-seal")}
                </div>
                <p className="font-handwriting mt-3 whitespace-pre-line text-[28px] leading-snug text-[#2b1b17]">
                  {modalRegistro.respuesta.textoCompleto}
                </p>
              </div>
            </ParchmentScroll>
          </div>
        </div>
      )}
    </div>
  );
}
