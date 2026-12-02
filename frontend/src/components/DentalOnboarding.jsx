import React, { useId, useState } from 'react';
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  RefreshCw,
  Send,
  Sparkles,
} from 'lucide-react';

/**
 * Stylized 7-tooth smile arch for the onboarding showcase:
 * 1) Teeth settle sequentially along a gentle smile curve
 * 2) A specular light gleam sweeps across the enamel
 * 3) Crisp 4-point sparkle stars ("ting") bloom and fade
 */
const SMILE_TEETH = [
  {
    id: 'left-premolar',
    delayMs: 0,
    path: 'M30 48 C30 35, 56 35, 56 48 L55 77 C55 86, 48 91, 43 87 C38 91, 31 86, 31 77 Z',
    glossX: 37,
    glossY: 45,
    glossH: 20,
  },
  {
    id: 'left-canine',
    delayMs: 100,
    path: 'M62 45 C62 31, 90 31, 90 45 L89 79 C89 89, 81 95, 76 92 C71 95, 63 89, 63 79 Z',
    glossX: 69,
    glossY: 42,
    glossH: 22,
  },
  {
    id: 'left-lateral',
    delayMs: 200,
    path: 'M96 42 C96 29, 124 29, 124 42 L123 81 C123 90, 115 95, 110 92 C105 95, 97 90, 97 81 Z',
    glossX: 103,
    glossY: 40,
    glossH: 23,
  },
  {
    id: 'left-central',
    delayMs: 300,
    path: 'M129 38 C129 24, 158 24, 158 38 L157 84 C157 93, 149 98, 143 95 C138 98, 130 93, 130 84 Z',
    glossX: 136,
    glossY: 36,
    glossH: 26,
  },
  {
    id: 'right-central',
    delayMs: 400,
    path: 'M162 38 C162 24, 191 24, 191 38 L190 84 C190 93, 182 98, 177 95 C171 98, 163 93, 163 84 Z',
    glossX: 169,
    glossY: 36,
    glossH: 26,
  },
  {
    id: 'right-lateral',
    delayMs: 500,
    path: 'M196 42 C196 29, 224 29, 224 42 L223 81 C223 90, 215 95, 210 92 C205 95, 197 90, 197 81 Z',
    glossX: 203,
    glossY: 40,
    glossH: 23,
  },
  {
    id: 'right-canine',
    delayMs: 600,
    path: 'M230 45 C230 31, 258 31, 258 45 L257 79 C257 89, 249 95, 244 92 C239 95, 231 89, 231 79 Z',
    glossX: 237,
    glossY: 42,
    glossH: 22,
  },
];

function TeethSmileStage({ cycleKey, onReplay, replayLabel }) {
  const uid = useId().replace(/:/g, '');
  const toothGradId = `tooth-enamel-${uid}`;
  const gleamGradId = `tooth-gleam-${uid}`;
  const smileClipId = `smile-clip-${uid}`;

  return (
    <div className="relative flex flex-col items-center">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-2 h-24 w-56 rounded-full bg-sky-400/20 blur-2xl dark:bg-sky-400/15"
      />

      <button
        type="button"
        onClick={onReplay}
        title={replayLabel}
        aria-label={replayLabel}
        className="group relative flex w-full cursor-pointer items-center justify-center rounded-3xl border border-white/75 bg-white/50 px-3 py-4 shadow-inner transition hover:bg-white/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/10"
      >
        <svg
          key={cycleKey}
          viewBox="0 0 288 124"
          className="h-28 w-full max-w-[280px] overflow-visible drop-shadow-sm"
          role="img"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={toothGradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="68%" stopColor="#f1f7ff" />
              <stop offset="100%" stopColor="#dbeafe" />
            </linearGradient>

            <linearGradient id={gleamGradId} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="rgba(255,255,255,0)" />
              <stop offset="45%" stopColor="rgba(255,255,255,0.9)" />
              <stop offset="55%" stopColor="rgba(186,230,253,0.85)" />
              <stop offset="100%" stopColor="rgba(255,255,255,0)" />
            </linearGradient>

            <clipPath id={smileClipId}>
              {SMILE_TEETH.map((tooth) => (
                <path key={tooth.id} d={tooth.path} />
              ))}
            </clipPath>
          </defs>

          {/* Subtle curved gum/smile arc guide */}
          <path
            d="M24 34 Q144 10 264 34"
            fill="none"
            stroke="rgba(56, 189, 248, 0.28)"
            strokeWidth="3"
            strokeLinecap="round"
          />

          {/* 7 sequential settling teeth */}
          {SMILE_TEETH.map((tooth) => (
            <g
              key={tooth.id}
              className="onboarding-tooth"
              style={{ '--tooth-delay': `${tooth.delayMs}ms` }}
            >
              <path
                d={tooth.path}
                fill={`url(#${toothGradId})`}
                stroke="rgba(14, 165, 233, 0.35)"
                strokeWidth="1.6"
                strokeLinejoin="round"
              />
              <rect
                x={tooth.glossX}
                y={tooth.glossY}
                width="4"
                height={tooth.glossH}
                rx="2"
                fill="rgba(255, 255, 255, 0.85)"
              />
            </g>
          ))}

          {/* Enamel shine sweep across settled teeth */}
          <g clipPath={`url(#${smileClipId})`} pointerEvents="none">
            <g className="onboarding-gleam">
              <rect
                x="-36"
                y="12"
                width="68"
                height="104"
                transform="skewX(-22)"
                fill={`url(#${gleamGradId})`}
              />
            </g>
          </g>

          {/* Primary "ting" sparkle halo + 4-point star */}
          <g transform="translate(194 24)">
            <circle
              cx="0"
              cy="0"
              r="14"
              fill="none"
              stroke="rgba(56, 189, 248, 0.75)"
              strokeWidth="1.8"
              className="onboarding-sparkle-ring"
              style={{ '--sparkle-delay': '1220ms' }}
            />
            <path
              d="M0 -14 L3.6 -3.6 L14 0 L3.6 3.6 L0 14 L-3.6 3.6 L-14 0 L-3.6 -3.6 Z"
              fill="#38bdf8"
              className="onboarding-sparkle"
              style={{ '--sparkle-delay': '1220ms' }}
            />
          </g>

          {/* Secondary smaller sparkle glint */}
          <g transform="translate(86 22)">
            <path
              d="M0 -9 L2.3 -2.3 L9 0 L2.3 2.3 L0 9 L-2.3 2.3 L-9 0 L-2.3 -2.3 Z"
              fill="#fbbf24"
              className="onboarding-sparkle"
              style={{ '--sparkle-delay': '1380ms' }}
            />
          </g>
        </svg>

        <span className="absolute right-2.5 bottom-2 inline-flex items-center gap-1 rounded-full bg-white/75 px-2 py-0.5 text-[10px] font-medium text-slate-600 opacity-80 transition group-hover:opacity-100 dark:bg-slate-900/70 dark:text-slate-300">
          <RefreshCw className="h-2.5 w-2.5" />
        </span>
      </button>
    </div>
  );
}

const SLIDE_META = [
  {
    key: 'schedule',
    Icon: CalendarDays,
    accentClass: 'bg-sky-500/15 text-sky-600 dark:bg-sky-400/15 dark:text-sky-300',
    titleKey: 'onboardingSlide1Title',
    textKey: 'onboardingSlide1Text',
  },
  {
    key: 'chart',
    Icon: ClipboardList,
    accentClass: 'bg-indigo-500/15 text-indigo-600 dark:bg-indigo-400/15 dark:text-indigo-300',
    titleKey: 'onboardingSlide2Title',
    textKey: 'onboardingSlide2Text',
  },
  {
    key: 'reminders',
    Icon: Send,
    accentClass: 'bg-emerald-500/15 text-emerald-600 dark:bg-emerald-400/15 dark:text-emerald-300',
    titleKey: 'onboardingSlide3Title',
    textKey: 'onboardingSlide3Text',
  },
];

export default function DentalOnboarding({
  clinicName,
  language,
  onChangeLanguage,
  theme,
  onChangeTheme,
  t,
  LanguageDropdown,
  ThemeDropdown,
  onComplete,
}) {
  const [stepIndex, setStepIndex] = useState(0);
  const [animationCycle, setAnimationCycle] = useState(0);

  const activeSlide = SLIDE_META[stepIndex] || SLIDE_META[0];
  const SlideIcon = activeSlide.Icon;
  const isLastStep = stepIndex === SLIDE_META.length - 1;

  const handleSelectStep = (nextIndex) => {
    setStepIndex(nextIndex);
  };

  const handleNext = () => {
    if (isLastStep) {
      onComplete();
      return;
    }
    setStepIndex((prev) => Math.min(SLIDE_META.length - 1, prev + 1));
  };

  const handleBack = () => {
    setStepIndex((prev) => Math.max(0, prev - 1));
  };

  return (
    <div className="app-shell relative flex min-h-dvh w-full flex-col items-center justify-center overflow-x-hidden bg-gradient-to-br from-sky-50 via-slate-100 to-indigo-50/70 px-4 py-6 font-sans text-slate-900 transition-colors duration-200 dark:from-slate-950 dark:via-[#0b1220] dark:to-slate-950 dark:text-slate-100">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/2 h-72 w-72 -translate-x-1/2 rounded-full bg-sky-400/20 blur-3xl dark:bg-sky-500/15"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 left-1/2 h-64 w-64 -translate-x-1/2 rounded-full bg-indigo-400/15 blur-3xl dark:bg-blue-600/15"
      />

      <div className="glass-modal modal-surface-enter relative w-full max-w-md rounded-[2rem] border border-white/80 p-5 shadow-2xl sm:p-6 dark:border-white/15">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-sky-200/70 bg-sky-500/10 px-3 py-1 text-xs font-semibold text-sky-700 dark:border-sky-400/20 dark:bg-sky-400/15 dark:text-sky-300">
            <Sparkles className="h-3.5 w-3.5" />
            <span className="truncate max-w-[160px]">{clinicName || t('onboardingBadge')}</span>
          </div>

          <div className="flex items-center gap-1.5">
            <LanguageDropdown language={language} onChange={onChangeLanguage} t={t} />
            <ThemeDropdown theme={theme} onChange={onChangeTheme} t={t} />
          </div>
        </div>

        <TeethSmileStage
          cycleKey={animationCycle}
          onReplay={() => setAnimationCycle((prev) => prev + 1)}
          replayLabel={t('onboardingAnimationReplay')}
        />

        <div className="mt-5 min-h-[126px] text-center">
          <div className="mb-2.5 flex justify-center">
            <span className={`inline-flex h-10 w-10 items-center justify-center rounded-2xl ${activeSlide.accentClass}`}>
              <SlideIcon className="h-5 w-5" />
            </span>
          </div>
          <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            {t(activeSlide.titleKey)}
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {t(activeSlide.textKey)}
          </p>
        </div>

        <div className="mt-4 flex items-center justify-center gap-2" role="tablist" aria-label="Onboarding">
          {SLIDE_META.map((slide, index) => {
            const isActive = index === stepIndex;
            return (
              <button
                key={slide.key}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-label={t(slide.titleKey)}
                onClick={() => handleSelectStep(index)}
                className={`h-2 rounded-full transition-all duration-200 ${
                  isActive
                    ? 'w-7 bg-sky-600 dark:bg-sky-400'
                    : 'w-2 bg-slate-300/90 hover:bg-slate-400 dark:bg-white/20 dark:hover:bg-white/35'
                }`}
              />
            );
          })}
        </div>

        <div className="mt-6 flex items-center gap-2.5">
          {stepIndex > 0 ? (
            <button
              type="button"
              onClick={handleBack}
              className="rounded-2xl border border-white/75 bg-white/55 px-4 py-2.5 text-sm font-medium text-slate-700 backdrop-blur-md transition hover:bg-white/80 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
            >
              {t('onboardingBack')}
            </button>
          ) : (
            <button
              type="button"
              onClick={onComplete}
              className="rounded-2xl border border-white/75 bg-white/55 px-4 py-2.5 text-sm font-medium text-slate-600 backdrop-blur-md transition hover:bg-white/80 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10"
            >
              {t('onboardingSkip')}
            </button>
          )}

          <button
            type="button"
            onClick={handleNext}
            className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-sky-600/95 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-sky-600/20 transition hover:bg-sky-600 active:scale-[0.99] dark:bg-sky-500/90 dark:hover:bg-sky-500"
          >
            {isLastStep ? (
              <>
                <CheckCircle2 className="h-4 w-4" />
                <span>{t('onboardingStart')}</span>
              </>
            ) : (
              <>
                <span>{t('onboardingNext')}</span>
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
