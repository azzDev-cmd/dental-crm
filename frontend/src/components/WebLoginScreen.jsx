import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Download, KeyRound, Lock, RefreshCw, Send } from 'lucide-react';
import { dentalApi, getActiveClinicSlug } from '../api';
import { UzbekPhoneInput } from './SmartInputs';

export default function WebLoginScreen({
  t,
  onLoginSuccess,
  pwaInstall,
}) {
  const [mode, setMode] = useState('password'); // 'password' | 'otp'
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [clinicSlug, setClinicSlug] = useState(() => getActiveClinicSlug() || '');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [clinicsChoice, setClinicsChoice] = useState([]);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    if (isBusy) return;
    setError('');
    setNotice('');
    setIsBusy(true);
    try {
      const res = await dentalApi.webLogin({
        phone: phone.trim(),
        password,
        ...(clinicSlug.trim() ? { clinic_slug: clinicSlug.trim().toLowerCase() } : {}),
      });
      if (res?.data?.token) {
        onLoginSuccess?.(res.data);
      }
    } catch (err) {
      const data = err?.response?.data;
      if (Array.isArray(data?.clinics) && data.clinics.length > 0) {
        setClinicsChoice(data.clinics);
      }
      setError(data?.error || t('webLoginFailed'));
    } finally {
      setIsBusy(false);
    }
  };

  const handleRequestOtp = async () => {
    if (isBusy) return;
    setError('');
    setNotice('');
    setIsBusy(true);
    try {
      const res = await dentalApi.requestWebOtp({
        phone: phone.trim(),
        ...(clinicSlug.trim() ? { clinic_slug: clinicSlug.trim().toLowerCase() } : {}),
      });
      if (res?.data?.clinic_slug) {
        setClinicSlug(res.data.clinic_slug);
      }
      setOtpSent(true);
      setClinicsChoice([]);
      setNotice(
        res?.data?.dev_code
          ? `${t('webLoginOtpSent')} (DEV: ${res.data.dev_code})`
          : t('webLoginOtpSent')
      );
    } catch (err) {
      const data = err?.response?.data;
      if (Array.isArray(data?.clinics) && data.clinics.length > 0) {
        setClinicsChoice(data.clinics);
      }
      setError(data?.error || t('webLoginFailed'));
    } finally {
      setIsBusy(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    if (isBusy) return;
    setError('');
    setNotice('');
    setIsBusy(true);
    try {
      const res = await dentalApi.verifyWebOtp({
        phone: phone.trim(),
        code: otpCode.trim(),
        ...(clinicSlug.trim() ? { clinic_slug: clinicSlug.trim().toLowerCase() } : {}),
      });
      if (res?.data?.token) {
        onLoginSuccess?.(res.data);
      }
    } catch (err) {
      const data = err?.response?.data;
      setError(data?.error || t('webLoginFailed'));
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div className="app-shell flex min-h-dvh w-full items-center justify-center px-4 py-8 text-slate-900 dark:text-slate-100">
      <div className="glass-card w-full max-w-sm space-y-5 rounded-3xl p-6 shadow-xl">
        <div className="flex flex-col items-center text-center">
          <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-500 to-cyan-600 text-white shadow-md shadow-teal-600/25">
            <img src="/icons/icon.svg" alt="Dental CRM" className="h-14 w-14 rounded-2xl" />
          </div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">{t('webLoginTitle')}</h1>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{t('webLoginSubtitle')}</p>
        </div>

        {/* Mode toggle */}
        <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-slate-200/80 bg-white/60 p-1 dark:border-white/10 dark:bg-slate-950/45">
          <button
            type="button"
            onClick={() => {
              setMode('password');
              setError('');
              setNotice('');
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-xs font-semibold transition ${
              mode === 'password'
                ? 'bg-white text-teal-700 shadow-sm dark:bg-white/15 dark:text-teal-300'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Lock className="h-3.5 w-3.5" />
            <span>{t('webLoginPasswordTab')}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('otp');
              setError('');
              setNotice('');
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-xs font-semibold transition ${
              mode === 'otp'
                ? 'bg-white text-sky-700 shadow-sm dark:bg-white/15 dark:text-sky-300'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Send className="h-3.5 w-3.5" />
            <span>{t('webLoginOtpTab')}</span>
          </button>
        </div>

        {notice && (
          <p
            role="status"
            className="flex items-center gap-2 rounded-2xl border border-emerald-300/60 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-700 dark:border-emerald-400/20 dark:text-emerald-300"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </p>
        )}
        {error && (
          <p
            role="alert"
            className="flex items-center gap-2 rounded-2xl border border-rose-200/80 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:border-rose-400/25 dark:text-rose-300"
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </p>
        )}

        <form
          onSubmit={mode === 'password' ? handlePasswordSubmit : handleVerifyOtp}
          className="space-y-3"
        >
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              {t('webLoginPhoneLabel')}
            </label>
            <UzbekPhoneInput
              value={phone}
              onChange={(val) => setPhone(val)}
              required
              className="w-full rounded-xl border border-slate-200/85 bg-white/80 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-500 dark:border-white/14 dark:bg-slate-950/60 dark:text-white"
            />
          </div>

          {clinicsChoice.length > 0 && (
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                {t('webLoginChooseClinic')}
              </label>
              <select
                value={clinicSlug}
                onChange={(e) => setClinicSlug(e.target.value)}
                className="w-full rounded-xl border border-slate-200/85 bg-white/80 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-500 dark:border-white/14 dark:bg-slate-950/60 dark:text-white"
              >
                <option value="">{t('webLoginChooseClinic')}</option>
                {clinicsChoice.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.name} ({c.slug})
                  </option>
                ))}
              </select>
            </div>
          )}

          {clinicsChoice.length === 0 && (
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                {t('webLoginClinicSlug')}
              </label>
              <input
                type="text"
                value={clinicSlug}
                onChange={(e) => setClinicSlug(e.target.value)}
                placeholder={t('webLoginClinicSlugHint')}
                className="w-full rounded-xl border border-slate-200/85 bg-white/80 px-3 py-2.5 text-xs text-slate-900 outline-none focus:border-teal-500 dark:border-white/14 dark:bg-slate-950/60 dark:text-white"
              />
            </div>
          )}

          {mode === 'password' ? (
            <>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  {t('webLoginPasswordLabel')}
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-200/85 bg-white/80 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-500 dark:border-white/14 dark:bg-slate-950/60 dark:text-white"
                />
              </div>
              <button
                type="submit"
                disabled={isBusy}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-teal-600 to-cyan-600 px-4 py-3 text-sm font-bold text-white shadow-md shadow-teal-600/20 transition hover:from-teal-700 hover:to-cyan-700 disabled:opacity-60"
              >
                {isBusy ? <RefreshCw className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
                <span>{t('webLoginSubmit')}</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={handleRequestOtp}
                disabled={isBusy || !phone.trim()}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border border-sky-300/80 bg-sky-500/12 px-4 py-2.5 text-xs font-bold text-sky-700 transition hover:bg-sky-500/20 disabled:opacity-60 dark:border-sky-400/25 dark:text-sky-300"
              >
                {isBusy ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                <span>{t('webLoginSendOtp')}</span>
              </button>
              {otpSent && (
                <>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      {t('webLoginOtpCodeLabel')}
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="123456"
                      className="w-full rounded-xl border border-slate-200/85 bg-white/80 px-3 py-2.5 text-center font-mono text-lg font-bold tracking-[0.35em] text-slate-900 outline-none focus:border-sky-500 dark:border-white/14 dark:bg-slate-950/60 dark:text-white"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={isBusy || otpCode.length !== 6}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-sky-600 to-teal-600 px-4 py-3 text-sm font-bold text-white shadow-md transition hover:from-sky-700 hover:to-teal-700 disabled:opacity-60"
                  >
                    {isBusy ? <RefreshCw className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
                    <span>{t('webLoginVerifyOtp')}</span>
                  </button>
                </>
              )}
            </>
          )}
        </form>

        {pwaInstall?.canInstall && (
          <button
            type="button"
            onClick={() => void pwaInstall.promptInstall()}
            className="flex w-full items-center justify-center gap-2 rounded-2xl border border-teal-200/80 bg-teal-500/10 px-4 py-2 text-xs font-semibold text-teal-800 transition hover:bg-teal-500/20 dark:border-teal-400/25 dark:text-teal-200"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{t('pwaInstallBtn')}</span>
          </button>
        )}
      </div>
    </div>
  );
}
