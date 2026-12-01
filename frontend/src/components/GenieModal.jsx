import React, { useEffect, useId, useLayoutEffect, useRef } from 'react';

const modalStack = [];

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function applyGenieCssVars(dialogEl, dialogRect, originRect) {
  if (!dialogEl || !dialogRect || dialogRect.width === 0 || dialogRect.height === 0) return;

  let dx = 0;
  let dy = 110;
  let scaleX = 0.25;

  if (originRect) {
    const cx = originRect.left + originRect.width / 2;
    const cy = originRect.top + originRect.height / 2;
    const dialogCx = dialogRect.left + dialogRect.width / 2;
    const dialogCy = dialogRect.top + dialogRect.height / 2;

    dx = Math.round((cx - dialogCx) * 100) / 100;
    dy = Math.round((cy - dialogCy) * 100) / 100;
    scaleX = clamp(originRect.width / dialogRect.width, 0.14, 0.58);
  }

  const isTriggerAbove = dy < -16;
  const horizontalBias = clamp(50 + (dx / dialogRect.width) * 26, 32, 68);
  const narrowHalf = clamp((scaleX * 100) * 0.72, 14, 28);
  const narrowLeft = clamp(horizontalBias - narrowHalf, 8, 66).toFixed(1);
  const narrowRight = clamp(horizontalBias + narrowHalf, 34, 92).toFixed(1);

  const midHalf = 34;
  const midLeft = clamp(horizontalBias - midHalf, 8, 55).toFixed(1);
  const midRight = clamp(horizontalBias + midHalf, 45, 92).toFixed(1);

  const skewSign = dx > 20 ? -1 : dx < -20 ? 1 : -1;
  const skewEnd = `${(isTriggerAbove ? -skewSign : skewSign) * 4}deg`;
  const skewMid = `${(isTriggerAbove ? -skewSign : skewSign) * 2}deg`;
  const tilt = isTriggerAbove ? '10deg' : '-10deg';

  dialogEl.style.setProperty('--genie-x', `${dx}px`);
  dialogEl.style.setProperty('--genie-y', `${dy}px`);
  dialogEl.style.setProperty('--genie-scale-x', scaleX.toFixed(3));
  dialogEl.style.setProperty('--genie-skew-end', skewEnd);
  dialogEl.style.setProperty('--genie-skew-mid', skewMid);
  dialogEl.style.setProperty('--genie-tilt', tilt);

  if (isTriggerAbove) {
    // Trigger is above the dialog: top edge funnels first into the trigger
    dialogEl.style.setProperty('--genie-pinch-tl', `${narrowLeft}%`);
    dialogEl.style.setProperty('--genie-pinch-tr', `${narrowRight}%`);
    dialogEl.style.setProperty('--genie-pinch-bl', '2%');
    dialogEl.style.setProperty('--genie-pinch-br', '98%');

    dialogEl.style.setProperty('--genie-neck-tl', `${narrowLeft}%`);
    dialogEl.style.setProperty('--genie-neck-tr', `${narrowRight}%`);
    dialogEl.style.setProperty('--genie-neck-bl', `${midLeft}%`);
    dialogEl.style.setProperty('--genie-neck-br', `${midRight}%`);

    dialogEl.style.setProperty('--genie-start-tl', `${narrowLeft}%`);
    dialogEl.style.setProperty('--genie-start-tr', `${narrowRight}%`);
    dialogEl.style.setProperty('--genie-start-bl', `${clamp(horizontalBias - narrowHalf * 0.9, 10, 68).toFixed(1)}%`);
    dialogEl.style.setProperty('--genie-start-br', `${clamp(horizontalBias + narrowHalf * 0.9, 32, 90).toFixed(1)}%`);
  } else {
    // Trigger is below or aligned with the dialog: bottom edge funnels first toward the trigger
    dialogEl.style.setProperty('--genie-pinch-tl', '2%');
    dialogEl.style.setProperty('--genie-pinch-tr', '98%');
    dialogEl.style.setProperty('--genie-pinch-bl', `${narrowLeft}%`);
    dialogEl.style.setProperty('--genie-pinch-br', `${narrowRight}%`);

    dialogEl.style.setProperty('--genie-neck-tl', `${midLeft}%`);
    dialogEl.style.setProperty('--genie-neck-tr', `${midRight}%`);
    dialogEl.style.setProperty('--genie-neck-bl', `${narrowLeft}%`);
    dialogEl.style.setProperty('--genie-neck-br', `${narrowRight}%`);

    dialogEl.style.setProperty('--genie-start-tl', `${clamp(horizontalBias - narrowHalf * 0.9, 10, 68).toFixed(1)}%`);
    dialogEl.style.setProperty('--genie-start-tr', `${clamp(horizontalBias + narrowHalf * 0.9, 32, 90).toFixed(1)}%`);
    dialogEl.style.setProperty('--genie-start-bl', `${narrowLeft}%`);
    dialogEl.style.setProperty('--genie-start-br', `${narrowRight}%`);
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
      clearOpeningClasses();
    };

    dialogEl.addEventListener('animationend', handleAnimEnd);
    const fallbackTimer = window.setTimeout(clearOpeningClasses, 430);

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
      finishClose();
    };

    dialogEl.addEventListener('animationend', handleAnimEnd);
    const fallbackTimer = window.setTimeout(finishClose, 360);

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
