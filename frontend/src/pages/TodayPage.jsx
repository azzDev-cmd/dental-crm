import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CalendarDays,
  ChevronDown,
} from 'lucide-react';
import { getCachedDashboard } from '../api';
import {
  WEEKDAY_SHORT_LABELS,
  formatDate,
  getLocalDateString,
  getWeekDaysForDate,
} from '../utils/appHelpers';

const WEEKS_RADIUS = 5;
const CENTER_WEEK_INDEX = WEEKS_RADIUS;

const addDaysIso = (isoDate, daysDelta) => {
  const next = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(next.getTime())) return isoDate;
  next.setDate(next.getDate() + daysDelta);
  return getLocalDateString(next);
};

const getMondayIso = (isoDate) => {
  const week = getWeekDaysForDate(isoDate);
  return week[0]?.iso || isoDate;
};

const getWeekdayIndexMonFirst = (isoDate) => {
  const d = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(d.getTime())) return 0;
  const jsDay = d.getDay();
  return jsDay === 0 ? 6 : jsDay - 1;
};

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
  const weekdayLabels = WEEKDAY_SHORT_LABELS[language] || WEEKDAY_SHORT_LABELS.uz;

  const [stripAnchorMonday, setStripAnchorMonday] = useState(() => getMondayIso(selectedDate));
  const [visibleWeekIndex, setVisibleWeekIndex] = useState(CENTER_WEEK_INDEX);

  const stripRef = useRef(null);
  const visibleWeekIndexRef = useRef(CENTER_WEEK_INDEX);
  const scrollSettleTimerRef = useRef(null);
  const programmaticScrollRef = useRef(false);
  const programmaticResetTimerRef = useRef(null);
  const mouseDragRef = useRef({
    active: false,
    startX: 0,
    startScrollLeft: 0,
    dragged: false,
  });

  const rawWeeks = useMemo(
    () =>
      Array.from({ length: WEEKS_RADIUS * 2 + 1 }, (_, idx) =>
        getWeekDaysForDate(addDaysIso(stripAnchorMonday, (idx - CENTER_WEEK_INDEX) * 7))
      ),
    [stripAnchorMonday]
  );
  const selectedInRaw = rawWeeks.some((week) => week.some((day) => day.iso === selectedDate));
  const activeAnchorMonday = selectedInRaw ? stripAnchorMonday : getMondayIso(selectedDate);
  const weeks = useMemo(
    () =>
      selectedInRaw
        ? rawWeeks
        : Array.from({ length: WEEKS_RADIUS * 2 + 1 }, (_, idx) =>
            getWeekDaysForDate(addDaysIso(activeAnchorMonday, (idx - CENTER_WEEK_INDEX) * 7))
          ),
    [selectedInRaw, rawWeeks, activeAnchorMonday]
  );

  const visibleWeekDays = weeks[visibleWeekIndex] || weeks[CENTER_WEEK_INDEX] || [];
  const visibleWeekHasToday = visibleWeekDays.some((day) => day.iso === todayIso);
  const visibleContainsSelected = visibleWeekDays.some((day) => day.iso === selectedDate);
  const labelIso = visibleContainsSelected
    ? selectedDate
    : visibleWeekDays[3]?.iso || selectedDate;
  const anchorDate = new Date(`${labelIso}T00:00:00`);
  const monthYearLabel = Number.isNaN(anchorDate.getTime())
    ? formatDate(labelIso)
    : anchorDate.toLocaleDateString(locale, { month: 'long', year: 'numeric' });

  // Center the scroll strip instantly whenever the anchor monday changes
  useLayoutEffect(() => {
    const el = stripRef.current;
    if (!el || !el.clientWidth) return;
    el.scrollLeft = CENTER_WEEK_INDEX * el.clientWidth;
    visibleWeekIndexRef.current = CENTER_WEEK_INDEX;
    setVisibleWeekIndex(CENTER_WEEK_INDEX);
  }, [activeAnchorMonday]);

  // Keep the active week centered across container resizes
  useEffect(() => {
    const el = stripRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => {
      if (!el.clientWidth) return;
      el.scrollLeft = visibleWeekIndexRef.current * el.clientWidth;
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Sync external selectedDate changes (date picker / back-to-today / midnight rollover)
  useEffect(() => {
    const targetIdx = weeks.findIndex((week) => week.some((day) => day.iso === selectedDate));
    if (targetIdx === -1) return;
    const el = stripRef.current;
    if (!el || !el.clientWidth) return;
    if (targetIdx !== visibleWeekIndexRef.current) {
      programmaticScrollRef.current = true;
      window.clearTimeout(programmaticResetTimerRef.current);
      visibleWeekIndexRef.current = targetIdx;
      setVisibleWeekIndex(targetIdx);
      el.scrollTo({ left: targetIdx * el.clientWidth, behavior: 'smooth' });
      programmaticResetTimerRef.current = window.setTimeout(() => {
        programmaticScrollRef.current = false;
      }, 420);
    }
  }, [selectedDate, weeks]);

  useEffect(
    () => () => {
      window.clearTimeout(scrollSettleTimerRef.current);
      window.clearTimeout(programmaticResetTimerRef.current);
    },
    []
  );

  const scheduleSettleCheck = (delay = 150) => {
    window.clearTimeout(scrollSettleTimerRef.current);
    scrollSettleTimerRef.current = window.setTimeout(() => {
      const el = stripRef.current;
      if (!el || !el.clientWidth) return;
      const idx = Math.max(0, Math.min(weeks.length - 1, Math.round(el.scrollLeft / el.clientWidth)));
      const settledWeek = weeks[idx];
      if (!settledWeek || settledWeek.length === 0) return;

      if (idx !== visibleWeekIndexRef.current) {
        visibleWeekIndexRef.current = idx;
        setVisibleWeekIndex(idx);
      }

      if (!settledWeek.some((day) => day.iso === selectedDate)) {
        const dayIdx = getWeekdayIndexMonFirst(selectedDate);
        const targetDay = settledWeek[dayIdx] || settledWeek[0];
        if (targetDay?.iso) {
          setSelectedDate(targetDay.iso);
        }
      }

      if (idx <= 1 || idx >= weeks.length - 2) {
        setStripAnchorMonday(settledWeek[0].iso);
      }
    }, delay);
  };

  const handleStripScroll = () => {
    const el = stripRef.current;
    if (!el || !el.clientWidth) return;
    const nearestIdx = Math.max(
      0,
      Math.min(weeks.length - 1, Math.round(el.scrollLeft / el.clientWidth))
    );
    if (nearestIdx !== visibleWeekIndexRef.current) {
      visibleWeekIndexRef.current = nearestIdx;
      setVisibleWeekIndex(nearestIdx);
    }
    if (programmaticScrollRef.current || mouseDragRef.current.active) return;
    scheduleSettleCheck(150);
  };

  const handlePointerDown = (e) => {
    if (e.pointerType !== 'mouse') return;
    const el = stripRef.current;
    if (!el) return;
    window.clearTimeout(scrollSettleTimerRef.current);
    mouseDragRef.current = {
      active: true,
      startX: e.clientX,
      startScrollLeft: el.scrollLeft,
      dragged: false,
    };
  };

  const handlePointerMove = (e) => {
    if (e.pointerType !== 'mouse' || !mouseDragRef.current.active) return;
    const el = stripRef.current;
    if (!el) return;
    const deltaX = e.clientX - mouseDragRef.current.startX;
    if (Math.abs(deltaX) > 6) {
      mouseDragRef.current.dragged = true;
    }
    if (mouseDragRef.current.dragged) {
      el.scrollLeft = mouseDragRef.current.startScrollLeft - deltaX;
    }
  };

  const handlePointerEnd = (e) => {
    if (e.pointerType !== 'mouse' || !mouseDragRef.current.active) return;
    const el = stripRef.current;
    const wasDragged = mouseDragRef.current.dragged;
    mouseDragRef.current.active = false;
    if (el && el.clientWidth && wasDragged) {
      const nearestIdx = Math.max(
        0,
        Math.min(weeks.length - 1, Math.round(el.scrollLeft / el.clientWidth))
      );
      el.scrollTo({ left: nearestIdx * el.clientWidth, behavior: 'smooth' });
      scheduleSettleCheck(220);
      window.setTimeout(() => {
        mouseDragRef.current.dragged = false;
      }, 0);
    } else {
      mouseDragRef.current.dragged = false;
    }
  };

  const handleBackToToday = () => {
    window.clearTimeout(scrollSettleTimerRef.current);
    setSelectedDate(todayIso);
    const todayWeekIdx = weeks.findIndex((week) => week.some((day) => day.iso === todayIso));
    const el = stripRef.current;
    if (todayWeekIdx !== -1 && el && el.clientWidth && todayWeekIdx !== visibleWeekIndexRef.current) {
      programmaticScrollRef.current = true;
      window.clearTimeout(programmaticResetTimerRef.current);
      visibleWeekIndexRef.current = todayWeekIdx;
      setVisibleWeekIndex(todayWeekIdx);
      el.scrollTo({ left: todayWeekIdx * el.clientWidth, behavior: 'smooth' });
      programmaticResetTimerRef.current = window.setTimeout(() => {
        programmaticScrollRef.current = false;
      }, 420);
    }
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
          {(selectedDate !== todayIso || !visibleWeekHasToday) && (
            <button
              type="button"
              onClick={handleBackToToday}
              className="rounded-full border border-sky-200/80 bg-sky-500/12 px-2.5 py-1 text-[11px] font-semibold text-sky-700 transition hover:bg-sky-500/20 active:scale-95 dark:border-sky-400/25 dark:bg-sky-400/15 dark:text-sky-300"
            >
              {t('backToToday')}
            </button>
          )}
        </div>

        <div
          ref={stripRef}
          onScroll={handleStripScroll}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          onPointerLeave={handlePointerEnd}
          style={{ WebkitOverflowScrolling: 'touch', touchAction: 'pan-x pan-y' }}
          className="glass-card flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain scroll-auto no-scrollbar rounded-[28px] select-none"
        >
          {weeks.map((week) => (
            <div
              key={week[0]?.iso}
              className="grid w-full shrink-0 snap-center grid-cols-7 gap-1 px-2 py-2.5"
            >
              {week.map((day) => {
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
                    onClick={() => {
                      if (mouseDragRef.current.dragged) return;
                      window.clearTimeout(scrollSettleTimerRef.current);
                      setSelectedDate(day.iso);
                    }}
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
          ))}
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
