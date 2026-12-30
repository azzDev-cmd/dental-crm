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
  const selectedNewApptPatient = patients.find(
    (p) => String(p.id) === String(newAppt.patient_id)
  );
  const activeServices = catalogServices.filter((service) => service.is_active !== false);
  const activeDoctors = clinicMembers.filter((m) => m.is_active !== false && m.role !== 'RECEPTIONIST');

  const applyQuickTime = (preset) => {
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
    setNewAppt((prev) => ({ ...prev, appointment_time: getLocalDateTimeValue(base) }));
  };

  return (
    <form
      onSubmit={handleCreateAppointment}
      className="appointment-form box-border mx-auto w-full min-w-0 max-w-md shrink-0 space-y-3"
    >
      <div className="glass-card box-border w-full min-w-0 max-w-full overflow-hidden rounded-3xl">
        <div className="relative overflow-hidden bg-linear-to-br from-teal-600 via-teal-700 to-cyan-700 px-5 py-4 text-white">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -right-8 -top-10 h-28 w-28 rounded-full bg-[radial-gradient(circle,rgba(255,255,255,0.25)_0%,rgba(255,255,255,0)_70%)]"
          />
          <div className="relative z-10 flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-white/25 bg-white/15 backdrop-blur-sm">
                <CalendarPlus className="h-5 w-5 text-white" />
              </span>
              <div className="min-w-0">
                <h2 className="truncate text-lg font-bold leading-snug text-white">
                  {t('newAppointmentTitle')}
                </h2>
                <p className="truncate text-xs text-teal-50/90">
                  {t('appointmentSubtitle')}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={openPatientModal}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-white/30 bg-white/18 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-white/28 active:scale-95"
            >
              <PlusCircle className="h-3.5 w-3.5" />
              <span>{t('addPatient')}</span>
            </button>
          </div>
        </div>

        <div className="space-y-4 p-4 sm:p-5">
          <div className="box-border w-full min-w-0 max-w-full">
            <label
              htmlFor="appointment-patient"
              className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              <span className="flex h-4.5 w-4.5 items-center justify-center rounded-full bg-sky-500/15 text-[11px] font-bold text-sky-700 dark:bg-sky-400/20 dark:text-sky-300">
                1
              </span>
              {t('selectPatient')}
            </label>
            <div className="relative box-border w-full min-w-0 max-w-full">
              <User className="pointer-events-none absolute left-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-sky-600 dark:text-sky-400" />
              <select
                id="appointment-patient"
                value={newAppt.patient_id}
                onChange={(e) => setNewAppt({ ...newAppt, patient_id: e.target.value })}
                className="box-border block min-h-[44px] w-full min-w-0 max-w-full appearance-none truncate rounded-2xl border border-slate-200/85 bg-white/80 py-2 pl-10 pr-8 scroll-mt-24 scroll-mb-36 text-[16px] text-slate-900 outline-none transition focus:border-sky-500 focus:bg-white focus:ring-2 focus:ring-sky-500/25 dark:border-white/14 dark:bg-slate-950/60 dark:text-white dark:focus:bg-slate-950/85"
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
              <div className="mt-2 flex items-center justify-between gap-2.5 rounded-2xl border border-teal-200/75 bg-teal-50/65 px-3 py-2 dark:border-teal-400/20 dark:bg-teal-500/10">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-linear-to-br from-teal-500 to-cyan-600 text-xs font-bold text-white shadow-xs">
                    {getInitials(selectedNewApptPatient.full_name)}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                      {selectedNewApptPatient.full_name}
                    </p>
                    <p className="truncate text-[11px] text-slate-600 dark:text-slate-300">
                      {formatUzbekPhoneDisplay(selectedNewApptPatient.phone)}
                    </p>
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                    Number(selectedNewApptPatient.balance_due || 0) < 0
                      ? 'bg-rose-500/15 text-rose-700 dark:bg-rose-400/20 dark:text-rose-300'
                      : 'bg-emerald-500/15 text-emerald-700 dark:bg-emerald-400/20 dark:text-emerald-300'
                  }`}
                >
                  {formatBalance(selectedNewApptPatient.balance_due, language, t('currency'))}
                </span>
              </div>
            )}
          </div>

          {activeDoctors.length > 0 && (
            <div className="box-border w-full min-w-0 max-w-full">
              <label
                htmlFor="appointment-doctor"
                className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                <Stethoscope className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
                <span>{t('doctorLabel')}</span>
              </label>
              <div className="relative">
                <select
                  id="appointment-doctor"
                  value={newAppt.doctor_id}
                  onChange={(e) => setNewAppt({ ...newAppt, doctor_id: e.target.value })}
                  className="box-border block min-h-[44px] w-full min-w-0 max-w-full appearance-none rounded-2xl border border-slate-200/85 bg-white/80 py-2 pl-3.5 pr-9 text-[15px] text-slate-900 outline-none transition focus:border-teal-500 focus:bg-white focus:ring-2 focus:ring-teal-500/25 dark:border-white/14 dark:bg-slate-950/60 dark:text-white"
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

          <div className="box-border w-full min-w-0 max-w-full">
            <label
              htmlFor="appointment-time"
              className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              <span className="flex h-4.5 w-4.5 items-center justify-center rounded-full bg-sky-500/15 text-[11px] font-bold text-sky-700 dark:bg-sky-400/20 dark:text-sky-300">
                2
              </span>
              {t('appointmentTime')}
            </label>
            <div className="relative box-border w-full min-w-0 max-w-full overflow-hidden rounded-2xl">
              <Clock className="pointer-events-none absolute left-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-sky-600 dark:text-sky-400" />
              <input
                id="appointment-time"
                type="datetime-local"
                value={newAppt.appointment_time}
                onChange={(e) => setNewAppt({ ...newAppt, appointment_time: e.target.value })}
                className="box-border block min-h-[44px] w-full min-w-0 max-w-full appearance-none rounded-2xl border border-slate-200/85 bg-white/80 py-2 pl-10 pr-3 scroll-mt-24 scroll-mb-36 text-[16px] text-slate-900 outline-none transition focus:border-sky-500 focus:bg-white focus:ring-2 focus:ring-sky-500/25 dark:border-white/14 dark:bg-slate-950/60 dark:text-white dark:focus:bg-slate-950/85"
                required
              />
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {[
                { id: 'plus1h', label: '+1 soat' },
                { id: 'today14', label: '14:00' },
                { id: 'today16', label: '16:00' },
                { id: 'tomorrow10', label: 'Ertaga 10:00' },
              ].map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyQuickTime(preset.id)}
                  className="rounded-xl border border-slate-200/85 bg-white/70 px-2.5 py-1 text-xs font-semibold text-slate-700 transition hover:border-sky-400 hover:bg-sky-50 hover:text-sky-700 active:scale-95 dark:border-white/12 dark:bg-slate-950/55 dark:text-slate-200 dark:hover:border-sky-400/50 dark:hover:bg-sky-500/15 dark:hover:text-sky-300"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="box-border w-full min-w-0 max-w-full">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                <span className="flex h-4.5 w-4.5 items-center justify-center rounded-full bg-sky-500/15 text-[11px] font-bold text-sky-700 dark:bg-sky-400/20 dark:text-sky-300">
                  3
                </span>
                {t('service')}
              </span>
            </div>

            <div className="box-border w-full min-w-0 max-w-full space-y-3 rounded-2xl border border-slate-200/80 bg-white/55 p-3 dark:border-white/12 dark:bg-slate-950/50">
              <div className="grid grid-cols-2 gap-2">
                {activeServices.map((service) => {
                  const selectedList = Array.isArray(newAppt.selectedServices)
                    ? newAppt.selectedServices
                    : [];
                  const isPicked = selectedList.some((item) => item.name === service.name);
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
                      className={`flex min-w-0 flex-col items-start justify-between rounded-xl border px-3 py-2 text-left transition active:scale-[0.98] ${
                        isPicked
                          ? 'border-sky-500 bg-sky-600 text-white shadow-xs shadow-sky-600/25 dark:border-sky-400 dark:bg-sky-500'
                          : 'border-slate-200/85 bg-white/80 text-slate-800 hover:border-sky-300 hover:bg-white dark:border-white/12 dark:bg-slate-900/70 dark:text-slate-100 dark:hover:border-sky-400/40'
                      }`}
                    >
                      <span className="flex w-full items-center justify-between gap-1.5">
                        <span className="truncate text-xs font-bold leading-snug">
                          {getCatalogServiceLabel(service, t)}
                        </span>
                        {isPicked && <Check className="h-3.5 w-3.5 shrink-0" />}
                      </span>
                      <span
                        className={`mt-0.5 truncate text-[11px] font-medium ${
                          isPicked ? 'text-teal-50/90' : 'text-slate-500 dark:text-slate-400'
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
                  className={`flex min-w-0 items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition active:scale-[0.98] ${
                    newAppt.customService
                      ? 'border-sky-500 bg-sky-600 text-white shadow-xs shadow-sky-600/25 dark:border-sky-400 dark:bg-sky-500'
                      : 'border-dashed border-slate-300 bg-white/60 text-slate-600 hover:border-sky-400 hover:text-sky-700 dark:border-white/20 dark:bg-slate-900/50 dark:text-slate-300'
                  }`}
                >
                  <PlusCircle className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{t('customService')}</span>
                </button>
              </div>

              {newAppt.customService && (
                <div className="box-border w-full min-w-0 max-w-full">
                  <label
                    htmlFor="appointment-service-name"
                    className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300"
                  >
                    {t('serviceName')}
                  </label>
                  <input
                    id="appointment-service-name"
                    type="text"
                    value={newAppt.procedure_name}
                    onChange={(e) => setNewAppt({ ...newAppt, procedure_name: e.target.value })}
                    placeholder={t('exampleTreatment')}
                    className="box-border block min-h-[42px] w-full min-w-0 max-w-full rounded-xl border border-slate-200/85 bg-white/85 px-3 py-2 scroll-mt-24 scroll-mb-36 text-[16px] text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:ring-2 focus:ring-sky-500/25 dark:border-white/14 dark:bg-slate-950/70 dark:text-white dark:placeholder:text-slate-400 dark:focus:bg-slate-950/90"
                    required
                  />
                </div>
              )}

              <div className="box-border w-full min-w-0 max-w-full">
                <label
                  htmlFor="appointment-service-price"
                  className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300"
                >
                  {t('servicePrice')}
                </label>
                <div className="relative">
                  <Banknote className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sky-600 dark:text-sky-400" />
                  <input
                    id="appointment-service-price"
                    type="number"
                    min="0"
                    step="0.01"
                    value={newAppt.price}
                    onChange={(e) => setNewAppt({ ...newAppt, price: e.target.value })}
                    placeholder={t('examplePrice')}
                    className="box-border block min-h-[42px] w-full min-w-0 max-w-full rounded-xl border border-slate-200/85 bg-white/85 py-2 pl-9 pr-14 scroll-mt-24 scroll-mb-36 text-[16px] font-semibold text-slate-900 outline-none transition placeholder:font-normal placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:ring-2 focus:ring-sky-500/25 dark:border-white/14 dark:bg-slate-950/70 dark:text-white dark:placeholder:text-slate-400 dark:focus:bg-slate-950/90"
                    required
                  />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {t('currency')}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="box-border w-full min-w-0 max-w-full">
            <label
              htmlFor="appointment-note"
              className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              <span className="flex h-4.5 w-4.5 items-center justify-center rounded-full bg-sky-500/15 text-[11px] font-bold text-sky-700 dark:bg-sky-400/20 dark:text-sky-300">
                4
              </span>
              {t('noteComplaint')}
            </label>
            <div className="relative box-border w-full min-w-0 max-w-full">
              <FileText className="pointer-events-none absolute left-3 top-3.5 z-10 h-4 w-4 text-sky-600 dark:text-sky-400" />
              <textarea
                id="appointment-note"
                rows="2"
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
                className="box-border block h-16 w-full min-w-0 max-w-full resize-none rounded-2xl border border-slate-200/85 bg-white/80 py-2 pl-10 pr-3 scroll-mt-24 scroll-mb-36 text-[16px] text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:ring-2 focus:ring-sky-500/25 dark:border-white/14 dark:bg-slate-950/60 dark:text-white dark:placeholder:text-slate-400 dark:focus:bg-slate-950/85"
              />
            </div>
          </div>
        </div>
      </div>

      {selectedNewApptPatient &&
        ((newAppt.selectedServices?.length || 0) > 0 || newAppt.procedure_name.trim()) &&
        newAppt.price && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-teal-200/80 bg-white/80 px-3.5 py-2.5 text-xs shadow-xs dark:border-teal-400/20 dark:bg-slate-900/80">
          <div className="min-w-0 truncate text-slate-700 dark:text-slate-200">
            <span className="font-bold text-slate-900 dark:text-white">
              {selectedNewApptPatient.full_name}
            </span>
            <span className="mx-1.5 text-slate-400">•</span>
            <span>
              {[
                ...(newAppt.selectedServices || []).map((s) => s.name),
                ...(newAppt.customService && newAppt.procedure_name.trim()
                  ? [newAppt.procedure_name.trim()]
                  : []),
              ].join(', ')}
            </span>
          </div>
          <span className="shrink-0 font-bold text-sky-700 dark:text-sky-300">
            {formatMoney(newAppt.price)}
          </span>
        </div>
      )}

      <div className="pt-0.5 pb-1">
        <SaveActionButton
          type="submit"
          isLoading={isCreatingAppointment}
          label={t('saveAppointment')}
          loadingLabel={t('saving')}
          doneLabel={t('saved')}
          icon={<CalendarPlus className="h-4 w-4 text-white" />}
          className="relative box-border flex min-h-[48px] w-full min-w-0 max-w-full scroll-mb-6 items-center justify-center gap-2 overflow-visible rounded-2xl bg-linear-to-r from-teal-600 to-cyan-600 px-4 py-3 text-sm font-semibold text-white shadow-md shadow-teal-600/25 hover:from-teal-500 hover:to-cyan-500 dark:from-teal-500 dark:to-cyan-500 dark:hover:from-teal-400 dark:hover:to-cyan-400"
        />
      </div>
    </form>
  );
}
