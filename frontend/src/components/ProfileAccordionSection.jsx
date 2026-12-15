import React, { useEffect, useRef } from 'react';
import { ChevronDown } from 'lucide-react';
import { scheduleScrollExpandedIntoView } from '../utils/scrollIntoViewSmart';

/**
 * Collapsible Apple Liquid Glass accordion card for Dentist Profile sections.
 * Uses CSS grid-template-rows (0fr -> 1fr) + spring opacity/slide for buttery-smooth open/close.
 */
export default function ProfileAccordionSection({
  title,
  subtitle,
  icon,
  iconTone = 'sky',
  badge = null,
  isOpen,
  onToggle,
  children,
}) {
  const sectionRef = useRef(null);

  useEffect(() => {
    if (!isOpen || !sectionRef.current) return undefined;
    return scheduleScrollExpandedIntoView(sectionRef.current, [160, 380]);
  }, [isOpen]);

  const toneClasses = {
    sky: 'bg-sky-500/12 text-sky-600 dark:bg-sky-400/16 dark:text-sky-300',
    emerald: 'bg-emerald-500/12 text-emerald-600 dark:bg-emerald-400/16 dark:text-emerald-300',
    indigo: 'bg-indigo-500/12 text-indigo-600 dark:bg-indigo-400/16 dark:text-indigo-300',
    slate: 'bg-slate-500/12 text-slate-600 dark:bg-slate-400/16 dark:text-slate-300',
  };

  const handleClick = () => {
    try {
      window.Telegram?.WebApp?.HapticFeedback?.impactOccurred?.('light');
    } catch {
      // ignore haptic errors
    }
    onToggle?.();
  };

  return (
    <div ref={sectionRef} className="glass-card mb-3 overflow-hidden rounded-3xl">
      <button
        type="button"
        onClick={handleClick}
        aria-expanded={isOpen}
        className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-white/40 active:bg-white/60 dark:hover:bg-white/5 dark:active:bg-white/10"
      >
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <span
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl ${
              toneClasses[iconTone] || toneClasses.sky
            }`}
          >
            {icon}
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-[15px] font-bold leading-snug text-slate-900 dark:text-white">
              {title}
            </h3>
            {subtitle && (
              <p className="mt-0.5 truncate text-xs text-slate-600 dark:text-slate-300">
                {subtitle}
              </p>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {badge && (
            <span className="rounded-full border border-sky-200/70 bg-sky-500/10 px-2.5 py-0.5 text-xs font-semibold text-sky-700 dark:border-sky-400/20 dark:bg-sky-400/15 dark:text-sky-300">
              {badge}
            </span>
          )}
          <ChevronDown
            className={`h-4.5 w-4.5 text-slate-500 transition-transform duration-350 ease-[cubic-bezier(0.34,1.56,0.64,1)] dark:text-slate-400 ${
              isOpen ? 'rotate-180 text-sky-600 dark:text-sky-400' : 'rotate-0'
            }`}
          />
        </div>
      </button>

      <div
        className={`profile-accordion-grid ${isOpen ? 'profile-accordion-open' : ''}`}
        aria-hidden={!isOpen}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="profile-accordion-body border-t border-slate-200/75 px-4 pb-4 pt-3.5 dark:border-white/10">
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
