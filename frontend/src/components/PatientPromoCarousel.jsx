import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, Gift, Percent, ShieldCheck, Sparkles } from 'lucide-react';

const AUTO_ROTATE_MS = 4500;
const SWIPE_THRESHOLD_PX = 36;

/**
 * Auto-rotating & touch-swipeable news/discounts banner carousel
 * for the top of the Patient Portal online booking tab.
 */
export default function PatientPromoCarousel({
  t,
  services = [],
  onSelectService,
  onOpenBalance,
}) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const touchStartXRef = useRef(null);
  const touchStartYRef = useRef(null);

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

  useEffect(() => {
    if (isPaused || slides.length <= 1) return undefined;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
    ) {
      return undefined;
    }

    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % slides.length);
    }, AUTO_ROTATE_MS);

    return () => window.clearInterval(timer);
  }, [isPaused, slides.length]);

  const handleSlideAction = (slide) => {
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

  const handleTouchStart = (e) => {
    if (e.touches.length !== 1) return;
    setIsPaused(true);
    touchStartXRef.current = e.touches[0].clientX;
    touchStartYRef.current = e.touches[0].clientY;
  };

  const handleTouchEnd = (e) => {
    setIsPaused(false);
    if (touchStartXRef.current === null || touchStartYRef.current === null) return;
    const touch = e.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - touchStartXRef.current;
    const dy = touch.clientY - touchStartYRef.current;
    touchStartXRef.current = null;
    touchStartYRef.current = null;

    if (Math.abs(dx) > SWIPE_THRESHOLD_PX && Math.abs(dx) > Math.abs(dy) * 1.15) {
      setActiveIndex((prev) =>
        dx < 0 ? (prev + 1) % slides.length : (prev - 1 + slides.length) % slides.length
      );
    }
  };

  return (
    <section
      aria-roledescription="carousel"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={() => setIsPaused(false)}
      className="relative overflow-hidden rounded-3xl shadow-md shadow-sky-950/10 ring-1 ring-white/55 dark:shadow-black/35 dark:ring-white/15"
    >
      <div
        className="flex transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
        style={{ transform: `translate3d(-${activeIndex * 100}%, 0, 0)` }}
      >
        {slides.map((slide) => {
          const SlideIcon = slide.Icon;
          return (
            <div
              key={slide.id}
              onClick={() => handleSlideAction(slide)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleSlideAction(slide);
                }
              }}
              className={`relative w-full shrink-0 cursor-pointer select-none overflow-hidden bg-linear-to-br ${slide.surface} px-4 pb-7 pt-3.5 text-white`}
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

                <div className="flex shrink-0 flex-col items-end justify-between gap-2 self-stretch">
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

      {/* Bottom dot/pill indicators */}
      <div className="pointer-events-auto absolute bottom-2 left-0 right-0 z-20 flex items-center justify-center gap-1.5">
        {slides.map((slide, idx) => {
          const isCurrent = idx === activeIndex;
          return (
            <button
              key={slide.id}
              type="button"
              aria-label={slide.title}
              aria-current={isCurrent ? 'true' : undefined}
              onClick={(e) => {
                e.stopPropagation();
                setActiveIndex(idx);
              }}
              className={`h-1.5 rounded-full transition-all duration-300 ${
                isCurrent ? 'w-5 bg-white shadow-xs' : 'w-1.5 bg-white/45 hover:bg-white/70'
              }`}
            />
          );
        })}
      </div>
    </section>
  );
}
