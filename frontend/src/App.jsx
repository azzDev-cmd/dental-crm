import React, { useState, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
import { flushSync } from 'react-dom';
import WebApp from '@twa-dev/sdk';
import { 
  Calendar, Users, PlusCircle, CheckCircle2, Clock, 
  Phone, AlertCircle, RefreshCw, X, CalendarDays, ClipboardList, Wallet, Send,
  User, FileText, CalendarPlus, UserCircle, Stethoscope, Building2,
  ChevronLeft, ChevronRight, ChevronDown, Sun, Moon, Check, Pencil, Ban,
  Camera, Trash2, Banknote, CreditCard, Smartphone, Receipt, Link2, Copy, MoreHorizontal, Sparkles, ExternalLink, Percent, Search, Megaphone, MessageCircle, Crown
} from 'lucide-react';
import {
  dentalApi,
  getCachedChatThreads,
  getCachedDashboard,
  getCachedPatientDetail,
  getCachedPatients,
  getCachedPortalRole,
  getCachedProfile,
  saveCachedChatThreads,
  saveCachedDashboard,
  saveCachedPatientDetail,
  saveCachedPatients,
  saveCachedPortalRole,
  saveCachedProfile,
} from './api';
import { DateInput, TelegramUsernameInput, UzbekPhoneInput } from './components/SmartInputs';
import Modal from './components/Modal';
import DentalOnboarding from './components/DentalOnboarding';
import FloatingTabBar from './components/FloatingTabBar';
import HeaderActions from './components/HeaderActions';
import ChatPanel from './components/ChatPanel';
import PatientPortal from './components/PatientPortal';
import RevenueChartCard from './components/RevenueChartCard';
import { SantaHat, SnowEffect } from './components/SnowEffect';
import PullToRefresh from './components/PullToRefresh';
import CommandPaletteSearch from './components/CommandPaletteSearch';
import SaveActionButton from './components/SaveActionButton';
import WorkingHoursCard from './components/WorkingHoursCard';
import ProfileAccordionSection from './components/ProfileAccordionSection';
import PromoBannersManager from './components/PromoBannersManager';
import ClinicMembersManager from './components/ClinicMembersManager';
import ClinicIntegrationsManager from './components/ClinicIntegrationsManager';
import ClinicSubscriptionManager from './components/ClinicSubscriptionManager';
import { scheduleScrollExpandedIntoView } from './utils/scrollIntoViewSmart';
import ToothChart from './components/ToothChart';
import translations, { languageNames, supportedLanguages } from './translations';
import { compressProfileImage, getInitials } from './utils/imageUtils';
import {
  filterPatients,
  formatUzbekPhoneDisplay,
  isoToDisplayDate,
  isValidUzbekPhone,
  normalizeDateForApi,
  normalizeTelegramUsernameForApi,
  normalizeUzbekPhoneForApi,
  stripTelegramPrefix,
} from './utils/inputFormatters';
import {
  getDepositHistoryTitle,
  getPaymentHistoryItemContent,
  openExternalPaymentUrl,
} from './utils/paymentFormatters';

const getPatientTelegramProfileUrl = (patient) => {
  const username = stripTelegramPrefix(patient?.telegram_username);
  if (username) return `https://t.me/${encodeURIComponent(username)}`;
  const digits = String(patient?.phone || '').replace(/\D/g, '');
  if (digits.length >= 9) return `https://t.me/+${digits}`;
  if (patient?.telegram_chat_id) {
    return `tg://user?id=${encodeURIComponent(patient.telegram_chat_id)}`;
  }
  return '';
};

const openTelegramProfileLink = (event, url) => {
  if (!url) return;
  const tg = window.Telegram?.WebApp;
  if (url.startsWith('https://t.me/') && typeof tg?.openTelegramLink === 'function') {
    event.preventDefault();
    try {
      tg.openTelegramLink(url);
      return;
    } catch {
      // fall back to openLink / native anchor navigation
    }
  }
  if (url.startsWith('https://') && typeof tg?.openLink === 'function') {
    event.preventDefault();
    tg.openLink(url);
  }
};

const WEEKDAY_SHORT_LABELS = {
  uz: ['Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh', 'Ya'],
  ru: ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'],
  en: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
};

const getTimeGreeting = (language = 'uz') => {
  const hour = new Date().getHours();
  if (language === 'ru') {
    if (hour >= 5 && hour < 12) return 'Доброе утро';
    if (hour >= 12 && hour < 18) return 'Добрый день';
    return 'Добрый вечер';
  }
  if (language === 'en') {
    if (hour >= 5 && hour < 12) return 'Good morning';
    if (hour >= 12 && hour < 18) return 'Good afternoon';
    return 'Good evening';
  }
  if (hour >= 5 && hour < 12) return 'Xayrli tong';
  if (hour >= 12 && hour < 18) return 'Xayrli kun';
  return 'Xayrli kech';
};

const getWeekDaysForDate = (isoDate) => {
  const anchor = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(anchor.getTime())) return [];
  const jsDay = anchor.getDay(); // 0=Sun..6=Sat
  const mondayOffset = jsDay === 0 ? -6 : 1 - jsDay;
  const monday = new Date(anchor);
  monday.setDate(anchor.getDate() + mondayOffset);
  return Array.from({ length: 7 }, (_, idx) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + idx);
    return {
      iso: getLocalDateString(d),
      dayNum: d.getDate(),
      dayIdx: idx,
    };
  });
};

const APP_VERSION = '1.0.0';
const SERVICES_STORAGE_KEY = 'dental_crm_services_v1';
const DEFAULT_CATALOG_SERVICES = [
  { id: 'default-checkup', key: 'checkup', name: 'Ko‘rik', duration_minutes: 30, price: '100000.00', is_active: true, order: 1 },
  { id: 'default-cleaning', key: 'cleaning', name: 'Tish tozalash', duration_minutes: 30, price: '300000.00', is_active: true, order: 2 },
  { id: 'default-filling', key: 'filling', name: 'Plomba', duration_minutes: 45, price: '400000.00', is_active: true, order: 3 },
  { id: 'default-extraction', key: 'extraction', name: 'Tish olish', duration_minutes: 30, price: '350000.00', is_active: true, order: 4 },
  { id: 'default-implant', key: 'implant', name: 'Implant', duration_minutes: 60, price: '3500000.00', is_active: true, order: 5 },
];
const SERVICE_DEFAULT_UZ_NAMES = {
  checkup: ['ko‘rik', "ko'rik"],
  cleaning: ['tish tozalash'],
  filling: ['plomba'],
  extraction: ['tish olish'],
  implant: ['implant'],
};
const SERVICE_LABEL_KEYS = {
  checkup: 'serviceCheckup',
  cleaning: 'serviceCleaning',
  filling: 'serviceFilling',
  extraction: 'serviceExtraction',
  implant: 'serviceImplant',
};
const getCatalogServiceLabel = (service, t) => {
  const key = SERVICE_LABEL_KEYS[service?.key];
  const rawName = String(service?.name || '').trim();
  const defaultNames = SERVICE_DEFAULT_UZ_NAMES[service?.key] || [];
  if (key && (!rawName || defaultNames.includes(rawName.toLowerCase()))) {
    return t(key);
  }
  return rawName;
};
const getCachedServices = () => {
  try {
    const raw = window.localStorage.getItem(SERVICES_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : null;
  } catch {
    return null;
  }
};
const saveCachedServices = (list) => {
  try {
    if (Array.isArray(list)) {
      window.localStorage.setItem(SERVICES_STORAGE_KEY, JSON.stringify(list));
    }
  } catch {
    // ignore storage errors
  }
};
const PAYMENT_METHOD_OPTIONS = [
  { value: 'CASH', labelKey: 'paymentCash', Icon: Banknote },
  { value: 'CARD', labelKey: 'paymentCard', Icon: CreditCard },
  { value: 'CLICK', labelKey: 'paymentClick', Icon: Smartphone },
  { value: 'PAYME', labelKey: 'paymentPayme', Icon: Smartphone },
];
const formatPaymentErrorMessage = (err, fallbackMessage) => {
  const status = err?.response?.status;
  const responseData = err?.response?.data;
  let serverMessage = '';

  if (responseData && typeof responseData === 'object') {
    serverMessage = Object.entries(responseData)
      .map(([key, value]) => {
        const text = Array.isArray(value) ? value.join(' ') : String(value ?? '');
        return key === 'error' || key === 'detail' || key === 'non_field_errors'
          ? text
          : `${key}: ${text}`;
      })
      .filter(Boolean)
      .join(' • ');
  } else if (typeof responseData === 'string' && responseData.trim() && !responseData.trim().startsWith('<')) {
    serverMessage = responseData.trim();
  }

  const detail = serverMessage
    ? [status ? `HTTP ${status}` : null, serverMessage].filter(Boolean).join(' • ')
    : formatErrorDetail(err);

  return detail ? `${fallbackMessage} (${detail})` : fallbackMessage;
};
const isAppointmentOverdue = (appointmentStatus, appointmentTime) => {
  if (!appointmentTime) return false;
  if (appointmentStatus === 'COMPLETED' || appointmentStatus === 'CANCELLED') return false;
  const parsedTime = new Date(appointmentTime).getTime();
  return !Number.isNaN(parsedTime) && parsedTime < Date.now();
};
const getAppointmentStatusBadge = (appointmentStatus, t, appointmentTime = null) => {
  if (appointmentStatus === 'COMPLETED') {
    return { className: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300', label: t('completed') };
  }
  if (appointmentStatus === 'CANCELLED') {
    return { className: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400', label: t('cancelled') };
  }
  if (isAppointmentOverdue(appointmentStatus, appointmentTime)) {
    return { className: 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300', label: t('overdue') };
  }
  if (appointmentStatus === 'CONFIRMED') {
    return { className: 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300', label: t('confirmed') };
  }
  return { className: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300', label: t('pending') };
};
const getLocalDateTimeValue = (value = new Date()) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
};
const getLocalDateString = (date = new Date()) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};
const formatDate = (dateString) => {
  if (!dateString) return '';
  const [year, month, day] = dateString.split('-');
  return `${day}.${month}.${year}`;
};
const formatErrorDetail = (err) => {
  const status = err?.response?.status;
  const code = err?.code;
  const message = err?.message;
  return [
    status ? `HTTP ${status}` : null,
    code && code !== 'ERR_BAD_REQUEST' && code !== 'ERR_BAD_RESPONSE' ? code : null,
    message || null,
  ].filter(Boolean).join(' • ');
};
const DEFAULT_DOCTOR_PROFILE = {
  name: 'Dr. Azizbek',
  specialty: 'Stomatolog-terapevt',
  clinic: 'Dental CRM',
  avatar: '',
};
const getTelegramWebApp = () => {
  if (typeof window === 'undefined') return null;
  return window.Telegram?.WebApp || WebApp || null;
};
const getTelegramInitData = () => getTelegramWebApp()?.initData || '';
const getTelegramUser = () => {
  const tgUser = getTelegramWebApp()?.initDataUnsafe?.user;
  return tgUser && typeof tgUser === 'object' ? tgUser : null;
};
const getDoctorProfile = (sharedProfile) => {
  if (sharedProfile && typeof sharedProfile === 'object') {
    const doctorName = String(sharedProfile.doctor_name ?? sharedProfile.full_name ?? '').trim();
    const specialty = String(sharedProfile.specialty ?? '').trim();
    const clinic = String(sharedProfile.clinic_name ?? '').trim();
    const phone = String(sharedProfile.phone ?? '').trim();
    const telegramUsername = String(sharedProfile.telegram_username ?? '').trim().replace(/^@+/, '');
    const avatar = typeof sharedProfile.avatar_data === 'string' ? sharedProfile.avatar_data.trim() : '';
    return {
      name: doctorName || DEFAULT_DOCTOR_PROFILE.name,
      specialty: specialty || DEFAULT_DOCTOR_PROFILE.specialty,
      clinic: clinic || DEFAULT_DOCTOR_PROFILE.clinic,
      phone,
      telegram_username: telegramUsername,
      avatar,
    };
  }
  return {
    ...DEFAULT_DOCTOR_PROFILE,
    phone: '',
    telegram_username: '',
  };
};
function DoctorAvatar({ name, avatar, className = 'h-14 w-14 text-base', showSantaHat = true }) {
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

const getInitialLanguage = () => {
  try {
    const savedLanguage = window.localStorage.getItem('app_lang');
    if (supportedLanguages.includes(savedLanguage)) return savedLanguage;
  } catch (error) {
    console.warn('Could not read the saved language preference:', error);
  }

  const telegramLanguage = window.Telegram?.WebApp?.initDataUnsafe?.user?.language_code
    ?.slice(0, 2)
    .toLowerCase();
  return supportedLanguages.includes(telegramLanguage) ? telegramLanguage : 'uz';
};
const formatBalance = (value, language, currency) => {
  const balance = Number(value || 0);
  const formatted = Math.abs(balance).toLocaleString(language === 'uz' ? 'uz-UZ' : language);
  return `${balance < 0 ? '-' : ''}${formatted} ${currency}`;
};
const formatDateTime = (dateString) => {
  if (!dateString) return '';
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return dateString;

  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');

  return `${day}.${month}.${year} ${hours}:${minutes}`;
};

const DROPDOWN_MENU_CLASS =
  'absolute right-0 z-50 mt-1.5 w-40 space-y-1 rounded-2xl border border-teal-100/85 bg-white/92 p-1.5 shadow-2xl backdrop-blur-2xl dark:border-teal-300/18 dark:bg-[#0b1c25]/96';
const DROPDOWN_ITEM_BASE_CLASS =
  'flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition-colors';
const DROPDOWN_ITEM_ACTIVE_CLASS =
  'bg-sky-500/15 font-semibold text-sky-700 dark:bg-sky-400/15 dark:text-sky-300';
const DROPDOWN_ITEM_INACTIVE_CLASS =
  'text-slate-700 hover:bg-white/70 dark:text-slate-200 dark:hover:bg-white/10';

function LanguageDropdown({ language, onChange, t }) {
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

function ThemeDropdown({ theme, onChange, t }) {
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
      {/* Subtle decorative night stars (dark) / soft cloud dots (light) */}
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

      {/* Sliding thumb with morphing Sun / Moon icon */}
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

function AppointmentActionsMenu({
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

export default function App() {
  const [portalRole, setPortalRole] = useState(() => {
    if (!getTelegramInitData()) return 'dentist';
    return getCachedPortalRole(getTelegramUser()?.id) || 'checking';
  });
  const [portalRoleError, setPortalRoleError] = useState('');
  const [portalRoleErrorDetail, setPortalRoleErrorDetail] = useState('');
  const hasLoadedDentistDataRef = useRef(false);
  const [isHeaderScrolled, setIsHeaderScrolled] = useState(false);

  useEffect(() => {
    const handleScroll = () => setIsHeaderScrolled(window.scrollY > 12);
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const [activeTab, setActiveTab] = useState('today');
  const [chatThreads, setChatThreads] = useState(() => getCachedChatThreads());
  const [chatUnreadCount, setChatUnreadCount] = useState(0);
  const [chatUnreadMessages, setChatUnreadMessages] = useState([]);
  const [chatInitialPatient, setChatInitialPatient] = useState(null);
  const [seenNewsIds, setSeenNewsIds] = useState(() => {
    try {
      const raw = window.localStorage.getItem('dentist_seen_news_ids');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  const fetchChatThreads = useCallback(async () => {
    try {
      const res = await dentalApi.getChatThreads();
      const data = res?.data || {};
      const nextThreads = Array.isArray(data.threads) ? data.threads : [];
      setChatThreads(nextThreads);
      saveCachedChatThreads(nextThreads);
      setChatUnreadCount(Number(data.total_unread || 0));
      setChatUnreadMessages(Array.isArray(data.unread_messages) ? data.unread_messages : []);
    } catch {
      // silent background poll
    }
  }, []);

  useEffect(() => {
    if (portalRole !== 'dentist') return undefined;
    fetchChatThreads();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchChatThreads();
      }
    }, 6000);
    return () => window.clearInterval(timer);
  }, [fetchChatThreads, portalRole]); // 'today' | 'patients' | 'add'
  const [showOnboarding, setShowOnboarding] = useState(true);
  const [telegramUser, setTelegramUser] = useState(getTelegramUser);
  const [sharedProfile, setSharedProfile] = useState(getCachedProfile);
  const [profileEdit, setProfileEdit] = useState(null);
  const [profileEditError, setProfileEditError] = useState('');
  const [profileSuccessNotice, setProfileSuccessNotice] = useState('');
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [isProcessingAvatar, setIsProcessingAvatar] = useState(false);
  const modalAvatarInputRef = useRef(null);
  const profileSuccessTimerRef = useRef(null);
  const doctorProfile = getDoctorProfile(sharedProfile);
  const [language, setLanguage] = useState(getInitialLanguage);
  const hasManualLanguageOverrideRef = useRef(false);
  const [theme, setTheme] = useState(() => {
    try {
      const savedTheme = window.localStorage.getItem('app_theme');
      return ['light', 'dark', 'system'].includes(savedTheme) ? savedTheme : 'system';
    } catch (error) {
      console.warn('Could not read the saved theme preference:', error);
      return 'system';
    }
  });
  const t = useCallback((key, values = {}) => {
    const text = translations[language][key] || translations.uz[key] || key;
    return Object.entries(values).reduce(
      (result, [name, value]) => result.replaceAll(`{${name}}`, value),
      text
    );
  }, [language]);
  const tRef = useRef(t);
  useEffect(() => {
    tRef.current = t;
  }, [t]);

  const syncLanguageFromBackend = useCallback((rawLanguage) => {
    if (hasManualLanguageOverrideRef.current) return;
    const normalized = String(rawLanguage || '').trim().toLowerCase().slice(0, 2);
    if (supportedLanguages.includes(normalized)) {
      setLanguage(normalized);
      try {
        window.localStorage.setItem('app_lang', normalized);
      } catch (error) {
        console.warn('Could not save the language preference:', error);
      }
    }
  }, []);
  const formatMoney = (value) =>
    `${Number(value || 0).toLocaleString(language === 'uz' ? 'uz-UZ' : language)} ${t('currency')}`;
  const locale = language === 'uz' ? 'uz-UZ' : language === 'ru' ? 'ru-RU' : 'en-US';

  useEffect(() => {
    document.documentElement.lang = language;
    try {
      window.localStorage.setItem('app_lang', language);
    } catch (error) {
      console.warn('Could not save the language preference:', error);
    }
  }, [language]);

  useLayoutEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const applyTheme = () => {
      document.documentElement.classList.toggle(
        'dark',
        theme === 'dark' || (theme === 'system' && mediaQuery.matches)
      );
    };

    applyTheme();
    if (theme === 'system') mediaQuery.addEventListener('change', applyTheme);
    try {
      window.localStorage.setItem('app_theme', theme);
    } catch (error) {
      console.warn('Could not save the theme preference:', error);
    }

    return () => mediaQuery.removeEventListener('change', applyTheme);
  }, [theme]);
  const [selectedDate, setSelectedDate] = useState(getLocalDateString);
  const [todayData, setTodayData] = useState(() => {
    const cached = getCachedDashboard(getLocalDateString());
    return cached?.todayData || { results: [], count: 0 };
  });
  const [stats, setStats] = useState(() => {
    const cached = getCachedDashboard(getLocalDateString());
    return cached?.stats || null;
  });
  const [revenueRefreshTick, setRevenueRefreshTick] = useState(0);
  const [dashboardLoadError, setDashboardLoadError] = useState('');
  const [dashboardLoadErrorDetail, setDashboardLoadErrorDetail] = useState('');
  const [cachedPatients, setCachedPatients] = useState(getCachedPatients);
  const [patients, setPatients] = useState(getCachedPatients);
  const [patientsLoading, setPatientsLoading] = useState(false);
  const [patientsLoadError, setPatientsLoadError] = useState('');
  const [patientsLoadErrorDetail, setPatientsLoadErrorDetail] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchPaletteOpen, setIsSearchPaletteOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isPatientModalOpen, setIsPatientModalOpen] = useState(false);
  const [isCreatingPatient, setIsCreatingPatient] = useState(false);
  const [createPatientError, setCreatePatientError] = useState('');
  const [isBirthDateValid, setIsBirthDateValid] = useState(true);
  const [newPatient, setNewPatient] = useState({
    first_name: '',
    last_name: '',
    phone: '',
    telegram_username: '',
    birth_date: '',
    medical_notes: ''
  });
  const patientRequestId = useRef(0);
  const patientSearchRequestId = useRef(0);
  const patientDetailsRequestId = useRef(0);
  const patientDetailsAbortRef = useRef(null);
  const dashboardRequestId = useRef(0);
  const activeDashboardRequestsRef = useRef(0);
  const activePatientRequestsRef = useRef(0);
  const hasLoadedPatientsRef = useRef(false);
  const isFirstDateEffectRef = useRef(true);
  const initialDateRef = useRef(selectedDate);
  const visibilityStateRef = useRef({
    activeTab: 'today',
    patientsCount: 0,
    patientsLoadError: '',
    todayCount: 0,
    dashboardLoadError: '',
    openPatientId: null,
  });
  const lastVisibilityRefreshRef = useRef(0);
  const refreshPatientDetailsRef = useRef(null);
  const datePickerRef = useRef(null);
  const lastObservedDate = useRef(getLocalDateString());
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [patientDetails, setPatientDetails] = useState(null);
  const [patientDetailsLoading, setPatientDetailsLoading] = useState(false);
  const [patientDetailsError, setPatientDetailsError] = useState('');
  const [patientDetailsErrorDetail, setPatientDetailsErrorDetail] = useState('');
  const [patientServiceTab, setPatientServiceTab] = useState('planned');
  const [openPatientSection, setOpenPatientSection] = useState(null);
  const togglePatientSection = (sectionKey) => {
    setOpenPatientSection((current) => (current === sectionKey ? null : sectionKey));
  };
  const [serviceActionId, setServiceActionId] = useState(null);
  const [serviceError, setServiceError] = useState('');
  const [catalogServices, setCatalogServices] = useState(() => getCachedServices() || DEFAULT_CATALOG_SERVICES);
  const [editingServiceId, setEditingServiceId] = useState(null);
  const [serviceDraft, setServiceDraft] = useState({ name: '', duration_minutes: '30', price: '' });
  const [savingServiceId, setSavingServiceId] = useState(null);
  const [deletingServiceId, setDeletingServiceId] = useState(null);
  const [isAddingServiceOpen, setIsAddingServiceOpen] = useState(false);
  const [newServiceDraft, setNewServiceDraft] = useState({ name: '', duration_minutes: '30', price: '' });
  const [isCreatingService, setIsCreatingService] = useState(false);
  const [serviceCatalogError, setServiceCatalogError] = useState('');
  const [serviceCatalogNotice, setServiceCatalogNotice] = useState('');
  const [discountTarget, setDiscountTarget] = useState(null);
  const [discountMode, setDiscountMode] = useState('PERCENT');
  const [discountPercentDraft, setDiscountPercentDraft] = useState('');
  const [discountAmountDraft, setDiscountAmountDraft] = useState('');
  const [discountFinalPriceDraft, setDiscountFinalPriceDraft] = useState('');
  const [discountError, setDiscountError] = useState('');
  const [isSavingDiscount, setIsSavingDiscount] = useState(false);
  const [paymentTarget, setPaymentTarget] = useState(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [paymentError, setPaymentError] = useState('');
  const [paymentStatusNotice, setPaymentStatusNotice] = useState('');
  const [paymentSuccessNotice, setPaymentSuccessNotice] = useState('');
  const [paymentCheckout, setPaymentCheckout] = useState(null);
  const [isSavingPayment, setIsSavingPayment] = useState(false);
  const paymentSuccessTimerRef = useRef(null);
  const [showCancelledToday, setShowCancelledToday] = useState(false);
  const [overdueAppointments, setOverdueAppointments] = useState(() => {
    const cached = getCachedDashboard(getLocalDateString());
    return Array.isArray(cached?.overdueAppointments) ? cached.overdueAppointments : [];
  });
  const [showOverdueAppointments, setShowOverdueAppointments] = useState(false);
  const [openProfileSection, setOpenProfileSection] = useState(null);
  const toggleProfileSection = (sectionKey) => {
    setOpenProfileSection((prev) => (prev === sectionKey ? null : sectionKey));
  };
  const overdueSectionRef = useRef(null);
  const cancelledTodayRef = useRef(null);
  const cancelledPatientRef = useRef(null);
  const addServiceFormRef = useRef(null);
  const editServiceFormRef = useRef(null);
  const [showCancelledPatient, setShowCancelledPatient] = useState(false);
  const [patientFilter, setPatientFilter] = useState('all');
  const [showPaymentHistory, setShowPaymentHistory] = useState(false);
  const [showAllPayments, setShowAllPayments] = useState(false);
  const paymentHistoryRef = useRef(null);
  const [savingToothNumber, setSavingToothNumber] = useState(null);
  const [toothError, setToothError] = useState('');
  const [isCreatingAppointment, setIsCreatingAppointment] = useState(false);
  const [appointmentEdit, setAppointmentEdit] = useState(null);
  const [appointmentEditError, setAppointmentEditError] = useState('');
  const [isSavingAppointment, setIsSavingAppointment] = useState(false);
  const [appointmentActionId, setAppointmentActionId] = useState(null);
  const [reminderActionId, setReminderActionId] = useState(null);
  const [openAppointmentMenuId, setOpenAppointmentMenuId] = useState(null);
  const [telegramLinkLoading, setTelegramLinkLoading] = useState(false);
  const [telegramStatusChecking, setTelegramStatusChecking] = useState(false);
  const [telegramLinkData, setTelegramLinkData] = useState(null);
  const [telegramLinkError, setTelegramLinkError] = useState('');
  const [promoBanners, setPromoBanners] = useState([]);
  const [staffRole, setStaffRole] = useState('CLINIC_ADMIN');
  const [subscriptionInfo, setSubscriptionInfo] = useState(null);
  const [currentMember, setCurrentMember] = useState(null);
  const [clinicMembers, setClinicMembers] = useState([]);
  const [selectedDoctorFilter, setSelectedDoctorFilter] = useState('all');
  const [promoBannersLoaded, setPromoBannersLoaded] = useState(false);
  const [closingModals, setClosingModals] = useState({
    patientDetails: false,
    appointmentEdit: false,
    payment: false,
    discount: false,
    newPatient: false,
    profileEdit: false,
  });

  const startModalClosing = useCallback((key) => {
    setClosingModals((prev) => ({
      ...prev,
      [key]: true,
    }));
  }, []);

  const clearModalClosing = useCallback((key) => {
    setClosingModals((prev) => ({
      ...prev,
      [key]: false,
    }));
  }, []);

  useEffect(() => {
    if (portalRole !== 'dentist' || activeTab !== 'profile' || promoBannersLoaded) return;
    let active = true;
    dentalApi
      .getBanners()
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res.data) ? res.data : res.data?.results || [];
        setPromoBanners(list);
        setPromoBannersLoaded(true);
      })
      .catch((err) => {
        console.error('Promo banners load failed:', err);
      });
    return () => {
      active = false;
    };
  }, [activeTab, portalRole, promoBannersLoaded]);

  // Yangi qabul formasi holati
  const [newAppt, setNewAppt] = useState({
    patient_id: '',
    doctor_id: '',
    appointment_time: getLocalDateTimeValue(),
    complaint_or_note: '',
    procedure_name: '',
    price: '',
    customService: false,
    selectedServices: [],
  });

  // Telegram WebApp kengaytirish, vertikal swipe bloklash va qurilmaga xos eski profil keshini tozalash
  useEffect(() => {
    try {
      window.localStorage.removeItem('doctor_profile');
    } catch {
      // ignore storage errors
    }
    const tg = getTelegramWebApp();
    if (tg) {
      tg.ready?.();
      tg.expand?.();
      tg.disableVerticalSwipes?.();
      setTelegramUser(getTelegramUser());
    }
  }, []);

  // Telegram WebApp header safe-area o'zgaruvchisini sinxron saqlash
  useEffect(() => {
    const rootStyle = document.documentElement.style;
    const tg = getTelegramWebApp();
    if (!tg) return undefined;

    const updateTelegramHeaderPad = () => {
      const safeTop = Number(tg.safeAreaInset?.top || 0);
      const contentTop = Number(tg.contentSafeAreaInset?.top || 0);
      if (tg.isFullscreen || contentTop > 0) {
        const resolvedContentTop = contentTop > 0 ? contentTop : 44;
        const resolvedSafe = safeTop > 0 ? `${safeTop}px` : 'env(safe-area-inset-top, 0px)';
        rootStyle.setProperty('--tg-header-pad', `calc(${resolvedSafe} + ${resolvedContentTop}px)`);
      } else {
        rootStyle.removeProperty('--tg-header-pad');
      }
    };

    updateTelegramHeaderPad();
    tg.onEvent?.('safeAreaChanged', updateTelegramHeaderPad);
    tg.onEvent?.('contentSafeAreaChanged', updateTelegramHeaderPad);
    tg.onEvent?.('fullscreenChanged', updateTelegramHeaderPad);

    return () => {
      tg.offEvent?.('safeAreaChanged', updateTelegramHeaderPad);
      tg.offEvent?.('contentSafeAreaChanged', updateTelegramHeaderPad);
      tg.offEvent?.('fullscreenChanged', updateTelegramHeaderPad);
      rootStyle.removeProperty('--tg-header-pad');
    };
  }, []);

  const completeOnboarding = useCallback(() => {
    try {
      window.localStorage.setItem('dental_onboarding_done', 'true');
    } catch (error) {
      console.warn('Could not save onboarding completion state:', error);
    }
    setShowOnboarding(false);
  }, []);

  const reopenOnboarding = useCallback(() => {
    try {
      window.localStorage.removeItem('dental_onboarding_done');
    } catch (error) {
      console.warn('Could not reset onboarding state:', error);
    }
    setShowOnboarding(true);
  }, []);

  const fetchDashboardData = useCallback(async (
    date = selectedDate,
    { background = false, retries, timeout, doctorFilter = selectedDoctorFilter } = {}
  ) => {
    const requestId = ++dashboardRequestId.current;
    if (!background) {
      activeDashboardRequestsRef.current += 1;
      setLoading(true);
    }
    try {
      const requestConfig = {
        ...(retries !== undefined ? { retries } : background ? { retries: 0 } : {}),
        ...(timeout !== undefined ? { timeout } : {}),
      };

      // Yagona tezkor /appointments/dashboard/ endpointidan foydalanish (3 so'rov o'rniga 1 ta)
      let unifiedResponse = null;
      let unifiedError = null;
      try {
        unifiedResponse = await dentalApi.getDashboard(date, requestConfig, doctorFilter);
      } catch (err) {
        unifiedError = err;
      }

      if (unifiedResponse?.data) {
        if (requestId === dashboardRequestId.current) {
          const payload = unifiedResponse.data;
          const appts = payload.appointments?.results || [];
          const nextTodayData = {
            date,
            count: payload.appointments?.count ?? appts.length,
            results: appts,
          };
          setTodayData(nextTodayData);
          if (payload.stats) {
            setStats(payload.stats);
            setRevenueRefreshTick((prev) => prev + 1);
          }
          if (Array.isArray(payload.doctors)) {
            setClinicMembers((prev) => (prev.length > 0 ? prev : payload.doctors));
          }
          const nextOverdue = Array.isArray(payload.overdue?.results)
            ? payload.overdue.results
            : undefined;
          if (nextOverdue) {
            setOverdueAppointments(nextOverdue);
          }
          if (!doctorFilter || doctorFilter === 'all') {
            saveCachedDashboard(date, {
              todayData: nextTodayData,
              stats: payload.stats || null,
              overdueAppointments: nextOverdue,
            });
          }
          setDashboardLoadError('');
          setDashboardLoadErrorDetail('');
        }
        return true;
      }

      if (unifiedError) {
        if (requestId === dashboardRequestId.current) {
          const cachedDashboard = getCachedDashboard(date);
          console.error('Dashboard request failed:', unifiedError);
          if (cachedDashboard?.todayData) {
            setTodayData((current) =>
              current.date === date && current.results?.length > 0 ? current : cachedDashboard.todayData
            );
          }
          if (cachedDashboard?.stats) {
            setStats((current) => current || cachedDashboard.stats);
          }
          const status = unifiedError?.response?.status;
          setDashboardLoadError(t('dashboardLoadFailed', {
            status: status ? ` (${status})` : '',
          }));
          setDashboardLoadErrorDetail(
            background && cachedDashboard?.todayData ? '' : formatErrorDetail(unifiedError)
          );
        }
        return false;
      }

      const [appointmentsResult, statsResult, overdueResult] = await Promise.allSettled([
        dentalApi.getAppointmentsForDate(date, requestConfig),
        dentalApi.getStats(date, requestConfig),
        dentalApi.getOverdueAppointments(requestConfig),
      ]);

      if (requestId === dashboardRequestId.current) {
        const cachedDashboard = getCachedDashboard(date);
        let nextTodayData = null;
        let nextStatsData = null;
        let firstError = null;

        if (appointmentsResult.status === 'fulfilled') {
          const appointmentsRes = appointmentsResult.value;
          const appointments = appointmentsRes.data.results || appointmentsRes.data;
          nextTodayData = {
            date,
            count: appointmentsRes.data.count ?? appointments.length,
            results: appointments,
          };
          setTodayData(nextTodayData);
        } else {
          firstError = appointmentsResult.reason;
          console.error('Appointments request failed:', appointmentsResult.reason);
          if (cachedDashboard?.todayData) {
            setTodayData((current) =>
              current.date === date && current.results?.length > 0 ? current : cachedDashboard.todayData
            );
          }
        }

        if (statsResult.status === 'fulfilled') {
          nextStatsData = statsResult.value.data;
          setStats(nextStatsData);
          setRevenueRefreshTick((prev) => prev + 1);
        } else {
          firstError = firstError || statsResult.reason;
          console.error('Stats request failed:', statsResult.reason);
          if (cachedDashboard?.stats) {
            setStats((current) => current || cachedDashboard.stats);
          }
        }

        let nextOverdueData;
        if (overdueResult.status === 'fulfilled') {
          const overdueList = overdueResult.value?.data?.results || overdueResult.value?.data || [];
          if (Array.isArray(overdueList)) {
            nextOverdueData = overdueList;
            setOverdueAppointments(overdueList);
          }
        }

        if (nextTodayData || nextStatsData || nextOverdueData) {
          saveCachedDashboard(date, {
            todayData: nextTodayData,
            stats: nextStatsData,
            overdueAppointments: nextOverdueData,
          });
        }

        if (appointmentsResult.status === 'rejected') {
          const status = firstError?.response?.status;
          setDashboardLoadError(t('dashboardLoadFailed', {
            status: status ? ` (${status})` : '',
          }));
          setDashboardLoadErrorDetail(
            background && cachedDashboard?.todayData ? '' : formatErrorDetail(firstError)
          );
        } else {
          setDashboardLoadError('');
          setDashboardLoadErrorDetail('');
        }
      }

      return appointmentsResult.status === 'fulfilled' && statsResult.status === 'fulfilled';
    } finally {
      if (!background) {
        activeDashboardRequestsRef.current = Math.max(0, activeDashboardRequestsRef.current - 1);
      }
      if (activeDashboardRequestsRef.current === 0) {
        setLoading(false);
      }
    }
  }, [selectedDate, selectedDoctorFilter, t]);

  const fetchPatients = useCallback(async (
    query = '',
    { silent = false, background = false, signal, retries, timeout } = {}
  ) => {
    const requestId = silent
      ? ++patientSearchRequestId.current
      : ++patientRequestId.current;

    if (!silent && !background) {
      activePatientRequestsRef.current += 1;
      setPatientsLoading(true);
      setPatientsLoadError('');
      setPatientsLoadErrorDetail('');
    }

    try {
      const requestConfig = {
        ...(signal ? { signal } : {}),
        ...(retries !== undefined ? { retries } : background ? { retries: 0 } : {}),
        ...(timeout !== undefined ? { timeout } : {}),
      };
      const res = await dentalApi.getPatients(query, requestConfig);
      const data = Array.isArray(res.data) ? res.data : res.data?.results;
      if (!Array.isArray(data)) {
        throw new Error('Patients API returned an unexpected response.');
      }
      const isLatest = silent
        ? requestId === patientSearchRequestId.current
        : requestId === patientRequestId.current;
      if (isLatest) {
        hasLoadedPatientsRef.current = true;
        setPatients(data);
        setPatientsLoadError('');
        setPatientsLoadErrorDetail('');
        if (!String(query ?? '').trim()) {
          setCachedPatients(data);
        }
      }
      return true;
    } catch (err) {
      if (err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError') {
        return true;
      }
      console.error('Patients request failed:', err);
      if (!silent && requestId === patientRequestId.current) {
        const fallbackPatients = Array.isArray(err?.cachedPatients)
          ? err.cachedPatients
          : getCachedPatients();
        if (fallbackPatients.length > 0) {
          setCachedPatients(fallbackPatients);
          setPatients((current) => (current.length > 0 ? current : fallbackPatients));
        }
        const status = err.response?.status;
        setPatientsLoadError(t('patientsLoadFailed', {
          status: status ? ` (${status})` : '',
        }));
        setPatientsLoadErrorDetail(
          background && fallbackPatients.length > 0 ? '' : formatErrorDetail(err)
        );
      }
      return false;
    } finally {
      if (!silent && !background) {
        activePatientRequestsRef.current = Math.max(0, activePatientRequestsRef.current - 1);
      }
      if (!silent && activePatientRequestsRef.current === 0) {
        setPatientsLoading(false);
      }
    }
  }, [t]);

  useEffect(() => {
    setOpenAppointmentMenuId(null);
  }, [activeTab, selectedDate]);

  useEffect(() => {
    visibilityStateRef.current = {
      activeTab,
      patientsCount: cachedPatients.length || patients.length,
      patientsLoadError,
      todayCount: todayData.results?.length || 0,
      dashboardLoadError,
      openPatientId: selectedPatient?.id || patientDetails?.id || null,
    };
  }, [
    activeTab,
    cachedPatients.length,
    patients.length,
    patientsLoadError,
    todayData.results,
    dashboardLoadError,
    selectedPatient?.id,
    patientDetails?.id,
  ]);

  const fetchClinicProfile = useCallback(async (config = {}) => {
    try {
      const response = await dentalApi.getProfile(config);
      if (response?.data && typeof response.data === 'object') {
        setSharedProfile(response.data);
        saveCachedProfile(response.data);
      }
      return true;
    } catch (error) {
      console.warn('Profilni backenddan yuklashda xatolik:', error);
      if (error?.cachedProfile) {
        setSharedProfile((current) => current || error.cachedProfile);
      }
      return false;
    }
  }, []);

  const fetchCatalogServices = useCallback(async (config = {}) => {
    try {
      const response = await dentalApi.getServices({}, config);
      const list = Array.isArray(response?.data)
        ? response.data
        : response?.data?.results;
      if (Array.isArray(list) && list.length > 0) {
        setCatalogServices(list);
        saveCachedServices(list);
      }
      return true;
    } catch (error) {
      console.warn('Xizmatlar katalogini yuklashda xatolik:', error);
      return false;
    }
  }, []);

  const handleLanguageChange = useCallback((nextLang) => {
    if (!supportedLanguages.includes(nextLang)) return;
    hasManualLanguageOverrideRef.current = true;
    setLanguage(nextLang);
    const initData = getTelegramInitData();
    if (portalRole === 'patient' && initData) {
      void dentalApi.updatePortalMe({ preferred_language: nextLang }, initData).catch((error) => {
        console.warn('Could not persist patient language preference:', error);
      });
    }
  }, [portalRole]);

  const resolvePortalRole = useCallback(async ({ background = false } = {}) => {
    const initData = getTelegramInitData();
    if (!initData) {
      setPortalRole('dentist');
      setPortalRoleError('');
      setPortalRoleErrorDetail('');
      return 'dentist';
    }
    const tgUserId = getTelegramUser()?.id;
    const cachedRole = getCachedPortalRole(tgUserId);
    if (!background && !cachedRole) {
      setPortalRole('checking');
    }
    setPortalRoleError('');
    setPortalRoleErrorDetail('');
    try {
      const res = await dentalApi.getPortalRole(initData, {
        ...(cachedRole ? { retries: 0, timeout: 12000 } : {}),
      });
      syncLanguageFromBackend(res?.data?.preferred_language || res?.data?.language);
      const nextRole = res?.data?.role === 'patient' ? 'patient' : 'dentist';
      if (nextRole === 'dentist') {
        setStaffRole(res?.data?.staff_role || 'CLINIC_ADMIN');
        setCurrentMember(res?.data?.member || null);
        if (res?.data?.subscription) {
          setSubscriptionInfo(res.data.subscription);
        }
        if (res?.data?.member?.id) {
          setNewAppt((prev) => (prev.doctor_id ? prev : { ...prev, doctor_id: String(res.data.member.id) }));
        }
      }
      saveCachedPortalRole(tgUserId, nextRole);
      setPortalRole(nextRole);
      return nextRole;
    } catch (error) {
      console.error('Telegram rolini aniqlashda xatolik:', error);
      if (cachedRole) {
        return cachedRole;
      }
      const serverError = error?.response?.data?.error;
      const detail = [
        error?.response?.status ? `HTTP ${error.response.status}` : null,
        serverError || formatErrorDetail(error) || null,
      ].filter(Boolean).join(' • ');
      setPortalRole('error');
      setPortalRoleError(tRef.current('portalRoleError'));
      setPortalRoleErrorDetail(detail);
      return 'error';
    }
  }, [syncLanguageFromBackend]);

  useEffect(() => {
    if (getTelegramInitData()) {
      const hasCachedRole = Boolean(getCachedPortalRole(getTelegramUser()?.id));
      void resolvePortalRole({ background: hasCachedRole });
    }
  }, [resolvePortalRole]);

  // Dastlabki yuklanish (faqat Dentist CRM uchun — keshdan darhol ko'rsatib, parallel fon yangilash)
  useEffect(() => {
    if (portalRole !== 'dentist' || hasLoadedDentistDataRef.current) return;
    hasLoadedDentistDataRef.current = true;
    const initialDate = initialDateRef.current;
    const cachedDashboard = getCachedDashboard(initialDate);
    const hasTodayCache = Boolean(cachedDashboard?.todayData);
    const hasStatsCache = Boolean(cachedDashboard?.stats);
    const hasDashboardCache = hasTodayCache || hasStatsCache;
    const cachedPatientsList = getCachedPatients();
    const hasPatientsCache = cachedPatientsList.length > 0;
    const cachedProfile = getCachedProfile();
    const hasProfileCache = Boolean(cachedProfile);
    const cachedServicesList = getCachedServices();
    const hasServicesCache = Boolean(cachedServicesList);

    if (cachedDashboard?.todayData) {
      setTodayData(cachedDashboard.todayData);
    }
    if (cachedDashboard?.stats) {
      setStats(cachedDashboard.stats);
    }
    if (hasPatientsCache) {
      setPatients((current) => (current.length > 0 ? current : cachedPatientsList));
    }
    if (cachedProfile) {
      setSharedProfile((current) => current || cachedProfile);
    }
    if (cachedServicesList) {
      setCatalogServices(cachedServicesList);
    }

    void Promise.allSettled([
      fetchDashboardData(initialDate, {
        background: hasDashboardCache,
        retries: hasDashboardCache ? 0 : 1,
        ...(hasDashboardCache ? { timeout: 12000 } : {}),
      }),
      fetchPatients('', {
        background: hasPatientsCache,
        retries: hasPatientsCache ? 0 : 1,
        ...(hasPatientsCache ? { timeout: 12000 } : {}),
      }),
      fetchClinicProfile({
        retries: hasProfileCache ? 0 : 1,
        ...(hasProfileCache ? { timeout: 12000 } : {}),
      }),
      fetchCatalogServices({
        retries: hasServicesCache ? 0 : 1,
        ...(hasServicesCache ? { timeout: 12000 } : {}),
      }),
      dentalApi.getMembers()
        .then((res) => {
          const list = Array.isArray(res.data) ? res.data : res.data?.results || [];
          setClinicMembers(list);
        })
        .catch(() => {}),
      dentalApi.getSubscription()
        .then((res) => {
          if (res?.data?.subscription) setSubscriptionInfo(res.data.subscription);
        })
        .catch(() => {}),
    ]);
  }, [portalRole, fetchDashboardData, fetchPatients, fetchClinicProfile, fetchCatalogServices]);

  useEffect(() => {
    if (portalRole !== 'dentist') return;
    if (isFirstDateEffectRef.current) {
      isFirstDateEffectRef.current = false;
      return;
    }
    if (selectedDoctorFilter === 'all') {
      const cachedDashboard = getCachedDashboard(selectedDate);
      if (cachedDashboard?.todayData) {
        setTodayData(cachedDashboard.todayData);
      }
    }
    fetchDashboardData(selectedDate, { doctorFilter: selectedDoctorFilter });
  }, [portalRole, selectedDate, selectedDoctorFilter, fetchDashboardData]);

  useEffect(() => {
    let midnightTimeout;

    const handleDateRollover = () => {
      const currentDate = getLocalDateString();
      const previousDate = lastObservedDate.current;
      if (currentDate !== previousDate) {
        lastObservedDate.current = currentDate;
        setSelectedDate((date) => date === previousDate ? currentDate : date);
        return true;
      }
      return false;
    };

    const scheduleMidnightRefresh = () => {
      const now = new Date();
      const nextMidnight = new Date(now);
      nextMidnight.setHours(24, 0, 0, 0);
      midnightTimeout = window.setTimeout(() => {
        handleDateRollover();
        scheduleMidnightRefresh();
      }, nextMidnight.getTime() - now.getTime() + 50);
    };

    const handleVisibilityChange = () => {
      if (portalRole !== 'dentist' || document.visibilityState !== 'visible') return;

      const snapshot = visibilityStateRef.current;
      const rolledOver = handleDateRollover();
      const now = Date.now();
      const shouldBackgroundRefresh = now - lastVisibilityRefreshRef.current >= 2500;
      if (shouldBackgroundRefresh) {
        lastVisibilityRefreshRef.current = now;
      }

      if (
        !rolledOver &&
        (shouldBackgroundRefresh || snapshot.activeTab === 'today' || snapshot.todayCount === 0 || snapshot.dashboardLoadError)
      ) {
        fetchDashboardData(selectedDate, {
          background: snapshot.todayCount > 0 && !snapshot.dashboardLoadError,
        });
      }
      if (
        shouldBackgroundRefresh ||
        ((snapshot.activeTab === 'patients' || snapshot.activeTab === 'add') &&
          (snapshot.patientsCount === 0 || Boolean(snapshot.patientsLoadError)))
      ) {
        fetchPatients('', {
          background: snapshot.patientsCount > 0 && !snapshot.patientsLoadError,
        });
      }
      if (shouldBackgroundRefresh && snapshot.openPatientId) {
        refreshPatientDetailsRef.current?.(snapshot.openPatientId, { background: true });
      }
    };

    scheduleMidnightRefresh();
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.clearTimeout(midnightTimeout);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [portalRole, selectedDate, fetchDashboardData, fetchPatients]);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      const tasks = [];
      if (selectedPatient) {
        tasks.push(refreshPatientDetails(selectedPatient.id));
      } else if (activeTab === 'today') {
        tasks.push(fetchDashboardData(selectedDate, { background: true, retries: 0 }));
      } else if (activeTab === 'patients') {
        tasks.push(fetchPatients(searchQuery, { silent: true, background: true, retries: 0 }));
      } else if (activeTab === 'add') {
        tasks.push(
          fetchPatients('', { silent: true, background: true, retries: 0 }),
          fetchCatalogServices()
        );
      } else if (activeTab === 'profile') {
        tasks.push(fetchClinicProfile(), fetchCatalogServices());
        setRevenueRefreshTick((prev) => prev + 1);
      } else {
        tasks.push(fetchDashboardData(selectedDate, { background: true, retries: 0 }));
      }
      const results = await Promise.allSettled(tasks);
      if (results.some((result) => result.status === 'rejected' || result.value === false)) {
        console.error('Refresh did not complete successfully for all data sources.');
      }
    } catch (error) {
      console.error("Yangilashda xatolik:", error);
    } finally {
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    if (
      portalRole === 'dentist' &&
      (activeTab === 'patients' || activeTab === 'add') &&
      (!hasLoadedPatientsRef.current || Boolean(patientsLoadError)) &&
      activePatientRequestsRef.current === 0
    ) {
      fetchPatients('');
    }
  }, [portalRole, activeTab, patientsLoadError, fetchPatients]);

  const openProfileEdit = () => {
    clearModalClosing('profileEdit');
    setProfileEditError('');
    setProfileEdit({
      doctor_name: doctorProfile.name,
      specialty: doctorProfile.specialty,
      clinic_name: doctorProfile.clinic,
      phone: doctorProfile.phone || '',
      telegram_username: doctorProfile.telegram_username
        ? `@${doctorProfile.telegram_username}`
        : '',
      avatar_data: doctorProfile.avatar || '',
    });
  };

  const finalizeCloseProfileEdit = () => {
    setProfileEdit(null);
    setProfileEditError('');
    clearModalClosing('profileEdit');
  };

  const closeProfileEdit = () => {
    if (isSavingProfile) return;
    startModalClosing('profileEdit');
  };

  const handleProfileAvatarUpload = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || isProcessingAvatar || isSavingProfile) return;

    setProfileEditError('');
    setIsProcessingAvatar(true);
    try {
      const compressedAvatar = await compressProfileImage(file, { maxSize: 256, quality: 0.82 });
      setProfileEdit((current) => current ? { ...current, avatar_data: compressedAvatar } : current);
    } catch (error) {
      console.warn('Could not process profile avatar:', error);
      setProfileEditError(t('photoUploadFailed'));
    } finally {
      setIsProcessingAvatar(false);
    }
  };

  const handleRemoveProfileAvatar = () => {
    setProfileEditError('');
    setProfileEdit((current) => current ? { ...current, avatar_data: '' } : current);
  };

  const showProfileSavedNotice = () => {
    window.clearTimeout(profileSuccessTimerRef.current);
    setProfileSuccessNotice(t('profileSavedSuccess'));
    profileSuccessTimerRef.current = window.setTimeout(() => {
      setProfileSuccessNotice('');
    }, 4500);
  };

  const handleSaveProfile = async (event) => {
    event.preventDefault();
    if (!profileEdit || isSavingProfile) return;

    const payload = {
      doctor_name: profileEdit.doctor_name.trim() || DEFAULT_DOCTOR_PROFILE.name,
      specialty: profileEdit.specialty.trim() || DEFAULT_DOCTOR_PROFILE.specialty,
      clinic_name: profileEdit.clinic_name.trim() || DEFAULT_DOCTOR_PROFILE.clinic,
      phone: profileEdit.phone.trim(),
      telegram_username: profileEdit.telegram_username.trim(),
      avatar_data: profileEdit.avatar_data || '',
    };

    setProfileEditError('');
    await runMutation({
      setSubmitting: setIsSavingProfile,
      execute: () => dentalApi.updateProfile(payload),
      verifyOnNetworkOrTimeout: async () => {
        const res = await dentalApi.getProfile({ timeout: 15000, maxDurationMs: 18000, retries: 0 });
        const fetched = res?.data;
        if (
          fetched &&
          fetched.doctor_name === payload.doctor_name &&
          fetched.clinic_name === payload.clinic_name
        ) {
          return { profile: fetched };
        }
        return null;
      },
      onSuccess: (response, verified) => {
        const saved = response?.data || verified?.profile || payload;
        setSharedProfile(saved);
        saveCachedProfile(saved);
        startModalClosing('profileEdit');
        showProfileSavedNotice();
      },
      onError: (err) => {
        console.error("Profilni saqlashda xatolik:", err);
        setProfileEditError(formatPaymentErrorMessage(err, t('profileSaveFailed')));
      },
      refreshTasks: () => [fetchClinicProfile()],
    });
  };

  const isAmbiguousPaymentNetworkError = (err) => {
    const status = err?.response?.status;
    return (
      err?.code === 'ECONNABORTED' ||
      err?.code === 'ERR_NETWORK' ||
      !err?.response ||
      status >= 500
    );
  };

  const runMutation = useCallback(async ({
    execute,
    setSubmitting,
    verifyOnNetworkOrTimeout,
    onSuccess,
    onError,
    refreshTasks = [],
  }) => {
    setSubmitting?.(true);
    let result = null;
    let verifiedResult = null;
    try {
      result = await execute();
    } catch (err) {
      if (verifyOnNetworkOrTimeout && isAmbiguousPaymentNetworkError(err)) {
        try {
          verifiedResult = await verifyOnNetworkOrTimeout(err);
        } catch (verifyErr) {
          console.warn('Mutation verification failed:', verifyErr);
        }
        if (!verifiedResult) {
          onError?.(err);
          return { ok: false, error: err };
        }
      } else {
        onError?.(err);
        return { ok: false, error: err };
      }
    } finally {
      setSubmitting?.(false);
    }

    onSuccess?.(result, verifiedResult);
    const tasks = typeof refreshTasks === 'function'
      ? refreshTasks(result, verifiedResult)
      : refreshTasks;
    if (Array.isArray(tasks) && tasks.length > 0) {
      await Promise.allSettled(tasks);
    } else if (tasks && typeof tasks.then === 'function') {
      await tasks;
    }
    return { ok: true, result, verified: Boolean(verifiedResult) };
  }, []);

  const handleStatusChange = async (id, newStatus) => {
    const targetAppointment = (todayData.results || []).find((item) => item.id === id)
      || (patientDetails?.appointments || []).find((item) => item.id === id);
    const targetPatientId = targetAppointment?.patient?.id ?? selectedPatient?.id ?? patientDetails?.id;

    const applyStatusToAppointment = (appointment, serverAppointment = null) => {
      if (appointment.id !== id) return appointment;
      if (serverAppointment && Array.isArray(serverAppointment.treatments)) {
        return {
          ...appointment,
          ...serverAppointment,
          patient: appointment.patient || serverAppointment.patient,
        };
      }
      return {
        ...appointment,
        status: newStatus,
        treatments: (appointment.treatments || []).map((treatment) => {
          if (newStatus === 'COMPLETED' && treatment.status !== 'CANCELLED') {
            return {
              ...treatment,
              status: 'COMPLETED',
              is_completed: true,
              performed_at: treatment.performed_at || new Date().toISOString(),
            };
          }
          if (newStatus === 'CANCELLED' && treatment.status !== 'CANCELLED') {
            return { ...treatment, status: 'CANCELLED', is_completed: false, is_paid: false };
          }
          return treatment;
        }),
      };
    };

    await runMutation({
      setSubmitting: (busy) => setAppointmentActionId(busy ? id : null),
      execute: () => dentalApi.updateAppointmentStatus(id, newStatus),
      verifyOnNetworkOrTimeout: async () => {
        const res = await dentalApi.getAppointmentsForDate(selectedDate, {
          timeout: 15000,
          maxDurationMs: 18000,
          retries: 0,
        });
        const list = Array.isArray(res.data) ? res.data : res.data?.results;
        const found = Array.isArray(list) ? list.find((item) => item.id === id) : null;
        return found?.status === newStatus ? { appointment: found } : null;
      },
      onSuccess: (response, verified) => {
        const serverAppointment = response?.data?.id === id ? response.data : verified?.appointment || null;
        setTodayData((current) => ({
          ...current,
          results: (current.results || []).map((item) => applyStatusToAppointment(item, serverAppointment)),
        }));
        setPatientDetails((current) => {
          if (!current || (targetPatientId && current.id !== targetPatientId)) return current;
          const nextAppointments = (current.appointments || []).map((item) =>
            applyStatusToAppointment(item, serverAppointment)
          );
          const updatedTreatmentMap = new Map();
          nextAppointments.forEach((appt) => {
            (appt.treatments || []).forEach((tr) => {
              updatedTreatmentMap.set(tr.id, {
                ...tr,
                appointment_time: tr.appointment_time || appt.appointment_time,
              });
            });
          });
          const seenTreatmentIds = new Set();
          const mappedTreatments = Array.isArray(current.treatments)
            ? current.treatments.map((tr) => {
                seenTreatmentIds.add(tr.id);
                return updatedTreatmentMap.get(tr.id) || tr;
              })
            : [];
          const addedTreatments = [];
          updatedTreatmentMap.forEach((tr, trId) => {
            if (!seenTreatmentIds.has(trId)) {
              addedTreatments.push(tr);
            }
          });
          const nextTreatments = Array.isArray(current.treatments)
            ? [...mappedTreatments, ...addedTreatments]
            : current.treatments;
          const completedById = new Map();
          [...(current.completed_treatments || []), ...(nextTreatments || [])].forEach((tr) => {
            if (!tr) return;
            const latest = updatedTreatmentMap.get(tr.id) || tr;
            if (latest.status === 'COMPLETED' || Boolean(latest.is_completed)) {
              completedById.set(latest.id, latest);
            } else {
              completedById.delete(latest.id);
            }
          });
          const nextDetails = {
            ...current,
            appointments: nextAppointments,
            ...(nextTreatments !== undefined ? { treatments: nextTreatments } : {}),
            ...(Array.isArray(current.completed_treatments)
              ? { completed_treatments: Array.from(completedById.values()) }
              : {}),
          };
          saveCachedPatientDetail(nextDetails);
          return nextDetails;
        });
        if (newStatus === 'COMPLETED' && targetPatientId && selectedPatient?.id === targetPatientId) {
          setPatientServiceTab('completed');
        }
      },
      onError: (err) => {
        console.error('Qabul holatini yangilashda xatolik:', err);
        alert(formatPaymentErrorMessage(err, t('statusUpdateFailed')));
      },
      refreshTasks: () => syncAllData({ patientId: targetPatientId }),
    });
  };

  const openAppointmentEdit = (appointment) => {
    clearModalClosing('appointmentEdit');
    const treatment = appointment.treatments?.find((item) => !item.is_paid)
      || appointment.treatments?.[0]
      || null;
    const activeCatalogNames = catalogServices
      .filter((svc) => svc.is_active !== false)
      .map((svc) => svc.name);
    setAppointmentEditError('');
    setAppointmentEdit({
      appointment,
      appointment_time: getLocalDateTimeValue(appointment.appointment_time),
      complaint_or_note: appointment.complaint_or_note || '',
      treatment_id: treatment?.id || '',
      procedure_name: treatment?.procedure_name || '',
      price: treatment?.price ?? '',
      customService: Boolean(treatment && !activeCatalogNames.includes(treatment.procedure_name)),
      hasTreatment: Boolean(treatment)
    });
  };

  const finalizeCloseAppointmentEdit = () => {
    setAppointmentEdit(null);
    setAppointmentEditError('');
    clearModalClosing('appointmentEdit');
  };

  const closeAppointmentEdit = () => {
    if (isSavingAppointment) return;
    startModalClosing('appointmentEdit');
  };

  const handleSaveAppointmentEdit = async (event) => {
    event.preventDefault();
    if (!appointmentEdit || isSavingAppointment) return;

    const editingId = appointmentEdit.appointment.id;
    const editingPatientId = appointmentEdit.appointment.patient?.id;
    const payload = {
      appointment_time: appointmentEdit.appointment_time,
      complaint_or_note: appointmentEdit.complaint_or_note,
    };
    if (appointmentEdit.procedure_name.trim() && appointmentEdit.price !== '') {
      payload.treatment_id = appointmentEdit.treatment_id || undefined;
      payload.procedure_name = appointmentEdit.procedure_name.trim();
      payload.price = appointmentEdit.price;
    }

    setAppointmentEditError('');
    await runMutation({
      setSubmitting: setIsSavingAppointment,
      execute: () => dentalApi.updateAppointment(editingId, payload),
      verifyOnNetworkOrTimeout: async () => {
        const res = await dentalApi.getAppointmentsForDate(selectedDate, {
          timeout: 15000,
          maxDurationMs: 18000,
          retries: 0,
        });
        const list = Array.isArray(res.data) ? res.data : res.data?.results;
        const found = Array.isArray(list) ? list.find((item) => item.id === editingId) : null;
        if (
          found &&
          getLocalDateTimeValue(found.appointment_time) === getLocalDateTimeValue(payload.appointment_time)
        ) {
          return { appointment: found };
        }
        return null;
      },
      onSuccess: (response, verified) => {
        const updatedAppointment = verified?.appointment || response?.data;
        if (updatedAppointment?.id) {
          setTodayData((current) => ({
            ...current,
            results: (current.results || []).map((item) =>
              item.id === updatedAppointment.id ? { ...item, ...updatedAppointment } : item
            ),
          }));
          setPatientDetails((current) =>
            current
              ? {
                  ...current,
                  appointments: (current.appointments || []).map((item) =>
                    item.id === updatedAppointment.id ? { ...item, ...updatedAppointment } : item
                  ),
                }
              : current
          );
        }
        startModalClosing('appointmentEdit');
      },
      onError: (error) => {
        console.error("Qabulni tahrirlashda xatolik:", error);
        setAppointmentEditError(formatPaymentErrorMessage(error, t('appointmentUpdateFailed')));
      },
      refreshTasks: () => syncAllData({ patientId: editingPatientId }),
    });
  };

  const handleCancelAppointment = async (appointment) => {
    if (appointment.status === 'CANCELLED' || appointmentActionId !== null) return;
    if (!window.confirm(t('confirmCancelAppointment'))) return;

    const targetPatientId = appointment.patient?.id ?? selectedPatient?.id;
    const cancelAppointmentAndTreatments = (item) => (
      item.id === appointment.id
        ? {
            ...item,
            status: 'CANCELLED',
            treatments: (item.treatments || []).map((treatment) => ({
              ...treatment,
              status: 'CANCELLED',
              is_paid: false,
            })),
          }
        : item
    );

    await runMutation({
      setSubmitting: (busy) => setAppointmentActionId(busy ? appointment.id : null),
      execute: () => dentalApi.cancelAppointment(appointment.id),
      verifyOnNetworkOrTimeout: async () => {
        const res = await dentalApi.getAppointmentsForDate(selectedDate, {
          timeout: 15000,
          maxDurationMs: 18000,
          retries: 0,
        });
        const list = Array.isArray(res.data) ? res.data : res.data?.results;
        const found = Array.isArray(list) ? list.find((item) => item.id === appointment.id) : null;
        return found?.status === 'CANCELLED' ? { appointment: found } : null;
      },
      onSuccess: () => {
        setTodayData((current) => ({
          ...current,
          results: (current.results || []).map(cancelAppointmentAndTreatments),
        }));
        setPatientDetails((current) => {
          if (!current || (targetPatientId && current.id !== targetPatientId)) return current;
          const nextDetails = {
            ...current,
            appointments: (current.appointments || []).map(cancelAppointmentAndTreatments),
          };
          saveCachedPatientDetail(nextDetails);
          return nextDetails;
        });
      },
      onError: (error) => {
        console.error("Qabulni bekor qilishda xatolik:", error);
        window.alert(formatPaymentErrorMessage(error, t('appointmentCancelFailed')));
      },
      refreshTasks: () => syncAllData({ patientId: targetPatientId }),
    });
  };

  const handleCreateAppointment = async (e) => {
    e.preventDefault();
    if (isCreatingAppointment) return;

    const pickedList = Array.isArray(newAppt.selectedServices) ? newAppt.selectedServices : [];
    const customName = newAppt.customService ? newAppt.procedure_name.trim() : '';
    const totalPriceNum = Number(newAppt.price);

    const treatmentsToCreate = [];
    if (pickedList.length > 0 && !customName) {
      const catalogSum = pickedList.reduce((acc, svc) => acc + Number(svc.price || 0), 0);
      const hasManualTotalOverride =
        Number.isFinite(totalPriceNum) &&
        totalPriceNum >= 0 &&
        Math.abs(totalPriceNum - catalogSum) > 0.01;
      pickedList.forEach((svc, idx) => {
        let itemPrice = Number(svc.price || 0);
        if (hasManualTotalOverride && idx === pickedList.length - 1) {
          const prevSum = pickedList
            .slice(0, idx)
            .reduce((acc, s) => acc + Number(s.price || 0), 0);
          itemPrice = Math.max(0, totalPriceNum - prevSum);
        }
        treatmentsToCreate.push({
          procedure_name: svc.name,
          price: String(itemPrice),
        });
      });
    } else if (pickedList.length > 0 && customName) {
      const catalogSum = pickedList.reduce((acc, svc) => acc + Number(svc.price || 0), 0);
      pickedList.forEach((svc) => {
        treatmentsToCreate.push({
          procedure_name: svc.name,
          price: String(Number(svc.price || 0)),
        });
      });
      const customPrice = Number.isFinite(totalPriceNum)
        ? Math.max(0, totalPriceNum - catalogSum)
        : 0;
      treatmentsToCreate.push({
        procedure_name: customName,
        price: String(customPrice),
      });
    } else if (newAppt.procedure_name.trim() && newAppt.price) {
      treatmentsToCreate.push({
        procedure_name: newAppt.procedure_name.trim(),
        price: newAppt.price,
      });
    }

    if (!newAppt.patient_id || !newAppt.appointment_time || treatmentsToCreate.length === 0 || !newAppt.price) {
      alert(t('appointmentFieldsRequired'));
      return;
    }

    const payload = {
      patient_id: newAppt.patient_id,
      ...(newAppt.doctor_id ? { doctor_id: Number(newAppt.doctor_id) } : {}),
      appointment_time: newAppt.appointment_time,
      complaint_or_note: newAppt.complaint_or_note,
      procedure_name: treatmentsToCreate[0].procedure_name,
      price: treatmentsToCreate[0].price,
      treatments: treatmentsToCreate,
    };

    await runMutation({
      setSubmitting: setIsCreatingAppointment,
      execute: () => dentalApi.planPatientService(payload),
      verifyOnNetworkOrTimeout: async () => {
        const res = await dentalApi.getPatientAppointments(payload.patient_id, {
          timeout: 15000,
          maxDurationMs: 18000,
          retries: 0,
        });
        const list = Array.isArray(res.data) ? res.data : res.data?.results;
        const targetTime = getLocalDateTimeValue(payload.appointment_time);
        const found = Array.isArray(list)
          ? list.find((item) => getLocalDateTimeValue(item.appointment_time) === targetTime)
          : null;
        return found ? { appointment: found } : null;
      },
      onSuccess: (response, verified) => {
        const createdAppointment = response?.data || verified?.appointment || null;
        setNewAppt({
          patient_id: '',
          doctor_id: currentMember?.id ? String(currentMember.id) : '',
          appointment_time: getLocalDateTimeValue(),
          complaint_or_note: '',
          procedure_name: '',
          price: '',
          customService: false,
          selectedServices: [],
        });
        setActiveTab('today');
        if (createdAppointment?.id) {
          const createdDate = getLocalDateString(new Date(createdAppointment.appointment_time));
          if (createdDate === selectedDate) {
            setTodayData((current) => {
              const existing = Array.isArray(current.results) ? current.results : [];
              if (existing.some((item) => item.id === createdAppointment.id)) return current;
              const nextResults = [...existing, createdAppointment].sort(
                (a, b) => new Date(a.appointment_time) - new Date(b.appointment_time)
              );
              return {
                ...current,
                count: nextResults.length,
                results: nextResults,
              };
            });
          }
        }
        alert(t('appointmentCreated'));
      },
      onError: (err) => {
        console.error("Qabul va xizmatni saqlashda xatolik:", err);
        alert(formatPaymentErrorMessage(err, t('appointmentSaveFailed')));
      },
      refreshTasks: () => syncAllData({ patientId: Number(payload.patient_id) }),
    });
  };

  const handleCreatePatient = async (e) => {
    e.preventDefault();
    setCreatePatientError('');

    if (!isValidUzbekPhone(newPatient.phone)) {
      setCreatePatientError(t('invalidPhone'));
      return;
    }
    if (!isBirthDateValid) {
      setCreatePatientError(t('invalidBirthDate'));
      return;
    }

    setIsCreatingPatient(true);

    try {
      await dentalApi.createPatient({
        ...newPatient,
        phone: normalizeUzbekPhoneForApi(newPatient.phone),
        telegram_username: normalizeTelegramUsernameForApi(newPatient.telegram_username),
        birth_date: normalizeDateForApi(newPatient.birth_date),
        medical_notes: newPatient.medical_notes.trim()
      });

      startModalClosing('newPatient');
      setIsBirthDateValid(true);
      setNewPatient({
        first_name: '',
        last_name: '',
        phone: '',
        telegram_username: '',
        birth_date: '',
        medical_notes: ''
      });
      setSearchQuery('');

      const refreshed = await fetchPatients('');
      if (!refreshed) {
        alert(t('patientRefreshFailed'));
      }
    } catch (err) {
      console.error("Bemorni saqlashda xatolik:", err);
      const responseData = err.response?.data;
      const message = typeof responseData === 'string'
        ? responseData
        : responseData
          ? Object.values(responseData).flat().join(' ')
          : t('patientSaveFailed');
      setCreatePatientError(message);
    } finally {
      setIsCreatingPatient(false);
    }
  };

  const openPatientModal = () => {
    clearModalClosing('newPatient');
    setCreatePatientError('');
    setIsPatientModalOpen(true);
  };

  const finalizeClosePatientModal = () => {
    setIsPatientModalOpen(false);
    setCreatePatientError('');
    clearModalClosing('newPatient');
  };

  const closePatientModal = () => {
    if (isCreatingPatient) return;
    startModalClosing('newPatient');
  };

  const syncPatientAcrossState = useCallback((patientData) => {
    if (!patientData?.id) return;

    const patchFields = {
      ...(patientData.balance_due !== undefined ? { balance_due: patientData.balance_due } : {}),
      ...(patientData.total_paid !== undefined ? { total_paid: patientData.total_paid } : {}),
      ...(patientData.total_cost !== undefined ? { total_cost: patientData.total_cost } : {}),
      ...(patientData.unpaid_services_count !== undefined
        ? { unpaid_services_count: patientData.unpaid_services_count }
        : {}),
      ...(patientData.telegram_linked !== undefined
        ? { telegram_linked: patientData.telegram_linked }
        : {}),
      ...(patientData.telegram_username !== undefined
        ? { telegram_username: patientData.telegram_username }
        : {}),
    };

    if (Array.isArray(patientData.appointments) || Array.isArray(patientData.payments)) {
      saveCachedPatientDetail(patientData);
    }

    const applyPatch = (list) => {
      if (!Array.isArray(list)) return list;
      let changed = false;
      const next = list.map((item) => {
        if (item.id !== patientData.id) return item;
        changed = true;
        return { ...item, ...patchFields };
      });
      return changed ? next : list;
    };

    setPatients((prev) => applyPatch(prev));
    setCachedPatients((prev) => {
      const next = applyPatch(prev);
      if (next !== prev) {
        saveCachedPatients(next);
      }
      return next;
    });
    setSelectedPatient((prev) => (prev?.id === patientData.id ? { ...prev, ...patchFields } : prev));
    setTodayData((prev) => {
      if (!Array.isArray(prev?.results) || Object.keys(patchFields).length === 0) return prev;
      let changed = false;
      const nextResults = prev.results.map((item) => {
        if (item.patient?.id !== patientData.id) return item;
        changed = true;
        return {
          ...item,
          patient: { ...item.patient, ...patchFields },
        };
      });
      return changed ? { ...prev, results: nextResults } : prev;
    });
  }, []);

  const openPatientDetails = async (patient) => {
    clearModalClosing('patientDetails');
    const requestId = ++patientDetailsRequestId.current;
    patientDetailsAbortRef.current?.abort();
    const abortController = new AbortController();
    patientDetailsAbortRef.current = abortController;

    const cachedDetail = getCachedPatientDetail(patient.id);
    const initialCardData = {
      ...(cachedDetail || {}),
      ...patient,
      appointments: cachedDetail?.appointments || patient.appointments || [],
      payments: cachedDetail?.payments || patient.payments || [],
      teeth: cachedDetail?.teeth || patient.teeth || [],
    };

    setSelectedPatient(patient);
    setPatientDetails(initialCardData);
    setPatientDetailsError('');
    setPatientDetailsErrorDetail('');
    setPatientDetailsLoading(true);
    setPatientServiceTab('planned');
    setOpenPatientSection(null);
    setShowCancelledPatient(false);
    setShowPaymentHistory(false);
    setShowAllPayments(false);
    setSavingToothNumber(null);
    setToothError('');
    setTelegramLinkLoading(false);
    setTelegramLinkData(null);
    setTelegramLinkError('');
    window.clearTimeout(paymentSuccessTimerRef.current);
    setPaymentSuccessNotice('');
    setServiceError('');
    setDiscountTarget(null);
    setDiscountError('');
    clearModalClosing('discount');

    try {
      const response = await dentalApi.getPatientDetail(patient.id, {
        timeout: 20000,
        maxDurationMs: 25000,
        retries: 1,
        retryDelayMs: 1500,
        signal: abortController.signal,
      });
      if (requestId === patientDetailsRequestId.current) {
        setPatientDetails(response.data);
        syncPatientAcrossState(response.data);
        setPatientDetailsError('');
        setPatientDetailsErrorDetail('');
      }
    } catch (err) {
      if (err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError') {
        return;
      }
      console.error("Bemor ma'lumotlarini yuklashda xatolik:", err);
      const isTimeoutOrNetwork =
        err?.code === 'ECONNABORTED' || err?.code === 'ERR_NETWORK' || !err?.response;
      if (!isTimeoutOrNetwork) {
        try {
          const fallbackResponse = await dentalApi.getPatientAppointments(patient.id, {
            timeout: 15000,
            maxDurationMs: 15000,
            retries: 0,
            signal: abortController.signal,
          });
          const fallbackAppointments = Array.isArray(fallbackResponse.data)
            ? fallbackResponse.data
            : fallbackResponse.data?.results;
          if (Array.isArray(fallbackAppointments) && requestId === patientDetailsRequestId.current) {
            setPatientDetails((current) => ({
              ...(current || initialCardData),
              appointments: fallbackAppointments,
            }));
            setPatientDetailsError('');
            setPatientDetailsErrorDetail('');
            return;
          }
        } catch (fallbackErr) {
          console.warn("Bemor qabullarini fallback orqali yuklab bo'lmadi:", fallbackErr);
        }
      }
      if (requestId === patientDetailsRequestId.current) {
        const status = err.response?.status;
        setPatientDetailsError(
          `${t('patientLoadFailed')}${status ? ` (${status})` : ''}`
        );
        setPatientDetailsErrorDetail(formatErrorDetail(err));
        if (err?.cachedPatientDetail) {
          setPatientDetails((current) => ({
            ...(current || {}),
            ...err.cachedPatientDetail,
          }));
        }
      }
    } finally {
      if (patientDetailsAbortRef.current === abortController) {
        patientDetailsAbortRef.current = null;
      }
      if (requestId === patientDetailsRequestId.current) {
        setPatientDetailsLoading(false);
      }
    }
  };

  const refreshPatientDetails = useCallback(async (patientId, { background = false } = {}) => {
    const [detailOutcome, patientsOutcome] = await Promise.allSettled([
      dentalApi.getPatientDetail(patientId),
      fetchPatients('', { background })
    ]);
    if (detailOutcome.status === 'fulfilled' && detailOutcome.value?.data) {
      setPatientDetails(detailOutcome.value.data);
      syncPatientAcrossState(detailOutcome.value.data);
    }
    return (
      detailOutcome.status === 'fulfilled' &&
      patientsOutcome.status === 'fulfilled' &&
      patientsOutcome.value === true
    );
  }, [fetchPatients, syncPatientAcrossState]);

  useEffect(() => {
    refreshPatientDetailsRef.current = refreshPatientDetails;
  }, [refreshPatientDetails]);

  const syncAllData = useCallback(async ({ patientId, date = selectedDate } = {}) => {
    const openPatientId = selectedPatient?.id ?? null;
    const detailIds = Array.from(
      new Set([openPatientId, patientId].filter(Boolean))
    );
    return Promise.allSettled([
      fetchDashboardData(date, { background: true }),
      fetchPatients('', { background: true }),
      fetchCatalogServices(),
      ...detailIds.map((id) =>
        dentalApi.getPatientDetail(id).then((res) => {
          if (res?.data) {
            if (openPatientId === id || patientDetails?.id === id) {
              setPatientDetails(res.data);
            }
            syncPatientAcrossState(res.data);
          }
          return res;
        })
      ),
    ]);
  }, [fetchCatalogServices, fetchDashboardData, fetchPatients, patientDetails?.id, selectedDate, selectedPatient?.id, syncPatientAcrossState]);

  useEffect(() => {
    const initData = getTelegramWebApp()?.initData || '';
    if (!initData) return;

    const searchParams = new URLSearchParams(window.location.search);
    const startParam = (
      getTelegramWebApp()?.initDataUnsafe?.start_param ||
      searchParams.get('tgWebAppStartParam') ||
      searchParams.get('start') ||
      ''
    ).trim();

    if (!startParam) return;

    let cancelled = false;
    dentalApi
      .linkTelegramWebApp(startParam, initData)
      .then((res) => {
        if (!cancelled && res?.data?.linked) {
          void syncAllData({ patientId: res.data.patient_id });
        }
      })
      .catch((error) => {
        console.warn('Telegram WebApp start_param ulashda xatolik:', error);
      });

    return () => {
      cancelled = true;
    };
  }, [syncAllData]);

  const handleSendAppointmentReminder = async (appointment) => {
    if (reminderActionId !== null) return;
    if (!appointment.patient?.telegram_linked) {
      if (appointment.patient?.id && !selectedPatient) {
        const listPatient = patients.find((item) => item.id === appointment.patient.id);
        openPatientDetails(listPatient || appointment.patient);
      }
      window.alert(t('telegramLinkRequired'));
      return;
    }

    setReminderActionId(appointment.id);
    let response;
    try {
      response = await dentalApi.sendAppointmentReminder(
        appointment.id,
        getTelegramWebApp()?.initData || ''
      );
    } catch (error) {
      console.error('Telegram eslatmasini yuborishda xatolik:', error);
      window.alert(formatPaymentErrorMessage(error, t('reminderSendFailed')));
      setReminderActionId(null);
      return;
    }

    const updatedReminderFields = {
      reminder_sent_at: response.data?.reminder_sent_at || new Date().toISOString(),
      reminded_at: response.data?.reminded_at || response.data?.reminder_sent_at || new Date().toISOString(),
      is_reminded: true,
    };

    setTodayData((current) => ({
      ...current,
      results: (current.results || []).map((item) =>
        item.id === appointment.id ? { ...item, ...updatedReminderFields } : item
      ),
    }));
    setPatientDetails((current) =>
      current
        ? {
            ...current,
            appointments: (current.appointments || []).map((item) =>
              item.id === appointment.id ? { ...item, ...updatedReminderFields } : item
            ),
          }
        : current
    );
    setReminderActionId(null);

    void Promise.allSettled([
      fetchDashboardData(selectedDate),
      appointment.patient?.id ? refreshPatientDetails(appointment.patient.id, { background: true }) : Promise.resolve(true),
    ]);
  };

  const handleGenerateTelegramLink = async () => {
    const targetPatientId = patientDetails?.id || selectedPatient?.id;
    if (!targetPatientId || telegramLinkLoading) return;
    setTelegramLinkLoading(true);
    setTelegramLinkError('');
    try {
      const response = await dentalApi.generatePatientTelegramLink(targetPatientId);
      const link = response?.data?.link || '';
      let copied = false;
      if (link && navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(link);
          copied = true;
        } catch {
          copied = false;
        }
      }
      setTelegramLinkData({
        link,
        copied,
        expiresAt: response?.data?.expires_at || null,
      });
    } catch (error) {
      console.error("Telegram bog'lash havolasini yaratishda xatolik:", error);
      setTelegramLinkError(formatPaymentErrorMessage(error, t('telegramLinkCopyFailed')));
    } finally {
      setTelegramLinkLoading(false);
    }
  };

  const parseTreatmentPriceInput = (rawValue) => {
    const cleaned = String(rawValue ?? '').trim().replace(/\s+/g, '');
    if (!cleaned) return Number.NaN;
    const normalized = cleaned.replace(/,/g, (match, offset, full) => {
      const after = full.slice(offset + 1);
      return /^\d{3}(?:,\d{3})*(?:\.\d+)?$/.test(after) ? '' : '.';
    });
    if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) return Number.NaN;
    const numeric = Number(normalized);
    return Number.isFinite(numeric) && numeric >= 0 ? numeric : Number.NaN;
  };

  const formatEditablePrice = (value) => {
    const num = Number(value ?? 0);
    if (!Number.isFinite(num)) return '';
    return Number.isInteger(num) ? String(num) : String(Math.round(num * 100) / 100);
  };

  const openServiceEditor = (service) => {
    setServiceCatalogError('');
    setServiceCatalogNotice('');
    setEditingServiceId(service.id);
    setServiceDraft({
      name: service.name || '',
      duration_minutes: String(service.duration_minutes || 30),
      price: formatEditablePrice(service.price),
    });
  };

  const cancelServiceEditor = () => {
    if (savingServiceId !== null) return;
    setEditingServiceId(null);
    setServiceDraft({ name: '', duration_minutes: '30', price: '' });
    setServiceCatalogError('');
  };

  const handleSaveCatalogService = async (event, service) => {
    event.preventDefault();
    if (!service || savingServiceId !== null) return;
    const parsedPrice = parseTreatmentPriceInput(serviceDraft.price);
    const parsedDuration = Number(serviceDraft.duration_minutes);
    const trimmedName = String(serviceDraft.name || '').trim();
    if (!trimmedName || !Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setServiceCatalogError(t('invalidPrice'));
      return;
    }
    const safeDuration = Number.isFinite(parsedDuration)
      ? Math.min(240, Math.max(15, Math.round(parsedDuration)))
      : (service.duration_minutes || 30);

    setServiceCatalogError('');
    setServiceCatalogNotice('');
    setSavingServiceId(service.id);
    try {
      const payload = {
        name: trimmedName,
        duration_minutes: safeDuration,
        price: parsedPrice.toFixed(2),
      };
      const isPlaceholder = typeof service.id === 'string' && service.id.startsWith('default-');
      const res = isPlaceholder
        ? await dentalApi.createService({
            key: service.key,
            ...payload,
            order: service.order || 0,
            is_active: true,
          })
        : await dentalApi.updateService(service.id, payload);
      if (res?.data) {
        setCatalogServices((current) => {
          const next = current.map((item) => (item.id === service.id ? res.data : item));
          saveCachedServices(next);
          return next;
        });
      }
      await fetchCatalogServices();
      setEditingServiceId(null);
      setServiceCatalogNotice(t('serviceSaved'));
    } catch (err) {
      console.error('Xizmat narxini saqlashda xatolik:', err);
      setServiceCatalogError(formatPaymentErrorMessage(err, t('serviceSaveFailed')));
    } finally {
      setSavingServiceId(null);
    }
  };

  const handleCreateCatalogService = async (event) => {
    event.preventDefault();
    if (isCreatingService) return;
    const parsedPrice = parseTreatmentPriceInput(newServiceDraft.price);
    const parsedDuration = Number(newServiceDraft.duration_minutes || 30);
    const trimmedName = String(newServiceDraft.name || '').trim();
    if (!trimmedName || !Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setServiceCatalogError(t('invalidPrice'));
      return;
    }
    const safeDuration = Number.isFinite(parsedDuration)
      ? Math.min(240, Math.max(15, Math.round(parsedDuration)))
      : 30;

    setServiceCatalogError('');
    setServiceCatalogNotice('');
    setIsCreatingService(true);
    try {
      const res = await dentalApi.createService({
        name: trimmedName,
        duration_minutes: safeDuration,
        price: parsedPrice.toFixed(2),
        is_active: true,
        order: catalogServices.length + 1,
      });
      if (res?.data) {
        setCatalogServices((current) => {
          const next = [...current, res.data];
          saveCachedServices(next);
          return next;
        });
      }
      setNewServiceDraft({ name: '', duration_minutes: '30', price: '' });
      setIsAddingServiceOpen(false);
      setServiceCatalogNotice(t('serviceSaved'));
    } catch (err) {
      console.error("Yangi xizmat qo'shishda xatolik:", err);
      setServiceCatalogError(formatPaymentErrorMessage(err, t('serviceSaveFailed')));
    } finally {
      setIsCreatingService(false);
    }
  };

  const handleDeleteCatalogService = async (service) => {
    if (!service || deletingServiceId !== null) return;
    if (typeof service.id === 'string' && service.id.startsWith('default-')) return;
    if (!window.confirm(t('serviceDeleteConfirm'))) return;

    setServiceCatalogError('');
    setServiceCatalogNotice('');
    setDeletingServiceId(service.id);
    try {
      await dentalApi.deleteService(service.id);
      setCatalogServices((current) => {
        const next = current.filter((item) => item.id !== service.id);
        saveCachedServices(next);
        return next;
      });
      if (editingServiceId === service.id) {
        setEditingServiceId(null);
      }
    } catch (err) {
      console.error("Xizmatni o'chirishda xatolik:", err);
      setServiceCatalogError(formatPaymentErrorMessage(err, t('serviceSaveFailed')));
    } finally {
      setDeletingServiceId(null);
    }
  };

  const getDiscountOriginalPrice = (treatment) =>
    Number(treatment?.original_price ?? treatment?.price ?? 0);

  const openDiscountModal = (treatment) => {
    if (!treatment || treatment.is_paid || isSavingDiscount) return;
    clearModalClosing('discount');
    const orig = getDiscountOriginalPrice(treatment);
    const curr = Number(treatment.price ?? 0);
    const savedMode = treatment.discount_type === 'AMOUNT' ? 'AMOUNT' : 'PERCENT';
    const savedVal = Number(treatment.discount_value || 0);
    const diff = Math.max(0, orig - curr);
    const pct = savedMode === 'PERCENT' && savedVal > 0
      ? savedVal
      : (orig > 0 ? Math.round((diff / orig) * 10000) / 100 : 0);

    setDiscountTarget(treatment);
    setDiscountMode(savedMode);
    setDiscountPercentDraft(diff > 0 ? String(pct) : '');
    setDiscountAmountDraft(diff > 0 ? String(Math.round(diff)) : '');
    setDiscountFinalPriceDraft(formatEditablePrice(curr));
    setDiscountError('');
    setServiceError('');
  };

  const finalizeCloseDiscountModal = () => {
    setDiscountTarget(null);
    setDiscountMode('PERCENT');
    setDiscountPercentDraft('');
    setDiscountAmountDraft('');
    setDiscountFinalPriceDraft('');
    setDiscountError('');
    clearModalClosing('discount');
  };

  const closeDiscountModal = () => {
    if (isSavingDiscount) return;
    startModalClosing('discount');
  };

  const handleDiscountPercentChange = (rawPercent) => {
    setDiscountError('');
    setDiscountPercentDraft(rawPercent);
    if (!discountTarget) return;
    const orig = getDiscountOriginalPrice(discountTarget);
    const cleaned = String(rawPercent ?? '').trim().replace(',', '.');
    if (!cleaned) {
      setDiscountAmountDraft('');
      setDiscountFinalPriceDraft(formatEditablePrice(orig));
      return;
    }
    const numeric = Number(cleaned);
    if (!Number.isFinite(numeric)) return;
    const clampedPct = Math.min(100, Math.max(0, numeric));
    const discAmt = Math.round((orig * clampedPct) / 100);
    const finalVal = Math.max(0, orig - discAmt);
    setDiscountAmountDraft(String(discAmt));
    setDiscountFinalPriceDraft(formatEditablePrice(finalVal));
  };

  const handleDiscountAmountChange = (rawAmount) => {
    setDiscountError('');
    setDiscountAmountDraft(rawAmount);
    if (!discountTarget) return;
    const orig = getDiscountOriginalPrice(discountTarget);
    const cleaned = String(rawAmount ?? '').trim();
    if (!cleaned) {
      setDiscountPercentDraft('');
      setDiscountFinalPriceDraft(formatEditablePrice(orig));
      return;
    }
    const parsedAmt = parseTreatmentPriceInput(cleaned);
    if (!Number.isFinite(parsedAmt)) return;
    const clampedAmt = Math.min(orig, Math.max(0, parsedAmt));
    const finalVal = Math.max(0, orig - clampedAmt);
    const pct = orig > 0 ? Math.round((clampedAmt / orig) * 10000) / 100 : 0;
    setDiscountPercentDraft(String(pct));
    setDiscountFinalPriceDraft(formatEditablePrice(finalVal));
  };

  const handleDiscountFinalPriceChange = (rawFinal) => {
    setDiscountError('');
    setDiscountFinalPriceDraft(rawFinal);
    if (!discountTarget) return;
    const orig = getDiscountOriginalPrice(discountTarget);
    const parsedFinal = parseTreatmentPriceInput(rawFinal);
    if (!Number.isFinite(parsedFinal)) return;
    const diff = Math.max(0, orig - parsedFinal);
    const pct = orig > 0 ? Math.round((diff / orig) * 10000) / 100 : 0;
    setDiscountAmountDraft(diff > 0 ? String(Math.round(diff)) : '0');
    setDiscountPercentDraft(diff > 0 ? String(pct) : '0');
  };

  const handleSaveDiscount = async (event, overridePayload = null) => {
    if (event) event.preventDefault();
    if (!selectedPatient || !discountTarget || discountTarget.is_paid || isSavingDiscount) return;

    const orig = getDiscountOriginalPrice(discountTarget);
    let payload = overridePayload;
    let targetNumericPrice = Number(overridePayload?.price ?? 0);

    if (!payload) {
      const parsedFinal = parseTreatmentPriceInput(discountFinalPriceDraft);
      if (!Number.isFinite(parsedFinal) || parsedFinal < 0) {
        setDiscountError(t('invalidPrice'));
        return;
      }
      targetNumericPrice = parsedFinal;
      if (parsedFinal < orig - 0.001) {
        const diff = Math.max(0, orig - parsedFinal);
        const rawPct = Number(String(discountPercentDraft ?? '').trim().replace(',', '.'));
        const pct = Number.isFinite(rawPct) && rawPct > 0
          ? Math.min(100, rawPct)
          : (orig > 0 ? Math.round((diff / orig) * 10000) / 100 : 0);
        const usePercent = discountMode === 'PERCENT' && pct > 0;
        payload = {
          price: parsedFinal.toFixed(2),
          original_price: orig.toFixed(2),
          discount_type: usePercent ? 'PERCENT' : 'AMOUNT',
          discount_value: (usePercent ? pct : diff).toFixed(2),
        };
      } else {
        payload = {
          price: parsedFinal.toFixed(2),
          original_price: null,
          discount_type: 'NONE',
          discount_value: '0.00',
        };
      }
    }

    const treatmentId = discountTarget.id;
    const targetPatientId = selectedPatient.id;
    setDiscountError('');
    setServiceError('');

    await runMutation({
      setSubmitting: setIsSavingDiscount,
      execute: () => dentalApi.updateTreatment(treatmentId, payload),
      verifyOnNetworkOrTimeout: async () => {
        const res = await dentalApi.getPatientDetail(targetPatientId, {
          timeout: 15000,
          maxDurationMs: 18000,
          retries: 0,
        });
        const freshDetail = res?.data;
        const matched = (freshDetail?.appointments || [])
          .flatMap((appointment) => appointment.treatments || [])
          .find(
            (item) =>
              item.id === treatmentId &&
              Math.abs(Number(item.price || 0) - targetNumericPrice) < 0.01
          );
        return matched ? { freshDetail, updatedTreatment: matched } : null;
      },
      onSuccess: (response, verified) => {
        if (verified?.freshDetail) {
          setPatientDetails(verified.freshDetail);
          syncPatientAcrossState(verified.freshDetail);
        } else {
          const updatedTreatment = response?.data || { id: treatmentId, ...payload };
          const applyUpdated = (item) =>
            item && item.id === treatmentId
              ? { ...item, ...updatedTreatment }
              : item;

          setPatientDetails((current) => {
            if (!current || current.id !== targetPatientId) return current;
            const nextAppointments = (current.appointments || []).map((appointment) => ({
              ...appointment,
              treatments: (appointment.treatments || []).map(applyUpdated),
            }));
            const nextTreatments = Array.isArray(current.treatments)
              ? current.treatments.map(applyUpdated)
              : current.treatments;
            const nextCompleted = Array.isArray(current.completed_treatments)
              ? current.completed_treatments.map(applyUpdated)
              : current.completed_treatments;
            const nextTotalCost = nextAppointments
              .filter((appt) => appt.status !== 'CANCELLED')
              .flatMap((appt) => appt.treatments || [])
              .filter((tr) => tr.status === 'COMPLETED' || Boolean(tr.is_completed))
              .reduce((sum, tr) => sum + Number(tr.price || 0), 0);

            const nextDetail = {
              ...current,
              appointments: nextAppointments,
              treatments: nextTreatments,
              completed_treatments: nextCompleted,
              total_cost: nextTotalCost.toFixed(2),
            };
            saveCachedPatientDetail(nextDetail);
            return nextDetail;
          });

          setTodayData((current) => ({
            ...current,
            results: (current.results || []).map((appointment) => ({
              ...appointment,
              treatments: (appointment.treatments || []).map(applyUpdated),
            })),
          }));
        }

        startModalClosing('discount');
      },
      onError: (err) => {
        console.error('Chegirmani saqlashda xatolik:', err);
        setDiscountError(formatPaymentErrorMessage(err, t('discountSaveFailed')));
      },
      refreshTasks: () => syncAllData({ patientId: targetPatientId }),
    });
  };

  const handleCompleteTreatment = async (treatmentId) => {
    if (!selectedPatient || serviceActionId !== null) return;
    const targetPatientId = selectedPatient.id;
    setServiceError('');

    await runMutation({
      setSubmitting: (busy) => setServiceActionId(busy ? treatmentId : null),
      execute: () => dentalApi.updateTreatmentStatus(treatmentId, 'COMPLETED'),
      verifyOnNetworkOrTimeout: async () => {
        const res = await dentalApi.getPatientDetail(targetPatientId, {
          timeout: 15000,
          maxDurationMs: 18000,
          retries: 0,
        });
        const freshDetail = res?.data;
        const completedTreatment = (freshDetail?.appointments || [])
          .flatMap((appointment) => appointment.treatments || [])
          .find((item) => item.id === treatmentId && item.status === 'COMPLETED');
        return completedTreatment ? { freshDetail, updatedTreatment: completedTreatment } : null;
      },
      onSuccess: (response, verified) => {
        if (verified?.freshDetail) {
          setPatientDetails(verified.freshDetail);
          syncPatientAcrossState(verified.freshDetail);
          return;
        }
        const updatedTreatment = response?.data || null;
        let completedAppointmentId = updatedTreatment?.appointment || null;
        let appointmentCompletedAll = false;
        setPatientDetails((current) => {
          if (!current || current.id !== targetPatientId) return current;
          const nextAppointments = (current.appointments || []).map((appointment) => {
            const containsTreatment = (appointment.treatments || []).some(
              (item) => item.id === treatmentId
            );
            if (!containsTreatment) return appointment;
            completedAppointmentId = appointment.id;
            const nextTreatments = (appointment.treatments || []).map((item) =>
              item.id === treatmentId
                ? {
                    ...item,
                    ...(updatedTreatment || {}),
                    status: 'COMPLETED',
                    performed_at: updatedTreatment?.performed_at || new Date().toISOString(),
                  }
                : item
            );
            const hasRemainingUnfinished = nextTreatments.some(
              (item) => item.status !== 'COMPLETED' && item.status !== 'CANCELLED'
            );
            appointmentCompletedAll = !hasRemainingUnfinished && appointment.status !== 'CANCELLED';
            return {
              ...appointment,
              status: appointmentCompletedAll ? 'COMPLETED' : appointment.status,
              treatments: nextTreatments,
            };
          });
          const nextDetails = {
            ...current,
            appointments: nextAppointments,
          };
          saveCachedPatientDetail(nextDetails);
          return nextDetails;
        });
        if (completedAppointmentId) {
          setTodayData((current) => ({
            ...current,
            results: (current.results || []).map((item) => {
              if (item.id !== completedAppointmentId) return item;
              const nextTreatments = (item.treatments || []).map((tr) =>
                tr.id === treatmentId
                  ? {
                      ...tr,
                      ...(updatedTreatment || {}),
                      status: 'COMPLETED',
                      performed_at: updatedTreatment?.performed_at || new Date().toISOString(),
                    }
                  : tr
              );
              const allFinished = !nextTreatments.some(
                (tr) => tr.status !== 'COMPLETED' && tr.status !== 'CANCELLED'
              );
              return {
                ...item,
                status: allFinished && item.status !== 'CANCELLED' ? 'COMPLETED' : item.status,
                treatments: nextTreatments,
              };
            }),
          }));
        }
      },
      onError: (err) => {
        console.error("Xizmat holatini yangilashda xatolik:", err);
        setServiceError(formatPaymentErrorMessage(err, t('serviceCompleteFailed')));
      },
      refreshTasks: () => syncAllData({ patientId: targetPatientId }),
    });
  };

  const showBalanceTopUpSuccess = () => {
    window.clearTimeout(paymentSuccessTimerRef.current);
    setPaymentSuccessNotice(t('balanceTopUpSuccess'));
    paymentSuccessTimerRef.current = window.setTimeout(() => {
      setPaymentSuccessNotice('');
    }, 5000);
  };

  const handleSavePayment = async (e) => {
    e.preventDefault();
    if (!patientDetails || !paymentTarget || isSavingPayment) return;

    const targetType = paymentTarget.type;
    if (targetType !== 'deposit' && targetType !== 'treatment') return;

    const targetPatientId = patientDetails.id;
    const targetTreatmentId = paymentTarget.treatment?.id || null;
    const previousBalance = Number(patientDetails.balance_due || 0);
    const previousPaymentIds = new Set((patientDetails.payments || []).map((item) => item.id));
    const submittedAmount = Number(String(paymentAmount).trim().replace(/\s+/g, '').replace(',', '.')) || 0;

    setPaymentError('');
    setPaymentStatusNotice('');
    setPaymentCheckout(null);

    await runMutation({
      setSubmitting: setIsSavingPayment,
      execute: () => (
        targetType === 'deposit'
          ? dentalApi.topUpBalance({
              patient: targetPatientId,
              amount_paid: paymentAmount,
              payment_method: paymentMethod,
              note: getDepositHistoryTitle({ payment_method: paymentMethod }, t)
            })
          : dentalApi.payTreatment(targetTreatmentId)
      ),
      verifyOnNetworkOrTimeout: async () => {
        setPaymentStatusNotice(t('verifyingPaymentStatus'));
        const [detailOutcome, patientsOutcome] = await Promise.allSettled([
          dentalApi.getPatientDetail(targetPatientId, {
            timeout: 15000,
            maxDurationMs: 18000,
            retries: 0,
          }),
          dentalApi.getPatients('', {
            timeout: 15000,
            maxDurationMs: 18000,
            retries: 0,
          }),
        ]);
        const freshDetail =
          detailOutcome.status === 'fulfilled' ? detailOutcome.value?.data : null;
        const patientsPayload =
          patientsOutcome.status === 'fulfilled' ? patientsOutcome.value?.data : null;
        const freshPatientsList = Array.isArray(patientsPayload)
          ? patientsPayload
          : patientsPayload?.results;
        if (Array.isArray(freshPatientsList)) {
          setPatients(freshPatientsList);
          setCachedPatients(freshPatientsList);
          saveCachedPatients(freshPatientsList);
        }
        const freshListPatient = Array.isArray(freshPatientsList)
          ? freshPatientsList.find((item) => item.id === targetPatientId)
          : null;

        if (targetType === 'deposit') {
          const verifiedBalance = Number(
            freshDetail?.balance_due ?? freshListPatient?.balance_due ?? previousBalance
          );
          const hasNewMatchingDeposit = (freshDetail?.payments || []).some(
            (item) =>
              !previousPaymentIds.has(item.id) &&
              !item.treatment &&
              Math.abs(Number(item.amount_paid || 0) - submittedAmount) < 0.01
          );
          if ((freshDetail || freshListPatient) && (verifiedBalance > previousBalance + 0.001 || hasNewMatchingDeposit)) {
            return { freshDetail, freshListPatient };
          }
          return null;
        }

        const paidTreatment = (freshDetail?.appointments || [])
          .flatMap((appointment) => appointment.treatments || [])
          .find((item) => item.id === targetTreatmentId && item.is_paid);
        const hasTreatmentPayment = (freshDetail?.payments || []).some(
          (item) => item.treatment === targetTreatmentId
        );
        if (freshDetail && (paidTreatment || hasTreatmentPayment)) {
          return { freshDetail, freshListPatient };
        }
        return null;
      },
      onSuccess: (paymentRes, verified) => {
        if (verified?.freshDetail) {
          setPatientDetails(verified.freshDetail);
          syncPatientAcrossState(verified.freshDetail);
        } else if (verified?.freshListPatient) {
          setPatientDetails((current) => ({
            ...(current || {}),
            balance_due: verified.freshListPatient.balance_due,
            total_paid: verified.freshListPatient.total_paid,
          }));
          syncPatientAcrossState(verified.freshListPatient);
        } else {
          const savedPayment = paymentRes?.data || null;
          if (savedPayment) {
            const paidTreatmentId = savedPayment.treatment || targetTreatmentId;
            const optimisticPatientUpdate = {
              id: targetPatientId,
              ...(savedPayment.patient_balance_due !== undefined ? { balance_due: savedPayment.patient_balance_due } : {}),
              ...(savedPayment.patient_total_paid !== undefined ? { total_paid: savedPayment.patient_total_paid } : {}),
              ...(savedPayment.patient_total_cost !== undefined ? { total_cost: savedPayment.patient_total_cost } : {}),
              ...(savedPayment.patient_unpaid_services_count !== undefined
                ? { unpaid_services_count: savedPayment.patient_unpaid_services_count }
                : {}),
            };
            setPatientDetails((current) => {
              if (!current || current.id !== targetPatientId) return current;
              const existingPayments = Array.isArray(current.payments) ? current.payments : [];
              const hasSavedPayment = existingPayments.some((item) => item.id === savedPayment.id);
              const nextAppointments =
                targetType === 'treatment' && paidTreatmentId
                  ? (current.appointments || []).map((appointment) => ({
                      ...appointment,
                      treatments: (appointment.treatments || []).map((item) =>
                        item.id === paidTreatmentId ? { ...item, is_paid: true } : item
                      ),
                    }))
                  : current.appointments;
              const nextDetail = {
                ...current,
                ...optimisticPatientUpdate,
                appointments: nextAppointments,
                payments: hasSavedPayment ? existingPayments : [savedPayment, ...existingPayments],
              };
              saveCachedPatientDetail(nextDetail);
              return nextDetail;
            });
            if (targetType === 'treatment' && paidTreatmentId) {
              setTodayData((current) => ({
                ...current,
                results: (current.results || []).map((appointment) => ({
                  ...appointment,
                  treatments: (appointment.treatments || []).map((item) =>
                    item.id === paidTreatmentId ? { ...item, is_paid: true } : item
                  ),
                })),
              }));
            }
            syncPatientAcrossState(optimisticPatientUpdate);
          }
        }

        setPaymentStatusNotice('');
        setPaymentError('');
        const checkoutUrl = paymentRes?.data?.payment_url;
        if (targetType === 'deposit' && checkoutUrl) {
          setPaymentCheckout({
            paymentUrl: checkoutUrl,
            orderId: paymentRes?.data?.order_id || paymentRes?.data?.payment?.order_id || '',
            method: paymentRes?.data?.payment_method || paymentMethod,
          });
          openExternalPaymentUrl(checkoutUrl);
          return;
        }
        startModalClosing('payment');
        setPaymentAmount('');
        setPaymentMethod('CASH');
        setPaymentCheckout(null);
        if (targetType === 'deposit') {
          showBalanceTopUpSuccess();
        }
      },
      onError: (err) => {
        console.error("To'lovni saqlashda xatolik:", err);
        setPaymentStatusNotice('');
        setPaymentError(
          formatPaymentErrorMessage(
            err,
            isAmbiguousPaymentNetworkError(err) ? t('paymentNotConfirmedRetry') : t('paymentSaveFailed')
          )
        );
      },
      refreshTasks: () => syncAllData({ patientId: targetPatientId }),
    });
  };

  const openPaymentModal = (target, initialAmount = '') => {
    clearModalClosing('payment');
    setPaymentAmount(initialAmount);
    setPaymentMethod('CASH');
    setPaymentError('');
    setPaymentStatusNotice('');
    setPaymentCheckout(null);
    setPaymentTarget(target);
  };

  const openAppointmentPayment = async (appointment) => {
    clearModalClosing('payment');
    const patientSummary = appointment.patient || {};
    const listMatch = patients.find((item) => item.id === patientSummary.id) || {};
    const cachedDetail = getCachedPatientDetail(patientSummary.id) || {};
    const initialPatient = {
      ...cachedDetail,
      ...patientSummary,
      ...listMatch,
      appointments: cachedDetail.appointments || [],
      payments: cachedDetail.payments || [],
    };
    const unpaidTreatments = (appointment.treatments || []).filter(
      (item) => !item.is_paid && item.status !== 'CANCELLED'
    );

    setPatientDetails(initialPatient);
    setPatientDetailsError('');
    setPatientDetailsLoading(true);
    setPatientServiceTab('planned');
    setOpenPatientSection(null);
    setShowCancelledPatient(false);
    setShowAllPayments(false);
    window.clearTimeout(paymentSuccessTimerRef.current);
    setPaymentSuccessNotice('');
    setServiceError('');
    setDiscountTarget(null);
    setDiscountError('');
    clearModalClosing('discount');
    setPaymentError('');
    setPaymentCheckout(null);
    setPaymentAmount('');
    setPaymentMethod('CASH');
    if (unpaidTreatments.length === 1) {
      setPaymentTarget({ type: 'treatment', treatment: unpaidTreatments[0] });
    } else {
      setPaymentTarget({ type: 'appointment', appointment });
    }

    try {
      const response = await dentalApi.getPatient(patientSummary.id);
      setPatientDetails(response.data);
      syncPatientAcrossState(response.data);
    } catch (err) {
      console.error("To'lov uchun bemor ma'lumotlarini yuklashda xatolik:", err);
      if (!initialPatient.id) {
        setPaymentTarget(null);
        clearModalClosing('payment');
        setPatientDetailsError(t('patientLoadFailed'));
      }
    } finally {
      setPatientDetailsLoading(false);
    }
  };

  const finalizeClosePaymentModal = () => {
    setPaymentTarget(null);
    setPaymentAmount('');
    setPaymentMethod('CASH');
    setPaymentStatusNotice('');
    setPaymentError('');
    setPaymentCheckout(null);
    clearModalClosing('payment');
  };

  const closePaymentModal = () => {
    if (isSavingPayment) return;
    startModalClosing('payment');
  };

  const finalizeClosePatientDetails = () => {
    window.clearTimeout(paymentSuccessTimerRef.current);
    patientDetailsRequestId.current += 1;
    patientDetailsAbortRef.current?.abort();
    patientDetailsAbortRef.current = null;
    setSelectedPatient(null);
    setPatientDetails(null);
    setPatientDetailsLoading(false);
    setPatientDetailsError('');
    setPatientDetailsErrorDetail('');
    setPaymentStatusNotice('');
    setPaymentSuccessNotice('');
    setServiceError('');
    setDiscountTarget(null);
    setDiscountError('');
    setShowPaymentHistory(false);
    setShowAllPayments(false);
    setSavingToothNumber(null);
    setToothError('');
    setTelegramLinkLoading(false);
    setTelegramLinkData(null);
    setTelegramLinkError('');
    setPaymentTarget(null);
    clearModalClosing('patientDetails');
    clearModalClosing('payment');
    clearModalClosing('discount');
  };

  const closePatientDetails = () => {
    if (
      serviceActionId !== null ||
      isSavingDiscount ||
      isSavingPayment ||
      savingToothNumber !== null
    ) {
      return;
    }
    startModalClosing('patientDetails');
  };

  const handleUpdatePatientTooth = async ({ tooth_number, status, note = '' }) => {
    const targetPatientId = patientDetails?.id || selectedPatient?.id;
    if (!targetPatientId) return false;
    const normalizedToothNumber = Number(tooth_number);
    const existingTeeth = patientDetails?.teeth || [];
    const fallbackNextTeeth = [
      ...existingTeeth.filter((item) => Number(item.tooth_number) !== normalizedToothNumber),
      { tooth_number: normalizedToothNumber, status, note },
    ];

    setToothError('');
    setSavingToothNumber(normalizedToothNumber);

    try {
      const response = await dentalApi.updatePatientTooth(targetPatientId, {
        tooth_number: normalizedToothNumber,
        status,
        note,
      });
      const updatedTeeth = Array.isArray(response?.data?.teeth)
        ? response.data.teeth
        : fallbackNextTeeth;
      setPatientDetails((current) => {
        if (!current || Number(current.id) !== Number(targetPatientId)) return current;
        const nextDetail = { ...current, teeth: updatedTeeth };
        saveCachedPatientDetail(nextDetail);
        return nextDetail;
      });
      setSelectedPatient((prev) =>
        prev && Number(prev.id) === Number(targetPatientId)
          ? { ...prev, teeth: updatedTeeth }
          : prev
      );
      return true;
    } catch (err) {
      console.error("Tish holatini saqlashda xatolik:", err);
      setToothError(formatPaymentErrorMessage(err, t('toothSaveFailed')));
      return false;
    } finally {
      setSavingToothNumber(null);
    }
  };

  useEffect(() => {
    if (!showPaymentHistory || !paymentHistoryRef.current) return undefined;
    return scheduleScrollExpandedIntoView(paymentHistoryRef.current);
  }, [showPaymentHistory]);

  useEffect(() => {
    if (!showOverdueAppointments || !overdueSectionRef.current) return undefined;
    return scheduleScrollExpandedIntoView(overdueSectionRef.current);
  }, [showOverdueAppointments]);

  useEffect(() => {
    if (!showCancelledToday || !cancelledTodayRef.current) return undefined;
    return scheduleScrollExpandedIntoView(cancelledTodayRef.current);
  }, [showCancelledToday]);

  useEffect(() => {
    if (!showCancelledPatient || !cancelledPatientRef.current) return undefined;
    return scheduleScrollExpandedIntoView(cancelledPatientRef.current);
  }, [showCancelledPatient]);

  useEffect(() => {
    if (!isAddingServiceOpen || !addServiceFormRef.current) return undefined;
    return scheduleScrollExpandedIntoView(addServiceFormRef.current);
  }, [isAddingServiceOpen]);

  useEffect(() => {
    if (!editingServiceId || !editServiceFormRef.current) return undefined;
    return scheduleScrollExpandedIntoView(editServiceFormRef.current);
  }, [editingServiceId]);

  const patientSearchSource = searchQuery.trim()
    ? Array.from(
        new Map([...cachedPatients, ...patients].map((item) => [item.id, item])).values()
      )
    : patients;
  const isPatientDebtor = (patient) =>
    Number(patient?.balance_due || 0) < 0 || Number(patient?.unpaid_services_count || 0) > 0;
  const searchedPatients = filterPatients(patientSearchSource, searchQuery);
  const debtorsCount = searchedPatients.filter(isPatientDebtor).length;
  const filteredPatients =
    patientFilter === 'debtors'
      ? searchedPatients.filter(isPatientDebtor)
      : searchedPatients;
  const activeTodayAppointments = (todayData.results || []).filter(
    (item) => item.status !== 'CANCELLED'
  );
  const cancelledTodayAppointments = (todayData.results || []).filter(
    (item) => item.status === 'CANCELLED'
  );
  const activePatientAppointments = (patientDetails?.appointments || []).filter(
    (appointment) => appointment.status !== 'CANCELLED' && appointment.status !== 'COMPLETED'
  );
  const cancelledPatientAppointments = (patientDetails?.appointments || []).filter(
    (appointment) => appointment.status === 'CANCELLED'
  );
  const patientPayments = patientDetails?.payments || [];
  const visiblePayments = showAllPayments ? patientPayments : patientPayments.slice(0, 5);
  const patientTreatments = (() => {
    const byId = new Map();
    (patientDetails?.appointments || []).forEach((appointment) => {
      if (appointment.status === 'CANCELLED') return;
      (appointment.treatments || []).forEach((treatment) => {
        if (treatment.status === 'CANCELLED') return;
        byId.set(treatment.id, {
          ...treatment,
          appointment_time: treatment.appointment_time || appointment.appointment_time,
        });
      });
    });
    [...(patientDetails?.treatments || []), ...(patientDetails?.completed_treatments || [])].forEach((treatment) => {
      if (!treatment || treatment.status === 'CANCELLED') return;
      if (!byId.has(treatment.id)) {
        byId.set(treatment.id, treatment);
      }
    });
    return Array.from(byId.values());
  })();
  const visibleTreatments = patientTreatments.filter((treatment) =>
    patientServiceTab === 'planned'
      ? treatment.status === 'PLANNED' && !treatment.is_completed
      : treatment.status === 'COMPLETED' || Boolean(treatment.is_completed)
  );

  const renderPaymentMethodSelector = () => (
    <div>
      <p className="mb-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
        {t('paymentMethod')}
      </p>
      <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-teal-100/80 bg-white/55 p-1 backdrop-blur-md dark:border-teal-300/14 dark:bg-[#0b1b24]/82 sm:grid-cols-4">
        {PAYMENT_METHOD_OPTIONS.map((option) => {
          const MethodIcon = option.Icon;
          const isSelected = paymentMethod === option.value;
          return (
            <button
              key={option.value}
              type="button"
              onClick={() => setPaymentMethod(option.value)}
              disabled={isSavingPayment}
              aria-pressed={isSelected}
              className={`flex items-center justify-center gap-1 rounded-xl px-2 py-2 text-xs font-semibold transition ${
                isSelected
                  ? 'bg-white/85 text-sky-700 shadow-sm dark:bg-white/15 dark:text-sky-300'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              <MethodIcon className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{t(option.labelKey)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );

  const renderTodayAppointmentCard = (item, { showDate = false, keyPrefix = '' } = {}) => {
    const statusBadge = getAppointmentStatusBadge(item.status, t, item.appointment_time);
    const activeTreatments = (item.treatments || []).filter((tr) => tr.status !== 'CANCELLED');
    const allTreatmentsPaid = activeTreatments.length > 0 && activeTreatments.every((tr) => tr.is_paid);
    const isMenuOpen = openAppointmentMenuId === item.id;
    const isCardBusy = appointmentActionId === item.id || reminderActionId === item.id;

    const cardActions = [];
    if (item.status !== 'CANCELLED') {
      if (item.status !== 'COMPLETED') {
        cardActions.push({
          id: 'complete',
          label: t('finish'),
          Icon: CheckCircle2,
          tone: 'emerald',
          disabled: appointmentActionId !== null,
          onClick: () => handleStatusChange(item.id, 'COMPLETED'),
        });
      }
      if (!allTreatmentsPaid) {
        cardActions.push({
          id: 'payment',
          label: t('makePayment'),
          Icon: Wallet,
          tone: 'emerald',
          disabled: isSavingPayment,
          onClick: () => openAppointmentPayment(item),
        });
      }
      cardActions.push({
        id: 'edit',
        label: t('edit'),
        Icon: Pencil,
        tone: 'sky',
        disabled: appointmentActionId !== null,
        onClick: () => openAppointmentEdit(item),
      });
      if (!(item.reminder_sent_at || item.is_reminded)) {
        const telegramLinked = Boolean(item.patient?.telegram_linked);
        cardActions.push({
          id: 'reminder',
          label: t(telegramLinked ? 'sendReminder' : 'telegramNotLinked'),
          Icon: telegramLinked ? Send : Link2,
          tone: telegramLinked ? 'sky' : 'amber',
          disabled: reminderActionId !== null,
          loading: reminderActionId === item.id,
          title: !telegramLinked ? t('telegramLinkRequired') : undefined,
          onClick: () => handleSendAppointmentReminder(item),
        });
      }
      cardActions.push({
        id: 'cancel',
        label: t('cancelAppointment'),
        Icon: Ban,
        tone: 'rose',
        disabled: appointmentActionId !== null,
        loading: appointmentActionId === item.id,
        dividerBefore: cardActions.length > 0,
        onClick: () => handleCancelAppointment(item),
      });
    }

    const canOpenPatient = Boolean(item.patient?.id);
    const handleOpenPatientFromCard = () => {
      if (!canOpenPatient) return;
      if (isMenuOpen) {
        setOpenAppointmentMenuId(null);
        return;
      }
      const listPatient = patients.find((p) => p.id === item.patient.id);
      openPatientDetails(listPatient || item.patient);
    };

    return (
      <div
        key={`${keyPrefix}${item.id}`}
        role={canOpenPatient ? 'button' : undefined}
        tabIndex={canOpenPatient ? 0 : undefined}
        onClick={handleOpenPatientFromCard}
        onKeyDown={
          canOpenPatient
            ? (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleOpenPatientFromCard();
                }
              }
            : undefined
        }
        className={`glass-card relative space-y-2.5 rounded-3xl p-4 transition-all duration-200 ${
          canOpenPatient ? 'cursor-pointer' : ''
        } ${
          isMenuOpen ? 'z-30' : 'z-0 active:scale-[0.99]'
        } ${
          item.status === 'CANCELLED' ? 'opacity-65' : ''
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-base leading-snug font-semibold text-slate-900 dark:text-white">{item.patient?.full_name}</h3>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm leading-snug text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center">
                <Phone className="mr-1.5 h-3.5 w-3.5 shrink-0" />
                <span className="whitespace-nowrap">{formatUzbekPhoneDisplay(item.patient?.phone)}</span>
              </span>
              {item.doctor?.full_name && (
                <span className="inline-flex items-center gap-1 rounded-full bg-teal-500/12 px-2 py-0.5 text-[11px] font-semibold text-teal-700 dark:bg-teal-400/15 dark:text-teal-300">
                  <Stethoscope className="h-3 w-3 shrink-0" />
                  <span className="truncate max-w-[120px]">{item.doctor.full_name}</span>
                </span>
              )}
            </div>
          </div>
          <span className="shrink-0 whitespace-nowrap rounded-xl border border-sky-200/70 bg-sky-500/10 px-2.5 py-1 text-sm font-semibold text-sky-700 dark:border-sky-400/20 dark:bg-sky-400/15 dark:text-sky-300">
            {showDate
              ? `${new Date(item.appointment_time).toLocaleDateString(locale, { day: '2-digit', month: '2-digit' })} • ${new Date(item.appointment_time).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}`
              : new Date(item.appointment_time).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}
          </span>
        </div>

        {item.treatments?.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {item.treatments.map((treatment) => (
              <span
                key={treatment.id}
                className="mt-1 inline-flex items-center gap-1.5 rounded-xl border border-sky-200/60 bg-sky-500/10 px-2.5 py-1 text-sm leading-snug font-medium text-sky-700 dark:border-sky-400/20 dark:bg-sky-400/10 dark:text-sky-300"
              >
                <span aria-hidden="true">🦷</span>
                <span>{treatment.procedure_name}</span>
                <span aria-hidden="true">•</span>
                <span>{formatMoney(treatment.price)}</span>
              </span>
            ))}
          </div>
        ) : item.complaint_or_note ? (
          <p className="rounded-2xl border border-white/70 bg-white/45 p-2.5 text-sm leading-normal text-slate-600 dark:border-white/14 dark:bg-slate-950/60 dark:text-slate-300">
            {item.complaint_or_note}
          </p>
        ) : null}

        <div className="flex items-center justify-between gap-2 border-t border-slate-200/90 pt-2.5 dark:border-slate-700/80">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <span className={`rounded px-2 py-0.5 text-xs font-medium ${statusBadge.className}`}>
              {statusBadge.label}
            </span>
            {(item.reminder_sent_at || item.is_reminded) && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300">
                <CheckCircle2 className="h-3 w-3 shrink-0" />
                {t('reminded')}
              </span>
            )}
            {allTreatmentsPaid && item.status !== 'CANCELLED' && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400">
                <CheckCircle2 className="h-3 w-3 shrink-0" />
                {t('paid')}
              </span>
            )}
          </div>

          {cardActions.length > 0 && (
            <AppointmentActionsMenu
              isOpen={isMenuOpen}
              onToggle={() =>
                setOpenAppointmentMenuId((current) => (current === item.id ? null : item.id))
              }
              onClose={() => setOpenAppointmentMenuId(null)}
              label={t('actions')}
              actions={cardActions}
              isBusy={isCardBusy}
            />
          )}
        </div>
      </div>
    );
  };

  const renderPatientAppointmentCard = (appointment) => {
    const statusBadge = getAppointmentStatusBadge(appointment.status, t, appointment.appointment_time);
    const isReminded = Boolean(appointment.reminder_sent_at || appointment.is_reminded);
    const isTelegramLinked = Boolean(
      appointment.patient?.telegram_linked ?? patientDetails?.telegram_linked
    );
    return (
      <article
        key={appointment.id}
        className={`glass-card rounded-3xl p-3.5 ${
          appointment.status === 'CANCELLED' ? 'opacity-65' : ''
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[15px] leading-snug font-semibold text-slate-900 dark:text-white">
              {formatDateTime(appointment.appointment_time)}
            </p>
            {appointment.treatments?.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {appointment.treatments.map((treatment) => (
                  <span
                    key={treatment.id}
                    className="inline-flex items-center gap-1 rounded-xl border border-sky-200/60 bg-sky-500/10 px-2.5 py-1 text-xs leading-snug font-medium text-sky-700 dark:border-sky-400/20 dark:bg-sky-400/10 dark:text-sky-300"
                  >
                    <span aria-hidden="true">🦷</span>
                    <span>{treatment.procedure_name}</span>
                    <span aria-hidden="true">•</span>
                    <span>{formatMoney(treatment.price)}</span>
                  </span>
                ))}
              </div>
            )}
            {appointment.complaint_or_note && (
              <p className="mt-1.5 whitespace-pre-wrap text-sm leading-normal text-slate-600 dark:text-slate-300">
                {appointment.complaint_or_note}
              </p>
            )}
          </div>
          <span className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-semibold ${statusBadge.className}`}>
            {statusBadge.label}
          </span>
        </div>
        {isReminded && (
          <div className="mt-2 flex justify-end">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300">
              <CheckCircle2 className="h-3 w-3" />
              {t('reminded')}
            </span>
          </div>
        )}
        {appointment.status !== 'CANCELLED' && (
          <div className="mt-2.5 flex flex-wrap justify-end gap-2 border-t border-slate-200/90 pt-2.5 dark:border-slate-700/80">
            {appointment.status !== 'COMPLETED' && (
              <button
                type="button"
                onClick={() => handleStatusChange(appointment.id, 'COMPLETED')}
                disabled={appointmentActionId !== null}
                className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 active:scale-95 disabled:opacity-60"
              >
                {appointmentActionId === appointment.id
                  ? <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  : <CheckCircle2 className="h-3.5 w-3.5" />}
                {t('finish')}
              </button>
            )}
            {!isReminded && (
              <button
                type="button"
                onClick={() => handleSendAppointmentReminder({
                  ...appointment,
                  patient: {
                    ...(appointment.patient || {}),
                    id: appointment.patient?.id ?? patientDetails?.id,
                    telegram_linked: isTelegramLinked,
                  },
                })}
                disabled={reminderActionId !== null}
                title={!isTelegramLinked ? t('telegramLinkRequired') : undefined}
                className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${
                  isTelegramLinked
                    ? 'border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100 dark:border-sky-500/20 dark:bg-sky-500/10 dark:text-sky-300 dark:hover:bg-sky-500/20'
                    : 'border-amber-200/80 bg-amber-500/10 text-amber-700 hover:bg-amber-500/15 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-300'
                }`}
              >
                {reminderActionId === appointment.id
                  ? <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  : isTelegramLinked
                    ? <Send className="h-3.5 w-3.5" />
                    : <Link2 className="h-3.5 w-3.5" />}
                {t(isTelegramLinked ? 'sendReminder' : 'telegramNotLinked')}
              </button>
            )}
            <button
              type="button"
              onClick={() => openAppointmentEdit(appointment)}
              disabled={appointmentActionId !== null}
              className="inline-flex items-center gap-1 rounded-xl border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs font-medium text-sky-700 transition hover:bg-sky-100 disabled:opacity-60 dark:border-sky-500/20 dark:bg-sky-500/10 dark:text-sky-300 dark:hover:bg-sky-500/20"
            >
              <Pencil className="h-3.5 w-3.5" />
              {t('edit')}
            </button>
            <button
              type="button"
              onClick={() => handleCancelAppointment(appointment)}
              disabled={appointmentActionId !== null}
              className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 transition hover:bg-rose-100 disabled:opacity-60 dark:border-rose-500/20 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/20"
            >
              {appointmentActionId === appointment.id
                ? <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                : <Ban className="h-3.5 w-3.5" />}
              {t('cancelAppointment')}
            </button>
          </div>
        )}
      </article>
    );
  };

  if (portalRole === 'checking') {
    return (
      <div className="app-shell flex min-h-dvh w-full items-center justify-center px-6 text-slate-900 dark:text-slate-100">
        <div className="glass-modal flex items-center gap-3 rounded-3xl px-6 py-4 text-sm font-semibold shadow-xl">
          <RefreshCw className="h-4 w-4 animate-spin text-sky-600 dark:text-sky-400" />
          <span>{t('loading')}</span>
        </div>
      </div>
    );
  }

  if (portalRole === 'error') {
    return (
      <div className="app-shell flex min-h-dvh w-full items-center justify-center px-6 text-slate-900 dark:text-slate-100">
        <div className="glass-modal modal-surface-enter w-full max-w-sm space-y-4 rounded-3xl p-6 text-center shadow-xl">
          <AlertCircle className="mx-auto h-8 w-8 text-rose-500" />
          <div className="space-y-1.5">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200">{portalRoleError}</p>
            {portalRoleErrorDetail && (
              <p className="break-words font-mono text-xs text-slate-500 dark:text-slate-300">
                {portalRoleErrorDetail}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => resolvePortalRole()}
            className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-sky-700"
          >
            <RefreshCw className="h-4 w-4" />
            {t('portalRoleRetry')}
          </button>
        </div>
      </div>
    );
  }

  const onboardingName = portalRole === 'patient' && telegramUser
    ? (`${telegramUser.first_name || ''} ${telegramUser.last_name || ''}`.trim() || doctorProfile.name)
    : (doctorProfile.name || DEFAULT_DOCTOR_PROFILE.name);
  const onboardingAvatar = portalRole === 'patient'
    ? (telegramUser?.photo_url || '')
    : (doctorProfile.avatar || telegramUser?.photo_url || '');

  const onboardingOverlay = showOnboarding ? (
    <DentalOnboarding
      displayName={onboardingName}
      displayAvatar={onboardingAvatar}
      DoctorAvatar={DoctorAvatar}
      onComplete={completeOnboarding}
    />
  ) : null;

  if (portalRole === 'patient') {
    return (
      <>
        <PatientPortal
          initData={getTelegramInitData()}
          telegramUserId={telegramUser?.id}
          language={language}
          onChangeLanguage={handleLanguageChange}
          onSyncLanguageFromServer={syncLanguageFromBackend}
          theme={theme}
          onChangeTheme={setTheme}
          t={t}
          LanguageDropdown={LanguageDropdown}
          ThemeDropdown={ThemeDropdown}
          DoctorAvatar={DoctorAvatar}
          defaultDoctorName={doctorProfile.name}
          defaultDoctorAvatar={doctorProfile.avatar}
          formatMoney={formatMoney}
          formatBalance={formatBalance}
          formatDateTime={formatDateTime}
          getLocalDateString={getLocalDateString}
          getAppointmentStatusBadge={getAppointmentStatusBadge}
        />
        {onboardingOverlay}
      </>
    );
  }

  const formatNotificationTime = (dateValue, includeDate = false) => {
    if (!dateValue) return '';
    const date = new Date(dateValue);
    if (Number.isNaN(date.getTime())) return '';
    const timePart = date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
    if (!includeDate) return timePart;
    const datePart = date.toLocaleDateString(locale, { day: '2-digit', month: '2-digit' });
    return `${datePart} • ${timePart}`;
  };

  const activeClinicNews = (Array.isArray(promoBanners) ? promoBanners : []).filter(
    (banner) => banner && banner.is_active !== false
  );
  const unseenNewsCount = activeClinicNews.filter((b) => !seenNewsIds.includes(b.id)).length;
  const markDentistNewsSeen = () => {
    const ids = activeClinicNews.map((b) => b.id).filter(Boolean);
    if (ids.length === 0) return;
    setSeenNewsIds((prev) => {
      const merged = Array.from(new Set([...prev, ...ids]));
      try {
        window.localStorage.setItem('dentist_seen_news_ids', JSON.stringify(merged));
      } catch {
        // ignore storage errors
      }
      return merged;
    });
  };

  const headerNotifications = [
    ...chatUnreadMessages.slice(0, 6).map((msg) => ({
      id: `chat-${msg.id}`,
      category: 'message',
      title: msg.patient_name || t('patient'),
      subtitle: msg.text,
      meta: formatNotificationTime(msg.created_at, false),
      tone: 'sky',
      isUnread: true,
      onClick: () => {
        const matchedThread = chatThreads.find((tr) => tr.patient_id === msg.patient);
        const matchedPatient = patients.find((p) => p.id === msg.patient);
        setChatInitialPatient({
          id: msg.patient,
          full_name: msg.patient_name || matchedThread?.patient_name || t('patient'),
          phone: matchedThread?.patient_phone || matchedPatient?.phone || '',
        });
        setActiveTab('chat');
      },
    })),
    ...activeClinicNews.slice(0, 6).map((banner) => ({
      id: `news-${banner.id}`,
      category: 'news',
      title: banner.title,
      subtitle: banner.description || '',
      badge: banner.badge || '',
      tone: banner.theme || 'emerald',
      isUnread: !seenNewsIds.includes(banner.id),
      onClick: () => {
        setActiveTab('profile');
        setOpenProfileSection('banners');
      },
    })),
    ...overdueAppointments.slice(0, 5).map((item) => ({
      id: `overdue-${item.id}`,
      category: 'appointment',
      title: item.patient_name || t('patient'),
      subtitle: item.notes || t('overdue'),
      meta: formatNotificationTime(item.appointment_time, true),
      tone: 'rose',
      isUnread: true,
      onClick: () => {
        setActiveTab('today');
        setTimeout(() => {
          overdueSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 80);
      },
    })),
    ...(todayData.results || [])
      .filter((item) => item.status === 'PENDING' || item.status === 'CONFIRMED')
      .slice(0, 5)
      .map((item) => ({
        id: `today-${item.id}`,
        category: 'appointment',
        title: item.patient_name || t('patient'),
        subtitle: item.notes || (item.status === 'CONFIRMED' ? t('confirmed') : t('pending')),
        meta: formatNotificationTime(item.appointment_time, false),
        tone: item.status === 'CONFIRMED' ? 'sky' : 'amber',
        isUnread: false,
        onClick: () => {
          setActiveTab('today');
        },
      })),
  ];

  const headerUnreadCount = chatUnreadCount + overdueAppointments.length + unseenNewsCount;

  return (
    <>
      <div className="app-shell relative flex min-h-dvh w-full flex-col font-sans text-slate-900 transition-colors duration-200 dark:text-slate-100">
      <SnowEffect />
      <PullToRefresh onRefresh={handleRefresh} isRefreshing={isRefreshing} />
      <header className="app-header sticky top-0 z-[42] shrink-0">
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 bg-[#eefaf8]/78 backdrop-blur-xl transition-opacity duration-200 dark:bg-[#07161d]/78 ${
            isHeaderScrolled ? 'opacity-100' : 'opacity-0'
          }`}
        />
        <div className="relative z-10 mx-auto flex max-w-md items-center justify-between gap-2.5 px-4 pb-2.5 pt-[var(--tg-header-pad)]">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <DoctorAvatar
              name={doctorProfile.name}
              avatar={doctorProfile.avatar}
              className="h-11 w-11 border-2 border-white/95 bg-sky-500/15 text-sm text-sky-700 shadow-sm dark:border-teal-300/25 dark:bg-sky-400/20 dark:text-sky-300"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium leading-tight text-slate-500 dark:text-slate-400">
                {getTimeGreeting(language)}
              </p>
              <h1 className="mt-0.5 truncate text-[17px] font-bold leading-tight tracking-tight text-slate-900 dark:text-white">
                {doctorProfile.name}
              </h1>
            </div>
          </div>
          <HeaderActions
            theme={theme}
            onChangeTheme={setTheme}
            language={language}
            onChangeLanguage={handleLanguageChange}
            t={t}
            ThemeDropdown={ThemeDropdown}
            notifications={headerNotifications}
            unreadCount={headerUnreadCount}
            onOpenNotifications={markDentistNewsSeen}
          />
        </div>
      </header>

      {/* Asosiy kontent */}
      <main className="relative z-10 mx-auto flex w-full min-w-0 max-w-md flex-1 flex-col space-y-3 overflow-x-hidden scroll-pt-24 scroll-pb-28 px-4 pt-2 pb-28 text-slate-900 dark:text-slate-100">
        {subscriptionInfo && subscriptionInfo.is_active_now === false && (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 rounded-2xl border border-rose-300/80 bg-rose-50/90 px-3.5 py-3 text-xs text-rose-800 shadow-sm backdrop-blur-md dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-200"
          >
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="font-bold">{t('subscriptionExpiredTitle')}</p>
              <p className="opacity-90">{t('subscriptionExpiredBanner')}</p>
            </div>
            {staffRole === 'CLINIC_ADMIN' && (
              <button
                type="button"
                onClick={() => {
                  setActiveTab('profile');
                  setOpenProfileSection('subscription');
                }}
                className="shrink-0 rounded-xl bg-rose-600 px-3 py-1.5 text-[11px] font-bold text-white shadow-sm hover:bg-rose-700"
              >
                {t('subscriptionRenewBtn')}
              </button>
            )}
          </div>
        )}
        {subscriptionInfo
          && subscriptionInfo.is_active_now === true
          && typeof subscriptionInfo.days_remaining === 'number'
          && subscriptionInfo.days_remaining <= 3 && (
          <div
            role="status"
            className="flex items-center justify-between gap-3 rounded-2xl border border-amber-300/80 bg-amber-50/90 px-3.5 py-2.5 text-xs text-amber-800 backdrop-blur-md dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200"
          >
            <p className="min-w-0 flex-1 font-medium">
              {t('subscriptionExpiringSoon').replace('{days}', String(subscriptionInfo.days_remaining))}
            </p>
            {staffRole === 'CLINIC_ADMIN' && (
              <button
                type="button"
                onClick={() => {
                  setActiveTab('profile');
                  setOpenProfileSection('subscription');
                }}
                className="shrink-0 font-bold underline"
              >
                {t('subscriptionTitle')}
              </button>
            )}
          </div>
        )}
        {(activeTab === 'today' && dashboardLoadError
          || ['patients', 'add'].includes(activeTab) && patientsLoadError) && (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 rounded-2xl border border-rose-200/80 bg-rose-50/80 px-3 py-2.5 text-sm text-rose-700 backdrop-blur-md dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200"
          >
            <div className="min-w-0 flex-1">
              <p>{activeTab === 'today' ? dashboardLoadError : patientsLoadError}</p>
              {(activeTab === 'today' ? dashboardLoadErrorDetail : patientsLoadErrorDetail) && (
                <p className="mt-1 break-words font-mono text-xs opacity-80">
                  {activeTab === 'today' ? dashboardLoadErrorDetail : patientsLoadErrorDetail}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => activeTab === 'today'
                ? fetchDashboardData(selectedDate)
                : fetchPatients('')}
              disabled={activeTab === 'today' ? loading : patientsLoading}
              className="shrink-0 font-semibold underline disabled:opacity-60"
            >
              {t('refreshData')}
            </button>
          </div>
        )}
        {activeTab === 'patients' && (
          <div className="flex items-center gap-3">
            <div className="relative min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setIsSearchPaletteOpen(true)}
                className="patients-search box-border flex w-full min-w-0 max-w-full items-center gap-2.5 rounded-2xl border border-teal-100/85 bg-white/70 py-2.5 pl-3.5 pr-9 text-left text-[15px] shadow-sm shadow-sky-950/5 backdrop-blur-md transition hover:border-sky-400/70 active:scale-[0.99] dark:border-teal-300/16 dark:bg-[#0b1b24]/85 dark:hover:border-sky-400/40"
              >
                <Search className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
                <span className={`min-w-0 flex-1 truncate ${searchQuery ? 'font-medium text-slate-900 dark:text-white' : 'text-slate-500 dark:text-slate-400'}`}>
                  {searchQuery || t('searchPatients')}
                </span>
              </button>
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label={t('closeModal')}
                  className="absolute right-2.5 top-1/2 z-10 -translate-y-1/2 rounded-full p-1 text-slate-600 transition hover:bg-white/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={openPatientModal}
              className="relative flex shrink-0 items-center gap-1.5 overflow-visible rounded-2xl border border-sky-400/30 bg-sky-600/90 px-4 py-2.5 text-sm font-medium text-white shadow-sm shadow-sky-600/20 backdrop-blur-md transition-all hover:bg-sky-600 active:scale-95 dark:bg-sky-500/85 dark:hover:bg-sky-500"
            >
              <PlusCircle className="h-4 w-4" />
              <span>{t('addPatient')}</span>
            </button>
          </div>
        )}
        {activeTab === 'patients' && (
          <div
            role="tablist"
            aria-label={t('patients')}
            className="grid grid-cols-2 gap-1.5 rounded-2xl border border-teal-100/80 bg-white/60 p-1 backdrop-blur-md dark:border-teal-300/14 dark:bg-[#0b1b24]/82"
          >
            <button
              type="button"
              role="tab"
              aria-selected={patientFilter === 'all'}
              onClick={() => setPatientFilter('all')}
              className={`flex items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                patientFilter === 'all'
                  ? 'bg-white/90 text-sky-700 shadow-sm dark:bg-white/15 dark:text-sky-300'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              <span>{t('filterAll')}</span>
              <span className="rounded-full bg-slate-200/70 px-2 py-0.5 text-xs font-bold text-slate-700 dark:bg-white/10 dark:text-slate-200">
                {searchedPatients.length}
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={patientFilter === 'debtors'}
              onClick={() => setPatientFilter('debtors')}
              className={`flex items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                patientFilter === 'debtors'
                  ? 'bg-white/90 text-rose-600 shadow-sm dark:bg-white/15 dark:text-rose-300'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              <span>{t('filterDebtors')}</span>
              <span
                className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                  debtorsCount > 0
                    ? 'bg-rose-500/15 text-rose-700 dark:bg-rose-400/20 dark:text-rose-300'
                    : 'bg-slate-200/70 text-slate-600 dark:bg-white/10 dark:text-slate-300'
                }`}
              >
                {debtorsCount}
              </span>
            </button>
          </div>
        )}
        {activeTab === 'today' && (() => {
          const todayIso = getLocalDateString();
          const weekDays = getWeekDaysForDate(selectedDate);
          const weekdayLabels = WEEKDAY_SHORT_LABELS[language] || WEEKDAY_SHORT_LABELS.uz;
          const anchorDate = new Date(`${selectedDate}T00:00:00`);
          const monthYearLabel = Number.isNaN(anchorDate.getTime())
            ? formatDate(selectedDate)
            : anchorDate.toLocaleDateString(locale, { month: 'long', year: 'numeric' });
          const shiftWeek = (daysDelta) => {
            const next = new Date(`${selectedDate}T00:00:00`);
            next.setDate(next.getDate() + daysDelta);
            setSelectedDate(getLocalDateString(next));
          };

          return (
            <div className="space-y-2.5">
              {/* Compact Month/Year & Week Navigation Row */}
              <div className="flex items-center justify-between gap-2 px-1">
                <div className="relative inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-sm font-bold capitalize text-slate-800 transition hover:bg-white/60 dark:text-slate-100 dark:hover:bg-white/10">
                  <CalendarDays className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                  <span>{monthYearLabel}</span>
                  <input
                    ref={datePickerRef}
                    type="date"
                    value={selectedDate}
                    onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
                    aria-label={t('selectDate')}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  {selectedDate !== todayIso && (
                    <button
                      type="button"
                      onClick={() => setSelectedDate(todayIso)}
                      className="rounded-full border border-sky-200/80 bg-sky-500/12 px-2.5 py-1 text-[11px] font-semibold text-sky-700 transition hover:bg-sky-500/20 active:scale-95 dark:border-sky-400/25 dark:bg-sky-400/15 dark:text-sky-300"
                    >
                      {t('backToToday')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => shiftWeek(-7)}
                    aria-label={t('previousDay')}
                    className="flex h-8 w-8 items-center justify-center rounded-full border border-teal-100/90 bg-white/80 text-slate-600 shadow-2xs transition hover:bg-white active:scale-95 dark:border-teal-300/15 dark:bg-[#0b1c25]/85 dark:text-slate-300"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => shiftWeek(7)}
                    aria-label={t('nextDay')}
                    className="flex h-8 w-8 items-center justify-center rounded-full border border-teal-100/90 bg-white/80 text-slate-600 shadow-2xs transition hover:bg-white active:scale-95 dark:border-teal-300/15 dark:bg-[#0b1c25]/85 dark:text-slate-300"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* 7-Day Horizontal Week Strip */}
              <div className="glass-card grid grid-cols-7 gap-1 rounded-[28px] px-2 py-2.5">
                {weekDays.map((day) => {
                  const isSelected = day.iso === selectedDate;
                  const isToday = day.iso === todayIso;
                  const cachedDayCount = isSelected
                    ? Number(todayData?.count ?? todayData?.results?.length ?? 0)
                    : Number(getCachedDashboard(day.iso)?.todayData?.count ?? 0);
                  const dotCount = Math.min(2, cachedDayCount);

                  return (
                    <button
                      key={day.iso}
                      type="button"
                      onClick={() => setSelectedDate(day.iso)}
                      aria-pressed={isSelected}
                      className={`flex flex-col items-center justify-center rounded-full py-2.5 transition-all duration-200 active:scale-95 ${
                        isSelected
                          ? 'bg-linear-to-b from-teal-500 via-teal-600 to-cyan-600 text-white shadow-md shadow-teal-600/25 dark:from-sky-500 dark:via-teal-500 dark:to-cyan-600 dark:text-white dark:shadow-teal-950/50'
                          : isToday
                            ? 'bg-sky-50/90 text-sky-800 ring-1 ring-sky-300/70 hover:bg-sky-100/75 dark:bg-sky-400/12 dark:text-sky-200 dark:ring-sky-400/25 dark:hover:bg-sky-400/20'
                            : 'text-slate-700 hover:bg-sky-50/80 dark:text-slate-200 dark:hover:bg-white/8'
                      }`}
                    >
                      <span
                        className={`text-[11px] font-medium leading-none ${
                          isSelected
                            ? 'text-white/85'
                            : isToday
                              ? 'font-semibold text-sky-600 dark:text-sky-400'
                              : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {weekdayLabels[day.dayIdx]}
                      </span>
                      <span
                        className={`mt-1.5 text-[16px] font-bold leading-none ${
                          isSelected
                            ? 'text-white'
                            : isToday
                              ? 'text-sky-700 dark:text-sky-300'
                              : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {day.dayNum}
                      </span>
                      <span className="mt-1.5 flex h-1.5 items-center justify-center gap-1">
                        {dotCount > 0 ? (
                          Array.from({ length: dotCount }).map((_, idx) => (
                            <span
                              key={idx}
                              className={`h-1.5 w-1.5 rounded-full ${
                                isSelected
                                  ? idx === 0
                                    ? 'bg-white'
                                    : 'bg-white/55'
                                  : idx === 0
                                    ? 'bg-sky-600 dark:bg-sky-400'
                                    : 'bg-sky-300 dark:bg-sky-400/45'
                              }`}
                            />
                          ))
                        ) : isToday ? (
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              isSelected
                                ? 'bg-white/85'
                                : 'bg-sky-500/60 dark:bg-sky-400/60'
                            }`}
                          />
                        ) : null}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })()}

        {/* STATISTIKA BLOKI */}
        {activeTab === 'today' && stats && (
          <div className="grid grid-cols-2 gap-3">
            <div className="glass-card rounded-3xl p-3.5">
              <span className="text-xs text-slate-600 dark:text-slate-300">
                {selectedDate === getLocalDateString() ? t('todayAppointments') : t('appointmentCount')}
              </span>
              <p className="mt-0.5 text-xl font-bold text-slate-900 dark:text-white">{stats.today?.total_appointments || 0}</p>
            </div>
            <div className="glass-card rounded-3xl p-3.5">
              <span className="text-xs text-slate-600 dark:text-slate-300">
                {selectedDate === getLocalDateString() ? t('todayRevenue') : t('dailyRevenue')}
              </span>
              <p className="mt-0.5 text-xl font-bold text-emerald-600 dark:text-emerald-400">
                {formatMoney(stats.today?.income)}
              </p>
            </div>
          </div>
        )}

        {/* MUDDATI O'TGAN QABULLAR (BARCHA KUNLAR BO'YICHA) */}
        {activeTab === 'today' && overdueAppointments.length > 0 && (
          <section ref={overdueSectionRef} className="space-y-2.5">
            <button
              type="button"
              onClick={() => setShowOverdueAppointments((prev) => !prev)}
              className="glass-card flex w-full items-center justify-between gap-3 rounded-3xl border border-rose-300/70 bg-rose-500/10 px-4 py-3 text-left transition hover:bg-rose-500/15 active:scale-[0.99] dark:border-rose-400/25 dark:bg-rose-500/15 dark:hover:bg-rose-500/20"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-600 dark:bg-rose-400/20 dark:text-rose-300">
                  <AlertCircle className="h-4.5 w-4.5" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-rose-700 dark:text-rose-300">
                    {t('overdueAppointmentsCount', { count: overdueAppointments.length })}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-rose-600/85 dark:text-rose-300/80">
                    {t('overdueAppointmentsHint')}
                  </p>
                </div>
              </div>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-rose-600 transition-transform dark:text-rose-300 ${
                  showOverdueAppointments ? 'rotate-180' : ''
                }`}
              />
            </button>
            {showOverdueAppointments && (
              <div className="space-y-2.5">
                {overdueAppointments.map((item) =>
                  renderTodayAppointmentCard(item, { showDate: true, keyPrefix: 'overdue-' })
                )}
              </div>
            )}
          </section>
        )}

        {/* EKRAN 1: BUGUNGI QABULLAR */}
        {activeTab === 'today' && (
          <div className="space-y-3">
            {(() => {
              const activeDoctors = clinicMembers.filter(
                (m) => m.is_active !== false && m.role !== 'RECEPTIONIST'
              );
              if (staffRole === 'DENTIST' || activeDoctors.length < 2) return null;
              return (
                <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
                  <button
                    type="button"
                    onClick={() => setSelectedDoctorFilter('all')}
                    className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                      selectedDoctorFilter === 'all'
                        ? 'border-teal-500/80 bg-teal-600 text-white shadow-xs'
                        : 'border-slate-200/80 bg-white/70 text-slate-700 hover:bg-white dark:border-white/14 dark:bg-slate-950/60 dark:text-slate-200'
                    }`}
                  >
                    {t('allDoctors')}
                  </button>
                  {activeDoctors.map((doc) => {
                    const isActive = String(selectedDoctorFilter) === String(doc.id);
                    return (
                      <button
                        key={doc.id}
                        type="button"
                        onClick={() => setSelectedDoctorFilter(String(doc.id))}
                        className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                          isActive
                            ? 'border-teal-500/80 bg-teal-600 text-white shadow-xs'
                            : 'border-slate-200/80 bg-white/70 text-slate-700 hover:bg-white dark:border-white/14 dark:bg-slate-950/60 dark:text-slate-200'
                        }`}
                      >
                        {doc.full_name}
                      </button>
                    );
                  })}
                </div>
              );
            })()}
            <h2 className="text-xs font-semibold tracking-wider text-slate-600 uppercase dark:text-slate-300">
              {selectedDate === getLocalDateString()
                ? t('todayAppointments')
                : t('appointmentsForDate', { date: formatDate(selectedDate) })}
            </h2>
            {activeTodayAppointments.length === 0 ? (
              <div className="glass-card rounded-3xl border-dashed p-6 text-center text-slate-600 dark:text-slate-300">
                {selectedDate === getLocalDateString()
                  ? t('noAppointmentsToday')
                  : t('noAppointmentsDate')}
              </div>
            ) : (
              activeTodayAppointments.map((item) => renderTodayAppointmentCard(item))
            )}
            {cancelledTodayAppointments.length > 0 && (
              <div ref={cancelledTodayRef} className="pt-1">
                <button
                  type="button"
                  onClick={() => setShowCancelledToday((prev) => !prev)}
                  className="flex w-full items-center justify-between rounded-2xl border border-teal-100/80 bg-white/55 px-3.5 py-2.5 text-xs font-semibold text-slate-600 backdrop-blur-md transition hover:bg-white/75 dark:border-teal-300/14 dark:bg-[#0b1b24]/82 dark:text-slate-300 dark:hover:bg-[#132934]"
                >
                  <span>{t('cancelledAppointmentsCount', { count: cancelledTodayAppointments.length })}</span>
                  <ChevronDown className={`h-4 w-4 transition-transform ${showCancelledToday ? 'rotate-180' : ''}`} />
                </button>
                {showCancelledToday && (
                  <div className="mt-2.5 space-y-2.5">
                    {cancelledTodayAppointments.map((item) => renderTodayAppointmentCard(item))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* EKRAN 2: BEMORLAR RO'YXATI */}
        {activeTab === 'patients' && (
          <div className="patients-list space-y-2.5 pt-0">
              {patientsLoading && filteredPatients.length === 0 && !patientsLoadError && !searchQuery.trim() ? (
                <p className="flex items-center justify-center gap-2 py-8 text-sm text-slate-600 dark:text-slate-300">
                  <RefreshCw className="h-4 w-4 animate-spin" />
                  {t('loading')}
                </p>
              ) : filteredPatients.length === 0 && (!patientsLoading || Boolean(searchQuery.trim())) && (!patientsLoadError || Boolean(searchQuery.trim())) ? (
                <p className="py-8 text-center text-sm text-slate-600 dark:text-slate-300">
                  {patientFilter === 'debtors' && !searchQuery.trim()
                    ? t('noDebtorPatients')
                    : t('noPatientsFound')}
                </p>
              ) : null}
              {filteredPatients.map((p) => (
                <button
                  type="button"
                  key={p.id}
                  onClick={() => openPatientDetails(p)}
                  className="glass-card flex w-full flex-col rounded-3xl p-3.5 text-left transition-all duration-200 hover:border-sky-300/70 hover:shadow-md active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 dark:hover:border-sky-400/30"
                >
                  <div className="flex w-full items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[15px] leading-snug font-semibold text-slate-900 dark:text-white">
                        {p.full_name}
                      </p>
                      <p className="mt-1 whitespace-nowrap text-sm leading-snug text-slate-600 dark:text-slate-300">
                        {formatUzbekPhoneDisplay(p.phone)}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end text-right">
                      <span className="mb-1 text-xs leading-none text-slate-500 dark:text-slate-400">
                        {t('balance')}
                      </span>
                      <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-sm font-semibold ${
                        Number(p.balance_due || 0) < 0
                          ? 'bg-rose-500/10 text-rose-600 dark:bg-rose-400/15 dark:text-rose-300'
                          : 'bg-emerald-500/10 text-emerald-600 dark:bg-emerald-400/15 dark:text-emerald-300'
                      }`}>
                        {formatBalance(p.balance_due, language, t('currency'))}
                      </span>
                    </div>
                  </div>
                  {Number(p.unpaid_services_count || 0) > 0 && (
                    <div className="mt-2.5 flex w-full items-center border-t border-slate-200/70 pt-2 dark:border-white/10">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/60 bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-700 dark:border-amber-400/20 dark:bg-amber-400/15 dark:text-amber-300">
                        <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                        {language === 'en' && Number(p.unpaid_services_count) === 1
                          ? t('unpaidService')
                          : t('unpaidServices', { count: p.unpaid_services_count })}
                      </span>
                    </div>
                  )}
                </button>
              ))}
          </div>
        )}

        {/* EKRAN 3: YANGI QABUL QO'SHISH */}
        {activeTab === 'add' && (() => {
          const selectedNewApptPatient = patients.find(
            (p) => String(p.id) === String(newAppt.patient_id)
          );
          const activeServices = catalogServices.filter((service) => service.is_active !== false);
          const applyQuickTime = (preset) => {
            const base = new Date();
            if (preset === 'plus1h') {
              base.setMinutes(0, 0, 0);
              base.setHours(base.getHours() + 1);
            } else if (preset === 'tomorrow10') {
              base.setDate(base.getDate() + 1);
              base.setHours(10, 0, 0, 0);
            } else if (preset === 'today14') {
              base.setHours(14, 0, 0, 0);
              if (base < new Date()) base.setDate(base.getDate() + 1);
            } else if (preset === 'today16') {
              base.setHours(16, 0, 0, 0);
              if (base < new Date()) base.setDate(base.getDate() + 1);
            }
            setNewAppt((prev) => ({ ...prev, appointment_time: getLocalDateTimeValue(base) }));
          };

          return (
            <form
              onSubmit={handleCreateAppointment}
              className="appointment-form box-border mx-auto w-full min-w-0 max-w-md shrink-0 space-y-3"
            >
              <div className="glass-card box-border w-full min-w-0 max-w-full overflow-hidden rounded-3xl">
                {/* Ocean Teal Hero Header */}
                <div className="relative overflow-hidden bg-linear-to-br from-teal-600 via-teal-700 to-cyan-700 px-5 py-4 text-white">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute -right-8 -top-10 h-28 w-28 rounded-full bg-[radial-gradient(circle,rgba(255,255,255,0.25)_0%,rgba(255,255,255,0)_70%)]"
                  />
                  <div className="relative z-10 flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-white/25 bg-white/15 backdrop-blur-sm">
                        <CalendarPlus className="h-5 w-5 text-white" />
                      </span>
                      <div className="min-w-0">
                        <h2 className="truncate text-lg font-bold leading-snug text-white">
                          {t('newAppointmentTitle')}
                        </h2>
                        <p className="truncate text-xs text-teal-50/90">
                          {t('appointmentSubtitle')}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={openPatientModal}
                      className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-white/30 bg-white/18 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-white/28 active:scale-95"
                    >
                      <PlusCircle className="h-3.5 w-3.5" />
                      <span>{t('addPatient')}</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-4 p-4 sm:p-5">
                  {/* Step 1: Patient */}
                  <div className="box-border w-full min-w-0 max-w-full">
                    <label
                      htmlFor="appointment-patient"
                      className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
                    >
                      <span className="flex h-4.5 w-4.5 items-center justify-center rounded-full bg-sky-500/15 text-[11px] font-bold text-sky-700 dark:bg-sky-400/20 dark:text-sky-300">
                        1
                      </span>
                      {t('selectPatient')}
                    </label>
                    <div className="relative box-border w-full min-w-0 max-w-full">
                      <User className="pointer-events-none absolute left-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-sky-600 dark:text-sky-400" />
                      <select
                        id="appointment-patient"
                        value={newAppt.patient_id}
                        onChange={(e) => setNewAppt({ ...newAppt, patient_id: e.target.value })}
                        className="box-border block min-h-[44px] w-full min-w-0 max-w-full appearance-none truncate rounded-2xl border border-slate-200/85 bg-white/80 py-2 pl-10 pr-8 scroll-mt-24 scroll-mb-36 text-[16px] text-slate-900 outline-none transition focus:border-sky-500 focus:bg-white focus:ring-2 focus:ring-sky-500/25 dark:border-white/14 dark:bg-slate-950/60 dark:text-white dark:focus:bg-slate-950/85"
                        required
                      >
                        <option value="">{t('selectPatientOption')}</option>
                        {patients.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.full_name} ({formatUzbekPhoneDisplay(p.phone)})
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-slate-500 dark:text-slate-300" />
                    </div>

                    {selectedNewApptPatient && (
                      <div className="mt-2 flex items-center justify-between gap-2.5 rounded-2xl border border-teal-200/75 bg-teal-50/65 px-3 py-2 dark:border-teal-400/20 dark:bg-teal-500/10">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-linear-to-br from-teal-500 to-cyan-600 text-xs font-bold text-white shadow-xs">
                            {getInitials(selectedNewApptPatient.full_name)}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                              {selectedNewApptPatient.full_name}
                            </p>
                            <p className="truncate text-[11px] text-slate-600 dark:text-slate-300">
                              {formatUzbekPhoneDisplay(selectedNewApptPatient.phone)}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            Number(selectedNewApptPatient.balance_due || 0) < 0
                              ? 'bg-rose-500/15 text-rose-700 dark:bg-rose-400/20 dark:text-rose-300'
                              : 'bg-emerald-500/15 text-emerald-700 dark:bg-emerald-400/20 dark:text-emerald-300'
                          }`}
                        >
                          {formatBalance(selectedNewApptPatient.balance_due, language, t('currency'))}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Optional Doctor Selector (Multi-Doctor Clinics) */}
                  {clinicMembers.filter((m) => m.is_active !== false && m.role !== 'RECEPTIONIST').length > 0 && (
                    <div className="box-border w-full min-w-0 max-w-full">
                      <label
                        htmlFor="appointment-doctor"
                        className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
                      >
                        <Stethoscope className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
                        <span>{t('doctorLabel')}</span>
                      </label>
                      <div className="relative">
                        <select
                          id="appointment-doctor"
                          value={newAppt.doctor_id}
                          onChange={(e) => setNewAppt({ ...newAppt, doctor_id: e.target.value })}
                          className="box-border block min-h-[44px] w-full min-w-0 max-w-full appearance-none rounded-2xl border border-slate-200/85 bg-white/80 py-2 pl-3.5 pr-9 text-[15px] text-slate-900 outline-none transition focus:border-teal-500 focus:bg-white focus:ring-2 focus:ring-teal-500/25 dark:border-white/14 dark:bg-slate-950/60 dark:text-white"
                        >
                          <option value="">{t('anyDoctor')}</option>
                          {clinicMembers
                            .filter((m) => m.is_active !== false && m.role !== 'RECEPTIONIST')
                            .map((doc) => (
                              <option key={doc.id} value={doc.id}>
                                {doc.full_name} ({doc.specialty})
                              </option>
                            ))}
                        </select>
                        <ChevronDown className="pointer-events-none absolute right-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-slate-500 dark:text-slate-300" />
                      </div>
                    </div>
                  )}

                  {/* Step 2: Date & Time + Quick Presets */}
                  <div className="box-border w-full min-w-0 max-w-full">
                    <label
                      htmlFor="appointment-time"
                      className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
                    >
                      <span className="flex h-4.5 w-4.5 items-center justify-center rounded-full bg-sky-500/15 text-[11px] font-bold text-sky-700 dark:bg-sky-400/20 dark:text-sky-300">
                        2
                      </span>
                      {t('appointmentTime')}
                    </label>
                    <div className="relative box-border w-full min-w-0 max-w-full overflow-hidden rounded-2xl">
                      <Clock className="pointer-events-none absolute left-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-sky-600 dark:text-sky-400" />
                      <input
                        id="appointment-time"
                        type="datetime-local"
                        value={newAppt.appointment_time}
                        onChange={(e) => setNewAppt({ ...newAppt, appointment_time: e.target.value })}
                        className="box-border block min-h-[44px] w-full min-w-0 max-w-full appearance-none rounded-2xl border border-slate-200/85 bg-white/80 py-2 pl-10 pr-3 scroll-mt-24 scroll-mb-36 text-[16px] text-slate-900 outline-none transition focus:border-sky-500 focus:bg-white focus:ring-2 focus:ring-sky-500/25 dark:border-white/14 dark:bg-slate-950/60 dark:text-white dark:focus:bg-slate-950/85"
                        required
                      />
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {[
                        { id: 'plus1h', label: '+1 soat' },
                        { id: 'today14', label: '14:00' },
                        { id: 'today16', label: '16:00' },
                        { id: 'tomorrow10', label: 'Ertaga 10:00' },
                      ].map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => applyQuickTime(preset.id)}
                          className="rounded-xl border border-slate-200/85 bg-white/70 px-2.5 py-1 text-xs font-semibold text-slate-700 transition hover:border-sky-400 hover:bg-sky-50 hover:text-sky-700 active:scale-95 dark:border-white/12 dark:bg-slate-950/55 dark:text-slate-200 dark:hover:border-sky-400/50 dark:hover:bg-sky-500/15 dark:hover:text-sky-300"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Step 3: Multi-select Service Grid + Price */}
                  <div className="box-border w-full min-w-0 max-w-full">
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                        <span className="flex h-4.5 w-4.5 items-center justify-center rounded-full bg-sky-500/15 text-[11px] font-bold text-sky-700 dark:bg-sky-400/20 dark:text-sky-300">
                          3
                        </span>
                        {t('service')}
                      </span>
                    </div>

                    <div className="box-border w-full min-w-0 max-w-full space-y-3 rounded-2xl border border-slate-200/80 bg-white/55 p-3 dark:border-white/12 dark:bg-slate-950/50">
                      <div className="grid grid-cols-2 gap-2">
                        {activeServices.map((service) => {
                          const selectedList = Array.isArray(newAppt.selectedServices)
                            ? newAppt.selectedServices
                            : [];
                          const isPicked = selectedList.some((item) => item.name === service.name);
                          return (
                            <button
                              key={service.id ?? service.name}
                              type="button"
                              onClick={() => {
                                setNewAppt((prev) => {
                                  const current = Array.isArray(prev.selectedServices)
                                    ? prev.selectedServices
                                    : [];
                                  const exists = current.some((item) => item.name === service.name);
                                  const nextSelected = exists
                                    ? current.filter((item) => item.name !== service.name)
                                    : [...current, { name: service.name, price: Number(service.price || 0) }];
                                  const nextSum = nextSelected.reduce(
                                    (acc, item) => acc + Number(item.price || 0),
                                    0
                                  );
                                  return {
                                    ...prev,
                                    selectedServices: nextSelected,
                                    procedure_name: prev.customService
                                      ? prev.procedure_name
                                      : nextSelected.map((item) => item.name).join(', '),
                                    price:
                                      nextSelected.length > 0
                                        ? formatEditablePrice(nextSum)
                                        : prev.customService
                                          ? prev.price
                                          : '',
                                  };
                                });
                              }}
                              className={`flex min-w-0 flex-col items-start justify-between rounded-xl border px-3 py-2 text-left transition active:scale-[0.98] ${
                                isPicked
                                  ? 'border-sky-500 bg-sky-600 text-white shadow-xs shadow-sky-600/25 dark:border-sky-400 dark:bg-sky-500'
                                  : 'border-slate-200/85 bg-white/80 text-slate-800 hover:border-sky-300 hover:bg-white dark:border-white/12 dark:bg-slate-900/70 dark:text-slate-100 dark:hover:border-sky-400/40'
                              }`}
                            >
                              <span className="flex w-full items-center justify-between gap-1.5">
                                <span className="truncate text-xs font-bold leading-snug">
                                  {getCatalogServiceLabel(service, t)}
                                </span>
                                {isPicked && <Check className="h-3.5 w-3.5 shrink-0" />}
                              </span>
                              <span
                                className={`mt-0.5 truncate text-[11px] font-medium ${
                                  isPicked ? 'text-teal-50/90' : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                {formatMoney(service.price)}
                              </span>
                            </button>
                          );
                        })}

                        <button
                          type="button"
                          onClick={() =>
                            setNewAppt((prev) => ({
                              ...prev,
                              customService: !prev.customService,
                              procedure_name: !prev.customService
                                ? ''
                                : (prev.selectedServices || []).map((item) => item.name).join(', '),
                            }))
                          }
                          className={`flex min-w-0 items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition active:scale-[0.98] ${
                            newAppt.customService
                              ? 'border-sky-500 bg-sky-600 text-white shadow-xs shadow-sky-600/25 dark:border-sky-400 dark:bg-sky-500'
                              : 'border-dashed border-slate-300 bg-white/60 text-slate-600 hover:border-sky-400 hover:text-sky-700 dark:border-white/20 dark:bg-slate-900/50 dark:text-slate-300'
                          }`}
                        >
                          <PlusCircle className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{t('customService')}</span>
                        </button>
                      </div>

                      {newAppt.customService && (
                        <div className="box-border w-full min-w-0 max-w-full">
                          <label
                            htmlFor="appointment-service-name"
                            className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300"
                          >
                            {t('serviceName')}
                          </label>
                          <input
                            id="appointment-service-name"
                            type="text"
                            value={newAppt.procedure_name}
                            onChange={(e) => setNewAppt({ ...newAppt, procedure_name: e.target.value })}
                            placeholder={t('exampleTreatment')}
                            className="box-border block min-h-[42px] w-full min-w-0 max-w-full rounded-xl border border-slate-200/85 bg-white/85 px-3 py-2 scroll-mt-24 scroll-mb-36 text-[16px] text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:ring-2 focus:ring-sky-500/25 dark:border-white/14 dark:bg-slate-950/70 dark:text-white dark:placeholder:text-slate-400 dark:focus:bg-slate-950/90"
                            required
                          />
                        </div>
                      )}

                      <div className="box-border w-full min-w-0 max-w-full">
                        <label
                          htmlFor="appointment-service-price"
                          className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300"
                        >
                          {t('servicePrice')}
                        </label>
                        <div className="relative">
                          <Banknote className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sky-600 dark:text-sky-400" />
                          <input
                            id="appointment-service-price"
                            type="number"
                            min="0"
                            step="0.01"
                            value={newAppt.price}
                            onChange={(e) => setNewAppt({ ...newAppt, price: e.target.value })}
                            placeholder={t('examplePrice')}
                            className="box-border block min-h-[42px] w-full min-w-0 max-w-full rounded-xl border border-slate-200/85 bg-white/85 py-2 pl-9 pr-14 scroll-mt-24 scroll-mb-36 text-[16px] font-semibold text-slate-900 outline-none transition placeholder:font-normal placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:ring-2 focus:ring-sky-500/25 dark:border-white/14 dark:bg-slate-950/70 dark:text-white dark:placeholder:text-slate-400 dark:focus:bg-slate-950/90"
                            required
                          />
                          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                            {t('currency')}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Step 4: Note / Complaint */}
                  <div className="box-border w-full min-w-0 max-w-full">
                    <label
                      htmlFor="appointment-note"
                      className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
                    >
                      <span className="flex h-4.5 w-4.5 items-center justify-center rounded-full bg-sky-500/15 text-[11px] font-bold text-sky-700 dark:bg-sky-400/20 dark:text-sky-300">
                        4
                      </span>
                      {t('noteComplaint')}
                    </label>
                    <div className="relative box-border w-full min-w-0 max-w-full">
                      <FileText className="pointer-events-none absolute left-3 top-3.5 z-10 h-4 w-4 text-sky-600 dark:text-sky-400" />
                      <textarea
                        id="appointment-note"
                        rows="2"
                        placeholder={t('exampleNote')}
                        value={newAppt.complaint_or_note}
                        onChange={(e) => setNewAppt({ ...newAppt, complaint_or_note: e.target.value })}
                        onFocus={(e) => {
                          const submitBtn = e.currentTarget.form?.querySelector('button[type="submit"]');
                          const scrollToSubmit = () => {
                            if (submitBtn) {
                              submitBtn.scrollIntoView({ behavior: 'smooth', block: 'end' });
                              return;
                            }
                            const bottom = Math.max(
                              document.documentElement?.scrollHeight || 0,
                              document.body?.scrollHeight || 0
                            );
                            window.scrollTo({ top: bottom, behavior: 'smooth' });
                          };
                          if (window.visualViewport) {
                            window.visualViewport.addEventListener('resize', scrollToSubmit, { once: true });
                          }
                          window.setTimeout(scrollToSubmit, 280);
                          window.setTimeout(scrollToSubmit, 550);
                        }}
                        className="box-border block h-16 w-full min-w-0 max-w-full resize-none rounded-2xl border border-slate-200/85 bg-white/80 py-2 pl-10 pr-3 scroll-mt-24 scroll-mb-36 text-[16px] text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:ring-2 focus:ring-sky-500/25 dark:border-white/14 dark:bg-slate-950/60 dark:text-white dark:placeholder:text-slate-400 dark:focus:bg-slate-950/85"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Live Summary Strip before Save */}
              {selectedNewApptPatient &&
                ((newAppt.selectedServices?.length || 0) > 0 || newAppt.procedure_name.trim()) &&
                newAppt.price && (
                <div className="flex items-center justify-between gap-2 rounded-2xl border border-teal-200/80 bg-white/80 px-3.5 py-2.5 text-xs shadow-xs dark:border-teal-400/20 dark:bg-slate-900/80">
                  <div className="min-w-0 truncate text-slate-700 dark:text-slate-200">
                    <span className="font-bold text-slate-900 dark:text-white">
                      {selectedNewApptPatient.full_name}
                    </span>
                    <span className="mx-1.5 text-slate-400">•</span>
                    <span>
                      {[
                        ...(newAppt.selectedServices || []).map((s) => s.name),
                        ...(newAppt.customService && newAppt.procedure_name.trim()
                          ? [newAppt.procedure_name.trim()]
                          : []),
                      ].join(', ')}
                    </span>
                  </div>
                  <span className="shrink-0 font-bold text-sky-700 dark:text-sky-300">
                    {formatMoney(newAppt.price)}
                  </span>
                </div>
              )}

              <div className="pt-0.5 pb-1">
                <SaveActionButton
                  type="submit"
                  isLoading={isCreatingAppointment}
                  label={t('saveAppointment')}
                  loadingLabel={t('saving')}
                  doneLabel={t('saved')}
                  icon={<CalendarPlus className="h-4 w-4 text-white" />}
                  className="relative box-border flex min-h-[48px] w-full min-w-0 max-w-full scroll-mb-6 items-center justify-center gap-2 overflow-visible rounded-2xl bg-linear-to-r from-teal-600 to-cyan-600 px-4 py-3 text-sm font-semibold text-white shadow-md shadow-teal-600/25 hover:from-teal-500 hover:to-cyan-500 dark:from-teal-500 dark:to-cyan-500 dark:hover:from-teal-400 dark:hover:to-cyan-400"
                />
              </div>
            </form>
          );
        })()}

        {activeTab === 'profile' && (
          <section className="flex flex-col transition-transform duration-300 ease-out">
            <header className="mt-2 mb-4 flex items-center justify-between gap-3 px-1">
              <div>
                <h2 className="text-xl font-bold text-slate-900 dark:text-white">{t('profile')}</h2>
                <p className="mt-0.5 text-xs font-medium text-slate-600 dark:text-slate-300">{t('profileSubtitle')}</p>
              </div>
              <button
                type="button"
                onClick={openProfileEdit}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-2xl border border-white/70 bg-white/55 px-3 py-1.5 text-xs font-semibold text-sky-700 shadow-sm shadow-sky-950/5 backdrop-blur-md transition hover:bg-white/80 active:scale-95 dark:border-white/15 dark:bg-slate-800/75 dark:text-sky-300 dark:hover:bg-slate-700/80"
              >
                <Pencil className="h-3.5 w-3.5" />
                {t('edit')}
              </button>
            </header>

            {profileSuccessNotice && (
              <div
                role="status"
                className="mb-3 flex items-center gap-2 rounded-2xl border border-emerald-300/60 bg-emerald-500/10 px-3.5 py-2.5 text-sm font-medium text-emerald-700 backdrop-blur-md dark:border-emerald-400/20 dark:bg-emerald-400/15 dark:text-emerald-300"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{profileSuccessNotice}</span>
              </div>
            )}

            <div className="glass-card relative mb-3 overflow-visible rounded-3xl">
              <div className="rounded-t-3xl bg-linear-to-br from-teal-600/95 via-teal-600/95 to-cyan-700/95 p-5 text-white backdrop-blur-md">
                <div className="flex items-center gap-3.5">
                  <DoctorAvatar
                    name={doctorProfile.name}
                    avatar={doctorProfile.avatar}
                    className="h-16 w-16 bg-white/20 text-lg text-white ring-2 ring-white/35 backdrop-blur-md"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-sky-100">{t('doctor')}</p>
                    <h3 className="truncate text-lg font-bold">{doctorProfile.name}</h3>
                  </div>
                </div>
              </div>

              <div className="divide-y divide-slate-200/90 px-4 dark:divide-slate-700/80">
                <div className="flex items-center gap-3 py-4">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/10 text-sky-600 dark:bg-sky-400/15 dark:text-sky-300">
                    <Stethoscope className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-slate-600 dark:text-slate-300">{t('specialist')}</p>
                    <p className="mt-0.5 truncate text-[15px] leading-snug font-semibold text-slate-900 dark:text-white">
                      {!doctorProfile.specialty || doctorProfile.specialty === DEFAULT_DOCTOR_PROFILE.specialty
                        ? t('defaultSpecialty')
                        : doctorProfile.specialty}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3 py-4">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-600 dark:bg-indigo-400/15 dark:text-indigo-300">
                    <Building2 className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-slate-600 dark:text-slate-300">{t('clinic')}</p>
                    <p className="mt-0.5 truncate text-[15px] leading-snug font-semibold text-slate-900 dark:text-white">{doctorProfile.clinic}</p>
                  </div>
                </div>
                {doctorProfile.phone && (
                  <div className="flex items-center gap-3 py-4">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:bg-emerald-400/15 dark:text-emerald-300">
                      <Phone className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-slate-600 dark:text-slate-300">{t('phone')}</p>
                      <p className="mt-0.5 truncate text-[15px] leading-snug font-semibold text-slate-900 dark:text-white">
                        {formatUzbekPhoneDisplay(doctorProfile.phone)}
                      </p>
                    </div>
                  </div>
                )}
                {telegramUser && (
                  <div className="flex items-center gap-3 py-4">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:bg-emerald-400/15 dark:text-emerald-300">
                      <User className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-slate-600 dark:text-slate-300">{t('telegramUserId')}</p>
                      <p className="mt-0.5 truncate font-mono text-[15px] leading-snug font-semibold text-slate-900 dark:text-white">
                        {telegramUser.id ?? t('notEntered')}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Shifokor ish vaqti va bo'sh soatlari */}
            <ProfileAccordionSection
              title={t('workingHoursTitle')}
              subtitle={t('workingHoursSubtitle')}
              icon={<Clock className="h-4.5 w-4.5" />}
              iconTone="sky"
              badge={`${sharedProfile?.work_start_time || '09:00'}–${sharedProfile?.work_end_time || '19:00'}`}
              isOpen={openProfileSection === 'hours'}
              onToggle={() => toggleProfileSection('hours')}
            >
              <WorkingHoursCard
                profile={sharedProfile}
                onUpdated={(updated) => {
                  setSharedProfile(updated);
                  saveCachedProfile(updated);
                }}
                t={t}
                embedded
              />
            </ProfileAccordionSection>

            {/* Shifokorlar va xodimlar boshqaruvi (faqat CLINIC_ADMIN uchun) */}
            {staffRole === 'CLINIC_ADMIN' && (
              <ProfileAccordionSection
                title={t('staffAndDoctors')}
                subtitle={t('staffAndDoctorsSubtitle')}
                icon={<Users className="h-4.5 w-4.5" />}
                iconTone="emerald"
                badge={clinicMembers.length > 0 ? String(clinicMembers.length) : null}
                isOpen={openProfileSection === 'members'}
                onToggle={() => toggleProfileSection('members')}
              >
                <ClinicMembersManager
                  t={t}
                  members={clinicMembers}
                  onMembersChanged={setClinicMembers}
                  formatMoney={formatMoney}
                />
              </ProfileAccordionSection>
            )}

            {/* Xizmatlar va Patient Portal narxlari katalogi */}
            <ProfileAccordionSection
              title={t('servicesAndPrices')}
              icon={<ClipboardList className="h-4.5 w-4.5" />}
              iconTone="indigo"
              badge={String(catalogServices.length)}
              isOpen={openProfileSection === 'services'}
              onToggle={() => toggleProfileSection('services')}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    {t('portalServicesSubtitle')}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setServiceCatalogError('');
                      setServiceCatalogNotice('');
                      setIsAddingServiceOpen((prev) => !prev);
                    }}
                    className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-sky-200/80 bg-sky-500/10 px-2.5 py-1.5 text-xs font-semibold text-sky-700 transition hover:bg-sky-500/20 dark:border-sky-400/25 dark:bg-sky-400/15 dark:text-sky-300"
                  >
                    <PlusCircle className="h-3.5 w-3.5" />
                    <span>{t('addService')}</span>
                  </button>
                </div>

              {serviceCatalogNotice && (
                <p role="status" className="flex items-center gap-2 rounded-2xl border border-emerald-300/60 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-700 dark:border-emerald-400/20 dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{serviceCatalogNotice}</span>
                </p>
              )}
              {serviceCatalogError && (
                <p role="alert" className="rounded-2xl border border-rose-200/70 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:border-rose-400/20 dark:text-rose-300">
                  {serviceCatalogError}
                </p>
              )}

              {isAddingServiceOpen && (
                <form
                  ref={addServiceFormRef}
                  onSubmit={handleCreateCatalogService}
                  className="space-y-2.5 rounded-2xl border border-sky-200/80 bg-white/75 p-3 dark:border-white/15 dark:bg-slate-950/65"
                >
                  <div>
                    <input
                      id="new-catalog-service-name"
                      type="text"
                      value={newServiceDraft.name}
                      onChange={(e) => setNewServiceDraft({ ...newServiceDraft, name: e.target.value })}
                      placeholder={t('serviceName')}
                      disabled={isCreatingService}
                      className="box-border min-h-[40px] w-full rounded-xl border border-slate-200/90 bg-white px-3 py-2 text-[16px] text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/30 dark:border-white/15 dark:bg-slate-900 dark:text-white"
                      required
                    />
                    <label
                      htmlFor="new-catalog-service-name"
                      className="mt-1 block px-1 text-xs font-medium text-slate-500 dark:text-slate-400"
                    >
                      {t('serviceName')}
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <input
                        id="new-catalog-service-duration"
                        type="number"
                        min="15"
                        max="240"
                        step="5"
                        value={newServiceDraft.duration_minutes}
                        onChange={(e) => setNewServiceDraft({ ...newServiceDraft, duration_minutes: e.target.value })}
                        placeholder={t('serviceDurationMinutes')}
                        disabled={isCreatingService}
                        className="box-border min-h-[40px] w-full rounded-xl border border-slate-200/90 bg-white px-3 py-2 text-[16px] text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/30 dark:border-white/15 dark:bg-slate-900 dark:text-white"
                        required
                      />
                      <label
                        htmlFor="new-catalog-service-duration"
                        className="mt-1 block px-1 text-xs font-medium text-slate-500 dark:text-slate-400"
                      >
                        {t('serviceDurationMinutes')}
                      </label>
                    </div>
                    <div>
                      <input
                        id="new-catalog-service-price"
                        type="text"
                        inputMode="decimal"
                        value={newServiceDraft.price}
                        onChange={(e) => setNewServiceDraft({ ...newServiceDraft, price: e.target.value })}
                        placeholder={t('servicePrice')}
                        disabled={isCreatingService}
                        className="box-border min-h-[40px] w-full rounded-xl border border-slate-200/90 bg-white px-3 py-2 text-[16px] text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/30 dark:border-white/15 dark:bg-slate-900 dark:text-white"
                        required
                      />
                      <label
                        htmlFor="new-catalog-service-price"
                        className="mt-1 block px-1 text-xs font-medium text-slate-500 dark:text-slate-400"
                      >
                        {t('servicePrice')}
                      </label>
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setIsAddingServiceOpen(false)}
                      disabled={isCreatingService}
                      className="rounded-xl border border-slate-200/80 bg-white/75 px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-white/15 dark:bg-white/10 dark:text-slate-200"
                    >
                      {t('cancel')}
                    </button>
                    <SaveActionButton
                      type="submit"
                      isLoading={isCreatingService}
                      hasError={Boolean(serviceCatalogError)}
                      label={t('save')}
                      loadingLabel={t('saving')}
                      doneLabel={t('saved')}
                      spinnerClassName="h-3.5 w-3.5"
                      className="relative inline-flex items-center gap-1.5 overflow-hidden rounded-xl bg-sky-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-60 dark:bg-sky-500 dark:hover:bg-sky-600"
                    />
                  </div>
                </form>
              )}

              <div className="space-y-2">
                {catalogServices.map((service) => {
                  const isEditingThis = editingServiceId === service.id;
                  const isSavingThis = savingServiceId === service.id;
                  const isDeletingThis = deletingServiceId === service.id;
                  const isPlaceholder = typeof service.id === 'string' && service.id.startsWith('default-');
                  return (
                    <div
                      key={service.id ?? service.name}
                      className="rounded-2xl border border-slate-200/90 bg-white/80 px-3.5 py-2.5 dark:border-white/14 dark:bg-slate-900/70"
                    >
                      {isEditingThis ? (
                        <form ref={editServiceFormRef} onSubmit={(e) => handleSaveCatalogService(e, service)} className="space-y-2">
                          <div>
                            <input
                              id={`edit-catalog-service-name-${service.id}`}
                              type="text"
                              value={serviceDraft.name}
                              onChange={(e) => setServiceDraft({ ...serviceDraft, name: e.target.value })}
                              placeholder={t('serviceName')}
                              disabled={isSavingThis}
                              className="box-border min-h-[40px] w-full rounded-xl border border-slate-200/90 bg-white px-3 py-1.5 text-[16px] text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/30 dark:border-white/15 dark:bg-slate-950/80 dark:text-white"
                              required
                            />
                            <label
                              htmlFor={`edit-catalog-service-name-${service.id}`}
                              className="mt-1 block px-1 text-xs font-medium text-slate-500 dark:text-slate-400"
                            >
                              {t('serviceName')}
                            </label>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <input
                                id={`edit-catalog-service-duration-${service.id}`}
                                type="number"
                                min="15"
                                max="240"
                                step="5"
                                value={serviceDraft.duration_minutes}
                                onChange={(e) => setServiceDraft({ ...serviceDraft, duration_minutes: e.target.value })}
                                placeholder={t('serviceDurationMinutes')}
                                disabled={isSavingThis}
                                className="box-border min-h-[40px] w-full rounded-xl border border-slate-200/90 bg-white px-3 py-1.5 text-[16px] text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/30 dark:border-white/15 dark:bg-slate-950/80 dark:text-white"
                                required
                              />
                              <label
                                htmlFor={`edit-catalog-service-duration-${service.id}`}
                                className="mt-1 block px-1 text-xs font-medium text-slate-500 dark:text-slate-400"
                              >
                                {t('serviceDurationMinutes')}
                              </label>
                            </div>
                            <div>
                              <input
                                id={`edit-catalog-service-price-${service.id}`}
                                type="text"
                                inputMode="decimal"
                                value={serviceDraft.price}
                                onChange={(e) => setServiceDraft({ ...serviceDraft, price: e.target.value })}
                                placeholder={t('servicePrice')}
                                disabled={isSavingThis}
                                className="box-border min-h-[40px] w-full rounded-xl border border-slate-200/90 bg-white px-3 py-1.5 text-[16px] text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/30 dark:border-white/15 dark:bg-slate-950/80 dark:text-white"
                                required
                              />
                              <label
                                htmlFor={`edit-catalog-service-price-${service.id}`}
                                className="mt-1 block px-1 text-xs font-medium text-slate-500 dark:text-slate-400"
                              >
                                {t('servicePrice')}
                              </label>
                            </div>
                          </div>
                          <div className="flex justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={cancelServiceEditor}
                              disabled={isSavingThis}
                              className="rounded-xl border border-slate-200/80 bg-white/80 px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-white/15 dark:bg-white/10 dark:text-slate-200"
                            >
                              {t('cancel')}
                            </button>
                            <SaveActionButton
                              type="submit"
                              isLoading={isSavingThis}
                              hasError={Boolean(serviceCatalogError)}
                              label={t('save')}
                              loadingLabel={t('saving')}
                              doneLabel={t('saved')}
                              spinnerClassName="h-3.5 w-3.5"
                              className="relative inline-flex items-center gap-1.5 overflow-hidden rounded-xl bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-60 dark:bg-sky-500 dark:hover:bg-sky-600"
                            />
                          </div>
                        </form>
                      ) : (
                        <div className="flex items-center justify-between gap-2.5">
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {getCatalogServiceLabel(service, t)}
                            </p>
                            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                              {t('portalDurationMinutes', { minutes: service.duration_minutes || 30 })}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <span className="text-sm font-bold text-sky-600 dark:text-sky-400">
                              {formatMoney(service.price)}
                            </span>
                            <button
                              type="button"
                              onClick={() => openServiceEditor(service)}
                              disabled={savingServiceId !== null || deletingServiceId !== null}
                              aria-label={t('editPrice')}
                              title={t('edit')}
                              className="rounded-xl border border-slate-200/80 bg-slate-50 p-1.5 text-slate-700 transition hover:bg-white dark:border-white/15 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/15"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            {!isPlaceholder && catalogServices.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleDeleteCatalogService(service)}
                                disabled={savingServiceId !== null || deletingServiceId !== null}
                                aria-label={t('delete')}
                                className="rounded-xl border border-rose-200/70 bg-rose-50/80 p-1.5 text-rose-600 transition hover:bg-rose-100 dark:border-rose-400/20 dark:bg-rose-500/15 dark:text-rose-300"
                              >
                                {isDeletingThis
                                  ? <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                                  : <Trash2 className="h-3.5 w-3.5" />}
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              </div>
            </ProfileAccordionSection>

            <ProfileAccordionSection
              title={t('revenueStats')}
              icon={<Wallet className="h-4.5 w-4.5" />}
              iconTone="emerald"
              badge={stats?.monthly_revenue ? formatMoney(stats.monthly_revenue) : null}
              isOpen={openProfileSection === 'revenue'}
              onToggle={() => toggleProfileSection('revenue')}
            >
              <RevenueChartCard
                t={t}
                formatMoney={formatMoney}
                fallbackMonthlyRevenue={stats?.monthly_revenue}
                refreshTrigger={revenueRefreshTick}
                embedded
              />
            </ProfileAccordionSection>

            {staffRole === 'CLINIC_ADMIN' && (
              <ProfileAccordionSection
                title={t('subscriptionTitle')}
                subtitle={t('subscriptionSubtitle')}
                icon={<Crown className="h-4.5 w-4.5" />}
                iconTone="indigo"
                badge={
                  subscriptionInfo
                    ? subscriptionInfo.is_active_now === false
                      ? t('subscriptionExpired')
                      : subscriptionInfo.plan_display || subscriptionInfo.plan
                    : null
                }
                isOpen={openProfileSection === 'subscription'}
                onToggle={() => toggleProfileSection('subscription')}
              >
                <ClinicSubscriptionManager
                  t={t}
                  formatMoney={formatMoney}
                  onSubscriptionUpdated={(sub) => setSubscriptionInfo(sub)}
                />
              </ProfileAccordionSection>
            )}

            {staffRole === 'CLINIC_ADMIN' && (
              <ProfileAccordionSection
                title={t('integrationsTitle')}
                subtitle={t('integrationsSubtitle')}
                icon={<Link2 className="h-4.5 w-4.5" />}
                iconTone="sky"
                isOpen={openProfileSection === 'integrations'}
                onToggle={() => toggleProfileSection('integrations')}
              >
                <ClinicIntegrationsManager t={t} />
              </ProfileAccordionSection>
            )}

            {staffRole === 'CLINIC_ADMIN' && (
              <ProfileAccordionSection
                title={t('bannersManagerTitle')}
                icon={<Megaphone className="h-4.5 w-4.5" />}
                iconTone="sky"
                badge={promoBanners.length > 0 ? String(promoBanners.length) : null}
                isOpen={openProfileSection === 'banners'}
                onToggle={() => toggleProfileSection('banners')}
              >
                <PromoBannersManager
                  t={t}
                  banners={promoBanners}
                  services={catalogServices}
                  onBannersChanged={setPromoBanners}
                />
              </ProfileAccordionSection>
            )}

            <ProfileAccordionSection
              title={t('aboutApp')}
              subtitle={t('appVersion', { version: APP_VERSION })}
              icon={<Sparkles className="h-4.5 w-4.5" />}
              iconTone="slate"
              isOpen={openProfileSection === 'about'}
              onToggle={() => toggleProfileSection('about')}
            >
              <p className="text-sm text-slate-600 dark:text-slate-300">
                {t('aboutAppText')}
              </p>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/90 pt-2.5 dark:border-slate-700/80">
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  {t('appVersion', { version: APP_VERSION })}
                </p>
                <button
                  type="button"
                  onClick={reopenOnboarding}
                  className="inline-flex items-center gap-1 rounded-xl border border-sky-200/70 bg-sky-500/10 px-2.5 py-1 text-xs font-semibold text-sky-700 transition hover:bg-sky-500/20 dark:border-sky-400/20 dark:bg-sky-400/15 dark:text-sky-300"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {t('onboardingReplay')}
                </button>
              </div>
            </ProfileAccordionSection>
          </section>
        )}

        {activeTab === 'chat' && (
          <ChatPanel
            role="dentist"
            t={t}
            locale={locale}
            threads={chatThreads}
            patients={patients}
            initialPatient={chatInitialPatient}
            onClearInitialPatient={() => setChatInitialPatient(null)}
            onThreadsUpdated={fetchChatThreads}
          />
        )}
      </main>

      {selectedPatient && (
        <Modal
          isOpen={Boolean(selectedPatient)}
          isClosing={closingModals.patientDetails}
          canClose={serviceActionId === null && !isSavingPayment && savingToothNumber === null && !paymentTarget && !appointmentEdit && !discountTarget}
          onRequestClose={closePatientDetails}
          onCloseComplete={finalizeClosePatientDetails}
          zIndexClass="z-50"
          backdropClassName="items-end p-0 sm:items-center sm:p-4"
          dialogClassName="h-[93dvh] max-h-[93dvh] max-w-xl rounded-t-3xl p-4 pb-6 sm:h-auto sm:max-h-[90dvh] sm:rounded-3xl sm:p-5"
          ariaLabelledBy="patient-details-title"
        >
            <header className="sticky -top-4 z-20 -mx-4 -mt-4 mb-3.5 flex items-center justify-between gap-3 border-b border-teal-100/80 bg-white/95 px-4 py-3 backdrop-blur-xl dark:border-teal-300/15 dark:bg-[#0a1820]/96 sm:-mx-5 sm:-mt-5 sm:px-5">
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-sky-600 dark:text-sky-400">
                  {t('patientCard')}
                </p>
                <div className="mt-0.5 flex items-center gap-2">
                  <h2 id="patient-details-title" className="truncate text-lg font-bold leading-snug text-slate-900 dark:text-white">
                    {patientDetails?.full_name || selectedPatient?.full_name || t('patientCard')}
                  </h2>
                  {patientDetails && (
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                        Number(patientDetails.balance_due || 0) < 0
                          ? 'bg-rose-500/15 text-rose-700 dark:bg-rose-400/15 dark:text-rose-300'
                          : 'bg-emerald-500/15 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300'
                      }`}
                    >
                      {formatBalance(patientDetails.balance_due, language, t('currency'))}
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={closePatientDetails}
                disabled={serviceActionId !== null || isSavingPayment || savingToothNumber !== null}
                aria-label={t('closePatientCard')}
                className="shrink-0 rounded-xl p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </header>

            {patientDetails ? (
              <div className="space-y-3">
                {paymentSuccessNotice && (
                  <div
                    role="status"
                    className="flex items-center gap-2 rounded-2xl border border-emerald-300/60 bg-emerald-500/10 px-3.5 py-2.5 text-sm font-medium text-emerald-700 backdrop-blur-md dark:border-emerald-400/20 dark:bg-emerald-400/15 dark:text-emerald-300"
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>{paymentSuccessNotice}</span>
                  </div>
                )}
                <div className="glass-card rounded-3xl p-4">
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <div>
                      <p className="text-xs text-slate-600 dark:text-slate-300">{t('phone')}</p>
                      <p className="mt-0.5 font-medium text-slate-900 dark:text-white">{formatUzbekPhoneDisplay(patientDetails.phone)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-600 dark:text-slate-300">{t('birthDate')}</p>
                      <p className="mt-0.5 font-medium text-slate-900 dark:text-white">
                        {patientDetails.birth_date
                          ? isoToDisplayDate(patientDetails.birth_date) || formatDate(patientDetails.birth_date)
                          : t('notEntered')}
                      </p>
                    </div>
                    {patientDetails.telegram_linked ? (
                      <>
                        <div className="min-w-0">
                          <p className="text-xs text-slate-600 dark:text-slate-300">Telegram</p>
                          {(() => {
                            const tgUsername = stripTelegramPrefix(patientDetails.telegram_username);
                            const tgUrl = getPatientTelegramProfileUrl(patientDetails);
                            const tgLabel = tgUsername
                              ? `@${tgUsername}`
                              : patientDetails.telegram_display_name || patientDetails.full_name;
                            if (!tgUrl) {
                              return (
                                <p className="mt-0.5 font-medium text-slate-500 dark:text-slate-400">
                                  {t('notEntered')}
                                </p>
                              );
                            }
                            return (
                              <a
                                href={tgUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => openTelegramProfileLink(e, tgUrl)}
                                className="mt-0.5 inline-flex max-w-full items-center gap-1.5 truncate font-medium text-sky-600 transition hover:text-sky-700 dark:text-sky-400 dark:hover:text-sky-300"
                              >
                                <Send className="h-3.5 w-3.5 shrink-0" />
                                <span className="truncate">{tgLabel}</span>
                              </a>
                            );
                          })()}
                        </div>
                        <div className="flex items-end">
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/80 bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:border-emerald-400/50 dark:bg-emerald-400/15 dark:text-emerald-300">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                            {t('telegramConnectedBadge')}
                          </span>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="col-span-2">
                          <p className="text-xs text-slate-600 dark:text-slate-300">Telegram</p>
                          {stripTelegramPrefix(patientDetails.telegram_username) ? (
                            (() => {
                              const tgUrl = getPatientTelegramProfileUrl(patientDetails);
                              return (
                                <a
                                  href={tgUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => openTelegramProfileLink(e, tgUrl)}
                                  className="mt-0.5 inline-flex items-center gap-1.5 font-medium text-sky-600 transition hover:text-sky-700 dark:text-sky-400 dark:hover:text-sky-300"
                                >
                                  <Send className="h-3.5 w-3.5" />
                                  @{stripTelegramPrefix(patientDetails.telegram_username)}
                                </a>
                              );
                            })()
                          ) : (
                            <p className="mt-0.5 font-medium text-slate-500 dark:text-slate-400">
                              {t('notEntered')}
                            </p>
                          )}
                        </div>
                        <div className="col-span-2 rounded-2xl border border-slate-200/70 bg-white/50 p-2.5 dark:border-white/14 dark:bg-slate-950/60">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/60 bg-amber-500/10 px-2.5 py-1 text-xs font-semibold text-amber-700 dark:border-amber-400/40 dark:bg-amber-400/15 dark:text-amber-300">
                              <span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden="true" />
                              {t('telegramNotConnectedBadge')}
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={handleGenerateTelegramLink}
                                disabled={telegramLinkLoading}
                                className="inline-flex items-center gap-1.5 rounded-xl border border-sky-200/80 bg-sky-500/10 px-2.5 py-1 text-xs font-semibold text-sky-700 transition hover:bg-sky-500/20 disabled:opacity-60 dark:border-sky-400/20 dark:bg-sky-400/15 dark:text-sky-300"
                              >
                                {telegramLinkLoading
                                  ? <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                                  : <Link2 className="h-3.5 w-3.5" />}
                                {t('createTelegramLink')}
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  if (telegramStatusChecking || !patientDetails?.id) return;
                                  setTelegramStatusChecking(true);
                                  try {
                                    await refreshPatientDetails(patientDetails.id, { background: true });
                                  } finally {
                                    setTelegramStatusChecking(false);
                                  }
                                }}
                                disabled={telegramStatusChecking}
                                aria-label={t('refresh')}
                                title={t('refresh')}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-xl border border-slate-200/80 bg-white/70 text-slate-600 transition hover:bg-white disabled:opacity-60 dark:border-white/10 dark:bg-white/10 dark:text-slate-300 dark:hover:bg-white/20"
                              >
                                <RefreshCw className={`h-3.5 w-3.5 ${telegramStatusChecking ? 'animate-spin' : ''}`} />
                              </button>
                            </div>
                          </div>
                          {telegramLinkData?.link && (
                            <div className="mt-2 rounded-xl border border-sky-200/70 bg-white/75 p-2 text-xs dark:border-sky-400/20 dark:bg-slate-900/60">
                              {telegramLinkData.copied && (
                                <p className="mb-1 flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-300">
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  {t('telegramLinkCopied')}
                                </p>
                              )}
                              <div className="flex items-center gap-2">
                                <a
                                  href={telegramLinkData.link}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="min-w-0 flex-1 truncate font-mono text-xs text-sky-700 underline dark:text-sky-300"
                                >
                                  {telegramLinkData.link}
                                </a>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    if (navigator.clipboard?.writeText) {
                                      await navigator.clipboard.writeText(telegramLinkData.link);
                                      setTelegramLinkData((prev) => prev ? { ...prev, copied: true } : prev);
                                    }
                                  }}
                                  aria-label={t('createTelegramLink')}
                                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-sky-600/90 px-2 py-1 text-xs font-semibold text-white transition hover:bg-sky-600"
                                >
                                  <Copy className="h-3 w-3" />
                                </button>
                              </div>
                            </div>
                          )}
                          {telegramLinkError && (
                            <p className="mt-1.5 text-xs text-rose-600 dark:text-rose-300">
                              {telegramLinkError}
                            </p>
                          )}
                        </div>
                      </>
                    )}
                    <div className={`col-span-2 flex flex-col items-start justify-between gap-2.5 rounded-2xl border px-3 py-2.5 sm:flex-row sm:items-center ${
                      Number(patientDetails.balance_due || 0) < 0
                        ? 'border-rose-300/70 bg-rose-500/12 dark:border-rose-400/30 dark:bg-rose-400/15'
                        : 'border-emerald-300/60 bg-emerald-500/10 dark:border-emerald-400/20 dark:bg-emerald-400/15'
                    }`}>
                      <div>
                        <p className={`text-xs font-medium ${
                          Number(patientDetails.balance_due || 0) < 0 ? 'text-rose-700 dark:text-rose-300' : 'text-emerald-700 dark:text-emerald-300'
                        }`}>
                          {Number(patientDetails.balance_due || 0) < 0 ? t('patientDebt') : t('patientBalance')}
                        </p>
                        <p className={`mt-0.5 text-base font-bold ${
                          Number(patientDetails.balance_due || 0) < 0 ? 'text-rose-600 dark:text-rose-300' : 'text-emerald-600 dark:text-emerald-300'
                        }`}>
                          {formatBalance(patientDetails.balance_due, language, t('currency'))}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const debtAmount = Number(patientDetails.balance_due || 0) < 0
                            ? String(Math.abs(Number(patientDetails.balance_due || 0)))
                            : '';
                          openPaymentModal({ type: 'deposit' }, debtAmount);
                        }}
                        className={`flex w-full shrink-0 items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-3 py-2 text-xs font-semibold text-white shadow-sm shadow-sky-600/20 transition hover:bg-sky-700 active:scale-[0.99] sm:w-auto dark:bg-sky-500 dark:hover:bg-sky-600 ${
                          Number(patientDetails.balance_due || 0) < 0
                            ? 'ring-2 ring-sky-400/45'
                            : ''
                        }`}
                      >
                        <PlusCircle className="h-4 w-4" />
                        {t('topUpBalance')}
                      </button>
                    </div>
                  </div>
                  <div className="mt-3 border-t border-slate-200/80 pt-3 dark:border-white/10">
                    <p className="text-xs text-slate-600 dark:text-slate-300">{t('medicalNotes')}</p>
                    <p className="mt-1 whitespace-pre-wrap text-sm text-slate-900 dark:text-white">
                      {patientDetails.medical_notes || t('noNotes')}
                    </p>
                  </div>
                </div>

                <div>
                  <ProfileAccordionSection
                    title={t('toothChart')}
                    subtitle={t('toothChartSubtitle')}
                    icon={<Stethoscope className="h-4.5 w-4.5" />}
                    iconTone="sky"
                    badge={`${(patientDetails.teeth || []).filter((item) => item?.status && item.status !== 'healthy').length}/32`}
                    isOpen={openPatientSection === 'teeth'}
                    onToggle={() => togglePatientSection('teeth')}
                  >
                    {openPatientSection === 'teeth' && (
                      <ToothChart
                        teeth={patientDetails.teeth || []}
                        onUpdateTooth={handleUpdatePatientTooth}
                        onClearError={() => setToothError('')}
                        savingToothNumber={savingToothNumber}
                        errorMessage={toothError}
                        embedded
                        t={t}
                      />
                    )}
                  </ProfileAccordionSection>

                  <ProfileAccordionSection
                    title={t('appointments')}
                    subtitle={t('personalAndServices')}
                    icon={<CalendarDays className="h-4.5 w-4.5" />}
                    iconTone="indigo"
                    badge={
                      patientDetailsLoading
                        ? '...'
                        : String(activePatientAppointments.length)
                    }
                    isOpen={openPatientSection === 'appointments'}
                    onToggle={() => togglePatientSection('appointments')}
                  >
                    <div className="space-y-2.5">
                      {patientDetailsError && (!patientDetails.appointments || patientDetails.appointments.length === 0) && (
                        <div className="flex items-center justify-between gap-3 rounded-2xl border border-dashed border-slate-300/80 bg-white/50 p-3 text-xs text-slate-600 dark:border-white/15 dark:bg-slate-950/50 dark:text-slate-300">
                          <div className="min-w-0">
                            <p className="font-medium text-slate-700 dark:text-slate-200">{patientDetailsError}</p>
                            {patientDetailsErrorDetail && (
                              <p className="mt-0.5 break-words font-mono text-xs text-slate-500 dark:text-slate-400">
                                {patientDetailsErrorDetail}
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => openPatientDetails(selectedPatient)}
                            disabled={patientDetailsLoading}
                            className="shrink-0 rounded-xl border border-sky-200/70 bg-sky-500/10 px-2.5 py-1.5 font-semibold text-sky-700 transition hover:bg-sky-500/20 disabled:opacity-60 dark:border-sky-400/20 dark:bg-sky-400/15 dark:text-sky-300"
                          >
                            {t('refreshData')}
                          </button>
                        </div>
                      )}
                      {!patientDetailsLoading && !patientDetailsError && activePatientAppointments.length === 0 && (
                        <div className="rounded-2xl border border-dashed border-slate-300/80 p-4 text-center text-xs text-slate-600 dark:border-white/15 dark:text-slate-300">
                          {t('noAppointmentsFound')}
                        </div>
                      )}
                      {activePatientAppointments.map((appointment) => renderPatientAppointmentCard(appointment))}
                      {cancelledPatientAppointments.length > 0 && (
                        <div ref={cancelledPatientRef} className="pt-1">
                          <button
                            type="button"
                            onClick={() => setShowCancelledPatient((prev) => !prev)}
                            className="flex w-full items-center justify-between rounded-2xl border border-slate-200/80 bg-white/55 px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-white/80 dark:border-white/14 dark:bg-slate-950/60 dark:text-slate-300 dark:hover:bg-white/10"
                          >
                            <span>{t('cancelledAppointmentsCount', { count: cancelledPatientAppointments.length })}</span>
                            <ChevronDown className={`h-4 w-4 transition-transform ${showCancelledPatient ? 'rotate-180' : ''}`} />
                          </button>
                          {showCancelledPatient && (
                            <div className="mt-2 space-y-2">
                              {cancelledPatientAppointments.map((appointment) => renderPatientAppointmentCard(appointment))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </ProfileAccordionSection>

                  <ProfileAccordionSection
                    title={t('services')}
                    subtitle={`${t('plannedServices')}: ${patientTreatments.filter((treatment) => treatment.status === 'PLANNED' && !treatment.is_completed).length} • ${t('providedServices')}: ${patientTreatments.filter((treatment) => treatment.status === 'COMPLETED' || Boolean(treatment.is_completed)).length}`}
                    icon={<ClipboardList className="h-4.5 w-4.5" />}
                    iconTone="emerald"
                    badge={String(patientTreatments.length)}
                    isOpen={openPatientSection === 'services'}
                    onToggle={() => togglePatientSection('services')}
                  >
                    <div className="space-y-3">
                      <div className="grid grid-cols-2 rounded-2xl border border-slate-200/80 bg-white/55 p-1 dark:border-white/14 dark:bg-slate-950/60">
                        <button
                          type="button"
                          onClick={() => setPatientServiceTab('planned')}
                          className={`rounded-xl px-2 py-2 text-xs font-medium transition sm:text-sm ${
                            patientServiceTab === 'planned'
                              ? 'bg-white text-sky-700 shadow-xs dark:bg-white/15 dark:text-sky-300'
                              : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {t('plannedServices')} ({patientTreatments.filter((treatment) => treatment.status === 'PLANNED' && !treatment.is_completed).length})
                        </button>
                        <button
                          type="button"
                          onClick={() => setPatientServiceTab('completed')}
                          className={`rounded-xl px-2 py-2 text-xs font-medium transition sm:text-sm ${
                            patientServiceTab === 'completed'
                              ? 'bg-white text-emerald-700 shadow-xs dark:bg-white/15 dark:text-emerald-300'
                              : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {t('providedServices')} ({patientTreatments.filter((treatment) => treatment.status === 'COMPLETED' || Boolean(treatment.is_completed)).length})
                        </button>
                      </div>

                      {serviceError && (
                        <p role="alert" className="rounded-2xl border border-rose-200/70 bg-rose-500/10 px-3 py-2 text-sm text-rose-700 dark:border-rose-400/20 dark:text-rose-300">
                          {serviceError}
                        </p>
                      )}

                      {visibleTreatments.length ? (
                        <div className="space-y-2.5">
                          {visibleTreatments.map((treatment) => {
                            const origPrice = Number(treatment.original_price ?? 0);
                            const finalPrice = Number(treatment.price ?? 0);
                            const hasDiscount = Number.isFinite(origPrice) && origPrice > finalPrice + 0.001;
                            const discountBadgeText = hasDiscount
                              ? (
                                  treatment.discount_type === 'PERCENT' && Number(treatment.discount_value) > 0
                                    ? `-${Number(treatment.discount_value).toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1')}%`
                                    : `-${formatMoney(origPrice - finalPrice)}`
                                )
                              : '';
                            return (
                              <article
                                key={treatment.id}
                                className="rounded-2xl border border-slate-200/80 bg-white/65 p-3.5 dark:border-white/12 dark:bg-slate-950/55"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0 flex-1">
                                    <h4 className="text-[15px] leading-snug font-semibold text-slate-900 dark:text-white">
                                      {treatment.procedure_name}
                                    </h4>
                                    <p className="mt-1 flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">
                                      <CalendarDays className="h-3.5 w-3.5 shrink-0" />
                                      {formatDateTime(
                                        patientServiceTab === 'planned'
                                          ? treatment.appointment_time
                                          : treatment.performed_at
                                      )}
                                    </p>
                                  </div>
                                  <div className="shrink-0 text-right">
                                    <p className="text-[15px] font-bold text-slate-900 dark:text-slate-100">
                                      {formatMoney(treatment.price)}
                                    </p>
                                    {hasDiscount && (
                                      <div className="mt-0.5 flex items-center justify-end gap-1">
                                        <span className="text-xs font-medium text-slate-400 line-through">
                                          {formatMoney(origPrice)}
                                        </span>
                                        {discountBadgeText && (
                                          <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:bg-amber-400/15 dark:text-amber-300">
                                            {discountBadgeText}
                                          </span>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                </div>

                                <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-slate-200/75 pt-2.5 dark:border-white/10">
                                  {!treatment.is_paid && (
                                    <button
                                      type="button"
                                      onClick={() => openDiscountModal(treatment)}
                                      disabled={
                                        serviceActionId !== null ||
                                        isSavingDiscount ||
                                        isSavingPayment
                                      }
                                      aria-label={t('giveDiscount')}
                                      title={t('giveDiscount')}
                                      className="inline-flex items-center gap-1 rounded-xl border border-amber-200/90 bg-amber-50/85 px-2.5 py-1.5 text-xs font-semibold text-amber-700 transition hover:bg-amber-100/90 active:scale-95 disabled:opacity-50 dark:border-amber-400/25 dark:bg-amber-400/15 dark:text-amber-300 dark:hover:bg-amber-400/25"
                                    >
                                      <Percent className="h-3 w-3 shrink-0" />
                                      <span>{t('giveDiscount')}</span>
                                    </button>
                                  )}
                                  {patientServiceTab === 'planned' && (
                                    <button
                                      type="button"
                                      onClick={() => handleCompleteTreatment(treatment.id)}
                                      disabled={
                                        serviceActionId !== null ||
                                        isSavingDiscount ||
                                        isSavingPayment
                                      }
                                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-600/95 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-600 disabled:opacity-60"
                                    >
                                      {serviceActionId === treatment.id
                                        ? <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                                        : <CheckCircle2 className="h-3.5 w-3.5" />}
                                      {t('finish')}
                                    </button>
                                  )}
                                  {treatment.is_paid ? (
                                    <span className="inline-flex items-center gap-1 rounded-xl bg-emerald-500/15 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300">
                                      <CheckCircle2 className="h-3.5 w-3.5" />
                                      {t('paid')}
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        openPaymentModal({ type: 'treatment', treatment });
                                      }}
                                      disabled={
                                        isSavingPayment ||
                                        serviceActionId !== null ||
                                        isSavingDiscount
                                      }
                                      className="inline-flex items-center gap-1 rounded-xl bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-sky-700 active:scale-[0.99] disabled:opacity-60 dark:bg-sky-500 dark:hover:bg-sky-600"
                                    >
                                      <Wallet className="h-3.5 w-3.5" />
                                      {t('pay')}
                                    </button>
                                  )}
                                </div>
                              </article>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="rounded-2xl border border-dashed border-slate-300/80 px-4 py-6 text-center dark:border-white/15">
                          <p className="text-sm text-slate-600 dark:text-slate-300">
                            {patientServiceTab === 'planned'
                              ? t('noPlannedServices')
                              : t('noProvidedServices')}
                          </p>
                        </div>
                      )}
                    </div>
                  </ProfileAccordionSection>

                  <ProfileAccordionSection
                    title={t('paymentHistory')}
                    subtitle={patientPayments.length ? `${patientPayments.length} ta to'lov` : t('noPaymentsYet')}
                    icon={<Receipt className="h-4.5 w-4.5" />}
                    iconTone="slate"
                    badge={String(patientPayments.length)}
                    isOpen={openPatientSection === 'payments'}
                    onToggle={() => togglePatientSection('payments')}
                  >
                    <div ref={paymentHistoryRef}>
                      {visiblePayments.length > 0 ? (
                        <div className="max-h-64 space-y-2.5 overflow-y-auto overscroll-contain pr-0.5">
                          {visiblePayments.map((payment) => {
                            const item = getPaymentHistoryItemContent(payment, t);
                            return (
                              <div
                                key={payment.id}
                                className="flex items-start justify-between gap-3 rounded-xl border border-slate-200/80 bg-white/80 px-3.5 py-2.5 shadow-xs dark:border-white/12 dark:bg-slate-950/60"
                              >
                                <div className="min-w-0 flex-1">
                                  <p className="text-sm leading-snug font-semibold text-slate-900 dark:text-slate-100">
                                    {item.title}
                                  </p>
                                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs leading-normal text-slate-600 dark:text-slate-300">
                                    <span>{formatDateTime(payment.payment_date)}</span>
                                    <span aria-hidden="true">•</span>
                                    <span className="rounded-md border border-slate-200/80 bg-slate-100/90 px-1.5 py-0.5 font-medium text-slate-700 dark:border-white/10 dark:bg-white/10 dark:text-slate-200">
                                      {item.methodLabel}
                                    </span>
                                    {item.statusLabel && (
                                      <span
                                        className={`rounded-md px-1.5 py-0.5 text-[12px] font-semibold ${
                                          item.status === 'PENDING'
                                            ? 'bg-amber-500/15 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300'
                                            : 'bg-rose-500/15 text-rose-700 dark:bg-rose-400/15 dark:text-rose-300'
                                        }`}
                                      >
                                        {item.statusLabel}
                                      </span>
                                    )}
                                    {item.customNote && (
                                      <>
                                        <span aria-hidden="true">•</span>
                                        <span>{item.customNote}</span>
                                      </>
                                    )}
                                  </div>
                                </div>
                                <span
                                  className={`shrink-0 whitespace-nowrap text-sm font-bold ${
                                    item.status === 'PENDING'
                                      ? 'text-amber-600 dark:text-amber-400'
                                      : item.status === 'FAILED' || item.status === 'CANCELLED'
                                        ? 'text-rose-600 line-through dark:text-rose-400'
                                        : item.isDeposit
                                          ? 'text-sky-600 dark:text-sky-400'
                                          : 'text-slate-700 dark:text-slate-200'
                                  }`}
                                >
                                  {item.isDeposit ? '+' : '-'}{formatMoney(payment.amount_paid)}
                                </span>
                              </div>
                            );
                          })}
                          {patientPayments.length > 5 && (
                            <div className="pt-1 text-center">
                              <button
                                type="button"
                                onClick={() => setShowAllPayments((prev) => !prev)}
                                className="text-xs font-semibold text-sky-600 hover:underline dark:text-sky-400"
                              >
                                {showAllPayments
                                  ? t('showLessPayments')
                                  : t('showAllPayments', { count: patientPayments.length })}
                              </button>
                            </div>
                          )}
                        </div>
                      ) : (
                        <p className="text-xs text-slate-600 dark:text-slate-300">{t('noPaymentsYet')}</p>
                      )}
                    </div>
                  </ProfileAccordionSection>
                </div>
              </div>
            ) : null}
        </Modal>
      )}

      {appointmentEdit && (
        <Modal
          isOpen={Boolean(appointmentEdit)}
          isClosing={closingModals.appointmentEdit}
          canClose={!isSavingAppointment}
          onRequestClose={closeAppointmentEdit}
          onCloseComplete={finalizeCloseAppointmentEdit}
          zIndexClass="z-60"
          backdropClassName="items-center p-4"
          dialogClassName="max-h-[90dvh] max-w-md rounded-3xl p-5"
          ariaLabelledBy="edit-appointment-title"
        >
            <header className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 id="edit-appointment-title" className="font-bold text-slate-900 dark:text-white">
                  {t('editAppointment')}
                </h2>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  {appointmentEdit.appointment.patient?.full_name}
                </p>
              </div>
              <button
                type="button"
                onClick={closeAppointmentEdit}
                disabled={isSavingAppointment}
                aria-label={t('closeModal')}
                className="rounded-xl p-2 text-slate-500 transition hover:bg-white/60 hover:text-slate-900 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </header>

            <form onSubmit={handleSaveAppointmentEdit} className="space-y-3">
              <div className="min-w-0 max-w-full">
                <label htmlFor="edit-appointment-time" className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  {t('appointmentTime')}
                </label>
                <div className="min-w-0 max-w-full overflow-hidden rounded-2xl">
                  <input
                    id="edit-appointment-time"
                    type="datetime-local"
                    value={appointmentEdit.appointment_time}
                    onChange={(event) => setAppointmentEdit({
                      ...appointmentEdit,
                      appointment_time: event.target.value
                    })}
                    className="box-border block min-h-[42px] w-full min-w-0 max-w-full appearance-none rounded-2xl border border-slate-200/80 bg-white/75 px-3 py-2.5 scroll-mt-24 scroll-mb-36 text-[16px] text-slate-900 backdrop-blur-md outline-none transition focus:border-sky-500 focus:bg-white focus:ring-2 focus:ring-sky-500/30 dark:border-white/14 dark:bg-slate-950/60 dark:text-white dark:focus:bg-slate-950/85"
                    required
                  />
                </div>
              </div>

              {appointmentEdit.appointment.treatments?.length > 1 && (
                <div className="min-w-0 max-w-full">
                  <label htmlFor="edit-appointment-treatment" className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    {t('serviceToEdit')}
                  </label>
                  <select
                    id="edit-appointment-treatment"
                    value={appointmentEdit.treatment_id}
                    onChange={(event) => {
                      const treatment = appointmentEdit.appointment.treatments.find(
                        (item) => item.id === Number(event.target.value)
                      );
                      const activeCatalogNames = catalogServices
                        .filter((svc) => svc.is_active !== false)
                        .map((svc) => svc.name);
                      setAppointmentEdit({
                        ...appointmentEdit,
                        treatment_id: treatment.id,
                        procedure_name: treatment.procedure_name,
                        price: treatment.price,
                        customService: !activeCatalogNames.includes(treatment.procedure_name),
                        hasTreatment: true
                      });
                    }}
                    className="box-border w-full min-w-0 max-w-full rounded-2xl border border-slate-200/80 bg-white/75 px-3 py-2.5 scroll-mt-24 scroll-mb-36 text-[16px] text-slate-900 backdrop-blur-md outline-none transition focus:border-sky-500 focus:bg-white focus:ring-2 focus:ring-sky-500/30 dark:border-white/14 dark:bg-slate-950/60 dark:text-white dark:focus:bg-slate-950/85"
                  >
                    {appointmentEdit.appointment.treatments.map((treatment) => (
                      <option key={treatment.id} value={treatment.id}>
                        {treatment.procedure_name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="min-w-0 max-w-full">
                <label htmlFor="edit-appointment-service" className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  {t('service')}
                </label>
                <select
                  id="edit-appointment-service"
                  value={appointmentEdit.customService ? '__custom__' : appointmentEdit.procedure_name}
                  disabled={Boolean(appointmentEdit.appointment.treatments?.find(
                    (item) => item.id === Number(appointmentEdit.treatment_id)
                  )?.is_paid)}
                  onChange={(event) => {
                    const val = event.target.value;
                    const customService = val === '__custom__';
                    const matched = catalogServices.find((svc) => svc.name === val);
                    setAppointmentEdit({
                      ...appointmentEdit,
                      customService,
                      procedure_name: customService ? '' : val,
                      ...(matched ? { price: formatEditablePrice(matched.price) } : {}),
                      hasTreatment: true
                    });
                  }}
                  className="box-border w-full min-w-0 max-w-full rounded-2xl border border-slate-200/80 bg-white/75 px-3 py-2.5 scroll-mt-24 scroll-mb-36 text-[16px] text-slate-900 backdrop-blur-md outline-none transition focus:border-sky-500 focus:bg-white focus:ring-2 focus:ring-sky-500/30 disabled:opacity-60 dark:border-white/14 dark:bg-slate-950/60 dark:text-white dark:focus:bg-slate-950/85"
                >
                  <option value="">{t('selectService')}</option>
                  {catalogServices
                    .filter((service) => service.is_active !== false)
                    .map((service) => (
                      <option key={service.id ?? service.name} value={service.name}>
                        {getCatalogServiceLabel(service, t)} — {formatMoney(service.price)}
                      </option>
                    ))}
                  <option value="__custom__">{t('customService')}</option>
                </select>
                {appointmentEdit.customService && (
                  <input
                    type="text"
                    value={appointmentEdit.procedure_name}
                    onChange={(event) => setAppointmentEdit({
                      ...appointmentEdit,
                      procedure_name: event.target.value,
                      hasTreatment: true
                    })}
                    placeholder={t('exampleTreatment')}
                    disabled={Boolean(appointmentEdit.appointment.treatments?.find(
                      (item) => item.id === Number(appointmentEdit.treatment_id)
                    )?.is_paid)}
                    className="box-border mt-2 w-full min-w-0 max-w-full rounded-2xl border border-slate-200/80 bg-white/75 px-3 py-2.5 scroll-mt-24 scroll-mb-36 text-[16px] text-slate-900 backdrop-blur-md outline-none transition focus:border-sky-500 focus:bg-white focus:ring-2 focus:ring-sky-500/30 disabled:opacity-60 dark:border-white/14 dark:bg-slate-950/60 dark:text-white dark:focus:bg-slate-950/85"
                    required
                  />
                )}
              </div>

              <div className="min-w-0 max-w-full">
                <label htmlFor="edit-appointment-price" className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  {t('servicePrice')}
                </label>
                <input
                  id="edit-appointment-price"
                  type="number"
                  min="0"
                  step="0.01"
                  value={appointmentEdit.price}
                  onChange={(event) => setAppointmentEdit({
                    ...appointmentEdit,
                    price: event.target.value,
                    hasTreatment: true
                  })}
                  disabled={Boolean(appointmentEdit.appointment.treatments?.find(
                    (item) => item.id === Number(appointmentEdit.treatment_id)
                  )?.is_paid)}
                  className="box-border w-full min-w-0 max-w-full rounded-2xl border border-slate-200/80 bg-white/75 px-3 py-2.5 scroll-mt-24 scroll-mb-36 text-[16px] text-slate-900 backdrop-blur-md outline-none transition focus:border-sky-500 focus:bg-white focus:ring-2 focus:ring-sky-500/30 disabled:opacity-60 dark:border-white/14 dark:bg-slate-950/60 dark:text-white dark:focus:bg-slate-950/85"
                  required
                />
                {appointmentEdit.appointment.treatments?.find(
                  (item) => item.id === Number(appointmentEdit.treatment_id)
                )?.is_paid && (
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{t('paidServiceEditNotice')}</p>
                )}
              </div>

              <div className="min-w-0 max-w-full">
                <label htmlFor="edit-appointment-note" className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  {t('noteComplaint')}
                </label>
                <textarea
                  id="edit-appointment-note"
                  rows="3"
                  value={appointmentEdit.complaint_or_note}
                  onChange={(event) => setAppointmentEdit({
                    ...appointmentEdit,
                    complaint_or_note: event.target.value
                  })}
                  className="box-border w-full min-w-0 max-w-full resize-none rounded-2xl border border-slate-200/80 bg-white/75 px-3 py-2.5 scroll-mt-24 scroll-mb-36 text-[16px] text-slate-900 backdrop-blur-md outline-none transition focus:border-sky-500 focus:bg-white focus:ring-2 focus:ring-sky-500/30 dark:border-white/14 dark:bg-slate-950/60 dark:text-white dark:focus:bg-slate-950/85"
                />
              </div>

              {appointmentEditError && (
                <p role="alert" className="rounded-2xl border border-rose-200/70 bg-rose-500/10 px-3 py-2 text-sm text-rose-700 dark:border-rose-400/20 dark:text-rose-300">
                  {appointmentEditError}
                </p>
              )}
              <SaveActionButton
                type="submit"
                isLoading={isSavingAppointment}
                hasError={Boolean(appointmentEditError)}
                label={t('save')}
                loadingLabel={t('saving')}
                doneLabel={t('saved')}
                className="relative flex w-full items-center justify-center gap-2 overflow-hidden rounded-2xl bg-sky-600/95 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-sky-600/20 hover:bg-sky-600 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-sky-500/90 dark:hover:bg-sky-500"
              />
            </form>
        </Modal>
      )}

      {paymentTarget && patientDetails && (
        <Modal
          isOpen={Boolean(paymentTarget && patientDetails)}
          isClosing={closingModals.payment}
          canClose={!isSavingPayment}
          onRequestClose={closePaymentModal}
          onCloseComplete={finalizeClosePaymentModal}
          zIndexClass="z-60"
          backdropClassName="items-center p-4"
          dialogClassName="max-h-[90dvh] max-w-sm rounded-3xl p-5"
          ariaLabelledBy="payment-modal-title"
        >
            <header className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 id="payment-modal-title" className="font-bold text-slate-900 dark:text-white">
                  {paymentTarget.type === 'deposit'
                    ? t('topUpBalance')
                    : paymentTarget.type === 'appointment'
                      ? t('appointmentPayment')
                      : t('paymentForService')}
                </h2>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{patientDetails.full_name}</p>
              </div>
              <button
                type="button"
                onClick={closePaymentModal}
                disabled={isSavingPayment}
                aria-label={t('closePayment')}
                className="rounded-xl p-1.5 text-slate-500 transition hover:bg-white/60 hover:text-slate-900 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </header>

            <form onSubmit={handleSavePayment} className="space-y-4">
              {paymentTarget.type === 'appointment' ? (
                <div className="space-y-2 rounded-2xl border border-white/70 bg-white/50 p-3 backdrop-blur-md dark:border-white/14 dark:bg-slate-950/60">
                  <p className="text-xs font-medium text-slate-600 dark:text-slate-300">{t('appointmentServices')}</p>
                  {paymentTarget.appointment.treatments?.length > 0 ? (
                    paymentTarget.appointment.treatments.map((treatment) => (
                      <div key={treatment.id} className="flex items-center justify-between gap-3 text-sm">
                        <div className="min-w-0">
                          <p className="truncate font-medium text-slate-900 dark:text-white">
                            {treatment.procedure_name}
                          </p>
                          <p className="text-xs text-slate-600 dark:text-slate-300">{formatMoney(treatment.price)}</p>
                        </div>
                        {treatment.is_paid ? (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-emerald-500/15 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {t('paid')}
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setPaymentError('');
                              setPaymentMethod('CASH');
                              setPaymentTarget({ type: 'treatment', treatment });
                            }}
                            className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-sky-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-sky-700 active:scale-[0.99] dark:bg-sky-500 dark:hover:bg-sky-600"
                          >
                            <Wallet className="h-3.5 w-3.5" />
                            {t('pay')}
                          </button>
                        )}
                      </div>
                    ))
                  ) : (
                    <p className="text-sm text-slate-600 dark:text-slate-300">{t('noAppointmentServices')}</p>
                  )}
                </div>
              ) : paymentTarget.type === 'deposit' ? (
                <>
                  <div className={`rounded-2xl border p-3 backdrop-blur-md ${
                    Number(patientDetails.balance_due || 0) < 0
                      ? 'border-rose-300/60 bg-rose-500/10 dark:border-rose-400/20 dark:bg-rose-400/15'
                      : 'border-emerald-300/60 bg-emerald-500/10 dark:border-emerald-400/20 dark:bg-emerald-400/15'
                  }`}>
                    <p className={`text-xs ${
                      Number(patientDetails.balance_due || 0) < 0
                        ? 'text-rose-700 dark:text-rose-300'
                        : 'text-emerald-700 dark:text-emerald-300'
                    }`}>{t('currentBalance')}</p>
                    <p className={`mt-1 font-bold ${
                      Number(patientDetails.balance_due || 0) < 0
                        ? 'text-rose-600 dark:text-rose-300'
                        : 'text-emerald-600 dark:text-emerald-300'
                    }`}>
                      {formatBalance(patientDetails.balance_due, language, t('currency'))}
                    </p>
                  </div>
                  <div>
                    <label htmlFor="deposit-amount" className="mb-1 block text-sm font-medium text-slate-600 dark:text-slate-300">
                      {t('depositAmount')}
                    </label>
                    <input
                      id="deposit-amount"
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={paymentAmount}
                      onChange={(e) => setPaymentAmount(e.target.value)}
                      disabled={isSavingPayment}
                      className="box-border w-full min-w-0 max-w-full rounded-2xl border border-slate-200/80 bg-white/75 px-3 py-2.5 scroll-mt-24 scroll-mb-36 text-[16px] text-slate-900 backdrop-blur-md outline-none transition focus:border-sky-500 focus:bg-white focus:ring-2 focus:ring-sky-500/30 disabled:opacity-60 dark:border-white/14 dark:bg-slate-950/60 dark:text-white dark:focus:bg-slate-950/85"
                      required
                      autoFocus
                    />
                    {Number(patientDetails.balance_due || 0) < 0 && (
                      <button
                        type="button"
                        disabled={isSavingPayment}
                        onClick={() => setPaymentAmount(String(Math.abs(Number(patientDetails.balance_due || 0))))}
                        className="mt-2 inline-flex items-center gap-1 rounded-xl border border-rose-200/80 bg-rose-500/10 px-2.5 py-1 text-xs font-semibold text-rose-700 transition hover:bg-rose-500/15 disabled:opacity-60 dark:border-rose-400/20 dark:bg-rose-400/15 dark:text-rose-300"
                      >
                        {t('fillDebtAmount', { amount: formatMoney(Math.abs(Number(patientDetails.balance_due || 0))) })}
                      </button>
                    )}
                  </div>
                  {renderPaymentMethodSelector()}
                  {Number(paymentAmount) > 0 && (
                    <div className={`rounded-2xl border p-3 backdrop-blur-md ${
                      Number(patientDetails.balance_due || 0) + Number(paymentAmount) < 0
                        ? 'border-rose-300/60 bg-rose-500/10 dark:border-rose-400/20 dark:bg-rose-400/15'
                        : 'border-emerald-300/60 bg-emerald-500/10 dark:border-emerald-400/20 dark:bg-emerald-400/15'
                    }`}>
                      <p className="text-xs text-slate-600 dark:text-slate-300">{t('balanceAfterDeposit')}</p>
                      <p className={`mt-1 font-semibold ${
                        Number(patientDetails.balance_due || 0) + Number(paymentAmount) < 0
                          ? 'text-rose-600 dark:text-rose-300'
                          : 'text-emerald-600 dark:text-emerald-300'
                      }`}>
                        {formatBalance(Number(patientDetails.balance_due || 0) + Number(paymentAmount), language, t('currency'))}
                      </p>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="rounded-2xl border border-white/70 bg-white/55 p-3 backdrop-blur-md dark:border-white/14 dark:bg-slate-950/60">
                    <p className="font-semibold text-slate-900 dark:text-white">{paymentTarget.treatment.procedure_name}</p>
                    <p className="mt-1 text-sm font-bold text-slate-800 dark:text-slate-100">
                      {formatMoney(paymentTarget.treatment.price)}
                    </p>
                  </div>
                  <div className="space-y-2 rounded-2xl border border-white/70 bg-white/55 p-3 text-sm backdrop-blur-md dark:border-white/14 dark:bg-slate-950/60">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-600 dark:text-slate-300">{t('currentBalance')}</span>
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {formatBalance(patientDetails.balance_due, language, t('currency'))}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 border-t border-slate-200/90 pt-2 dark:border-slate-700/80">
                      <span className="text-slate-600 dark:text-slate-300">{t('balanceAfterPayment')}</span>
                      <span className={`font-bold ${
                        Number(patientDetails.balance_due || 0) - Number(paymentTarget.treatment.price || 0) < 0
                          ? 'text-rose-600 dark:text-rose-300'
                          : 'text-emerald-600 dark:text-emerald-300'
                      }`}>
                        {formatBalance(
                          Number(patientDetails.balance_due || 0) - Number(paymentTarget.treatment.price || 0),
                          language,
                          t('currency')
                        )}
                      </span>
                    </div>
                  </div>
                  {Number(patientDetails.balance_due || 0) - Number(paymentTarget.treatment.price || 0) < 0 && (
                    <p className="rounded-2xl border border-rose-200/70 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:border-rose-400/20 dark:text-rose-300">
                      {t('debtWarning')}
                    </p>
                  )}
                </>
              )}

              {paymentStatusNotice && (
                <p
                  role="status"
                  className="flex items-center gap-2 rounded-2xl border border-sky-200/70 bg-sky-500/10 px-3 py-2 text-sm text-sky-700 dark:border-sky-400/20 dark:text-sky-300"
                >
                  <RefreshCw className="h-4 w-4 shrink-0 animate-spin" />
                  <span>{paymentStatusNotice}</span>
                </p>
              )}

              {paymentError && (
                <p role="alert" className="rounded-2xl border border-rose-200/70 bg-rose-500/10 px-3 py-2 text-sm text-rose-700 dark:border-rose-400/20 dark:text-rose-300">
                  {paymentError}
                </p>
              )}

              {paymentCheckout?.paymentUrl && (
                <div className="space-y-2 rounded-2xl border border-sky-300/70 bg-sky-500/10 p-3 text-xs text-slate-700 dark:border-sky-400/25 dark:bg-sky-400/12 dark:text-slate-200">
                  <p className="font-medium text-sky-800 dark:text-sky-200">
                    {t('paymentPendingNotice')}
                  </p>
                  {paymentCheckout.orderId && (
                    <p className="text-slate-600 dark:text-slate-300">
                      {t('paymentOrderCode', { orderId: paymentCheckout.orderId })}
                    </p>
                  )}
                  <a
                    href={paymentCheckout.paymentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl bg-sky-600 px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-600"
                  >
                    <ExternalLink className="h-4 w-4 shrink-0" />
                    <span>{t('openPaymentLink')}</span>
                  </a>
                  <p className="text-slate-600 dark:text-slate-300">
                    {t('paymentRefreshAfterLink')}
                  </p>
                </div>
              )}

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={closePaymentModal}
                  disabled={isSavingPayment}
                  className="flex-1 rounded-2xl border border-white/70 bg-white/50 px-3 py-2.5 text-sm font-medium text-slate-700 backdrop-blur-md transition hover:bg-white/75 disabled:opacity-50 dark:border-white/14 dark:bg-slate-950/60 dark:text-slate-200 dark:hover:bg-white/10"
                >
                  {t('cancel')}
                </button>
                {paymentTarget.type !== 'appointment' && !paymentCheckout?.paymentUrl && (
                  <button
                    type="submit"
                    disabled={
                      isSavingPayment ||
                      (paymentTarget.type === 'deposit' && Number(paymentAmount) <= 0)
                    }
                    className="relative flex flex-1 items-center justify-center gap-2 overflow-visible rounded-2xl bg-sky-600 px-3 py-2.5 text-sm font-semibold text-white shadow-sm shadow-sky-600/20 transition hover:bg-sky-700 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60 dark:bg-sky-500 dark:hover:bg-sky-600"
                  >
                    {isSavingPayment && <RefreshCw className="h-4 w-4 animate-spin" />}
                    {isSavingPayment
                      ? t('saving')
                      : paymentTarget.type === 'deposit'
                        ? t('topUpBalance')
                        : t('deductFromBalance')}
                  </button>
                )}
              </div>
            </form>
        </Modal>
      )}

      {discountTarget && patientDetails && (
        <Modal
          isOpen={Boolean(discountTarget)}
          isClosing={closingModals.discount}
          canClose={!isSavingDiscount}
          onRequestClose={closeDiscountModal}
          onCloseComplete={finalizeCloseDiscountModal}
          zIndexClass="z-[60]"
          backdropClassName="items-center p-4"
          dialogClassName="max-h-[90dvh] max-w-sm rounded-3xl p-5"
          openAnimationClass="mac-genie-open"
          ariaLabelledBy="discount-modal-title"
        >
          <header className="mb-4 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 id="discount-modal-title" className="flex items-center gap-1.5 text-base font-bold text-slate-900 dark:text-white">
                <Percent className="h-4 w-4 text-amber-500" />
                <span>{t('giveDiscount')}</span>
              </h2>
              <p className="mt-0.5 truncate text-xs font-medium text-slate-600 dark:text-slate-300">
                {discountTarget.procedure_name}
              </p>
            </div>
            <button
              type="button"
              onClick={closeDiscountModal}
              disabled={isSavingDiscount}
              aria-label={t('closeModal')}
              className="rounded-xl p-1.5 text-slate-500 transition hover:bg-white/60 hover:text-slate-900 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </header>

          {(() => {
            const origPrice = getDiscountOriginalPrice(discountTarget);
            const parsedFinal = parseTreatmentPriceInput(discountFinalPriceDraft);
            const savings = Number.isFinite(parsedFinal) ? Math.max(0, origPrice - parsedFinal) : 0;
            return (
              <form onSubmit={(e) => handleSaveDiscount(e)} className="space-y-3.5">
                <div className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-white/65 px-3.5 py-2.5 dark:border-white/14 dark:bg-slate-950/60">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    {t('originalPrice')}
                  </span>
                  <span className="text-sm font-bold text-slate-900 dark:text-white">
                    {formatMoney(origPrice)}
                  </span>
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      {t('discountInputLabel')}
                    </span>
                    <div className="grid grid-cols-2 rounded-xl border border-slate-200/80 bg-white/60 p-0.5 dark:border-white/14 dark:bg-slate-950/60">
                      <button
                        type="button"
                        onClick={() => setDiscountMode('PERCENT')}
                        className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                          discountMode === 'PERCENT'
                            ? 'bg-sky-600 text-white shadow-xs dark:bg-sky-500'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {t('discountPercent')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDiscountMode('AMOUNT')}
                        className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                          discountMode === 'AMOUNT'
                            ? 'bg-sky-600 text-white shadow-xs dark:bg-sky-500'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {t('discountAmountLabel')}
                      </button>
                    </div>
                  </div>

                  {discountMode === 'PERCENT' ? (
                    <div className="space-y-2">
                      <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                        {[5, 10, 15, 20, 25, 50].map((pct) => {
                          const isActive = Number(discountPercentDraft) === pct;
                          return (
                            <button
                              key={pct}
                              type="button"
                              onClick={() => handleDiscountPercentChange(String(pct))}
                              disabled={isSavingDiscount}
                              className={`rounded-xl border px-2 py-1.5 text-xs font-semibold transition ${
                                isActive
                                  ? 'border-sky-500 bg-sky-500/15 text-sky-700 dark:border-sky-400 dark:bg-sky-400/20 dark:text-sky-300'
                                  : 'border-slate-200/80 bg-white/65 text-slate-700 hover:bg-white dark:border-white/14 dark:bg-slate-950/60 dark:text-slate-200 dark:hover:bg-white/10'
                              }`}
                            >
                              {pct}%
                            </button>
                          );
                        })}
                      </div>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="0.5"
                        value={discountPercentDraft}
                        onChange={(e) => handleDiscountPercentChange(e.target.value)}
                        disabled={isSavingDiscount}
                        placeholder="0 - 100%"
                        className="box-border min-h-[42px] w-full rounded-2xl border border-slate-200/85 bg-white/85 px-3 py-2 text-[16px] text-slate-900 outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-500/30 disabled:opacity-60 dark:border-white/15 dark:bg-slate-950/70 dark:text-white"
                      />
                    </div>
                  ) : (
                    <input
                      type="text"
                      inputMode="decimal"
                      value={discountAmountDraft}
                      onChange={(e) => handleDiscountAmountChange(e.target.value)}
                      disabled={isSavingDiscount}
                      placeholder="50,000"
                      className="box-border min-h-[42px] w-full rounded-2xl border border-slate-200/85 bg-white/85 px-3 py-2 text-[16px] text-slate-900 outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-500/30 disabled:opacity-60 dark:border-white/15 dark:bg-slate-950/70 dark:text-white"
                    />
                  )}
                </div>

                <div>
                  <label htmlFor="discount-final-price" className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    {t('editFinalPrice')}
                  </label>
                  <input
                    id="discount-final-price"
                    type="text"
                    inputMode="decimal"
                    value={discountFinalPriceDraft}
                    onChange={(e) => handleDiscountFinalPriceChange(e.target.value)}
                    disabled={isSavingDiscount}
                    placeholder="200,000"
                    className="box-border min-h-[42px] w-full rounded-2xl border border-slate-200/85 bg-white/85 px-3 py-2 text-[16px] font-semibold text-slate-900 outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-500/30 disabled:opacity-60 dark:border-white/15 dark:bg-slate-950/70 dark:text-white"
                    required
                  />
                  {Number.isFinite(parsedFinal) && (
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-sky-700 dark:text-sky-300">
                        {t('finalPrice')}: {formatMoney(parsedFinal)}
                      </span>
                      {savings > 0 && (
                        <span className="rounded-lg bg-amber-500/15 px-2 py-0.5 font-semibold text-amber-700 dark:bg-amber-400/15 dark:text-amber-300">
                          {t('discountSavings', { amount: formatMoney(savings) })}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {origPrice > Number(discountTarget.price ?? 0) && (
                  <button
                    type="button"
                    disabled={isSavingDiscount}
                    onClick={() =>
                      handleSaveDiscount(null, {
                        price: origPrice.toFixed(2),
                        original_price: null,
                        discount_type: 'NONE',
                        discount_value: '0.00',
                      })
                    }
                    className="w-full rounded-xl border border-slate-200/80 bg-white/60 px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-white disabled:opacity-50 dark:border-white/14 dark:bg-white/10 dark:text-slate-300 dark:hover:bg-white/20"
                  >
                    {t('discountClear')}
                  </button>
                )}

                {discountError && (
                  <p role="alert" className="rounded-2xl border border-rose-200/70 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:border-rose-400/20 dark:text-rose-300">
                    {discountError}
                  </p>
                )}

                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={closeDiscountModal}
                    disabled={isSavingDiscount}
                    className="flex-1 rounded-2xl border border-white/70 bg-white/50 px-3 py-2.5 text-sm font-medium text-slate-700 backdrop-blur-md transition hover:bg-white/75 disabled:opacity-50 dark:border-white/14 dark:bg-slate-950/60 dark:text-slate-200 dark:hover:bg-white/10"
                  >
                    {t('cancel')}
                  </button>
                  <SaveActionButton
                    type="submit"
                    disabled={!Number.isFinite(parsedFinal)}
                    isLoading={isSavingDiscount}
                    hasError={Boolean(discountError)}
                    label={t('save')}
                    loadingLabel={t('saving')}
                    doneLabel={t('saved')}
                    className="relative flex flex-1 items-center justify-center gap-2 overflow-hidden rounded-2xl bg-sky-600 px-3 py-2.5 text-sm font-semibold text-white shadow-sm shadow-sky-600/20 hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-sky-500 dark:hover:bg-sky-600"
                  />
                </div>
              </form>
            );
          })()}
        </Modal>
      )}

      {isPatientModalOpen && (
        <Modal
          isOpen={isPatientModalOpen}
          isClosing={closingModals.newPatient}
          canClose={!isCreatingPatient}
          onRequestClose={closePatientModal}
          onCloseComplete={finalizeClosePatientModal}
          zIndexClass="z-50"
          backdropClassName="items-center p-4"
          dialogClassName="max-h-[90dvh] max-w-md rounded-3xl p-5"
          ariaLabelledBy="new-patient-title"
        >
            <div className="mb-4 flex items-start justify-between">
              <div>
                <h2 id="new-patient-title" className="text-lg font-bold text-slate-900 dark:text-white">
                  {t('addPatientTitle')}
                </h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{t('enterPatientInfo')}</p>
              </div>
              <button
                type="button"
                onClick={closePatientModal}
                disabled={isCreatingPatient}
                aria-label={t('closeModal')}
                className="rounded-xl p-1.5 text-slate-500 transition hover:bg-white/60 hover:text-slate-900 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreatePatient} className="space-y-3">
              <div className="min-w-0 max-w-full">
                <label htmlFor="patient-first-name" className="mb-1 block text-sm font-medium text-slate-600 dark:text-slate-300">
                  {t('firstName')} <span className="text-rose-500">*</span>
                </label>
                <input
                  id="patient-first-name"
                  type="text"
                  value={newPatient.first_name}
                  onChange={(e) => setNewPatient({ ...newPatient, first_name: e.target.value })}
                  className="box-border w-full min-w-0 max-w-full rounded-2xl border border-slate-200/80 bg-white/75 px-3 py-2 scroll-mt-24 scroll-mb-36 text-[16px] text-slate-900 backdrop-blur-md outline-none transition focus:border-sky-500 focus:bg-white focus:ring-2 focus:ring-sky-500/30 dark:border-white/14 dark:bg-slate-950/60 dark:text-white dark:focus:bg-slate-950/85"
                  autoComplete="given-name"
                  required
                />
              </div>

              <div className="min-w-0 max-w-full">
                <label htmlFor="patient-last-name" className="mb-1 block text-sm font-medium text-slate-600 dark:text-slate-300">
                  {t('lastName')} <span className="text-rose-500">*</span>
                </label>
                <input
                  id="patient-last-name"
                  type="text"
                  value={newPatient.last_name}
                  onChange={(e) => setNewPatient({ ...newPatient, last_name: e.target.value })}
                  className="box-border w-full min-w-0 max-w-full rounded-2xl border border-slate-200/80 bg-white/75 px-3 py-2 scroll-mt-24 scroll-mb-36 text-[16px] text-slate-900 backdrop-blur-md outline-none transition focus:border-sky-500 focus:bg-white focus:ring-2 focus:ring-sky-500/30 dark:border-white/14 dark:bg-slate-950/60 dark:text-white dark:focus:bg-slate-950/85"
                  autoComplete="family-name"
                  required
                />
              </div>

              <div className="min-w-0 max-w-full">
                <label htmlFor="patient-phone" className="mb-1 block text-sm font-medium text-slate-600 dark:text-slate-300">
                  {t('phoneNumber')} <span className="text-rose-500">*</span>
                </label>
                <UzbekPhoneInput
                  id="patient-phone"
                  placeholder={t('phoneExample')}
                  value={newPatient.phone}
                  onChange={(phone) => setNewPatient({ ...newPatient, phone })}
                  invalidMessage={t('invalidPhone')}
                  className="box-border w-full min-w-0 max-w-full rounded-2xl border border-slate-200/80 bg-white/75 py-2 scroll-mt-24 scroll-mb-36 text-[16px] text-slate-900 backdrop-blur-md dark:border-white/14 dark:bg-slate-950/60 dark:text-white"
                  required
                />
              </div>

              <div className="min-w-0 max-w-full">
                <label htmlFor="patient-telegram-username" className="mb-1 block text-sm font-medium text-slate-600 dark:text-slate-300">
                  {t('telegram_username')}
                </label>
                <div className="relative min-w-0 max-w-full">
                  <Send className="pointer-events-none absolute left-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-sky-600 dark:text-sky-400" />
                  <TelegramUsernameInput
                    id="patient-telegram-username"
                    placeholder={t('telegramUsernamePlaceholder')}
                    value={newPatient.telegram_username}
                    onChange={(telegram_username) => setNewPatient({ ...newPatient, telegram_username })}
                    className="box-border w-full min-w-0 max-w-full rounded-2xl border border-slate-200/80 bg-white/75 pl-10 pr-3 scroll-mt-24 scroll-mb-36 text-[16px] text-slate-900 backdrop-blur-md dark:border-white/14 dark:bg-slate-950/60 dark:text-white"
                    autoComplete="off"
                  />
                </div>
              </div>

              <div className="min-w-0 max-w-full">
                <label htmlFor="patient-birth-date" className="mb-1 block text-sm font-medium text-slate-600 dark:text-slate-300">
                  {t('birthDate')}
                </label>
                <DateInput
                  id="patient-birth-date"
                  placeholder={t('birthDatePlaceholder')}
                  invalidMessage={t('invalidBirthDate')}
                  value={newPatient.birth_date}
                  onChange={(birth_date) => setNewPatient({ ...newPatient, birth_date })}
                  onValidityChange={setIsBirthDateValid}
                  className="box-border w-full min-w-0 max-w-full rounded-2xl border border-slate-200/80 bg-white/75 py-2 scroll-mt-24 scroll-mb-36 text-[16px] text-slate-900 backdrop-blur-md dark:border-white/14 dark:bg-slate-950/60 dark:text-white"
                />
              </div>

              <div className="min-w-0 max-w-full">
                <label htmlFor="patient-medical-notes" className="mb-1 block text-sm font-medium text-slate-600 dark:text-slate-300">
                  {t('medicalRecords')}
                </label>
                <textarea
                  id="patient-medical-notes"
                  rows="3"
                  value={newPatient.medical_notes}
                  onChange={(e) => setNewPatient({ ...newPatient, medical_notes: e.target.value })}
                  className="box-border w-full min-w-0 max-w-full resize-y rounded-2xl border border-slate-200/80 bg-white/75 px-3 py-2 scroll-mt-24 scroll-mb-36 text-[16px] text-slate-900 backdrop-blur-md outline-none transition focus:border-sky-500 focus:bg-white focus:ring-2 focus:ring-sky-500/30 dark:border-white/14 dark:bg-slate-950/60 dark:text-white dark:focus:bg-slate-950/85"
                />
              </div>

              {createPatientError && (
                <p role="alert" className="rounded-2xl border border-rose-200/70 bg-rose-500/10 px-3 py-2 text-sm text-rose-700 dark:border-rose-400/20 dark:text-rose-300">
                  {createPatientError}
                </p>
              )}

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={closePatientModal}
                  disabled={isCreatingPatient}
                  className="flex-1 rounded-2xl border border-white/70 bg-white/50 px-4 py-2.5 text-sm font-medium text-slate-700 backdrop-blur-md transition hover:bg-white/75 disabled:opacity-50 dark:border-white/14 dark:bg-slate-950/60 dark:text-slate-200 dark:hover:bg-white/10"
                >
                  {t('cancel')}
                </button>
                <SaveActionButton
                  type="submit"
                  isLoading={isCreatingPatient}
                  hasError={Boolean(createPatientError)}
                  label={t('save')}
                  loadingLabel={t('saving')}
                  doneLabel={t('saved')}
                  className="relative flex flex-1 items-center justify-center gap-2 overflow-hidden rounded-2xl bg-sky-600/95 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-sky-600/20 hover:bg-sky-600 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-sky-500/90 dark:hover:bg-sky-500"
                />
              </div>
            </form>
        </Modal>
      )}

      {profileEdit && (
        <Modal
          isOpen={Boolean(profileEdit)}
          isClosing={closingModals.profileEdit}
          canClose={!isSavingProfile}
          onRequestClose={closeProfileEdit}
          onCloseComplete={finalizeCloseProfileEdit}
          zIndexClass="z-50"
          backdropClassName="items-center p-4"
          dialogClassName="max-h-[90dvh] max-w-md rounded-3xl p-5"
          ariaLabelledBy="edit-profile-title"
        >
            <header className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 id="edit-profile-title" className="text-lg font-bold text-slate-900 dark:text-white">
                  {t('editProfile')}
                </h2>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{t('profileSubtitle')}</p>
              </div>
              <button
                type="button"
                onClick={closeProfileEdit}
                disabled={isSavingProfile}
                aria-label={t('closeModal')}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/90 bg-white/90 text-slate-600 shadow-xs transition hover:bg-white hover:text-sky-700 disabled:opacity-50 dark:border-teal-300/16 dark:bg-[#0d232e]/85 dark:text-slate-300 dark:hover:bg-[#112c38] dark:hover:text-sky-300"
              >
                <X className="h-4.5 w-4.5" />
              </button>
            </header>

            <form onSubmit={handleSaveProfile} className="space-y-3">
              <div className="flex items-center gap-3 rounded-2xl border border-white/90 bg-white/86 p-3 shadow-[0_6px_20px_-8px_rgb(13_148_136/10%)] backdrop-blur-md dark:border-teal-300/14 dark:bg-[#0b1f29]/78">
                <input
                  ref={modalAvatarInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleProfileAvatarUpload}
                  className="hidden"
                />
                <DoctorAvatar
                  name={profileEdit.doctor_name || doctorProfile.name}
                  avatar={profileEdit.avatar_data}
                  className="h-14 w-14 border-2 border-white/95 bg-sky-500/15 text-base text-sky-700 shadow-xs dark:border-teal-300/25 dark:bg-sky-400/20 dark:text-sky-300"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-slate-600 dark:text-slate-300">{t('profilePhoto')}</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => modalAvatarInputRef.current?.click()}
                      disabled={isProcessingAvatar || isSavingProfile}
                      className="inline-flex items-center gap-1 rounded-xl border border-sky-200/80 bg-sky-500/10 px-2.5 py-1 text-xs font-semibold text-sky-700 transition hover:bg-sky-500/20 disabled:opacity-60 dark:border-sky-400/20 dark:bg-sky-400/15 dark:text-sky-300"
                    >
                      {isProcessingAvatar
                        ? <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                        : <Camera className="h-3.5 w-3.5" />}
                      {profileEdit.avatar_data ? t('changePhoto') : t('uploadPhoto')}
                    </button>
                    {profileEdit.avatar_data && (
                      <button
                        type="button"
                        onClick={handleRemoveProfileAvatar}
                        disabled={isProcessingAvatar || isSavingProfile}
                        className="inline-flex items-center gap-1 rounded-xl border border-rose-200/80 bg-rose-500/10 px-2.5 py-1 text-xs font-semibold text-rose-700 transition hover:bg-rose-500/20 disabled:opacity-60 dark:border-rose-400/20 dark:bg-rose-400/15 dark:text-rose-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        {t('removePhoto')}
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="min-w-0 max-w-full">
                <label htmlFor="doctor-profile-name" className="mb-1 block text-sm font-medium text-slate-600 dark:text-slate-300">
                  {t('doctorName')} <span className="text-rose-500">*</span>
                </label>
                <input
                  id="doctor-profile-name"
                  type="text"
                  value={profileEdit.doctor_name}
                  onChange={(event) => setProfileEdit({ ...profileEdit, doctor_name: event.target.value })}
                  placeholder={t('doctorNamePlaceholder')}
                  disabled={isSavingProfile}
                  className="box-border w-full min-w-0 max-w-full rounded-2xl border border-white/90 bg-white/88 px-3.5 py-2.5 scroll-mt-24 scroll-mb-36 text-[16px] text-slate-900 shadow-[0_2px_8px_-2px_rgb(13_148_136/6%)] backdrop-blur-md outline-none transition focus:border-sky-500 focus:bg-white focus:ring-2 focus:ring-sky-500/20 disabled:opacity-60 dark:border-teal-300/15 dark:bg-[#0b1f29]/80 dark:text-white dark:focus:border-sky-400 dark:focus:bg-[#0d232e]"
                  required
                />
              </div>

              <div className="min-w-0 max-w-full">
                <label htmlFor="doctor-profile-specialty" className="mb-1 block text-sm font-medium text-slate-600 dark:text-slate-300">
                  {t('specialist')}
                </label>
                <input
                  id="doctor-profile-specialty"
                  type="text"
                  value={profileEdit.specialty}
                  onChange={(event) => setProfileEdit({ ...profileEdit, specialty: event.target.value })}
                  placeholder={t('specialtyPlaceholder')}
                  disabled={isSavingProfile}
                  className="box-border w-full min-w-0 max-w-full rounded-2xl border border-white/90 bg-white/88 px-3.5 py-2.5 scroll-mt-24 scroll-mb-36 text-[16px] text-slate-900 shadow-[0_2px_8px_-2px_rgb(13_148_136/6%)] backdrop-blur-md outline-none transition focus:border-sky-500 focus:bg-white focus:ring-2 focus:ring-sky-500/20 disabled:opacity-60 dark:border-teal-300/15 dark:bg-[#0b1f29]/80 dark:text-white dark:focus:border-sky-400 dark:focus:bg-[#0d232e]"
                />
              </div>

              <div className="min-w-0 max-w-full">
                <label htmlFor="doctor-profile-clinic" className="mb-1 block text-sm font-medium text-slate-600 dark:text-slate-300">
                  {t('clinicName')} <span className="text-rose-500">*</span>
                </label>
                <input
                  id="doctor-profile-clinic"
                  type="text"
                  value={profileEdit.clinic_name}
                  onChange={(event) => setProfileEdit({ ...profileEdit, clinic_name: event.target.value })}
                  placeholder={t('clinicNamePlaceholder')}
                  disabled={isSavingProfile}
                  className="box-border w-full min-w-0 max-w-full rounded-2xl border border-white/90 bg-white/88 px-3.5 py-2.5 scroll-mt-24 scroll-mb-36 text-[16px] text-slate-900 shadow-[0_2px_8px_-2px_rgb(13_148_136/6%)] backdrop-blur-md outline-none transition focus:border-sky-500 focus:bg-white focus:ring-2 focus:ring-sky-500/20 disabled:opacity-60 dark:border-teal-300/15 dark:bg-[#0b1f29]/80 dark:text-white dark:focus:border-sky-400 dark:focus:bg-[#0d232e]"
                  required
                />
              </div>

              <div className="min-w-0 max-w-full">
                <label htmlFor="doctor-profile-phone" className="mb-1 block text-sm font-medium text-slate-600 dark:text-slate-300">
                  {t('phoneNumber')}
                </label>
                <input
                  id="doctor-profile-phone"
                  type="tel"
                  value={profileEdit.phone}
                  onChange={(event) => setProfileEdit({ ...profileEdit, phone: event.target.value })}
                  placeholder={t('phoneExample')}
                  disabled={isSavingProfile}
                  className="box-border w-full min-w-0 max-w-full rounded-2xl border border-white/90 bg-white/88 px-3.5 py-2.5 scroll-mt-24 scroll-mb-36 text-[16px] text-slate-900 shadow-[0_2px_8px_-2px_rgb(13_148_136/6%)] backdrop-blur-md outline-none transition focus:border-sky-500 focus:bg-white focus:ring-2 focus:ring-sky-500/20 disabled:opacity-60 dark:border-teal-300/15 dark:bg-[#0b1f29]/80 dark:text-white dark:focus:border-sky-400 dark:focus:bg-[#0d232e]"
                />
              </div>

              <div className="min-w-0 max-w-full">
                <label htmlFor="doctor-profile-telegram" className="mb-1 block text-sm font-medium text-slate-600 dark:text-slate-300">
                  {t('telegram_username')}
                </label>
                <TelegramUsernameInput
                  id="doctor-profile-telegram"
                  value={profileEdit.telegram_username}
                  onChange={(nextValue) => setProfileEdit({ ...profileEdit, telegram_username: nextValue })}
                  placeholder={t('telegramUsernamePlaceholder')}
                  disabled={isSavingProfile}
                  className="box-border w-full min-w-0 max-w-full rounded-2xl border border-white/90 bg-white/88 px-3.5 py-2.5 scroll-mt-24 scroll-mb-36 text-[16px] text-slate-900 shadow-[0_2px_8px_-2px_rgb(13_148_136/6%)] backdrop-blur-md outline-none transition focus:border-sky-500 focus:bg-white focus:ring-2 focus:ring-sky-500/20 disabled:opacity-60 dark:border-teal-300/15 dark:bg-[#0b1f29]/80 dark:text-white dark:focus:border-sky-400 dark:focus:bg-[#0d232e]"
                />
              </div>

              {profileEditError && (
                <p role="alert" className="rounded-2xl border border-rose-200/70 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:border-rose-400/20 dark:text-rose-300">
                  {profileEditError}
                </p>
              )}

              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={closeProfileEdit}
                  disabled={isSavingProfile}
                  className="flex-1 rounded-2xl border border-white/90 bg-white/88 px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-xs backdrop-blur-md transition hover:bg-white disabled:opacity-50 dark:border-teal-300/16 dark:bg-white/8 dark:text-slate-200 dark:hover:bg-white/12"
                >
                  {t('cancel')}
                </button>
                <SaveActionButton
                  type="submit"
                  isLoading={isSavingProfile}
                  hasError={Boolean(profileEditError)}
                  label={t('save')}
                  loadingLabel={t('saving')}
                  doneLabel={t('saved')}
                  className="relative flex flex-1 items-center justify-center gap-2 overflow-hidden rounded-2xl bg-linear-to-r from-teal-500 via-teal-600 to-cyan-600 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-teal-600/25 transition hover:from-teal-600 hover:to-cyan-700 disabled:cursor-not-allowed disabled:opacity-60 dark:from-sky-500 dark:via-teal-500 dark:to-cyan-600"
                />
              </div>
            </form>
        </Modal>
      )}

      {/* Pastki navigatsiya paneli (Bottom Navigation) */}
      <FloatingTabBar
        activeId={activeTab}
        onChange={setActiveTab}
        items={[
          { id: 'today', label: t('today'), icon: <Calendar className="h-6 w-6" /> },
          { id: 'add', label: t('newAppointment'), icon: <PlusCircle className="h-6 w-6" /> },
          { id: 'patients', label: t('patients'), icon: <Users className="h-6 w-6" /> },
          { id: 'chat', label: t('chat'), icon: <MessageCircle className="h-6 w-6" />, badge: chatUnreadCount },
          {
            id: 'profile',
            label: t('profile'),
            icon: doctorProfile.avatar ? (
              <DoctorAvatar
                name={doctorProfile.name}
                avatar={doctorProfile.avatar}
                className="h-6 w-6 ring-1 ring-sky-500/40"
                showSantaHat={false}
              />
            ) : (
              <UserCircle className="h-6 w-6" />
            ),
          },
        ]}
      />
      <CommandPaletteSearch
        isOpen={isSearchPaletteOpen}
        onClose={() => setIsSearchPaletteOpen(false)}
        query={searchQuery}
        onQueryChange={setSearchQuery}
        patients={searchedPatients}
        onSelectPatient={openPatientDetails}
        onAddPatient={openPatientModal}
        formatBalance={formatBalance}
        language={language}
        t={t}
      />
      </div>
      {onboardingOverlay}
    </>
  );
}