import React, { useEffect, useId, useLayoutEffect, useRef } from 'react';

const modalStack = [];

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function applyGenieCssVars(dialogEl, dialogRect, originRect) {
  if (!dialogEl || !dialogRect || dialogRect.width === 0 || dialogRect.height === 0) return;

  let dx = 0;
  let dy = 100;
  let scaleX = 0.28;
  let scaleY = 0.12;

  if (originRect) {
    const cx = originRect.left + originRect.width / 2;
    const cy = originRect.top + originRect.height / 2;
    const dialogCx = dialogRect.left + dialogRect.width / 2;
    const dialogCy = dialogRect.top + dialogRect.height / 2;

    dx = Math.round((cx - dialogCx) * 100) / 100;
    dy = Math.round((cy - dialogCy) * 100) / 100;
    // Compensate for the 64% centered polygon width (18%..82%) at the collapsed endpoint
    scaleX = clamp((originRect.width / dialogRect.width) / 0.64, 0.14, 0.85);
    scaleY = clamp(originRect.height / dialogRect.height, 0.06, 0.55);
  }

  const isTriggerAbove = dy < -16;
  const horizontalBias = clamp(50 + (dx / dialogRect.width) * 20, 36, 64);
  const funnelHalf = 26;
  const pinchLeft = clamp(horizontalBias - funnelHalf, 12, 54).toFixed(1);
  const pinchRight = clamp(horizontalBias + funnelHalf, 46, 88).toFixed(1);

  dialogEl.style.setProperty('--genie-x', `${dx}px`);
  dialogEl.style.setProperty('--genie-y', `${dy}px`);
  dialogEl.style.setProperty('--genie-scale-x', scaleX.toFixed(3));
  dialogEl.style.setProperty('--genie-scale-y', scaleY.toFixed(3));

  if (isTriggerAbove) {
    dialogEl.style.setProperty('--genie-pinch-tl', `${pinchLeft}%`);
    dialogEl.style.setProperty('--genie-pinch-tr', `${pinchRight}%`);
    dialogEl.style.setProperty('--genie-pinch-bl', '2%');
    dialogEl.style.setProperty('--genie-pinch-br', '98%');
  } else {
    dialogEl.style.setProperty('--genie-pinch-tl', '2%');
    dialogEl.style.setProperty('--genie-pinch-tr', '98%');
    dialogEl.style.setProperty('--genie-pinch-bl', `${pinchLeft}%`);
    dialogEl.style.setProperty('--genie-pinch-br', `${pinchRight}%`);
  }
}

/**
 * Reusable Liquid Glass dialog wrapper with CSS-keyframe macOS Genie
 * open and close funnel animations anchored to the clicked trigger's DOMRect.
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

  // Genie Open: measure modal resting rect, populate --genie-* vars, run CSS genieOpen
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

    dialogEl.classList.remove('genie-modal-opening', 'genie-modal-closing');
    if (backdropEl) {
      backdropEl.classList.remove('genie-backdrop-opening', 'genie-backdrop-closing');
    }

    const dialogRect = dialogEl.getBoundingClientRect();
    applyGenieCssVars(dialogEl, dialogRect, originRect);

    // Force style calculation before adding animation classes so frame 0 reads --genie-*
    void dialogEl.offsetWidth;
    dialogEl.classList.add('genie-modal-opening');
    if (backdropEl) {
      backdropEl.classList.add('genie-backdrop-opening');
    }

    const clearOpeningClasses = () => {
      dialogEl.classList.remove('genie-modal-opening');
      if (backdropEl) {
        backdropEl.classList.remove('genie-backdrop-opening');
      }
    };

    const handleAnimEnd = (event) => {
      if (event.target !== dialogEl) return;
      if (event.animationName !== 'genieOpenTransform' && event.animationName !== 'modalBackdropFadeIn') return;
      clearOpeningClasses();
    };

    dialogEl.addEventListener('animationend', handleAnimEnd);
    const fallbackTimer = window.setTimeout(clearOpeningClasses, 390);

    return () => {
      dialogEl.removeEventListener('animationend', handleAnimEnd);
      window.clearTimeout(fallbackTimer);
    };
  }, [isOpen, isClosing, originRect]);

  // Genie Close: recompute --genie-* vars from resting position and run CSS genieClose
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

    dialogEl.classList.remove('genie-modal-opening', 'genie-modal-closing');
    if (backdropEl) {
      backdropEl.classList.remove('genie-backdrop-opening', 'genie-backdrop-closing');
    }

    const dialogRect = dialogEl.getBoundingClientRect();
    applyGenieCssVars(dialogEl, dialogRect, originRect);

    void dialogEl.offsetWidth;
    dialogEl.classList.add('genie-modal-closing');
    if (backdropEl) {
      backdropEl.classList.add('genie-backdrop-closing');
    }

    const handleAnimEnd = (event) => {
      if (event.target !== dialogEl) return;
      if (event.animationName !== 'genieCloseTransform' && event.animationName !== 'modalBackdropFadeOut') return;
      finishClose();
    };

    dialogEl.addEventListener('animationend', handleAnimEnd);
    const fallbackTimer = window.setTimeout(finishClose, 340);

    return () => {
      dialogEl.removeEventListener('animationend', handleAnimEnd);
      window.clearTimeout(fallbackTimer);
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
