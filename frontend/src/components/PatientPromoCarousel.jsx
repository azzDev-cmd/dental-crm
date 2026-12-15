import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, Gift, Percent, ShieldCheck, Sparkles } from 'lucide-react';

const AUTO_ROTATE_MS = 4500;

/**
 * Smooth Scroll Slider Variant for Patient Portal news & discounts:
 * - Native horizontal scroll-snap track with peeking neighbor cards
 * - Continuous 60fps scroll-driven scale, depth opacity, and inner parallax
 * - 1:1 finger tracking with momentum + auto-scroll and tappable pill dots
 */
export default function PatientPromoCarousel({
  t,
  services = [],
  onSelectService,
  onOpenBalance,
}) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  const trackRef = useRef(null);
  const cardRefs = useRef([]);
  const parallaxRefs = useRef([]);
  const rafIdRef = useRef(0);
  const activeIndexRef = useRef(0);
  const resumeTimerRef = useRef(null);
  const pointerDownXRef = useRef(null);
  const didDragRef = useRef(false);

  const slides = useMemo(
    () => [
      {
        id: 'winter-cleaning-discount',
        badge: t('portalPromoDiscountBadge'),
        title: t('portalPromoDiscountTitle'),
        desc: t('portalPromoDiscountDesc'),
        cta: t('portalPromoDiscountCta'),
        Icon: Percent,
        serviceKeywords: ['tozalash', 'чистк', 'clean'],
        surface:
          'from-sky-500 via-blue-600 to-cyan-500 dark:from-sky-600/95 dark:via-blue-700/95 dark:to-cyan-600/90',
        orbTop: 'bg-white/25',
        orbBottom: 'bg-cyan-200/25',
        badgeClass: 'bg-white/22 text-white border-white/30',
        iconWrapClass: 'bg-white/20 text-white border-white/25',
      },
      {
        id: 'checkup-offer',
        badge: t('portalPromoCheckupBadge'),
        title: t('portalPromoCheckupTitle'),
        desc: t('portalPromoCheckupDesc'),
        cta: t('portalPromoCheckupCta'),
        Icon: Sparkles,
        serviceKeywords: ["ko'rik", 'ko‘rik', 'осмотр', 'check'],
        surface:
          'from-emerald-500 via-teal-600 to-sky-600 dark:from-emerald-600/95 dark:via-teal-700/95 dark:to-sky-700/90',
        orbTop: 'bg-white/22',
        orbBottom: 'bg-emerald-200/25',
        badgeClass: 'bg-white/22 text-white border-white/30',
        iconWrapClass: 'bg-white/20 text-white border-white/25',
      },
      {
        id: 'modern-implants',
        badge: t('portalPromoImplantBadge'),
        title: t('portalPromoImplantTitle'),
        desc: t('portalPromoImplantDesc'),
        cta: t('portalPromoImplantCta'),
        Icon: ShieldCheck,
        serviceKeywords: ['implant', 'имплант'],
        surface:
          'from-indigo-500 via-violet-600 to-purple-600 dark:from-indigo-600/95 dark:via-violet-700/95 dark:to-purple-700/90',
        orbTop: 'bg-white/22',
        orbBottom: 'bg-fuchsia-200/20',
        badgeClass: 'bg-white/22 text-white border-white/30',
        iconWrapClass: 'bg-white/20 text-white border-white/25',
      },
      {
        id: 'online-payment-perk',
        badge: t('portalPromoBonusBadge'),
        title: t('portalPromoBonusTitle'),
        desc: t('portalPromoBonusDesc'),
        cta: t('portalPromoBonusCta'),
        Icon: Gift,
        action: 'balance',
        surface:
          'from-amber-500 via-orange-500 to-rose-500 dark:from-amber-600/95 dark:via-orange-600/95 dark:to-rose-600/90',
        orbTop: 'bg-white/24',
        orbBottom: 'bg-yellow-200/25',
        badgeClass: 'bg-white/22 text-white border-white/30',
        iconWrapClass: 'bg-white/20 text-white border-white/25',
      },
    ],
    [t]
  );

  /**
   * Computes continuous per-slide proximity to the track center and applies
   * GPU-accelerated scale, opacity, and inner parallax transforms directly.
   */
  const syncScrollVisuals = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;

    const trackWidth = track.clientWidth || 1;
    const viewportCenter = track.scrollLeft + trackWidth / 2;
    let closestIdx = 0;
    let closestDist = Infinity;

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;

    for (let i = 0; i < slides.length; i += 1) {
      const card = cardRefs.current[i];
      if (!card) continue;

      const cardCenter = card.offsetLeft + card.offsetWidth / 2;
      const delta = (cardCenter - viewportCenter) / Math.max(1, card.offsetWidth);
      const absDelta = Math.min(1.25, Math.abs(delta));

      if (absDelta < closestDist) {
        closestDist = absDelta;
        closestIdx = i;
      }

      if (!reducedMotion) {
        const scale = 1 - Math.min(1, absDelta) * 0.055;
        const opacity = 1 - Math.min(1, absDelta) * 0.22;
        card.style.transform = `scale3d(${scale.toFixed(4)}, ${scale.toFixed(4)}, 1)`;
        card.style.opacity = opacity.toFixed(3);

        const parallaxEl = parallaxRefs.current[i];
        if (parallaxEl) {
          const shiftX = Math.max(-14, Math.min(14, delta * 14));
          parallaxEl.style.transform = `translate3d(${shiftX.toFixed(2)}px, 0, 0)`;
        }
      }
    }

    if (closestIdx !== activeIndexRef.current) {
      activeIndexRef.current = closestIdx;
      setActiveIndex(closestIdx);
    }
  }, [slides.length]);

  const scrollToSlide = useCallback((index, behavior = 'smooth') => {
    const track = trackRef.current;
    const card = cardRefs.current[index];
    if (!track || !card) return;

    const targetLeft = Math.max(
      0,
      card.offsetLeft - (track.clientWidth - card.offsetWidth) / 2
    );
    track.scrollTo({ left: targetLeft, behavior });
  }, []);

  useEffect(() => {
    syncScrollVisuals();
    const handleResize = () => syncScrollVisuals();
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      window.cancelAnimationFrame(rafIdRef.current);
      window.clearTimeout(resumeTimerRef.current);
    };
  }, [syncScrollVisuals]);

  useEffect(() => {
    if (isPaused || slides.length <= 1) return undefined;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
    ) {
      return undefined;
    }

    const timer = window.setInterval(() => {
      const next = (activeIndexRef.current + 1) % slides.length;
      scrollToSlide(next, 'smooth');
    }, AUTO_ROTATE_MS);

    return () => window.clearInterval(timer);
  }, [isPaused, scrollToSlide, slides.length]);

  const handleTrackScroll = () => {
    window.cancelAnimationFrame(rafIdRef.current);
    rafIdRef.current = window.requestAnimationFrame(syncScrollVisuals);
  };

  const pauseTemporarily = () => {
    window.clearTimeout(resumeTimerRef.current);
    setIsPaused(true);
  };

  const resumeAfterDelay = () => {
    window.clearTimeout(resumeTimerRef.current);
    resumeTimerRef.current = window.setTimeout(() => {
      setIsPaused(false);
    }, 1800);
  };

  const handleSlideAction = (slide) => {
    if (didDragRef.current) {
      didDragRef.current = false;
      return;
    }

    try {
      window.Telegram?.WebApp?.HapticFeedback?.selectionChanged?.();
    } catch {
      // ignore haptic errors
    }

    if (slide.action === 'balance') {
      onOpenBalance?.();
      return;
    }

    if (slide.serviceKeywords?.length && services.length > 0) {
      const matched = services.find((svc) => {
        const hay = `${svc.name || ''} ${svc.key || ''}`.toLowerCase();
        return slide.serviceKeywords.some((kw) => hay.includes(kw));
      });
      onSelectService?.(matched || services[0]);
    }
  };

  return (
    <section
      aria-roledescription="carousel"
      data-no-ptr="true"
      onMouseEnter={pauseTemporarily}
      onMouseLeave={resumeAfterDelay}
      className="relative -mx-1"
    >
      <div
        ref={trackRef}
        onScroll={handleTrackScroll}
        onTouchStart={(e) => {
          pauseTemporarily();
          pointerDownXRef.current = e.touches[0]?.clientX ?? null;
          didDragRef.current = false;
        }}
        onTouchMove={(e) => {
          if (pointerDownXRef.current !== null) {
            const dx = Math.abs((e.touches[0]?.clientX ?? 0) - pointerDownXRef.current);
            if (dx > 8) didDragRef.current = true;
          }
        }}
        onTouchEnd={() => {
          pointerDownXRef.current = null;
          resumeAfterDelay();
        }}
        onTouchCancel={() => {
          pointerDownXRef.current = null;
          resumeAfterDelay();
        }}
        className="no-scrollbar flex snap-x snap-mandatory gap-2.5 overflow-x-auto scroll-smooth px-1 py-0.5"
        style={{ WebkitOverflowScrolling: 'touch' }}
      >
        {slides.map((slide, idx) => {
          const SlideIcon = slide.Icon;
          return (
            <div
              key={slide.id}
              ref={(node) => {
                cardRefs.current[idx] = node;
              }}
              onClick={() => handleSlideAction(slide)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleSlideAction(slide);
                }
              }}
              className={`relative w-[88%] shrink-0 snap-center snap-always cursor-pointer select-none overflow-hidden rounded-3xl bg-linear-to-br ${slide.surface} px-4 py-3.5 text-white shadow-md shadow-sky-950/12 ring-1 ring-white/55 will-change-transform dark:shadow-black/40 dark:ring-white/15`}
            >
              {/* Subtle ambient glass orbs */}
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute -right-6 -top-8 h-28 w-28 rounded-full blur-2xl ${slide.orbTop}`}
              />
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute -bottom-10 left-1/3 h-24 w-24 rounded-full blur-2xl ${slide.orbBottom}`}
              />

              <div className="relative z-10 flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold tracking-wide uppercase backdrop-blur-md ${slide.badgeClass}`}
                  >
                    {slide.badge}
                  </span>
                  <h3 className="mt-1.5 truncate text-[15px] font-bold leading-snug text-white drop-shadow-xs">
                    {slide.title}
                  </h3>
                  <p className="mt-0.5 line-clamp-2 text-xs leading-snug text-white/90">
                    {slide.desc}
                  </p>
                </div>

                <div
                  ref={(node) => {
                    parallaxRefs.current[idx] = node;
                  }}
                  className="flex shrink-0 flex-col items-end justify-between gap-2 self-stretch will-change-transform"
                >
                  <span
                    className={`flex h-10 w-10 items-center justify-center rounded-2xl border backdrop-blur-md ${slide.iconWrapClass}`}
                  >
                    <SlideIcon className="h-5 w-5" />
                  </span>
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-white/22 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur-md transition hover:bg-white/30">
                    {slide.cta}
                    <ChevronRight className="h-3.5 w-3.5" />
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Smooth morphing pill indicators */}
      <div className="mt-2 flex items-center justify-center gap-1.5">
        {slides.map((slide, idx) => {
          const isCurrent = idx === activeIndex;
          return (
            <button
              key={slide.id}
              type="button"
              aria-label={slide.title}
              aria-current={isCurrent ? 'true' : undefined}
              onClick={() => {
                pauseTemporarily();
                scrollToSlide(idx, 'smooth');
                resumeAfterDelay();
              }}
              className={`h-1.5 rounded-full transition-all duration-300 ${
                isCurrent
                  ? 'w-5 bg-sky-500 shadow-xs dark:bg-sky-400'
                  : 'w-1.5 bg-slate-300/90 hover:bg-slate-400 dark:bg-white/25 dark:hover:bg-white/45'
              }`}
            />
          );
        })}
      </div>
    </section>
  );
}
