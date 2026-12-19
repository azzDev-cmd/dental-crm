import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, Gift, Percent, ShieldCheck, Sparkles } from 'lucide-react';

const AUTO_ROTATE_MS = 4500;
const LOOP_COPIES = 3;

/**
 * Infinite-loop Smooth Scroll Slider Variant for Patient Portal news & discounts:
 * - Renders 3 cloned cycles so the first banner seamlessly follows the last (both directions)
 * - Native horizontal scroll-snap track with peeking neighbor cards
 * - Continuous 60fps scroll-driven scale, depth opacity, and inner parallax
 * - Silent pixel-exact teleport after scroll settles (zero rewind, zero flicker)
 */
export default function PatientPromoCarousel({
  t,
  banners = [],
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
  const rawIndexRef = useRef(0);
  const logicalIndexRef = useRef(0);
  const settleTimerRef = useRef(null);
  const resumeTimerRef = useRef(null);
  const isTouchingRef = useRef(false);
  const isTeleportingRef = useRef(false);
  const pointerDownXRef = useRef(null);
  const didDragRef = useRef(false);

  const slides = useMemo(() => {
    const themePresets = {
      sky: {
        Icon: Percent,
        surface:
          'from-teal-600 via-teal-700 to-cyan-700 dark:from-teal-600/95 dark:via-teal-700/95 dark:to-cyan-800/95',
        orbTop: 'bg-white/22',
        orbBottom: 'bg-teal-200/25',
      },
      emerald: {
        Icon: Sparkles,
        surface:
          'from-emerald-600 via-teal-600 to-cyan-700 dark:from-emerald-700/95 dark:via-teal-700/95 dark:to-cyan-800/95',
        orbTop: 'bg-white/22',
        orbBottom: 'bg-emerald-200/25',
      },
      indigo: {
        Icon: ShieldCheck,
        surface:
          'from-cyan-700 via-slate-700 to-indigo-800 dark:from-cyan-800/95 dark:via-slate-800/95 dark:to-indigo-900/95',
        orbTop: 'bg-white/20',
        orbBottom: 'bg-cyan-200/20',
      },
      amber: {
        Icon: Gift,
        surface:
          'from-amber-600 via-orange-600 to-rose-600 dark:from-amber-700/95 dark:via-orange-700/95 dark:to-rose-700/95',
        orbTop: 'bg-white/22',
        orbBottom: 'bg-amber-200/25',
      },
    };

    const activeBanners = Array.isArray(banners)
      ? banners.filter((item) => item && item.is_active !== false && item.title)
      : [];

    if (activeBanners.length > 0) {
      return activeBanners.map((item) => {
        const preset = themePresets[item.theme] || themePresets.sky;
        return {
          id: `banner-${item.id}`,
          badge: item.badge || 'AKSIYA',
          title: item.title,
          desc: item.description || '',
          cta: item.cta_label || t('portalPromoDiscountCta'),
          Icon: preset.Icon,
          action: item.action_type === 'balance' ? 'balance' : 'service',
          serviceKeywords: item.target_service_key ? [String(item.target_service_key).toLowerCase()] : [],
          surface: preset.surface,
          orbTop: preset.orbTop,
          orbBottom: preset.orbBottom,
          badgeClass: 'bg-white/22 text-white border-white/30',
          iconWrapClass: 'bg-white/20 text-white border-white/25',
        };
      });
    }

    return [
      {
        id: 'winter-cleaning-discount',
        badge: t('portalPromoDiscountBadge'),
        title: t('portalPromoDiscountTitle'),
        desc: t('portalPromoDiscountDesc'),
        cta: t('portalPromoDiscountCta'),
        Icon: Percent,
        serviceKeywords: ['tozalash', 'чистк', 'clean'],
        surface: themePresets.sky.surface,
        orbTop: themePresets.sky.orbTop,
        orbBottom: themePresets.sky.orbBottom,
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
        surface: themePresets.emerald.surface,
        orbTop: themePresets.emerald.orbTop,
        orbBottom: themePresets.emerald.orbBottom,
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
        surface: themePresets.indigo.surface,
        orbTop: themePresets.indigo.orbTop,
        orbBottom: themePresets.indigo.orbBottom,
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
        surface: themePresets.amber.surface,
        orbTop: themePresets.amber.orbTop,
        orbBottom: themePresets.amber.orbBottom,
        badgeClass: 'bg-white/22 text-white border-white/30',
        iconWrapClass: 'bg-white/20 text-white border-white/25',
      },
    ];
  }, [banners, t]);

  const slideCount = slides.length;
  const loopedSlides = useMemo(() => {
    const items = [];
    for (let copy = 0; copy < LOOP_COPIES; copy += 1) {
      for (let i = 0; i < slides.length; i += 1) {
        items.push({
          ...slides[i],
          loopKey: `${copy}-${slides[i].id}`,
          logicalIndex: i,
        });
      }
    }
    return items;
  }, [slides]);

  const getCycleSpan = useCallback(() => {
    const first = cardRefs.current[0];
    const middleStart = cardRefs.current[slideCount];
    if (!first || !middleStart) return 0;
    return middleStart.offsetLeft - first.offsetLeft;
  }, [slideCount]);

  /**
   * Computes continuous per-slide proximity to the track center and applies
   * GPU-accelerated scale, opacity, and inner parallax transforms directly.
   */
  const syncScrollVisuals = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;

    const trackWidth = track.clientWidth || 1;
    const viewportCenter = track.scrollLeft + trackWidth / 2;
    let closestRawIdx = rawIndexRef.current;
    let closestDist = Infinity;

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;

    // Batch DOM geometry reads first, then apply GPU transforms to prevent layout thrashing
    const metrics = [];
    for (let i = 0; i < loopedSlides.length; i += 1) {
      const card = cardRefs.current[i];
      if (!card) continue;
      const cardCenter = card.offsetLeft + card.offsetWidth / 2;
      const delta = (cardCenter - viewportCenter) / Math.max(1, card.offsetWidth);
      const absDelta = Math.min(1.25, Math.abs(delta));
      if (absDelta < closestDist) {
        closestDist = absDelta;
        closestRawIdx = i;
      }
      if (!reducedMotion) {
        metrics.push({ index: i, card, delta, absDelta });
      }
    }

    if (!reducedMotion) {
      for (let m = 0; m < metrics.length; m += 1) {
        const { index, card, delta, absDelta } = metrics[m];
        const scale = 1 - Math.min(1, absDelta) * 0.055;
        const opacity = 1 - Math.min(1, absDelta) * 0.22;
        card.style.transform = `scale3d(${scale.toFixed(4)}, ${scale.toFixed(4)}, 1)`;
        card.style.opacity = opacity.toFixed(3);

        const parallaxEl = parallaxRefs.current[index];
        if (parallaxEl) {
          const shiftX = Math.max(-14, Math.min(14, delta * 14));
          parallaxEl.style.transform = `translate3d(${shiftX.toFixed(2)}px, 0, 0)`;
        }
      }
    }

    rawIndexRef.current = closestRawIdx;
    const logicalIdx = ((closestRawIdx % slideCount) + slideCount) % slideCount;
    if (logicalIdx !== logicalIndexRef.current) {
      logicalIndexRef.current = logicalIdx;
      setActiveIndex(logicalIdx);
    }
  }, [loopedSlides.length, slideCount]);

  /**
   * Silently normalizes scrollLeft back into the middle cycle (indices N..2N-1)
   * without any visible movement or flicker, so infinite scrolling never hits an edge.
   */
  const normalizeToMiddleCycle = useCallback(() => {
    if (isTouchingRef.current || isTeleportingRef.current) return;
    const track = trackRef.current;
    if (!track) return;

    const rawIdx = rawIndexRef.current;
    if (rawIdx >= slideCount && rawIdx < slideCount * 2) return;

    const span = getCycleSpan();
    if (span <= 0) return;

    const offsetCycles = rawIdx < slideCount ? 1 : -1;
    isTeleportingRef.current = true;
    track.style.scrollSnapType = 'none';
    track.style.scrollBehavior = 'auto';
    track.scrollLeft += offsetCycles * span;
    rawIndexRef.current = rawIdx + offsetCycles * slideCount;
    // Force layout read before restoring snap so iOS Safari accepts the new scrollLeft cleanly
    void track.scrollLeft;
    syncScrollVisuals();
    track.style.scrollSnapType = '';
    track.style.scrollBehavior = '';
    window.requestAnimationFrame(() => {
      isTeleportingRef.current = false;
    });
  }, [getCycleSpan, slideCount, syncScrollVisuals]);

  const scrollToRawSlide = useCallback((rawIdx, behavior = 'smooth') => {
    const track = trackRef.current;
    const card = cardRefs.current[rawIdx];
    if (!track || !card) return;

    const targetLeft = Math.max(
      0,
      card.offsetLeft - (track.clientWidth - card.offsetWidth) / 2
    );
    if (behavior === 'instant') {
      track.style.scrollBehavior = 'auto';
      track.scrollLeft = targetLeft;
      track.style.scrollBehavior = '';
    } else {
      track.scrollTo({ left: targetLeft, behavior });
    }
  }, []);

  // Initialize centered on the first slide of the middle cycle
  useEffect(() => {
    rawIndexRef.current = slideCount;
    logicalIndexRef.current = 0;
    scrollToRawSlide(slideCount, 'instant');
    syncScrollVisuals();

    const handleResize = () => {
      scrollToRawSlide(slideCount + logicalIndexRef.current, 'instant');
      syncScrollVisuals();
    };
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      window.cancelAnimationFrame(rafIdRef.current);
      window.clearTimeout(settleTimerRef.current);
      window.clearTimeout(resumeTimerRef.current);
    };
  }, [scrollToRawSlide, slideCount, syncScrollVisuals]);

  useEffect(() => {
    if (isPaused || slideCount <= 1) return undefined;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
    ) {
      return undefined;
    }

    const timer = window.setInterval(() => {
      // Ensure we are inside the middle cycle before stepping forward
      if (rawIndexRef.current >= slideCount * 2 - 1) {
        normalizeToMiddleCycle();
      }
      const nextRaw = Math.min(loopedSlides.length - 1, rawIndexRef.current + 1);
      scrollToRawSlide(nextRaw, 'smooth');
    }, AUTO_ROTATE_MS);

    return () => window.clearInterval(timer);
  }, [isPaused, loopedSlides.length, normalizeToMiddleCycle, scrollToRawSlide, slideCount]);

  const handleTrackScroll = () => {
    if (isTeleportingRef.current) return;
    window.cancelAnimationFrame(rafIdRef.current);
    rafIdRef.current = window.requestAnimationFrame(syncScrollVisuals);

    window.clearTimeout(settleTimerRef.current);
    settleTimerRef.current = window.setTimeout(() => {
      normalizeToMiddleCycle();
    }, 150);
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

  const handleDotClick = (targetLogicalIdx) => {
    pauseTemporarily();
    normalizeToMiddleCycle();
    // Pick the nearest copy of targetLogicalIdx to the current raw index for shortest smooth glide
    const currentRaw = rawIndexRef.current;
    const candidates = [
      targetLogicalIdx,
      slideCount + targetLogicalIdx,
      slideCount * 2 + targetLogicalIdx,
    ];
    let bestRaw = slideCount + targetLogicalIdx;
    let bestDist = Infinity;
    for (const c of candidates) {
      const d = Math.abs(c - currentRaw);
      if (d < bestDist) {
        bestDist = d;
        bestRaw = c;
      }
    }
    scrollToRawSlide(bestRaw, 'smooth');
    resumeAfterDelay();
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
          isTouchingRef.current = true;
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
          isTouchingRef.current = false;
          pointerDownXRef.current = null;
          window.clearTimeout(settleTimerRef.current);
          settleTimerRef.current = window.setTimeout(normalizeToMiddleCycle, 180);
          resumeAfterDelay();
        }}
        onTouchCancel={() => {
          isTouchingRef.current = false;
          pointerDownXRef.current = null;
          window.clearTimeout(settleTimerRef.current);
          settleTimerRef.current = window.setTimeout(normalizeToMiddleCycle, 180);
          resumeAfterDelay();
        }}
        className="no-scrollbar flex snap-x snap-mandatory gap-2.5 overflow-x-auto scroll-smooth px-1 py-0.5"
        style={{ WebkitOverflowScrolling: 'touch' }}
      >
        {loopedSlides.map((slide, rawIdx) => {
          const SlideIcon = slide.Icon;
          return (
            <div
              key={slide.loopKey}
              ref={(node) => {
                cardRefs.current[rawIdx] = node;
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
              {/* Subtle ambient radial glows (zero GPU blur pass) */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -right-8 -top-10 h-32 w-32 rounded-full bg-[radial-gradient(circle,rgba(255,255,255,0.28)_0%,rgba(255,255,255,0)_70%)]"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-12 left-1/3 h-28 w-28 rounded-full bg-[radial-gradient(circle,rgba(255,255,255,0.2)_0%,rgba(255,255,255,0)_70%)]"
              />

              <div className="relative z-10 flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold tracking-wide uppercase ${slide.badgeClass}`}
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
                    parallaxRefs.current[rawIdx] = node;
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
              onClick={() => handleDotClick(idx)}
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
