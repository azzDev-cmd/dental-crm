import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, CreditCard, Crown, RefreshCw, Users } from 'lucide-react';
import { dentalApi } from '../api';
import { openExternalPaymentUrl } from '../utils/paymentFormatters';

const STATUS_BADGES = {
  ACTIVE: 'bg-emerald-500/15 text-emerald-700 dark:bg-emerald-400/20 dark:text-emerald-300',
  EXPIRED: 'bg-rose-500/15 text-rose-700 dark:bg-rose-400/20 dark:text-rose-300',
  SUSPENDED: 'bg-rose-500/15 text-rose-700 dark:bg-rose-400/20 dark:text-rose-300',
  PAST_DUE: 'bg-amber-500/15 text-amber-700 dark:bg-amber-400/20 dark:text-amber-300',
};

const INVOICE_BADGES = {
  PAID: 'bg-emerald-500/15 text-emerald-700 dark:bg-emerald-400/20 dark:text-emerald-300',
  PENDING: 'bg-amber-500/15 text-amber-700 dark:bg-amber-400/20 dark:text-amber-300',
  CANCELLED: 'bg-slate-500/15 text-slate-600 dark:bg-slate-400/20 dark:text-slate-300',
  FAILED: 'bg-rose-500/15 text-rose-700 dark:bg-rose-400/20 dark:text-rose-300',
};

export default function ClinicSubscriptionManager({ t, formatMoney, onSubscriptionUpdated }) {
  const [data, setData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedPlan, setSelectedPlan] = useState('CLINIC');
  const [paymentMethod, setPaymentMethod] = useState('PAYME');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const hydrate = (payload) => {
    setData(payload);
    if (payload?.subscription) {
      onSubscriptionUpdated?.(payload.subscription);
      const currentPlan = payload.subscription.plan;
      if (currentPlan && ['SOLO', 'CLINIC', 'PRO'].includes(currentPlan)) {
        setSelectedPlan(currentPlan);
      }
    }
    if (payload?.gateways) {
      if (!payload.gateways.payme_configured && payload.gateways.click_configured) {
        setPaymentMethod('CLICK');
      }
    }
  };

  useEffect(() => {
    let active = true;
    dentalApi
      .getSubscription()
      .then((res) => {
        if (active && res?.data) hydrate(res.data);
      })
      .catch(() => {
        if (active) setError(t('subscriptionCheckoutFailed'));
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCheckout = async () => {
    if (isSubmitting || !selectedPlan) return;
    setError('');
    setNotice('');
    setIsSubmitting(true);
    try {
      const res = await dentalApi.checkoutSubscription({
        plan: selectedPlan,
        payment_method: paymentMethod,
      });
      const payload = res?.data;
      if (payload) {
        hydrate(payload);
      }
      if (payload?.mode === 'live' && payload?.payment_url) {
        openExternalPaymentUrl(payload.payment_url);
        setNotice(t('subscriptionCheckoutPending'));
      } else {
        setNotice(t('subscriptionCheckoutSuccess'));
      }
    } catch (err) {
      const serverErr = err?.response?.data;
      const msg = serverErr?.error
        || (Array.isArray(serverErr?.plan) ? serverErr.plan[0] : null)
        || (Array.isArray(serverErr?.payment_method) ? serverErr.payment_method[0] : null)
        || t('subscriptionCheckoutFailed');
      setError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return <p className="py-2 text-xs text-slate-500 dark:text-slate-400">...</p>;
  }

  const sub = data?.subscription || {};
  const usage = data?.usage || { active_doctors: 0, max_doctors: sub.max_doctors || 1 };
  const plans = (Array.isArray(data?.plans) ? data.plans : []).filter((p) => p.is_purchasable);
  const invoices = Array.isArray(data?.invoices) ? data.invoices : [];
  const gateways = data?.gateways || {};
  const isDemoMode = !gateways.payme_configured && !gateways.click_configured;

  const isExpiredActiveStatus = sub.status === 'ACTIVE' && sub.is_active_now === false;
  const badgeKey = isExpiredActiveStatus ? 'EXPIRED' : (sub.status || 'ACTIVE');
  const statusLabel = isExpiredActiveStatus
    ? t('subscriptionExpired')
    : sub.status === 'SUSPENDED'
      ? t('subscriptionSuspended')
      : sub.status === 'PAST_DUE'
        ? t('subscriptionPastDue')
        : t('subscriptionActive');

  const daysText = sub.days_remaining === null || sub.days_remaining === undefined
    ? t('subscriptionUnlimited')
    : t('subscriptionDaysLeft').replace('{days}', String(sub.days_remaining));

  const formatDate = (value) => {
    if (!value) return '—';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return String(value).slice(0, 10);
    return d.toLocaleDateString();
  };

  const maxDocs = Math.max(1, Number(usage.max_doctors || 1));
  const activeDocs = Math.max(0, Number(usage.active_doctors || 0));
  const usagePercent = Math.min(100, Math.round((activeDocs / maxDocs) * 100));

  const invoiceStatusLabel = (status) => {
    if (status === 'PAID') return t('subscriptionInvoicePaid');
    if (status === 'CANCELLED') return t('subscriptionInvoiceCancelled');
    return t('subscriptionInvoicePending');
  };

  return (
    <div className="space-y-3.5">
      {/* Current subscription card */}
      <div className="space-y-2.5 rounded-2xl border border-slate-200/75 bg-white/55 p-3 dark:border-white/10 dark:bg-slate-950/45">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Crown className="h-4 w-4 text-amber-500" />
            <span className="text-sm font-bold text-slate-900 dark:text-white">
              {sub.plan_display || sub.plan || '—'}
            </span>
          </div>
          <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${STATUS_BADGES[badgeKey] || STATUS_BADGES.ACTIVE}`}>
            {statusLabel}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
          <span>{daysText}</span>
          {sub.current_period_end && (
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {t('subscriptionPeriodEnd')}: {formatDate(sub.current_period_end)}
            </span>
          )}
        </div>

        {/* Doctor usage progress */}
        <div className="space-y-1 pt-0.5">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1">
              <Users className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
              {t('subscriptionDoctorsUsage')}
            </span>
            <span className="font-bold text-slate-900 dark:text-white">
              {activeDocs} / {maxDocs}
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-white/10">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                usagePercent >= 100 ? 'bg-rose-500' : 'bg-gradient-to-r from-teal-500 to-sky-500'
              }`}
              style={{ width: `${usagePercent}%` }}
            />
          </div>
        </div>
      </div>

      {notice && (
        <p
          role="status"
          className="flex items-center gap-1.5 rounded-2xl border border-emerald-300/60 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-700 dark:border-emerald-400/20 dark:text-emerald-300"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="flex items-center gap-1.5 rounded-2xl border border-rose-200/70 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:border-rose-400/20 dark:text-rose-300"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </p>
      )}

      {/* Plan selection */}
      <div className="space-y-2">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          {t('subscriptionChoosePlan')}
        </p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {plans.map((plan) => {
            const isSelected = selectedPlan === plan.code;
            return (
              <button
                key={plan.code}
                type="button"
                onClick={() => setSelectedPlan(plan.code)}
                className={`rounded-2xl border p-2.5 text-left transition ${
                  isSelected
                    ? 'border-sky-500 bg-sky-500/10 shadow-sm dark:border-sky-400 dark:bg-sky-400/15'
                    : 'border-slate-200/75 bg-white/55 hover:border-sky-300 dark:border-white/10 dark:bg-slate-950/45 dark:hover:border-sky-400/40'
                }`}
              >
                <p className="text-xs font-bold text-slate-900 dark:text-white">{plan.name}</p>
                <p className="mt-1 text-xs font-extrabold text-teal-700 dark:text-teal-300">
                  {formatMoney ? formatMoney(plan.price_uzs) : `${plan.price_uzs}`}
                  <span className="ml-0.5 text-[10px] font-medium text-slate-500 dark:text-slate-400">
                    {t('subscriptionPerMonth')}
                  </span>
                </p>
                <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                  {t('subscriptionDoctorsLimit').replace('{count}', String(plan.max_doctors))}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Payment method toggle */}
      <div className="space-y-1.5">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          {t('subscriptionPayWith')}
        </p>
        <div className="grid grid-cols-2 gap-2">
          {['PAYME', 'CLICK'].map((method) => {
            const active = paymentMethod === method;
            return (
              <button
                key={method}
                type="button"
                onClick={() => setPaymentMethod(method)}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                  active
                    ? 'border-teal-500 bg-teal-500/12 text-teal-800 dark:border-teal-400 dark:bg-teal-400/18 dark:text-teal-200'
                    : 'border-slate-200/75 bg-white/55 text-slate-600 dark:border-white/10 dark:bg-slate-950/45 dark:text-slate-300'
                }`}
              >
                <CreditCard className="h-3.5 w-3.5" />
                <span>{method === 'PAYME' ? 'Payme' : 'Click'}</span>
              </button>
            );
          })}
        </div>
        {isDemoMode && (
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {t('subscriptionDemoHint')}
          </p>
        )}
      </div>

      <button
        type="button"
        onClick={handleCheckout}
        disabled={isSubmitting}
        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-teal-600 to-sky-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:from-teal-700 hover:to-sky-700 disabled:opacity-60"
      >
        {isSubmitting ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Crown className="h-3.5 w-3.5" />}
        <span>{t('subscriptionRenewBtn')}</span>
      </button>

      {/* Invoices history */}
      <div className="space-y-1.5 pt-1">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          {t('subscriptionInvoicesTitle')}
        </p>
        {invoices.length === 0 ? (
          <p className="rounded-xl border border-slate-200/60 bg-white/40 px-3 py-2 text-xs text-slate-500 dark:border-white/10 dark:bg-slate-950/35 dark:text-slate-400">
            {t('subscriptionNoInvoices')}
          </p>
        ) : (
          <div className="space-y-1.5">
            {invoices.slice(0, 6).map((inv) => (
              <div
                key={inv.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/75 bg-white/55 px-2.5 py-2 text-xs dark:border-white/10 dark:bg-slate-950/45"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold text-slate-900 dark:text-white">
                    {inv.plan_display || inv.plan} • {inv.payment_method}
                  </p>
                  <p className="truncate font-mono text-[10px] text-slate-500 dark:text-slate-400">
                    {inv.order_id} • {formatDate(inv.paid_at || inv.created_at)}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-bold text-slate-900 dark:text-white">
                    {formatMoney ? formatMoney(inv.amount) : inv.amount}
                  </p>
                  <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${INVOICE_BADGES[inv.status] || INVOICE_BADGES.PENDING}`}>
                    {invoiceStatusLabel(inv.status)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
