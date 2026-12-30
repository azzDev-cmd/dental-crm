import React, { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Check, ChevronDown, Moon, MoreHorizontal, RefreshCw, Sun } from 'lucide-react';
import { SantaHat } from './SnowEffect';
import { languageNames, supportedLanguages } from '../translations';
import { getInitials } from '../utils/imageUtils';

export function DoctorAvatar({ name, avatar, className = 'h-14 w-14 text-base', showSantaHat = true }) {
  return (
    <div className="relative inline-flex shrink-0">
      <div className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-full font-bold select-none ${className}`}>
        {avatar ? (
          <img
            src={avatar}
            alt={name}
            className="h-full w-full object-cover"
          />
        ) : (
          <span>{getInitials(name)}</span>
        )}
      </div>
      {showSantaHat && <SantaHat />}
    </div>
  );
}

const DROPDOWN_MENU_CLASS =
  'absolute right-0 z-50 mt-1.5 w-40 space-y-1 rounded-2xl border border-teal-100/85 bg-white/92 p-1.5 shadow-2xl backdrop-blur-2xl dark:border-teal-300/18 dark:bg-[#0b1c25]/96';
const DROPDOWN_ITEM_BASE_CLASS =
  'flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition-colors';
const DROPDOWN_ITEM_ACTIVE_CLASS =
  'bg-sky-500/15 font-semibold text-sky-700 dark:bg-sky-400/15 dark:text-sky-300';
const DROPDOWN_ITEM_INACTIVE_CLASS =
  'text-slate-700 hover:bg-white/70 dark:text-slate-200 dark:hover:bg-white/10';

export function LanguageDropdown({ language, onChange, t }) {
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef(null);
  const languageCodes = { uz: 'UZ', ru: 'RU', en: 'EN' };

  useEffect(() => {
    const handlePointerDown = (event) => {
      if (!menuRef.current?.contains(event.target)) setIsOpen(false);
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setIsOpen(false);
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        onClick={() => setIsOpen((open) => !open)}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-label={t('chooseLanguage')}
        className="flex items-center gap-1.5 rounded-2xl border border-white/70 bg-white/55 px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-sm shadow-sky-950/5 backdrop-blur-md transition-colors hover:bg-white/80 dark:border-white/15 dark:bg-slate-800/75 dark:text-slate-200 dark:hover:bg-slate-700/80"
      >
        <span aria-hidden="true">🌐</span>
        {languageCodes[language]}
        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
      </button>
      {isOpen && (
        <div
          role="menu"
          aria-label={t('chooseLanguage')}
          className={DROPDOWN_MENU_CLASS}
        >
          {supportedLanguages.map((lang) => (
            <button
              key={lang}
              type="button"
              role="menuitemradio"
              aria-checked={language === lang}
              onClick={() => {
                onChange(lang);
                setIsOpen(false);
              }}
              className={`${DROPDOWN_ITEM_BASE_CLASS} ${
                language === lang ? DROPDOWN_ITEM_ACTIVE_CLASS : DROPDOWN_ITEM_INACTIVE_CLASS
              }`}
            >
              <span className="flex-1 truncate">{languageNames[lang]}</span>
              {language === lang && <Check className="h-3.5 w-3.5 shrink-0" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function ThemeDropdown({ theme, onChange, t }) {
  const switchRef = useRef(null);
  const [systemDark, setSystemDark] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (event) => setSystemDark(event.matches);
    if (mediaQuery.addEventListener) {
      mediaQuery.addEventListener('change', handleChange);
      return () => mediaQuery.removeEventListener('change', handleChange);
    }
    mediaQuery.addListener(handleChange);
    return () => mediaQuery.removeListener(handleChange);
  }, []);

  const isDark = theme === 'dark' || (theme === 'system' && systemDark);

  const handleToggle = () => {
    const nextTheme = isDark ? 'light' : 'dark';
    try {
      window.Telegram?.WebApp?.HapticFeedback?.impactOccurred?.('light');
    } catch {
      // ignore haptic errors
    }

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;

    if (
      typeof document === 'undefined' ||
      typeof document.startViewTransition !== 'function' ||
      prefersReducedMotion
    ) {
      onChange(nextTheme);
      return;
    }

    const rect = switchRef.current?.getBoundingClientRect();
    const x = rect ? rect.left + rect.width / 2 : window.innerWidth - 96;
    const y = rect ? rect.top + rect.height / 2 : 36;
    const endRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y)
    );

    const transition = document.startViewTransition(() => {
      flushSync(() => {
        document.documentElement.classList.toggle('dark', nextTheme === 'dark');
        onChange(nextTheme);
      });
    });

    transition.ready
      .then(() => {
        document.documentElement.animate(
          {
            clipPath: [
              `circle(0px at ${x}px ${y}px)`,
              `circle(${endRadius}px at ${x}px ${y}px)`,
            ],
          },
          {
            duration: 500,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            pseudoElement: '::view-transition-new(root)',
          }
        );
      })
      .catch(() => {
        // Fallback if view transition animation is interrupted
      });
  };

  return (
    <button
      ref={switchRef}
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={t('theme')}
      title={t(isDark ? 'themeDark' : 'themeLight')}
      onClick={handleToggle}
      className={`relative inline-flex h-8 w-[54px] shrink-0 cursor-pointer items-center rounded-full border p-0.5 shadow-inner backdrop-blur-md transition-colors duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
        isDark
          ? 'border-teal-300/20 bg-gradient-to-r from-[#0a222d] to-[#11313f]'
          : 'border-white/80 bg-gradient-to-r from-sky-300/80 to-amber-200/85'
      }`}
    >
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute left-2 flex items-center gap-0.5 transition-opacity duration-300 ${
          isDark ? 'opacity-90' : 'opacity-0'
        }`}
      >
        <span className="h-1 w-1 rounded-full bg-sky-200" />
        <span className="mt-2 h-0.5 w-0.5 rounded-full bg-amber-200" />
      </span>
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute right-2 flex items-center gap-0.5 transition-opacity duration-300 ${
          isDark ? 'opacity-0' : 'opacity-90'
        }`}
      >
        <span className="h-1.5 w-2.5 rounded-full bg-white/85" />
      </span>
      <span
        aria-hidden="true"
        className={`relative flex h-6.5 w-6.5 items-center justify-center rounded-full shadow-md transition-transform duration-350 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
          isDark
            ? 'translate-x-[22px] bg-slate-900 ring-1 ring-sky-300/35'
            : 'translate-x-0 bg-white ring-1 ring-amber-200/60'
        }`}
      >
        <Sun
          className={`absolute h-3.5 w-3.5 text-amber-500 transition-all duration-300 ${
            isDark ? 'rotate-90 scale-0 opacity-0' : 'rotate-0 scale-100 opacity-100'
          }`}
        />
        <Moon
          className={`absolute h-3.5 w-3.5 text-sky-300 transition-all duration-300 ${
            isDark ? 'rotate-0 scale-100 opacity-100' : '-rotate-90 scale-0 opacity-0'
          }`}
        />
      </span>
    </button>
  );
}

const APPOINTMENT_ACTION_TONES = {
  emerald:
    'text-emerald-700 hover:bg-emerald-500/12 dark:text-emerald-300 dark:hover:bg-emerald-400/15',
  sky:
    'text-sky-700 hover:bg-sky-500/12 dark:text-sky-300 dark:hover:bg-sky-400/15',
  amber:
    'text-amber-700 hover:bg-amber-500/12 dark:text-amber-300 dark:hover:bg-amber-400/15',
  rose:
    'text-rose-700 hover:bg-rose-500/12 dark:text-rose-300 dark:hover:bg-rose-400/15',
};

export function AppointmentActionsMenu({
  isOpen,
  onToggle,
  onClose,
  label,
  actions,
  isBusy,
}) {
  const containerRef = useRef(null);
  const buttonRef = useRef(null);
  const [openUpward, setOpenUpward] = useState(false);

  useEffect(() => {
    if (!isOpen) return undefined;

    const handlePointerDown = (event) => {
      if (!containerRef.current?.contains(event.target)) {
        onClose();
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  const handleTriggerClick = () => {
    if (!isOpen && buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect();
      const estimatedMenuHeight = Math.min(actions.length * 42 + 24, 260);
      const bottomSafeInset = 88;
      const spaceBelow = window.innerHeight - rect.bottom - bottomSafeInset;
      const spaceAbove = rect.top - 72;
      setOpenUpward(spaceBelow < estimatedMenuHeight && spaceAbove > spaceBelow);
    }
    onToggle();
  };

  return (
    <div ref={containerRef} onClick={(e) => e.stopPropagation()} className="relative shrink-0">
      <button
        ref={buttonRef}
        type="button"
        onClick={handleTriggerClick}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        className={`inline-flex items-center gap-1.5 rounded-2xl border px-3 py-1.5 text-xs font-semibold transition-all duration-200 active:scale-95 ${
          isOpen
            ? 'border-sky-300/90 bg-sky-500/15 text-sky-700 shadow-sm shadow-sky-950/10 dark:border-sky-400/35 dark:bg-sky-400/20 dark:text-sky-200'
            : 'border-white/80 bg-white/70 text-slate-700 shadow-sm shadow-sky-950/5 backdrop-blur-md hover:bg-white/90 dark:border-white/15 dark:bg-white/10 dark:text-slate-100 dark:hover:bg-white/15'
        }`}
      >
        {isBusy ? (
          <RefreshCw className="h-3.5 w-3.5 animate-spin text-sky-600 dark:text-sky-300" />
        ) : (
          <MoreHorizontal className="h-3.5 w-3.5 text-sky-600 dark:text-sky-300" />
        )}
        <span>{label}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 opacity-75 transition-transform duration-200 ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      <div
        role="menu"
        aria-label={label}
        aria-hidden={!isOpen}
        className={`glass-popover absolute right-0 z-40 min-w-[196px] max-w-[calc(100vw-3rem)] rounded-2xl p-1.5 transition-all duration-200 ease-out ${
          openUpward ? 'bottom-full mb-2 origin-bottom-right' : 'top-full mt-2 origin-top-right'
        } ${
          isOpen
            ? 'pointer-events-auto translate-y-0 scale-100 opacity-100'
            : `pointer-events-none scale-95 opacity-0 ${
                openUpward ? 'translate-y-1.5' : '-translate-y-1.5'
              }`
        }`}
      >
        <div className="space-y-0.5">
          {actions.map((action) => {
            const IconComponent = action.loading ? RefreshCw : action.Icon;
            const toneClass = APPOINTMENT_ACTION_TONES[action.tone] || APPOINTMENT_ACTION_TONES.sky;
            return (
              <React.Fragment key={action.id}>
                {action.dividerBefore && (
                  <div className="my-1 border-t border-slate-200/90 dark:border-slate-700/80" />
                )}
                <button
                  type="button"
                  role="menuitem"
                  tabIndex={isOpen ? 0 : -1}
                  disabled={action.disabled}
                  title={action.title}
                  onClick={(event) => {
                    if (action.disabled) return;
                    action.onClick(event);
                    onClose();
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50 ${toneClass}`}
                >
                  <IconComponent
                    className={`h-3.5 w-3.5 shrink-0 ${action.loading ? 'animate-spin' : ''}`}
                  />
                  <span className="min-w-0 flex-1 truncate">{action.label}</span>
                </button>
              </React.Fragment>
            );
          })}
        </div>
      </div>
    </div>
  );
}
