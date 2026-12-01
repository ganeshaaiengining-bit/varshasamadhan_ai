'use client';

import * as React from 'react';
import { useLanguage } from '@/components/language/language';

/**
 * ===========================================================================
 *  पंचमुखी समई — the five-wick lamp at the foot of her portrait
 * ===========================================================================
 *
 * A brass lamp with five wicks stands in front of the photograph on the
 * memorial page. Pressing the button below it lights the wicks one after
 * another, and all five keep burning.
 *
 * ── Why the wicks light in sequence ────────────────────────────────────────
 * A single flick that lights everything at once is a checkbox. Five wicks
 * catching one by one is somebody actually doing it — the small wait is the
 * point, and it is the only part of this site that asks the visitor to stop
 * for three seconds before reading on.
 *
 * ── Why the flame is drawn, not an image ───────────────────────────────────
 * Five animated flames as PNGs would be five files, five sprite positions and
 * a visible loop point on each. Drawn in SVG with one shared gradient they
 * stay sharp at every size, the glow is part of the same artwork, and a
 * browser that cannot animate still shows five still flames rather than
 * nothing.
 *
 * ── Remembered ─────────────────────────────────────────────────────────────
 * Once lit, the lamp stays lit for that browser. Returning to a memorial page
 * and finding the lamp you lit last time relit itself would be worse than
 * finding it burning.
 */

const STORE = 'vs-diya';

/**
 * Wick feet, left to right, standing in the bowl.
 *
 * The bowl is deliberately narrow: an earlier version was twice as wide and
 * the five flames sat on it like candles on a tray. A lamp is taller than it
 * is wide at the rim, and the flame has to be the biggest thing in the
 * picture.
 */
const WICKS = [
  { x: 54, y: 108, lean: -8 },
  { x: 77, y: 105, lean: -4 },
  { x: 100, y: 104, lean: 0 },
  { x: 123, y: 105, lean: 4 },
  { x: 146, y: 108, lean: 8 },
];

/** A teardrop that leans a little, the way a real wick's flame does. */
function flamePath(x: number, y: number): string {
  return `M ${x} ${y}
    C ${x - 7.5} ${y - 9}, ${x - 6} ${y - 20}, ${x - 2} ${y - 30}
    C ${x - 1} ${y - 33.5}, ${x + 0.5} ${y - 36}, ${x + 0.5} ${y - 38}
    C ${x + 3.5} ${y - 30}, ${x + 6.5} ${y - 16}, ${x} ${y} Z`;
}

/** The white-hot centre of the same teardrop. */
function corePath(x: number, y: number): string {
  return `M ${x} ${y - 3}
    C ${x - 3.2} ${y - 9}, ${x - 2.6} ${y - 16}, ${x - 0.6} ${y - 22}
    C ${x + 1.4} ${y - 16}, ${x + 3} ${y - 9}, ${x} ${y - 3} Z`;
}

export function PanchDiya({ className = '' }: { className?: string }) {
  const { t } = useLanguage();
  const [lit, setLit] = React.useState(0);
  const timers = React.useRef<number[]>([]);

  // The lamp remembers. Read after mount so the server and the first client
  // render agree — reading localStorage during render is a hydration mismatch.
  React.useEffect(() => {
    let remembered = false;
    try {
      remembered = window.localStorage.getItem(STORE) === '1';
    } catch {
      /* private mode; the lamp simply starts unlit */
    }
    if (remembered) setLit(WICKS.length);
    const pending = timers.current;
    return () => {
      for (const id of pending) window.clearTimeout(id);
    };
  }, []);

  function light() {
    if (lit > 0) return;

    /*
     * Reduced motion: every wick at once, no flicker. The tribute still
     * happens; only the theatre is skipped. For everybody else the wicks catch
     * 700ms apart — long enough to watch one take, short enough that nobody
     * waits for the last.
     */
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const gap = reduced ? 0 : 700;

    WICKS.forEach((_, index) => {
      const id = window.setTimeout(() => {
        setLit(index + 1);
        if (index + 1 === WICKS.length) {
          try {
            window.localStorage.setItem(STORE, '1');
          } catch {
            /* the lamp is still lit for this visit */
          }
        }
      }, 350 + index * gap);
      timers.current.push(id);
    });
  }

  const all = lit === WICKS.length;

  return (
    <div className={`text-center ${className}`}>
      {/* ------------------------------------------------------- the lamp */}
      <div className="relative mx-auto w-full max-w-[13rem]">
        {/* Warm light spilling out of the bowl onto the page. */}
        <div
          aria-hidden="true"
          data-lit={lit > 0 ? '1' : '0'}
          className="vs-diya-spill pointer-events-none absolute inset-x-0 bottom-3 mx-auto h-24 w-[10rem] rounded-full"
          style={{
            background:
              'radial-gradient(ellipse at 50% 60%, rgba(255,168,52,0.55), rgba(255,168,52,0) 70%)',
            filter: 'blur(7px)',
          }}
        />

        <svg
          viewBox="0 0 200 150"
          role="img"
          aria-label={t('smriti.diyaLabel')}
          className="relative block h-auto w-full"
        >
          <defs>
            <linearGradient id="vsBrass" x1="0" y1="0" x2="0.4" y2="1">
              <stop offset="0%" stopColor="#f6d98a" />
              <stop offset="35%" stopColor="#d9a233" />
              <stop offset="70%" stopColor="#a9761c" />
              <stop offset="100%" stopColor="#7a4f0e" />
            </linearGradient>

            <linearGradient id="vsBrassTop" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#c8952a" />
              <stop offset="22%" stopColor="#ffe9b0" />
              <stop offset="50%" stopColor="#e8b84a" />
              <stop offset="78%" stopColor="#ffe9b0" />
              <stop offset="100%" stopColor="#b8860b" />
            </linearGradient>

            {/* The front wall of the bowl, catching light from above. */}
            <linearGradient id="vsWall" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ffe9b6" />
              <stop offset="38%" stopColor="#d79f2e" />
              <stop offset="100%" stopColor="#7a4f0e" />
            </linearGradient>

            <linearGradient id="vsStem" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#8a5c12" />
              <stop offset="40%" stopColor="#f2dda4" />
              <stop offset="100%" stopColor="#8a5c12" />
            </linearGradient>

            {/* The flame itself: pale at the wick, orange at the tip. */}
            <linearGradient id="vsFlameBody" x1="0" y1="1" x2="0" y2="0">
              <stop offset="0%" stopColor="#fffbe2" />
              <stop offset="28%" stopColor="#ffe887" />
              <stop offset="58%" stopColor="#ffc23a" />
              <stop offset="82%" stopColor="#ff8a12" />
              <stop offset="100%" stopColor="#ff6a00" stopOpacity="0.55" />
            </linearGradient>

            <radialGradient id="vsCore">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="45%" stopColor="#fff8c4" stopOpacity="0.95" />
              <stop offset="100%" stopColor="#ffe07a" stopOpacity="0" />
            </radialGradient>

            <radialGradient id="vsHalo">
              <stop offset="0%" stopColor="rgba(255,196,96,0.85)" />
              <stop offset="45%" stopColor="rgba(255,158,48,0.42)" />
              <stop offset="100%" stopColor="rgba(255,140,30,0)" />
            </radialGradient>

            <filter id="vsSoften" x="-60%" y="-60%" width="220%" height="220%">
              <feGaussianBlur stdDeviation="2.4" />
            </filter>
          </defs>

          {/* -------------------------------------------------- the pedestal */}
          <ellipse cx="100" cy="145" rx="40" ry="4.5" fill="rgba(96,62,12,0.12)" />
          <ellipse cx="100" cy="142" rx="30" ry="6" fill="url(#vsBrass)" opacity="0.9" />
          <path d="M 92 122 L 88 140 L 112 140 L 108 122 Z" fill="url(#vsStem)" />

          {/* ------------------------------------------------------- the bowl */}
          {/* Silhouette: the whole bowl, filled once. */}
          <path d="M 36 104 C 40 130, 160 130, 164 104 Z" fill="url(#vsBrass)" />
          {/* The far rim, seen from above. */}
          <ellipse cx="100" cy="104" rx="64" ry="13" fill="url(#vsBrassTop)" />
          {/* The oil inside it. */}
          <ellipse cx="100" cy="104.5" rx="55" ry="7.5" fill="#4a2a04" opacity="0.42" />
          {/* A ring of warm light on the oil once something is burning. */}
          <ellipse
            cx="100"
            cy="104.5"
            rx="38"
            ry="4"
            fill="url(#vsHalo)"
            opacity={lit > 0 ? 0.55 : 0}
          />

          {/* ------------------------------------------------------- the wicks */}
          {WICKS.map((wick, index) => (
            <g key={`wick-${index}`} transform={`rotate(${wick.lean} ${wick.x} ${wick.y})`}>
              <rect x={wick.x - 2.1} y={wick.y - 12} width="4.2" height="13" rx="2.1" fill="#3f2c13" />
              <rect x={wick.x - 2.1} y={wick.y - 12} width="4.2" height="4" rx="2.1" fill="#241605" />
            </g>
          ))}

          {/*
            The near wall of the bowl, drawn after the wicks so their feet are
            hidden behind it. Without this the lamp reads as a flat tray; the
            wall is what makes it a bowl you are looking down into.
          */}
          <path d="M 36 104 Q 100 118 164 104 C 160 130 40 130 36 104 Z" fill="url(#vsWall)" />
          <path
            d="M 44 105 Q 100 117 156 105"
            fill="none"
            stroke="rgba(255,247,214,0.38)"
            strokeWidth="1.1"
          />

          {/* ------------------------------------------------------ the flames */}
          {WICKS.map((wick, index) => {
            const baseY = wick.y - 14;
            const on = index < lit;
            return (
              <g
                key={`flame-${index}`}
                className="vs-diya-flame"
                data-lit={on ? '1' : '0'}
                style={{
                  transformBox: 'view-box',
                  transformOrigin: `${wick.x}px ${baseY}px`,
                }}
              >
                <g
                  className="vs-diya-flicker"
                  style={{
                    transformBox: 'view-box',
                    transformOrigin: `${wick.x}px ${baseY}px`,
                    animationDelay: `${index * 0.37}s`,
                  }}
                >
                  {/* The glow is blurred separately so the flame keeps a
                      drawn edge while the light around it stays soft. */}
                  <ellipse
                    cx={wick.x}
                    cy={baseY - 18}
                    rx="24"
                    ry="30"
                    fill="url(#vsHalo)"
                    filter="url(#vsSoften)"
                  />
                  <path d={flamePath(wick.x, baseY)} fill="url(#vsFlameBody)" />
                  <path d={corePath(wick.x, baseY)} fill="url(#vsCore)" filter="url(#vsSoften)" />
                </g>
              </g>
            );
          })}
        </svg>
      </div>

      {/* ------------------------------------------------------ the button */}
      <div className="mt-1">
        {lit === 0 ? (
          <>
            <button
              type="button"
              onClick={light}
              className="btn-primary mx-auto flex w-full max-w-[19rem] !justify-center"
            >
              <FlameGlyph />
              {t('smriti.diyaButton')}
            </button>
            <p className="mt-2 text-sm text-ink-subtle">{t('smriti.diyaHint')}</p>
          </>
        ) : (
          <p
            className={`mx-auto max-w-[22rem] text-sm ${
              all ? 'font-bold text-saffron-deep' : 'text-ink-subtle'
            }`}
          >
            {all ? t('smriti.diyaLit') : t('smriti.diyaHint')}
          </p>
        )}

        {/* Announced once, when the fifth wick catches. */}
        <p role="status" aria-live="polite" className="sr-only">
          {all ? t('smriti.diyaLit') : ''}
        </p>
      </div>

      <style>{`
        .vs-diya-flame {
          opacity: 0;
          transform: scale(0.35);
          transition: opacity 0.45s ease, transform 0.62s cubic-bezier(0.22, 0.9, 0.3, 1.3);
        }
        .vs-diya-flame[data-lit='1'] {
          opacity: 1;
          transform: scale(1);
        }
        .vs-diya-flicker {
          animation: vs-diya-flicker 2.6s ease-in-out infinite;
        }
        .vs-diya-spill {
          opacity: 0;
          transition: opacity 0.9s ease;
        }
        .vs-diya-spill[data-lit='1'] {
          opacity: 1;
        }
        @keyframes vs-diya-flicker {
          0%, 100% { transform: scale(1, 1); }
          28% { transform: scale(1.05, 0.96); }
          52% { transform: scale(0.97, 1.05); }
          76% { transform: scale(1.03, 0.98); }
        }
        @media (prefers-reduced-motion: reduce) {
          .vs-diya-flame { transition: none; }
          .vs-diya-flicker { animation: none; }
          .vs-diya-spill { transition: none; }
        }
      `}</style>
    </div>
  );
}

/** The little flame that sits inside the button. */
function FlameGlyph() {
  return (
    <svg
      width="15"
      height="18"
      viewBox="0 0 16 20"
      aria-hidden="true"
      fill="currentColor"
      className="shrink-0"
    >
      {/* Leaning to one side, with the wick-side notch — a symmetric teardrop
          reads as a water drop, not as fire. */}
      <path d="M8.6 20c-4.4 0-7.2-3-6.2-6.5C3.2 9.4 6.4 6.2 7.4 0c3.2 4.8 6.6 8.4 7 13.8.3 3.6-2.2 6.2-5.8 6.2Z" />
    </svg>
  );
}
