import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCheck,
  ChevronLeft,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  Send,
  X,
} from 'lucide-react';
import { dentalApi } from '../api';
import { getInitials } from '../utils/imageUtils';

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

export default function ChatPanel({
  role = 'patient', // 'patient' | 'dentist'
  t,
  locale = 'uz-UZ',
  // Patient-mode props
  initData = '',
  dentistName = 'Dr. Azizbek',
  dentistAvatar = '',
  DoctorAvatar,
  // Dentist-mode props
  threads = [],
  patients = [],
  initialPatient = null,
  onClearInitialPatient,
  onThreadsUpdated,
  onUnreadUpdated,
}) {
  const isDentist = role === 'dentist';
  const [selectedPatient, setSelectedPatient] = useState(() =>
    isDentist ? initialPatient : null
  );
  const [messages, setMessages] = useState([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [showNewChatPicker, setShowNewChatPicker] = useState(false);
  const [patientQuery, setPatientQuery] = useState('');
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);
  const lastMessageCountRef = useRef(0);

  // Sync external patient jump (e.g., from Notification bell or Patient Card)
  useEffect(() => {
    if (isDentist && initialPatient?.id) {
      setSelectedPatient(initialPatient);
      setShowNewChatPicker(false);
      onClearInitialPatient?.();
    }
  }, [initialPatient, isDentist, onClearInitialPatient]);

  const scrollToBottom = useCallback((smooth = true) => {
    requestAnimationFrame(() => {
      messagesEndRef.current?.scrollIntoView({
        behavior: smooth ? 'smooth' : 'auto',
        block: 'end',
      });
    });
  }, []);

  const fetchMessages = useCallback(
    async ({ silent = false } = {}) => {
      if (isDentist && !selectedPatient?.id) return;
      if (!silent) setLoadingMessages(true);
      try {
        if (isDentist) {
          const response = await dentalApi.getChatMessages(selectedPatient.id, { markRead: true });
          const nextList = Array.isArray(response.data?.messages) ? response.data.messages : [];
          setMessages(nextList);
          setError('');
          onThreadsUpdated?.();
        } else {
          const response = await dentalApi.getPortalChatMessages(initData, { markRead: true });
          const nextList = Array.isArray(response.data?.messages) ? response.data.messages : [];
          setMessages(nextList);
          setError('');
          onUnreadUpdated?.(0, []);
        }
      } catch (err) {
        if (!silent) {
          setError(err?.response?.data?.error || t('errorOccurred'));
        }
      } finally {
        if (!silent) setLoadingMessages(false);
      }
    },
    [initData, isDentist, onThreadsUpdated, onUnreadUpdated, selectedPatient?.id, t]
  );

  // Initial load + 6-second polling while active conversation is visible
  useEffect(() => {
    if (isDentist && !selectedPatient?.id) {
      setMessages([]);
      lastMessageCountRef.current = 0;
      return undefined;
    }
    fetchMessages({ silent: false });
    const intervalId = window.setInterval(() => {
      fetchMessages({ silent: true });
    }, 6000);
    return () => window.clearInterval(intervalId);
  }, [fetchMessages, isDentist, selectedPatient?.id]);

  // Auto-scroll when new messages arrive
  useEffect(() => {
    if (messages.length > lastMessageCountRef.current) {
      scrollToBottom(lastMessageCountRef.current > 0);
    }
    lastMessageCountRef.current = messages.length;
  }, [messages.length, scrollToBottom]);

  const handleSend = async (event) => {
    event?.preventDefault?.();
    const cleanText = draft.trim();
    if (!cleanText || sending) return;
    if (isDentist && !selectedPatient?.id) return;

    setSending(true);
    setError('');
    try {
      const response = isDentist
        ? await dentalApi.sendChatMessage(selectedPatient.id, cleanText)
        : await dentalApi.sendPortalChatMessage(cleanText, initData);
      const created = response.data;
      setDraft('');
      if (created?.id) {
        setMessages((prev) => [...prev, created]);
      } else {
        await fetchMessages({ silent: true });
      }
      if (isDentist) {
        onThreadsUpdated?.();
      } else {
        onUnreadUpdated?.(0, []);
      }
      scrollToBottom(true);
      inputRef.current?.focus();
    } catch (err) {
      setError(err?.response?.data?.error || t('errorOccurred'));
    } finally {
      setSending(false);
    }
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

  // DENTIST THREAD LIST VIEW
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

  // ACTIVE CONVERSATION VIEW (Both Patient & Dentist)
  const peerName = isDentist ? selectedPatient?.full_name || t('patient') : dentistName;
  const peerSub = isDentist ? selectedPatient?.phone || '' : t('chatOnlineHint');

  return (
    <section className="glass-card flex flex-col overflow-hidden rounded-3xl">
      {/* Conversation Header */}
      <div className="flex items-center gap-2.5 border-b border-teal-100/75 px-3.5 py-3 dark:border-teal-300/12">
        {isDentist && (
          <button
            type="button"
            onClick={() => setSelectedPatient(null)}
            aria-label={t('chatBack')}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/90 bg-white/85 text-slate-700 shadow-2xs transition hover:bg-white active:scale-95 dark:border-teal-300/15 dark:bg-[#0d232e]/85 dark:text-slate-200"
          >
            <ChevronLeft className="h-4.5 w-4.5" />
          </button>
        )}

        {!isDentist && DoctorAvatar ? (
          <DoctorAvatar
            name={dentistName}
            avatar={dentistAvatar}
            showSantaHat={false}
            className="h-10 w-10 border-2 border-white/90 bg-sky-500/15 text-xs text-sky-700 shadow-xs dark:border-teal-300/20 dark:bg-sky-400/20 dark:text-sky-300"
          />
        ) : (
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sky-500/15 text-xs font-bold text-sky-700 dark:bg-sky-400/20 dark:text-sky-300">
            {getInitials(peerName)}
          </span>
        )}

        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[15px] font-bold leading-tight text-slate-900 dark:text-white">
            {peerName}
          </h3>
          {peerSub && (
            <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
              {peerSub}
            </p>
          )}
        </div>
      </div>

      {/* Messages Stream */}
      <div className="flex min-h-[320px] max-h-[54dvh] flex-col gap-2 overflow-y-auto px-3.5 py-3.5">
        {loadingMessages && messages.length === 0 ? (
          <div className="flex flex-1 items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <RefreshCw className="h-4 w-4 animate-spin text-sky-600 dark:text-sky-400" />
            <span>{t('loading')}</span>
          </div>
        ) : messages.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center px-4 py-8 text-center">
            <div className="mb-2.5 flex h-11 w-11 items-center justify-center rounded-full bg-sky-500/12 text-sky-600 dark:bg-sky-400/16 dark:text-sky-300">
              <MessageCircle className="h-5 w-5" />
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
            const isMine = isDentist
              ? msg.sender_role === 'dentist'
              : msg.sender_role === 'patient';
            return (
              <div
                key={msg.id}
                className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[82%] rounded-2xl px-3.5 py-2 shadow-2xs ${
                    isMine
                      ? 'rounded-br-md bg-linear-to-br from-teal-500 via-teal-600 to-cyan-600 text-white shadow-teal-600/20 dark:from-sky-500 dark:via-teal-500 dark:to-cyan-600'
                      : 'rounded-bl-md border border-white/90 bg-white/92 text-slate-800 dark:border-teal-300/14 dark:bg-[#0e2633] dark:text-slate-100'
                  }`}
                >
                  <p className="whitespace-pre-wrap break-words text-[14px] leading-snug">
                    {msg.text}
                  </p>
                  <div
                    className={`mt-1 flex items-center justify-end gap-1 text-[10px] ${
                      isMine ? 'text-white/80' : 'text-slate-400 dark:text-slate-400'
                    }`}
                  >
                    <span>{formatChatTime(msg.created_at, locale)}</span>
                    {isMine &&
                      (msg.is_read ? (
                        <CheckCheck className="h-3 w-3 text-white" />
                      ) : (
                        <Check className="h-3 w-3 text-white/75" />
                      ))}
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      {error && (
        <p className="px-3.5 pb-1 text-xs font-medium text-rose-600 dark:text-rose-400">
          {error}
        </p>
      )}

      {/* Composer */}
      <form
        onSubmit={handleSend}
        className="flex items-center gap-2 border-t border-teal-100/75 bg-white/55 p-2.5 dark:border-teal-300/12 dark:bg-[#071822]/75"
      >
        <input
          ref={inputRef}
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={t('chatTypeMessage')}
          disabled={sending}
          maxLength={2000}
          className="min-w-0 flex-1 rounded-full border border-white/90 bg-white/92 px-4 py-2 text-[15px] text-slate-900 shadow-2xs outline-none transition focus:border-sky-500 dark:border-teal-300/16 dark:bg-[#0d232e] dark:text-white dark:focus:border-sky-400"
        />
        <button
          type="submit"
          disabled={sending || !draft.trim()}
          aria-label={t('chatSend')}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-linear-to-br from-teal-500 via-teal-600 to-cyan-600 text-white shadow-md shadow-teal-600/25 transition hover:from-teal-600 hover:to-cyan-700 active:scale-95 disabled:opacity-45 dark:from-sky-500 dark:via-teal-500 dark:to-cyan-600"
        >
          {sending ? (
            <RefreshCw className="h-4 w-4 animate-spin" />
          ) : (
            <Send className="h-4 w-4" />
          )}
        </button>
      </form>
    </section>
  );
}
