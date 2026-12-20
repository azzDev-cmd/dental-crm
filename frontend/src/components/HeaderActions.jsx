import React, { useEffect, useRef, useState } from 'react';
import { Bell, Check, Globe, SlidersHorizontal } from 'lucide-react';
import { languageNames, supportedLanguages } from '../translations';

const LANGUAGE_CODES = { uz: 'UZ', ru: 'RU', en: 'EN' };

const NOTIFICATION_TONE_DOT = {
  rose: 'bg-rose-500 dark:bg-rose-400',
  amber: 'bg-amber-500 dark:bg-amber-400',
  sky: 'bg-sky-600 dark:bg-sky-400',
  emerald: 'bg-emerald-500 dark:bg-emerald-400',
};

const ICON_BUTTON_BASE =
  'relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full border backdrop-blur-md transition-all duration-200 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500';
const ICON_BUTTON_IDLE =
  'border-white/90 bg-white/92 text-slate-700 shadow-[0_4px_14px_rgb(13_148_136/8%)] hover:border-sky-200 hover:bg-white hover:text-sky-700 dark:border-teal-300/16 dark:bg-[#0d232e]/86 dark:text-slate-200 dark:shadow-[0_4px_14px_rgb(0_0_0/30%)] dark:hover:border-sky-400/35 dark:hover:bg-[#112c38] dark:hover:text-sky-300';
const ICON_BUTTON_ACTIVE =
  'border-sky-400/75 bg-sky-500/12 text-sky-700 shadow-xs shadow-sky-600/10 dark:border-sky-400/45 dark:bg-sky-400/18 dark:text-sky-300';

export default function HeaderActions({
  theme,
  onChangeTheme,
  language,
  onChangeLanguage,
  t,
  ThemeDropdown,
  notifications = [],
}) {
  const [openPanel, setOpenPanel] = useState(null); // null | 'notifications' | 'settings'
  const containerRef = useRef(null);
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

  useEffect(() => {
    if (!openPanel) return undefined;
    const handlePointerDown = (event) => {
      if (!containerRef.current?.contains(event.target)) {
        setOpenPanel(null);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setOpenPanel(null);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openPanel]);

  const isDark = theme === 'dark' || (theme === 'system' && systemDark);
  const hasUrgentNotification = notifications.some((item) => item.tone === 'rose');
  const togglePanel = (panel) => {
    setOpenPanel((current) => (current === panel ? null : panel));
  };

  return (
    <div ref={containerRef} className="relative flex shrink-0 items-center gap-2">
      {/* Notifications button */}
      <button
        type="button"
        onClick={() => togglePanel('notifications')}
        aria-haspopup="dialog"
        aria-expanded={openPanel === 'notifications'}
        aria-label={t('notifications')}
        title={t('notifications')}
        className={`${ICON_BUTTON_BASE} ${
          openPanel === 'notifications' ? ICON_BUTTON_ACTIVE : ICON_BUTTON_IDLE
        }`}
      >
        <Bell className="h-[18px] w-[18px]" strokeWidth={1.9} />
        {notifications.length > 0 && (
          <span
            aria-hidden="true"
            className={`absolute right-2 top-2 h-2 w-2 rounded-full ring-2 ring-white dark:ring-[#0d222c] ${
              hasUrgentNotification ? 'bg-rose-500' : 'bg-sky-600 dark:bg-sky-400'
            }`}
          />
        )}
      </button>

      {/* Settings button (sliders icon matching header design) */}
      <button
        type="button"
        onClick={() => togglePanel('settings')}
        aria-haspopup="dialog"
        aria-expanded={openPanel === 'settings'}
        aria-label={t('settings')}
        title={t('settings')}
        className={`${ICON_BUTTON_BASE} ${
          openPanel === 'settings' ? ICON_BUTTON_ACTIVE : ICON_BUTTON_IDLE
        }`}
      >
        <SlidersHorizontal className="h-[18px] w-[18px]" strokeWidth={1.9} />
      </button>

      {/* Notifications popover */}
      {openPanel === 'notifications' && (
        <div
          role="dialog"
          aria-label={t('notifications')}
          className="glass-popover absolute right-0 top-full z-50 mt-2 w-72 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl p-2.5"
        >
          <div className="mb-2 flex items-center justify-between gap-2 px-1.5 pt-0.5">
            <span className="text-xs font-bold tracking-tight text-slate-800 dark:text-slate-100">
              {t('notifications')}
            </span>
            {notifications.length > 0 && (
              <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-[11px] font-bold text-sky-700 dark:bg-sky-400/18 dark:text-sky-300">
                {notifications.length}
              </span>
            )}
          </div>

          {notifications.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-teal-100/70 bg-sky-50/40 px-4 py-6 text-center dark:border-teal-300/12 dark:bg-white/[0.03]">
              <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-full bg-sky-500/12 text-sky-600 dark:bg-sky-400/15 dark:text-sky-300">
                <Bell className="h-4 w-4" />
              </div>
              <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                {t('noNotifications')}
              </p>
            </div>
          ) : (
            <div className="max-h-72 space-y-1 overflow-y-auto pr-0.5">
              {notifications.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setOpenPanel(null);
                    item.onClick?.();
                  }}
                  className="flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-sky-50/85 active:scale-[0.99] dark:hover:bg-white/8"
                >
                  <span
                    aria-hidden="true"
                    className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                      NOTIFICATION_TONE_DOT[item.tone] || NOTIFICATION_TONE_DOT.sky
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                        {item.title}
                      </p>
                      {item.meta && (
                        <span className="shrink-0 text-[11px] font-medium text-sky-700 dark:text-sky-300">
                          {item.meta}
                        </span>
                      )}
                    </div>
                    {item.subtitle && (
                      <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {item.subtitle}
                      </p>
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Settings popover: Theme + Language */}
      {openPanel === 'settings' && (
        <div
          role="dialog"
          aria-label={t('settings')}
          className="glass-popover absolute right-0 top-full z-50 mt-2 w-64 max-w-[calc(100vw-2rem)] rounded-2xl p-3"
        >
          <div className="mb-2.5 flex items-center justify-between px-0.5">
            <span className="text-xs font-bold tracking-tight text-slate-800 dark:text-slate-100">
              {t('settings')}
            </span>
          </div>

          {/* Theme switcher row */}
          <div className="flex items-center justify-between gap-3 rounded-xl border border-teal-100/80 bg-sky-50/50 px-3 py-2.5 dark:border-teal-300/14 dark:bg-white/[0.04]">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                {t('theme')}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                {t(isDark ? 'themeDark' : 'themeLight')}
              </p>
            </div>
            <ThemeDropdown theme={theme} onChange={onChangeTheme} t={t} />
          </div>

          {/* Language switcher section */}
          <div className="mt-3 border-t border-teal-100/80 pt-3 dark:border-teal-300/14">
            <div className="mb-1.5 flex items-center gap-1.5 px-0.5">
              <Globe className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                {t('language')}
              </span>
            </div>
            <div role="radiogroup" aria-label={t('chooseLanguage')} className="space-y-1">
              {supportedLanguages.map((lang) => {
                const isSelected = language === lang;
                return (
                  <button
                    key={lang}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => {
                      onChangeLanguage(lang);
                      setOpenPanel(null);
                    }}
                    className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition-colors ${
                      isSelected
                        ? 'bg-sky-500/15 font-semibold text-sky-700 ring-1 ring-sky-500/25 dark:bg-sky-400/18 dark:text-sky-300 dark:ring-sky-400/25'
                        : 'text-slate-700 hover:bg-sky-50/80 dark:text-slate-200 dark:hover:bg-white/8'
                    }`}
                  >
                    <span
                      className={`inline-flex h-5 w-7 shrink-0 items-center justify-center rounded-md text-[10px] font-bold ${
                        isSelected
                          ? 'bg-sky-600 text-white dark:bg-sky-400 dark:text-[#04231c]'
                          : 'bg-slate-200/75 text-slate-600 dark:bg-white/10 dark:text-slate-300'
                      }`}
                    >
                      {LANGUAGE_CODES[lang]}
                    </span>
                    <span className="flex-1 truncate">{languageNames[lang]}</span>
                    {isSelected && <Check className="h-3.5 w-3.5 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
