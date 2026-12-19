import React, { useEffect, useId, useLayoutEffect, useRef } from 'react';

const modalStack = [];

/**
 * Liquid Glass dialog wrapper with smooth dropdown-style enter/exit transitions
 * (opacity + gentle scale & vertical slide) synchronized with the backdrop.
 */
export default function Modal({
  isOpen,
  isClosing = false,
  canClose = true,
  onRequestClose,
  onCloseComplete,
  zIndexClass = 'z-50',
  backdropClassName = 'items-center p-4',
  dialogClassName = '',
  openAnimationClass = 'modal-surface-enter',
  ariaLabelledBy,
  children,
}) {
  const instanceId = useId();
  const backdropRef = useRef(null);
  const dialogRef = useRef(null);
  const closeFinishedRef = useRef(false);
  const onRequestCloseRef = useRef(onRequestClose);
  const onCloseCompleteRef = useRef(onCloseComplete);

  useEffect(() => {
    onRequestCloseRef.current = onRequestClose;
  }, [onRequestClose]);

  useEffect(() => {
    onCloseCompleteRef.current = onCloseComplete;
  }, [onCloseComplete]);

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return undefined;
    const backdropEl = backdropRef.current;
    const vv = window.visualViewport;
    if (!backdropEl || !vv) return undefined;

    const syncViewport = () => {
      backdropEl.style.top = `${Math.max(0, Math.round(vv.offsetTop))}px`;
      backdropEl.style.height = `${Math.round(vv.height)}px`;
      backdropEl.style.bottom = 'auto';
    };

    syncViewport();
    vv.addEventListener('resize', syncViewport);
    vv.addEventListener('scroll', syncViewport);
    return () => {
      vv.removeEventListener('resize', syncViewport);
      vv.removeEventListener('scroll', syncViewport);
      backdropEl.style.top = '';
      backdropEl.style.height = '';
      backdropEl.style.bottom = '';
    };
  }, [isOpen]);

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

  useLayoutEffect(() => {
    if (!isOpen || !isClosing) {
      closeFinishedRef.current = false;
      return undefined;
    }

    const backdropEl = backdropRef.current;
    const dialogEl = dialogRef.current;
    if (!dialogEl) {
      onCloseCompleteRef.current?.();
      return undefined;
    }

    const finishClose = () => {
      if (closeFinishedRef.current) return;
      closeFinishedRef.current = true;
      // Keep opacity locked at 0 until React unmounts so there is zero 1-frame flash.
      dialogEl.style.opacity = '0';
      if (backdropEl) {
        backdropEl.style.opacity = '0';
      }
      onCloseCompleteRef.current?.();
    };

    const handleAnimEnd = (event) => {
      if (event.target !== dialogEl) return;
      if (event.animationName !== 'modalSurfaceOut' && event.animationName !== 'modalBackdropFadeOut') return;
      finishClose();
    };

    dialogEl.addEventListener('animationend', handleAnimEnd);
    const fallbackTimer = window.setTimeout(finishClose, 220);

    return () => {
      dialogEl.removeEventListener('animationend', handleAnimEnd);
      window.clearTimeout(fallbackTimer);
    };
  }, [isOpen, isClosing]);

  if (!isOpen) return null;

  return (
    <div
      ref={backdropRef}
      className={`modal-backdrop-shell fixed inset-0 ${zIndexClass} flex justify-center bg-slate-950/25 backdrop-blur-md ${backdropClassName} ${
        isClosing ? 'modal-backdrop-exit pointer-events-none' : 'modal-backdrop-enter'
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
        className={`glass-modal box-border max-h-full w-full overflow-x-hidden overflow-y-auto scroll-pt-4 scroll-pb-6 shadow-2xl ${
          isClosing ? 'modal-surface-exit' : openAnimationClass
        } ${dialogClassName}`}
        onClick={(event) => event.stopPropagation()}
      >
        {children}
      </section>
    </div>
  );
}
