import React, { useEffect, useState } from 'react';
import { CheckCircle2, Clock } from 'lucide-react';
import { dentalApi } from '../api';
import SaveActionButton from './SaveActionButton';

const WEEKDAY_KEYS = [
  { id: 0, key: 'weekdayMon' },
  { id: 1, key: 'weekdayTue' },
  { id: 2, key: 'weekdayWed' },
  { id: 3, key: 'weekdayThu' },
  { id: 4, key: 'weekdayFri' },
  { id: 5, key: 'weekdaySat' },
  { id: 6, key: 'weekdaySun' },
];

const SLOT_STEPS = [15, 30, 45, 60];

const getInitialSchedule = (profile) => {
  const workStart = profile?.work_start_time || '09:00';
  const workEnd = profile?.work_end_time || '19:00';
  const breakStart = profile?.break_start_time ?? '13:00';
  const breakEnd = profile?.break_end_time ?? '14:00';
  const hasBreak = Boolean(breakStart && breakEnd);
  const workingDays = Array.isArray(profile?.working_days)
    ? profile.working_days.map(Number).filter((d) => d >= 0 && d <= 6)
    : [0, 1, 2, 3, 4, 5];
  const slotStep = SLOT_STEPS.includes(Number(profile?.slot_step_minutes))
    ? Number(profile.slot_step_minutes)
    : 30;

  return {
    work_start_time: workStart,
    work_end_time: workEnd,
    has_break: hasBreak,
    break_start_time: breakStart || '13:00',
    break_end_time: breakEnd || '14:00',
    working_days: workingDays,
    slot_step_minutes: slotStep,
  };
};

export default function WorkingHoursCard({ profile, onUpdated, t, embedded = false }) {
  const [draft, setDraft] = useState(() => getInitialSchedule(profile));
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!profile) return;
    const syncTimer = window.setTimeout(() => {
      setDraft(getInitialSchedule(profile));
    }, 0);
    return () => window.clearTimeout(syncTimer);
  }, [
    profile?.work_start_time,
    profile?.work_end_time,
    profile?.break_start_time,
    profile?.break_end_time,
    profile?.slot_step_minutes,
    profile?.working_days,
    profile,
  ]);

  const toggleDay = (dayId) => {
    setError('');
    setNotice('');
    setDraft((prev) => {
      const exists = prev.working_days.includes(dayId);
      const nextDays = exists
        ? prev.working_days.filter((d) => d !== dayId)
        : [...prev.working_days, dayId].sort((a, b) => a - b);
      return { ...prev, working_days: nextDays };
    });
  };

  const handleSave = async (event) => {
    event.preventDefault();
    setError('');
    setNotice('');
    setIsSaving(true);
    try {
      const payload = {
        work_start_time: draft.work_start_time,
        work_end_time: draft.work_end_time,
        break_start_time: draft.has_break ? draft.break_start_time : '',
        break_end_time: draft.has_break ? draft.break_end_time : '',
        working_days: draft.working_days,
        slot_step_minutes: draft.slot_step_minutes,
      };
      const response = await dentalApi.updateProfile(payload);
      if (response?.data) {
        onUpdated?.(response.data);
      }
      setNotice(t('scheduleSaved'));
    } catch (err) {
      const serverData = err?.response?.data;
      const firstError =
        serverData && typeof serverData === 'object'
          ? Object.values(serverData).flat().find(Boolean)
          : null;
      setError(typeof firstError === 'string' ? firstError : t('scheduleSaveFailed'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSave}
      className={embedded ? 'space-y-3.5' : 'glass-card mb-3 space-y-3.5 rounded-3xl p-4'}
    >
      {!embedded && (
        <div>
          <h3 className="flex items-center gap-1.5 text-[15px] font-bold text-slate-900 dark:text-white">
            <Clock className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
            <span>{t('workingHoursTitle')}</span>
          </h3>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
            {t('workingHoursSubtitle')}
          </p>
        </div>
      )}

      {notice && (
        <p role="status" className="flex items-center gap-2 rounded-2xl border border-emerald-300/60 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-700 dark:border-emerald-400/20 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-2xl border border-rose-200/70 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:border-rose-400/20 dark:text-rose-300">
          {error}
        </p>
      )}

      {/* Ish kunlari */}
      <div>
        <p className="mb-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
          {t('workingDaysLabel')}
        </p>
        <div className="grid grid-cols-7 gap-1.5">
          {WEEKDAY_KEYS.map(({ id, key }) => {
            const active = draft.working_days.includes(id);
            return (
              <button
                key={id}
                type="button"
                onClick={() => toggleDay(id)}
                disabled={isSaving}
                aria-pressed={active}
                className={`flex h-9 items-center justify-center rounded-xl border text-xs font-bold transition active:scale-95 ${
                  active
                    ? 'border-sky-500 bg-sky-600 text-white shadow-xs dark:border-sky-400 dark:bg-sky-500'
                    : 'border-slate-200/80 bg-white/60 text-slate-500 hover:bg-white dark:border-white/12 dark:bg-slate-900/60 dark:text-slate-400 dark:hover:bg-white/10'
                }`}
              >
                {t(key)}
              </button>
            );
          })}
        </div>
      </div>

      {/* Ish boshlanish va tugash soatlari */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="min-w-0">
          <label
            htmlFor="work-start-time"
            className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300"
          >
            {t('workStartLabel')}
          </label>
          <div className="min-w-0 overflow-hidden rounded-xl">
            <input
              id="work-start-time"
              type="time"
              value={draft.work_start_time}
              onChange={(e) => {
                setError('');
                setNotice('');
                setDraft((prev) => ({ ...prev, work_start_time: e.target.value }));
              }}
              disabled={isSaving}
              className="box-border block min-h-[40px] w-full min-w-0 max-w-full appearance-none rounded-xl border border-slate-200/90 bg-white px-2.5 py-1.5 text-[16px] text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/30 dark:border-white/15 dark:bg-slate-950/80 dark:text-white"
              required
            />
          </div>
        </div>
        <div className="min-w-0">
          <label
            htmlFor="work-end-time"
            className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300"
          >
            {t('workEndLabel')}
          </label>
          <div className="min-w-0 overflow-hidden rounded-xl">
            <input
              id="work-end-time"
              type="time"
              value={draft.work_end_time}
              onChange={(e) => {
                setError('');
                setNotice('');
                setDraft((prev) => ({ ...prev, work_end_time: e.target.value }));
              }}
              disabled={isSaving}
              className="box-border block min-h-[40px] w-full min-w-0 max-w-full appearance-none rounded-xl border border-slate-200/90 bg-white px-2.5 py-1.5 text-[16px] text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/30 dark:border-white/15 dark:bg-slate-950/80 dark:text-white"
              required
            />
          </div>
        </div>
      </div>

      {/* Tushlik tanaffusi */}
      <div className="min-w-0 overflow-hidden rounded-2xl border border-slate-200/80 bg-white/55 p-3 dark:border-white/12 dark:bg-slate-950/50">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            {t('breakTimeLabel')}
          </span>
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              checked={draft.has_break}
              onChange={(e) => {
                setError('');
                setNotice('');
                setDraft((prev) => ({ ...prev, has_break: e.target.checked }));
              }}
              disabled={isSaving}
              className="h-4 w-4 rounded accent-sky-600"
            />
            <span>{t('enableBreak')}</span>
          </label>
        </div>
        {draft.has_break && (
          <div className="mt-2.5 grid grid-cols-2 gap-2.5">
            <div className="min-w-0 overflow-hidden rounded-xl">
              <input
                type="time"
                aria-label={`${t('lunchBreakLabel')} — ${t('workStartLabel')}`}
                value={draft.break_start_time}
                onChange={(e) => {
                  setError('');
                  setNotice('');
                  setDraft((prev) => ({ ...prev, break_start_time: e.target.value }));
                }}
                disabled={isSaving}
                className="box-border block min-h-[40px] w-full min-w-0 max-w-full appearance-none rounded-xl border border-slate-200/90 bg-white px-2.5 py-1.5 text-[16px] text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/30 dark:border-white/15 dark:bg-slate-950/80 dark:text-white"
                required
              />
            </div>
            <div className="min-w-0 overflow-hidden rounded-xl">
              <input
                type="time"
                aria-label={`${t('lunchBreakLabel')} — ${t('workEndLabel')}`}
                value={draft.break_end_time}
                onChange={(e) => {
                  setError('');
                  setNotice('');
                  setDraft((prev) => ({ ...prev, break_end_time: e.target.value }));
                }}
                disabled={isSaving}
                className="box-border block min-h-[40px] w-full min-w-0 max-w-full appearance-none rounded-xl border border-slate-200/90 bg-white px-2.5 py-1.5 text-[16px] text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/30 dark:border-white/15 dark:bg-slate-950/80 dark:text-white"
                required
              />
            </div>
          </div>
        )}
      </div>

      {/* Qabul oralig'i */}
      <div>
        <p className="mb-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
          {t('slotIntervalLabel')}
        </p>
        <div className="grid grid-cols-4 gap-1.5">
          {SLOT_STEPS.map((minutes) => {
            const active = draft.slot_step_minutes === minutes;
            return (
              <button
                key={minutes}
                type="button"
                onClick={() => {
                  setError('');
                  setNotice('');
                  setDraft((prev) => ({ ...prev, slot_step_minutes: minutes }));
                }}
                disabled={isSaving}
                className={`rounded-xl border py-1.5 text-xs font-semibold transition active:scale-95 ${
                  active
                    ? 'border-sky-500 bg-sky-600 text-white shadow-xs dark:border-sky-400 dark:bg-sky-500'
                    : 'border-slate-200/80 bg-white/60 text-slate-700 hover:bg-white dark:border-white/12 dark:bg-slate-900/60 dark:text-slate-200 dark:hover:bg-white/10'
                }`}
              >
                {t('portalDurationMinutes', { minutes })}
              </button>
            );
          })}
        </div>
      </div>

      <SaveActionButton
        type="submit"
        isLoading={isSaving}
        hasError={Boolean(error)}
        label={t('save')}
        loadingLabel={t('saving')}
        doneLabel={t('saved')}
        className="relative flex min-h-[42px] w-full items-center justify-center gap-2 overflow-hidden rounded-2xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white shadow-sm shadow-sky-600/20 hover:bg-sky-700 disabled:opacity-60 dark:bg-sky-500 dark:hover:bg-sky-600"
      />
    </form>
  );
}
