import React, { useCallback, useEffect, useId, useRef, useState } from 'react';

/**
 * Natural 8-tooth frontal dental arch nestled into sculpted gingival gums:
 * 1) Gums settle smoothly, then teeth drop in sequentially (120ms stagger) touching edge-to-edge
 * 2) Diagonal porcelain gleam sweeps across all crowns
 * 3) Four-point sparkle stars ("ting") bloom and glow above the teeth
 */
const ARCH_TEETH = [
  {
    id: 'left-premolar',
    delayMs: 120,
    isOuter: true,
    path: 'M 36.5 84 L 32.5 59 C 32 49, 34 42, 39.5 40.5 Q 45.5 43.4, 51.5 40.5 C 56.5 41.5, 59.2 48, 59.2 58 L 56.5 84 Z',
    highlightPath: 'M 38.5 48 C 38.2 55, 38.6 62, 39.8 68',
  },
  {
    id: 'left-canine',
    delayMs: 240,
    isOuter: false,
    path: 'M 62.5 86 L 59.4 58 C 59 47, 61.5 41.5, 67.5 38.5 C 71.5 36.5, 73.5 34.5, 75.5 34.5 C 77.5 34.5, 79.5 36.5, 83.5 38.5 C 88.5 41.5, 90.2 47, 90 58 L 87.2 86 Z',
    highlightPath: 'M 67 44 C 66.5 52, 67 61, 68.5 68',
  },
  {
    id: 'left-lateral',
    delayMs: 360,
    isOuter: false,
    path: 'M 93 86 L 90.2 57 C 89.8 46, 91.5 38.5, 98 37.5 Q 106 36.5, 114.5 37.5 C 120.5 38.5, 122.2 46, 122 57 L 119.5 86 Z',
    highlightPath: 'M 97 43 C 96.5 52, 97 62, 98.5 68',
  },
  {
    id: 'left-central',
    delayMs: 480,
    isOuter: false,
    path: 'M 125 87 L 122.5 56 C 122 45, 123.5 36.5, 130 35.5 Q 141 34.5, 152 35.5 C 158.5 36.5, 160 45, 159.8 56 L 157 87 Z',
    highlightPath: 'M 130.5 41 C 130 51, 130.5 62, 132 69',
  },
  {
    id: 'right-central',
    delayMs: 600,
    isOuter: false,
    path: 'M 163 87 L 160.2 56 C 160 45, 161.5 36.5, 168 35.5 Q 179 34.5, 190 35.5 C 196.5 36.5, 198 45, 197.5 56 L 195 87 Z',
    highlightPath: 'M 168.5 41 C 168 51, 168.5 62, 170 69',
  },
  {
    id: 'right-lateral',
    delayMs: 720,
    isOuter: false,
    path: 'M 200.5 86 L 198 57 C 197.8 46, 199.5 38.5, 205.5 37.5 Q 214 36.5, 222 37.5 C 228.5 38.5, 230.2 46, 229.8 57 L 227 86 Z',
    highlightPath: 'M 206 43 C 205.5 52, 206 62, 207.5 68',
  },
  {
    id: 'right-canine',
    delayMs: 840,
    isOuter: false,
    path: 'M 232.8 86 L 230 58 C 229.8 47, 231.5 41.5, 236.5 38.5 C 240.5 36.5, 242.5 34.5, 244.5 34.5 C 246.5 34.5, 248.5 36.5, 252.5 38.5 C 258.5 41.5, 261 47, 260.6 58 L 257.5 86 Z',
    highlightPath: 'M 238 44 C 237.5 52, 238 61, 239.5 68',
  },
  {
    id: 'right-premolar',
    delayMs: 960,
    isOuter: true,
    path: 'M 263.5 84 L 260.8 58 C 260.8 48, 263.5 41.5, 268.5 40.5 Q 274.5 43.4, 280.5 40.5 C 286 42, 288 49, 287.5 59 L 283.5 84 Z',
    highlightPath: 'M 269 48 C 268.8 55, 269.2 62, 270.5 68',
  },
];

const BACK_GUM_PATH = 'M 25 71 Q 160 76 295 71 L 289 109 Q 160 123 31 109 Z';

const FRONT_GUM_PATH =
  'M 22 76 C 26 70, 31 67, 34 71 C 39 79, 52 79, 57.5 69 C 58.6 66, 59.8 66, 61 69 C 67 80, 82 80, 88.2 69 C 89.4 66.5, 90.6 66.5, 91.8 69 C 98 79, 114 79, 120.2 69 C 121.4 66.5, 122.6 66.5, 123.8 69 C 131 81, 151 81, 158.2 68.5 C 159.4 65.8, 160.6 65.8, 161.8 68.5 C 169 81, 189 81, 196.2 69 C 197.4 66.5, 198.6 66.5, 199.8 69 C 206 79, 222 79, 228.2 69 C 229.4 66.5, 230.6 66.5, 231.8 69 C 238 80, 253 80, 259 69 C 260.2 66, 261.4 66, 262.5 69 C 268 79, 281 79, 286 71 C 289 67, 294 70, 298 76 C 302 98, 280 113, 240 118 Q 160 127, 80 118 C 40 113, 18 98, 22 76 Z';

const ROOT_EMINENCE_CENTERS = [46, 75, 106, 141, 179, 214, 245, 274];

export default function DentalOnboarding({
  displayName,
  displayAvatar,
  DoctorAvatar,
  onComplete,
}) {
  const uid = useId().replace(/:/g, '');
  const toothGradId = `tooth-enamel-${uid}`;
  const outerToothGradId = `tooth-outer-enamel-${uid}`;
  const gumBackGradId = `gum-back-${uid}`;
  const gumFrontGradId = `gum-front-${uid}`;
  const gumRimGradId = `gum-rim-${uid}`;
  const gleamGradId = `tooth-gleam-${uid}`;
  const smileClipId = `smile-clip-${uid}`;

  const [exiting, setExiting] = useState(false);
  const timersRef = useRef({ autoExit: null, complete: null });
  const finishedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  const handleFinish = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    window.clearTimeout(timersRef.current.autoExit);
    window.clearTimeout(timersRef.current.complete);
    setExiting(true);
    const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    timersRef.current.complete = window.setTimeout(() => {
      onCompleteRef.current?.();
    }, prefersReducedMotion ? 16 : 320);
  }, []);

  useEffect(() => {
    const timers = timersRef.current;
    timers.autoExit = window.setTimeout(() => {
      handleFinish();
    }, 2950);

    return () => {
      window.clearTimeout(timers.autoExit);
      window.clearTimeout(timers.complete);
    };
  }, [handleFinish]);

  return (
    <div
      role="status"
      aria-live="polite"
      onClick={handleFinish}
      className={`fixed inset-0 z-[70] flex cursor-pointer items-center justify-center overflow-hidden bg-[#F3F8F9] bg-gradient-to-b from-[#F3F8F9] via-[#F5FAFB] to-teal-50/75 px-6 font-sans text-slate-900 transition-opacity duration-300 ease-out motion-reduce:transition-none dark:bg-[#061116] dark:from-[#061116] dark:via-[#07141B] dark:to-[#0A1F28] dark:text-slate-100 ${
        exiting ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/2 h-80 w-80 -translate-x-1/2 rounded-full bg-sky-400/18 blur-3xl dark:bg-sky-500/14"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 left-1/2 h-72 w-72 -translate-x-1/2 rounded-full bg-rose-300/14 blur-3xl dark:bg-rose-300/8"
      />

      <div className="splash-card-enter relative flex w-full max-w-sm flex-col items-center text-center">
        {/* Compact Doctor / Patient Identity */}
        <div className="relative mb-2.5">
          <div
            aria-hidden="true"
            className="absolute -inset-2 rounded-full bg-sky-400/20 blur-md dark:bg-sky-400/18"
          />
          <DoctorAvatar
            name={displayName}
            avatar={displayAvatar}
            className="relative h-16 w-16 border-2 border-white/90 bg-linear-to-br from-teal-500 to-cyan-600 text-xl text-white shadow-md dark:border-white/20"
          />
        </div>

        <p className="max-w-full truncate text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
          {displayName}
        </p>

        {/* Centerpiece: Touching Human Teeth Set in Sculpted Gums + Gleam + "Ting" Sparkle */}
        <div className="relative mt-4 flex w-full items-center justify-center">
          <svg
            viewBox="0 0 320 132"
            className="h-auto w-full max-w-[310px] overflow-visible drop-shadow-[0_14px_24px_rgba(15,23,42,0.12)] dark:drop-shadow-[0_16px_28px_rgba(0,0,0,0.48)] sm:max-w-[340px]"
            role="img"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id={toothGradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#ffffff" />
                <stop offset="52%" stopColor="#fafcff" />
                <stop offset="84%" stopColor="#eef4fb" />
                <stop offset="100%" stopColor="#dce7f5" />
              </linearGradient>

              <linearGradient id={outerToothGradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#f8fbff" />
                <stop offset="60%" stopColor="#edf3fa" />
                <stop offset="100%" stopColor="#d3e0f0" />
              </linearGradient>

              <linearGradient id={gumBackGradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#d87a8a" />
                <stop offset="100%" stopColor="#ba5e6f" />
              </linearGradient>

              <linearGradient id={gumFrontGradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#fbb4bf" />
                <stop offset="32%" stopColor="#f292a1" />
                <stop offset="76%" stopColor="#e17688" />
                <stop offset="100%" stopColor="#c75f72" />
              </linearGradient>

              <linearGradient id={gumRimGradId} x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="rgba(255, 236, 239, 0.34)" />
                <stop offset="50%" stopColor="rgba(255, 239, 242, 0.78)" />
                <stop offset="100%" stopColor="rgba(255, 236, 239, 0.34)" />
              </linearGradient>

              <linearGradient id={gleamGradId} x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="rgba(255,255,255,0)" />
                <stop offset="44%" stopColor="rgba(255,255,255,0.96)" />
                <stop offset="58%" stopColor="rgba(186,230,253,0.92)" />
                <stop offset="100%" stopColor="rgba(255,255,255,0)" />
              </linearGradient>

              <clipPath id={smileClipId}>
                {ARCH_TEETH.map((tooth) => (
                  <path key={tooth.id} d={tooth.path} />
                ))}
              </clipPath>
            </defs>

            {/* Layer 1: Posterior gum socket wall */}
            <g className="onboarding-gums">
              <path d={BACK_GUM_PATH} fill={`url(#${gumBackGradId})`} />
            </g>

            {/* Layer 2: Touching human tooth crowns settling one by one */}
            {ARCH_TEETH.map((tooth) => (
              <g
                key={tooth.id}
                className="onboarding-tooth"
                style={{ '--tooth-delay': `${tooth.delayMs}ms` }}
              >
                <path
                  d={tooth.path}
                  fill={`url(#${tooth.isOuter ? outerToothGradId : toothGradId})`}
                  stroke="rgba(148, 163, 184, 0.55)"
                  strokeWidth="1.05"
                  strokeLinejoin="round"
                />
                <path
                  d={tooth.highlightPath}
                  fill="none"
                  stroke="rgba(255, 255, 255, 0.92)"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                />
              </g>
            ))}

            {/* Diagonal luminous gleam clipped strictly to the tooth enamel */}
            <g clipPath={`url(#${smileClipId})`} pointerEvents="none">
              <g className="onboarding-gleam">
                <rect
                  x="-40"
                  y="28"
                  width="64"
                  height="64"
                  transform="skewX(-22)"
                  fill={`url(#${gleamGradId})`}
                />
              </g>
            </g>

            {/* Layer 3: Sculpted anterior gums hugging each tooth neck with interdental papillae */}
            <g className="onboarding-gums" pointerEvents="none">
              <path
                d={FRONT_GUM_PATH}
                fill={`url(#${gumFrontGradId})`}
                stroke="rgba(176, 82, 100, 0.38)"
                strokeWidth="0.9"
                strokeLinejoin="round"
              />
              {ROOT_EMINENCE_CENTERS.map((cx) => (
                <ellipse
                  key={cx}
                  cx={cx}
                  cy="96"
                  rx="7.5"
                  ry="13"
                  fill="rgba(255, 234, 238, 0.22)"
                />
              ))}
              <path
                d="M 32 76 C 46 84, 72 85, 90 77 C 108 85, 138 86, 160 76 C 182 86, 212 85, 230 77 C 248 85, 274 84, 288 76"
                fill="none"
                stroke={`url(#${gumRimGradId})`}
                strokeWidth="1.25"
                strokeLinecap="round"
              />
            </g>

            {/* Stage 2: Primary "ting" sparkle halo + 4-point star */}
            <g transform="translate(226 19)" pointerEvents="none">
              <circle
                cx="0"
                cy="0"
                r="13"
                fill="none"
                stroke="rgba(56, 189, 248, 0.8)"
                strokeWidth="1.7"
                className="onboarding-sparkle-ring"
                style={{ '--sparkle-delay': '1620ms' }}
              />
              <path
                d="M0 -13 L3.2 -3.2 L13 0 L3.2 3.2 L0 13 L-3.2 3.2 L-13 0 L-3.2 -3.2 Z"
                fill="#38bdf8"
                className="onboarding-sparkle"
                style={{ '--sparkle-delay': '1620ms' }}
              />
            </g>

            {/* Secondary warm glint star */}
            <g transform="translate(96 22)" pointerEvents="none">
              <path
                d="M0 -8.5 L2.1 -2.1 L8.5 0 L2.1 2.1 L0 8.5 L-2.1 2.1 L-8.5 0 L-2.1 -2.1 Z"
                fill="#fbbf24"
                className="onboarding-sparkle"
                style={{ '--sparkle-delay': '1780ms' }}
              />
            </g>

            {/* Micro accent twinkle */}
            <g transform="translate(254 31)" pointerEvents="none">
              <path
                d="M0 -5.5 L1.4 -1.4 L5.5 0 L1.4 1.4 L0 5.5 L-1.4 1.4 L-5.5 0 L-1.4 -1.4 Z"
                fill="#ffffff"
                stroke="rgba(56, 189, 248, 0.65)"
                strokeWidth="0.6"
                className="onboarding-sparkle"
                style={{ '--sparkle-delay': '1920ms' }}
              />
            </g>
          </svg>
        </div>
      </div>
    </div>
  );
}
