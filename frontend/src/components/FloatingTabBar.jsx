import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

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
 * Floating Glass Tab Bar with a smoothly gliding elevated pill and whole-word label fade-in
 * (no horizontal letter-by-letter clipping).
 */
export default function FloatingTabBar({ items, activeId, onChange }) {
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);
  const [pillStyle, setPillStyle] = useState({ left: 0, width: 0, ready: false });
  const rowRef = useRef(null);
  const buttonRefs = useRef(new Map());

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

  useLayoutEffect(() => {
    const updatePill = () => {
      const activeEl = buttonRefs.current.get(activeId);
      if (!activeEl) return;
      setPillStyle({
        left: activeEl.offsetLeft,
        width: activeEl.offsetWidth,
        ready: true,
      });
    };

    updatePill();
    window.addEventListener('resize', updatePill);
    return () => window.removeEventListener('resize', updatePill);
  }, [activeId, items]);

  return (
    <div
      className={`pointer-events-none fixed inset-x-0 bottom-0 z-40 px-5 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] transition-[transform,opacity] duration-200 ${
        isKeyboardOpen ? 'translate-y-24 opacity-0' : 'translate-y-0 opacity-100'
      }`}
    >
      <nav
        className={`app-bottom-nav relative mx-auto w-full max-w-[388px] rounded-full border border-white/90 bg-white/78 p-1.5 shadow-[0_10px_30px_rgb(13_148_136/14%)] backdrop-blur-2xl transition-colors duration-200 dark:border-teal-300/16 dark:bg-[#091c26]/88 dark:shadow-[0_14px_38px_rgb(0,0,0,0.68)] ${
          isKeyboardOpen ? 'pointer-events-none' : 'pointer-events-auto'
        }`}
      >
        <div ref={rowRef} className="relative flex w-full items-center justify-between">
          {pillStyle.ready && (
            <span
              aria-hidden="true"
              style={{
                transform: `translate3d(${pillStyle.left}px, 0, 0)`,
                width: `${pillStyle.width}px`,
              }}
              className="pointer-events-none absolute inset-y-0 left-0 rounded-full bg-white shadow-[0_4px_16px_rgb(13_148_136/14%)] ring-1 ring-teal-100/70 transition-[transform,width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] dark:bg-[#112e3b] dark:shadow-[0_4px_16px_rgb(0,0,0,0.45)] dark:ring-sky-400/25"
            />
          )}

          {items.map((item) => {
            const isActive = item.id === activeId;
            return (
              <button
                key={item.id}
                ref={(node) => {
                  if (node) buttonRefs.current.set(item.id, node);
                  else buttonRefs.current.delete(item.id);
                }}
                type="button"
                onClick={() => onChange(item.id)}
                aria-label={item.label}
                title={item.label}
                aria-current={isActive ? 'page' : undefined}
                className={`relative z-10 flex h-12 flex-none items-center justify-center rounded-full transition-colors duration-200 [&>svg]:h-[21px] [&>svg]:w-[21px] [&>svg]:shrink-0 [&>svg]:transition-transform [&>svg]:duration-200 active:[&>svg]:scale-90 ${
                  isActive
                    ? 'px-3.5 text-sky-600 dark:text-sky-300'
                    : 'px-3 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                <span className="relative inline-flex items-center justify-center [&>svg]:h-[21px] [&>svg]:w-[21px]">
                  {item.icon}
                  {Number(item.badge) > 0 && (
                    <span
                      aria-hidden="true"
                      className="absolute -right-1.5 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white ring-2 ring-white dark:ring-[#091c26]"
                    >
                      {item.badge > 9 ? '9+' : item.badge}
                    </span>
                  )}
                </span>
                {isActive && (
                  <span className="nav-tab-label-in ml-2 max-w-[112px] truncate whitespace-nowrap text-[13px] font-bold tracking-tight">
                    {item.label}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
