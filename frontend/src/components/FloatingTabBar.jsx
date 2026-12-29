import React, { useEffect, useRef, useState } from 'react';

const isTextEntryElement = (el) => {
  if (!el || !el.tagName) return false;
  const tag = el.tagName.toUpperCase();
  if (tag === 'TEXTAREA') return true;
  if (tag === 'INPUT') {
    const type = (el.getAttribute('type') || 'text').toLowerCase();
    return !['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'range', 'color'].includes(type);
  }
  return false;
};

/**
 * iOS 26 / Telegram-style Liquid Glass Floating Tab Bar:
 * - Icon + crisp label on every tab inside a translucent Liquid Glass capsule
 * - Supports both tapping and horizontal finger scrubbing/dragging:
 *   the refractive Liquid Glass lens magnifies and glides smoothly under your finger,
 *   ticking with haptic feedback across tabs and springing cleanly into place on release.
 */
export default function FloatingTabBar({ items, activeId, onChange }) {
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);
  const [dragState, setDragState] = useState({
    active: false,
    xPercent: 0,
    hoverIndex: null,
  });

  const trackRef = useRef(null);
  const pointerIdRef = useRef(null);
  const startXRef = useRef(0);
  const hasDraggedRef = useRef(false);
  const lastHapticIndexRef = useRef(-1);

  const tabCount = Math.max(1, items.length);
  const activeIndex = Math.max(
    0,
    items.findIndex((item) => item.id === activeId)
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return undefined;
    let blurTimer = 0;

    const isMobileViewport = () =>
      window.innerWidth <= 640 || window.matchMedia?.('(pointer: coarse)').matches;

    const setKeyboardState = (open) => {
      setIsKeyboardOpen(open);
      document.documentElement.classList.toggle('keyboard-open', open);
    };

    const handleFocusIn = (event) => {
      window.clearTimeout(blurTimer);
      if (isMobileViewport() && isTextEntryElement(event.target)) {
        setKeyboardState(true);
      }
    };

    const handleFocusOut = () => {
      window.clearTimeout(blurTimer);
      blurTimer = window.setTimeout(() => {
        if (!isTextEntryElement(document.activeElement)) {
          setKeyboardState(false);
        }
      }, 120);
    };

    document.addEventListener('focusin', handleFocusIn);
    document.addEventListener('focusout', handleFocusOut);
    return () => {
      window.clearTimeout(blurTimer);
      document.removeEventListener('focusin', handleFocusIn);
      document.removeEventListener('focusout', handleFocusOut);
      document.documentElement.classList.remove('keyboard-open');
    };
  }, []);

  const triggerHaptic = (kind = 'selection') => {
    try {
      const haptic = window.Telegram?.WebApp?.HapticFeedback;
      if (!haptic) return;
      if (kind === 'selection') haptic.selectionChanged?.();
      else haptic.impactOccurred?.('light');
    } catch {
      // ignore haptic errors
    }
  };

  const computeDragMetrics = (clientX) => {
    const trackEl = trackRef.current;
    if (!trackEl) return null;
    const rect = trackEl.getBoundingClientRect();
    if (rect.width <= 0) return null;
    const slotW = rect.width / tabCount;
    const relX = clientX - rect.left;
    const clampedLeft = Math.max(0, Math.min(rect.width - slotW, relX - slotW / 2));
    const xPercent = (clampedLeft / slotW) * 100;
    const hoverIndex = Math.max(
      0,
      Math.min(tabCount - 1, Math.floor((relX / rect.width) * tabCount))
    );
    return { xPercent, hoverIndex };
  };

  const handlePointerDown = (event) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    const metrics = computeDragMetrics(event.clientX);
    if (!metrics) return;
    pointerIdRef.current = event.pointerId;
    startXRef.current = event.clientX;
    hasDraggedRef.current = false;
    lastHapticIndexRef.current = metrics.hoverIndex;

    try {
      trackRef.current?.setPointerCapture?.(event.pointerId);
    } catch {
      // ignore capture errors
    }

    setDragState({
      active: true,
      xPercent: activeIndex * 100,
      hoverIndex: activeIndex,
    });
  };

  const handlePointerMove = (event) => {
    if (pointerIdRef.current !== event.pointerId) return;
    const metrics = computeDragMetrics(event.clientX);
    if (!metrics) return;

    if (Math.abs(event.clientX - startXRef.current) > 5) {
      hasDraggedRef.current = true;
    }

    if (hasDraggedRef.current) {
      if (metrics.hoverIndex !== lastHapticIndexRef.current) {
        lastHapticIndexRef.current = metrics.hoverIndex;
        triggerHaptic('selection');
      }
      setDragState({
        active: true,
        xPercent: metrics.xPercent,
        hoverIndex: metrics.hoverIndex,
      });
    }
  };

  const finishPointerInteraction = (event, cancelled = false) => {
    if (pointerIdRef.current !== event.pointerId) return;
    pointerIdRef.current = null;
    try {
      trackRef.current?.releasePointerCapture?.(event.pointerId);
    } catch {
      // ignore release errors
    }

    const metrics = computeDragMetrics(event.clientX);
    const targetIndex =
      !cancelled && metrics
        ? metrics.hoverIndex
        : dragState.hoverIndex ?? activeIndex;

    setDragState({ active: false, xPercent: 0, hoverIndex: null });

    if (!cancelled && items[targetIndex] && items[targetIndex].id !== activeId) {
      triggerHaptic('impact');
      onChange(items[targetIndex].id);
    }
  };

  const isDragging = dragState.active && hasDraggedRef.current;
  const visualIndex = isDragging && dragState.hoverIndex !== null ? dragState.hoverIndex : activeIndex;
  const lensTranslatePercent = isDragging ? dragState.xPercent : activeIndex * 100;

  return (
    <div
      className={`pointer-events-none fixed inset-x-0 bottom-0 z-40 px-4 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] transition-[transform,opacity] duration-200 ${
        isKeyboardOpen ? 'translate-y-24 opacity-0' : 'translate-y-0 opacity-100'
      }`}
    >
      <nav
        aria-label="Navigation"
        className={`app-bottom-nav liquid-glass-nav relative mx-auto w-full max-w-[404px] rounded-full p-1.5 select-none ${
          isKeyboardOpen ? 'pointer-events-none' : 'pointer-events-auto'
        }`}
      >
        <div
          ref={trackRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={(e) => finishPointerInteraction(e, false)}
          onPointerCancel={(e) => finishPointerInteraction(e, true)}
          style={{ touchAction: 'none' }}
          className="relative flex w-full items-center"
        >
          {/* Draggable iOS 26 Liquid Glass Lens Pill */}
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-y-0 left-0 will-change-transform ${
              isDragging
                ? 'transition-none'
                : 'transition-transform duration-350 ease-[cubic-bezier(0.32,1.25,0.56,1)]'
            }`}
            style={{
              width: `${100 / tabCount}%`,
              transform: `translate3d(${lensTranslatePercent}%, 0, 0)`,
            }}
          >
            <span
              className={`liquid-glass-lens block h-full w-full rounded-full transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                isDragging ? 'liquid-glass-lens-dragging scale-[1.12]' : 'scale-100'
              }`}
            />
          </div>

          {items.map((item, idx) => {
            const isHighlighted = idx === visualIndex;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  // Keyboard / assistive click fallback (pointer interactions handled by track)
                  if (item.id !== activeId) {
                    triggerHaptic('impact');
                    onChange(item.id);
                  }
                }}
                aria-label={item.label}
                title={item.label}
                aria-current={item.id === activeId ? 'page' : undefined}
                className={`relative z-10 flex h-[50px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-full px-1 transition-[color,transform] duration-200 ${
                  isHighlighted
                    ? 'text-sky-600 dark:text-sky-300'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                } ${isDragging && isHighlighted ? 'scale-105' : 'scale-100'}`}
              >
                <span className="relative inline-flex items-center justify-center [&>svg]:h-[21px] [&>svg]:w-[21px]">
                  {item.icon}
                  {Number(item.badge) > 0 && (
                    <span
                      aria-hidden="true"
                      className="absolute -right-2 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold leading-none text-white ring-2 ring-white/90 dark:ring-[#0c1e28]"
                    >
                      {item.badge > 9 ? '9+' : item.badge}
                    </span>
                  )}
                </span>
                <span className="max-w-full truncate text-[10px] font-semibold leading-tight tracking-tight">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
