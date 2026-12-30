import React, { useState } from 'react';
import { AlertCircle, RefreshCw, Sparkles } from 'lucide-react';
import { dentalApi, saveCachedProfile } from '../api';
import { UzbekPhoneInput } from './SmartInputs';

export default function ClinicFirstRunSetupModal({
  t,
  sharedProfile,
  onCompleted,
  onSkip,
}) {
  const [clinicName, setClinicName] = useState(sharedProfile?.clinic_name || 'Dental CRM');
  const [doctorName, setDoctorName] = useState(
    sharedProfile?.doctor_name && sharedProfile.doctor_name !== 'Dr. Azizbek'
      ? sharedProfile.doctor_name
      : ''
  );
  const [specialty, setSpecialty] = useState(sharedProfile?.specialty || 'Stomatolog-terapevt');
  const [phone, setPhone] = useState(sharedProfile?.phone || '');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSaving || !clinicName.trim() || !doctorName.trim()) return;
    setError('');
    setIsSaving(true);
    try {
      const res = await dentalApi.updateProfile({
        clinic_name: clinicName.trim(),
        doctor_name: doctorName.trim(),
        specialty: specialty.trim() || 'Stomatolog-terapevt',
        phone: phone.trim(),
      });
      if (res?.data) {
        saveCachedProfile(res.data);
        onCompleted?.(res.data);
      }
    } catch (err) {
      setError(err?.response?.data?.error || t('saveFailed') || 'Error');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[65] flex items-center justify-center bg-slate-950/45 px-4 backdrop-blur-sm">
      <div className="glass-card w-full max-w-sm space-y-4 rounded-3xl p-5 shadow-2xl">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-teal-500/15 text-teal-700 dark:text-teal-300">
            <Sparkles className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">{t('firstSetupTitle')}</h2>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">{t('firstSetupSubtitle')}</p>
          </div>
        </div>

        {error && (
          <p role="alert" className="flex items-center gap-2 rounded-2xl border border-rose-200/80 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:border-rose-400/25 dark:text-rose-300">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </p>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              {t('webSignupClinicName')}
            </label>
            <input
              type="text"
              required
              value={clinicName}
              onChange={(e) => setClinicName(e.target.value)}
              className="w-full rounded-xl border border-slate-200/85 bg-white/85 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-500 dark:border-white/14 dark:bg-slate-950/60 dark:text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              {t('webSignupDoctorName')}
            </label>
            <input
              type="text"
              required
              value={doctorName}
              onChange={(e) => setDoctorName(e.target.value)}
              placeholder="Dr. ..."
              className="w-full rounded-xl border border-slate-200/85 bg-white/85 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-500 dark:border-white/14 dark:bg-slate-950/60 dark:text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              {t('webSignupSpecialty')}
            </label>
            <input
              type="text"
              value={specialty}
              onChange={(e) => setSpecialty(e.target.value)}
              className="w-full rounded-xl border border-slate-200/85 bg-white/85 px-3 py-2 text-xs text-slate-900 outline-none focus:border-teal-500 dark:border-white/14 dark:bg-slate-950/60 dark:text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              {t('webLoginPhoneLabel')}
            </label>
            <UzbekPhoneInput
              value={phone}
              onChange={(val) => setPhone(val)}
              className="w-full rounded-xl border border-slate-200/85 bg-white/85 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-500 dark:border-white/14 dark:bg-slate-950/60 dark:text-white"
            />
          </div>

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onSkip}
              disabled={isSaving}
              className="flex-1 rounded-2xl border border-slate-200/85 px-3 py-2.5 text-xs font-semibold text-slate-600 dark:border-white/15 dark:text-slate-300"
            >
              {t('firstSetupSkip')}
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="flex flex-[1.5] items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-r from-teal-600 to-cyan-600 px-3 py-2.5 text-xs font-bold text-white shadow-sm hover:from-teal-700 hover:to-cyan-700 disabled:opacity-60"
            >
              {isSaving && <RefreshCw className="h-3.5 w-3.5 animate-spin" />}
              <span>{t('firstSetupSave')}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
