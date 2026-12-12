import React, { useEffect, useId, useState } from 'react';
import Snowfall from 'react-snowfall';

const SNOWFALL_STYLE = {
  position: 'fixed',
  width: '100vw',
  height: '100vh',
  top: 0,
  left: 0,
  pointerEvents: 'none',
  zIndex: 1,
};

/**
 * Theme-aware background snowfall powered by react-snowfall.
 * Automatically disabled when prefers-reduced-motion: reduce is active.
 */
export function SnowEffect() {
  const [isDark, setIsDark] = useState(() => {
    if (typeof document === 'undefined') return false;
    return document.documentElement.classList.contains('dark');
  });
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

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
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handleChange = (event) => setPrefersReducedMotion(event.matches);

    if (mediaQuery.addEventListener) {
      mediaQuery.addEventListener('change', handleChange);
      return () => mediaQuery.removeEventListener('change', handleChange);
    }
    mediaQuery.addListener(handleChange);
    return () => mediaQuery.removeListener(handleChange);
  }, []);

  if (prefersReducedMotion) return null;

  return (
    <Snowfall
      color={isDark ? '#ffffff' : '#93c5fd'}
      snowflakeCount={50}
      radius={[1, 3.5]}
      speed={[0.5, 1.8]}
      wind={[-0.3, 0.8]}
      style={SNOWFALL_STYLE}
    />
  );
}

/**
 * Non-interactive frosted snow drift accumulated along the top rim of key CTA buttons.
 */
export function ButtonSnowCap({ variant = 'wide' }) {
  const uid = useId().replace(/:/g, '');
  const capGradId = `snow-cap-grad-${uid}`;
  const delayShift = variant === 'compact' ? '2.4s' : '0s';

  return (
    <span
      aria-hidden="true"
      className="snow-button-cap pointer-events-none absolute -top-[6px] inset-x-2 z-20 block h-[14px] overflow-visible select-none"
    >
      <svg
        viewBox="0 0 180 18"
        preserveAspectRatio="none"
        className="snow-cap-mound h-full w-full overflow-visible"
        style={{ '--snow-cap-delay': delayShift }}
      >
        <defs>
          <linearGradient id={capGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="68%" stopColor="#f0f9ff" />
            <stop offset="100%" stopColor="#bae6fd" stopOpacity="0.95" />
          </linearGradient>
        </defs>
        <path
          d="M 4 11 C 14 4, 28 3, 42 7 C 56 2, 74 2, 90 6.5 C 108 1.5, 128 2, 144 6.5 C 158 3, 169 5, 176 11 C 166 13.2, 149 12.2, 134 13.8 C 118 15, 102 12.4, 88 14 C 72 15.2, 54 12.5, 38 13.8 C 24 14.8, 12 12.5, 4 11 Z"
          fill={`url(#${capGradId})`}
          stroke="rgba(125, 211, 252, 0.65)"
          strokeWidth="0.9"
          strokeLinejoin="round"
        />
      </svg>

      {/* Tiny flakes drifting onto the button crest */}
      <span
        className="snow-cap-drop left-[18%]"
        style={{ '--snow-drop-delay': '0s' }}
      />
      <span
        className="snow-cap-drop left-[52%]"
        style={{ '--snow-drop-delay': '2.1s' }}
      />
      <span
        className="snow-cap-drop left-[81%]"
        style={{ '--snow-drop-delay': '4.2s' }}
      />
    </span>
  );
}

export default SnowEffect;
