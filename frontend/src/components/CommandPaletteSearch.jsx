import React, { useEffect, useRef, useState } from 'react';
import { PlusCircle, Search, X } from 'lucide-react';
import { formatUzbekPhoneDisplay } from '../utils/inputFormatters';

/**
 * Spotlight / Command Palette search modal for instant patient lookup
 * with spring entrance, frosted backdrop, keyboard navigation, and 1-tap selection.
 */
export default function CommandPaletteSearch({
  isOpen,
  onClose,
  query,
  onQueryChange,
  patients,
  onSelectPatient,
  onAddPatient,
  formatBalance,
  language,
  t,
}) {
  const inputRef = useRef(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const visibleResults = (patients || []).slice(0, 8);
  const clampedActiveIndex =
    visibleResults.length > 0 ? Math.min(activeIndex, visibleResults.length - 1) : 0;

  useEffect(() => {
    if (!isOpen) return undefined;
    const focusTimer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 30);

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      } else if (event.key === 'ArrowDown' && visibleResults.length > 0) {
        event.preventDefault();
        setActiveIndex((prev) => (prev + 1) % visibleResults.length);
      } else if (event.key === 'ArrowUp' && visibleResults.length > 0) {
        event.preventDefault();
        setActiveIndex((prev) => (prev - 1 + visibleResults.length) % visibleResults.length);
      } else if (event.key === 'Enter' && visibleResults[clampedActiveIndex]) {
        event.preventDefault();
        onSelectPatient(visibleResults[clampedActiveIndex]);
        onClose();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose, visibleResults, clampedActiveIndex, onSelectPatient]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('searchPatients')}
      className="fixed inset-0 z-[70] flex flex-col items-center px-3 pt-[calc(var(--tg-header-pad,12px)+10px)]"
    >
      {/* Frosted dim backdrop */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className="cmd-palette-backdrop fixed inset-0 bg-slate-950/40 backdrop-blur-md dark:bg-slate-950/65"
      />

      {/* Spring Command Palette Panel */}
      <div className="cmd-palette-panel relative z-10 w-full max-w-md overflow-hidden rounded-3xl border border-teal-100/85 bg-white/94 shadow-2xl shadow-slate-950/25 backdrop-blur-2xl dark:border-teal-300/16 dark:bg-[#0a1820]/96 dark:shadow-[0_24px_60px_rgb(0,0,0,0.75)]">
        {/* Search header input */}
        <div className="flex items-center gap-2.5 border-b border-slate-200/80 px-4 py-3 dark:border-white/12">
          <Search className="h-4.5 w-4.5 shrink-0 text-sky-600 dark:text-sky-400" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(event) => {
              setActiveIndex(0);
              onQueryChange(event.target.value);
            }}
            placeholder={t('searchPatients')}
            className="min-w-0 flex-1 bg-transparent text-[16px] text-slate-900 outline-none placeholder:text-slate-400 dark:text-white dark:placeholder:text-slate-400"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setActiveIndex(0);
                onQueryChange('');
                inputRef.current?.focus();
              }}
              aria-label={t('closeModal')}
              className="rounded-full p-1 text-slate-500 transition hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-xl border border-slate-200/80 bg-slate-100/80 px-2.5 py-1 text-xs font-semibold text-slate-600 transition hover:bg-slate-200/80 dark:border-white/12 dark:bg-white/10 dark:text-slate-300 dark:hover:bg-white/15"
          >
            {t('cancel')}
          </button>
        </div>

        {/* Live filtered results */}
        <div className="max-h-[48dvh] overflow-y-auto p-2">
          {visibleResults.length === 0 ? (
            <div className="px-3 py-6 text-center">
              <p className="text-sm text-slate-500 dark:text-slate-400">{t('noPatientsFound')}</p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onAddPatient();
                }}
                className="mt-3 inline-flex items-center gap-1.5 rounded-2xl bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-sky-700 active:scale-95 dark:bg-sky-500 dark:hover:bg-sky-600"
              >
                <PlusCircle className="h-4 w-4" />
                <span>{t('addPatient')}</span>
              </button>
            </div>
          ) : (
            <div className="space-y-1">
              {visibleResults.map((patient, index) => {
                const isSelected = index === clampedActiveIndex;
                return (
                  <button
                    key={patient.id}
                    type="button"
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => {
                      onSelectPatient(patient);
                      onClose();
                    }}
                    style={{ '--cmd-item-delay': `${Math.min(index, 5) * 28}ms` }}
                    className={`cmd-palette-item flex w-full items-center justify-between gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors ${
                      isSelected
                        ? 'bg-sky-500/12 text-slate-900 dark:bg-sky-400/16 dark:text-white'
                        : 'text-slate-800 hover:bg-slate-100/80 dark:text-slate-100 dark:hover:bg-white/8'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold leading-snug text-slate-900 dark:text-white">
                        {patient.full_name}
                      </p>
                      <p className="mt-0.5 whitespace-nowrap text-xs text-slate-500 dark:text-slate-400">
                        {formatUzbekPhoneDisplay(patient.phone)}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        Number(patient.balance_due || 0) < 0
                          ? 'bg-rose-500/12 text-rose-600 dark:bg-rose-400/18 dark:text-rose-300'
                          : 'bg-emerald-500/12 text-emerald-600 dark:bg-emerald-400/18 dark:text-emerald-300'
                      }`}
                    >
                      {formatBalance(patient.balance_due, language, t('currency'))}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
