import React, { useEffect, useId, useRef, useState } from 'react';

const PULL_THRESHOLD = 62;
const MAX_PULL = 96;
const START_DEADZONE = 18;
const RESTING_DROP_Y = 36;
const DROP_RADIUS = 22;

/**
 * Natural anatomical 3D pearly tooth icon that rotates smoothly during pull-to-refresh.
 */
export function ToothSpinner({ spinning = false, rotationDeg = 0, className = 'h-6 w-6' }) {
  const uid = useId().replace(/:/g, '');
  const enamelId = `ptr-enamel-${uid}`;
  const rootShadeId = `ptr-root-${uid}`;
  const grooveId = `ptr-groove-${uid}`;

  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
      className={`${className} ${spinning ? 'tooth-spin' : ''}`}
      style={spinning ? undefined : { transform: `rotate(${rotationDeg}deg)` }}
    >
      <defs>
        <radialGradient id={enamelId} cx="34%" cy="22%" r="78%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="52%" stopColor="#f8fafc" />
          <stop offset="84%" stopColor="#e2e8f0" />
          <stop offset="100%" stopColor="#cbd5e1" />
        </radialGradient>
        <linearGradient id={rootShadeId} x1="20" y1="20" x2="20" y2="35" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#e2e8f0" stopOpacity="0" />
          <stop offset="100%" stopColor="#94a3b8" stopOpacity="0.34" />
        </linearGradient>
        <linearGradient id={grooveId} x1="20" y1="7" x2="20" y2="16" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#cbd5e1" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
      </defs>

      <path
        d="M 13.2 7.2 C 9.2 7.2, 6.8 10.6, 7.6 15.2 C 8.2 18.4, 9.6 20.6, 10.2 24.4 C 10.8 28.4, 12.1 33.4, 14.3 33.4 C 16.1 33.4, 16.9 29.2, 18.1 26.8 C 18.7 25.6, 21.3 25.6, 21.9 26.8 C 23.1 29.2, 23.9 33.4, 25.7 33.4 C 27.9 33.4, 29.2 28.4, 29.8 24.4 C 30.4 20.6, 31.8 18.4, 32.4 15.2 C 33.2 10.6, 30.8 7.2, 26.8 7.2 C 24.1 7.2, 22.1 8.8, 20 8.8 C 17.9 8.8, 15.9 7.2, 13.2 7.2 Z"
        fill={`url(#${enamelId})`}
        stroke="rgba(148, 163, 184, 0.55)"
        strokeWidth="0.9"
        strokeLinejoin="round"
      />
      <path
        d="M 10.4 24 C 11 28.2, 12.2 33, 14.3 33 C 16 33, 16.9 29, 18.1 26.6 C 18.7 25.4, 21.3 25.4, 21.9 26.6 C 23.1 29, 24 33, 25.7 33 C 27.8 33, 29 28.2, 29.6 24 Z"
        fill={`url(#${rootShadeId})`}
      />
      <path
        d="M 16.2 9.4 C 17.8 11.4, 22.2 11.4, 23.8 9.4"
        stroke={`url(#${grooveId})`}
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path
        d="M 11.4 11.6 C 11.8 9.8, 13.6 9.3, 15.1 9.9"
        stroke="#ffffff"
        strokeWidth="2.1"
        strokeLinecap="round"
        opacity="0.95"
      />
      <ellipse
        cx="27.2"
        cy="12.5"
        rx="1.6"
        ry="2.6"
        transform="rotate(14 27.2 12.5)"
        fill="#ffffff"
        opacity="0.65"
      />
    </svg>
  );
}

const shouldIgnorePullTarget = (target) => {
  let node = target;
  while (node && node !== document.body && node !== document.documentElement) {
    if (node.getAttribute?.('role') === 'dialog' || node.getAttribute?.('data-no-ptr') === 'true') {
      return true;
    }
    if (node instanceof HTMLElement) {
      const style = window.getComputedStyle(node);
      const overflowY = style.overflowY;
      if ((overflowY === 'auto' || overflowY === 'scroll') && node.scrollTop > 0) {
        return true;
      }
    }
    node = node.parentNode;
  }
  return false;
};

/**
 * Builds a smooth metaball / gooey drop path fused to y=0 (header bottom)
 * that narrows its neck as the droplet stretches downward before snapping free.
 */
function buildGooBridgePath(cx, cy, r, progress) {
  const baseHalf = Math.max(12, 36 - progress * 22);
  const waistHalf = Math.max(3.6, r * (0.94 - progress * 0.78));
  const neckY = cy * 0.44;
  const joinY = cy - r * 0.12;

  return [
    `M ${cx - baseHalf} 0`,
    `C ${cx - baseHalf * 0.68} ${neckY * 0.45}, ${cx - waistHalf} ${neckY * 0.85}, ${cx - r} ${joinY}`,
    `A ${r} ${r} 0 1 0 ${cx + r} ${joinY}`,
    `C ${cx + waistHalf} ${neckY * 0.85}, ${cx + baseHalf * 0.68} ${neckY * 0.45}, ${cx + baseHalf} 0`,
    'Z',
  ].join(' ');
}

/**
 * Liquid Goo Drop Pull-to-Refresh:
 * Stretches out from the underside of the header like a viscous drop,
 * snaps free with a jelly bounce while spinning the 3D tooth, and melts back into the header.
 */
export default function PullToRefresh({ onRefresh, isRefreshing = false, disabled = false }) {
  const uid = useId().replace(/:/g, '');
  const [pullDistance, setPullDistance] = useState(0);
  const [isPulling, setIsPulling] = useState(false);
  const [headerBottom, setHeaderBottom] = useState(null);
  const [isDark, setIsDark] = useState(() =>
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
  );

  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const gestureLockRef = useRef(null); // null | 'vertical' | 'ignore'
  const pullingRef = useRef(false);
  const pullDistanceRef = useRef(0);
  const hapticFiredRef = useRef(false);
  const onRefreshRef = useRef(onRefresh);
  const isRefreshingRef = useRef(isRefreshing);

  useEffect(() => {
    onRefreshRef.current = onRefresh;
  }, [onRefresh]);

  useEffect(() => {
    isRefreshingRef.current = isRefreshing;
  }, [isRefreshing]);

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const root = document.documentElement;
    const syncTheme = () => setIsDark(root.classList.contains('dark'));
    syncTheme();
    const observer = new MutationObserver(syncTheme);
    observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (disabled || typeof window === 'undefined') return undefined;

    const getScrollTop = () =>
      window.scrollY || document.documentElement?.scrollTop || document.body?.scrollTop || 0;

    const handleTouchStart = (event) => {
      if (isRefreshingRef.current) return;
      if (event.touches.length !== 1) return;
      if (getScrollTop() > 2) return;
      if (shouldIgnorePullTarget(event.target)) return;

      const tag = event.target?.tagName?.toUpperCase?.();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      startXRef.current = event.touches[0].clientX;
      startYRef.current = event.touches[0].clientY;
      gestureLockRef.current = null;
      pullingRef.current = true;
      pullDistanceRef.current = 0;
      hapticFiredRef.current = false;
      const headerEl = document.querySelector('.app-header');
      if (headerEl) {
        setHeaderBottom(Math.round(headerEl.getBoundingClientRect().bottom));
      }
    };

    const handleTouchMove = (event) => {
      if (!pullingRef.current || isRefreshingRef.current) return;
      if (gestureLockRef.current === 'ignore') return;
      if (event.touches.length !== 1) return;

      if (getScrollTop() > 2) {
        pullingRef.current = false;
        gestureLockRef.current = 'ignore';
        pullDistanceRef.current = 0;
        setIsPulling(false);
        setPullDistance(0);
        return;
      }

      const deltaX = event.touches[0].clientX - startXRef.current;
      const deltaY = event.touches[0].clientY - startYRef.current;

      if (gestureLockRef.current === null) {
        // Horizontal or upward gesture -> let native scroll/carousels handle it
        if (Math.abs(deltaX) > 8 && Math.abs(deltaX) >= Math.abs(deltaY) * 0.85) {
          gestureLockRef.current = 'ignore';
          pullingRef.current = false;
          return;
        }
        if (deltaY < -6) {
          gestureLockRef.current = 'ignore';
          pullingRef.current = false;
          return;
        }
        // Wait until finger pulls deliberately downward past deadzone
        if (deltaY < START_DEADZONE) {
          return;
        }
        if (deltaY <= Math.abs(deltaX) * 1.6) {
          gestureLockRef.current = 'ignore';
          pullingRef.current = false;
          return;
        }
        gestureLockRef.current = 'vertical';
        setIsPulling(true);
      }

      if (deltaY <= START_DEADZONE) {
        pullDistanceRef.current = 0;
        setPullDistance(0);
        return;
      }

      if (event.cancelable) {
        event.preventDefault();
      }

      const resisted = Math.min(MAX_PULL, Math.round((deltaY - START_DEADZONE) * 0.48));
      pullDistanceRef.current = resisted;
      setPullDistance(resisted);

      if (resisted >= PULL_THRESHOLD && !hapticFiredRef.current) {
        hapticFiredRef.current = true;
        try {
          window.Telegram?.WebApp?.HapticFeedback?.impactOccurred?.('medium');
        } catch {
          // ignore haptic errors
        }
      }
    };

    const handleTouchEnd = () => {
      if (!pullingRef.current) return;
      const finalDistance = pullDistanceRef.current;
      pullingRef.current = false;
      gestureLockRef.current = null;
      pullDistanceRef.current = 0;
      setIsPulling(false);
      setPullDistance(0);

      if (finalDistance >= PULL_THRESHOLD && !isRefreshingRef.current) {
        void onRefreshRef.current?.();
      }
    };

    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: false });
    window.addEventListener('touchend', handleTouchEnd, { passive: true });
    window.addEventListener('touchcancel', handleTouchEnd, { passive: true });

    return () => {
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
      window.removeEventListener('touchcancel', handleTouchEnd);
    };
  }, [disabled]);

  const active = isRefreshing || pullDistance > 3;
  const progress = Math.min(1, pullDistance / PULL_THRESHOLD);
  const snapped = isRefreshing || pullDistance >= PULL_THRESHOLD;
  const dropY = isRefreshing
    ? RESTING_DROP_Y
    : Math.max(14, Math.min(76, pullDistance * 0.78));
  const rotationDeg = Math.round(pullDistance * 4.5);

  const gooGradId = `goo-drop-grad-${uid}`;
  const gooPath = !snapped && active ? buildGooBridgePath(60, dropY, DROP_RADIUS, progress) : '';

  return (
    <div
      aria-hidden={!active}
      className="pointer-events-none fixed inset-x-0 z-40 flex justify-center overflow-visible"
      style={{
        top: headerBottom !== null
          ? `${headerBottom - 2}px`
          : 'calc(var(--tg-header-pad, 12px) + 50px)',
      }}
    >
      <div className="relative h-[112px] w-[120px]">
        {/* Attached viscous gooey neck stretching out of header before snap-off */}
        <svg
          viewBox="0 0 120 112"
          fill="none"
          className="absolute inset-0 h-full w-full overflow-visible drop-shadow-[0_6px_14px_rgba(2,132,199,0.22)]"
        >
          <defs>
            <linearGradient id={gooGradId} x1="60" y1="0" x2="60" y2="96" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor={isDark ? '#0f2430' : '#ffffff'} />
              <stop offset="55%" stopColor={isDark ? '#0a1c24' : '#f0fdfa'} />
              <stop offset="100%" stopColor={isDark ? '#115e59' : '#99f6e4'} />
            </linearGradient>
          </defs>

          {!snapped && active && (
            <path
              d={gooPath}
              fill={`url(#${gooGradId})`}
              stroke={isDark ? 'rgba(125, 211, 252, 0.28)' : 'rgba(255, 255, 255, 0.95)'}
              strokeWidth="1.2"
            />
          )}

          {/* Subtle liquid recoil bump on header underside right after drop snaps free */}
          {snapped && (
            <path
              d="M 42 0 Q 60 11 78 0 Z"
              fill={`url(#${gooGradId})`}
              className="goo-neck-recoil"
            />
          )}
        </svg>

        {/* Outer wrapper handles vertical position; inner droplet handles jelly squash-and-stretch */}
        <div
          className={`absolute left-1/2 top-0 -translate-x-1/2 ${
            isPulling ? '' : 'ptr-droplet-spring'
          }`}
          style={{
            opacity: active ? 1 : 0,
            transform: active
              ? `translate3d(0, ${(dropY - DROP_RADIUS).toFixed(1)}px, 0) scale(${
                  snapped ? 1 : 0.78 + progress * 0.22
                })`
              : 'translate3d(0, -56px, 0) scale(0.55, 0.75)',
          }}
        >
          <div
            className={`flex h-[44px] w-[44px] items-center justify-center rounded-full ${
              snapped
                ? 'goo-drop-jelly border border-white/90 bg-gradient-to-b from-white via-sky-50 to-sky-100/95 shadow-lg shadow-sky-950/20 dark:border-sky-300/25 dark:from-slate-800 dark:via-[#0b1b24] dark:to-sky-950 dark:shadow-[0_12px_28px_rgb(0,0,0,0.65)]'
                : 'bg-transparent'
            }`}
          >
            <ToothSpinner
              spinning={isRefreshing}
              rotationDeg={rotationDeg}
              className="h-7 w-7"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
