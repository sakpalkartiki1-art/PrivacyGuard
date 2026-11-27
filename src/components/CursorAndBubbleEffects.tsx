import { useEffect, useRef, useState } from 'react';

interface ClickBubble {
  id: number;
  x: number;
  y: number;
  size: number;
  tint: 'emerald' | 'sky';
}

interface AmbientBubble {
  id: number;
  leftPercent: number;
  size: number;
  durationSec: number;
  delaySec: number;
  driftPx: number;
  tint: 'emerald' | 'sky' | 'slate';
}

const AMBIENT_BUBBLES: AmbientBubble[] = [
  { id: 1, leftPercent: 8, size: 140, durationSec: 22, delaySec: -4, driftPx: 28, tint: 'emerald' },
  { id: 2, leftPercent: 22, size: 84, durationSec: 17, delaySec: -11, driftPx: -22, tint: 'sky' },
  { id: 3, leftPercent: 38, size: 112, durationSec: 25, delaySec: -7, driftPx: 18, tint: 'slate' },
  { id: 4, leftPercent: 54, size: 72, durationSec: 16, delaySec: -2, driftPx: -26, tint: 'emerald' },
  { id: 5, leftPercent: 68, size: 156, durationSec: 27, delaySec: -14, driftPx: 24, tint: 'sky' },
  { id: 6, leftPercent: 81, size: 96, durationSec: 19, delaySec: -8, driftPx: -18, tint: 'emerald' },
  { id: 7, leftPercent: 92, size: 124, durationSec: 24, delaySec: -16, driftPx: 20, tint: 'slate' },
];

export function CursorAndBubbleEffects({ enabled = true }: { enabled?: boolean }) {
  const ringRef = useRef<HTMLDivElement>(null);
  const auraRef = useRef<HTMLDivElement>(null);
  const spotlightRef = useRef<HTMLDivElement>(null);
  const [pointerActive, setPointerActive] = useState(false);
  const [isHoveringInteractive, setIsHoveringInteractive] = useState(false);
  const [isFinePointer, setIsFinePointer] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [clickBubbles, setClickBubbles] = useState<ClickBubble[]>([]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const pointerQuery = window.matchMedia('(pointer: fine)');
    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

    const syncQueries = () => {
      setIsFinePointer(pointerQuery.matches);
      setReducedMotion(motionQuery.matches);
    };

    syncQueries();
    pointerQuery.addEventListener('change', syncQueries);
    motionQuery.addEventListener('change', syncQueries);
    return () => {
      pointerQuery.removeEventListener('change', syncQueries);
      motionQuery.removeEventListener('change', syncQueries);
    };
  }, []);

  useEffect(() => {
    if (!enabled || reducedMotion) return;

    let rafId = 0;
    let targetX = -400;
    let targetY = -400;
    let ringX = -400;
    let ringY = -400;
    let auraX = -400;
    let auraY = -400;
    let spotX = -400;
    let spotY = -400;
    let visible = false;

    const animate = () => {
      ringX += (targetX - ringX) * 0.28;
      ringY += (targetY - ringY) * 0.28;
      auraX += (targetX - auraX) * 0.16;
      auraY += (targetY - auraY) * 0.16;
      spotX += (targetX - spotX) * 0.12;
      spotY += (targetY - spotY) * 0.12;

      if (ringRef.current) {
        ringRef.current.style.transform = `translate3d(${ringX}px, ${ringY}px, 0) translate(-50%, -50%)`;
      }
      if (auraRef.current) {
        auraRef.current.style.transform = `translate3d(${auraX}px, ${auraY}px, 0) translate(-50%, -50%)`;
      }
      if (spotlightRef.current) {
        spotlightRef.current.style.transform = `translate3d(${spotX}px, ${spotY}px, 0) translate(-50%, -50%)`;
      }

      rafId = window.requestAnimationFrame(animate);
    };

    const handlePointerMove = (e: PointerEvent) => {
      targetX = e.clientX;
      targetY = e.clientY;
      if (!visible) {
        visible = true;
        ringX = targetX;
        ringY = targetY;
        auraX = targetX;
        auraY = targetY;
        spotX = targetX;
        spotY = targetY;
        setPointerActive(true);
      }

      const target = e.target as HTMLElement | null;
      const interactive = Boolean(
        target?.closest('button, a, input, select, textarea, [role="switch"], [role="button"]')
      );
      setIsHoveringInteractive(interactive);
    };

    const handlePointerLeave = () => {
      visible = false;
      setPointerActive(false);
    };

    const handlePointerDown = (e: PointerEvent) => {
      const id = Date.now() + Math.random();
      const tint: ClickBubble['tint'] = Math.random() > 0.45 ? 'emerald' : 'sky';
      const size = 56 + Math.round(Math.random() * 28);
      setClickBubbles((prev) => [...prev.slice(-10), { id, x: e.clientX, y: e.clientY, size, tint }]);
      window.setTimeout(() => {
        setClickBubbles((prev) => prev.filter((b) => b.id !== id));
      }, 650);
    };

    if (isFinePointer) {
      rafId = window.requestAnimationFrame(animate);
      window.addEventListener('pointermove', handlePointerMove, { passive: true });
      document.addEventListener('mouseleave', handlePointerLeave);
    }
    window.addEventListener('pointerdown', handlePointerDown, { passive: true });

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('mouseleave', handlePointerLeave);
      window.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [enabled, isFinePointer, reducedMotion]);

  if (!enabled || reducedMotion) return null;

  return (
    <>
      {/* Ambient Floating Privacy Bubbles (background layer) */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        {AMBIENT_BUBBLES.map((bubble) => {
          const tintClasses =
            bubble.tint === 'emerald'
              ? 'bg-radial from-emerald-400/20 via-emerald-500/10 to-transparent border-emerald-400/20 dark:from-emerald-400/15 dark:via-emerald-500/5 dark:border-emerald-400/20'
              : bubble.tint === 'sky'
                ? 'bg-radial from-sky-400/20 via-sky-500/10 to-transparent border-sky-400/20 dark:from-sky-400/15 dark:via-sky-500/5 dark:border-sky-400/20'
                : 'bg-radial from-slate-400/20 via-slate-500/10 to-transparent border-slate-400/20 dark:from-slate-400/12 dark:via-slate-500/5 dark:border-slate-600/25';

          return (
            <div
              key={bubble.id}
              style={{
                left: `${bubble.leftPercent}%`,
                width: `${bubble.size}px`,
                height: `${bubble.size}px`,
                animation: `pg-float-bubble ${bubble.durationSec}s linear ${bubble.delaySec}s infinite`,
                ['--pg-drift' as string]: `${bubble.driftPx}px`,
              }}
              className={`absolute -bottom-44 rounded-full border backdrop-blur-[1px] ${tintClasses}`}
            />
          );
        })}
      </div>

      {/* Interactive Spotlight Cursor Cone (illuminates canvas smoothly) */}
      {isFinePointer && (
        <div
          aria-hidden="true"
          className={`pointer-events-none fixed inset-0 z-10 overflow-hidden transition-opacity duration-300 ${
            pointerActive ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <div
            ref={spotlightRef}
            style={{
              background:
                'radial-gradient(circle, rgba(22, 118, 86, 0.15) 0%, rgba(18, 92, 72, 0.08) 40%, rgba(4, 10, 8, 0) 72%)',
            }}
            className="fixed top-0 left-0 h-[440px] w-[440px] rounded-full mix-blend-normal dark:mix-blend-screen opacity-80 dark:opacity-90"
          />
        </div>
      )}

      {/* Interactive Click Ripple Bubbles */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-40 overflow-hidden">
        {clickBubbles.map((bubble) => (
          <div
            key={bubble.id}
            style={{
              left: `${bubble.x}px`,
              top: `${bubble.y}px`,
              width: `${bubble.size}px`,
              height: `${bubble.size}px`,
              animation: 'pg-pop-bubble 620ms cubic-bezier(0.16, 1, 0.3, 1) forwards',
            }}
            className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full border ${
              bubble.tint === 'emerald'
                ? 'border-emerald-700/45 bg-emerald-700/12 dark:border-emerald-500/40 dark:bg-emerald-700/15'
                : 'border-teal-600/45 bg-teal-600/12 dark:border-teal-600/40 dark:bg-teal-800/15'
            }`}
          />
        ))}
      </div>

      {/* Smooth Desktop Cursor Aura & Precision Ring */}
      {isFinePointer && (
        <div
          aria-hidden="true"
          className={`pointer-events-none fixed inset-0 z-50 transition-opacity duration-200 ${
            pointerActive ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <div
            ref={auraRef}
            className={`fixed top-0 left-0 rounded-full transition-[width,height,background-color] duration-150 ${
              isHoveringInteractive
                ? 'h-24 w-24 bg-emerald-700/18 blur-md dark:bg-emerald-700/20'
                : 'h-16 w-16 bg-teal-700/12 blur-md dark:bg-teal-800/16'
            }`}
          />
          <div
            ref={ringRef}
            className={`fixed top-0 left-0 rounded-full border transition-[width,height,border-color,background-color] duration-150 ${
              isHoveringInteractive
                ? 'h-9 w-9 border-emerald-600/70 bg-emerald-600/10 dark:border-emerald-500/60 dark:bg-emerald-800/15'
                : 'h-5 w-5 border-slate-900/35 dark:border-emerald-200/35 bg-white/10 dark:bg-emerald-950/15'
            }`}
          />
        </div>
      )}
    </>
  );
}
