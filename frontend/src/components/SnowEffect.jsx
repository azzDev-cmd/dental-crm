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
 * Generates crisp crystalline snowflake HTMLImageElements for react-snowfall
 * so particles render as real snowflakes instead of plain round dots.
 */
function buildSnowflakeDataUrls(isDark) {
  const stroke = isDark ? '#ffffff' : '#60a5fa';
  const accent = isDark ? '#bae6fd' : '#38bdf8';
  const core = isDark ? '#ffffff' : '#ffffff';

  const svgs = [
    // Classic 6-pointed star crystal
    `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32" fill="none">
      <g stroke="${stroke}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
        <line x1="16" y1="3" x2="16" y2="29"/>
        <line x1="4.7" y1="9.5" x2="27.3" y2="22.5"/>
        <line x1="27.3" y1="9.5" x2="4.7" y2="22.5"/>
        <path d="M13 6.5 L16 9.5 L19 6.5"/>
        <path d="M13 25.5 L16 22.5 L19 25.5"/>
        <path d="M6.8 13.8 L10.3 12.8 L9.4 9.2"/>
        <path d="M25.2 18.2 L21.7 19.2 L22.6 22.8"/>
        <path d="M22.6 9.2 L21.7 12.8 L25.2 13.8"/>
        <path d="M9.4 22.8 L10.3 19.2 L6.8 18.2"/>
      </g>
      <circle cx="16" cy="16" r="2.2" fill="${core}" stroke="${accent}" stroke-width="1.1"/>
    </svg>`,
    // Delicate hex-dendrite snowflake
    `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32" fill="none">
      <g stroke="${stroke}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
        <line x1="16" y1="4" x2="16" y2="28"/>
        <line x1="5.6" y1="10" x2="26.4" y2="22"/>
        <line x1="26.4" y1="10" x2="5.6" y2="22"/>
        <polygon points="16,10.5 20.8,13.25 20.8,18.75 16,21.5 11.2,18.75 11.2,13.25" stroke="${accent}" stroke-width="1.35" fill="${core}" fill-opacity="0.28"/>
      </g>
      <circle cx="16" cy="4" r="1.3" fill="${stroke}"/>
      <circle cx="16" cy="28" r="1.3" fill="${stroke}"/>
      <circle cx="5.6" cy="10" r="1.3" fill="${stroke}"/>
      <circle cx="26.4" cy="22" r="1.3" fill="${stroke}"/>
      <circle cx="26.4" cy="10" r="1.3" fill="${stroke}"/>
      <circle cx="5.6" cy="22" r="1.3" fill="${stroke}"/>
    </svg>`,
    // Compact 8-ray frost sparkle crystal
    `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32" fill="none">
      <g stroke="${stroke}" stroke-width="1.8" stroke-linecap="round">
        <line x1="16" y1="4" x2="16" y2="28"/>
        <line x1="4" y1="16" x2="28" y2="16"/>
        <line x1="7.5" y1="7.5" x2="24.5" y2="24.5" stroke="${accent}" stroke-width="1.5"/>
        <line x1="24.5" y1="7.5" x2="7.5" y2="24.5" stroke="${accent}" stroke-width="1.5"/>
        <path d="M13.5 7.5 L16 10 L18.5 7.5"/>
        <path d="M13.5 24.5 L16 22 L18.5 24.5"/>
        <path d="M7.5 13.5 L10 16 L7.5 18.5"/>
        <path d="M24.5 13.5 L22 16 L24.5 18.5"/>
      </g>
      <circle cx="16" cy="16" r="1.8" fill="${core}"/>
    </svg>`,
  ];

  return svgs.map((svg) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
}

/**
 * Theme-aware background snowfall powered by react-snowfall with crisp snowflake crystal sprites.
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
  const [snowflakeImages, setSnowflakeImages] = useState([]);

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

  useEffect(() => {
    if (typeof window === 'undefined' || prefersReducedMotion) return undefined;
    let cancelled = false;
    const urls = buildSnowflakeDataUrls(isDark);
    const loaded = [];
    let completed = 0;

    urls.forEach((src) => {
      const img = new window.Image();
      img.decoding = 'async';
      img.onload = () => {
        loaded.push(img);
        completed += 1;
        if (!cancelled && completed === urls.length) {
          setSnowflakeImages([...loaded]);
        }
      };
      img.onerror = () => {
        completed += 1;
        if (!cancelled && completed === urls.length && loaded.length > 0) {
          setSnowflakeImages([...loaded]);
        }
      };
      img.src = src;
    });

    return () => {
      cancelled = true;
    };
  }, [isDark, prefersReducedMotion]);

  if (prefersReducedMotion || snowflakeImages.length === 0) return null;

  return (
    <Snowfall
      images={snowflakeImages}
      snowflakeCount={44}
      radius={[8, 17]}
      speed={[0.45, 1.5]}
      wind={[-0.3, 0.8]}
      rotationSpeed={[-0.7, 0.7]}
      opacity={[0.62, 0.96]}
      style={SNOWFALL_STYLE}
    />
  );
}

const CAP_CONFIG = {
  wide: {
    wrapperClass: '-top-[1.5px] inset-x-0 h-[12px] rounded-t-[inherit]',
    viewBox: '0 0 220 16',
    path: 'M 0 10 C 0 3, 7 0.5, 16 0.5 L 204 0.5 C 213 0.5, 220 3, 220 10 C 212 9.5, 206 13, 194 11.2 C 181 9.2, 169 13.5, 152 10.5 C 137 8, 124 13, 108 11 C 92 9, 78 13.5, 62 10.6 C 46 8, 34 12.6, 20 10.5 C 11 9.2, 5 11.2, 0 10 Z',
    delay: '0s',
    drops: ['18%', '52%', '82%'],
  },
  compact: {
    wrapperClass: '-top-[1.5px] inset-x-0 h-[11px] rounded-t-[inherit]',
    viewBox: '0 0 140 16',
    path: 'M 0 10 C 0 3, 6 0.5, 14 0.5 L 126 0.5 C 134 0.5, 140 3, 140 10 C 132 10.8, 123 13, 110 10.8 C 97 8.5, 84 13.2, 70 10.8 C 56 8.6, 43 13.2, 29 10.6 C 17 8.6, 8 11.2, 0 10 Z',
    delay: '2.2s',
    drops: ['26%', '74%'],
  },
  nav: {
    wrapperClass: '-top-[2px] inset-x-3 h-[11px]',
    viewBox: '0 0 360 16',
    path: 'M 0 8 C 8 2, 24 0.5, 42 1.2 C 62 2, 82 0.5, 108 1.5 C 134 2.5, 160 0.5, 188 1.4 C 216 2.2, 246 0.5, 276 1.5 C 304 2.4, 332 0.8, 360 8 C 344 10.2, 326 8.2, 306 11.2 C 284 14, 260 8.5, 236 10.8 C 210 13.2, 186 8.2, 160 11 C 134 13.6, 108 8.4, 82 10.8 C 58 13, 34 8.5, 14 10.2 C 6 10.8, 2 9.4, 0 8 Z',
    delay: '1.1s',
    drops: ['14%', '49%', '85%'],
  },
  card: {
    wrapperClass: '-top-[1.5px] inset-x-0 h-[12px] rounded-t-[inherit]',
    viewBox: '0 0 320 16',
    path: 'M 0 11 C 0 3.5, 8 0.5, 20 0.5 L 300 0.5 C 312 0.5, 320 3.5, 320 11 C 308 9.2, 296 13.2, 278 10.6 C 258 7.8, 240 13.4, 218 10.4 C 196 7.4, 174 12.8, 152 10.2 C 128 7.4, 106 13, 84 10.2 C 62 7.5, 42 12.6, 22 10.2 C 11 9, 4 11.5, 0 11 Z',
    delay: '3.1s',
    drops: ['22%', '64%'],
  },
};

/**
 * Seamless frosted snow blanket resting flush on the top edge of CTA buttons, cards, or nav bars.
 */
export function ButtonSnowCap({ variant = 'wide' }) {
  const uid = useId().replace(/:/g, '');
  const capGradId = `snow-cap-grad-${uid}`;
  const highlightGradId = `snow-cap-hi-${uid}`;
  const config = CAP_CONFIG[variant] || CAP_CONFIG.wide;

  return (
    <span
      aria-hidden="true"
      className={`snow-button-cap pointer-events-none absolute z-20 block overflow-hidden select-none ${config.wrapperClass}`}
    >
      <svg
        viewBox={config.viewBox}
        preserveAspectRatio="none"
        className="snow-cap-mound h-full w-full"
        style={{ '--snow-cap-delay': config.delay }}
      >
        <defs>
          <linearGradient id={capGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.98" />
            <stop offset="55%" stopColor="#f0f9ff" stopOpacity="0.92" />
            <stop offset="100%" stopColor="#dbeafe" stopOpacity="0.72" />
          </linearGradient>
          <linearGradient id={highlightGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={config.path} fill={`url(#${capGradId})`} />
        <path d={config.path} fill={`url(#${highlightGradId})`} opacity="0.5" />
      </svg>

      {config.drops.map((leftPos, index) => (
        <span
          key={leftPos}
          className="snow-cap-drop"
          style={{ left: leftPos, '--snow-drop-delay': `${index * 2.2}s` }}
        />
      ))}
    </span>
  );
}

/**
 * Festive Santa hat worn cleanly on top of profile avatars.
 */
export function SantaHat({ className = '' }) {
  const uid = useId().replace(/:/g, '');
  const redGradId = `santa-red-${uid}`;
  const furGradId = `santa-fur-${uid}`;

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 64 46"
      fill="none"
      className={`pointer-events-none absolute -top-[30%] -left-[12%] z-20 w-[92%] -rotate-[12deg] drop-shadow-[0_2px_3px_rgba(15,23,42,0.28)] select-none ${className}`}
    >
      <defs>
        <linearGradient id={redGradId} x1="12" y1="4" x2="48" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ef4444" />
          <stop offset="55%" stopColor="#dc2626" />
          <stop offset="100%" stopColor="#991b1b" />
        </linearGradient>
        <linearGradient id={furGradId} x1="0" y1="24" x2="0" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#e2e8f0" />
        </linearGradient>
      </defs>

      {/* Main red conical hat curving down to the right */}
      <path
        d="M 10 31 C 12 13, 25 4, 39 7 C 48 9, 54 16, 56 24 C 52 22, 47 21, 44 23 C 42 18, 37 16, 33 17 C 37 21, 41 26, 44 31 Z"
        fill={`url(#${redGradId})`}
      />
      {/* Subtle light highlight on the fold */}
      <path
        d="M 16 25 C 18 14, 27 8, 38 10 C 31 11, 23 16, 20 26 Z"
        fill="#fca5a5"
        opacity="0.32"
      />
      {/* Fluffy white pom-pom */}
      <circle cx="56" cy="24.5" r="5.4" fill={`url(#${furGradId})`} />
      <circle cx="54.4" cy="22.8" r="1.8" fill="#ffffff" opacity="0.85" />
      {/* Scalloped white fur brim hugging the avatar rim */}
      <path
        d="M 6 33.5 C 6 29.2, 10.2 27.5, 14.5 28.6 C 17.5 27.2, 22 27.2, 25.5 28.4 C 29.2 27.1, 34 27.2, 37.5 28.6 C 41.8 27.6, 46.8 29.4, 46.8 33.6 C 46.8 37.4, 42.5 39.2, 38.2 38.4 C 34.4 39.6, 29.5 39.4, 26 38.3 C 22 39.6, 17 39.5, 13.6 38.3 C 9.4 39.2, 6 37.2, 6 33.5 Z"
        fill={`url(#${furGradId})`}
      />
    </svg>
  );
}

/**
 * Festive winter header decoration: snowman (qorbola), alpine skis (chang'i),
 * and New Year gift boxes (yangi yil sovg'alari) resting on a subtle snow ledge.
 */
export function HeaderWinterScene() {
  const uid = useId().replace(/:/g, '');
  const snowGradId = `hdr-snow-${uid}`;
  const ledgeGradId = `hdr-ledge-${uid}`;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden select-none"
    >
      <div className="relative mx-auto h-full max-w-md">
        {/* Soft snow ledge along bottom border of header */}
        <svg
          viewBox="0 0 420 12"
          preserveAspectRatio="none"
          className="absolute inset-x-0 bottom-0 h-[8px] w-full opacity-85 dark:opacity-70"
        >
          <defs>
            <linearGradient id={ledgeGradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.92" />
              <stop offset="100%" stopColor="#dbeafe" stopOpacity="0.55" />
            </linearGradient>
          </defs>
          <path
            d="M 0 12 L 0 8 C 28 3, 62 9, 98 6 C 138 2.5, 178 8.5, 224 5.5 C 268 2.5, 314 8.5, 360 5 C 386 3, 405 5.5, 420 7.5 L 420 12 Z"
            fill={`url(#${ledgeGradId})`}
          />
        </svg>

        {/* Snowman + Skis + New Year Gifts nestled cleanly between title and right buttons */}
        <svg
          viewBox="0 0 148 48"
          fill="none"
          className="absolute right-[130px] bottom-[1px] h-[36px] w-auto opacity-95 drop-shadow-[0_1px_2px_rgba(15,23,42,0.14)] sm:right-[138px] sm:h-[40px]"
        >
          <defs>
            <radialGradient id={snowGradId} cx="38%" cy="32%" r="68%">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="72%" stopColor="#eff6ff" />
              <stop offset="100%" stopColor="#bfdbfe" />
            </radialGradient>
          </defs>

          {/* === SKIS (Chang'i) leaning behind/beside snowman === */}
          <g transform="translate(8, 5)">
            {/* Back ski */}
            <path
              d="M 10 38 L 22 6 C 23 3.5, 25.5 2.5, 27.5 3.5"
              stroke="#0284c7"
              strokeWidth="3.2"
              strokeLinecap="round"
            />
            <path d="M 12.5 31 L 20.5 10" stroke="#bae6fd" strokeWidth="1" strokeLinecap="round" />
            {/* Front ski */}
            <path
              d="M 16 39 L 28 7 C 29 4.5, 31.5 3.5, 33.5 4.5"
              stroke="#ef4444"
              strokeWidth="3.2"
              strokeLinecap="round"
            />
            <path d="M 18.5 32 L 26.5 11" stroke="#fecaca" strokeWidth="1" strokeLinecap="round" />
            {/* Ski pole */}
            <line x1="6" y1="38" x2="15" y2="11" stroke="#64748b" strokeWidth="1.2" strokeLinecap="round" />
            <circle cx="8" cy="32.5" r="2.1" stroke="#38bdf8" strokeWidth="1" fill="none" />
          </g>

          {/* === SNOWMAN (Qorbola) === */}
          <g transform="translate(46, 3)">
            {/* Twig arms */}
            <path d="M 12 24 L 3 18 M 6 20 L 4 15.5" stroke="#78350f" strokeWidth="1.35" strokeLinecap="round" />
            <path d="M 32 24 L 41 18.5 M 38 20.5 L 40 16" stroke="#78350f" strokeWidth="1.35" strokeLinecap="round" />

            {/* Bottom & middle & head snowballs */}
            <circle cx="22" cy="34" r="10.5" fill={`url(#${snowGradId})`} stroke="#cbd5e1" strokeWidth="0.7" />
            <circle cx="22" cy="22.5" r="7.5" fill={`url(#${snowGradId})`} stroke="#cbd5e1" strokeWidth="0.7" />
            <circle cx="22" cy="13.2" r="5.6" fill={`url(#${snowGradId})`} stroke="#cbd5e1" strokeWidth="0.7" />

            {/* Buttons */}
            <circle cx="22" cy="21" r="1.1" fill="#1e293b" />
            <circle cx="22" cy="25" r="1.1" fill="#1e293b" />
            <circle cx="22" cy="32" r="1.1" fill="#1e293b" />

            {/* Cozy red scarf */}
            <path d="M 16.5 17.8 Q 22 19.6 27.5 17.8" stroke="#dc2626" strokeWidth="2.8" strokeLinecap="round" />
            <path d="M 25.5 18.4 L 27.8 24.5" stroke="#ef4444" strokeWidth="2.4" strokeLinecap="round" />

            {/* Eyes & Carrot nose */}
            <circle cx="20.1" cy="12.2" r="0.95" fill="#0f172a" />
            <circle cx="23.9" cy="12.2" r="0.95" fill="#0f172a" />
            <path d="M 22 13.5 L 27.5 14.3 L 22 15.1 Z" fill="#f97316" />

            {/* Cute winter beanie / hat */}
            <path d="M 16.2 9.4 C 17 4.2, 27 4.2, 27.8 9.4 Z" fill="#0284c7" />
            <rect x="15.4" y="8.4" width="13.2" height="2.4" rx="1.2" fill="#ffffff" stroke="#bae6fd" strokeWidth="0.5" />
            <circle cx="22" cy="4.2" r="1.8" fill="#ffffff" />
          </g>

          {/* === NEW YEAR GIFTS (Yangi yil sovg'alari) === */}
          <g transform="translate(96, 17)">
            {/* Back-right tall emerald gift */}
            <rect x="20" y="7" width="16" height="20" rx="2.2" fill="#10b981" />
            <rect x="19" y="5" width="18" height="4.2" rx="1.3" fill="#059669" />
            <rect x="26.5" y="5" width="3" height="22" fill="#fef08a" />
            <path d="M 28 5 C 24 1, 21 3, 25 5.2 M 28 5 C 32 1, 35 3, 31 5.2" stroke="#facc15" strokeWidth="1.4" strokeLinecap="round" fill="none" />

            {/* Front-left festive red gift */}
            <rect x="4" y="12" width="18" height="15" rx="2.2" fill="#ef4444" />
            <rect x="3" y="10" width="20" height="4" rx="1.3" fill="#dc2626" />
            <rect x="11.5" y="10" width="3" height="17" fill="#fde047" />
            <rect x="4" y="18" width="18" height="2.5" fill="#fde047" />
            <path d="M 13 10 C 9 5.8, 6.2 8.2, 10.5 10.2 M 13 10 C 17 5.8, 19.8 8.2, 15.5 10.2" stroke="#facc15" strokeWidth="1.5" strokeLinecap="round" fill="none" />

            {/* Small sky-blue gift in front */}
            <rect x="31" y="17" width="12" height="10" rx="1.8" fill="#38bdf8" />
            <rect x="30.2" y="15.5" width="13.6" height="3" rx="1" fill="#0284c7" />
            <rect x="36" y="15.5" width="2.2" height="11.5" fill="#ffffff" />
            <path d="M 37.1 15.5 C 34.5 12.8, 33 14.3, 35.6 15.6 M 37.1 15.5 C 39.7 12.8, 41.2 14.3, 38.6 15.6" stroke="#ffffff" strokeWidth="1.2" strokeLinecap="round" fill="none" />
          </g>
        </svg>
      </div>
    </div>
  );
}

export default SnowEffect;
