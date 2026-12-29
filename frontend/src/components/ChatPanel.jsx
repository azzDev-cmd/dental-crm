import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronLeft,
  Clock,
  MessageCircle,
  Phone,
  Plus,
  RotateCw,
  Search,
  Send,
  X,
} from 'lucide-react';
import {
  API_BASE_URL,
  dentalApi,
  getCachedChatMessages,
  saveCachedChatMessages,
} from '../api';
import { getInitials } from '../utils/imageUtils';

const DoubleCheckIcon = ({ className = 'h-3.5 w-4' }) => (
  <svg
    viewBox="0 0 20 14"
    fill="none"
    aria-hidden="true"
    className={className}
  >
    <path
      d="M1.5 7.4L5.1 11L12.5 3"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M7.2 7.4L10.8 11L18.5 3"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const formatChatTime = (isoString, locale = 'uz-UZ') => {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const isSameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  const timeStr = date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  if (isSameDay) return timeStr;
  const dateStr = date.toLocaleDateString(locale, { day: '2-digit', month: '2-digit' });
  return `${dateStr} ${timeStr}`;
};

const getMaxRealId = (list) => {
  let maxId = 0;
  for (const item of list) {
    const num = Number(item?.id);
    if (Number.isFinite(num) && num > maxId) maxId = num;
  }
  return maxId;
};

const mergeMessages = (existing, incoming, { incremental = false, readUpToId = 0, myRole = 'patient' } = {}) => {
  const pendingOrFailed = existing.filter((m) => String(m.id || '').startsWith('temp-'));
  let base;
  if (incremental) {
    const byId = new Map();
    for (const m of existing) {
      if (!String(m.id || '').startsWith('temp-')) byId.set(Number(m.id), m);
    }
    for (const m of incoming) {
      byId.set(Number(m.id), m);
    }
    base = Array.from(byId.values()).sort((a, b) => Number(a.id) - Number(b.id));
  } else {
    base = [...incoming].sort((a, b) => Number(a.id) - Number(b.id));
  }

  if (readUpToId > 0) {
    base = base.map((m) =>
      m.sender_role === myRole && Number(m.id) <= readUpToId && !m.is_read
        ? { ...m, is_read: true }
        : m
    );
  }

  return [...base, ...pendingOrFailed];
};

export default function ChatPanel({
  role = 'patient', // 'patient' | 'dentist'
  t,
  locale = 'uz-UZ',
  // Patient-mode props
  initData = '',
  patientCacheId = 'me',
  dentistName = 'Dr. Azizbek',
  dentistAvatar = '',
  dentistPhone = '',
  DoctorAvatar,
  onCloseFullScreen,
  // Dentist-mode props
  threads = [],
  patients = [],
  initialPatient = null,
  onClearInitialPatient,
  onThreadsUpdated,
  onUnreadUpdated,
}) {
  const isDentist = role === 'dentist';
  const myRole = isDentist ? 'dentist' : 'patient';

  const [selectedPatient, setSelectedPatient] = useState(() =>
    isDentist ? initialPatient : null
  );

  const isConversationOpen = !isDentist || Boolean(selectedPatient?.id);
  const cacheKey = isDentist
    ? selectedPatient?.id
      ? `dentist:${selectedPatient.id}`
      : ''
    : `patient:${patientCacheId || 'me'}`;

  const [messages, setMessages] = useState(() =>
    cacheKey ? getCachedChatMessages(cacheKey) : []
  );
  const [hasLoadedOnce, setHasLoadedOnce] = useState(() =>
    cacheKey ? getCachedChatMessages(cacheKey).length > 0 : false
  );
  const [draft, setDraft] = useState('');
  const [showNewChatPicker, setShowNewChatPicker] = useState(false);
  const [patientQuery, setPatientQuery] = useState('');
  const [showCallMenu, setShowCallMenu] = useState(false);
  const callMenuRef = useRef(null);

  useEffect(() => {
    if (!showCallMenu) return undefined;
    const handleOutside = (event) => {
      if (!callMenuRef.current?.contains(event.target)) {
        setShowCallMenu(false);
      }
    };
    const handleKey = (event) => {
      if (event.key === 'Escape') setShowCallMenu(false);
    };
    document.addEventListener('pointerdown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('pointerdown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [showCallMenu]);

  const messagesEndRef = useRef(null);
  const scrollContainerRef = useRef(null);
  const inputRef = useRef(null);
  const inFlightRef = useRef(false);
  const fullSyncDoneRef = useRef(false);
  const lastActivityRef = useRef(Date.now());
  const messagesRef = useRef(messages);
  const prevCountRef = useRef(messages.length);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  // Sync external patient jump (from Notification bell)
  useEffect(() => {
    if (isDentist && initialPatient?.id) {
      setSelectedPatient(initialPatient);
      setShowNewChatPicker(false);
      onClearInitialPatient?.();
    }
  }, [initialPatient, isDentist, onClearInitialPatient]);

  // Load cached messages instantaneously whenever active conversation changes
  useEffect(() => {
    if (!cacheKey) {
      setMessages([]);
      setHasLoadedOnce(false);
      fullSyncDoneRef.current = false;
      prevCountRef.current = 0;
      return;
    }
    const cached = getCachedChatMessages(cacheKey);
    setMessages(cached);
    setHasLoadedOnce(cached.length > 0);
    fullSyncDoneRef.current = false;
    prevCountRef.current = cached.length;
    requestAnimationFrame(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: 'auto', block: 'end' });
    });
  }, [cacheKey]);

  const scrollToBottom = useCallback((smooth = true) => {
    requestAnimationFrame(() => {
      messagesEndRef.current?.scrollIntoView({
        behavior: smooth ? 'smooth' : 'auto',
        block: 'end',
      });
    });
  }, []);

  const syncMessages = useCallback(
    async ({ forceFull = false } = {}) => {
      if (!isConversationOpen || !cacheKey) return;
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      try {
        const lastRealId = fullSyncDoneRef.current && !forceFull
          ? getMaxRealId(messagesRef.current)
          : 0;
        const useIncremental = fullSyncDoneRef.current && !forceFull && lastRealId > 0;
        const hasUnreadOwnMessage = messagesRef.current.some(
          (m) => m.sender_role === myRole && !m.is_read && !String(m.id || '').startsWith('temp-')
        );

        const response = isDentist
          ? await dentalApi.getChatMessages(selectedPatient.id, {
              markRead: true,
              afterId: useIncremental ? lastRealId : null,
              checkRead: useIncremental && hasUnreadOwnMessage,
            })
          : await dentalApi.getPortalChatMessages(initData, {
              markRead: true,
              afterId: useIncremental ? lastRealId : null,
              checkRead: useIncremental && hasUnreadOwnMessage,
            });

        const payload = response?.data || {};
        const incoming = Array.isArray(payload.messages) ? payload.messages : [];
        const isInc = Boolean(payload.incremental);
        const readUpToId = Number(payload.read_up_to_id || 0);

        if (incoming.length > 0) {
          lastActivityRef.current = Date.now();
        }

        fullSyncDoneRef.current = true;
        setHasLoadedOnce(true);

        setMessages((prev) => {
          const next = mergeMessages(prev, incoming, {
            incremental: isInc,
            readUpToId,
            myRole,
          });
          if (!isInc || incoming.length > 0 || readUpToId > 0) {
            saveCachedChatMessages(cacheKey, next);
          }
          return next;
        });

        if (isDentist) {
          if (!isInc || incoming.length > 0) {
            onThreadsUpdated?.();
          }
        } else {
          onUnreadUpdated?.(0, []);
        }
      } catch {
        // Silent retry on next 1.5s tick — never flash ugly raw errors over the chat
      } finally {
        inFlightRef.current = false;
      }
    },
    [
      cacheKey,
      initData,
      isConversationOpen,
      isDentist,
      myRole,
      onThreadsUpdated,
      onUnreadUpdated,
      selectedPatient?.id,
    ]
  );

  // Adaptive turbo real-time polling: 650ms while actively chatting, 2200ms when idle
  useEffect(() => {
    if (!isConversationOpen || !cacheKey) return undefined;
    lastActivityRef.current = Date.now();
    syncMessages({ forceFull: true });

    let cancelled = false;
    let timerId = 0;
    const scheduleNext = () => {
      if (cancelled) return;
      const isActiveBurst = Date.now() - lastActivityRef.current < 35000;
      const delay = isActiveBurst ? 650 : 2200;
      timerId = window.setTimeout(async () => {
        if (document.visibilityState === 'visible') {
          await syncMessages({ forceFull: false });
        }
        scheduleNext();
      }, delay);
    };
    scheduleNext();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        lastActivityRef.current = Date.now();
        syncMessages({ forceFull: false });
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleVisibility);

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleVisibility);
    };
  }, [cacheKey, isConversationOpen, syncMessages]);

  // Smooth auto-scroll whenever message count grows
  useEffect(() => {
    if (messages.length > prevCountRef.current) {
      scrollToBottom(prevCountRef.current > 0);
    }
    prevCountRef.current = messages.length;
  }, [messages.length, scrollToBottom]);

  // Lock body scroll while full-screen chat is mounted
  useEffect(() => {
    if (!isConversationOpen || typeof document === 'undefined') return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isConversationOpen]);

  const dispatchMessage = useCallback(
    async (tempId, textToSend) => {
      try {
        const response = isDentist
          ? await dentalApi.sendChatMessage(selectedPatient.id, textToSend)
          : await dentalApi.sendPortalChatMessage(textToSend, initData);
        const created = response?.data;
        if (created?.id) {
          setMessages((prev) => {
            const withoutTemp = prev.filter((m) => m.id !== tempId);
            const alreadyPresent = withoutTemp.some((m) => Number(m.id) === Number(created.id));
            const next = alreadyPresent
              ? withoutTemp
              : [...withoutTemp, created].sort((a, b) => {
                  const aTemp = String(a.id).startsWith('temp-');
                  const bTemp = String(b.id).startsWith('temp-');
                  if (aTemp !== bTemp) return aTemp ? 1 : -1;
                  return Number(a.id) - Number(b.id);
                });
            saveCachedChatMessages(cacheKey, next);
            return next;
          });
          if (isDentist) {
            onThreadsUpdated?.();
          } else {
            onUnreadUpdated?.(0, []);
          }
        }
      } catch {
        setMessages((prev) =>
          prev.map((m) => (m.id === tempId ? { ...m, pending: false, failed: true } : m))
        );
      }
    },
    [cacheKey, initData, isDentist, onThreadsUpdated, onUnreadUpdated, selectedPatient?.id]
  );

  // Instant 0ms SMS-like optimistic send
  const handleSend = (event) => {
    event?.preventDefault?.();
    const cleanText = draft.trim();
    if (!cleanText) return;
    if (isDentist && !selectedPatient?.id) return;

    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const optimisticMsg = {
      id: tempId,
      sender_role: myRole,
      text: cleanText,
      is_read: false,
      created_at: new Date().toISOString(),
      pending: true,
      failed: false,
    };

    setDraft('');
    lastActivityRef.current = Date.now();
    setMessages((prev) => [...prev, optimisticMsg]);
    scrollToBottom(true);
    try {
      window.Telegram?.WebApp?.HapticFeedback?.impactOccurred?.('light');
    } catch {
      // ignore haptic errors
    }
    inputRef.current?.focus();
    void dispatchMessage(tempId, cleanText);
  };

  const handleRetryFailed = (msg) => {
    setMessages((prev) =>
      prev.map((m) => (m.id === msg.id ? { ...m, pending: true, failed: false } : m))
    );
    void dispatchMessage(msg.id, msg.text);
  };

  const filteredPatients = useMemo(() => {
    const q = patientQuery.trim().toLowerCase();
    const list = Array.isArray(patients) ? patients : [];
    if (!q) return list.slice(0, 20);
    return list
      .filter((p) => {
        const name = `${p.first_name || ''} ${p.last_name || ''} ${p.full_name || ''}`.toLowerCase();
        const phone = String(p.phone || '').toLowerCase();
        return name.includes(q) || phone.includes(q);
      })
      .slice(0, 20);
  }, [patientQuery, patients]);

  // DENTIST THREAD LIST VIEW (inside normal tab layout)
  if (isDentist && !selectedPatient) {
    return (
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="min-w-0">
            <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
              {t('chatTitle')}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setShowNewChatPicker((prev) => !prev)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-sky-200/80 bg-white/88 px-3 py-1.5 text-xs font-semibold text-sky-700 shadow-xs transition hover:bg-white active:scale-95 dark:border-sky-400/25 dark:bg-[#0d232e]/90 dark:text-sky-300"
          >
            {showNewChatPicker ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            <span>{showNewChatPicker ? t('cancel') : t('chatNewConversation')}</span>
          </button>
        </div>

        {showNewChatPicker && (
          <div className="glass-card space-y-2.5 rounded-3xl p-3.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sky-600 dark:text-sky-400" />
              <input
                type="text"
                value={patientQuery}
                onChange={(e) => setPatientQuery(e.target.value)}
                placeholder={t('chatSearchPatients')}
                className="w-full rounded-2xl border border-white/90 bg-white/85 py-2 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-sky-500 dark:border-teal-300/15 dark:bg-[#0b1f29]/80 dark:text-white"
              />
            </div>
            <div className="max-h-56 space-y-1 overflow-y-auto">
              {filteredPatients.map((p) => {
                const name = p.full_name || `${p.first_name || ''} ${p.last_name || ''}`.trim() || t('patient');
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setSelectedPatient({ id: p.id, full_name: name, phone: p.phone || '' });
                      setShowNewChatPicker(false);
                      setPatientQuery('');
                    }}
                    className="flex w-full items-center gap-2.5 rounded-2xl px-2.5 py-2 text-left transition hover:bg-sky-50/90 dark:hover:bg-white/8"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sky-500/15 text-xs font-bold text-sky-700 dark:bg-sky-400/20 dark:text-sky-300">
                      {getInitials(name)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{name}</p>
                      {p.phone && (
                        <p className="truncate text-xs text-slate-500 dark:text-slate-400">{p.phone}</p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {threads.length === 0 ? (
          <div className="glass-card flex flex-col items-center justify-center rounded-3xl px-6 py-12 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-sky-500/12 text-sky-600 dark:bg-sky-400/16 dark:text-sky-300">
              <MessageCircle className="h-6 w-6" />
            </div>
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
              {t('chatNoThreads')}
            </p>
            <p className="mt-1 max-w-[260px] text-xs text-slate-500 dark:text-slate-400">
              {t('chatNoThreadsHint')}
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {threads.map((thread) => (
              <button
                key={thread.patient_id}
                type="button"
                onClick={() =>
                  setSelectedPatient({
                    id: thread.patient_id,
                    full_name: thread.patient_name,
                    phone: thread.patient_phone || '',
                  })
                }
                className="glass-card flex w-full items-center gap-3 rounded-3xl p-3.5 text-left transition hover:border-sky-300/80 active:scale-[0.99] dark:hover:border-sky-400/30"
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-sky-500/15 text-sm font-bold text-sky-700 dark:bg-sky-400/20 dark:text-sky-300">
                  {getInitials(thread.patient_name)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-[15px] font-bold text-slate-900 dark:text-white">
                      {thread.patient_name}
                    </p>
                    <span className="shrink-0 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {formatChatTime(thread.last_message_at, locale)}
                    </span>
                  </div>
                  <div className="mt-0.5 flex items-center justify-between gap-2">
                    <p className="truncate text-xs text-slate-600 dark:text-slate-300">
                      {thread.last_message_text}
                    </p>
                    {thread.unread_count > 0 && (
                      <span className="inline-flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-full bg-linear-to-r from-teal-500 to-cyan-600 px-1.5 text-[11px] font-bold text-white shadow-xs">
                        {thread.unread_count}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>
    );
  }

  // FULL-SCREEN NATIVE CHAT VIEW (Both Patient & Dentist)
  const peerName = isDentist ? selectedPatient?.full_name || t('patient') : dentistName;
  const peerPhone = isDentist ? selectedPatient?.phone || '' : dentistPhone || '';
  const peerSub = isDentist ? peerPhone : t('chatOnlineHint');
  const cleanPhoneDigits = (() => {
    const raw = String(peerPhone || '').trim();
    if (!raw) return '';
    return raw.replace(/[^\d+]/g, '');
  })();
  const cleanTelHref = cleanPhoneDigits ? `tel:${cleanPhoneDigits}` : '';

  const handleCarrierCall = () => {
    if (!cleanPhoneDigits) return;
    try {
      window.Telegram?.WebApp?.HapticFeedback?.impactOccurred?.('medium');
    } catch {
      // ignore haptic errors
    }

    const tg = window.Telegram?.WebApp;
    const isIOS = /iPad|iPhone|iPod/i.test(navigator.userAgent || '');

    // iOS Telegram/iMe WKWebView blocks tel: inside the webview; bridge via HTTPS in Safari
    if (isIOS && typeof tg?.openLink === 'function') {
      try {
        tg.openLink(`${API_BASE_URL}/call/?phone=${encodeURIComponent(cleanPhoneDigits)}`);
        window.setTimeout(() => setShowCallMenu(false), 180);
        return;
      } catch {
        // fall through to direct tel:
      }
    }

    window.location.href = cleanTelHref;
    window.setTimeout(() => setShowCallMenu(false), 220);
  };

  const handleTelegramCall = () => {
    const digitsOnly = cleanPhoneDigits.replace(/\D/g, '');
    if (!digitsOnly) return;
    const tgUrl = `https://t.me/+${digitsOnly}`;
    const tg = window.Telegram?.WebApp;
    if (typeof tg?.openTelegramLink === 'function') {
      try {
        tg.openTelegramLink(tgUrl);
        setShowCallMenu(false);
        return;
      } catch {
        // fallback below
      }
    }
    window.open(tgUrl, '_blank', 'noopener,noreferrer');
    setShowCallMenu(false);
  };

  const handleBack = () => {
    setShowCallMenu(false);
    if (isDentist) {
      setSelectedPatient(null);
    } else {
      onCloseFullScreen?.();
    }
  };

  const fullScreenChat = (
    <div
      data-no-ptr="true"
      className="app-shell fixed inset-0 z-[60] flex h-dvh w-full flex-col overflow-hidden text-slate-900 dark:text-slate-100"
    >
      {/* Full-Screen Chat Header */}
      <header className="liquid-glass-bar relative z-20 shrink-0 border-b border-white/60 dark:border-white/10">
        <div className="mx-auto flex w-full max-w-md items-center gap-2.5 px-3 pb-2.5 pt-[var(--tg-header-pad)]">
          <button
            type="button"
            onClick={handleBack}
            aria-label={t('chatBack')}
            className="liquid-glass-btn flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-700 transition active:scale-95 dark:text-slate-200"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>

          {!isDentist && DoctorAvatar ? (
            <DoctorAvatar
              name={dentistName}
              avatar={dentistAvatar}
              showSantaHat={false}
              className="h-10 w-10 border-2 border-white/95 bg-sky-500/15 text-xs text-sky-700 shadow-xs dark:border-teal-300/20 dark:bg-sky-400/20 dark:text-sky-300"
            />
          ) : (
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sky-500/15 text-xs font-bold text-sky-700 dark:bg-sky-400/20 dark:text-sky-300">
              {getInitials(peerName)}
            </span>
          )}

          <div className="min-w-0 flex-1">
            <h2 className="truncate text-[15px] font-bold leading-tight text-slate-900 dark:text-white">
              {peerName}
            </h2>
            {peerSub && (
              <p className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-slate-500 dark:text-slate-400">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
                <span className="truncate">{peerSub}</span>
              </p>
            )}
          </div>

          {cleanTelHref && (
            <div ref={callMenuRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => setShowCallMenu((prev) => !prev)}
                aria-haspopup="menu"
                aria-expanded={showCallMenu}
                aria-label={t('callViaCarrier')}
                title={t('callViaCarrier')}
                className={`flex h-9 w-9 items-center justify-center rounded-full transition-all active:scale-95 ${
                  showCallMenu
                    ? 'border border-sky-400/75 bg-sky-500/16 text-sky-700 backdrop-blur-xl dark:border-sky-400/45 dark:bg-sky-400/20 dark:text-sky-300'
                    : 'liquid-glass-btn text-sky-600 hover:text-sky-700 dark:text-sky-300'
                }`}
              >
                <Phone className="h-[17px] w-[17px]" strokeWidth={2} />
              </button>

              {showCallMenu && (
                <div
                  role="menu"
                  className="glass-popover absolute right-0 top-full z-50 mt-2 w-60 space-y-1 overflow-hidden rounded-2xl p-1.5"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleCarrierCall}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-sky-50/90 active:scale-[0.99] dark:hover:bg-white/10"
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:bg-emerald-400/20 dark:text-emerald-300">
                      <Phone className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        {t('callViaCarrier')}
                      </p>
                      <p className="mt-0.5 truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        {peerPhone}
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleTelegramCall}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left transition-colors hover:bg-sky-50/90 active:scale-[0.99] dark:hover:bg-white/10"
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sky-500/15 text-sky-600 dark:bg-sky-400/20 dark:text-sky-300">
                      <Send className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        {t('callViaTelegram')}
                      </p>
                    </div>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </header>

      {/* Full-Height Messages Stream */}
      <div
        ref={scrollContainerRef}
        className="mx-auto flex w-full max-w-md flex-1 flex-col gap-2 overflow-y-auto px-3.5 py-3"
      >
        {messages.length === 0 && hasLoadedOnce ? (
          <div className="flex flex-1 flex-col items-center justify-center px-6 py-10 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-sky-500/12 text-sky-600 dark:bg-sky-400/16 dark:text-sky-300">
              <MessageCircle className="h-6 w-6" />
            </div>
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              {t('chatNoMessages')}
            </p>
            <p className="mt-1 max-w-[240px] text-xs text-slate-500 dark:text-slate-400">
              {isDentist ? t('chatDentistStartHint') : t('chatStartHint')}
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isMine = msg.sender_role === myRole;
            return (
              <div
                key={msg.id}
                className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[82%] rounded-2xl pl-3.5 pr-2.5 pt-2 pb-1.5 shadow-xs ${
                    isMine
                      ? 'rounded-br-md bg-linear-to-br from-teal-500 via-teal-600 to-cyan-600 text-white shadow-teal-600/20 dark:from-sky-500 dark:via-teal-500 dark:to-cyan-600'
                      : 'liquid-glass-bubble rounded-bl-md text-slate-800 dark:text-slate-100'
                  } ${msg.pending ? 'opacity-90' : ''}`}
                >
                  <p className="whitespace-pre-wrap break-words pr-1 text-[15px] leading-snug">
                    {msg.text}
                  </p>
                  <div
                    className={`mt-1 -mr-0.5 flex items-center justify-end gap-1 text-[10px] leading-none tabular-nums ${
                      isMine ? 'text-white/85' : 'text-slate-400 dark:text-slate-400'
                    }`}
                  >
                    <span>{formatChatTime(msg.created_at, locale)}</span>
                    {isMine &&
                      (msg.failed ? (
                        <button
                          type="button"
                          onClick={() => handleRetryFailed(msg)}
                          className="ml-0.5 inline-flex items-center gap-0.5 rounded-full bg-rose-500/90 px-1.5 py-0.5 text-[10px] font-semibold text-white"
                        >
                          <RotateCw className="h-2.5 w-2.5" />
                        </button>
                      ) : msg.pending ? (
                        <Clock className="h-3 w-3 shrink-0 text-white/80" />
                      ) : msg.is_read ? (
                        <DoubleCheckIcon className="h-3.5 w-4 shrink-0 text-white" />
                      ) : (
                        <Check className="h-3.5 w-3.5 shrink-0 text-white/85" strokeWidth={2.2} />
                      ))}
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Pinned Bottom SMS Composer */}
      <div className="liquid-glass-bar shrink-0 border-t border-white/60 px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] dark:border-white/10">
        <form
          onSubmit={handleSend}
          className="mx-auto flex w-full max-w-md items-center gap-2"
        >
          <input
            ref={inputRef}
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={t('chatTypeMessage')}
            maxLength={2000}
            className="min-w-0 flex-1 rounded-full border border-white/95 bg-white/95 px-4 py-2.5 text-[15px] text-slate-900 shadow-xs outline-none transition focus:border-sky-500 dark:border-teal-300/18 dark:bg-[#0d232e] dark:text-white dark:focus:border-sky-400"
          />
          <button
            type="submit"
            disabled={!draft.trim()}
            aria-label={t('chatSend')}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-linear-to-br from-teal-500 via-teal-600 to-cyan-600 text-white shadow-md shadow-teal-600/25 transition hover:from-teal-600 hover:to-cyan-700 active:scale-95 disabled:opacity-40 dark:from-sky-500 dark:via-teal-500 dark:to-cyan-600"
          >
            <Send className="h-4.5 w-4.5" />
          </button>
        </form>
      </div>
    </div>
  );

  return typeof document !== 'undefined'
    ? createPortal(fullScreenChat, document.body)
    : fullScreenChat;
}
