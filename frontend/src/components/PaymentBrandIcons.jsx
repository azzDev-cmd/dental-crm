import React, { useId } from 'react';

/**
 * Click payment brand logo (blue ring emblem + "click" wordmark) on a crisp light pill.
 */
export function ClickBrandLogo({ className = 'h-7 w-auto' }) {
  const gradId = useId().replace(/:/g, '');
  return (
    <span className="inline-flex items-center justify-center rounded-xl bg-white px-2.5 py-1 shadow-xs ring-1 ring-slate-200/80 dark:ring-white/20">
      <svg
        viewBox="0 0 88 26"
        fill="none"
        className={className}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`click-ring-${gradId}`} x1="2" y1="3" x2="22" y2="23" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#00C4FF" />
            <stop offset="100%" stopColor="#0073FF" />
          </linearGradient>
        </defs>
        <path
          d="M17.2 7.8A6.5 6.5 0 1 0 17.2 18.2"
          stroke={`url(#click-ring-${gradId})`}
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <circle cx="17.8" cy="13" r="2.3" fill={`url(#click-ring-${gradId})`} />
        <text
          x="25"
          y="18.2"
          fill="#0F172A"
          fontSize="16.5"
          fontWeight="800"
          fontFamily="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
          letterSpacing="-0.5"
        >
          click
        </text>
      </svg>
    </span>
  );
}

/**
 * Payme payment brand logo ("Pay" + turquoise "me" pill) on a crisp light pill.
 */
export function PaymeBrandLogo({ className = 'h-7 w-auto' }) {
  const gradId = useId().replace(/:/g, '');
  return (
    <span className="inline-flex items-center justify-center rounded-xl bg-white px-2.5 py-1 shadow-xs ring-1 ring-slate-200/80 dark:ring-white/20">
      <svg
        viewBox="0 0 92 26"
        fill="none"
        className={className}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`payme-pill-${gradId}`} x1="48" y1="4" x2="88" y2="22" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#2EE5D8" />
            <stop offset="100%" stopColor="#00B8BA" />
          </linearGradient>
        </defs>
        <text
          x="4"
          y="18"
          fill="#0F172A"
          fontSize="16"
          fontWeight="800"
          fontFamily="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
          letterSpacing="-0.4"
        >
          Pay
        </text>
        <rect x="40" y="3.5" width="46" height="19" rx="6" fill={`url(#payme-pill-${gradId})`} />
        <text
          x="63"
          y="17.5"
          textAnchor="middle"
          fill="#FFFFFF"
          fontSize="14.5"
          fontWeight="800"
          fontFamily="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
          letterSpacing="-0.2"
        >
          me
        </text>
      </svg>
    </span>
  );
}
