import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Calendar,
  Check,
  Globe,
  Megaphone,
  MessageCircle,
  SlidersHorizontal,
} from 'lucide-react';
import { languageNames, supportedLanguages } from '../translations';

const LANGUAGE_CODES = { uz: 'UZ', ru: 'RU', en: 'EN' };

const NOTIFICATION_ICON_TONE = {
  rose: 'bg-rose-500/14 text-rose-600 dark:bg-rose-400/18 dark:text-rose-300',
  amber: 'bg-amber-500/14 text-amber-600 dark:bg-amber-400/18 dark:text-amber-300',
  sky: 'bg-sky-500/14 text-sky-600 dark:bg-sky-400/18 dark:text-sky-300',
  emerald: 'bg-emerald-500/14 text-emerald-600 dark:bg-emerald-400/18 dark:text-emerald-300',
  indigo: 'bg-indigo-500/14 text-indigo-600 dark:bg-indigo-400/18 dark:text-indigo-300',
};

const ICON_BUTTON_BASE =
  'relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full border backdrop-blur-md transition-all duration-200 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500';
const ICON_BUTTON_IDLE =
  'border-white/90 bg-white/92 text-slate-700 shadow-[0_4px_14px_rgb(13_148_136/8%)] hover:border-sky-200 hover:bg-white hover:text-sky-700 dark:border-teal-300/16 dark:bg-[#0d232e]/86 dark:text-slate-200 dark:shadow-[0_4px_14px_rgb(0_0_0/30%)] dark:hover:border-sky-400/35 dark:hover:bg-[#112c38] dark:hover:text-sky-300';
const ICON_BUTTON_ACTIVE =
  'border-sky-400/75 bg-sky-500/12 text-sky-700 shadow-xs shadow-sky-600/10 dark:border-sky-400/45 dark:bg-sky-400/18 dark:text-sky-300';

const renderCategoryIcon = (category) => {
  if (category === 'message') return <MessageCircle className="h-4 w-4" />;
  if (category === 'news') return <Megaphone className="h-4 w-4" />;
  return <Calendar className="h-4 w-4" />;
};

export default function HeaderActions({
  theme,
  onChangeTheme,
  language,
  onChangeLanguage,
  t,
  ThemeDropdown,
  notifications = [],
  unreadCount = null,
  onOpenNotifications,
}) {
  const [openPanel, setOpenPanel] = useState(null); // null | 'notifications' | 'settings'
  const [notifFilter, setNotifFilter] = useState('all'); // 'all' | 'message' | 'news'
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
  const computedUnreadCount = useMemo(() => {
    if (typeof unreadCount === 'number') return unreadCount;
    const explicitUnread = notifications.filter((item) => item.isUnread).length;
    return explicitUnread > 0 ? explicitUnread : notifications.length;
  }, [notifications, unreadCount]);

  const messageCount = useMemo(
    () => notifications.filter((item) => item.category === 'message').length,
    [notifications]
  );
  const newsCount = useMemo(
    () => notifications.filter((item) => item.category === 'news').length,
    [notifications]
  );

  const visibleNotifications = useMemo(() => {
    if (notifFilter === 'all') return notifications;
    return notifications.filter((item) => item.category === notifFilter);
  }, [notifFilter, notifications]);

  const togglePanel = (panel) => {
    setOpenPanel((current) => {
      const next = current === panel ? null : panel;
      if (next === 'notifications') {
        onOpenNotifications?.();
      }
      return next;
    });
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
        {computedUnreadCount > 0 && (
          <span
            aria-hidden="true"
            className={`absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[10px] font-bold text-white ring-2 ring-white dark:ring-[#0d232e] ${
              hasUrgentNotification ? 'bg-rose-500' : 'bg-sky-600 dark:bg-sky-500'
            }`}
          >
            {computedUnreadCount > 9 ? '9+' : computedUnreadCount}
          </span>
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

      {/* Notifications popover (Chat messages + Clinic News + Appointments) */}
      {openPanel === 'notifications' && (
        <div
          role="dialog"
          aria-label={t('notifications')}
          className="glass-popover absolute right-0 top-full z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl p-2.5"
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

          {/* Compact category pills when messages or news exist */}
          {(messageCount > 0 || newsCount > 0) && (
            <div className="mb-2 flex items-center gap-1 px-0.5">
              {[
                { id: 'all', label: t('notificationsAll'), count: notifications.length },
                { id: 'message', label: t('notificationsMessages'), count: messageCount },
                { id: 'news', label: t('notificationsNews'), count: newsCount },
              ].map((tab) => {
                const isTabActive = notifFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setNotifFilter(tab.id)}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      isTabActive
                        ? 'bg-sky-600 text-white shadow-2xs dark:bg-sky-500'
                        : 'bg-sky-500/8 text-slate-600 hover:bg-sky-500/15 dark:bg-white/6 dark:text-slate-300 dark:hover:bg-white/10'
                    }`}
                  >
                    <span>{tab.label}</span>
                    {tab.count > 0 && (
                      <span
                        className={`text-[10px] ${
                          isTabActive ? 'text-white/90' : 'text-sky-700 dark:text-sky-300'
                        }`}
                      >
                        {tab.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {visibleNotifications.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-4 py-6 text-center">
              <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-full bg-sky-500/12 text-sky-600 dark:bg-sky-400/14 dark:text-sky-300">
                <Bell className="h-[18px] w-[18px]" strokeWidth={1.8} />
              </div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {t('noNotifications')}
              </p>
            </div>
          ) : (
            <div className="max-h-72 space-y-1 overflow-y-auto pr-0.5">
              {visibleNotifications.map((item) => (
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
                    className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                      NOTIFICATION_ICON_TONE[item.tone] || NOTIFICATION_ICON_TONE.sky
                    }`}
                  >
                    {renderCategoryIcon(item.category)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                        {item.title}
                      </p>
                      {item.meta ? (
                        <span className="shrink-0 text-[10px] font-medium text-sky-700 dark:text-sky-300">
                          {item.meta}
                        </span>
                      ) : item.badge ? (
                        <span className="shrink-0 rounded-full bg-sky-500/14 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-sky-700 dark:bg-sky-400/18 dark:text-sky-300">
                          {item.badge}
                        </span>
                      ) : null}
                    </div>
                    {item.subtitle && (
                      <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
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
