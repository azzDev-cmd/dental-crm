import React, { useEffect, useId, useRef, useState } from 'react';

const PULL_THRESHOLD = 60;
const MAX_PULL = 92;
const RESTING_HEIGHT = 54;

/**
 * Glossy 3D-styled dental tooth icon that rotates during pull-to-refresh.
 */
export function ToothSpinner({ spinning = false, rotationDeg = 0, className = 'h-6 w-6' }) {
  const uid = useId().replace(/:/g, '');
  const gradId = `ptr-tooth-${uid}`;

  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
      className={`${className} ${spinning ? 'tooth-spin' : ''}`}
      style={spinning ? undefined : { transform: `rotate(${rotationDeg}deg)` }}
    >
      <defs>
        <radialGradient id={gradId} cx="35%" cy="24%" r="76%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="58%" stopColor="#e0f2fe" />
          <stop offset="100%" stopColor="#7dd3fc" />
        </radialGradient>
      </defs>
      {/* Natural pearly human tooth silhouette */}
      <path
        d="M 11.4 6.5 C 7.6 6.5, 5.5 9.8, 6.4 14.2 C 7.2 18.2, 8.6 21.8, 9.6 26.8 C 10.2 29.8, 12.1 30.8, 13.7 29.8 C 15.1 28.9, 15.8 25.4, 18 25.4 C 20.2 25.4, 20.9 28.9, 22.3 29.8 C 23.9 30.8, 25.8 29.8, 26.4 26.8 C 27.4 21.8, 28.8 18.2, 29.6 14.2 C 30.5 9.8, 28.4 6.5, 24.6 6.5 C 21.8 6.5, 20 8.2, 18 8.2 C 16 8.2, 14.2 6.5, 11.4 6.5 Z"
        fill={`url(#${gradId})`}
        stroke="#0284c7"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      {/* Enamel sheen highlight */}
      <path
        d="M 10.4 10.6 C 11.1 9.1, 12.8 8.8, 14.3 9.4"
        stroke="#ffffff"
        strokeWidth="2"
        strokeLinecap="round"
      />
      {/* Tiny sparkle on crown */}
      <circle cx="24.2" cy="11.2" r="1.2" fill="#ffffff" opacity="0.92" />
    </svg>
  );
}

const hasScrollableParentNotAtTop = (target) => {
  let node = target;
  while (node && node !== document.body && node !== document.documentElement) {
    if (node.getAttribute?.('role') === 'dialog') {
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
 * Modern touch Pull-to-Refresh indicator with a spinning tooth icon.
 */
export default function PullToRefresh({ onRefresh, isRefreshing = false, disabled = false }) {
  const [pullDistance, setPullDistance] = useState(0);
  const [isPulling, setIsPulling] = useState(false);

  const startYRef = useRef(0);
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
    if (disabled || typeof window === 'undefined') return undefined;

    const getScrollTop = () =>
      window.scrollY || document.documentElement?.scrollTop || document.body?.scrollTop || 0;

    const handleTouchStart = (event) => {
      if (isRefreshingRef.current) return;
      if (event.touches.length !== 1) return;
      if (getScrollTop() > 2) return;
      if (hasScrollableParentNotAtTop(event.target)) return;

      const tag = event.target?.tagName?.toUpperCase?.();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      startYRef.current = event.touches[0].clientY;
      pullingRef.current = true;
      pullDistanceRef.current = 0;
      hapticFiredRef.current = false;
      setIsPulling(true);
    };

    const handleTouchMove = (event) => {
      if (!pullingRef.current || isRefreshingRef.current) return;
      if (event.touches.length !== 1) return;

      if (getScrollTop() > 2) {
        pullingRef.current = false;
        pullDistanceRef.current = 0;
        setIsPulling(false);
        setPullDistance(0);
        return;
      }

      const deltaY = event.touches[0].clientY - startYRef.current;
      if (deltaY <= 0) {
        pullDistanceRef.current = 0;
        setPullDistance(0);
        return;
      }

      const resisted = Math.min(MAX_PULL, Math.round(deltaY * 0.48));
      pullDistanceRef.current = resisted;
      setPullDistance(resisted);

      if (resisted >= PULL_THRESHOLD && !hapticFiredRef.current) {
        hapticFiredRef.current = true;
        try {
          window.Telegram?.WebApp?.HapticFeedback?.impactOccurred?.('light');
        } catch {
          // ignore haptic errors
        }
      }
    };

    const handleTouchEnd = () => {
      if (!pullingRef.current) return;
      const finalDistance = pullDistanceRef.current;
      pullingRef.current = false;
      pullDistanceRef.current = 0;
      setIsPulling(false);
      setPullDistance(0);

      if (finalDistance >= PULL_THRESHOLD && !isRefreshingRef.current) {
        void onRefreshRef.current?.();
      }
    };

    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: true });
    window.addEventListener('touchend', handleTouchEnd, { passive: true });
    window.addEventListener('touchcancel', handleTouchEnd, { passive: true });

    return () => {
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
      window.removeEventListener('touchcancel', handleTouchEnd);
    };
  }, [disabled]);

  const effectiveDistance = isRefreshing ? RESTING_HEIGHT : pullDistance;
  const visible = isRefreshing || pullDistance > 6;
  const progress = Math.min(1, effectiveDistance / PULL_THRESHOLD);
  const rotationDeg = Math.round(pullDistance * 4.2);

  return (
    <div
      aria-hidden={!visible}
      className="pointer-events-none fixed inset-x-0 z-40 flex justify-center"
      style={{
        top: 'calc(var(--tg-header-pad, 12px) + 52px)',
      }}
    >
      <div
        className={`flex h-11 w-11 items-center justify-center rounded-full border border-white/85 bg-white/90 shadow-lg shadow-sky-950/15 backdrop-blur-xl dark:border-white/20 dark:bg-[#0F172A]/92 dark:shadow-[0_10px_28px_rgb(0,0,0,0.55)] ${
          isPulling ? '' : 'transition-[transform,opacity] duration-250 ease-out'
        }`}
        style={{
          opacity: visible ? Math.min(1, progress * 1.15) : 0,
          transform: visible
            ? `translate3d(0, ${Math.max(0, effectiveDistance - 38)}px, 0) scale(${0.72 + progress * 0.28})`
            : 'translate3d(0, -18px, 0) scale(0.6)',
        }}
      >
        <ToothSpinner
          spinning={isRefreshing}
          rotationDeg={rotationDeg}
          className="h-6 w-6"
        />
      </div>
    </div>
  );
}
