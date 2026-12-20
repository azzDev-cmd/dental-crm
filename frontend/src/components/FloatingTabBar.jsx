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
 * Icon-only Floating Glass Tab Bar with a sliding liquid-droplet capsule indicator.
 */
export default function FloatingTabBar({ items, activeId, onChange }) {
  const activeIndex = Math.max(
    0,
    items.findIndex((item) => item.id === activeId)
  );
  const prevIndexRef = useRef(activeIndex);
  const dropletCoreRef = useRef(null);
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

  useEffect(() => {
    const prevIndex = prevIndexRef.current;
    prevIndexRef.current = activeIndex;
    if (prevIndex === activeIndex) return undefined;

    const el = dropletCoreRef.current;
    if (!el) return undefined;

    const distance = Math.abs(activeIndex - prevIndex);
    const stretch = distance >= 3 ? '1.3' : distance === 2 ? '1.22' : '1.15';
    el.style.setProperty('--droplet-stretch', stretch);
    el.classList.remove('liquid-droplet-flowing');
    void el.offsetWidth;
    el.classList.add('liquid-droplet-flowing');

    const timer = window.setTimeout(() => {
      el.classList.remove('liquid-droplet-flowing');
    }, 380);

    return () => window.clearTimeout(timer);
  }, [activeIndex]);

  const tabCount = Math.max(1, items.length);
  const pillMaxWidth = tabCount <= 3 ? 'max-w-[244px]' : 'max-w-[300px]';

  return (
    <div
      className={`pointer-events-none fixed inset-x-0 bottom-0 z-40 px-6 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] transition-[transform,opacity] duration-200 ${
        isKeyboardOpen ? 'translate-y-24 opacity-0' : 'translate-y-0 opacity-100'
      }`}
    >
      <nav
        className={`app-bottom-nav relative mx-auto w-full ${pillMaxWidth} rounded-full border border-white/90 bg-white/88 p-1.5 shadow-[0_10px_30px_rgb(13_148_136/14%)] backdrop-blur-2xl transition-colors duration-200 dark:border-teal-300/16 dark:bg-[#091c26]/90 dark:shadow-[0_14px_38px_rgb(0,0,0,0.68)] ${
          isKeyboardOpen ? 'pointer-events-none' : 'pointer-events-auto'
        }`}
      >
        <div className="relative flex w-full items-center">
          <div
            aria-hidden="true"
            className="liquid-tab-indicator pointer-events-none absolute inset-y-0 left-0 flex items-center justify-center"
            style={{
              width: `${100 / tabCount}%`,
              transform: `translate3d(${activeIndex * 100}%, 0, 0)`,
            }}
          >
            <span
              ref={dropletCoreRef}
              className="liquid-droplet-core block h-11 w-11 rounded-full bg-linear-to-b from-teal-500 via-teal-600 to-cyan-600 shadow-md shadow-teal-600/30 dark:from-sky-500 dark:via-teal-500 dark:to-cyan-600 dark:shadow-teal-950/50"
            />
          </div>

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
                className={`relative z-10 flex h-11 min-w-0 flex-1 items-center justify-center rounded-full transition-[color,transform] duration-300 ease-out active:scale-90 [&>svg]:h-[21px] [&>svg]:w-[21px] ${
                  isActive
                    ? 'text-white'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {item.icon}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
