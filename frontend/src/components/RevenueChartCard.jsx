import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, RefreshCw, TrendingUp } from 'lucide-react';
import { dentalApi, getCachedRevenueStats } from '../api';

const WEEKDAY_KEYS = [
  'weekdayMon',
  'weekdayTue',
  'weekdayWed',
  'weekdayThu',
  'weekdayFri',
  'weekdaySat',
  'weekdaySun',
];

const getCurrentMonthValue = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
};

const shiftMonthValue = (monthValue, delta) => {
  const [yearStr, monthStr] = String(monthValue || getCurrentMonthValue()).split('-');
  const date = new Date(Number(yearStr), Number(monthStr) - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
};

const formatBarDateLabel = (isoDate, t) => {
  if (!isoDate) return '';
  const [, monthStr, dayStr] = String(isoDate).split('-');
  const monthKey = `monthShort${String(monthStr || '').padStart(2, '0')}`;
  return `${Number(dayStr)} ${t(monthKey)}`;
};

/**
 * Interactive Liquid Glass Bar Chart for Dentist Profile revenue statistics.
 * Supports Weekly, Monthly (with month navigation), and Yearly breakdowns.
 */
export default function RevenueChartCard({
  t,
  formatMoney,
  fallbackMonthlyRevenue = 0,
  refreshTrigger = 0,
}) {
  const [period, setPeriod] = useState('monthly');
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthValue);
  const [selectedYear, setSelectedYear] = useState(() => new Date().getFullYear());
  const [chartData, setChartData] = useState(() =>
    getCachedRevenueStats(`monthly:${getCurrentMonthValue()}:`)
  );
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [activeBarKey, setActiveBarKey] = useState(null);
  const [animCycle, setAnimCycle] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    const loadRevenue = async () => {
      const params =
        period === 'weekly'
          ? { period: 'weekly' }
          : period === 'monthly'
            ? { period: 'monthly', month: selectedMonth }
            : { period: 'yearly', year: String(selectedYear) };
      const cacheKey = `${params.period}:${params.month || ''}:${params.year || ''}`;
      const cached = getCachedRevenueStats(cacheKey);
      if (cached) {
        setChartData((current) => current || cached);
      }

      try {
        const response = await dentalApi.getRevenueStats(params, {
          signal: controller.signal,
          ...(cached ? { retries: 0, timeout: 12000 } : {}),
        });
        if (!active) return;

        setChartData(response.data);
        setLoadError('');
        setAnimCycle((prev) => prev + 1);
      } catch (error) {
        if (!active || error?.name === 'CanceledError' || error?.code === 'ERR_CANCELED') {
          return;
        }
        if (error?.cachedRevenueStats) {
          setChartData((current) => current || error.cachedRevenueStats);
        }
        setLoadError(t('revenueLoadFailed'));
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    };

    void loadRevenue();

    return () => {
      active = false;
      controller.abort();
    };
  }, [period, selectedMonth, selectedYear, refreshTrigger, t]);

  const handleSelectPeriod = (nextPeriod) => {
    if (nextPeriod === period) return;
    setIsLoading(true);
    setLoadError('');
    setActiveBarKey(null);
    setPeriod(nextPeriod);
  };

  const handleShiftMonth = (delta) => {
    setIsLoading(true);
    setLoadError('');
    setActiveBarKey(null);
    setSelectedMonth((prev) => shiftMonthValue(prev, delta));
  };

  const handleShiftYear = (delta) => {
    setIsLoading(true);
    setLoadError('');
    setActiveBarKey(null);
    setSelectedYear((prev) => prev + delta);
  };

  const normalizedItems = useMemo(() => {
    const rawItems = Array.isArray(chartData?.items) ? chartData.items : [];
    return rawItems.map((item, index) => {
      const amount = Number(item?.amount || 0);
      if (period === 'weekly') {
        const dayKey = WEEKDAY_KEYS[item.day_index ?? index] || WEEKDAY_KEYS[0];
        const shortLabel = t(dayKey);
        return {
          key: item.key || `day-${index}`,
          shortLabel,
          detailLabel: item.date ? `${shortLabel} • ${formatBarDateLabel(item.date, t)}` : shortLabel,
          amount,
        };
      }
      if (period === 'monthly') {
        const weekNum = item.week_number ?? index + 1;
        const shortLabel = t('weekNumberLabel', { n: weekNum });
        return {
          key: item.key || `week-${weekNum}`,
          shortLabel,
          detailLabel: item.date_range ? `${shortLabel} (${item.date_range})` : shortLabel,
          amount,
        };
      }
      const monthNumber = String(item.month_number ?? index + 1).padStart(2, '0');
      const shortLabel = t(`monthShort${monthNumber}`);
      const fullLabel = `${t(`monthFull${monthNumber}`)} ${chartData?.year || selectedYear}`;
      return {
        key: item.key || `month-${monthNumber}`,
        shortLabel,
        detailLabel: fullLabel,
        amount,
      };
    });
  }, [chartData, period, selectedYear, t]);

  const maxAmount = useMemo(
    () => normalizedItems.reduce((max, item) => Math.max(max, item.amount), 0),
    [normalizedItems]
  );

  const totalRevenue = chartData?.total_revenue ?? (
    period === 'monthly' && selectedMonth === getCurrentMonthValue()
      ? fallbackMonthlyRevenue
      : 0
  );

  const selectedItem = useMemo(() => {
    if (normalizedItems.length === 0) return null;
    if (activeBarKey) {
      const found = normalizedItems.find((item) => item.key === activeBarKey);
      if (found) return found;
    }
    const highest = normalizedItems.reduce(
      (best, item) => (item.amount > best.amount ? item : best),
      normalizedItems[0]
    );
    return highest.amount > 0 ? highest : null;
  }, [normalizedItems, activeBarKey]);

  const [, selectedMonthNum] = selectedMonth.split('-');
  const currentMonthTitle = `${t(`monthFull${String(selectedMonthNum || '01').padStart(2, '0')}`)} ${selectedMonth.split('-')[0]}`;

  const periodSubtitle = useMemo(() => {
    if (period === 'weekly') {
      if (chartData?.start_date && chartData?.end_date) {
        return `${formatBarDateLabel(chartData.start_date, t)} – ${formatBarDateLabel(chartData.end_date, t)}`;
      }
      return t('weeklyRevenue');
    }
    if (period === 'monthly') {
      return currentMonthTitle;
    }
    return `${selectedYear}`;
  }, [period, chartData, currentMonthTitle, selectedYear, t]);

  const periodTabs = [
    { id: 'weekly', label: t('periodWeekly') },
    { id: 'monthly', label: t('periodMonthly') },
    { id: 'yearly', label: t('periodYearly') },
  ];

  const isDense = normalizedItems.length > 8;

  return (
    <div className="glass-card mb-3 space-y-3.5 rounded-3xl p-4">
      {/* Header: Title + Total Revenue */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
              {t('revenueStats')}
            </p>
            {isLoading && (
              <RefreshCw className="h-3.5 w-3.5 animate-spin text-sky-600 dark:text-sky-400" />
            )}
          </div>
          <p className="mt-1 text-2xl font-bold tracking-tight text-emerald-600 dark:text-emerald-400">
            {formatMoney(totalRevenue)}
          </p>
          <p className="mt-0.5 text-xs font-medium text-slate-600 dark:text-slate-300">
            {periodSubtitle}
          </p>
        </div>
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/12 text-emerald-600 dark:bg-emerald-400/15 dark:text-emerald-300">
          <TrendingUp className="h-5 w-5" />
        </span>
      </div>

      {/* Period Segmented Control */}
      <div
        role="tablist"
        aria-label={t('revenueStats')}
        className="grid grid-cols-3 gap-1 rounded-2xl border border-slate-200/80 bg-white/55 p-1 backdrop-blur-md dark:border-white/14 dark:bg-slate-950/60"
      >
        {periodTabs.map((tab) => {
          const isActive = period === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => handleSelectPeriod(tab.id)}
              className={`rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-all duration-200 ${
                isActive
                  ? 'bg-white/95 text-sky-700 shadow-sm dark:border dark:border-sky-400/35 dark:bg-sky-500/20 dark:text-sky-300'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Month or Year Navigator */}
      {(period === 'monthly' || period === 'yearly') && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200/75 bg-white/50 px-2 py-1.5 dark:border-white/14 dark:bg-slate-950/60">
          <button
            type="button"
            onClick={() => (period === 'monthly' ? handleShiftMonth(-1) : handleShiftYear(-1))}
            aria-label={period === 'monthly' ? t('previousMonth') : t('previousYear')}
            className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-600 transition hover:bg-white/80 active:scale-95 dark:text-slate-300 dark:hover:bg-white/10"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="text-xs font-bold tracking-wide text-slate-800 dark:text-slate-100">
            {period === 'monthly' ? currentMonthTitle : selectedYear}
          </span>
          <button
            type="button"
            onClick={() => (period === 'monthly' ? handleShiftMonth(1) : handleShiftYear(1))}
            aria-label={period === 'monthly' ? t('nextMonth') : t('nextYear')}
            className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-600 transition hover:bg-white/80 active:scale-95 dark:text-slate-300 dark:hover:bg-white/10"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}

      {loadError && (
        <p role="alert" className="rounded-2xl border border-rose-200/70 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:border-rose-400/20 dark:text-rose-300">
          {loadError}
        </p>
      )}

      {/* Interactive Bar Chart Surface */}
      <div className="rounded-2xl border border-slate-200/75 bg-white/45 p-3 backdrop-blur-md dark:border-white/14 dark:bg-slate-950/60">
        {/* Selected / Hovered Bar Tooltip Readout */}
        <div className="mb-3 flex min-h-[28px] items-center justify-between gap-2 rounded-xl border border-slate-200/70 bg-white/75 px-2.5 py-1 text-xs dark:border-white/12 dark:bg-[#111827]/90">
          {selectedItem ? (
            <>
              <span className="truncate font-semibold text-slate-700 dark:text-slate-200">
                {selectedItem.detailLabel}
              </span>
              <span className="shrink-0 font-bold text-emerald-600 dark:text-emerald-400">
                {formatMoney(selectedItem.amount)}
              </span>
            </>
          ) : (
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {t('tapBarHint')}
            </span>
          )}
        </div>

        {/* Bars Plot */}
        <div className="relative pt-2">
          {/* Subtle Horizontal Reference Gridlines */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-2 bottom-6 flex flex-col justify-between"
          >
            <div className="border-t border-dashed border-slate-300/60 dark:border-white/10" />
            <div className="border-t border-dashed border-slate-300/60 dark:border-white/10" />
            <div className="border-t border-slate-300/80 dark:border-white/15" />
          </div>

          <div
            key={`${period}-${selectedMonth}-${selectedYear}-${animCycle}`}
            className={`relative z-10 flex items-end ${isDense ? 'gap-1' : 'gap-2'}`}
          >
            {normalizedItems.map((item, index) => {
              const isSelected = selectedItem?.key === item.key;
              const isZero = item.amount <= 0 || maxAmount <= 0;
              const heightPercent = isZero ? null : Math.max(10, Math.round((item.amount / maxAmount) * 100));
              const delayMs = index * (isDense ? 28 : 45);

              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveBarKey(item.key)}
                  onMouseEnter={() => setActiveBarKey(item.key)}
                  onFocus={() => setActiveBarKey(item.key)}
                  aria-label={`${item.detailLabel}: ${formatMoney(item.amount)}`}
                  title={`${item.detailLabel}: ${formatMoney(item.amount)}`}
                  className="group flex min-w-0 flex-1 flex-col items-center focus:outline-none"
                >
                  <div className="flex h-32 w-full items-end justify-center">
                    <div
                      style={{
                        height: isZero ? '6px' : `${heightPercent}%`,
                        '--bar-delay': `${delayMs}ms`,
                      }}
                      className={`revenue-bar-rise min-h-[6px] w-full ${
                        isDense ? 'max-w-[16px] rounded-t-md rounded-b-sm' : 'max-w-[30px] rounded-t-xl rounded-b-md'
                      } transition-[box-shadow,filter,opacity] duration-200 ${
                        isZero
                          ? isSelected
                            ? 'bg-sky-400/55 ring-2 ring-sky-400/40 dark:bg-sky-400/45 dark:ring-sky-300/40'
                            : 'bg-slate-300/75 group-hover:bg-slate-400/75 dark:bg-white/18 dark:group-hover:bg-white/28'
                          : isSelected
                            ? 'bg-gradient-to-t from-emerald-500 via-teal-400 to-sky-400 shadow-[0_0_16px_rgba(16,185,129,0.45)] ring-2 ring-emerald-300/70 dark:ring-emerald-300/50'
                            : 'bg-gradient-to-t from-emerald-500/85 via-teal-400/85 to-sky-400/85 opacity-85 group-hover:opacity-100'
                      }`}
                    />
                  </div>

                  <span
                    className={`mt-1.5 max-w-full truncate font-semibold transition-colors ${
                      isDense ? 'text-[9px]' : 'text-[11px]'
                    } ${
                      isSelected
                        ? 'text-sky-700 dark:text-sky-300'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {item.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
