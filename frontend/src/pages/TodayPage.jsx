import React from 'react';
import {
  AlertCircle,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { getCachedDashboard } from '../api';
import {
  WEEKDAY_SHORT_LABELS,
  formatDate,
  getLocalDateString,
  getWeekDaysForDate,
} from '../utils/appHelpers';

export default function TodayPage({
  language,
  locale,
  t,
  selectedDate,
  setSelectedDate,
  datePickerRef,
  todayData,
  stats,
  formatMoney,
  overdueAppointments,
  overdueSectionRef,
  showOverdueAppointments,
  setShowOverdueAppointments,
  clinicMembers,
  staffRole,
  selectedDoctorFilter,
  setSelectedDoctorFilter,
  activeTodayAppointments,
  cancelledTodayAppointments,
  cancelledTodayRef,
  showCancelledToday,
  setShowCancelledToday,
  renderTodayAppointmentCard,
}) {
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

  const activeDoctors = clinicMembers.filter(
    (m) => m.is_active !== false && m.role !== 'RECEPTIONIST'
  );

  return (
    <>
      <div className="space-y-2.5">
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

      {stats && (
        <div className="grid grid-cols-2 gap-3">
          <div className="glass-card rounded-3xl p-3.5">
            <span className="text-xs text-slate-600 dark:text-slate-300">
              {selectedDate === todayIso ? t('todayAppointments') : t('appointmentCount')}
            </span>
            <p className="mt-0.5 text-xl font-bold text-slate-900 dark:text-white">{stats.today?.total_appointments || 0}</p>
          </div>
          <div className="glass-card rounded-3xl p-3.5">
            <span className="text-xs text-slate-600 dark:text-slate-300">
              {selectedDate === todayIso ? t('todayRevenue') : t('dailyRevenue')}
            </span>
            <p className="mt-0.5 text-xl font-bold text-emerald-600 dark:text-emerald-400">
              {formatMoney(stats.today?.income)}
            </p>
          </div>
        </div>
      )}

      {overdueAppointments.length > 0 && (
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

      <div className="space-y-3">
        {staffRole !== 'DENTIST' && activeDoctors.length >= 2 && (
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
        )}
        <h2 className="text-xs font-semibold tracking-wider text-slate-600 uppercase dark:text-slate-300">
          {selectedDate === todayIso
            ? t('todayAppointments')
            : t('appointmentsForDate', { date: formatDate(selectedDate) })}
        </h2>
        {activeTodayAppointments.length === 0 ? (
          <div className="glass-card rounded-3xl border-dashed p-6 text-center text-slate-600 dark:text-slate-300">
            {selectedDate === todayIso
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
    </>
  );
}
