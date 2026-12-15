import React, { useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';

/**
 * Animated Save button with smooth Click -> Load -> Done morph transitions:
 * - Idle: icon + label with tactile press feedback
 * - Loading: subtle shimmer + spinning loader + loadingLabel
 * - Done: emerald morph + spring pop + animated SVG checkmark draw + doneLabel
 */
export default function SaveActionButton({
  type = 'submit',
  onClick,
  disabled = false,
  isLoading = false,
  hasError = false,
  label,
  loadingLabel,
  doneLabel,
  icon = null,
  prefix = null,
  className = '',
  spinnerClassName = 'h-4 w-4',
}) {
  const [showDone, setShowDone] = useState(false);
  const wasLoadingRef = useRef(isLoading);

  useEffect(() => {
    const wasLoading = wasLoadingRef.current;
    wasLoadingRef.current = isLoading;

    if (isLoading) {
      return undefined;
    }

    if (wasLoading && !hasError) {
      let resetTimer = 0;
      const startTimer = window.setTimeout(() => {
        setShowDone(true);
        try {
          window.Telegram?.WebApp?.HapticFeedback?.notificationOccurred?.('success');
        } catch {
          // ignore haptic errors
        }
        resetTimer = window.setTimeout(() => {
          setShowDone(false);
        }, 1150);
      }, 0);

      return () => {
        window.clearTimeout(startTimer);
        window.clearTimeout(resetTimer);
      };
    }

    return undefined;
  }, [isLoading, hasError]);

  const handleClick = (event) => {
    if (!disabled && !isLoading) {
      try {
        window.Telegram?.WebApp?.HapticFeedback?.impactOccurred?.('light');
      } catch {
        // ignore haptic errors
      }
    }
    onClick?.(event);
  };

  const state = isLoading ? 'loading' : showDone ? 'done' : 'idle';

  return (
    <button
      type={type}
      onClick={handleClick}
      disabled={disabled || isLoading}
      data-save-state={state}
      className={`${className} transition-all duration-300 active:scale-[0.97] ${
        state === 'done'
          ? 'save-btn-done-pop !border-emerald-400/50 !bg-emerald-500 !text-white !shadow-emerald-500/30 dark:!bg-emerald-500'
          : ''
      }`}
    >
      {prefix}
      {state === 'loading' && (
        <span
          aria-hidden="true"
          className="save-btn-shimmer pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
        />
      )}
      <span
        key={state}
        className="save-btn-stage-in relative z-10 inline-flex items-center justify-center gap-2"
      >
        {state === 'loading' ? (
          <>
            <RefreshCw className={`${spinnerClassName} animate-spin text-current`} />
            <span>{loadingLabel}</span>
          </>
        ) : state === 'done' ? (
          <>
            <svg
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
              className={`${spinnerClassName} shrink-0`}
            >
              <path
                d="M5 12.5 L9.8 17.2 L19 7.5"
                stroke="currentColor"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="save-check-path"
              />
            </svg>
            <span>{doneLabel}</span>
          </>
        ) : (
          <>
            {icon}
            <span>{label}</span>
          </>
        )}
      </span>
    </button>
  );
}
