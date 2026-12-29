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
 * Minimalist icon-only iOS 26 / Telegram-style Liquid Glass Floating Tab Bar:
 * - Supports tapping and 2D elastic finger dragging/scrubbing (horizontal + vertical rubber-band pull):
 *   pulling left/right or upward smoothly lifts & stretches the Liquid Glass lens and bar
 *   under your finger with haptic feedback, springing cleanly back into place on release.
 */
export default function FloatingTabBar({ items, activeId, onChange }) {
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);
  const [dragState, setDragState] = useState({
    active: false,
    dragging: false,
    xPercent: 0,
    offsetY: 0,
    stretchX: 1,
    stretchY: 1,
    hoverIndex: null,
  });

  const trackRef = useRef(null);
  const pointerIdRef = useRef(null);
  const startXRef = useRef(0);
  const startYRef = useRef(0);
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

  const computeDragMetrics = (clientX, clientY) => {
    const trackEl = trackRef.current;
    if (!trackEl) return null;
    const rect = trackEl.getBoundingClientRect();
    if (rect.width <= 0) return null;

    const slotW = rect.width / tabCount;
    const relX = clientX - rect.left;
    // Allow subtle elastic rubber-band past left/right edges
    const rawLeft = relX - slotW / 2;
    let elasticLeft = rawLeft;
    if (rawLeft < 0) {
      elasticLeft = Math.tanh(rawLeft / 40) * 10;
    } else if (rawLeft > rect.width - slotW) {
      const overflow = rawLeft - (rect.width - slotW);
      elasticLeft = rect.width - slotW + Math.tanh(overflow / 40) * 10;
    }
    const xPercent = (elasticLeft / slotW) * 100;

    // Vertical rubber-band pull (pulling finger upward/downward stretches & lifts the liquid glass)
    const rawDy = clientY - startYRef.current;
    const offsetY = Math.tanh(rawDy / 52) * 18;
    const absPull = Math.abs(offsetY);
    const stretchY = 1 + (absPull / 18) * 0.14;
    const stretchX = 1 - (absPull / 18) * 0.05;

    const hoverIndex = Math.max(
      0,
      Math.min(tabCount - 1, Math.floor((relX / rect.width) * tabCount))
    );
    return { xPercent, offsetY, stretchX, stretchY, hoverIndex };
  };

  const handlePointerDown = (event) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    startXRef.current = event.clientX;
    startYRef.current = event.clientY;
    const metrics = computeDragMetrics(event.clientX, event.clientY);
    if (!metrics) return;

    pointerIdRef.current = event.pointerId;
    hasDraggedRef.current = false;
    lastHapticIndexRef.current = metrics.hoverIndex;

    try {
      trackRef.current?.setPointerCapture?.(event.pointerId);
    } catch {
      // ignore capture errors
    }

    setDragState({
      active: true,
      dragging: false,
      xPercent: activeIndex * 100,
      offsetY: 0,
      stretchX: 1,
      stretchY: 1,
      hoverIndex: activeIndex,
    });
  };

  const handlePointerMove = (event) => {
    if (pointerIdRef.current !== event.pointerId) return;
    const dx = Math.abs(event.clientX - startXRef.current);
    const dy = Math.abs(event.clientY - startYRef.current);
    if (dx > 4 || dy > 4) {
      hasDraggedRef.current = true;
    }

    if (hasDraggedRef.current) {
      const metrics = computeDragMetrics(event.clientX, event.clientY);
      if (!metrics) return;
      if (metrics.hoverIndex !== lastHapticIndexRef.current) {
        lastHapticIndexRef.current = metrics.hoverIndex;
        triggerHaptic('selection');
      }
      setDragState({
        active: true,
        dragging: true,
        xPercent: metrics.xPercent,
        offsetY: metrics.offsetY,
        stretchX: metrics.stretchX,
        stretchY: metrics.stretchY,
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

    const metrics = computeDragMetrics(event.clientX, event.clientY);
    const targetIndex =
      !cancelled && metrics
        ? metrics.hoverIndex
        : dragState.hoverIndex ?? activeIndex;

    setDragState({
      active: false,
      dragging: false,
      xPercent: 0,
      offsetY: 0,
      stretchX: 1,
      stretchY: 1,
      hoverIndex: null,
    });

    if (!cancelled && items[targetIndex] && items[targetIndex].id !== activeId) {
      triggerHaptic('impact');
      onChange(items[targetIndex].id);
    }
  };

  const isDragging = dragState.active && dragState.dragging;
  const visualIndex = isDragging && dragState.hoverIndex !== null ? dragState.hoverIndex : activeIndex;
  const lensTranslatePercent = isDragging ? dragState.xPercent : activeIndex * 100;
  const lensOffsetY = isDragging ? dragState.offsetY : 0;
  const barOffsetY = isDragging ? dragState.offsetY * 0.28 : 0;
  const barScaleY = isDragging ? 1 + (Math.abs(dragState.offsetY) / 18) * 0.045 : 1;
  const barScaleX = isDragging ? 1 - (Math.abs(dragState.offsetY) / 18) * 0.02 : 1;

  return (
    <div
      className={`pointer-events-none fixed inset-x-0 bottom-0 z-40 px-6 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] transition-[transform,opacity] duration-200 ${
        isKeyboardOpen ? 'translate-y-24 opacity-0' : 'translate-y-0 opacity-100'
      }`}
    >
      <nav
        aria-label="Navigation"
        style={{
          transform: `translate3d(0, ${barOffsetY.toFixed(1)}px, 0) scale(${barScaleX.toFixed(3)}, ${barScaleY.toFixed(3)})`,
        }}
        className={`app-bottom-nav liquid-glass-nav relative mx-auto w-full max-w-[368px] rounded-full p-1.5 select-none will-change-transform ${
          isDragging
            ? 'transition-none'
            : 'transition-transform duration-400 ease-[cubic-bezier(0.32,1.35,0.52,1)]'
        } ${isKeyboardOpen ? 'pointer-events-none' : 'pointer-events-auto'}`}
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
          {/* 2D Elastic Draggable Liquid Glass Lens */}
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-y-0 left-0 will-change-transform ${
              isDragging
                ? 'transition-none'
                : 'transition-transform duration-380 ease-[cubic-bezier(0.32,1.3,0.54,1)]'
            }`}
            style={{
              width: `${100 / tabCount}%`,
              transform: `translate3d(${lensTranslatePercent}%, ${lensOffsetY.toFixed(1)}px, 0)`,
            }}
          >
            <span
              style={
                isDragging
                  ? {
                      transform: `scale(${(1.13 * dragState.stretchX).toFixed(3)}, ${(
                        1.13 * dragState.stretchY
                      ).toFixed(3)})`,
                    }
                  : undefined
              }
              className={`liquid-glass-lens block h-full w-full rounded-full transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                isDragging ? 'liquid-glass-lens-dragging' : 'scale-100'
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
                  if (item.id !== activeId) {
                    triggerHaptic('impact');
                    onChange(item.id);
                  }
                }}
                aria-label={item.label}
                title={item.label}
                aria-current={item.id === activeId ? 'page' : undefined}
                className={`relative z-10 flex h-12 min-w-0 flex-1 items-center justify-center rounded-full transition-[color,transform] duration-200 ${
                  isHighlighted
                    ? 'text-sky-600 dark:text-sky-300'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                } ${isDragging && isHighlighted ? 'scale-110' : 'scale-100'}`}
              >
                <span className="relative inline-flex items-center justify-center [&>svg]:h-[22px] [&>svg]:w-[22px]">
                  {item.icon}
                  {Number(item.badge) > 0 && (
                    <span
                      aria-hidden="true"
                      className="absolute -right-2 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold leading-none text-white ring-2 ring-white/90 dark:ring-[#0c1e28]"
                    >
                      {item.badge > 9 ? '9+' : item.badge}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
