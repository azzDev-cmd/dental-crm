import WebApp from '@twa-dev/sdk';
import { Banknote, CreditCard, Smartphone } from 'lucide-react';
import { getActiveClinicSlug } from '../api';
import { supportedLanguages } from '../translations';
import { stripTelegramPrefix } from './inputFormatters';

export const getPatientTelegramProfileUrl = (patient) => {
  const username = stripTelegramPrefix(patient?.telegram_username);
  if (username) return `https://t.me/${encodeURIComponent(username)}`;
  const digits = String(patient?.phone || '').replace(/\D/g, '');
  if (digits.length >= 9) return `https://t.me/+${digits}`;
  if (patient?.telegram_chat_id) {
    return `tg://user?id=${encodeURIComponent(patient.telegram_chat_id)}`;
  }
  return '';
};

export const openTelegramProfileLink = (event, url) => {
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

export const WEEKDAY_SHORT_LABELS = {
  uz: ['Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh', 'Ya'],
  ru: ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'],
  en: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
};

export const getTimeGreeting = (language = 'uz') => {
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

export const getLocalDateString = (date = new Date()) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const getWeekDaysForDate = (isoDate) => {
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

export const APP_VERSION = '1.0.0';
export const SERVICES_STORAGE_KEY = 'dental_crm_services_v1';
export const DEFAULT_CATALOG_SERVICES = [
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

export const getCatalogServiceLabel = (service, t) => {
  const key = SERVICE_LABEL_KEYS[service?.key];
  const rawName = String(service?.name || '').trim();
  const defaultNames = SERVICE_DEFAULT_UZ_NAMES[service?.key] || [];
  if (key && (!rawName || defaultNames.includes(rawName.toLowerCase()))) {
    return t(key);
  }
  return rawName;
};

const scopedServicesKey = () => `${SERVICES_STORAGE_KEY}::${getActiveClinicSlug() || 'default'}`;

export const getCachedServices = () => {
  try {
    const raw = window.localStorage.getItem(scopedServicesKey());
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : null;
  } catch {
    return null;
  }
};

export const saveCachedServices = (list) => {
  try {
    if (Array.isArray(list)) {
      window.localStorage.setItem(scopedServicesKey(), JSON.stringify(list));
    }
  } catch {
    // ignore storage errors
  }
};

export const PAYMENT_METHOD_OPTIONS = [
  { value: 'CASH', labelKey: 'paymentCash', Icon: Banknote },
  { value: 'CARD', labelKey: 'paymentCard', Icon: CreditCard },
  { value: 'CLICK', labelKey: 'paymentClick', Icon: Smartphone },
  { value: 'PAYME', labelKey: 'paymentPayme', Icon: Smartphone },
];

export const formatErrorDetail = (err) => {
  const status = err?.response?.status;
  const code = err?.code;
  const message = err?.message;
  return [
    status ? `HTTP ${status}` : null,
    code && code !== 'ERR_BAD_REQUEST' && code !== 'ERR_BAD_RESPONSE' ? code : null,
    message || null,
  ].filter(Boolean).join(' • ');
};

export const formatPaymentErrorMessage = (err, fallbackMessage) => {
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

export const isAppointmentOverdue = (appointmentStatus, appointmentTime) => {
  if (!appointmentTime) return false;
  if (appointmentStatus === 'COMPLETED' || appointmentStatus === 'CANCELLED') return false;
  const parsedTime = new Date(appointmentTime).getTime();
  return !Number.isNaN(parsedTime) && parsedTime < Date.now();
};

export const getAppointmentStatusBadge = (appointmentStatus, t, appointmentTime = null) => {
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

export const getLocalDateTimeValue = (value = new Date()) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
};

export const formatDate = (dateString) => {
  if (!dateString) return '';
  const [year, month, day] = dateString.split('-');
  return `${day}.${month}.${year}`;
};

export const DEFAULT_DOCTOR_PROFILE = {
  name: 'Dr. Azizbek',
  specialty: 'Stomatolog-terapevt',
  clinic: 'Dental CRM',
  avatar: '',
};

export const getTelegramWebApp = () => {
  if (typeof window === 'undefined') return null;
  return window.Telegram?.WebApp || WebApp || null;
};

export const getTelegramInitData = () => getTelegramWebApp()?.initData || '';

export const getTelegramUser = () => {
  const tgUser = getTelegramWebApp()?.initDataUnsafe?.user;
  return tgUser && typeof tgUser === 'object' ? tgUser : null;
};

export const getDoctorProfile = (sharedProfile) => {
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

export const getInitialLanguage = () => {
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

export const formatBalance = (value, language, currency) => {
  const balance = Number(value || 0);
  const formatted = Math.abs(balance).toLocaleString(language === 'uz' ? 'uz-UZ' : language);
  return `${balance < 0 ? '-' : ''}${formatted} ${currency}`;
};

export const formatDateTime = (dateString) => {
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
