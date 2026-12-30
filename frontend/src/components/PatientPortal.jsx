import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Clock,
  CreditCard,
  ExternalLink,
  FileText,
  MessageCircle,
  Pencil,
  Phone,
  RefreshCw,
  Send,
  Stethoscope,
  UserCircle,
  Wallet,
} from 'lucide-react';
import { dentalApi, getCachedPortalMe, saveCachedChatMessages, saveCachedPortalMe } from '../api';
import FloatingTabBar from './FloatingTabBar';
import HeaderActions from './HeaderActions';
import ChatPanel from './ChatPanel';
import PatientPromoCarousel from './PatientPromoCarousel';
import ProfileAccordionSection from './ProfileAccordionSection';
import ToothChart from './ToothChart';
import { getInitials } from '../utils/imageUtils';
import { ClickBrandLogo, PaymeBrandLogo } from './PaymentBrandIcons';
import { SnowEffect } from './SnowEffect';
import PullToRefresh from './PullToRefresh';
import SaveActionButton from './SaveActionButton';
import { DateInput, UzbekPhoneInput } from './SmartInputs';
import {
  formatUzbekPhoneDisplay,
  isoToDisplayDate,
  isValidUzbekPhone,
  stripTelegramPrefix,
} from '../utils/inputFormatters';
import { getPaymentHistoryItemContent, openExternalPaymentUrl } from '../utils/paymentFormatters';
import { scheduleScrollExpandedIntoView } from '../utils/scrollIntoViewSmart';

const SERVICE_LABEL_KEYS = {
  checkup: 'serviceCheckup',
  cleaning: 'serviceCleaning',
  filling: 'serviceFilling',
  extraction: 'serviceExtraction',
  implant: 'serviceImplant',
};

const DEFAULT_UZ_SERVICE_NAMES = {
  checkup: ['ko‘rik', "ko'rik"],
  cleaning: ['tish tozalash'],
  filling: ['plomba'],
  extraction: ['tish olish'],
  implant: ['implant'],
};

const TOPUP_PRESETS = [100000, 250000, 500000, 1000000];

const TOPUP_PROVIDERS = [
  { id: 'click', label: 'Click', method: 'CLICK', Logo: ClickBrandLogo },
  { id: 'payme', label: 'Payme', method: 'PAYME', Logo: PaymeBrandLogo },
  { id: 'card', labelKey: 'paymentCard', method: 'CARD', Icon: CreditCard },
];

export default function PatientPortal({
  initData,
  telegramUserId,
  language,
  onChangeLanguage,
  onSyncLanguageFromServer,
  theme,
  onChangeTheme,
  t,
  LanguageDropdown,
  ThemeDropdown,
  DoctorAvatar,
  defaultDoctorName = 'Dr. Azizbek',
  defaultDoctorAvatar = '',
  formatMoney,
  formatBalance,
  formatDateTime,
  getLocalDateString,
  getAppointmentStatusBadge,
}) {
  const initialCachedPortal = getCachedPortalMe(telegramUserId);
  const [isHeaderScrolled, setIsHeaderScrolled] = useState(false);
  const [activeTab, setActiveTab] = useState('book');
  const lastNonChatTabRef = useRef('book');

  const handleSelectTab = useCallback((nextTab) => {
    if (nextTab !== 'chat') {
      lastNonChatTabRef.current = nextTab;
    }
    setActiveTab(nextTab);
  }, []);
  const [portalData, setPortalData] = useState(() => initialCachedPortal);
  const [isLoading, setIsLoading] = useState(() => !initialCachedPortal);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [unreadChatCount, setUnreadChatCount] = useState(
    () => Number(initialCachedPortal?.unread_chat_count || 0)
  );
  const [unreadChatMessages, setUnreadChatMessages] = useState(
    () => (Array.isArray(initialCachedPortal?.unread_chat_messages) ? initialCachedPortal.unread_chat_messages : [])
  );
  const [seenNewsIds, setSeenNewsIds] = useState(() => {
    try {
      const raw = window.localStorage.getItem('portal_seen_news_ids');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    if (!portalData) return;
    if (typeof portalData.unread_chat_count === 'number') {
      setUnreadChatCount(portalData.unread_chat_count);
    }
    if (Array.isArray(portalData.unread_chat_messages)) {
      setUnreadChatMessages(portalData.unread_chat_messages);
    }
  }, [portalData]);

  // Prefetch chat messages on load & poll every 6s in background for instant opening and real-time notifications
  useEffect(() => {
    if (!initData || activeTab === 'chat') return undefined;
    let cancelled = false;
    const chatCacheKey = `patient:${telegramUserId || 'me'}`;
    const pollUnread = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const res = await dentalApi.getPortalChatMessages(initData, { markRead: false });
        if (cancelled) return;
        const msgs = Array.isArray(res.data?.messages) ? res.data.messages : null;
        if (msgs) {
          saveCachedChatMessages(chatCacheKey, msgs);
        }
        setUnreadChatCount(Number(res.data?.unread_count || 0));
        setUnreadChatMessages(Array.isArray(res.data?.unread_messages) ? res.data.unread_messages : []);
      } catch {
        // silent background poll
      }
    };
    pollUnread();
    const timer = window.setInterval(pollUnread, 6000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [activeTab, initData, telegramUserId]);

  useEffect(() => {
    const handleScroll = () => setIsHeaderScrolled(window.scrollY > 12);
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Booking state
  const [selectedServiceKey, setSelectedServiceKey] = useState('checkup');
  const [selectedDoctorId, setSelectedDoctorId] = useState('');
  const [selectedDate, setSelectedDate] = useState(() => getLocalDateString());
  const [slotsData, setSlotsData] = useState({ slots: [] });
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [selectedSlotTime, setSelectedSlotTime] = useState('');
  const [bookingNote, setBookingNote] = useState('');
  const [bookingFirstName, setBookingFirstName] = useState('');
  const [bookingPhone, setBookingPhone] = useState('');
  const [isBooking, setIsBooking] = useState(false);
  const [bookingError, setBookingError] = useState('');
  const [bookingSuccess, setBookingSuccess] = useState('');

  // Profile completion / edit state
  const [profileFirstName, setProfileFirstName] = useState('');
  const [profileLastName, setProfileLastName] = useState('');
  const [profilePhone, setProfilePhone] = useState('');
  const [profileBirthDate, setProfileBirthDate] = useState('');
  const [isProfileBirthDateValid, setIsProfileBirthDateValid] = useState(true);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [profileSuccess, setProfileSuccess] = useState('');
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [openProfileSection, setOpenProfileSection] = useState('card');

  const toggleProfileSection = (key) => {
    setOpenProfileSection((prev) => (prev === key ? null : key));
  };

  // Top-up state
  const [topUpAmount, setTopUpAmount] = useState('250000');
  const [topUpProvider, setTopUpProvider] = useState('click');
  const [isToppingUp, setIsToppingUp] = useState(false);
  const [topUpError, setTopUpError] = useState('');
  const [topUpSuccess, setTopUpSuccess] = useState('');
  const [topUpCheckout, setTopUpCheckout] = useState(null);
  const [showAllPayments, setShowAllPayments] = useState(false);
  const paymentHistoryRef = useRef(null);

  useEffect(() => {
    if (!showAllPayments || !paymentHistoryRef.current) return undefined;
    return scheduleScrollExpandedIntoView(paymentHistoryRef.current);
  }, [showAllPayments]);

  const syncProfileDrafts = useCallback((patient) => {
    if (!patient) return;
    setProfileFirstName(patient.first_name || '');
    setProfileLastName(patient.last_name || '');
    setProfilePhone(patient.phone || '');
    setProfileBirthDate(patient.birth_date || '');
    setIsProfileBirthDateValid(true);
    setBookingFirstName((current) => current || patient.first_name || '');
    setBookingPhone((current) => current || patient.phone || '');
  }, []);

  const fetchPortalMe = useCallback(async ({ background = false, retries, timeout } = {}) => {
    if (!background) setIsLoading(true);
    setLoadError('');
    try {
      const requestConfig = {
        ...(retries !== undefined ? { retries } : background ? { retries: 0 } : {}),
        ...(timeout !== undefined ? { timeout } : {}),
      };
      const res = await dentalApi.getPortalMe(initData, requestConfig);
      if (res?.data) {
        setPortalData(res.data);
        saveCachedPortalMe(telegramUserId, res.data);
        syncProfileDrafts(res.data.patient);
        onSyncLanguageFromServer?.(res.data.patient?.preferred_language || res.data.patient?.language);
      }
      return true;
    } catch (error) {
      const cached = getCachedPortalMe(telegramUserId);
      if (cached) {
        setPortalData((current) => current || cached);
      }
      const detail = error?.response?.data?.error || error?.message || t('portalRoleError');
      setLoadError(detail);
      return false;
    } finally {
      setIsLoading(false);
    }
  }, [initData, telegramUserId, onSyncLanguageFromServer, syncProfileDrafts, t]);

  const doctors = useMemo(
    () => (Array.isArray(portalData?.doctors) ? portalData.doctors : []),
    [portalData?.doctors]
  );
  useEffect(() => {
    if (doctors.length === 1 && !selectedDoctorId) {
      setSelectedDoctorId(String(doctors[0].id));
    }
  }, [doctors, selectedDoctorId]);

  const services = useMemo(() => portalData?.services || [], [portalData?.services]);
  const selectedService = useMemo(
    () => services.find((item) => item.key === selectedServiceKey) || services[0] || null,
    [services, selectedServiceKey]
  );
  const slotDuration = selectedService?.duration_minutes || 30;

  const fetchAvailableSlots = useCallback(async (
    dateValue = selectedDate,
    durationValue = slotDuration,
    doctorValue = selectedDoctorId
  ) => {
    setSlotsLoading(true);
    try {
      const res = await dentalApi.getPortalAvailableSlots(
        dateValue,
        durationValue,
        initData,
        {},
        doctorValue || null
      );
      const nextSlotsData = res?.data || { slots: [] };
      setSlotsData(nextSlotsData);
      setSelectedSlotTime((prev) => {
        const stillAvailable = (nextSlotsData.slots || []).some((slot) => slot.time === prev && slot.available);
        if (stillAvailable) return prev;
        const firstAvailable = (nextSlotsData.slots || []).find((slot) => slot.available);
        return firstAvailable ? firstAvailable.time : '';
      });
    } catch (error) {
      console.error('Available slots load failed:', error);
      setSlotsData({ slots: [] });
    } finally {
      setSlotsLoading(false);
    }
  }, [initData, selectedDate, slotDuration, selectedDoctorId]);

  useEffect(() => {
    const hasCached = Boolean(getCachedPortalMe(telegramUserId));
    void fetchPortalMe({
      background: hasCached,
      retries: hasCached ? 0 : 1,
      ...(hasCached ? { timeout: 12000 } : {}),
    });
  }, [fetchPortalMe, telegramUserId]);

  useEffect(() => {
    void fetchAvailableSlots(selectedDate, slotDuration, selectedDoctorId);
  }, [fetchAvailableSlots, selectedDate, slotDuration, selectedDoctorId]);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      const tasks = [fetchPortalMe({ background: true })];
      if (activeTab === 'book') {
        tasks.push(fetchAvailableSlots(selectedDate, slotDuration, selectedDoctorId));
      }
      await Promise.allSettled(tasks);
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleBookAppointment = async (event) => {
    event.preventDefault();
    if (isBooking) return;
    setBookingError('');
    setBookingSuccess('');

    if (!selectedSlotTime) {
      setBookingError(t('portalSelectSlotError'));
      return;
    }
    if (isProfileIncomplete && bookingPhone && !isValidUzbekPhone(bookingPhone)) {
      setBookingError(t('invalidPhone'));
      return;
    }

    setIsBooking(true);
    try {
      const response = await dentalApi.bookPortalAppointment(
        {
          date: selectedDate,
          time: selectedSlotTime,
          service_key: selectedService?.key || 'checkup',
          procedure_name: selectedService?.name || t('serviceCheckup'),
          duration_minutes: slotDuration,
          complaint_or_note: bookingNote.trim(),
          ...(selectedDoctorId ? { doctor_id: Number(selectedDoctorId) } : {}),
          ...(isProfileIncomplete && bookingFirstName.trim()
            ? { first_name: bookingFirstName.trim() }
            : {}),
          ...(isProfileIncomplete && bookingPhone.trim()
            ? { phone: bookingPhone.trim() }
            : {}),
        },
        initData
      );
      if (response?.data?.portal) {
        setPortalData(response.data.portal);
        saveCachedPortalMe(telegramUserId, response.data.portal);
        syncProfileDrafts(response.data.portal.patient);
      }
      if (response?.data?.available_slots) {
        setSlotsData(response.data.available_slots);
      } else {
        void fetchAvailableSlots(selectedDate, slotDuration);
      }
      setBookingNote('');
      setSelectedSlotTime('');
      setBookingSuccess(t('portalBookingSuccess'));
    } catch (error) {
      const serverMsg = error?.response?.data?.error;
      setBookingError(serverMsg || t('portalBookingFailed'));
      if (error?.response?.status === 409) {
        void fetchAvailableSlots(selectedDate, slotDuration);
      }
    } finally {
      setIsBooking(false);
    }
  };

  const handleSaveProfile = async (event) => {
    event.preventDefault();
    if (isSavingProfile) return;
    setProfileError('');
    setProfileSuccess('');

    if (!profileFirstName.trim()) {
      setProfileError(t('firstNameRequired'));
      return;
    }
    if (profilePhone.trim() && !isValidUzbekPhone(profilePhone)) {
      setProfileError(t('invalidPhone'));
      return;
    }
    if (!isProfileBirthDateValid) {
      setProfileError(t('invalidBirthDate'));
      return;
    }

    setIsSavingProfile(true);
    try {
      const response = await dentalApi.updatePortalMe(
        {
          first_name: profileFirstName.trim(),
          last_name: profileLastName.trim(),
          phone: profilePhone.trim(),
          birth_date: profileBirthDate || null,
        },
        initData
      );
      if (response?.data) {
        setPortalData(response.data);
        saveCachedPortalMe(telegramUserId, response.data);
        syncProfileDrafts(response.data.patient);
      }
      setProfileSuccess(t('portalProfileUpdated'));
      setIsEditingProfile(false);
    } catch (error) {
      const data = error?.response?.data;
      const msg =
        data?.error ||
        data?.phone?.[0] ||
        data?.first_name?.[0] ||
        t('profileSaveFailed');
      setProfileError(msg);
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleTopUp = async (event) => {
    event.preventDefault();
    if (isToppingUp) return;
    setTopUpError('');
    setTopUpSuccess('');
    setTopUpCheckout(null);

    const numericAmount = Number(String(topUpAmount).replace(/\s+/g, '').replace(',', '.'));
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setTopUpError(t('invalidAmount'));
      return;
    }

    const chosenProvider = TOPUP_PROVIDERS.find((item) => item.id === topUpProvider) || TOPUP_PROVIDERS[0];
    setIsToppingUp(true);
    try {
      const response = await dentalApi.topUpPortalBalance(
        {
          amount: numericAmount,
          payment_method: chosenProvider.method,
          provider: chosenProvider.label || t(chosenProvider.labelKey),
        },
        initData
      );
      if (response?.data?.portal) {
        setPortalData(response.data.portal);
        saveCachedPortalMe(telegramUserId, response.data.portal);
      } else {
        await fetchPortalMe({ background: true });
      }
      if (response?.data?.payment_url) {
        setTopUpCheckout({
          paymentUrl: response.data.payment_url,
          orderId: response.data.order_id || response.data.payment?.order_id || '',
          provider: chosenProvider.label || t(chosenProvider.labelKey),
        });
        openExternalPaymentUrl(response.data.payment_url);
      } else {
        setTopUpSuccess(t('portalTopUpSuccess'));
      }
    } catch (error) {
      const data = error?.response?.data;
      setTopUpError(data?.error || data?.amount?.[0] || t('portalTopUpFailed'));
    } finally {
      setIsToppingUp(false);
    }
  };

  const clinic = portalData?.clinic || {
    clinic_name: 'Dental CRM',
    doctor_name: defaultDoctorName || 'Dr. Azizbek',
    specialty: 'Stomatolog-terapevt',
    phone: '',
    telegram_username: '',
    avatar_data: defaultDoctorAvatar || '',
  };
  const dentistDisplayName = (clinic.doctor_name || defaultDoctorName || 'Dr. Azizbek').trim();
  const dentistAvatar = clinic.avatar_data || defaultDoctorAvatar || '';
  const patient = portalData?.patient || null;
  const isProfileIncomplete = Boolean(
    patient &&
    (patient.needs_profile_completion
      || !String(patient.first_name || '').trim()
      || !String(patient.phone || '').trim())
  );
  const appointments = portalData?.appointments || [];
  const treatments = portalData?.treatments || [];
  const payments = portalData?.payments || [];
  const teeth = portalData?.teeth || [];
  const markedTeethCount = teeth.filter(
    (item) => (item?.status && item.status !== 'healthy') || Boolean(item?.note?.trim())
  ).length;

  const [todayDateKey] = useState(() => getLocalDateString());
  const upcomingAppointments = appointments.filter(
    (item) => item.status !== 'CANCELLED' && item.status !== 'COMPLETED'
  );
  const pastAppointments = appointments.filter(
    (item) => !upcomingAppointments.some((up) => up.id === item.id)
  );

  const quickDates = useMemo(() => {
    const [y, m, d] = todayDateKey.split('-').map(Number);
    const offsets = [0, 1, 2];
    const labels = [t('portalTodayLabel'), t('portalTomorrowLabel'), t('portalDayAfterLabel')];
    return offsets.map((offset, index) => {
      const dateObj = new Date(y, (m || 1) - 1, (d || 1) + offset);
      return {
        value: getLocalDateString(dateObj),
        label: labels[index],
      };
    });
  }, [getLocalDateString, t, todayDateKey]);

  const serviceDisplayName = (service) => {
    const key = SERVICE_LABEL_KEYS[service?.key];
    const rawName = String(service?.name || '').trim();
    const defaultNames = DEFAULT_UZ_SERVICE_NAMES[service?.key] || [];
    if (key && (!rawName || defaultNames.includes(rawName.toLowerCase()))) {
      return t(key);
    }
    return rawName;
  };

  const portalBanners = Array.isArray(portalData?.banners) ? portalData.banners : [];
  const unseenNewsCount = portalBanners.filter((b) => !seenNewsIds.includes(b.id)).length;

  const markPortalNewsSeen = useCallback(() => {
    const ids = portalBanners.map((b) => b.id).filter(Boolean);
    if (ids.length === 0) return;
    setSeenNewsIds((prev) => {
      const merged = Array.from(new Set([...prev, ...ids]));
      try {
        window.localStorage.setItem('portal_seen_news_ids', JSON.stringify(merged));
      } catch {
        // ignore storage errors
      }
      return merged;
    });
  }, [portalBanners]);

  const portalNotifications = [
    ...unreadChatMessages.slice(0, 5).map((msg) => ({
      id: `portal-chat-${msg.id}`,
      category: 'message',
      title: dentistDisplayName || t('chatWithDentist'),
      subtitle: msg.text,
      meta: formatDateTime(msg.created_at),
      tone: 'sky',
      isUnread: true,
      onClick: () => {
        setActiveTab('chat');
      },
    })),
    ...portalBanners.slice(0, 6).map((banner) => ({
      id: `portal-news-${banner.id}`,
      category: 'news',
      title: banner.title,
      subtitle: banner.description || '',
      badge: banner.badge || '',
      tone: banner.theme || 'emerald',
      isUnread: !seenNewsIds.includes(banner.id),
      onClick: () => {
        if (banner.action_type === 'balance') {
          setActiveTab('balance');
        } else {
          if (banner.target_service_key) {
            setSelectedServiceKey(banner.target_service_key);
          }
          setActiveTab('book');
        }
      },
    })),
    ...upcomingAppointments.slice(0, 5).map((item) => ({
      id: `portal-appt-${item.id}`,
      category: 'appointment',
      title: item.notes || t('portalUpcomingAppointments'),
      subtitle: formatDateTime(item.appointment_time),
      meta: item.status === 'CONFIRMED' ? t('confirmed') : t('pending'),
      tone: item.status === 'CONFIRMED' ? 'sky' : 'amber',
      isUnread: false,
      onClick: () => {
        setActiveTab('card');
        setOpenProfileSection('appointments');
      },
    })),
  ];

  const portalLocale = language === 'uz' ? 'uz-UZ' : language === 'ru' ? 'ru-RU' : 'en-US';

  return (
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
        <div className="relative z-10 mx-auto flex max-w-md items-center justify-between gap-2 px-4 pb-2.5 pt-[var(--tg-header-pad)]">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <DoctorAvatar
              name={dentistDisplayName || t('portalHeaderTitle')}
              avatar={dentistAvatar}
              className="h-10 w-10 border-2 border-white/95 bg-sky-500/15 text-xs text-sky-700 shadow-xs backdrop-blur-md dark:border-teal-300/25 dark:bg-sky-400/20 dark:text-sky-300"
            />
            <div className="min-w-0 flex-1">
              <h1 className="text-[15px] leading-tight font-bold text-sky-600 sm:text-base dark:text-sky-400">
                {t('portalHeaderTitle')}
              </h1>
              <p className="mt-0.5 truncate text-[13px] leading-tight font-medium text-slate-600 dark:text-slate-300">
                {dentistDisplayName}
              </p>
            </div>
          </div>
          <HeaderActions
            theme={theme}
            onChangeTheme={onChangeTheme}
            language={language}
            onChangeLanguage={onChangeLanguage}
            t={t}
            ThemeDropdown={ThemeDropdown}
            notifications={portalNotifications}
            unreadCount={unreadChatCount + unseenNewsCount}
            onOpenNotifications={markPortalNewsSeen}
          />
        </div>
      </header>

      <main className="relative z-10 mx-auto flex w-full min-w-0 max-w-md flex-1 flex-col space-y-3 overflow-x-hidden scroll-pt-24 scroll-pb-28 px-4 pt-2 pb-28 text-slate-900 dark:text-slate-100">
        {loadError && (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 rounded-2xl border border-rose-200/80 bg-rose-50/80 px-3 py-2.5 text-sm text-rose-700 backdrop-blur-md dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200"
          >
            <span className="min-w-0 flex-1">{loadError}</span>
            <button
              type="button"
              onClick={() => fetchPortalMe()}
              className="shrink-0 font-semibold underline"
            >
              {t('refreshData')}
            </button>
          </div>
        )}

        {isLoading && !portalData ? (
          <div className="glass-card flex items-center justify-center gap-2 rounded-3xl p-8 text-sm text-slate-600 dark:text-slate-300">
            <RefreshCw className="h-4 w-4 animate-spin text-sky-600 dark:text-sky-400" />
            <span>{t('loading')}</span>
          </div>
        ) : null}

        {/* TAB 1: BOOK APPOINTMENT */}
        {activeTab === 'book' && (
          <div className="space-y-3">
            <PatientPromoCarousel
              t={t}
              banners={portalData?.banners || []}
              services={services}
              onSelectService={(service) => {
                if (service?.key) {
                  setSelectedServiceKey(service.key);
                  setBookingSuccess('');
                }
              }}
              onOpenBalance={() => setActiveTab('balance')}
            />

            <form
              onSubmit={handleBookAppointment}
              className="glass-card relative overflow-visible box-border mx-auto w-full min-w-0 max-w-md shrink-0 space-y-3.5 rounded-3xl p-5 sm:p-6"
            >
              <div className="flex items-center justify-between gap-3 border-b border-slate-200/75 pb-3 dark:border-white/10">
                <div className="min-w-0">
                  <h2 className="text-base font-bold leading-snug text-slate-900 dark:text-white">
                    {t('portalHeroTitle')}
                  </h2>
                  <p className="mt-0.5 text-xs leading-snug text-slate-600 dark:text-slate-300">
                    {t('portalHeroSubtitle')}
                  </p>
                </div>
                {stripTelegramPrefix(clinic.telegram_username) && (
                  <a
                    href={`https://t.me/${encodeURIComponent(stripTelegramPrefix(clinic.telegram_username))}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={t('telegramAccount')}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl border border-sky-200/80 bg-sky-500/10 text-sky-600 shadow-xs transition hover:bg-sky-500/15 dark:border-white/15 dark:bg-white/10 dark:text-sky-300"
                  >
                    <Send className="h-4 w-4" />
                  </a>
                )}
              </div>

              {/* Service selector */}
              {services.length > 0 && (
                <div>
                  <p className="mb-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    {t('portalChooseService')}
                  </p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {services.map((service) => {
                      const active = selectedService?.key === service.key;
                      return (
                        <button
                          key={service.key}
                          type="button"
                          onClick={() => {
                            setSelectedServiceKey(service.key);
                            setBookingSuccess('');
                          }}
                          className={`flex items-center justify-between gap-2 rounded-2xl border px-3 py-2.5 text-left transition ${active
                            ? 'border-sky-500/80 bg-sky-500/15 text-sky-900 shadow-sm dark:border-sky-400/50 dark:bg-sky-400/20 dark:text-white'
                            : 'border-slate-200/80 bg-white/60 text-slate-700 hover:bg-white dark:border-white/14 dark:bg-slate-950/60 dark:text-slate-200 dark:hover:bg-white/10'
                            }`}
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm leading-snug font-semibold">{serviceDisplayName(service)}</p>
                            <p className="mt-0.5 text-xs leading-snug opacity-80">
                              {t('portalDurationMinutes', { minutes: service.duration_minutes })}
                            </p>
                          </div>
                          <span className="shrink-0 text-sm font-bold text-sky-700 dark:text-sky-300">
                            {formatMoney(service.price)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Doctor selector (Multi-Doctor Clinics) */}
              {doctors.length > 1 && (
                <div>
                  <p className="mb-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    {t('chooseDoctor')}
                  </p>
                  <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDoctorId('');
                        setBookingSuccess('');
                      }}
                      className={`flex shrink-0 items-center gap-2 rounded-2xl border px-3 py-2 text-xs font-semibold transition ${
                        !selectedDoctorId
                          ? 'border-sky-500/80 bg-sky-500/15 text-sky-900 shadow-sm dark:border-sky-400/50 dark:bg-sky-400/20 dark:text-white'
                          : 'border-slate-200/80 bg-white/60 text-slate-700 hover:bg-white dark:border-white/14 dark:bg-slate-950/60 dark:text-slate-200'
                      }`}
                    >
                      <Stethoscope className="h-3.5 w-3.5 shrink-0" />
                      <span>{t('anyDoctor')}</span>
                    </button>
                    {doctors.map((doc) => {
                      const active = String(selectedDoctorId) === String(doc.id);
                      return (
                        <button
                          key={doc.id}
                          type="button"
                          onClick={() => {
                            setSelectedDoctorId(String(doc.id));
                            setBookingSuccess('');
                          }}
                          className={`flex shrink-0 items-center gap-2 rounded-2xl border px-3 py-2 text-left transition ${
                            active
                              ? 'border-sky-500/80 bg-sky-500/15 text-sky-900 shadow-sm dark:border-sky-400/50 dark:bg-sky-400/20 dark:text-white'
                              : 'border-slate-200/80 bg-white/60 text-slate-700 hover:bg-white dark:border-white/14 dark:bg-slate-950/60 dark:text-slate-200'
                          }`}
                        >
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-linear-to-br from-teal-500 to-cyan-600 text-[10px] font-bold text-white">
                            {getInitials(doc.full_name)}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold">{doc.full_name}</p>
                            <p className="truncate text-[10px] opacity-75">
                              {doc.work_start_time || '09:00'}–{doc.work_end_time || '19:00'}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Date selector */}
              <div>
                <label htmlFor="portal-booking-date" className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {t('portalChooseDate')}
                </label>
                <div className="mb-2 flex gap-2">
                  {quickDates.map((item) => (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => {
                        setSelectedDate(item.value);
                        setBookingSuccess('');
                      }}
                      className={`flex-1 rounded-xl border px-2 py-1.5 text-xs font-semibold transition ${selectedDate === item.value
                        ? 'border-sky-500/80 bg-sky-500/15 text-sky-700 dark:border-sky-400/40 dark:bg-sky-400/20 dark:text-sky-300'
                        : 'border-slate-200/80 bg-white/60 text-slate-600 hover:bg-white dark:border-white/14 dark:bg-slate-950/60 dark:text-slate-300 dark:hover:bg-white/10'
                        }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                <div className="relative box-border w-full min-w-0 max-w-full overflow-hidden rounded-2xl">
                  <CalendarDays className="pointer-events-none absolute left-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-sky-600 dark:text-sky-400" />
                  <input
                    id="portal-booking-date"
                    type="date"
                    min={getLocalDateString()}
                    value={selectedDate}
                    onChange={(event) => {
                      if (event.target.value) {
                        setSelectedDate(event.target.value);
                        setBookingSuccess('');
                      }
                    }}
                    className="box-border block min-h-[42px] w-full min-w-0 max-w-full appearance-none scroll-mt-24 scroll-mb-36 rounded-2xl border border-slate-200/80 bg-white/75 py-2 pl-10 pr-3 text-[16px] text-slate-900 backdrop-blur-md outline-none transition focus:border-sky-500 focus:bg-white focus:ring-2 focus:ring-sky-500/30 dark:border-white/14 dark:bg-slate-950/60 dark:text-white dark:focus:bg-slate-950/85"
                  />
                </div>
              </div>

              {/* Slots grid */}
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    {t('portalAvailableSlots')}
                  </p>
                  {slotsLoading && <RefreshCw className="h-3.5 w-3.5 animate-spin text-sky-600 dark:text-sky-400" />}
                </div>
                <p className="mb-2 text-xs leading-normal text-slate-600 dark:text-slate-300">
                  {(() => {
                    const start = slotsData?.work_start || clinic?.work_start_time || '09:00';
                    const end = slotsData?.work_end || clinic?.work_end_time || '19:00';
                    const breakStart =
                      slotsData?.break_start !== undefined
                        ? slotsData.break_start
                        : clinic?.break_start_time;
                    const breakEnd =
                      slotsData?.break_end !== undefined
                        ? slotsData.break_end
                        : clinic?.break_end_time;
                    return breakStart && breakEnd
                      ? t('portalWorkHoursWithBreak', { start, end, breakStart, breakEnd })
                      : t('portalWorkHoursOnly', { start, end });
                  })()}
                </p>

                {slotsData.slots?.length > 0 && slotsData.slots.some((slot) => slot.available) ? (
                  <div className="grid grid-cols-3 gap-2">
                    {slotsData.slots.map((slot) => {
                      const isSelected = selectedSlotTime === slot.time && slot.available;
                      return (
                        <button
                          key={slot.time}
                          type="button"
                          disabled={!slot.available}
                          onClick={() => {
                            setSelectedSlotTime(slot.time);
                            setBookingError('');
                            setBookingSuccess('');
                          }}
                          className={`rounded-xl border px-2 py-2 text-sm font-semibold transition ${!slot.available
                            ? 'cursor-not-allowed border-slate-200/50 bg-slate-100/60 text-slate-400 line-through opacity-60 dark:border-white/5 dark:bg-white/5 dark:text-slate-500'
                            : isSelected
                              ? 'border-sky-600 bg-sky-600 text-white shadow-sm shadow-sky-600/25 dark:border-sky-400 dark:bg-sky-500'
                              : 'border-slate-200/80 bg-white/75 text-slate-800 hover:border-sky-300 hover:bg-sky-50 dark:border-white/14 dark:bg-slate-950/60 dark:text-slate-100 dark:hover:bg-white/10'
                            }`}
                        >
                          {slot.time}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="rounded-2xl border border-dashed border-slate-300/80 bg-white/40 p-3 text-center text-xs text-slate-600 dark:border-white/15 dark:bg-white/5 dark:text-slate-300">
                    {slotsLoading
                      ? t('loading')
                      : slotsData?.is_day_off
                        ? t('portalDayOffNotice')
                        : t('portalNoFreeSlots')}
                  </div>
                )}
              </div>

              {isProfileIncomplete && (
                <div className="space-y-2.5 rounded-2xl border border-sky-200/70 bg-sky-500/10 p-3 dark:border-sky-400/20 dark:bg-sky-400/10">
                  <p className="text-xs font-semibold text-sky-800 dark:text-sky-200">
                    {t('portalCompleteProfileTitle')}
                  </p>
                  <input
                    type="text"
                    value={bookingFirstName}
                    onChange={(event) => setBookingFirstName(event.target.value)}
                    placeholder={t('firstName')}
                    className="box-border block min-h-[42px] w-full min-w-0 max-w-full scroll-mt-24 scroll-mb-36 rounded-xl border border-slate-200/80 bg-white/85 px-3 py-2 text-[16px] text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/30 dark:border-white/10 dark:bg-white/10 dark:text-white"
                    required
                  />
                  <UzbekPhoneInput
                    value={bookingPhone}
                    onChange={setBookingPhone}
                    placeholder={t('phoneExample')}
                    invalidMessage={t('invalidPhone')}
                    required
                  />
                </div>
              )}

              <div className="box-border w-full min-w-0 max-w-full">
                <label htmlFor="portal-booking-note" className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {t('noteComplaint')}
                </label>
                <div className="relative box-border w-full min-w-0 max-w-full">
                  <FileText className="pointer-events-none absolute left-3 top-3.5 z-10 h-4 w-4 text-sky-600 dark:text-sky-400" />
                  <textarea
                    id="portal-booking-note"
                    rows="2"
                    value={bookingNote}
                    onChange={(event) => setBookingNote(event.target.value)}
                    onFocus={(event) => {
                      const submitBtn = event.currentTarget.form?.querySelector('button[type="submit"]');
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
                    placeholder={t('exampleNote')}
                    className="box-border block h-16 w-full min-w-0 max-w-full resize-none scroll-mt-24 scroll-mb-36 rounded-2xl border border-slate-200/80 bg-white/75 py-2 pl-10 pr-3 text-[16px] text-slate-900 backdrop-blur-md outline-none transition placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:ring-2 focus:ring-sky-500/30 dark:border-white/14 dark:bg-slate-950/60 dark:text-white dark:placeholder:text-slate-400 dark:focus:bg-slate-950/85"
                  />
                </div>
              </div>

              {bookingError && (
                <p role="alert" className="rounded-2xl border border-rose-200/70 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:border-rose-400/20 dark:text-rose-300">
                  {bookingError}
                </p>
              )}
              {bookingSuccess && (
                <p role="status" className="flex items-center gap-2 rounded-2xl border border-emerald-300/60 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-700 dark:border-emerald-400/20 dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{bookingSuccess}</span>
                </p>
              )}

              <div className="pt-1 pb-1">
                <SaveActionButton
                  type="submit"
                  disabled={!selectedSlotTime}
                  isLoading={isBooking}
                  hasError={Boolean(bookingError)}
                  label={t('portalBookNow')}
                  loadingLabel={t('saving')}
                  doneLabel={t('saved')}
                  icon={<CalendarPlus className="h-4 w-4" />}
                  className="relative box-border flex min-h-[44px] w-full items-center justify-center gap-2 overflow-visible rounded-2xl bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-sky-600/20 hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-sky-500 dark:hover:bg-sky-600"
                />
              </div>
            </form>
          </div>
        )}

        {/* TAB 2: PROFILE & PATIENT CARD */}
        {activeTab === 'card' && patient && (
          <div className="space-y-3">
            {/* Profile Hero Card */}
            <div className="glass-card overflow-hidden rounded-3xl">
              <div className="bg-linear-to-br from-teal-600/95 via-teal-600/95 to-cyan-700/95 p-4 text-white">
                <div className="flex items-center gap-3.5">
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border-2 border-white/60 bg-white/20 text-lg font-bold text-white shadow-sm backdrop-blur-md">
                    {getInitials(patient.full_name || t('patient'))}
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-semibold text-white/95 backdrop-blur-md">
                      <UserCircle className="h-3 w-3" />
                      {t('portalProfileBadge')}
                    </span>
                    <h2 className="mt-1 truncate text-lg font-bold leading-snug text-white">
                      {patient.full_name}
                    </h2>
                    <p className="mt-0.5 flex items-center gap-1.5 text-xs text-white/90">
                      <Phone className="h-3 w-3 shrink-0" />
                      <span className="truncate">
                        {patient.phone ? formatUzbekPhoneDisplay(patient.phone) : t('notEntered')}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-white/20 pt-2.5">
                  <span className="text-xs font-medium text-white/85">{t('currentBalance')}</span>
                  <span
                    className={`rounded-full px-3 py-0.5 text-xs font-bold backdrop-blur-md ${
                      Number(patient.balance_due || 0) < 0
                        ? 'bg-rose-500/85 text-white'
                        : 'bg-white/22 text-white'
                    }`}
                  >
                    {formatBalance(patient.balance_due, language, t('currency'))}
                  </span>
                </div>
              </div>

              {/* Compact Profile Stats Strip */}
              <div className="grid grid-cols-3 divide-x divide-slate-200/80 dark:divide-white/10">
                <button
                  type="button"
                  onClick={() => setOpenProfileSection('teeth')}
                  className="px-2 py-2.5 text-center transition hover:bg-sky-500/8 dark:hover:bg-white/5"
                >
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    {markedTeethCount}/32
                  </p>
                  <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    {t('portalStatTeeth')}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setOpenProfileSection('appointments')}
                  className="px-2 py-2.5 text-center transition hover:bg-sky-500/8 dark:hover:bg-white/5"
                >
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    {appointments.length}
                  </p>
                  <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    {t('portalStatVisits')}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setOpenProfileSection('services')}
                  className="px-2 py-2.5 text-center transition hover:bg-sky-500/8 dark:hover:bg-white/5"
                >
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    {treatments.length}
                  </p>
                  <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    {t('portalStatServices')}
                  </p>
                </button>
              </div>
            </div>

            {/* Accordion 1: Patient Card (personal details & doctor notes) */}
            <ProfileAccordionSection
              title={t('portalPersonalInfoTitle')}
              subtitle={t('portalPersonalInfoSubtitle')}
              icon={<FileText className="h-4.5 w-4.5" />}
              iconTone="sky"
              isOpen={openProfileSection === 'card'}
              onToggle={() => toggleProfileSection('card')}
            >
              {isProfileIncomplete || isEditingProfile ? (
                <form onSubmit={handleSaveProfile} className="space-y-3">
                  {isProfileIncomplete && (
                    <div>
                      <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                        {t('portalCompleteProfileTitle')}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                        {t('portalCompleteProfileSubtitle')}
                      </p>
                    </div>
                  )}
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <input
                      type="text"
                      value={profileFirstName}
                      onChange={(event) => setProfileFirstName(event.target.value)}
                      placeholder={t('firstName')}
                      className="box-border w-full min-w-0 max-w-full scroll-mt-24 scroll-mb-36 rounded-2xl border border-slate-200/80 bg-white/75 px-3 py-2 text-[16px] text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/30 dark:border-white/14 dark:bg-slate-950/60 dark:text-white"
                      required
                    />
                    <input
                      type="text"
                      value={profileLastName}
                      onChange={(event) => setProfileLastName(event.target.value)}
                      placeholder={t('lastName')}
                      className="box-border w-full min-w-0 max-w-full scroll-mt-24 scroll-mb-36 rounded-2xl border border-slate-200/80 bg-white/75 px-3 py-2 text-[16px] text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/30 dark:border-white/14 dark:bg-slate-950/60 dark:text-white"
                    />
                  </div>
                  <UzbekPhoneInput
                    value={profilePhone}
                    onChange={setProfilePhone}
                    placeholder={t('phoneExample')}
                    invalidMessage={t('invalidPhone')}
                  />
                  <DateInput
                    value={profileBirthDate}
                    onChange={setProfileBirthDate}
                    onValidityChange={setIsProfileBirthDateValid}
                    placeholder={t('birthDatePlaceholder')}
                    invalidMessage={t('invalidBirthDate')}
                  />
                  {profileError && (
                    <p role="alert" className="text-xs text-rose-600 dark:text-rose-300">{profileError}</p>
                  )}
                  {profileSuccess && (
                    <p role="status" className="text-xs font-medium text-emerald-600 dark:text-emerald-300">{profileSuccess}</p>
                  )}
                  <div className="flex gap-2">
                    {!isProfileIncomplete && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsEditingProfile(false);
                          setProfileError('');
                          syncProfileDrafts(patient);
                        }}
                        className="flex-1 rounded-2xl border border-slate-200/80 bg-white/70 px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-white dark:border-white/14 dark:bg-white/10 dark:text-slate-300 dark:hover:bg-white/20"
                      >
                        {t('cancel')}
                      </button>
                    )}
                    <SaveActionButton
                      type="submit"
                      isLoading={isSavingProfile}
                      hasError={Boolean(profileError)}
                      label={t('portalSaveProfile')}
                      loadingLabel={t('saving')}
                      doneLabel={t('saved')}
                      spinnerClassName="h-3.5 w-3.5"
                      className="relative flex flex-1 items-center justify-center gap-2 rounded-2xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white shadow-sm shadow-sky-600/20 hover:bg-sky-700 disabled:opacity-60 dark:bg-sky-500 dark:hover:bg-sky-600"
                    />
                  </div>
                </form>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <div className="rounded-2xl border border-slate-200/70 bg-white/55 p-2.5 dark:border-white/10 dark:bg-slate-950/50">
                      <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        {t('phone')}
                      </p>
                      <p className="mt-0.5 truncate text-xs font-semibold text-slate-900 dark:text-white">
                        {patient.phone ? formatUzbekPhoneDisplay(patient.phone) : t('notEntered')}
                      </p>
                    </div>
                    <div className="rounded-2xl border border-slate-200/70 bg-white/55 p-2.5 dark:border-white/10 dark:bg-slate-950/50">
                      <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        {t('birthDate')}
                      </p>
                      <p className="mt-0.5 truncate text-xs font-semibold text-slate-900 dark:text-white">
                        {patient.birth_date ? isoToDisplayDate(patient.birth_date) : t('notEntered')}
                      </p>
                    </div>
                  </div>

                  {stripTelegramPrefix(patient.telegram_username) && (
                    <div className="rounded-2xl border border-slate-200/70 bg-white/55 p-2.5 dark:border-white/10 dark:bg-slate-950/50">
                      <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        Telegram
                      </p>
                      <p className="mt-0.5 text-xs font-semibold text-sky-700 dark:text-sky-300">
                        @{stripTelegramPrefix(patient.telegram_username)}
                      </p>
                    </div>
                  )}

                  {patient.medical_notes && (
                    <div className="rounded-2xl border border-sky-200/70 bg-sky-500/8 p-3 dark:border-sky-400/20 dark:bg-sky-400/10">
                      <p className="text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                        {t('portalDoctorNotes')}
                      </p>
                      <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-slate-800 dark:text-slate-100">
                        {patient.medical_notes}
                      </p>
                    </div>
                  )}

                  {profileSuccess && (
                    <p role="status" className="text-xs font-medium text-emerald-600 dark:text-emerald-300">
                      {profileSuccess}
                    </p>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setProfileSuccess('');
                      setProfileError('');
                      syncProfileDrafts(patient);
                      setIsEditingProfile(true);
                    }}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-2xl border border-sky-200/80 bg-sky-500/10 px-3 py-2 text-xs font-semibold text-sky-700 transition hover:bg-sky-500/18 dark:border-sky-400/20 dark:bg-sky-400/15 dark:text-sky-300"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    {t('portalEditProfile')}
                  </button>
                </div>
              )}
            </ProfileAccordionSection>

            {/* Accordion 2: Interactive Read-Only Dental Chart (32 teeth) */}
            <ProfileAccordionSection
              title={t('toothChart')}
              subtitle={t('portalToothChartSubtitle')}
              icon={<Stethoscope className="h-4.5 w-4.5" />}
              iconTone="emerald"
              badge={`${markedTeethCount}/32`}
              isOpen={openProfileSection === 'teeth'}
              onToggle={() => toggleProfileSection('teeth')}
            >
              <ToothChart teeth={teeth} readOnly embedded t={t} />
            </ProfileAccordionSection>

            {/* Accordion 3: Upcoming & Past Appointments */}
            <ProfileAccordionSection
              title={t('portalStatVisits')}
              subtitle={t('portalAppointmentsTabSubtitle')}
              icon={<Calendar className="h-4.5 w-4.5" />}
              iconTone="indigo"
              badge={String(appointments.length)}
              isOpen={openProfileSection === 'appointments'}
              onToggle={() => toggleProfileSection('appointments')}
            >
              <div className="space-y-3">
                <div className="space-y-2">
                  <h4 className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                    {t('portalUpcomingAppointments')} ({upcomingAppointments.length})
                  </h4>
                  {upcomingAppointments.length === 0 ? (
                    <p className="rounded-2xl border border-dashed border-slate-200/80 p-3 text-center text-xs text-slate-500 dark:border-white/10 dark:text-slate-400">
                      {t('portalNoAppointments')}
                    </p>
                  ) : (
                    upcomingAppointments.map((appt) => {
                      const badge = getAppointmentStatusBadge(appt.status, t, appt.appointment_time);
                      return (
                        <article
                          key={appt.id}
                          className="space-y-2 rounded-2xl border border-slate-200/75 bg-white/60 p-3 dark:border-white/10 dark:bg-slate-950/55"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="flex items-center gap-1.5 text-sm leading-snug font-bold text-slate-900 dark:text-white">
                                <Clock className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                                <span>{formatDateTime(appt.appointment_time)}</span>
                              </p>
                              {appt.doctor?.full_name && (
                                <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-teal-700 dark:text-teal-300">
                                  <Stethoscope className="h-3 w-3 shrink-0" />
                                  <span>{appt.doctor.full_name}</span>
                                </p>
                              )}
                              {appt.complaint_or_note && (
                                <p className="mt-1 text-xs leading-normal text-slate-600 dark:text-slate-300">
                                  {appt.complaint_or_note}
                                </p>
                              )}
                            </div>
                            <span className={`shrink-0 rounded-lg px-2 py-0.5 text-[11px] font-semibold ${badge.className}`}>
                              {badge.label}
                            </span>
                          </div>
                          {appt.treatments?.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 border-t border-slate-200/75 pt-2 dark:border-white/10">
                              {appt.treatments.map((tr) => (
                                <span
                                  key={tr.id}
                                  className="inline-flex items-center gap-1 rounded-xl border border-sky-200/70 bg-sky-500/10 px-2 py-0.5 text-[11px] font-medium text-sky-700 dark:border-sky-400/20 dark:text-sky-300"
                                >
                                  <span>{tr.procedure_name}</span>
                                  <span>•</span>
                                  <span>{formatMoney(tr.price)}</span>
                                </span>
                              ))}
                            </div>
                          )}
                        </article>
                      );
                    })
                  )}
                </div>

                {pastAppointments.length > 0 && (
                  <div className="space-y-2 border-t border-slate-200/75 pt-3 dark:border-white/10">
                    <h4 className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                      {t('portalPastAppointments')} ({pastAppointments.length})
                    </h4>
                    {pastAppointments.map((appt) => {
                      const badge = getAppointmentStatusBadge(appt.status, t, appt.appointment_time);
                      return (
                        <article
                          key={appt.id}
                          className={`space-y-1.5 rounded-2xl border border-slate-200/75 bg-white/55 p-3 dark:border-white/10 dark:bg-slate-950/45 ${
                            appt.status === 'CANCELLED' ? 'opacity-65' : ''
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-xs leading-snug font-semibold text-slate-800 dark:text-slate-100">
                                {formatDateTime(appt.appointment_time)}
                              </p>
                              {appt.doctor?.full_name && (
                                <p className="mt-0.5 text-[10px] font-semibold text-teal-700 dark:text-teal-300">
                                  {appt.doctor.full_name}
                                </p>
                              )}
                            </div>
                            <span className={`shrink-0 rounded-lg px-2 py-0.5 text-[11px] font-semibold ${badge.className}`}>
                              {badge.label}
                            </span>
                          </div>
                          {appt.treatments?.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {appt.treatments.map((tr) => (
                                <span
                                  key={tr.id}
                                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200/80 bg-white/60 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:border-white/12 dark:bg-slate-950/60 dark:text-slate-200"
                                >
                                  <span>{tr.procedure_name}</span>
                                  <span>•</span>
                                  <span>{formatMoney(tr.price)}</span>
                                </span>
                              ))}
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            </ProfileAccordionSection>

            {/* Accordion 4: Services / Treatments History */}
            <ProfileAccordionSection
              title={t('portalProvidedServices')}
              subtitle={t('portalServicesTabSubtitle')}
              icon={<ClipboardList className="h-4.5 w-4.5" />}
              iconTone="slate"
              badge={String(treatments.length)}
              isOpen={openProfileSection === 'services'}
              onToggle={() => toggleProfileSection('services')}
            >
              {treatments.length === 0 ? (
                <p className="text-xs text-slate-600 dark:text-slate-300">{t('portalNoServices')}</p>
              ) : (
                <div className="divide-y divide-slate-200/80 dark:divide-white/10">
                  {treatments.map((tr) => (
                    <div key={tr.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                      <div className="min-w-0">
                        <p className="truncate text-sm leading-snug font-semibold text-slate-900 dark:text-white">
                          {tr.procedure_name}
                        </p>
                        <p className="mt-0.5 text-xs leading-normal text-slate-600 dark:text-slate-300">
                          {formatDateTime(tr.performed_at)}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-sm font-bold text-slate-900 dark:text-white">
                          {formatMoney(tr.price)}
                        </p>
                        <span
                          className={`mt-0.5 inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            tr.is_paid
                              ? 'bg-emerald-500/15 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300'
                              : 'bg-amber-500/15 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300'
                          }`}
                        >
                          {t(tr.is_paid ? 'portalPaidBadge' : 'portalUnpaidBadge')}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </ProfileAccordionSection>
          </div>
        )}

        {/* TAB 3: BALANCE & TOPUP */}
        {activeTab === 'balance' && patient && (
          <div className="space-y-3">
            <div className={`glass-card relative overflow-visible rounded-3xl p-5 ${Number(patient.balance_due || 0) < 0
              ? 'border-rose-300/60 bg-rose-500/10 dark:border-rose-400/20 dark:bg-rose-400/10'
              : 'border-emerald-300/60 bg-emerald-500/10 dark:border-emerald-400/20 dark:bg-emerald-400/10'
              }`}>
              <p className="text-xs font-medium text-slate-600 dark:text-slate-300">{t('currentBalance')}</p>
              <p className={`mt-1 text-2xl font-bold tracking-tight ${Number(patient.balance_due || 0) < 0
                ? 'text-rose-600 dark:text-rose-300'
                : 'text-emerald-600 dark:text-emerald-300'
                }`}>
                {formatBalance(patient.balance_due, language, t('currency'))}
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-200/90 pt-3 text-xs dark:border-slate-700/80">
                <div>
                  <p className="text-slate-600 dark:text-slate-300">{t('totalPaid')}</p>
                  <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-white">{formatMoney(patient.total_paid)}</p>
                </div>
                <div>
                  <p className="text-slate-600 dark:text-slate-300">{t('totalServices')}</p>
                  <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-white">{formatMoney(patient.total_cost)}</p>
                </div>
              </div>
              {Number(patient.unpaid_services_count || 0) > 0 && (
                <p className="mt-2.5 flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-300">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {t(
                      Number(patient.unpaid_services_count) === 1 ? 'unpaidService' : 'unpaidServices',
                      { count: patient.unpaid_services_count }
                    )}
                  </span>
                </p>
              )}
            </div>

            <form onSubmit={handleTopUp} className="glass-card space-y-3.5 rounded-3xl p-5">
              <div className="flex items-center gap-2">
                <Wallet className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  {t('portalTopUpTitle')}
                </h2>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {TOPUP_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setTopUpAmount(String(preset));
                      setTopUpError('');
                      setTopUpSuccess('');
                    }}
                    className={`rounded-xl border px-3 py-2 text-sm font-semibold transition ${Number(topUpAmount) === preset
                      ? 'border-emerald-500/80 bg-emerald-500/15 text-emerald-700 dark:border-emerald-400/40 dark:bg-emerald-400/20 dark:text-emerald-300'
                      : 'border-slate-200/80 bg-white/60 text-slate-700 hover:bg-white dark:border-white/14 dark:bg-slate-950/60 dark:text-slate-200 dark:hover:bg-white/10'
                      }`}
                  >
                    {formatMoney(preset)}
                  </button>
                ))}
              </div>

              <div>
                <label htmlFor="portal-topup-amount" className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {t('portalTopUpAmount')}
                </label>
                <input
                  id="portal-topup-amount"
                  type="number"
                  min="1000"
                  step="any"
                  value={topUpAmount}
                  onChange={(event) => setTopUpAmount(event.target.value)}
                  className="box-border block w-full min-w-0 max-w-full scroll-mt-24 scroll-mb-36 rounded-2xl border border-slate-200/80 bg-white/75 px-3 py-2.5 text-[16px] text-slate-900 outline-none transition focus:border-sky-500 focus:bg-white focus:ring-2 focus:ring-sky-500/30 dark:border-white/14 dark:bg-slate-950/60 dark:text-white dark:placeholder:text-slate-400 dark:focus:bg-slate-950/85"
                  required
                />
              </div>

              <div>
                <p className="mb-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {t('portalTopUpProvider')}
                </p>
                <div className="grid grid-cols-3 gap-2.5">
                  {TOPUP_PROVIDERS.map((provider) => {
                    const ProviderLogo = provider.Logo;
                    const ProviderIcon = provider.Icon;
                    const active = topUpProvider === provider.id;
                    const title = provider.label || t(provider.labelKey);
                    return (
                      <button
                        key={provider.id}
                        type="button"
                        onClick={() => setTopUpProvider(provider.id)}
                        aria-pressed={active}
                        aria-label={title}
                        className={`flex min-h-[80px] flex-col items-center justify-center gap-2 rounded-2xl border-2 p-3 text-center transition-all duration-200 sm:min-h-[86px] ${active
                          ? 'scale-[1.01] border-sky-500 bg-sky-500/12 text-sky-800 shadow-md shadow-sky-500/15 dark:border-sky-400 dark:bg-sky-400/18 dark:text-white'
                          : 'border-slate-200/80 bg-white/65 text-slate-700 hover:border-slate-300 hover:bg-white/90 dark:border-white/14 dark:bg-slate-950/60 dark:text-slate-200 dark:hover:border-white/25 dark:hover:bg-white/10'
                          }`}
                      >
                        {ProviderLogo ? (
                          <ProviderLogo className="mx-auto max-h-6 max-w-[84px] object-contain" />
                        ) : (
                          <>
                            <ProviderIcon className="h-6 w-6 shrink-0 text-sky-600 dark:text-sky-400" />
                            <span className="max-w-full truncate text-xs leading-tight font-semibold">
                              {title}
                            </span>
                          </>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {topUpError && (
                <p role="alert" className="text-xs text-rose-600 dark:text-rose-300">{topUpError}</p>
              )}
              {topUpCheckout?.paymentUrl && (
                <div className="space-y-2 rounded-2xl border border-sky-300/70 bg-sky-500/10 p-3 text-xs text-slate-700 dark:border-sky-400/25 dark:bg-sky-400/12 dark:text-slate-200">
                  <p className="font-medium text-sky-800 dark:text-sky-200">
                    {t('paymentPendingNotice')}
                  </p>
                  {topUpCheckout.orderId && (
                    <p className="text-slate-600 dark:text-slate-300">
                      {t('paymentOrderCode', { orderId: topUpCheckout.orderId })}
                    </p>
                  )}
                  <a
                    href={topUpCheckout.paymentUrl}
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
              {topUpSuccess && (
                <p role="status" className="flex items-center gap-2 rounded-2xl border border-emerald-300/60 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-700 dark:border-emerald-400/20 dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{topUpSuccess}</span>
                </p>
              )}

              <SaveActionButton
                type="submit"
                isLoading={isToppingUp}
                hasError={Boolean(topUpError)}
                label={t('portalTopUpSubmit')}
                loadingLabel={t('saving')}
                doneLabel={t('saved')}
                icon={<Wallet className="h-4 w-4" />}
                className="relative mt-1 flex min-h-[44px] w-full items-center justify-center gap-2 overflow-visible rounded-2xl bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-sky-600/20 hover:bg-sky-700 disabled:opacity-60 dark:bg-sky-500 dark:hover:bg-sky-600"
              />
            </form>

            <section ref={paymentHistoryRef} className="glass-card space-y-3 rounded-3xl p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[15px] leading-snug font-bold text-slate-900 dark:text-slate-100">
                  {t('paymentHistory')}
                </h3>
                {payments.length > 0 && (
                  <span className="rounded-full bg-white/70 px-2.5 py-0.5 text-xs font-semibold text-slate-700 dark:bg-white/10 dark:text-slate-200">
                    {payments.length}
                  </span>
                )}
              </div>
              {payments.length === 0 ? (
                <p className="text-sm text-slate-600 dark:text-slate-300">{t('noPaymentsYet')}</p>
              ) : (
                <div className="space-y-2.5">
                  {(showAllPayments ? payments : payments.slice(0, 3)).map((payment) => {
                    const item = getPaymentHistoryItemContent(payment, t);
                    return (
                      <div
                        key={payment.id}
                        className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-xs dark:border-white/15 dark:bg-slate-900/70"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-sm leading-snug font-semibold text-slate-900 dark:text-slate-100">
                            {item.title}
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-normal text-slate-600 dark:text-slate-300">
                            <span>{formatDateTime(payment.payment_date)}</span>
                            {item.statusLabel && (
                              <span
                                className={`rounded-md px-1.5 py-0.5 text-[12px] font-semibold ${item.status === 'PENDING'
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
                          className={`shrink-0 whitespace-nowrap text-sm font-bold ${item.status === 'PENDING'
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

                  {payments.length > 3 && (
                    <button
                      type="button"
                      onClick={() => setShowAllPayments((prev) => !prev)}
                      className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-sky-200/80 bg-sky-500/10 px-3 py-2 text-xs font-semibold text-sky-700 transition hover:bg-sky-500/18 active:scale-[0.99] dark:border-sky-400/20 dark:bg-sky-400/15 dark:text-sky-300 dark:hover:bg-sky-400/22"
                    >
                      <span>
                        {showAllPayments
                          ? t('showLessPayments')
                          : t('showAllPayments', { count: payments.length })}
                      </span>
                      <ChevronDown
                        className={`h-3.5 w-3.5 transition-transform duration-200 ${
                          showAllPayments ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                  )}
                </div>
              )}
            </section>
          </div>
        )}

        {/* TAB 4: FULL-SCREEN CHAT WITH DENTIST */}
        {activeTab === 'chat' && (
          <ChatPanel
            role="patient"
            t={t}
            locale={portalLocale}
            initData={initData}
            patientCacheId={telegramUserId || 'me'}
            dentistName={dentistDisplayName}
            dentistAvatar={dentistAvatar}
            dentistPhone={portalData?.clinic?.phone || ''}
            DoctorAvatar={DoctorAvatar}
            onCloseFullScreen={() => setActiveTab(lastNonChatTabRef.current || 'book')}
            onUnreadUpdated={(count, msgs) => {
              setUnreadChatCount(count);
              setUnreadChatMessages(msgs);
            }}
          />
        )}
      </main>

      <FloatingTabBar
        activeId={activeTab}
        onChange={handleSelectTab}
        items={[
          { id: 'book', label: t('portalTabBook'), icon: <Calendar className="h-6 w-6" /> },
          { id: 'chat', label: t('chat'), icon: <MessageCircle className="h-6 w-6" />, badge: unreadChatCount },
          { id: 'card', label: t('portalTabCard'), icon: <UserCircle className="h-6 w-6" /> },
          { id: 'balance', label: t('portalTabBalance'), icon: <Wallet className="h-6 w-6" /> },
        ]}
      />
    </div>
  );
}
