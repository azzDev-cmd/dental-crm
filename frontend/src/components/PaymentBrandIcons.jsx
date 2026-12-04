import React, { useId } from 'react';

/**
 * Compact Click payment system brand emblem (blue ring + center dot).
 */
export function ClickBrandIcon({ className = 'h-4 w-4' }) {
  const gradId = useId().replace(/:/g, '');
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`click-bg-${gradId}`} x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#00C2FF" />
          <stop offset="100%" stopColor="#0073FF" />
        </linearGradient>
      </defs>
      <rect x="1.5" y="1.5" width="21" height="21" rx="6.5" fill={`url(#click-bg-${gradId})`} />
      <path
        d="M15.4 8.6A5.2 5.2 0 1 0 15.4 15.4"
        stroke="#FFFFFF"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <circle cx="15.8" cy="12" r="2" fill="#FFFFFF" />
    </svg>
  );
}

/**
 * Compact Payme payment system brand emblem (turquoise badge + geometric P mark).
 */
export function PaymeBrandIcon({ className = 'h-4 w-4' }) {
  const gradId = useId().replace(/:/g, '');
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`payme-bg-${gradId}`} x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38E0D2" />
          <stop offset="100%" stopColor="#00B4B4" />
        </linearGradient>
      </defs>
      <rect x="1.5" y="1.5" width="21" height="21" rx="6.5" fill={`url(#payme-bg-${gradId})`} />
      <path
        d="M8.5 17.5V6.8H13.1C15.15 6.8 16.5 7.98 16.5 9.85C16.5 11.72 15.15 12.9 13.1 12.9H10.9V17.5H8.5ZM10.9 10.85H12.9C13.72 10.85 14.18 10.45 14.18 9.85C14.18 9.25 13.72 8.85 12.9 8.85H10.9V10.85Z"
        fill="#FFFFFF"
      />
    </svg>
  );
}
