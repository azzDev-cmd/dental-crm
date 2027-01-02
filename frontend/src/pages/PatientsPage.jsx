import React from 'react';
import { AlertCircle, PlusCircle, RefreshCw, Search, X } from 'lucide-react';
import { formatUzbekPhoneDisplay } from '../utils/inputFormatters';
import { formatBalance } from '../utils/appHelpers';

export default function PatientsPage({
  language,
  t,
  searchQuery,
  setSearchQuery,
  setIsSearchPaletteOpen,
  openPatientModal,
  patientFilter,
  setPatientFilter,
  searchedPatients,
  debtorsCount,
  patientsLoading,
  patientsLoadError,
  filteredPatients,
  openPatientDetails,
}) {
  return (
    <>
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
                {p.phone?.trim() && (
                  <p className="mt-1 whitespace-nowrap text-sm leading-snug text-slate-600 dark:text-slate-300">
                    {formatUzbekPhoneDisplay(p.phone)}
                  </p>
                )}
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
    </>
  );
}
