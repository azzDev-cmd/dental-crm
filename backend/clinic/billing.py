import base64
import hmac
import uuid
from datetime import timedelta
from decimal import Decimal, InvalidOperation
from urllib.parse import urlencode

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from .models import ClinicSubscription, SubscriptionInvoice
from .payment_gateways import (
    _compute_click_signature,
    _payme_error,
    _payme_result,
    _to_epoch_ms,
)


def generate_subscription_order_id(clinic_id):
    """Generates a unique order identifier for platform SaaS subscription invoices."""
    token = uuid.uuid4().hex[:12].upper()
    return f"SUB-{clinic_id}-{token}"


def get_platform_payme_creds():
    merchant_id = (
        getattr(settings, 'PLATFORM_PAYME_MERCHANT_ID', '')
        or getattr(settings, 'PAYME_MERCHANT_ID', '')
        or ''
    ).strip()
    secret_key = (
        getattr(settings, 'PLATFORM_PAYME_SECRET_KEY', '')
        or getattr(settings, 'PAYME_SECRET_KEY', '')
        or ''
    ).strip()
    test_key = (
        getattr(settings, 'PLATFORM_PAYME_TEST_KEY', '')
        or getattr(settings, 'PAYME_TEST_KEY', '')
        or ''
    ).strip()
    return {
        'merchant_id': merchant_id,
        'secret_key': secret_key,
        'test_key': test_key,
    }


def get_platform_click_creds():
    service_id = (
        getattr(settings, 'PLATFORM_CLICK_SERVICE_ID', '')
        or getattr(settings, 'CLICK_SERVICE_ID', '')
        or ''
    ).strip()
    merchant_id = (
        getattr(settings, 'PLATFORM_CLICK_MERCHANT_ID', '')
        or getattr(settings, 'CLICK_MERCHANT_ID', '')
        or ''
    ).strip()
    merchant_user_id = (
        getattr(settings, 'PLATFORM_CLICK_MERCHANT_USER_ID', '')
        or getattr(settings, 'CLICK_MERCHANT_USER_ID', '')
        or ''
    ).strip()
    secret_key = (
        getattr(settings, 'PLATFORM_CLICK_SECRET_KEY', '')
        or getattr(settings, 'CLICK_SECRET_KEY', '')
        or ''
    ).strip()
    return {
        'service_id': service_id,
        'merchant_id': merchant_id,
        'merchant_user_id': merchant_user_id,
        'secret_key': secret_key,
    }


def is_platform_payme_configured():
    creds = get_platform_payme_creds()
    return bool(creds['merchant_id'] and (creds['secret_key'] or creds['test_key']))


def is_platform_click_configured():
    creds = get_platform_click_creds()
    return bool(creds['service_id'] and creds['secret_key'])


def build_platform_payme_checkout_url(order_id, amount_uzs):
    creds = get_platform_payme_creds()
    merchant_id = creds['merchant_id']
    if not merchant_id or not order_id:
        return None
    amount_tiyin = int((Decimal(amount_uzs) * Decimal('100')).quantize(Decimal('1')))
    parts = [
        f"m={merchant_id}",
        f"ac.order_id={order_id}",
        f"a={amount_tiyin}",
    ]
    return_url = (getattr(settings, 'PAYME_RETURN_URL', '') or '').strip()
    if return_url:
        parts.append(f"c={return_url}")
    encoded = base64.b64encode(';'.join(parts).encode('utf-8')).decode('ascii')
    base_url = (getattr(settings, 'PAYME_CHECKOUT_URL', 'https://checkout.paycom.uz') or '').strip().rstrip('/')
    return f"{base_url}/{encoded}"


def build_platform_click_checkout_url(order_id, amount_uzs):
    creds = get_platform_click_creds()
    service_id = creds['service_id']
    if not service_id or not order_id:
        return None
    amount_formatted = f"{Decimal(amount_uzs).quantize(Decimal('0.01'))}"
    query = {
        'service_id': service_id,
        'amount': amount_formatted,
        'transaction_param': order_id,
    }
    if creds['merchant_id']:
        query['merchant_id'] = creds['merchant_id']
    if creds['merchant_user_id']:
        query['merchant_user_id'] = creds['merchant_user_id']
    return_url = (getattr(settings, 'CLICK_RETURN_URL', '') or '').strip()
    if return_url:
        query['return_url'] = return_url
    base_url = (getattr(settings, 'CLICK_CHECKOUT_URL', 'https://my.click.uz/services/pay') or '').strip()
    separator = '&' if '?' in base_url else '?'
    return f"{base_url}{separator}{urlencode(query)}"


def build_platform_checkout_info(payment_method, order_id, amount_uzs):
    """Resolves platform billing checkout mode (`live` vs `demo`) and payment URL."""
    method = str(payment_method or '').strip().upper()
    if method == SubscriptionInvoice.PaymentMethod.PAYME:
        if is_platform_payme_configured():
            return {
                'mode': 'live',
                'configured': True,
                'payment_url': build_platform_payme_checkout_url(order_id, amount_uzs),
            }
        return {'mode': 'demo', 'configured': False, 'payment_url': None}

    if method == SubscriptionInvoice.PaymentMethod.CLICK:
        if is_platform_click_configured():
            return {
                'mode': 'live',
                'configured': True,
                'payment_url': build_platform_click_checkout_url(order_id, amount_uzs),
            }
        return {'mode': 'demo', 'configured': False, 'payment_url': None}

    return {'mode': 'demo', 'configured': False, 'payment_url': None}


def _verify_platform_payme_basic_auth(request):
    auth_header = request.META.get('HTTP_AUTHORIZATION', '') or ''
    if not auth_header.startswith('Basic '):
        return False
    encoded_creds = auth_header[6:].strip()
    try:
        decoded = base64.b64decode(encoded_creds).decode('utf-8')
    except Exception:
        return False
    if ':' not in decoded:
        return False
    username, password = decoded.split(':', 1)
    if username != 'Paycom':
        return False

    creds = get_platform_payme_creds()
    valid_keys = [key for key in (creds['secret_key'], creds['test_key']) if key]
    if not valid_keys:
        return False
    return any(hmac.compare_digest(password, key) for key in valid_keys)


def confirm_subscription_invoice_as_paid(invoice, *, external_id=None, transaction_id=None):
    """
    Atomically confirms a SubscriptionInvoice as PAID once and extends the clinic's
    ClinicSubscription period + plan/max_doctors.
    Returns `(invoice, subscription, newly_confirmed)`.
    """
    with transaction.atomic():
        locked_invoice = (
            SubscriptionInvoice.objects.select_for_update()
            .select_related('clinic')
            .get(pk=invoice.pk)
        )
        if locked_invoice.status == SubscriptionInvoice.Status.PAID:
            changed = False
            if external_id and not locked_invoice.external_id:
                locked_invoice.external_id = str(external_id)[:128]
                changed = True
            if transaction_id and not locked_invoice.transaction_id:
                locked_invoice.transaction_id = str(transaction_id)[:128]
                changed = True
            if changed:
                locked_invoice.save(update_fields=['external_id', 'transaction_id', 'updated_at'])
            subscription = ClinicSubscription.get_for_clinic(locked_invoice.clinic)
            return locked_invoice, subscription, False

        locked_invoice.status = SubscriptionInvoice.Status.PAID
        locked_invoice.paid_at = timezone.now()
        update_fields = ['status', 'paid_at', 'updated_at']
        if external_id:
            locked_invoice.external_id = str(external_id)[:128]
            update_fields.append('external_id')
        if transaction_id:
            locked_invoice.transaction_id = str(transaction_id)[:128]
            update_fields.append('transaction_id')
        locked_invoice.save(update_fields=update_fields)

        subscription = (
            ClinicSubscription.objects.select_for_update()
            .filter(clinic=locked_invoice.clinic)
            .first()
        )
        if subscription is None:
            subscription = ClinicSubscription.get_for_clinic(locked_invoice.clinic)
        subscription.extend_period(
            days=int(locked_invoice.period_days or 30),
            plan=locked_invoice.plan,
        )
        return locked_invoice, subscription, True


def handle_billing_payme_webhook_request(request):
    """Handles Payme Merchant JSON-RPC webhook calls for platform SaaS subscription invoices."""
    body = request.data if isinstance(request.data, dict) else {}
    rpc_id = body.get('id')

    if not _verify_platform_payme_basic_auth(request):
        return _payme_error(
            rpc_id,
            -32504,
            "Avtorizatsiya xatosi",
            "Ошибка авторизации",
            "Insufficient privilege",
        )

    method = str(body.get('method') or '').strip()
    params = body.get('params') if isinstance(body.get('params'), dict) else {}

    if method == 'CheckPerformTransaction':
        account = params.get('account') if isinstance(params.get('account'), dict) else {}
        order_id = str(account.get('order_id') or '').strip()
        if not order_id:
            return _payme_error(rpc_id, -31050, "Buyurtma topilmadi", data='order_id')

        invoice = SubscriptionInvoice.objects.filter(order_id=order_id).first()
        if invoice is None:
            return _payme_error(rpc_id, -31050, "Buyurtma topilmadi", data='order_id')
        if invoice.status != SubscriptionInvoice.Status.PENDING:
            return _payme_error(rpc_id, -31051, "To'lovni amalga oshirib bo'lmaydi", data='order_id')

        try:
            amount_tiyin = int(params.get('amount'))
        except (TypeError, ValueError):
            return _payme_error(rpc_id, -31001, "Noto'g'ri summa")
        expected_tiyin = int((invoice.amount * Decimal('100')).quantize(Decimal('1')))
        if amount_tiyin != expected_tiyin:
            return _payme_error(rpc_id, -31001, "Noto'g'ri summa")

        return _payme_result(rpc_id, {'allow': True})

    if method == 'CreateTransaction':
        ext_id = str(params.get('id') or '').strip()
        account = params.get('account') if isinstance(params.get('account'), dict) else {}
        order_id = str(account.get('order_id') or '').strip()
        if not ext_id or not order_id:
            return _payme_error(rpc_id, -31050, "Buyurtma topilmadi", data='order_id')

        with transaction.atomic():
            invoice = (
                SubscriptionInvoice.objects.select_for_update()
                .filter(order_id=order_id)
                .first()
            )
            if invoice is None:
                return _payme_error(rpc_id, -31050, "Buyurtma topilmadi", data='order_id')

            try:
                amount_tiyin = int(params.get('amount'))
            except (TypeError, ValueError):
                return _payme_error(rpc_id, -31001, "Noto'g'ri summa")
            expected_tiyin = int((invoice.amount * Decimal('100')).quantize(Decimal('1')))
            if amount_tiyin != expected_tiyin:
                return _payme_error(rpc_id, -31001, "Noto'g'ri summa")

            if invoice.external_id == ext_id or invoice.transaction_id == ext_id:
                state = 2 if invoice.status == SubscriptionInvoice.Status.PAID else (
                    1 if invoice.status == SubscriptionInvoice.Status.PENDING else -1
                )
                if state < 0:
                    return _payme_error(rpc_id, -31008, "Tranzaksiya bekor qilingan")
                return _payme_result(rpc_id, {
                    'create_time': _to_epoch_ms(invoice.created_at),
                    'transaction': str(invoice.id),
                    'state': state,
                })

            if invoice.status != SubscriptionInvoice.Status.PENDING or (
                invoice.external_id and invoice.external_id != ext_id
            ):
                return _payme_error(rpc_id, -31051, "Buyurtma band yoki yakunlangan", data='order_id')

            invoice.external_id = ext_id[:128]
            invoice.transaction_id = ext_id[:128]
            invoice.save(update_fields=['external_id', 'transaction_id', 'updated_at'])
            return _payme_result(rpc_id, {
                'create_time': _to_epoch_ms(invoice.created_at),
                'transaction': str(invoice.id),
                'state': 1,
            })

    if method == 'PerformTransaction':
        ext_id = str(params.get('id') or '').strip()
        if not ext_id:
            return _payme_error(rpc_id, -31003, "Tranzaksiya topilmadi")

        with transaction.atomic():
            invoice = (
                SubscriptionInvoice.objects.select_for_update()
                .filter(
                    external_id=ext_id,
                    payment_method=SubscriptionInvoice.PaymentMethod.PAYME,
                )
                .first()
            )
            if invoice is None:
                invoice = (
                    SubscriptionInvoice.objects.select_for_update()
                    .filter(
                        transaction_id=ext_id,
                        payment_method=SubscriptionInvoice.PaymentMethod.PAYME,
                    )
                    .first()
                )
            if invoice is None:
                return _payme_error(rpc_id, -31003, "Tranzaksiya topilmadi")

            if invoice.status == SubscriptionInvoice.Status.PAID:
                return _payme_result(rpc_id, {
                    'transaction': str(invoice.id),
                    'perform_time': _to_epoch_ms(invoice.paid_at or invoice.updated_at),
                    'state': 2,
                })

            if invoice.status != SubscriptionInvoice.Status.PENDING:
                return _payme_error(rpc_id, -31008, "Tranzaksiyani tasdiqlab bo'lmaydi")

            invoice, _, _ = confirm_subscription_invoice_as_paid(
                invoice,
                external_id=ext_id,
                transaction_id=ext_id,
            )
            return _payme_result(rpc_id, {
                'transaction': str(invoice.id),
                'perform_time': _to_epoch_ms(invoice.paid_at or invoice.updated_at),
                'state': 2,
            })

    if method == 'CancelTransaction':
        ext_id = str(params.get('id') or '').strip()
        if not ext_id:
            return _payme_error(rpc_id, -31003, "Tranzaksiya topilmadi")

        with transaction.atomic():
            invoice = (
                SubscriptionInvoice.objects.select_for_update()
                .filter(
                    external_id=ext_id,
                    payment_method=SubscriptionInvoice.PaymentMethod.PAYME,
                )
                .first()
            )
            if invoice is None:
                return _payme_error(rpc_id, -31003, "Tranzaksiya topilmadi")

            if invoice.status == SubscriptionInvoice.Status.CANCELLED:
                return _payme_result(rpc_id, {
                    'transaction': str(invoice.id),
                    'cancel_time': _to_epoch_ms(invoice.cancelled_at or invoice.updated_at),
                    'state': -2 if invoice.was_paid_before_cancel else -1,
                })

            was_paid = invoice.status == SubscriptionInvoice.Status.PAID
            target_state = -2 if was_paid else -1
            cancel_now = timezone.now()
            raw_reason = params.get('reason')
            try:
                parsed_reason = int(raw_reason) if raw_reason is not None else None
            except (TypeError, ValueError):
                parsed_reason = None

            invoice.status = SubscriptionInvoice.Status.CANCELLED
            invoice.cancelled_at = cancel_now
            invoice.cancel_reason = parsed_reason
            invoice.was_paid_before_cancel = was_paid
            invoice.save(update_fields=[
                'status',
                'cancelled_at',
                'cancel_reason',
                'was_paid_before_cancel',
                'updated_at',
            ])
            if was_paid:
                subscription = (
                    ClinicSubscription.objects.select_for_update()
                    .filter(clinic=invoice.clinic)
                    .first()
                )
                if subscription is not None and subscription.current_period_end is not None:
                    rollback_days = int(invoice.period_days or 30)
                    new_end = subscription.current_period_end - timedelta(days=rollback_days)
                    subscription.current_period_end = new_end
                    update_sub_fields = ['current_period_end', 'updated_at']
                    if new_end <= cancel_now:
                        subscription.status = ClinicSubscription.Status.PAST_DUE
                        update_sub_fields.append('status')
                    subscription.save(update_fields=update_sub_fields)
            return _payme_result(rpc_id, {
                'transaction': str(invoice.id),
                'cancel_time': _to_epoch_ms(cancel_now),
                'state': target_state,
            })

    if method == 'CheckTransaction':
        ext_id = str(params.get('id') or '').strip()
        invoice = SubscriptionInvoice.objects.filter(
            external_id=ext_id,
            payment_method=SubscriptionInvoice.PaymentMethod.PAYME,
        ).first()
        if invoice is None:
            return _payme_error(rpc_id, -31003, "Tranzaksiya topilmadi")

        if invoice.status == SubscriptionInvoice.Status.CANCELLED:
            state = -2 if invoice.was_paid_before_cancel else -1
        else:
            state = {
                SubscriptionInvoice.Status.PENDING: 1,
                SubscriptionInvoice.Status.PAID: 2,
                SubscriptionInvoice.Status.FAILED: -1,
            }.get(invoice.status, 1)
        return _payme_result(rpc_id, {
            'create_time': _to_epoch_ms(invoice.created_at),
            'perform_time': _to_epoch_ms(invoice.paid_at or invoice.updated_at) if (
                invoice.status == SubscriptionInvoice.Status.PAID or invoice.was_paid_before_cancel
            ) else 0,
            'cancel_time': _to_epoch_ms(invoice.cancelled_at or invoice.updated_at) if state < 0 else 0,
            'transaction': str(invoice.id),
            'state': state,
            'reason': invoice.cancel_reason if state < 0 else None,
        })

    return _payme_error(rpc_id, -32601, "Usul topilmadi", "Метод не найден", "Method not found")


def handle_billing_click_webhook_request(request):
    """Handles Click SHOP-API Prepare (action=0) and Complete (action=1) webhooks for SaaS subscriptions."""
    data = request.data if hasattr(request, 'data') else request.POST
    click_trans_id = str(data.get('click_trans_id') or '').strip()
    service_id = str(data.get('service_id') or '').strip()
    click_paydoc_id = str(data.get('click_paydoc_id') or '').strip()
    merchant_trans_id = str(data.get('merchant_trans_id') or '').strip()
    merchant_prepare_id = str(data.get('merchant_prepare_id') or '').strip()
    amount_raw = str(data.get('amount') or '').strip()
    action = str(data.get('action') or '').strip()
    sign_time = str(data.get('sign_time') or '').strip()
    sign_string = str(data.get('sign_string') or '').strip().lower()
    error_raw = data.get('error', 0)

    creds = get_platform_click_creds()
    configured_service_id = creds['service_id']
    secret_key = creds['secret_key']

    if not configured_service_id or not secret_key:
        return {'error': -1, 'error_note': 'CLICK GATEWAY NOT CONFIGURED'}
    if service_id != configured_service_id:
        return {'error': -1, 'error_note': 'SIGN CHECK FAILED!'}

    expected_sign = _compute_click_signature(
        click_trans_id=click_trans_id,
        service_id=service_id,
        secret_key=secret_key,
        merchant_trans_id=merchant_trans_id,
        merchant_prepare_id=merchant_prepare_id,
        amount=amount_raw,
        action=action,
        sign_time=sign_time,
    )
    if not sign_string or not hmac.compare_digest(expected_sign.lower(), sign_string):
        return {'error': -1, 'error_note': 'SIGN CHECK FAILED!'}

    if action not in ('0', '1'):
        return {'error': -3, 'error_note': 'Action not found'}

    try:
        amount_dec = Decimal(amount_raw)
    except (InvalidOperation, ValueError, TypeError):
        return {'error': -2, 'error_note': 'Incorrect parameter amount'}

    try:
        click_error_code = int(error_raw)
    except (TypeError, ValueError):
        click_error_code = 0

    with transaction.atomic():
        invoice = (
            SubscriptionInvoice.objects.select_for_update()
            .filter(
                order_id=merchant_trans_id,
                payment_method=SubscriptionInvoice.PaymentMethod.CLICK,
            )
            .first()
        )
        if invoice is None:
            return {'error': -5 if action == '0' else -6, 'error_note': 'Order does not exist'}

        if abs(amount_dec - invoice.amount) >= Decimal('0.01'):
            return {'error': -2, 'error_note': 'Incorrect parameter amount'}

        if action == '0':
            if invoice.status == SubscriptionInvoice.Status.PAID:
                return {'error': -4, 'error_note': 'Already paid'}
            if invoice.status in (SubscriptionInvoice.Status.CANCELLED, SubscriptionInvoice.Status.FAILED):
                return {'error': -9, 'error_note': 'Transaction cancelled'}

            invoice.external_id = (click_trans_id or invoice.external_id or '')[:128] or None
            if click_paydoc_id:
                invoice.transaction_id = click_paydoc_id[:128]
            invoice.save(update_fields=['external_id', 'transaction_id', 'updated_at'])
            return {
                'click_trans_id': click_trans_id,
                'merchant_trans_id': merchant_trans_id,
                'merchant_prepare_id': invoice.id,
                'error': 0,
                'error_note': 'Success',
            }

        # action == '1' (Complete)
        if not merchant_prepare_id or str(invoice.id) != merchant_prepare_id:
            return {'error': -6, 'error_note': 'Transaction does not exist'}

        if click_error_code < 0:
            if invoice.status == SubscriptionInvoice.Status.PENDING:
                invoice.status = SubscriptionInvoice.Status.CANCELLED
                invoice.cancelled_at = timezone.now()
                invoice.save(update_fields=['status', 'cancelled_at', 'updated_at'])
            return {'error': -9, 'error_note': 'Transaction cancelled'}

        if invoice.status == SubscriptionInvoice.Status.PAID:
            if invoice.external_id and click_trans_id and str(invoice.external_id) == click_trans_id:
                return {
                    'click_trans_id': click_trans_id,
                    'merchant_trans_id': merchant_trans_id,
                    'merchant_confirm_id': invoice.id,
                    'error': 0,
                    'error_note': 'Success',
                }
            return {'error': -4, 'error_note': 'Already paid'}

        if invoice.status != SubscriptionInvoice.Status.PENDING:
            return {'error': -9, 'error_note': 'Transaction cancelled'}

        tx_id = click_paydoc_id or click_trans_id
        invoice, _, _ = confirm_subscription_invoice_as_paid(
            invoice,
            external_id=click_trans_id,
            transaction_id=tx_id,
        )
        return {
            'click_trans_id': click_trans_id,
            'merchant_trans_id': merchant_trans_id,
            'merchant_confirm_id': invoice.id,
            'error': 0,
            'error_note': 'Success',
        }
