import React from 'react';
import {
  Banknote,
  CalendarPlus,
  Check,
  ChevronDown,
  Clock,
  FileText,
  PlusCircle,
  Stethoscope,
  User,
} from 'lucide-react';
import SaveActionButton from '../components/SaveActionButton';
import { formatUzbekPhoneDisplay } from '../utils/inputFormatters';
import { getInitials } from '../utils/imageUtils';
import {
  formatBalance,
  getCatalogServiceLabel,
  getLocalDateTimeValue,
} from '../utils/appHelpers';

const SECTION_CARD_CLASS =
  'glass-card box-border w-full min-w-0 max-w-full overflow-hidden rounded-[26px] border border-teal-900/10 bg-white/92 p-4 shadow-[0_10px_28px_-12px_rgba(13,148,136,0.2),0_2px_6px_-1px_rgba(15,23,42,0.06)] dark:border-white/14 dark:bg-[#0d222d]/88 dark:shadow-[0_14px_30px_-10px_rgba(0,0,0,0.55)]';

const SECTION_HEADER_CLASS =
  'mb-3.5 flex items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-white/10';

const INPUT_WELL_CLASS =
  'box-border block min-h-[46px] w-full min-w-0 max-w-full rounded-2xl border border-slate-300/80 bg-slate-100/85 text-[16px] text-slate-900 shadow-[inset_0_1px_2px_rgba(15,23,42,0.05)] outline-none transition placeholder:text-slate-400 focus:border-teal-500 focus:bg-white focus:ring-3 focus:ring-teal-500/20 dark:border-white/15 dark:bg-slate-950/75 dark:text-white dark:placeholder:text-slate-400 dark:focus:border-teal-400 dark:focus:bg-slate-950';

const ICON_CHIP_CLASS =
  'pointer-events-none absolute left-2.5 top-1/2 z-10 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-xl border border-teal-200/75 bg-white text-teal-600 shadow-2xs dark:border-teal-400/25 dark:bg-slate-900 dark:text-teal-300';

const QUICK_TIME_LABELS = {
  uz: {
    plus1h: '+1 soat',
    today14: '14:00',
    today16: '16:00',
    tomorrow10: 'Ertaga 10:00',
  },
  ru: {
    plus1h: '+1 час',
    today14: '14:00',
    today16: '16:00',
    tomorrow10: 'Завтра 10:00',
  },
  en: {
    plus1h: '+1 hr',
    today14: '14:00',
    today16: '16:00',
    tomorrow10: 'Tomorrow 10:00',
  },
};

const STEP_SHORT_LABELS = {
  uz: { patient: 'Bemor', time: 'Vaqt', service: 'Xizmat' },
  ru: { patient: 'Пациент', time: 'Время', service: 'Услуга' },
  en: { patient: 'Patient', time: 'Time', service: 'Service' },
};

const OPTIONAL_LABELS = {
  uz: 'Ixtiyoriy',
  ru: 'Необязательно',
  en: 'Optional',
};

function getQuickTimeValue(preset) {
  const base = new Date();
  if (preset === 'plus1h') {
    base.setMinutes(0, 0, 0);
    base.setHours(base.getHours() + 1);
  } else if (preset === 'tomorrow10') {
    base.setDate(base.getDate() + 1);
    base.setHours(10, 0, 0, 0);
  } else if (preset === 'today14') {
    base.setHours(14, 0, 0, 0);
    if (base < new Date()) base.setDate(base.getDate() + 1);
  } else if (preset === 'today16') {
    base.setHours(16, 0, 0, 0);
    if (base < new Date()) base.setDate(base.getDate() + 1);
  }
  return getLocalDateTimeValue(base);
}

function StepBadge({ number, done, optional = false }) {
  if (done) {
    return (
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-linear-to-br from-teal-500 to-cyan-600 text-white shadow-xs shadow-teal-600/30">
        <Check className="h-3.5 w-3.5 stroke-[2.8]" />
      </span>
    );
  }
  if (optional) {
    return (
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-slate-100 text-[11px] font-bold text-slate-600 dark:border-white/15 dark:bg-white/10 dark:text-slate-300">
        {number}
      </span>
    );
  }
  return (
    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-teal-500/25 bg-teal-500/12 text-[11px] font-bold text-teal-700 dark:border-teal-400/30 dark:bg-teal-400/18 dark:text-teal-300">
      {number}
    </span>
  );
}

export default function AddAppointmentPage({
  language,
  t,
  patients,
  clinicMembers,
  catalogServices,
  newAppt,
  setNewAppt,
  openPatientModal,
  handleCreateAppointment,
  isCreatingAppointment,
  formatMoney,
  formatEditablePrice,
}) {
  const langKey = QUICK_TIME_LABELS[language] ? language : 'uz';
  const quickLabels = QUICK_TIME_LABELS[langKey];
  const stepLabels = STEP_SHORT_LABELS[langKey];
  const optionalLabel = OPTIONAL_LABELS[langKey];

  const selectedNewApptPatient = patients.find(
    (p) => String(p.id) === String(newAppt.patient_id)
  );
  const activeServices = catalogServices.filter((service) => service.is_active !== false);
  const activeDoctors = clinicMembers.filter(
    (m) => m.is_active !== false && m.role !== 'RECEPTIONIST'
  );

  const selectedServicesList = Array.isArray(newAppt.selectedServices)
    ? newAppt.selectedServices
    : [];
  const hasPrice =
    newAppt.price !== '' && newAppt.price !== null && newAppt.price !== undefined;
  const numericPrice = hasPrice ? Number(newAppt.price) : 0;

  const hasPatient = Boolean(selectedNewApptPatient);
  const hasTime = Boolean(newAppt.appointment_time);
  const hasServiceChoice =
    selectedServicesList.length > 0 || Boolean(newAppt.procedure_name?.trim());
  const hasServiceAndPrice = hasServiceChoice && hasPrice;
  const hasNote = Boolean(newAppt.complaint_or_note?.trim());

  const completedRequiredCount = [hasPatient, hasTime, hasServiceAndPrice].filter(Boolean).length;
  const selectedTimeChip =
    typeof newAppt.appointment_time === 'string' && newAppt.appointment_time.includes('T')
      ? newAppt.appointment_time.split('T')[1].slice(0, 5)
      : '';

  const applyQuickTime = (preset) => {
    setNewAppt((prev) => ({ ...prev, appointment_time: getQuickTimeValue(preset) }));
  };

  const quickTimePresets = [
    { id: 'plus1h', label: quickLabels.plus1h },
    { id: 'today14', label: quickLabels.today14 },
    { id: 'today16', label: quickLabels.today16 },
    { id: 'tomorrow10', label: quickLabels.tomorrow10 },
  ];

  const summaryServicesText = [
    ...selectedServicesList.map((s) => s.name),
    ...(newAppt.customService && newAppt.procedure_name?.trim()
      ? [newAppt.procedure_name.trim()]
      : []),
  ].join(', ');

  return (
    <form
      onSubmit={handleCreateAppointment}
      className="appointment-form box-border mx-auto w-full min-w-0 max-w-md shrink-0 space-y-3.5 pb-4"
    >
      {/* Card 0: Elevated Hero Header + Live Step Progress */}
      <div className="relative box-border w-full min-w-0 max-w-full overflow-hidden rounded-[28px] border border-teal-500/30 bg-linear-to-br from-teal-600 via-teal-700 to-cyan-700 px-4 py-4 text-white shadow-lg shadow-teal-700/20 dark:border-teal-400/25 dark:shadow-teal-950/60">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -right-10 -top-12 h-32 w-32 rounded-full bg-[radial-gradient(circle,rgba(255,255,255,0.28)_0%,rgba(255,255,255,0)_70%)]"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-10 -left-8 h-24 w-24 rounded-full bg-[radial-gradient(circle,rgba(153,246,228,0.22)_0%,rgba(153,246,228,0)_72%)]"
        />

        <div className="relative z-10 flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-white/25 bg-white/15 shadow-xs backdrop-blur-sm">
              <CalendarPlus className="h-5 w-5 text-white" />
            </span>
            <div className="min-w-0">
              <h2 className="text-lg font-bold leading-tight text-white">
                {t('newAppointmentTitle')}
              </h2>
              <p className="mt-0.5 text-xs leading-snug text-teal-50/90">
                {t('appointmentSubtitle')}
              </p>
            </div>
          </div>

          <span className="shrink-0 rounded-full border border-white/30 bg-white/18 px-2.5 py-1 text-xs font-bold tabular-nums text-white backdrop-blur-sm">
            {completedRequiredCount}/3
          </span>
        </div>

        <div className="relative z-10 mt-3.5 grid grid-cols-3 gap-1.5 border-t border-white/15 pt-3">
          {[
            { num: 1, label: stepLabels.patient, done: hasPatient },
            { num: 2, label: stepLabels.time, done: hasTime },
            { num: 3, label: stepLabels.service, done: hasServiceAndPrice },
          ].map((step) => (
            <div
              key={step.num}
              className={`flex items-center justify-center gap-1.5 rounded-xl px-2 py-1.5 text-[11px] font-bold transition-all ${
                step.done
                  ? 'bg-white text-teal-800 shadow-xs'
                  : 'border border-white/15 bg-white/12 text-teal-50/90'
              }`}
            >
              <span
                className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-extrabold ${
                  step.done ? 'bg-teal-600 text-white' : 'bg-white/20 text-white'
                }`}
              >
                {step.done ? <Check className="h-2.5 w-2.5 stroke-[3]" /> : step.num}
              </span>
              <span className="truncate">{step.label}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Card 1: Patient (& Optional Doctor) */}
      <section className={SECTION_CARD_CLASS}>
        <div className={SECTION_HEADER_CLASS}>
          <label
            htmlFor="appointment-patient"
            className="flex min-w-0 items-center gap-2 text-[13px] font-bold text-slate-800 dark:text-slate-100"
          >
            <StepBadge number={1} done={hasPatient} />
            <span className="truncate">{t('selectPatient')}</span>
          </label>
          <button
            type="button"
            onClick={openPatientModal}
            className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-teal-200/90 bg-teal-50/90 px-2.5 py-1.5 text-xs font-bold text-teal-700 transition hover:bg-teal-100 active:scale-95 dark:border-teal-400/30 dark:bg-teal-500/15 dark:text-teal-200 dark:hover:bg-teal-500/25"
          >
            <PlusCircle className="h-3.5 w-3.5" />
            <span>{t('addPatient')}</span>
          </button>
        </div>

        <div className="relative box-border w-full min-w-0 max-w-full">
          <span className={ICON_CHIP_CLASS}>
            <User className="h-4 w-4" />
          </span>
          <select
            id="appointment-patient"
            value={newAppt.patient_id}
            onChange={(e) => setNewAppt({ ...newAppt, patient_id: e.target.value })}
            className={`${INPUT_WELL_CLASS} appearance-none truncate py-2.5 pl-12 pr-9 scroll-mt-24 scroll-mb-36`}
            required
          >
            <option value="">{t('selectPatientOption')}</option>
            {patients.map((p) => (
              <option key={p.id} value={p.id}>
                {p.full_name} ({formatUzbekPhoneDisplay(p.phone)})
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-slate-500 dark:text-slate-300" />
        </div>

        {selectedNewApptPatient && (
          <div className="mt-3 flex items-center justify-between gap-2.5 rounded-2xl border border-teal-200/85 bg-teal-50/80 px-3 py-2.5 shadow-2xs dark:border-teal-400/25 dark:bg-teal-500/12">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-linear-to-br from-teal-500 to-cyan-600 text-xs font-bold text-white shadow-xs">
                {getInitials(selectedNewApptPatient.full_name)}
              </span>
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                  {selectedNewApptPatient.full_name}
                </p>
                <p className="truncate text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  {formatUzbekPhoneDisplay(selectedNewApptPatient.phone)}
                </p>
              </div>
            </div>
            <span
              className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                Number(selectedNewApptPatient.balance_due || 0) < 0
                  ? 'bg-rose-500/15 text-rose-700 dark:bg-rose-400/20 dark:text-rose-300'
                  : 'bg-emerald-500/15 text-emerald-700 dark:bg-emerald-400/20 dark:text-emerald-300'
              }`}
            >
              {formatBalance(selectedNewApptPatient.balance_due, language, t('currency'))}
            </span>
          </div>
        )}

        {activeDoctors.length > 0 && (
          <div className="mt-3.5 border-t border-slate-100 pt-3.5 dark:border-white/10">
            <label
              htmlFor="appointment-doctor"
              className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200"
            >
              <Stethoscope className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
              <span>{t('doctorLabel')}</span>
            </label>
            <div className="relative">
              <select
                id="appointment-doctor"
                value={newAppt.doctor_id}
                onChange={(e) => setNewAppt({ ...newAppt, doctor_id: e.target.value })}
                className={`${INPUT_WELL_CLASS} appearance-none py-2.5 pl-3.5 pr-9`}
              >
                <option value="">{t('anyDoctor')}</option>
                {activeDoctors.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.full_name} ({doc.specialty})
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-slate-500 dark:text-slate-300" />
            </div>
          </div>
        )}
      </section>

      {/* Card 2: Appointment Time */}
      <section className={SECTION_CARD_CLASS}>
        <div className={SECTION_HEADER_CLASS}>
          <label
            htmlFor="appointment-time"
            className="flex min-w-0 items-center gap-2 text-[13px] font-bold text-slate-800 dark:text-slate-100"
          >
            <StepBadge number={2} done={hasTime} />
            <span className="truncate">{t('appointmentTime')}</span>
          </label>
          {selectedTimeChip && (
            <span className="shrink-0 rounded-full border border-teal-200/80 bg-teal-50 px-2.5 py-0.5 text-xs font-bold tabular-nums text-teal-700 dark:border-teal-400/25 dark:bg-teal-500/15 dark:text-teal-300">
              {selectedTimeChip}
            </span>
          )}
        </div>

        <div className="relative box-border w-full min-w-0 max-w-full overflow-hidden rounded-2xl">
          <span className={ICON_CHIP_CLASS}>
            <Clock className="h-4 w-4" />
          </span>
          <input
            id="appointment-time"
            type="datetime-local"
            value={newAppt.appointment_time}
            onChange={(e) => setNewAppt({ ...newAppt, appointment_time: e.target.value })}
            className={`${INPUT_WELL_CLASS} appearance-none py-2.5 pl-12 pr-3 scroll-mt-24 scroll-mb-36 font-medium`}
            required
          />
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {quickTimePresets.map((preset) => {
            const isPresetActive =
              Boolean(newAppt.appointment_time) &&
              newAppt.appointment_time === getQuickTimeValue(preset.id);
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyQuickTime(preset.id)}
                className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition active:scale-95 ${
                  isPresetActive
                    ? 'border-teal-600 bg-teal-600 text-white shadow-xs shadow-teal-600/25 dark:border-teal-400 dark:bg-teal-500'
                    : 'border-teal-200/85 bg-teal-50/70 text-teal-800 hover:border-teal-400 hover:bg-teal-100/80 dark:border-teal-400/25 dark:bg-teal-500/12 dark:text-teal-200 dark:hover:border-teal-400/50 dark:hover:bg-teal-500/20'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Card 3: Service & Price */}
      <section className={SECTION_CARD_CLASS}>
        <div className={SECTION_HEADER_CLASS}>
          <span className="flex min-w-0 items-center gap-2 text-[13px] font-bold text-slate-800 dark:text-slate-100">
            <StepBadge number={3} done={hasServiceAndPrice} />
            <span className="truncate">{t('service')}</span>
          </span>
          {(selectedServicesList.length > 0 || numericPrice > 0) && (
            <span className="shrink-0 rounded-full border border-teal-200/80 bg-teal-50 px-2.5 py-0.5 text-[11px] font-bold tabular-nums text-teal-700 dark:border-teal-400/25 dark:bg-teal-500/15 dark:text-teal-300">
              {selectedServicesList.length > 0 && numericPrice > 0
                ? `${selectedServicesList.length} • ${formatMoney(newAppt.price)}`
                : selectedServicesList.length > 0
                  ? `${selectedServicesList.length}`
                  : formatMoney(newAppt.price)}
            </span>
          )}
        </div>

        <div className="box-border w-full min-w-0 max-w-full rounded-2xl border border-slate-200/85 bg-slate-100/80 p-2.5 dark:border-white/10 dark:bg-slate-950/60">
          <div className="grid grid-cols-2 gap-2.5">
            {activeServices.map((service) => {
              const isPicked = selectedServicesList.some((item) => item.name === service.name);
              return (
                <button
                  key={service.id ?? service.name}
                  type="button"
                  onClick={() => {
                    setNewAppt((prev) => {
                      const current = Array.isArray(prev.selectedServices)
                        ? prev.selectedServices
                        : [];
                      const exists = current.some((item) => item.name === service.name);
                      const nextSelected = exists
                        ? current.filter((item) => item.name !== service.name)
                        : [...current, { name: service.name, price: Number(service.price || 0) }];
                      const nextSum = nextSelected.reduce(
                        (acc, item) => acc + Number(item.price || 0),
                        0
                      );
                      return {
                        ...prev,
                        selectedServices: nextSelected,
                        procedure_name: prev.customService
                          ? prev.procedure_name
                          : nextSelected.map((item) => item.name).join(', '),
                        price:
                          nextSelected.length > 0
                            ? formatEditablePrice(nextSum)
                            : prev.customService
                              ? prev.price
                              : '',
                      };
                    });
                  }}
                  className={`flex min-w-0 flex-col items-start justify-between rounded-xl border px-3 py-2.5 text-left transition active:scale-[0.98] ${
                    isPicked
                      ? 'border-teal-500 bg-linear-to-br from-teal-600 to-cyan-600 text-white shadow-md shadow-teal-600/25 dark:border-teal-400'
                      : 'border-slate-200/95 bg-white text-slate-900 shadow-[0_2px_6px_-2px_rgba(15,23,42,0.08)] hover:border-teal-300 dark:border-white/12 dark:bg-[#132c39] dark:text-slate-100 dark:hover:border-teal-400/40'
                  }`}
                >
                  <span className="flex w-full items-center justify-between gap-1.5">
                    <span className="truncate text-xs font-bold leading-snug">
                      {getCatalogServiceLabel(service, t)}
                    </span>
                    {isPicked ? (
                      <span className="flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full bg-white text-teal-700 shadow-2xs">
                        <Check className="h-3 w-3 stroke-[3]" />
                      </span>
                    ) : (
                      <span className="h-4.5 w-4.5 shrink-0 rounded-full border-2 border-slate-200 dark:border-white/20" />
                    )}
                  </span>
                  <span
                    className={`mt-1 truncate text-[11px] font-semibold tabular-nums ${
                      isPicked ? 'text-teal-50/95' : 'text-teal-700 dark:text-teal-300'
                    }`}
                  >
                    {formatMoney(service.price)}
                  </span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() =>
                setNewAppt((prev) => ({
                  ...prev,
                  customService: !prev.customService,
                  procedure_name: !prev.customService
                    ? ''
                    : (prev.selectedServices || []).map((item) => item.name).join(', '),
                }))
              }
              className={`flex min-w-0 items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-bold transition active:scale-[0.98] ${
                newAppt.customService
                  ? 'border border-teal-500 bg-linear-to-br from-teal-600 to-cyan-600 text-white shadow-md shadow-teal-600/25 dark:border-teal-400'
                  : 'border-2 border-dashed border-teal-300/90 bg-teal-50/55 text-teal-800 hover:border-teal-400 hover:bg-teal-50 dark:border-teal-400/35 dark:bg-teal-500/10 dark:text-teal-200'
              }`}
            >
              <PlusCircle className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{t('customService')}</span>
            </button>
          </div>
        </div>

        {newAppt.customService && (
          <div className="mt-3.5 box-border w-full min-w-0 max-w-full">
            <label
              htmlFor="appointment-service-name"
              className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-200"
            >
              {t('serviceName')}
            </label>
            <input
              id="appointment-service-name"
              type="text"
              value={newAppt.procedure_name}
              onChange={(e) => setNewAppt({ ...newAppt, procedure_name: e.target.value })}
              placeholder={t('exampleTreatment')}
              className={`${INPUT_WELL_CLASS} px-3.5 py-2.5 scroll-mt-24 scroll-mb-36`}
              required
            />
          </div>
        )}

        <div className="mt-3.5 border-t border-slate-100 pt-3.5 dark:border-white/10">
          <label
            htmlFor="appointment-service-price"
            className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-200"
          >
            {t('servicePrice')}
          </label>
          <div className="relative">
            <span className={ICON_CHIP_CLASS}>
              <Banknote className="h-4 w-4" />
            </span>
            <input
              id="appointment-service-price"
              type="number"
              min="0"
              step="0.01"
              value={newAppt.price}
              onChange={(e) => setNewAppt({ ...newAppt, price: e.target.value })}
              placeholder={t('examplePrice')}
              className={`${INPUT_WELL_CLASS} py-2.5 pl-12 pr-20 scroll-mt-24 scroll-mb-36 font-bold tabular-nums placeholder:font-normal`}
              required
            />
            <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg border border-slate-200/90 bg-white px-2.5 py-1 text-xs font-bold text-slate-600 shadow-2xs dark:border-white/12 dark:bg-slate-900 dark:text-slate-300">
              {t('currency')}
            </span>
          </div>
        </div>
      </section>

      {/* Card 4: Note / Complaint */}
      <section className={SECTION_CARD_CLASS}>
        <div className={SECTION_HEADER_CLASS}>
          <label
            htmlFor="appointment-note"
            className="flex min-w-0 items-center gap-2 text-[13px] font-bold text-slate-800 dark:text-slate-100"
          >
            <StepBadge number={4} done={hasNote} optional />
            <span className="truncate">{t('noteComplaint')}</span>
          </label>
          <span className="shrink-0 rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500 dark:border-white/12 dark:bg-white/10 dark:text-slate-300">
            {optionalLabel}
          </span>
        </div>

        <div className="relative box-border w-full min-w-0 max-w-full">
          <span className="pointer-events-none absolute left-2.5 top-2.5 z-10 flex h-8 w-8 items-center justify-center rounded-xl border border-teal-200/75 bg-white text-teal-600 shadow-2xs dark:border-teal-400/25 dark:bg-slate-900 dark:text-teal-300">
            <FileText className="h-4 w-4" />
          </span>
          <textarea
            id="appointment-note"
            rows="3"
            placeholder={t('exampleNote')}
            value={newAppt.complaint_or_note}
            onChange={(e) => setNewAppt({ ...newAppt, complaint_or_note: e.target.value })}
            onFocus={(e) => {
              const submitBtn = e.currentTarget.form?.querySelector('button[type="submit"]');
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
            className={`${INPUT_WELL_CLASS} min-h-[84px] resize-none py-2.5 pl-12 pr-3.5 scroll-mt-24 scroll-mb-36`}
          />
        </div>
      </section>

      {/* Live Summary Card */}
      {selectedNewApptPatient && hasServiceChoice && hasPrice && (
        <div className="flex items-center justify-between gap-3 rounded-[22px] border border-teal-300/80 bg-linear-to-r from-teal-50/95 via-white to-cyan-50/90 px-4 py-3 shadow-[0_8px_22px_-12px_rgba(13,148,136,0.3)] dark:border-teal-400/30 dark:from-[#0f2e38] dark:via-[#0d222d] dark:to-[#0f2a38]">
          <div className="min-w-0">
            <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
              {selectedNewApptPatient.full_name}
            </p>
            <p className="mt-0.5 truncate text-[11px] font-medium text-slate-600 dark:text-slate-300">
              {summaryServicesText}
            </p>
          </div>
          <span className="shrink-0 text-sm font-extrabold tabular-nums text-teal-700 dark:text-teal-300">
            {formatMoney(newAppt.price)}
          </span>
        </div>
      )}

      {/* Submit CTA */}
      <div className="pt-1 pb-4">
        <SaveActionButton
          type="submit"
          isLoading={isCreatingAppointment}
          label={t('saveAppointment')}
          loadingLabel={t('saving')}
          doneLabel={t('saved')}
          icon={<CalendarPlus className="h-4 w-4 text-white" />}
          className="relative box-border flex min-h-[52px] w-full min-w-0 max-w-full scroll-mb-6 items-center justify-center gap-2 overflow-visible rounded-2xl bg-linear-to-r from-teal-600 to-cyan-600 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-teal-600/28 hover:from-teal-500 hover:to-cyan-500 dark:from-teal-500 dark:to-cyan-500 dark:hover:from-teal-400 dark:hover:to-cyan-400"
        />
      </div>
    </form>
  );
}
