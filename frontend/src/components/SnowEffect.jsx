import React, { useId } from 'react';

const SNOW_FLAKES = [
  { id: 1, left: '4%', size: 6, drift: '18px', sway: '-10px', duration: '13s', delay: '-3s', opacity: 0.78 },
  { id: 2, left: '9%', size: 4, drift: '-14px', sway: '8px', duration: '17s', delay: '-11s', opacity: 0.58 },
  { id: 3, left: '14%', size: 8, drift: '22px', sway: '-12px', duration: '14.5s', delay: '-6s', opacity: 0.85 },
  { id: 4, left: '19%', size: 5, drift: '-18px', sway: '10px', duration: '19s', delay: '-14s', opacity: 0.62 },
  { id: 5, left: '24%', size: 7, drift: '14px', sway: '-9px', duration: '12.5s', delay: '-1.5s', opacity: 0.8 },
  { id: 6, left: '29%', size: 4, drift: '12px', sway: '-6px', duration: '18s', delay: '-9s', opacity: 0.55 },
  { id: 7, left: '34%', size: 9, drift: '-20px', sway: '11px', duration: '15.5s', delay: '-4.5s', opacity: 0.86 },
  { id: 8, left: '39%', size: 5, drift: '16px', sway: '-8px', duration: '16.5s', delay: '-12s', opacity: 0.66 },
  { id: 9, left: '44%', size: 6, drift: '-12px', sway: '9px', duration: '13.5s', delay: '-7.5s', opacity: 0.74 },
  { id: 10, left: '49%', size: 4, drift: '15px', sway: '-7px', duration: '20s', delay: '-2s', opacity: 0.54 },
  { id: 11, left: '54%', size: 8, drift: '-22px', sway: '12px', duration: '14s', delay: '-10s', opacity: 0.82 },
  { id: 12, left: '59%', size: 5, drift: '14px', sway: '-8px', duration: '17.5s', delay: '-5s', opacity: 0.64 },
  { id: 13, left: '64%', size: 7, drift: '-16px', sway: '10px', duration: '12.8s', delay: '-13s', opacity: 0.78 },
  { id: 14, left: '69%', size: 4, drift: '10px', sway: '-6px', duration: '19.5s', delay: '-8s', opacity: 0.56 },
  { id: 15, left: '74%', size: 9, drift: '20px', sway: '-11px', duration: '15s', delay: '-3.5s', opacity: 0.88 },
  { id: 16, left: '79%', size: 5, drift: '-15px', sway: '8px', duration: '16.8s', delay: '-15s', opacity: 0.65 },
  { id: 17, left: '84%', size: 6, drift: '18px', sway: '-9px', duration: '13.8s', delay: '-6.5s', opacity: 0.76 },
  { id: 18, left: '89%', size: 4, drift: '-14px', sway: '7px', duration: '18.5s', delay: '-11.5s', opacity: 0.58 },
  { id: 19, left: '94%', size: 7, drift: '-18px', sway: '10px', duration: '14.2s', delay: '-4s', opacity: 0.82 },
  { id: 20, left: '12%', size: 5, drift: '13px', sway: '-7px', duration: '21s', delay: '-16s', opacity: 0.6 },
  { id: 21, left: '27%', size: 6, drift: '-16px', sway: '9px', duration: '15.8s', delay: '-8.5s', opacity: 0.72 },
  { id: 22, left: '47%', size: 7, drift: '19px', sway: '-10px', duration: '13.2s', delay: '-9.5s', opacity: 0.76 },
  { id: 23, left: '62%', size: 5, drift: '-12px', sway: '7px', duration: '18.2s', delay: '-1.8s', opacity: 0.62 },
  { id: 24, left: '77%', size: 6, drift: '15px', sway: '-8px', duration: '14.8s', delay: '-12.5s', opacity: 0.74 },
  { id: 25, left: '91%', size: 5, drift: '-16px', sway: '9px', duration: '17.2s', delay: '-7s', opacity: 0.64 },
  { id: 26, left: '7%', size: 7, drift: '14px', sway: '-8px', duration: '16s', delay: '-14.5s', opacity: 0.75 },
];

/**
 * Lightweight background winter snowfall layer rendered safely behind UI controls.
 */
export function SnowEffect() {
  return (
    <div
      aria-hidden="true"
      className="snow-backdrop pointer-events-none fixed inset-0 z-[1] overflow-hidden select-none"
    >
      {SNOW_FLAKES.map((flake) => (
        <span
          key={flake.id}
          className="snow-flake"
          style={{
            left: flake.left,
            width: `${flake.size}px`,
            height: `${flake.size}px`,
            '--snow-drift': flake.drift,
            '--snow-sway': flake.sway,
            '--snow-duration': flake.duration,
            '--snow-delay': flake.delay,
            '--snow-opacity': flake.opacity,
          }}
        />
      ))}
    </div>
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
