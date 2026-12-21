import React, { useEffect, useState } from 'react';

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
 * Floating Glass Tab Bar where inactive tabs show icon-only and the active tab
 * smoothly expands into an elevated pill revealing its label.
 */
export default function FloatingTabBar({ items, activeId, onChange }) {
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);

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
        <div className="relative flex w-full items-center justify-between">
          {items.map((item) => {
            const isActive = item.id === activeId;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChange(item.id)}
                aria-label={item.label}
                title={item.label}
                aria-current={isActive ? 'page' : undefined}
                className={`relative flex h-12 flex-none items-center justify-center rounded-full transition-[background-color,box-shadow,color,padding] duration-300 ease-[cubic-bezier(0.25,1,0.5,1)] [&>svg]:h-[21px] [&>svg]:w-[21px] [&>svg]:shrink-0 [&>svg]:transition-transform [&>svg]:duration-200 active:[&>svg]:scale-90 ${
                  isActive
                    ? 'bg-white px-3.5 text-sky-600 shadow-[0_4px_16px_rgb(13_148_136/14%)] ring-1 ring-teal-100/70 dark:bg-[#112e3b] dark:text-sky-300 dark:shadow-[0_4px_16px_rgb(0,0,0,0.45)] dark:ring-sky-400/25'
                    : 'bg-transparent px-3 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {item.icon}
                <span
                  className={`grid overflow-hidden transition-[grid-template-columns,margin] duration-300 ease-[cubic-bezier(0.25,1,0.5,1)] ${
                    isActive ? 'ml-2 grid-cols-[1fr]' : 'ml-0 grid-cols-[0fr]'
                  }`}
                >
                  <span
                    className={`min-w-0 max-w-[120px] truncate whitespace-nowrap text-[13px] font-bold tracking-tight transition-[opacity,transform] ${
                      isActive
                        ? 'translate-x-0 scale-100 opacity-100 duration-200 delay-75 ease-out'
                        : '-translate-x-1 scale-95 opacity-0 duration-100 ease-in'
                    }`}
                  >
                    {item.label}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
