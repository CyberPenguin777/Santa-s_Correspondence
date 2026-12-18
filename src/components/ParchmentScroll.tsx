"use client";

import { useCallback, useEffect, useRef, useState } from "react";

interface ParchmentScrollProps {
  children: React.ReactNode;
  maxBodyHeightClass?: string;
  scrollable?: boolean;
  externalScrollRatio?: number;
  autoScrollToBottom?: boolean;
  autoScrollTrigger?: number | string;
  lockUserScroll?: boolean;
  topRightAction?: React.ReactNode;
  className?: string;
}

/**
 * Pergamino en rollo antiguo cuyos cilindros superior e inferior responden al scroll:
 * al bajar se desenrolla el papel inferior y se enrolla arriba; al subir se revierte.
 * Durante la escritura automática de Santa, acompaña el avance y bloquea scroll manual.
 */
export function ParchmentScroll({
  children,
  maxBodyHeightClass = "max-h-[430px]",
  scrollable = true,
  externalScrollRatio,
  autoScrollToBottom = false,
  autoScrollTrigger,
  lockUserScroll = false,
  topRightAction,
  className = "",
}: ParchmentScrollProps) {
  const scrollAreaRef = useRef<HTMLDivElement | null>(null);
  const [internalRatio, setInternalRatio] = useState(0);

  const syncRatio = useCallback(() => {
    const el = scrollAreaRef.current;
    if (!el) return;
    const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
    if (maxScroll <= 2) {
      setInternalRatio(0);
      return;
    }
    setInternalRatio(Math.max(0, Math.min(1, el.scrollTop / maxScroll)));
  }, []);

  useEffect(() => {
    if (!autoScrollToBottom) return;
    const el = scrollAreaRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    syncRatio();
  }, [autoScrollToBottom, autoScrollTrigger, syncRatio]);

  useEffect(() => {
    const el = scrollAreaRef.current;
    if (!el || !lockUserScroll) return;

    const block = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
    };
    el.addEventListener("wheel", block, { passive: false });
    el.addEventListener("touchmove", block, { passive: false });
    return () => {
      el.removeEventListener("wheel", block);
      el.removeEventListener("touchmove", block);
    };
  }, [lockUserScroll]);

  const progress =
    typeof externalScrollRatio === "number"
      ? Math.max(0, Math.min(1, externalScrollRatio))
      : internalRatio;

  const topRollHeight = Math.round(22 + progress * 14);
  const bottomRollHeight = Math.round(34 - progress * 14);

  return (
    <div className={`parchment-wrapper ${className}`}>
      <div
        className="parchment-roll-top"
        style={{ height: `${topRollHeight}px` }}
        aria-hidden="true"
      />
      <div className="parchment-sheet relative overflow-hidden px-6 py-4 sm:px-9 sm:py-5">
        {/* Marco postal lateral visible entre los cilindros (las esquinas y sellos quedan ocultos mientras está enrollada) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-2.5 right-2.5 border-x-[2px] border-[#335c67]/70"
        >
          <div className="absolute inset-y-0 left-1 right-1 border-x border-[#335c67]/45" />
          <svg
            viewBox="0 0 24 64"
            className="absolute top-1/2 -left-[7px] h-14 w-5 -translate-y-1/2"
            fill="none"
          >
            <path d="M12 6C17 16 17 24 12 32C17 40 17 48 12 58" stroke="#335C67" strokeWidth="1.6" />
            <path d="M12 24C4 28 4 36 12 40Z" fill="#7D5A2B" />
            <circle cx="12" cy="6" r="2" fill="#335C67" />
            <circle cx="12" cy="58" r="2" fill="#335C67" />
          </svg>
          <svg
            viewBox="0 0 24 64"
            className="absolute top-1/2 -right-[7px] h-14 w-5 -translate-y-1/2 scale-x-[-1]"
            fill="none"
          >
            <path d="M12 6C17 16 17 24 12 32C17 40 17 48 12 58" stroke="#335C67" strokeWidth="1.6" />
            <path d="M12 24C4 28 4 36 12 40Z" fill="#7D5A2B" />
            <circle cx="12" cy="6" r="2" fill="#335C67" />
            <circle cx="12" cy="58" r="2" fill="#335C67" />
          </svg>
        </div>

        {topRightAction && (
          <div className="absolute top-3 right-5 z-20">{topRightAction}</div>
        )}
        <div
          ref={scrollAreaRef}
          onScroll={scrollable ? syncRatio : undefined}
          className={`parchment-scroll-area overscroll-contain ${
            scrollable
              ? `${maxBodyHeightClass} ${lockUserScroll ? "overflow-y-hidden" : "overflow-y-auto"} pr-1`
              : ""
          }`}
        >
          {children}
        </div>
      </div>
      <div
        className="parchment-roll-bottom"
        style={{ height: `${bottomRollHeight}px` }}
        aria-hidden="true"
      />
    </div>
  );
}
