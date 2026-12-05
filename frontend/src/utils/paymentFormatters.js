const GENERIC_DEPOSIT_NOTE_PATTERNS = [
  /^balans(?:ni)?\s*to['’`]?ldirish$/i,
  /^mijoz\s+portali\s+orqali\s+balans\s+to['’`]?ldirish(?:\s*\([^)]*\))?$/i,
  /^(?:payme|click|karta|naqd|click\s*\/\s*payme)\s+orqali\s+balans\s+to['’`]?ldirish$/i,
  /^пополн(?:ить|ение)\s+баланс(?:а)?(?:\s+через\s+(?:payme|click|click\s*\/\s*payme)|\s+картой|\s+наличными)?$/i,
  /^(?:add\s+to\s+balance|balance\s+top-up(?:\s+(?:via|by|in)\s+(?:payme|click|card|cash|click\s*\/\s*payme))?)$/i,
  /^to['’`]?lov$/i,
  /^оплата$/i,
  /^payment$/i,
  /^deposit$/i,
];

/**
 * Resolves the payment provider/method code (`PAYME`, `CLICK`, `CARD`, `CASH`, or `ONLINE`)
 * from explicit fields (`provider`, `payment_method`, `method`) and legacy note text.
 */
export const resolvePaymentProvider = (payment) => {
  const rawProvider = String(payment?.provider || '').trim().toUpperCase();
  const rawMethod = String(payment?.payment_method || payment?.method || '').trim().toUpperCase();
  const noteLower = String(payment?.note || '').trim().toLowerCase();

  if (rawProvider === 'PAYME' || rawMethod === 'PAYME') return 'PAYME';
  if (rawProvider === 'CLICK' || rawMethod === 'CLICK') return 'CLICK';

  const hasPayme = noteLower.includes('payme');
  const hasClick = noteLower.includes('click');
  if (hasPayme && !hasClick) return 'PAYME';
  if (hasClick && !hasPayme) return 'CLICK';

  if (rawProvider === 'CARD' || rawMethod === 'CARD') return 'CARD';
  if (rawProvider === 'CASH' || rawMethod === 'CASH') return 'CASH';
  if (
    rawProvider === 'ONLINE'
    || rawProvider === 'TRANSFER'
    || rawMethod === 'ONLINE'
    || rawMethod === 'TRANSFER'
  ) {
    return 'ONLINE';
  }
  return 'CASH';
};

/**
 * Returns a localized short payment method label for a payment object or method string.
 */
export const getPaymentMethodLabel = (paymentOrMethod, t) => {
  const payment = typeof paymentOrMethod === 'string'
    ? { payment_method: paymentOrMethod }
    : paymentOrMethod;
  const provider = resolvePaymentProvider(payment);
  if (provider === 'PAYME') return 'Payme';
  if (provider === 'CLICK') return 'Click';
  if (provider === 'CARD') return t('paymentCard');
  if (provider === 'ONLINE') return t('paymentOnline');
  return t('paymentCash');
};

/**
 * Returns the localized method-specific title for a balance top-up payment record.
 */
export const getDepositHistoryTitle = (payment, t) => {
  const provider = resolvePaymentProvider(payment);
  if (provider === 'PAYME') return t('balanceTopUpViaPayme');
  if (provider === 'CLICK') return t('balanceTopUpViaClick');
  if (provider === 'CARD') return t('balanceTopUpViaCard');
  if (provider === 'CASH') return t('balanceTopUpViaCash');
  if (provider === 'ONLINE') return t('balanceTopUpViaOnline');

  const rawNote = String(payment?.note || '').trim();
  const isGeneric = !rawNote || GENERIC_DEPOSIT_NOTE_PATTERNS.some((pattern) => pattern.test(rawNote));
  return isGeneric ? t('balanceTopUpLabel') : rawNote;
};

const PAYMENT_STATUS_LABEL_KEYS = {
  PENDING: 'paymentStatusPending',
  FAILED: 'paymentStatusFailed',
  CANCELLED: 'paymentStatusCancelled',
};

/**
 * Opens an external gateway checkout URL safely in Telegram Mini App or browser.
 */
export const openExternalPaymentUrl = (url) => {
  const cleaned = String(url || '').trim();
  if (!cleaned || typeof window === 'undefined') return;
  try {
    if (window.Telegram?.WebApp?.openLink) {
      window.Telegram.WebApp.openLink(cleaned);
      return;
    }
  } catch (err) {
    console.warn('Telegram.WebApp.openLink failed, falling back to window.open:', err);
  }
  window.open(cleaned, '_blank', 'noopener,noreferrer');
};

/**
 * Normalizes display metadata (title, optional custom note, status, and method badge) for a payment row.
 */
export const getPaymentHistoryItemContent = (payment, t) => {
  const isDeposit = !payment?.treatment;
  const status = String(payment?.status || 'PAID').trim().toUpperCase();
  const statusLabelKey = PAYMENT_STATUS_LABEL_KEYS[status] || '';
  if (!isDeposit) {
    return {
      isDeposit: false,
      status,
      statusLabel: statusLabelKey ? t(statusLabelKey) : '',
      title: String(payment?.note || '').trim() || t('serviceChargeLabel'),
      customNote: '',
      methodLabel: t('balanceDeductionLabel'),
    };
  }

  const title = getDepositHistoryTitle(payment, t);
  const rawNote = String(payment?.note || '').trim();
  const isGeneric = !rawNote || GENERIC_DEPOSIT_NOTE_PATTERNS.some((pattern) => pattern.test(rawNote));
  return {
    isDeposit: true,
    status,
    statusLabel: statusLabelKey ? t(statusLabelKey) : '',
    title,
    customNote: isGeneric || rawNote === title ? '' : rawNote,
    methodLabel: getPaymentMethodLabel(payment, t),
  };
};
