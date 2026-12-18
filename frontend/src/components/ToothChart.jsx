import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Box, Check, Grid3x3, Loader2, X } from 'lucide-react';
import DentalJaw3D from './DentalJaw3D';
import SaveActionButton from './SaveActionButton';
import { scheduleScrollExpandedIntoView } from '../utils/scrollIntoViewSmart';

const FDI_UPPER_RIGHT = [18, 17, 16, 15, 14, 13, 12, 11];
const FDI_UPPER_LEFT = [21, 22, 23, 24, 25, 26, 27, 28];
const FDI_LOWER_RIGHT = [48, 47, 46, 45, 44, 43, 42, 41];
const FDI_LOWER_LEFT = [31, 32, 33, 34, 35, 36, 37, 38];

const TOOTH_STATUS_OPTIONS = [
  {
    value: 'healthy',
    labelKey: 'toothStatusHealthy',
    dotClass: 'bg-emerald-500 dark:bg-emerald-400',
    badgeClass:
      'border-slate-200/80 bg-white/75 text-slate-800 hover:border-sky-300 dark:border-white/15 dark:bg-white/10 dark:text-slate-100 dark:hover:border-sky-400/40',
    optionClass:
      'border-slate-200/80 bg-white/70 text-slate-800 dark:border-white/15 dark:bg-white/10 dark:text-slate-100',
  },
  {
    value: 'caries',
    labelKey: 'toothStatusCaries',
    dotClass: 'bg-rose-500 dark:bg-rose-400',
    badgeClass:
      'border-rose-300/80 bg-rose-500/15 text-rose-700 hover:border-rose-400 dark:border-rose-400/40 dark:bg-rose-500/20 dark:text-rose-200',
    optionClass:
      'border-rose-300/80 bg-rose-500/15 text-rose-700 dark:border-rose-400/40 dark:bg-rose-500/20 dark:text-rose-200',
  },
  {
    value: 'filling',
    labelKey: 'toothStatusFilling',
    dotClass: 'bg-sky-500 dark:bg-sky-400',
    badgeClass:
      'border-sky-300/80 bg-sky-500/15 text-sky-700 hover:border-sky-400 dark:border-sky-400/40 dark:bg-sky-500/20 dark:text-sky-200',
    optionClass:
      'border-sky-300/80 bg-sky-500/15 text-sky-700 dark:border-sky-400/40 dark:bg-sky-500/20 dark:text-sky-200',
  },
  {
    value: 'extracted',
    labelKey: 'toothStatusExtracted',
    dotClass: 'bg-slate-400 dark:bg-slate-500',
    badgeClass:
      'border-dashed border-slate-300 bg-slate-200/60 text-slate-500 line-through opacity-80 dark:border-white/20 dark:bg-white/5 dark:text-slate-400',
    optionClass:
      'border-slate-300 bg-slate-200/60 text-slate-700 dark:border-white/20 dark:bg-white/10 dark:text-slate-300',
  },
  {
    value: 'implant',
    labelKey: 'toothStatusImplant',
    dotClass: 'bg-indigo-500 dark:bg-indigo-400',
    badgeClass:
      'border-indigo-300/80 bg-indigo-500/15 text-indigo-700 hover:border-indigo-400 dark:border-indigo-400/40 dark:bg-indigo-500/20 dark:text-indigo-200',
    optionClass:
      'border-indigo-300/80 bg-indigo-500/15 text-indigo-700 dark:border-indigo-400/40 dark:bg-indigo-500/20 dark:text-indigo-200',
  },
  {
    value: 'crown',
    labelKey: 'toothStatusCrown',
    dotClass: 'bg-amber-500 dark:bg-amber-400',
    badgeClass:
      'border-amber-300/80 bg-amber-500/15 text-amber-700 hover:border-amber-400 dark:border-amber-400/40 dark:bg-amber-500/20 dark:text-amber-200',
    optionClass:
      'border-amber-300/80 bg-amber-500/15 text-amber-700 dark:border-amber-400/40 dark:bg-amber-500/20 dark:text-amber-200',
  },
];

const STATUS_META = Object.fromEntries(TOOTH_STATUS_OPTIONS.map((opt) => [opt.value, opt]));

function ToothButton({ number, record, isSelected, isSaving, onSelect, t }) {
  const statusValue = record?.status || 'healthy';
  const meta = STATUS_META[statusValue] || STATUS_META.healthy;
  const hasNote = Boolean(record?.note?.trim());

  return (
    <button
      type="button"
      onClick={() => onSelect(number)}
      aria-pressed={isSelected}
      aria-label={`${t('selectedToothLabel', { number })}: ${t(meta.labelKey)}`}
      className={`relative box-border flex h-9 w-full min-w-0 flex-col items-center justify-center rounded-xl border text-xs font-bold transition-all active:scale-95 ${
        meta.badgeClass
      } ${
        isSelected
          ? 'ring-2 ring-sky-500 ring-offset-1 ring-offset-transparent dark:ring-sky-400'
          : ''
      }`}
    >
      <span className={`mb-0.5 h-1.5 w-1.5 rounded-full ${meta.dotClass}`} aria-hidden="true" />
      <span className="leading-none">{number}</span>
      {isSaving && (
        <span className="absolute inset-0 flex items-center justify-center rounded-xl bg-white/60 backdrop-blur-[1px] dark:bg-slate-900/60">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-600 dark:text-sky-400" />
        </span>
      )}
      {!isSaving && hasNote && (
        <span
          aria-hidden="true"
          className="absolute right-0.5 top-0.5 h-1 w-1 rounded-full bg-sky-500 dark:bg-sky-300"
        />
      )}
    </button>
  );
}

/**
 * Interactive 32-tooth FDI Odontogram component for Patient Details modal.
 */
export default function ToothChart({
  teeth = [],
  onUpdateTooth,
  onClearError,
  savingToothNumber = null,
  errorMessage = '',
  readOnly = false,
  embedded = false,
  t,
}) {
  const [selectedTooth, setSelectedTooth] = useState(null);
  const [draftStatus, setDraftStatus] = useState('healthy');
  const [draftNote, setDraftNote] = useState('');
  const [viewMode, setViewMode] = useState('3d');
  const editorRef = useRef(null);

  useEffect(() => {
    if (!selectedTooth || !editorRef.current) return undefined;
    return scheduleScrollExpandedIntoView(editorRef.current);
  }, [selectedTooth]);

  const teethMap = useMemo(() => {
    const map = {};
    for (const item of teeth || []) {
      if (item && item.tooth_number !== undefined) {
        map[Number(item.tooth_number)] = item;
      }
    }
    return map;
  }, [teeth]);

  const markedCount = useMemo(
    () =>
      Object.values(teethMap).filter(
        (item) => (item.status && item.status !== 'healthy') || Boolean(item.note?.trim())
      ).length,
    [teethMap]
  );

  const handleCloseEditor = () => {
    if (savingToothNumber !== null) return;
    onClearError?.();
    setSelectedTooth(null);
    setDraftStatus('healthy');
    setDraftNote('');
  };

  const handleSelectTooth = (toothNumber) => {
    if (savingToothNumber !== null) return;
    onClearError?.();
    if (selectedTooth === toothNumber) {
      setSelectedTooth(null);
      setDraftStatus('healthy');
      setDraftNote('');
      return;
    }
    const existing = teethMap[toothNumber];
    setSelectedTooth(toothNumber);
    setDraftStatus(existing?.status || 'healthy');
    setDraftNote(existing?.note || '');
  };

  const handleStatusSelect = (nextStatus) => {
    if (!selectedTooth || savingToothNumber === selectedTooth) return;
    onClearError?.();
    setDraftStatus(nextStatus);
  };

  const handleConfirmSave = async (event) => {
    event.preventDefault();
    if (!selectedTooth || !onUpdateTooth || savingToothNumber === selectedTooth) return;
    const saved = await onUpdateTooth({
      tooth_number: selectedTooth,
      status: draftStatus,
      note: draftNote.trim(),
    });
    if (saved) {
      setSelectedTooth(null);
      setDraftStatus('healthy');
      setDraftNote('');
    }
  };

  const renderQuadrant = (numbers, sideLabel) => (
    <div className="min-w-0 max-w-full">
      <p className="mb-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
        {sideLabel}
      </p>
      <div className="grid grid-cols-8 gap-1">
        {numbers.map((toothNumber) => (
          <ToothButton
            key={toothNumber}
            number={toothNumber}
            record={teethMap[toothNumber]}
            isSelected={selectedTooth === toothNumber}
            isSaving={savingToothNumber === toothNumber}
            onSelect={handleSelectTooth}
            t={t}
          />
        ))}
      </div>
    </div>
  );

  const WrapperTag = embedded ? 'div' : 'section';
  const wrapperClass = embedded ? '' : 'glass-card rounded-3xl p-4';

  const selectedRecord = selectedTooth ? teethMap[selectedTooth] : null;
  const selectedStatusOption =
    TOOTH_STATUS_OPTIONS.find((opt) => opt.value === (selectedRecord?.status || 'healthy')) ||
    TOOTH_STATUS_OPTIONS[0];

  return (
    <WrapperTag className={wrapperClass}>
      {!embedded && (
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-[15px] leading-snug font-semibold text-slate-900 dark:text-white">
              {t('toothChart')}
            </h3>
            <p className="text-xs leading-normal text-slate-600 dark:text-slate-300">
              {t(readOnly ? 'portalToothChartSubtitle' : 'toothChartSubtitle')}
            </p>
          </div>
          <span className="rounded-full bg-white/70 px-2.5 py-0.5 text-xs font-semibold text-slate-700 dark:bg-white/10 dark:text-slate-200">
            {markedCount}/32
          </span>
        </div>
      )}

      {/* 3D Model / 2D Grid switcher */}
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="inline-flex rounded-2xl border border-slate-200/80 bg-white/65 p-0.5 dark:border-white/12 dark:bg-slate-950/60">
          <button
            type="button"
            onClick={() => setViewMode('3d')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1 text-xs font-semibold transition ${
              viewMode === '3d'
                ? 'bg-sky-600 text-white shadow-xs dark:bg-sky-500'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
            }`}
          >
            <Box className="h-3.5 w-3.5" />
            {t('tooth3dTab')}
          </button>
          <button
            type="button"
            onClick={() => setViewMode('2d')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1 text-xs font-semibold transition ${
              viewMode === '2d'
                ? 'bg-sky-600 text-white shadow-xs dark:bg-sky-500'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
            }`}
          >
            <Grid3x3 className="h-3.5 w-3.5" />
            {t('tooth2dTab')}
          </button>
        </div>

        {selectedTooth && (
          <button
            type="button"
            onClick={handleCloseEditor}
            className="text-xs font-semibold text-sky-700 transition hover:underline dark:text-sky-300"
          >
            {t('tooth3dShowAll')}
          </button>
        )}
      </div>

      {viewMode === '3d' ? (
        <DentalJaw3D
          teethMap={teethMap}
          selectedTooth={selectedTooth}
          onSelectTooth={handleSelectTooth}
          t={t}
        />
      ) : (
        <div className="space-y-2.5">
          <div className="rounded-2xl border border-slate-200/70 bg-white/45 p-2.5 backdrop-blur-md dark:border-white/12 dark:bg-slate-950/55">
            <p className="mb-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
              {t('upperJaw')}
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {renderQuadrant(FDI_UPPER_RIGHT, `${t('rightSide')} (18–11)`)}
              {renderQuadrant(FDI_UPPER_LEFT, `${t('leftSide')} (21–28)`)}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/70 bg-white/45 p-2.5 backdrop-blur-md dark:border-white/12 dark:bg-slate-950/55">
            <p className="mb-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
              {t('lowerJaw')}
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {renderQuadrant(FDI_LOWER_RIGHT, `${t('rightSide')} (48–41)`)}
              {renderQuadrant(FDI_LOWER_LEFT, `${t('leftSide')} (31–38)`)}
            </div>
          </div>
        </div>
      )}

      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {TOOTH_STATUS_OPTIONS.map((option) => (
          <span
            key={option.value}
            className="inline-flex items-center gap-1 rounded-full border border-slate-200/70 bg-white/60 px-2.5 py-0.5 text-xs font-medium text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-300"
          >
            <span className={`h-1.5 w-1.5 rounded-full ${option.dotClass}`} aria-hidden="true" />
            {t(option.labelKey)}
          </span>
        ))}
      </div>

      {selectedTooth ? (
        readOnly ? (
          <div
            ref={editorRef}
            className="mt-3 rounded-2xl border border-sky-200/80 bg-white/80 p-3 backdrop-blur-md dark:border-sky-400/20 dark:bg-slate-900/70"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className="text-xs font-bold text-slate-900 dark:text-white">
                  {t('selectedToothLabel', { number: selectedTooth })}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${selectedStatusOption.optionClass}`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${selectedStatusOption.dotClass}`} aria-hidden="true" />
                  {t(selectedStatusOption.labelKey)}
                </span>
              </div>
              <button
                type="button"
                onClick={handleCloseEditor}
                aria-label={t('closeModal')}
                className="rounded-lg p-1 text-slate-500 transition hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {selectedRecord?.note?.trim()
                ? selectedRecord.note
                : selectedStatusOption.value === 'healthy'
                  ? t('portalHealthyToothHint')
                  : t('portalNoToothNote')}
            </p>
          </div>
        ) : (
        <form
          ref={editorRef}
          onSubmit={handleConfirmSave}
          className="mt-3 rounded-2xl border border-sky-200/80 bg-white/75 p-3 backdrop-blur-md dark:border-sky-400/20 dark:bg-slate-900/70"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-900 dark:text-white">
              {t('selectedToothLabel', { number: selectedTooth })}
            </span>
            <button
              type="button"
              onClick={handleCloseEditor}
              disabled={savingToothNumber === selectedTooth}
              aria-label={t('closeModal')}
              className="rounded-lg p-1 text-slate-500 transition hover:bg-white hover:text-slate-900 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {TOOTH_STATUS_OPTIONS.map((option) => {
              const isActive = draftStatus === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  disabled={savingToothNumber === selectedTooth}
                  aria-pressed={isActive}
                  onClick={() => handleStatusSelect(option.value)}
                  className={`flex items-center justify-center gap-1 rounded-xl border px-2 py-1.5 text-xs font-semibold transition disabled:opacity-60 ${
                    isActive
                      ? `${option.optionClass} ring-2 ring-sky-500/70 dark:ring-sky-400/70`
                      : 'border-slate-200/70 bg-white/55 text-slate-700 hover:bg-white dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10'
                  }`}
                >
                  <span className={`h-2 w-2 shrink-0 rounded-full ${option.dotClass}`} aria-hidden="true" />
                  <span className="truncate">{t(option.labelKey)}</span>
                </button>
              );
            })}
          </div>

          <input
            type="text"
            maxLength={255}
            value={draftNote}
            onChange={(event) => {
              onClearError?.();
              setDraftNote(event.target.value);
            }}
            placeholder={t('toothNotePlaceholder')}
            disabled={savingToothNumber === selectedTooth}
            className="box-border mt-2 w-full min-w-0 max-w-full scroll-mt-24 scroll-mb-36 rounded-xl border border-slate-200/80 bg-white/80 px-2.5 py-1.5 text-[16px] text-slate-900 outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-500/30 dark:border-white/15 dark:bg-slate-950/65 dark:text-white"
          />

          <div className="mt-2.5 flex gap-2">
            <button
              type="button"
              onClick={handleCloseEditor}
              disabled={savingToothNumber === selectedTooth}
              className="flex-1 rounded-xl border border-slate-200/80 bg-white/60 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-white disabled:opacity-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
            >
              {t('cancel')}
            </button>
            <SaveActionButton
              type="submit"
              isLoading={savingToothNumber === selectedTooth}
              hasError={Boolean(errorMessage)}
              label={t('save')}
              loadingLabel={t('saving')}
              doneLabel={t('saved')}
              icon={<Check className="h-3.5 w-3.5" />}
              spinnerClassName="h-3.5 w-3.5"
              className="relative inline-flex flex-1 items-center justify-center gap-1.5 overflow-hidden rounded-xl bg-sky-600/95 px-3 py-1.5 text-xs font-semibold text-white shadow-sm shadow-sky-600/20 hover:bg-sky-600 disabled:cursor-not-allowed disabled:opacity-60"
            />
          </div>
        </form>
        )
      ) : (
        <p className="mt-2 text-xs leading-normal text-slate-600 dark:text-slate-300">
          {t(readOnly ? 'portalToothChartSubtitle' : 'selectToothHint')}
        </p>
      )}

      {errorMessage && (
        <p
          role="alert"
          className="mt-2 rounded-xl border border-rose-200/70 bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-700 dark:border-rose-400/20 dark:text-rose-300"
        >
          {errorMessage}
        </p>
      )}
    </WrapperTag>
  );
}
