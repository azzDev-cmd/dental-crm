import React, { useEffect, useRef, useState } from 'react';
import { ButtonSnowCap } from './SnowEffect';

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

  return (
    <div
      className={`pointer-events-none fixed inset-x-0 bottom-0 z-40 px-4 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] transition-[transform,opacity] duration-200 ${
        isKeyboardOpen ? 'translate-y-24 opacity-0' : 'translate-y-0 opacity-100'
      }`}
    >
      <nav
        className={`app-bottom-nav relative mx-auto max-w-md rounded-3xl border border-white/90 bg-white/86 px-2 py-1.5 shadow-[0_10px_30px_rgb(13_148_136/12%)] backdrop-blur-2xl transition-colors duration-200 dark:border-teal-300/16 dark:bg-[#091a24]/88 dark:shadow-[0_14px_38px_rgb(0,0,0,0.68)] ${
          isKeyboardOpen ? 'pointer-events-none' : 'pointer-events-auto'
        }`}
      >
        <ButtonSnowCap variant="nav" />
        <div className="relative flex w-full items-center">
          <div
            aria-hidden="true"
            className="liquid-tab-indicator pointer-events-none absolute inset-y-0 left-0 px-0.5"
            style={{
              width: `${100 / tabCount}%`,
              transform: `translate3d(${activeIndex * 100}%, 0, 0)`,
            }}
          >
            <span
              ref={dropletCoreRef}
              className="liquid-droplet-core block h-full w-full rounded-2xl border border-sky-300/55 bg-gradient-to-b from-sky-400/22 via-sky-500/15 to-sky-500/22 dark:border-sky-300/30 dark:from-sky-400/24 dark:via-sky-500/16 dark:to-sky-400/24"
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
                className={`relative z-10 flex min-h-[44px] min-w-0 flex-1 items-center justify-center rounded-2xl py-2.5 transition-[color,transform] duration-300 ease-out active:scale-90 ${
                  isActive
                    ? 'scale-105 text-sky-600 dark:text-sky-300'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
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
