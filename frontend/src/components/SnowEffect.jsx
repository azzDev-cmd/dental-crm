import React, { useEffect, useId, useRef, useState } from 'react';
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

const LANDING_CANVAS_STYLE = {
  position: 'fixed',
  width: '100vw',
  height: '100vh',
  top: 0,
  left: 0,
  pointerEvents: 'none',
  zIndex: 45,
};

/**
 * Generates crisp crystalline snowflake HTMLImageElements for react-snowfall
 * so particles render as real snowflakes instead of plain round dots.
 */
function buildSnowflakeDataUrls(isDark) {
  const stroke = isDark ? '#ffffff' : '#60a5fa';
  const accent = isDark ? '#bae6fd' : '#38bdf8';
  const core = '#ffffff';

  const svgs = [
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
 * Lightweight foreground snow canvas sharing the exact same crystal sprites as react-snowfall.
 * Snowflakes fall from the top of the screen and some naturally land & settle onto
 * buttons, cards, and the bottom navigation bar marked with [data-snow-surface="true"].
 */
function LandingSnowCanvas({ images }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !images || images.length === 0) return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    let surfaces = [];
    let lastSurfaceScan = 0;
    const scanSurfaces = () => {
      const nodes = document.querySelectorAll('[data-snow-surface="true"]');
      const next = [];
      nodes.forEach((node) => {
        const rect = node.getBoundingClientRect();
        if (rect.width > 24 && rect.bottom > 56 && rect.top < height) {
          next.push({
            left: rect.left + 8,
            right: rect.right - 8,
            top: rect.top + 4,
          });
        }
      });
      surfaces = next;
    };
    scanSurfaces();

    const makeFlake = (initialSpread = false) => ({
      x: Math.random() * width,
      y: initialSpread ? Math.random() * height : -18 - Math.random() * 60,
      size: 8.5 + Math.random() * 8.5,
      vy: 0.55 + Math.random() * 0.95,
      vx: -0.18 + Math.random() * 0.65,
      wobblePhase: Math.random() * Math.PI * 2,
      wobbleSpeed: 0.015 + Math.random() * 0.02,
      angle: Math.random() * Math.PI * 2,
      vAngle: (Math.random() - 0.5) * 0.024,
      opacity: 0.68 + Math.random() * 0.28,
      imgIndex: Math.floor(Math.random() * images.length),
      canLand: Math.random() < 0.78,
      landed: false,
      landedFrames: 0,
      maxLandedFrames: 95 + Math.floor(Math.random() * 55),
    });

    const flakes = Array.from({ length: 15 }, () => makeFlake(true));

    let rafId = 0;
    const onScrollOrResize = () => {
      lastSurfaceScan = 0;
    };

    window.addEventListener('resize', resize);
    window.addEventListener('scroll', onScrollOrResize, true);

    const tick = (now) => {
      rafId = window.requestAnimationFrame(tick);
      if (document.hidden) return;

      if (now - lastSurfaceScan > 280) {
        scanSurfaces();
        lastSurfaceScan = now;
      }

      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < flakes.length; i += 1) {
        const f = flakes[i];

        if (f.landed) {
          f.landedFrames += 1;
          const progress = f.landedFrames / f.maxLandedFrames;
          if (progress >= 1) {
            flakes[i] = makeFlake(false);
            continue;
          }
          // Rest softly on the snow cap, then melt gently into the drift
          const fade = progress < 0.45 ? 1 : 1 - (progress - 0.45) / 0.55;
          const scale = progress < 0.45 ? 1 : 1 - (progress - 0.45) * 0.35;
          const drawSize = f.size * scale;
          const img = images[f.imgIndex % images.length];

          ctx.save();
          ctx.globalAlpha = Math.max(0, f.opacity * fade);
          ctx.translate(f.x, f.y + progress * 2.5);
          ctx.rotate(f.angle);
          ctx.drawImage(img, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
          ctx.restore();
          continue;
        }

        const prevY = f.y;
        f.wobblePhase += f.wobbleSpeed;
        f.x += f.vx + Math.sin(f.wobblePhase) * 0.25;
        f.y += f.vy;
        f.angle += f.vAngle;

        if (f.x > width + 20) f.x = -20;
        if (f.x < -20) f.x = width + 20;

        // Check if this falling snowflake lands on a snow-capped button / nav bar / card
        if (f.canLand && surfaces.length > 0) {
          for (let s = 0; s < surfaces.length; s += 1) {
            const surf = surfaces[s];
            if (
              f.x >= surf.left &&
              f.x <= surf.right &&
              prevY <= surf.top + 3 &&
              f.y >= surf.top - 1
            ) {
              f.y = surf.top + 1;
              f.landed = true;
              f.landedFrames = 0;
              break;
            }
          }
        }

        if (f.y > height + 24) {
          flakes[i] = makeFlake(false);
          continue;
        }

        const img = images[f.imgIndex % images.length];
        ctx.save();
        ctx.globalAlpha = f.opacity;
        ctx.translate(f.x, f.y);
        ctx.rotate(f.angle);
        ctx.drawImage(img, -f.size / 2, -f.size / 2, f.size, f.size);
        ctx.restore();
      }
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('scroll', onScrollOrResize, true);
    };
  }, [images]);

  return <canvas ref={canvasRef} aria-hidden="true" style={LANDING_CANVAS_STYLE} />;
}

/**
 * Theme-aware background snowfall powered by react-snowfall with crisp snowflake crystal sprites,
 * paired with a landing-aware foreground snow layer so falling flakes naturally settle on buttons & nav bar.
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
    <>
      <Snowfall
        images={snowflakeImages}
        snowflakeCount={34}
        radius={[8, 17]}
        speed={[0.45, 1.45]}
        wind={[-0.25, 0.75]}
        rotationSpeed={[-0.7, 0.7]}
        opacity={[0.6, 0.94]}
        style={SNOWFALL_STYLE}
      />
      <LandingSnowCanvas images={snowflakeImages} />
    </>
  );
}

const CAP_CONFIG = {
  wide: {
    wrapperClass: '-top-[6px] inset-x-1.5 h-[16px]',
    viewBox: '0 0 240 22',
    path: 'M 4 12 C 12 6, 26 2.5, 44 4.8 C 58 6.5, 68 8.2, 82 5.2 C 98 1.8, 118 2.2, 134 5.8 C 148 8.8, 162 4.2, 180 3.2 C 198 2.2, 214 5.5, 226 9.5 C 232 11.4, 236 12, 236 13 C 224 14.5, 212 12.2, 198 15 C 182 18.2, 166 13.5, 148 15.2 C 130 16.8, 114 13, 96 15.8 C 78 18.4, 62 13.6, 44 15.2 C 28 16.6, 14 14, 4 12 Z',
    ridgePath: 'M 14 9.5 C 26 4.8, 42 5.2, 56 7.4 M 92 6.8 C 106 3.5, 122 4.2, 134 7.2 M 168 6.4 C 182 3.8, 198 4.6, 212 8.2',
    delay: '0s',
  },
  compact: {
    wrapperClass: '-top-[5px] inset-x-1 h-[14px]',
    viewBox: '0 0 140 22',
    path: 'M 4 12 C 14 5.5, 28 3, 44 5.8 C 58 8.2, 72 3.2, 90 3.4 C 108 3.6, 124 6.8, 136 12 C 126 14.2, 112 12.6, 98 15.2 C 82 18, 66 13.4, 50 15.4 C 34 17.4, 18 13.6, 4 12 Z',
    ridgePath: 'M 14 9 C 26 5.2, 38 5.4, 48 7.5 M 78 6.2 C 92 4.4, 108 5.5, 122 9',
    delay: '1.8s',
  },
  nav: {
    wrapperClass: '-top-[6px] inset-x-3 h-[15px]',
    viewBox: '0 0 360 22',
    path: 'M 4 12 C 18 5.5, 38 2.8, 62 5.4 C 84 7.8, 104 8.5, 126 5 C 148 1.6, 174 2.4, 196 6.2 C 216 9.5, 236 4.2, 262 3.2 C 288 2.2, 314 5, 336 8.8 C 346 10.6, 353 11.4, 356 12.2 C 340 14.4, 322 12.2, 302 15.2 C 280 18.2, 258 13.4, 234 15.4 C 210 17.2, 186 13, 162 15.6 C 138 18, 114 13.4, 90 15.2 C 66 17, 42 13.2, 22 14.4 C 12 15, 7 13.4, 4 12 Z',
    ridgePath: 'M 22 8.8 C 38 4.8, 56 5, 72 7.2 M 136 6.4 C 156 3.5, 176 4.2, 192 7.2 M 248 6.4 C 270 3.8, 294 4.8, 316 8.2',
    delay: '1.1s',
  },
  card: {
    wrapperClass: '-top-[5px] inset-x-2 h-[15px]',
    viewBox: '0 0 320 22',
    path: 'M 4 12 C 18 5.5, 38 3, 60 5.5 C 82 8, 102 4, 128 3.2 C 154 2.4, 178 7.5, 202 6.8 C 226 6, 248 2.8, 274 4.4 C 294 5.6, 308 8.6, 316 12 C 302 14.2, 286 12.2, 266 15 C 244 17.8, 222 13.2, 198 15.2 C 174 17, 150 13, 126 15.4 C 102 17.6, 78 13.4, 54 15 C 32 16.4, 16 13.6, 4 12 Z',
    ridgePath: 'M 20 8.8 C 36 5, 52 5.4, 66 7.4 M 116 6.2 C 134 3.8, 152 4.6, 168 7.2 M 238 6.6 C 258 4.2, 278 5, 294 8.2',
    delay: '2.4s',
  },
};

/**
 * Natural 3D pillowy snow drift resting organically along the top rim of buttons,
 * cards, and bottom navigation bar. Marked with data-snow-surface so falling snowflakes
 * from the main snowfall naturally land and settle onto it.
 */
export function ButtonSnowCap({ variant = 'wide' }) {
  const uid = useId().replace(/:/g, '');
  const capGradId = `snow-cap-grad-${uid}`;
  const shadowGradId = `snow-cap-sh-${uid}`;
  const config = CAP_CONFIG[variant] || CAP_CONFIG.wide;

  return (
    <span
      aria-hidden="true"
      data-snow-surface="true"
      className={`snow-button-cap pointer-events-none absolute z-20 block overflow-visible select-none ${config.wrapperClass}`}
    >
      <svg
        viewBox={config.viewBox}
        preserveAspectRatio="none"
        className="snow-cap-mound h-full w-full overflow-visible"
        style={{ '--snow-cap-delay': config.delay }}
      >
        <defs>
          <linearGradient id={capGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="1" />
            <stop offset="58%" stopColor="#f0f9ff" stopOpacity="0.96" />
            <stop offset="100%" stopColor="#bae6fd" stopOpacity="0.82" />
          </linearGradient>
          <linearGradient id={shadowGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={config.path} fill={`url(#${capGradId})`} />
        <path
          d={config.ridgePath}
          fill="none"
          stroke={`url(#${shadowGradId})`}
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}

/**
 * Soft, plush 3D Santa hat with natural velvet fold and fluffy faux-fur trim
 * curved to sit naturally on the circular profile avatar frame (cx=50, cy=50, r=50).
 */
export function SantaHat({ className = '' }) {
  const uid = useId().replace(/:/g, '');
  const velvetMainId = `santa-velvet-${uid}`;
  const velvetTailId = `santa-tail-${uid}`;
  const furGradId = `santa-fur-${uid}`;
  const pomGradId = `santa-pom-${uid}`;

  return (
    <svg
      aria-hidden="true"
      viewBox="0 -44 126 144"
      fill="none"
      style={{ top: '-44%', left: '0%', width: '126%', height: '144%' }}
      className={`pointer-events-none absolute z-20 overflow-visible drop-shadow-[0_2px_3.5px_rgba(15,23,42,0.34)] select-none ${className}`}
    >
      <defs>
        <radialGradient id={velvetMainId} cx="36%" cy="22%" r="78%">
          <stop offset="0%" stopColor="#f87171" />
          <stop offset="42%" stopColor="#dc2626" />
          <stop offset="82%" stopColor="#b91c1c" />
          <stop offset="100%" stopColor="#7f1d1d" />
        </radialGradient>
        <linearGradient id={velvetTailId} x1="56" y1="-26" x2="98" y2="12" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ef4444" />
          <stop offset="52%" stopColor="#b91c1c" />
          <stop offset="100%" stopColor="#7f1d1d" />
        </linearGradient>
        <linearGradient id={furGradId} x1="50" y1="-6" x2="50" y2="26" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="62%" stopColor="#f8fafc" />
          <stop offset="100%" stopColor="#cbd5e1" />
        </linearGradient>
        <radialGradient id={pomGradId} cx="35%" cy="30%" r="72%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="68%" stopColor="#f1f5f9" />
          <stop offset="100%" stopColor="#cbd5e1" />
        </radialGradient>
      </defs>

      <g transform="rotate(16 50 50)">
        {/* Subtle cast shadow from the fur brim onto the avatar top rim */}
        <path
          d="M 11 23 A 46 46 0 0 1 89 23"
          stroke="rgba(15, 23, 42, 0.24)"
          strokeWidth="4.5"
          strokeLinecap="round"
        />

        {/* Main plush red velvet crown */}
        <path
          d="M 12 16 C 14 -6, 30 -27, 54 -27 C 70 -27, 81 -18, 86 -5 C 79 4, 82 11, 86 15 A 50 50 0 0 0 12 16 Z"
          fill={`url(#${velvetMainId})`}
        />

        {/* Soft fabric fold shadow beneath the drooping tail */}
        <path
          d="M 52 -13 C 64 -15, 76 -9, 82 3 C 75 -1, 65 -4, 54 -4 Z"
          fill="#450a0a"
          opacity="0.28"
        />

        {/* Natural drooping velvet tail curving softly to the right */}
        <path
          d="M 50 -27 C 70 -29, 90 -15, 96 6 C 91 3.5, 85 3.2, 81 6 C 78 -5, 69 -13, 55 -13 C 51 -13, 48 -19, 50 -27 Z"
          fill={`url(#${velvetTailId})`}
        />

        {/* Soft velvety sheen highlight on the upper-left dome */}
        <path
          d="M 21 6 C 25 -10, 38 -21, 54 -22 C 42 -18, 32 -8, 28 5 Z"
          fill="#fecaca"
          opacity="0.32"
        />

        {/* Fluffy multi-puff cotton pom-pom */}
        <g>
          <circle cx="96" cy="7.5" r="7.2" fill={`url(#${pomGradId})`} />
          <circle cx="91.8" cy="5.8" r="4.6" fill={`url(#${pomGradId})`} />
          <circle cx="99.6" cy="5.6" r="4.4" fill={`url(#${pomGradId})`} />
          <circle cx="95.4" cy="11.2" r="4.4" fill={`url(#${pomGradId})`} />
          <circle cx="95.8" cy="3.8" r="4.2" fill="#ffffff" opacity="0.92" />
        </g>

        {/* Fluffy cloud-like faux-fur cuff hugging the avatar's circular arc */}
        <path
          d="M 8 17.5 C 6.8 13.8, 10.5 10.2, 15 10.4 C 19.2 6.2, 26.2 3.8, 32 4.8 C 37.8 1.2, 45.8 0.2, 51.5 2.4 C 57.5 0.4, 65.4 1.6, 70.2 5.4 C 76.2 4.6, 82.8 7.2, 86.2 11.4 C 90.6 11.2, 93.8 14.8, 92.2 18.8 C 90.8 22.4, 86.2 23.6, 82.4 21.4 C 77.6 17.6, 71.2 14.8, 65 13.8 C 59.8 12.2, 54.6 11.6, 50 11.8 C 45.2 11.6, 39.8 12.2, 34.4 13.8 C 28 15, 21.8 17.8, 17 21.4 C 13.2 23.6, 9 21.8, 8 17.5 Z"
          fill={`url(#${furGradId})`}
        />

        {/* Delicate fluffy fur highlight puffs */}
        <path
          d="M 19 11 C 28 6.4, 39 4.5, 50 4.6 C 61 4.7, 72 6.6, 81 11.2"
          stroke="#ffffff"
          strokeWidth="2.4"
          strokeLinecap="round"
          opacity="0.82"
        />
      </g>
    </svg>
  );
}

/**
 * 3D Dental-themed festive header decoration:
 * Snowman (qorbola) holding a toothbrush, alpine skis (chang'i),
 * and 3D New Year gifts with a sparkling tooth emblem — positioned cleanly
 * in the open gap to the left of the right-side header buttons.
 */
export function HeaderWinterScene() {
  const uid = useId().replace(/:/g, '');
  const snow3dId = `hdr-snow3d-${uid}`;
  const ledgeGradId = `hdr-ledge-${uid}`;
  const toothGradId = `hdr-tooth-${uid}`;
  const redBoxFrontId = `hdr-redf-${uid}`;
  const redBoxSideId = `hdr-reds-${uid}`;
  const greenBoxFrontId = `hdr-grnf-${uid}`;
  const greenBoxSideId = `hdr-grns-${uid}`;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden select-none"
    >
      <div className="relative mx-auto h-full max-w-md">
        {/* Crisp pure-white snow ledge along bottom border of header */}
        <svg
          viewBox="0 0 420 12"
          preserveAspectRatio="none"
          className="absolute inset-x-0 bottom-0 h-[8px] w-full"
        >
          <defs>
            <linearGradient id={ledgeGradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="1" />
              <stop offset="68%" stopColor="#f8fafc" stopOpacity="0.98" />
              <stop offset="100%" stopColor="#e0f2fe" stopOpacity="0.94" />
            </linearGradient>
          </defs>
          <path
            d="M 0 12 L 0 8.2 C 28 3.4, 62 9, 98 6.2 C 138 2.8, 178 8.5, 224 5.5 C 268 2.6, 314 8.5, 360 5 C 386 3, 405 5.6, 420 7.6 L 420 12 Z"
            fill={`url(#${ledgeGradId})`}
          />
        </svg>

        {/* Positioned left of the Theme/Language/Refresh buttons so nothing overlaps */}
        <svg
          viewBox="0 0 124 48"
          fill="none"
          className="absolute right-[184px] bottom-[1px] h-[35px] w-auto opacity-98 drop-shadow-[0_2px_4px_rgba(15,23,42,0.22)] sm:right-[194px] sm:h-[39px]"
        >
          <defs>
            <radialGradient id={snow3dId} cx="32%" cy="28%" r="72%">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="56%" stopColor="#eff6ff" />
              <stop offset="86%" stopColor="#bfdbfe" />
              <stop offset="100%" stopColor="#93c5fd" />
            </radialGradient>
            <radialGradient id={toothGradId} cx="35%" cy="25%" r="75%">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="65%" stopColor="#f0f9ff" />
              <stop offset="100%" stopColor="#bae6fd" />
            </radialGradient>
            <linearGradient id={redBoxFrontId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f87171" />
              <stop offset="100%" stopColor="#dc2626" />
            </linearGradient>
            <linearGradient id={redBoxSideId} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#b91c1c" />
              <stop offset="100%" stopColor="#7f1d1d" />
            </linearGradient>
            <linearGradient id={greenBoxFrontId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#34d399" />
              <stop offset="100%" stopColor="#059669" />
            </linearGradient>
            <linearGradient id={greenBoxSideId} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#047857" />
              <stop offset="100%" stopColor="#065f46" />
            </linearGradient>
          </defs>

          {/* Ground contact shadows for 3D depth */}
          <ellipse cx="22" cy="44.2" rx="11" ry="2.2" fill="#0f172a" opacity="0.18" />
          <ellipse cx="56" cy="44.4" rx="13" ry="2.5" fill="#0f172a" opacity="0.22" />
          <ellipse cx="96" cy="44.4" rx="18" ry="2.4" fill="#0f172a" opacity="0.2" />

          {/* === 3D ALPINE SKIS (Chang'i) === */}
          <g transform="translate(5, 5)">
            <path
              d="M 8 38 L 19 6.5 C 20 4, 22.4 3, 24.4 4"
              stroke="#0284c7"
              strokeWidth="3.3"
              strokeLinecap="round"
            />
            <path d="M 10.2 31.5 L 17.8 10.5" stroke="#e0f2fe" strokeWidth="1" strokeLinecap="round" />
            <path
              d="M 14 39 L 25 7.5 C 26 5, 28.4 4, 30.4 5"
              stroke="#ef4444"
              strokeWidth="3.3"
              strokeLinecap="round"
            />
            <path d="M 16.2 32.5 L 23.8 11.5" stroke="#fee2e2" strokeWidth="1" strokeLinecap="round" />
            {/* Ski pole */}
            <line x1="4.5" y1="38.5" x2="13" y2="12" stroke="#94a3b8" strokeWidth="1.2" strokeLinecap="round" />
            <circle cx="6.2" cy="33.2" r="2" stroke="#38bdf8" strokeWidth="1" fill="none" />
          </g>

          {/* === 3D DENTAL SNOWMAN (Qorbola + tish cho'tkasi) === */}
          <g transform="translate(34, 3)">
            {/* Left arm */}
            <path d="M 13 24 L 5 18.5 M 8 20.5 L 6.2 16" stroke="#78350f" strokeWidth="1.4" strokeLinecap="round" />
            {/* Right arm holding a dental toothbrush */}
            <path d="M 31 24 L 38 19.5" stroke="#78350f" strokeWidth="1.4" strokeLinecap="round" />
            {/* Cute mint-sky toothbrush */}
            <line x1="35.5" y1="24.5" x2="43.5" y2="10.5" stroke="#38bdf8" strokeWidth="2.1" strokeLinecap="round" />
            <line x1="36.2" y1="23.2" x2="41.5" y2="14" stroke="#e0f2fe" strokeWidth="0.7" strokeLinecap="round" />
            <rect x="41.2" y="8.2" width="3.8" height="4.4" rx="1.1" transform="rotate(30 41.2 8.2)" fill="#ffffff" />
            {/* Tiny toothpaste sparkle */}
            <path d="M 45.2 8.2 L 45.8 6.4 L 46.4 8.2 L 48.2 8.8 L 46.4 9.4 L 45.8 11.2 L 45.2 9.4 L 43.4 8.8 Z" fill="#fef08a" />

            {/* 3D Snowballs with specular highlights */}
            <circle cx="22" cy="33.5" r="10.2" fill={`url(#${snow3dId})`} />
            <ellipse cx="18.5" cy="30" rx="3" ry="1.8" transform="rotate(-25 18.5 30)" fill="#ffffff" opacity="0.7" />
            <circle cx="22" cy="22.2" r="7.4" fill={`url(#${snow3dId})`} />
            <ellipse cx="19.5" cy="19.8" rx="2.1" ry="1.3" transform="rotate(-25 19.5 19.8)" fill="#ffffff" opacity="0.75" />
            <circle cx="22" cy="13" r="5.6" fill={`url(#${snow3dId})`} />
            <ellipse cx="20" cy="11" rx="1.6" ry="1" transform="rotate(-25 20 11)" fill="#ffffff" opacity="0.8" />

            {/* Buttons */}
            <circle cx="22" cy="21" r="1.1" fill="#1e293b" />
            <circle cx="22" cy="25" r="1.1" fill="#1e293b" />
            <circle cx="22" cy="32" r="1.1" fill="#1e293b" />

            {/* Dental clinic sky-blue + white scarf */}
            <path d="M 16.5 17.6 Q 22 19.8 27.5 17.6" stroke="#0284c7" strokeWidth="2.9" strokeLinecap="round" />
            <path d="M 25.4 18.3 L 27.6 24.6" stroke="#38bdf8" strokeWidth="2.5" strokeLinecap="round" />

            {/* Eyes, smile & 3D carrot nose */}
            <circle cx="20.1" cy="12.1" r="0.95" fill="#0f172a" />
            <circle cx="23.9" cy="12.1" r="0.95" fill="#0f172a" />
            <path d="M 22 13.4 L 27.6 14.2 L 22 15.1 Z" fill="#f97316" />

            {/* Cute winter beanie */}
            <path d="M 16.2 9.4 C 17 4.2, 27 4.2, 27.8 9.4 Z" fill="#dc2626" />
            <rect x="15.4" y="8.4" width="13.2" height="2.4" rx="1.2" fill="#ffffff" />
            <circle cx="22" cy="4.2" r="1.9" fill="#ffffff" />
          </g>

          {/* === 3D NEW YEAR GIFTS + SPARKLING TOOTH EMBLEM === */}
          <g transform="translate(80, 15)">
            {/* Back-right 3D Emerald Gift */}
            <polygon points="18,9 30,9 30,27 18,27" fill={`url(#${greenBoxFrontId})`} />
            <polygon points="30,9 36,6.5 36,24.5 30,27" fill={`url(#${greenBoxSideId})`} />
            <polygon points="18,9 24,6.5 36,6.5 30,9" fill="#6ee7b7" />
            {/* Ribbon */}
            <polygon points="22.8,9 25.4,9 25.4,27 22.8,27" fill="#fef08a" />
            <polygon points="22.8,9 28.8,6.5 31.4,6.5 25.4,9" fill="#fde047" />
            <path d="M 27 7 C 24 3, 21.5 5, 25.2 7.2 M 27 7 C 30 3, 32.5 5, 28.8 7.2" stroke="#facc15" strokeWidth="1.4" strokeLinecap="round" fill="none" />

            {/* Front-left 3D Festive Red Gift */}
            <polygon points="2,14 17,14 17,28 2,28" fill={`url(#${redBoxFrontId})`} />
            <polygon points="17,14 23,11.5 23,25.5 17,28" fill={`url(#${redBoxSideId})`} />
            <polygon points="2,14 8,11.5 23,11.5 17,14" fill="#fca5a5" />
            {/* Gold Ribbon */}
            <polygon points="8.2,14 11,14 11,28 8.2,28" fill="#fde047" />
            <polygon points="8.2,14 14.2,11.5 17,11.5 11,14" fill="#fef08a" />
            <path d="M 12.6 12 C 9.2 8, 6.8 10, 10.6 12.2 M 12.6 12 C 16 8, 18.4 10, 14.6 12.2" stroke="#facc15" strokeWidth="1.5" strokeLinecap="round" fill="none" />

            {/* Cute 3D pearly tooth charm resting on the front of the gifts */}
            <path
              d="M 27.5 18.5 C 25.2 18.5, 24.4 20.5, 25.1 23 C 25.6 25, 26.2 28.2, 27.6 28.2 C 28.6 28.2, 28.9 25.8, 29.8 25.8 C 30.7 25.8, 31 28.2, 32 28.2 C 33.4 28.2, 34 25, 34.5 23 C 35.2 20.5, 34.4 18.5, 32.1 18.5 C 31 18.5, 30.3 19.2, 29.8 19.2 C 29.3 19.2, 28.6 18.5, 27.5 18.5 Z"
              fill={`url(#${toothGradId})`}
              stroke="#7dd3fc"
              strokeWidth="0.7"
            />
            <ellipse cx="27.4" cy="20.6" rx="1.1" ry="0.65" transform="rotate(-20 27.4 20.6)" fill="#ffffff" />
            {/* Tooth sparkle */}
            <path d="M 34.2 17 L 34.7 15.4 L 35.2 17 L 36.8 17.5 L 35.2 18 L 34.7 19.6 L 34.2 18 L 32.6 17.5 Z" fill="#fef08a" />
          </g>
        </svg>
      </div>
    </div>
  );
}

export default SnowEffect;
