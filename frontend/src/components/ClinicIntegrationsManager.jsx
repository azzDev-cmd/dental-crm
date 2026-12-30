import React, { useEffect, useState } from 'react';
import { Check, CheckCircle2, Copy, CreditCard, Link2, RefreshCw, Send } from 'lucide-react';
import { dentalApi } from '../api';
import SaveActionButton from './SaveActionButton';

export default function ClinicIntegrationsManager({ t }) {
  const [data, setData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isRegistering, setIsRegistering] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [copiedKey, setCopiedKey] = useState('');

  const [draft, setDraft] = useState({
    telegram_bot_username: '',
    telegram_bot_token: '',
    telegram_webhook_secret: '',
    payme_merchant_id: '',
    payme_secret_key: '',
    payme_test_key: '',
    click_service_id: '',
    click_merchant_id: '',
    click_merchant_user_id: '',
    click_secret_key: '',
  });

  const hydrate = (payload) => {
    setData(payload);
    setDraft({
      telegram_bot_username: payload?.telegram_bot_username || '',
      telegram_bot_token: '',
      telegram_webhook_secret: '',
      payme_merchant_id: payload?.payme_merchant_id || '',
      payme_secret_key: '',
      payme_test_key: '',
      click_service_id: payload?.click_service_id || '',
      click_merchant_id: payload?.click_merchant_id || '',
      click_merchant_user_id: payload?.click_merchant_user_id || '',
      click_secret_key: '',
    });
  };

  useEffect(() => {
    let active = true;
    dentalApi
      .getIntegrations()
      .then((res) => {
        if (active && res?.data) hydrate(res.data);
      })
      .catch(() => {
        if (active) setError(t('integrationsSaveFailed'));
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [t]);

  const handleCopy = async (key, value) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(''), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (isSaving) return;
    setError('');
    setNotice('');
    setIsSaving(true);
    try {
      const payload = {
        telegram_bot_username: draft.telegram_bot_username.trim(),
        payme_merchant_id: draft.payme_merchant_id.trim(),
        click_service_id: draft.click_service_id.trim(),
        click_merchant_id: draft.click_merchant_id.trim(),
        click_merchant_user_id: draft.click_merchant_user_id.trim(),
      };
      if (draft.telegram_bot_token.trim()) payload.telegram_bot_token = draft.telegram_bot_token.trim();
      if (draft.telegram_webhook_secret.trim()) payload.telegram_webhook_secret = draft.telegram_webhook_secret.trim();
      if (draft.payme_secret_key.trim()) payload.payme_secret_key = draft.payme_secret_key.trim();
      if (draft.payme_test_key.trim()) payload.payme_test_key = draft.payme_test_key.trim();
      if (draft.click_secret_key.trim()) payload.click_secret_key = draft.click_secret_key.trim();

      const res = await dentalApi.updateIntegrations(payload);
      if (res?.data) hydrate(res.data);
      setNotice(t('saved'));
    } catch (err) {
      setError(err?.response?.data?.error || t('integrationsSaveFailed'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleRegisterWebhook = async () => {
    if (isRegistering) return;
    setError('');
    setNotice('');
    setIsRegistering(true);
    try {
      const res = await dentalApi.registerClinicWebhook();
      if (res?.data?.integrations) hydrate(res.data.integrations);
      if (res?.data?.ok) {
        setNotice(t('webhookRegistered'));
      } else {
        setError(t('integrationsSaveFailed'));
      }
    } catch (err) {
      setError(err?.response?.data?.error || t('integrationsSaveFailed'));
    } finally {
      setIsRegistering(false);
    }
  };

  const renderCopyRow = (key, label, value) => {
    if (!value) return null;
    const copied = copiedKey === key;
    return (
      <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/75 bg-white/55 px-2.5 py-2 dark:border-white/10 dark:bg-slate-950/45">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            {label}
          </p>
          <p className="truncate text-xs font-mono text-slate-800 dark:text-slate-200">{value}</p>
        </div>
        <button
          type="button"
          onClick={() => handleCopy(key, value)}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-sky-200/80 bg-sky-500/10 px-2 py-1 text-[11px] font-semibold text-sky-700 transition hover:bg-sky-500/20 dark:border-sky-400/25 dark:text-sky-300"
        >
          {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
          <span>{copied ? t('copiedShort') : 'Copy'}</span>
        </button>
      </div>
    );
  };

  if (isLoading) {
    return <p className="py-2 text-xs text-slate-500 dark:text-slate-400">...</p>;
  }

  return (
    <form onSubmit={handleSave} className="space-y-4">
      <p className="text-xs text-slate-600 dark:text-slate-300">{t('integrationsSubtitle')}</p>

      {data?.shared_bot_link && renderCopyRow('shared-link', t('sharedBotLinkLabel'), data.shared_bot_link)}

      {notice && (
        <p role="status" className="flex items-center gap-1.5 rounded-2xl border border-emerald-300/60 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-700 dark:border-emerald-400/20 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-2xl border border-rose-200/70 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:border-rose-400/20 dark:text-rose-300">
          {error}
        </p>
      )}

      {/* White-label Telegram Bot */}
      <div className="space-y-2.5 rounded-2xl border border-slate-200/75 bg-white/55 p-3 dark:border-white/10 dark:bg-slate-950/45">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
            <Send className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
            {t('whiteLabelBotTitle')}
          </span>
          <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${data?.has_telegram_bot_token ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-slate-500/15 text-slate-600 dark:text-slate-300'}`}>
            {data?.has_telegram_bot_token ? t('configuredBadge') : t('demoModeBadge')}
          </span>
        </div>
        <input
          type="text"
          value={draft.telegram_bot_username}
          onChange={(e) => setDraft((prev) => ({ ...prev, telegram_bot_username: e.target.value }))}
          placeholder={t('botUsernameLabel')}
          className="w-full rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2 text-xs text-slate-900 outline-none focus:border-sky-500 dark:border-white/14 dark:bg-slate-950/60 dark:text-white"
        />
        <input
          type="password"
          value={draft.telegram_bot_token}
          onChange={(e) => setDraft((prev) => ({ ...prev, telegram_bot_token: e.target.value }))}
          placeholder={data?.has_telegram_bot_token ? `${t('secretSavedPlaceholder')} (${data.telegram_bot_token_masked})` : t('botTokenLabel')}
          className="w-full rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2 text-xs text-slate-900 outline-none focus:border-sky-500 dark:border-white/14 dark:bg-slate-950/60 dark:text-white"
        />
        {data?.telegram_webhook_url && renderCopyRow('tg-webhook', 'Telegram Webhook URL', data.telegram_webhook_url)}
        {data?.has_telegram_bot_token && (
          <button
            type="button"
            onClick={handleRegisterWebhook}
            disabled={isRegistering}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-sky-200/80 bg-sky-500/10 px-3 py-2 text-xs font-semibold text-sky-700 transition hover:bg-sky-500/20 disabled:opacity-60 dark:border-sky-400/25 dark:text-sky-300"
          >
            {isRegistering ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Link2 className="h-3.5 w-3.5" />}
            <span>{t('registerWebhookBtn')}</span>
          </button>
        )}
      </div>

      {/* Payme settings */}
      <div className="space-y-2.5 rounded-2xl border border-slate-200/75 bg-white/55 p-3 dark:border-white/10 dark:bg-slate-950/45">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
            <CreditCard className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
            {t('paymeSettingsTitle')}
          </span>
          <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${data?.payme_configured ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-slate-500/15 text-slate-600 dark:text-slate-300'}`}>
            {data?.payme_configured ? t('configuredBadge') : t('demoModeBadge')}
          </span>
        </div>
        <input
          type="text"
          value={draft.payme_merchant_id}
          onChange={(e) => setDraft((prev) => ({ ...prev, payme_merchant_id: e.target.value }))}
          placeholder="Payme Merchant ID"
          className="w-full rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2 text-xs text-slate-900 outline-none focus:border-teal-500 dark:border-white/14 dark:bg-slate-950/60 dark:text-white"
        />
        <input
          type="password"
          value={draft.payme_secret_key}
          onChange={(e) => setDraft((prev) => ({ ...prev, payme_secret_key: e.target.value }))}
          placeholder={data?.has_payme_secret_key ? t('secretSavedPlaceholder') : 'Payme Secret Key'}
          className="w-full rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2 text-xs text-slate-900 outline-none focus:border-teal-500 dark:border-white/14 dark:bg-slate-950/60 dark:text-white"
        />
        <input
          type="password"
          value={draft.payme_test_key}
          onChange={(e) => setDraft((prev) => ({ ...prev, payme_test_key: e.target.value }))}
          placeholder={data?.has_payme_test_key ? t('secretSavedPlaceholder') : 'Payme Test Key'}
          className="w-full rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2 text-xs text-slate-900 outline-none focus:border-teal-500 dark:border-white/14 dark:bg-slate-950/60 dark:text-white"
        />
        {data?.payme_webhook_url && renderCopyRow('payme-webhook', 'Payme Webhook URL', data.payme_webhook_url)}
      </div>

      {/* Click settings */}
      <div className="space-y-2.5 rounded-2xl border border-slate-200/75 bg-white/55 p-3 dark:border-white/10 dark:bg-slate-950/45">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
            <CreditCard className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
            {t('clickSettingsTitle')}
          </span>
          <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${data?.click_configured ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-slate-500/15 text-slate-600 dark:text-slate-300'}`}>
            {data?.click_configured ? t('configuredBadge') : t('demoModeBadge')}
          </span>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <input
            type="text"
            value={draft.click_service_id}
            onChange={(e) => setDraft((prev) => ({ ...prev, click_service_id: e.target.value }))}
            placeholder="Click Service ID"
            className="w-full rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2 text-xs text-slate-900 outline-none focus:border-sky-500 dark:border-white/14 dark:bg-slate-950/60 dark:text-white"
          />
          <input
            type="text"
            value={draft.click_merchant_id}
            onChange={(e) => setDraft((prev) => ({ ...prev, click_merchant_id: e.target.value }))}
            placeholder="Click Merchant ID"
            className="w-full rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2 text-xs text-slate-900 outline-none focus:border-sky-500 dark:border-white/14 dark:bg-slate-950/60 dark:text-white"
          />
        </div>
        <input
          type="text"
          value={draft.click_merchant_user_id}
          onChange={(e) => setDraft((prev) => ({ ...prev, click_merchant_user_id: e.target.value }))}
          placeholder="Click Merchant User ID"
          className="w-full rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2 text-xs text-slate-900 outline-none focus:border-sky-500 dark:border-white/14 dark:bg-slate-950/60 dark:text-white"
        />
        <input
          type="password"
          value={draft.click_secret_key}
          onChange={(e) => setDraft((prev) => ({ ...prev, click_secret_key: e.target.value }))}
          placeholder={data?.has_click_secret_key ? t('secretSavedPlaceholder') : 'Click Secret Key'}
          className="w-full rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2 text-xs text-slate-900 outline-none focus:border-sky-500 dark:border-white/14 dark:bg-slate-950/60 dark:text-white"
        />
        {data?.click_webhook_url && renderCopyRow('click-webhook', 'Click Webhook URL', data.click_webhook_url)}
      </div>

      <SaveActionButton
        type="submit"
        isLoading={isSaving}
        hasError={Boolean(error)}
        label={t('save')}
        loadingLabel={t('saving')}
        doneLabel={t('saved')}
        className="flex w-full items-center justify-center rounded-2xl bg-teal-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-teal-700 disabled:opacity-60"
      />
    </form>
  );
}
