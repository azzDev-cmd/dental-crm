import React, { useEffect, useId, useLayoutEffect, useRef } from 'react';

const modalStack = [];

function computeGenieTransform(dialogRect, originRect) {
  if (!originRect || !dialogRect || dialogRect.width === 0 || dialogRect.height === 0) {
    return {
      dx: 0,
      dy: 110,
      sx: 0.72,
      sy: 0.18,
      skewDeg: -3,
    };
  }

  const originCenterX = originRect.left + originRect.width / 2;
  const originCenterY = originRect.top + originRect.height / 2;
  const dialogCenterX = dialogRect.left + dialogRect.width / 2;
  const dialogCenterY = dialogRect.top + dialogRect.height / 2;

  const dx = Math.round((originCenterX - dialogCenterX) * 100) / 100;
  const dy = Math.round((originCenterY - dialogCenterY) * 100) / 100;
  const sx = Math.min(0.65, Math.max(0.08, originRect.width / dialogRect.width));
  const sy = Math.min(0.45, Math.max(0.06, originRect.height / dialogRect.height));
  const skewDeg = dx > 24 ? -3 : dx < -24 ? 3 : -2;

  return { dx, dy, sx, sy, skewDeg };
}

function prefersReducedMotion() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Reusable Liquid Glass dialog wrapper with FLIP Genie open/close transitions
 * anchored to the clicked trigger button's DOMRect.
 */
export default function GenieModal({
  isOpen,
  isClosing = false,
  originRect = null,
  canClose = true,
  onRequestClose,
  onCloseComplete,
  zIndexClass = 'z-50',
  backdropClassName = 'items-center p-4',
  dialogClassName = '',
  ariaLabelledBy,
  children,
}) {
  const instanceId = useId();
  const backdropRef = useRef(null);
  const dialogRef = useRef(null);
  const hasOpenedRef = useRef(false);
  const closeFinishedRef = useRef(false);
  const onRequestCloseRef = useRef(onRequestClose);
  const onCloseCompleteRef = useRef(onCloseComplete);

  useEffect(() => {
    onRequestCloseRef.current = onRequestClose;
  }, [onRequestClose]);

  useEffect(() => {
    onCloseCompleteRef.current = onCloseComplete;
  }, [onCloseComplete]);

  // Manage topmost Escape-key stack
  useEffect(() => {
    if (!isOpen || isClosing) {
      const idx = modalStack.indexOf(instanceId);
      if (idx !== -1) modalStack.splice(idx, 1);
      return undefined;
    }

    modalStack.push(instanceId);
    const handleKeyDown = (event) => {
      if (event.key !== 'Escape') return;
      if (modalStack[modalStack.length - 1] !== instanceId) return;
      if (!canClose) return;
      event.preventDefault();
      event.stopPropagation();
      onRequestCloseRef.current?.();
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      const idx = modalStack.indexOf(instanceId);
      if (idx !== -1) modalStack.splice(idx, 1);
    };
  }, [isOpen, isClosing, canClose, instanceId]);

  // Open FLIP transition from trigger rect to modal resting position
  useLayoutEffect(() => {
    if (!isOpen) {
      hasOpenedRef.current = false;
      closeFinishedRef.current = false;
      return undefined;
    }

    if (isClosing || hasOpenedRef.current) {
      return undefined;
    }

    hasOpenedRef.current = true;
    closeFinishedRef.current = false;

    const backdropEl = backdropRef.current;
    const dialogEl = dialogRef.current;
    if (!dialogEl) return undefined;

    const reducedMotion = prefersReducedMotion();
    let rafId = 0;
    let cleanupTimer = 0;

    if (backdropEl) {
      backdropEl.style.transition = 'none';
      backdropEl.style.opacity = '0';
    }

    if (reducedMotion) {
      dialogEl.style.transition = 'none';
      dialogEl.style.opacity = '0';
      dialogEl.style.transform = 'none';
      dialogEl.style.filter = 'none';
      void dialogEl.offsetWidth;

      rafId = window.requestAnimationFrame(() => {
        if (backdropEl) {
          backdropEl.style.transition = 'opacity 120ms ease-out';
          backdropEl.style.opacity = '1';
        }
        dialogEl.style.transition = 'opacity 120ms ease-out';
        dialogEl.style.opacity = '1';
      });

      cleanupTimer = window.setTimeout(() => {
        if (backdropEl) {
          backdropEl.style.transition = '';
          backdropEl.style.opacity = '';
        }
        dialogEl.style.transition = '';
        dialogEl.style.opacity = '';
      }, 140);

      return () => {
        window.cancelAnimationFrame(rafId);
        window.clearTimeout(cleanupTimer);
      };
    }

    const dialogRect = dialogEl.getBoundingClientRect();
    const { dx, dy, sx, sy, skewDeg } = computeGenieTransform(dialogRect, originRect);

    dialogEl.style.willChange = 'transform, opacity, filter';
    dialogEl.style.transition = 'none';
    dialogEl.style.transformOrigin = 'center center';
    dialogEl.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${sx}, ${sy}) skewX(${skewDeg}deg)`;
    dialogEl.style.opacity = '0';
    dialogEl.style.filter = 'blur(4px)';
    void dialogEl.offsetWidth;

    rafId = window.requestAnimationFrame(() => {
      if (backdropEl) {
        backdropEl.style.transition = 'opacity 250ms ease-out';
        backdropEl.style.opacity = '1';
      }
      dialogEl.style.transition =
        'transform 350ms cubic-bezier(0.22, 1, 0.36, 1), opacity 230ms ease-out, filter 280ms ease-out';
      dialogEl.style.transform = 'translate3d(0px, 0px, 0px) scale(1, 1) skewX(0deg)';
      dialogEl.style.opacity = '1';
      dialogEl.style.filter = 'blur(0px)';
    });

    cleanupTimer = window.setTimeout(() => {
      if (backdropEl) {
        backdropEl.style.transition = '';
        backdropEl.style.opacity = '';
      }
      dialogEl.style.willChange = '';
      dialogEl.style.transition = '';
      dialogEl.style.transformOrigin = '';
      dialogEl.style.transform = '';
      dialogEl.style.filter = '';
      dialogEl.style.opacity = '';
    }, 370);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(cleanupTimer);
    };
  }, [isOpen, isClosing, originRect]);

  // Reverse FLIP closing transition back toward the original trigger rect
  useLayoutEffect(() => {
    if (!isOpen || !isClosing) return undefined;

    const backdropEl = backdropRef.current;
    const dialogEl = dialogRef.current;
    if (!dialogEl) {
      onCloseCompleteRef.current?.();
      return undefined;
    }

    const finishClose = () => {
      if (closeFinishedRef.current) return;
      closeFinishedRef.current = true;
      onCloseCompleteRef.current?.();
    };

    const reducedMotion = prefersReducedMotion();
    let rafId = 0;
    let finishTimer = 0;

    if (reducedMotion) {
      if (backdropEl) {
        backdropEl.style.transition = 'opacity 120ms ease-in';
        backdropEl.style.opacity = '0';
      }
      dialogEl.style.transition = 'opacity 120ms ease-in';
      dialogEl.style.opacity = '0';
      finishTimer = window.setTimeout(finishClose, 130);
      return () => window.clearTimeout(finishTimer);
    }

    const dialogRect = dialogEl.getBoundingClientRect();
    const { dx, dy, sx, sy, skewDeg } = computeGenieTransform(dialogRect, originRect);

    dialogEl.style.willChange = 'transform, opacity, filter';
    dialogEl.style.transition = 'none';
    dialogEl.style.transformOrigin = 'center center';
    dialogEl.style.transform = 'translate3d(0px, 0px, 0px) scale(1, 1) skewX(0deg)';
    dialogEl.style.opacity = '1';
    dialogEl.style.filter = 'blur(0px)';
    if (backdropEl) {
      backdropEl.style.transition = 'none';
      backdropEl.style.opacity = '1';
    }
    void dialogEl.offsetWidth;

    rafId = window.requestAnimationFrame(() => {
      if (backdropEl) {
        backdropEl.style.transition = 'opacity 240ms ease-in';
        backdropEl.style.opacity = '0';
      }
      dialogEl.style.transition =
        'transform 260ms cubic-bezier(0.4, 0, 0.2, 1), opacity 210ms ease-in, filter 220ms ease-in';
      dialogEl.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${sx}, ${sy}) skewX(${skewDeg}deg)`;
      dialogEl.style.opacity = '0';
      dialogEl.style.filter = 'blur(3px)';
    });

    finishTimer = window.setTimeout(finishClose, 265);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(finishTimer);
    };
  }, [isOpen, isClosing, originRect]);

  if (!isOpen) return null;

  return (
    <div
      ref={backdropRef}
      className={`fixed inset-0 ${zIndexClass} flex justify-center bg-slate-950/25 backdrop-blur-md ${backdropClassName} ${
        isClosing ? 'pointer-events-none' : ''
      }`}
      onClick={() => {
        if (!canClose || isClosing) return;
        onRequestClose?.();
      }}
    >
      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={ariaLabelledBy}
        className={`glass-modal box-border w-full overflow-x-hidden overflow-y-auto scroll-pt-24 scroll-pb-24 border border-slate-200/80 bg-white/85 shadow-2xl backdrop-blur-xl dark:border-white/10 dark:bg-slate-900/80 ${dialogClassName}`}
        onClick={(event) => event.stopPropagation()}
      >
        {children}
      </section>
    </div>
  );
}
