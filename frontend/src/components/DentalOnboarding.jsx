import React, { useCallback, useEffect, useId, useRef, useState } from 'react';

/**
 * Symmetric 6-tooth upper anterior smile arch with natural dental crown proportions.
 * 1) Each tooth settles sequentially (100ms stagger)
 * 2) A light gleam sweeps across the porcelain surfaces
 * 3) Four-point sparkle stars ("ting") bloom and stay glowing
 */
const SMILE_TEETH = [
  {
    id: 'left-canine',
    delayMs: 0,
    path: 'M46 28 C46 21, 66 21, 66 28 L65 42 C64 46, 59 49, 56 49 C53 49, 48 46, 47 42 Z',
    glossX: 50,
    glossY: 27,
    glossH: 10,
  },
  {
    id: 'left-lateral',
    delayMs: 100,
    path: 'M71 29 C71 22, 90 22, 90 29 L89 42 C89 46, 85 47, 80.5 47 C76 47, 72 46, 72 42 Z',
    glossX: 75,
    glossY: 27,
    glossH: 10,
  },
  {
    id: 'left-central',
    delayMs: 200,
    path: 'M95 27 C95 20, 117 20, 117 27 L116 44 C116 48, 111 49, 106 49 C101 49, 96 48, 96 44 Z',
    glossX: 99,
    glossY: 26,
    glossH: 12,
  },
  {
    id: 'right-central',
    delayMs: 300,
    path: 'M123 27 C123 20, 145 20, 145 27 L144 44 C144 48, 139 49, 134 49 C129 49, 124 48, 124 44 Z',
    glossX: 127,
    glossY: 26,
    glossH: 12,
  },
  {
    id: 'right-lateral',
    delayMs: 400,
    path: 'M150 29 C150 22, 169 22, 169 29 L168 42 C168 46, 164 47, 159.5 47 C155 47, 151 46, 151 42 Z',
    glossX: 154,
    glossY: 27,
    glossH: 10,
  },
  {
    id: 'right-canine',
    delayMs: 500,
    path: 'M174 28 C174 21, 194 21, 194 28 L193 42 C192 46, 187 49, 184 49 C181 49, 176 46, 175 42 Z',
    glossX: 178,
    glossY: 27,
    glossH: 10,
  },
];

export default function DentalOnboarding({
  displayName,
  displayAvatar,
  DoctorAvatar,
  onComplete,
}) {
  const uid = useId().replace(/:/g, '');
  const toothGradId = `tooth-enamel-${uid}`;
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
    }, 2400);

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
      className={`fixed inset-0 z-[70] flex cursor-pointer items-center justify-center overflow-hidden bg-[#F2F4F7] px-6 font-sans text-slate-900 transition-opacity duration-300 ease-out motion-reduce:transition-none dark:bg-[#0B0F17] dark:text-slate-100 ${
        exiting ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/2 h-72 w-72 -translate-x-1/2 rounded-full bg-sky-400/20 blur-3xl dark:bg-sky-500/15"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 left-1/2 h-64 w-64 -translate-x-1/2 rounded-full bg-indigo-400/15 blur-3xl dark:bg-blue-600/15"
      />

      <div className="splash-card-enter glass-modal relative flex w-full max-w-xs flex-col items-center rounded-[2rem] border border-white/80 px-6 py-8 text-center shadow-2xl dark:border-white/15">
        {/* Top: Circular Avatar + User / Doctor Name */}
        <div className="relative mb-3">
          <div
            aria-hidden="true"
            className="absolute -inset-2 rounded-full bg-sky-400/25 blur-md dark:bg-sky-400/20"
          />
          <DoctorAvatar
            name={displayName}
            avatar={displayAvatar}
            className="relative h-20 w-20 border-2 border-white/80 bg-linear-to-br from-sky-500 to-blue-600 text-2xl text-white shadow-lg dark:border-white/20"
          />
        </div>

        <h1 className="max-w-full truncate text-lg font-bold tracking-tight text-slate-900 dark:text-white">
          {displayName}
        </h1>

        {/* Bottom: Compact Natural-Proportion Teeth Smile + Gleam + "Ting" Sparkle */}
        <div className="mt-5 flex w-full items-center justify-center">
          <svg
            viewBox="0 0 240 68"
            className="h-16 w-full max-w-[232px] overflow-visible drop-shadow-sm"
            role="img"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id={toothGradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#ffffff" />
                <stop offset="70%" stopColor="#f1f7ff" />
                <stop offset="100%" stopColor="#dbeafe" />
              </linearGradient>

              <linearGradient id={gleamGradId} x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="rgba(255,255,255,0)" />
                <stop offset="45%" stopColor="rgba(255,255,255,0.95)" />
                <stop offset="55%" stopColor="rgba(186,230,253,0.9)" />
                <stop offset="100%" stopColor="rgba(255,255,255,0)" />
              </linearGradient>

              <clipPath id={smileClipId}>
                {SMILE_TEETH.map((tooth) => (
                  <path key={tooth.id} d={tooth.path} />
                ))}
              </clipPath>
            </defs>

            <path
              d="M42 19 Q120 8 198 19"
              fill="none"
              stroke="rgba(56, 189, 248, 0.25)"
              strokeWidth="2.5"
              strokeLinecap="round"
            />

            {SMILE_TEETH.map((tooth) => (
              <g
                key={tooth.id}
                className="onboarding-tooth"
                style={{ '--tooth-delay': `${tooth.delayMs}ms` }}
              >
                <path
                  d={tooth.path}
                  fill={`url(#${toothGradId})`}
                  stroke="rgba(14, 165, 233, 0.38)"
                  strokeWidth="1.4"
                  strokeLinejoin="round"
                />
                <rect
                  x={tooth.glossX}
                  y={tooth.glossY}
                  width="3.2"
                  height={tooth.glossH}
                  rx="1.6"
                  fill="rgba(255, 255, 255, 0.9)"
                />
              </g>
            ))}

            <g clipPath={`url(#${smileClipId})`} pointerEvents="none">
              <g className="onboarding-gleam">
                <rect
                  x="-30"
                  y="14"
                  width="54"
                  height="48"
                  transform="skewX(-22)"
                  fill={`url(#${gleamGradId})`}
                />
              </g>
            </g>

            {/* Primary "ting" sparkle halo + 4-point star */}
            <g transform="translate(154 16)">
              <circle
                cx="0"
                cy="0"
                r="11"
                fill="none"
                stroke="rgba(56, 189, 248, 0.75)"
                strokeWidth="1.6"
                className="onboarding-sparkle-ring"
                style={{ '--sparkle-delay': '1140ms' }}
              />
              <path
                d="M0 -11 L2.8 -2.8 L11 0 L2.8 2.8 L0 11 L-2.8 2.8 L-11 0 L-2.8 -2.8 Z"
                fill="#38bdf8"
                className="onboarding-sparkle"
                style={{ '--sparkle-delay': '1140ms' }}
              />
            </g>

            {/* Secondary warm glint star */}
            <g transform="translate(82 15)">
              <path
                d="M0 -7 L1.8 -1.8 L7 0 L1.8 1.8 L0 7 L-1.8 1.8 L-7 0 L-1.8 -1.8 Z"
                fill="#fbbf24"
                className="onboarding-sparkle"
                style={{ '--sparkle-delay': '1280ms' }}
              />
            </g>
          </svg>
        </div>
      </div>
    </div>
  );
}
