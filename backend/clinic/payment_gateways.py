import base64
import hashlib
import hmac
import uuid
from decimal import Decimal, InvalidOperation
from urllib.parse import urlencode

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from .models import Payment


def generate_payment_order_id(patient_id):
    """Generates a unique, gateway-safe order identifier."""
    token = uuid.uuid4().hex[:12].upper()
    return f"DENT-{patient_id}-{token}"


def _get_payme_creds(clinic=None):
    if clinic is not None:
        return clinic.get_payme_credentials()
    return {
        'merchant_id': (getattr(settings, 'PAYME_MERCHANT_ID', '') or '').strip(),
        'secret_key': (getattr(settings, 'PAYME_SECRET_KEY', '') or '').strip(),
        'test_key': (getattr(settings, 'PAYME_TEST_KEY', '') or '').strip(),
    }


def _get_click_creds(clinic=None):
    if clinic is not None:
        return clinic.get_click_credentials()
    return {
        'service_id': (getattr(settings, 'CLICK_SERVICE_ID', '') or '').strip(),
        'merchant_id': (getattr(settings, 'CLICK_MERCHANT_ID', '') or '').strip(),
        'merchant_user_id': (getattr(settings, 'CLICK_MERCHANT_USER_ID', '') or '').strip(),
        'secret_key': (getattr(settings, 'CLICK_SECRET_KEY', '') or '').strip(),
    }


def is_payme_configured(clinic=None):
    creds = _get_payme_creds(clinic)
    has_merchant = bool(creds['merchant_id'])
    has_key = bool(creds['secret_key'] or creds['test_key'])
    return has_merchant and has_key


def is_click_configured(clinic=None):
    creds = _get_click_creds(clinic)
    return bool(creds['service_id'] and creds['secret_key'])


def is_gateway_configured(payment_method, clinic=None):
    method = str(payment_method or '').strip().upper()
    if method == Payment.PaymentMethod.PAYME:
        return is_payme_configured(clinic=clinic)
    if method == Payment.PaymentMethod.CLICK:
        return is_click_configured(clinic=clinic)
    return False


def build_payme_checkout_url(order_id, amount_uzs, clinic=None):
    creds = _get_payme_creds(clinic)
    merchant_id = creds['merchant_id']
    if not merchant_id or not order_id:
        return None
    amount_tiyin = int((Decimal(amount_uzs) * Decimal('100')).quantize(Decimal('1')))
    parts = [
        f"m={merchant_id}",
        f"ac.order_id={order_id}",
        f"a={amount_tiyin}",
    ]
    return_url = getattr(settings, 'PAYME_RETURN_URL', '').strip()
    if return_url:
        parts.append(f"c={return_url}")
    encoded = base64.b64encode(';'.join(parts).encode('utf-8')).decode('ascii')
    base_url = getattr(settings, 'PAYME_CHECKOUT_URL', 'https://checkout.paycom.uz').strip().rstrip('/')
    return f"{base_url}/{encoded}"


def build_click_checkout_url(order_id, amount_uzs, clinic=None):
    creds = _get_click_creds(clinic)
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
    return_url = getattr(settings, 'CLICK_RETURN_URL', '').strip()
    if return_url:
        query['return_url'] = return_url
    base_url = getattr(settings, 'CLICK_CHECKOUT_URL', 'https://my.click.uz/services/pay').strip()
    separator = '&' if '?' in base_url else '?'
    return f"{base_url}{separator}{urlencode(query)}"


def build_gateway_checkout_info(payment_method, order_id, amount_uzs, clinic=None):
    """
    Resolves gateway mode (`live` vs `demo`), `configured` boolean, and checkout `payment_url`
    for a balance top-up order (scoped per clinic when provided).
    """
    method = str(payment_method or '').strip().upper()
    if method == Payment.PaymentMethod.PAYME:
        if is_payme_configured(clinic=clinic):
            return {
                'mode': 'live',
                'configured': True,
                'payment_url': build_payme_checkout_url(order_id, amount_uzs, clinic=clinic),
            }
        return {
            'mode': 'demo',
            'configured': False,
            'payment_url': None,
        }

    if method == Payment.PaymentMethod.CLICK:
        if is_click_configured(clinic=clinic):
            return {
                'mode': 'live',
                'configured': True,
                'payment_url': build_click_checkout_url(order_id, amount_uzs, clinic=clinic),
            }
        return {
            'mode': 'demo',
            'configured': False,
            'payment_url': None,
        }

    return {
        'mode': 'demo',
        'configured': False,
        'payment_url': None,
    }


def _to_epoch_ms(dt):
    target = dt or timezone.now()
    return int(target.timestamp() * 1000)


def _payme_error(rpc_id, code, message_uz, message_ru=None, message_en=None, data=None):
    payload = {
        'jsonrpc': '2.0',
        'id': rpc_id,
        'error': {
            'code': code,
            'message': {
                'uz': message_uz,
                'ru': message_ru or message_uz,
                'en': message_en or message_uz,
            },
        },
    }
    if data is not None:
        payload['error']['data'] = data
    return payload


def _payme_result(rpc_id, result):
    return {
        'jsonrpc': '2.0',
        'id': rpc_id,
        'result': result,
    }


def _verify_payme_basic_auth(request, clinic=None):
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

    creds = _get_payme_creds(clinic)
    valid_keys = [key for key in (creds['secret_key'], creds['test_key']) if key]
    if not valid_keys:
        return False
    return any(hmac.compare_digest(password, key) for key in valid_keys)


def confirm_payment_as_paid(payment, *, external_id=None, transaction_id=None):
    """
    Atomically transitions a locked `Payment` row to `PAID` once.
    Returns `(payment, newly_confirmed)` for idempotent webhook handling.
    """
    if payment.status == Payment.Status.PAID:
        changed = False
        if external_id and not payment.external_id:
            payment.external_id = str(external_id)[:128]
            changed = True
        if transaction_id and not payment.transaction_id:
            payment.transaction_id = str(transaction_id)[:128]
            changed = True
        if changed:
            payment.save(update_fields=['external_id', 'transaction_id'])
        return payment, False

    payment.status = Payment.Status.PAID
    update_fields = ['status']
    if external_id:
        payment.external_id = str(external_id)[:128]
        update_fields.append('external_id')
    if transaction_id:
        payment.transaction_id = str(transaction_id)[:128]
        update_fields.append('transaction_id')
    payment.save(update_fields=update_fields)
    return payment, True


def handle_payme_webhook_request(request, clinic=None):
    """Handles Payme Merchant JSON-RPC webhook calls safely, idempotently, and per clinic."""
    body = request.data if isinstance(request.data, dict) else {}
    rpc_id = body.get('id')
    clinic_filter = {'clinic': clinic} if clinic is not None else {}

    if not _verify_payme_basic_auth(request, clinic=clinic):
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

        payment = Payment.objects.filter(order_id=order_id, treatment__isnull=True, **clinic_filter).first()
        if payment is None:
            return _payme_error(rpc_id, -31050, "Buyurtma topilmadi", data='order_id')
        if payment.status != Payment.Status.PENDING:
            return _payme_error(rpc_id, -31051, "To'lovni amalga oshirib bo'lmaydi", data='order_id')

        try:
            amount_tiyin = int(params.get('amount'))
        except (TypeError, ValueError):
            return _payme_error(rpc_id, -31001, "Noto'g'ri summa")
        expected_tiyin = int((payment.amount_paid * Decimal('100')).quantize(Decimal('1')))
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
            payment = (
                Payment.objects.select_for_update()
                .filter(order_id=order_id, treatment__isnull=True, **clinic_filter)
                .first()
            )
            if payment is None:
                return _payme_error(rpc_id, -31050, "Buyurtma topilmadi", data='order_id')

            try:
                amount_tiyin = int(params.get('amount'))
            except (TypeError, ValueError):
                return _payme_error(rpc_id, -31001, "Noto'g'ri summa")
            expected_tiyin = int((payment.amount_paid * Decimal('100')).quantize(Decimal('1')))
            if amount_tiyin != expected_tiyin:
                return _payme_error(rpc_id, -31001, "Noto'g'ri summa")

            if payment.external_id == ext_id or payment.transaction_id == ext_id:
                state = 2 if payment.status == Payment.Status.PAID else (
                    1 if payment.status == Payment.Status.PENDING else -1
                )
                if state < 0:
                    return _payme_error(rpc_id, -31008, "Tranzaksiya bekor qilingan")
                return _payme_result(rpc_id, {
                    'create_time': _to_epoch_ms(payment.payment_date),
                    'transaction': str(payment.id),
                    'state': state,
                })

            if payment.status != Payment.Status.PENDING or (payment.external_id and payment.external_id != ext_id):
                return _payme_error(rpc_id, -31051, "Buyurtma band yoki yakunlangan", data='order_id')

            payment.external_id = ext_id[:128]
            payment.transaction_id = ext_id[:128]
            payment.save(update_fields=['external_id', 'transaction_id'])
            return _payme_result(rpc_id, {
                'create_time': _to_epoch_ms(payment.payment_date),
                'transaction': str(payment.id),
                'state': 1,
            })

    if method == 'PerformTransaction':
        ext_id = str(params.get('id') or '').strip()
        if not ext_id:
            return _payme_error(rpc_id, -31003, "Tranzaksiya topilmadi")

        with transaction.atomic():
            payment = (
                Payment.objects.select_for_update()
                .filter(
                    external_id=ext_id,
                    payment_method=Payment.PaymentMethod.PAYME,
                    treatment__isnull=True,
                    **clinic_filter,
                )
                .first()
            )
            if payment is None:
                payment = (
                    Payment.objects.select_for_update()
                    .filter(
                        transaction_id=ext_id,
                        payment_method=Payment.PaymentMethod.PAYME,
                        treatment__isnull=True,
                        **clinic_filter,
                    )
                    .first()
                )
            if payment is None:
                return _payme_error(rpc_id, -31003, "Tranzaksiya topilmadi")

            if payment.status == Payment.Status.PAID:
                return _payme_result(rpc_id, {
                    'transaction': str(payment.id),
                    'perform_time': _to_epoch_ms(payment.payment_date),
                    'state': 2,
                })

            if payment.status != Payment.Status.PENDING:
                return _payme_error(rpc_id, -31008, "Tranzaksiyani tasdiqlab bo'lmaydi")

            payment, _ = confirm_payment_as_paid(
                payment,
                external_id=ext_id,
                transaction_id=ext_id,
            )
            return _payme_result(rpc_id, {
                'transaction': str(payment.id),
                'perform_time': _to_epoch_ms(payment.payment_date),
                'state': 2,
            })

    if method == 'CancelTransaction':
        ext_id = str(params.get('id') or '').strip()
        if not ext_id:
            return _payme_error(rpc_id, -31003, "Tranzaksiya topilmadi")

        with transaction.atomic():
            payment = (
                Payment.objects.select_for_update()
                .filter(
                    external_id=ext_id,
                    payment_method=Payment.PaymentMethod.PAYME,
                    treatment__isnull=True,
                    **clinic_filter,
                )
                .first()
            )
            if payment is None:
                return _payme_error(rpc_id, -31003, "Tranzaksiya topilmadi")

            if payment.status == Payment.Status.CANCELLED:
                return _payme_result(rpc_id, {
                    'transaction': str(payment.id),
                    'cancel_time': _to_epoch_ms(payment.cancelled_at or payment.payment_date),
                    'state': -2 if payment.was_paid_before_cancel else -1,
                })

            was_paid = payment.status == Payment.Status.PAID
            target_state = -2 if was_paid else -1
            cancel_now = timezone.now()
            raw_reason = params.get('reason')
            try:
                parsed_reason = int(raw_reason) if raw_reason is not None else None
            except (TypeError, ValueError):
                parsed_reason = None

            payment.status = Payment.Status.CANCELLED
            payment.cancelled_at = cancel_now
            payment.cancel_reason = parsed_reason
            payment.was_paid_before_cancel = was_paid
            payment.save(update_fields=['status', 'cancelled_at', 'cancel_reason', 'was_paid_before_cancel'])
            return _payme_result(rpc_id, {
                'transaction': str(payment.id),
                'cancel_time': _to_epoch_ms(cancel_now),
                'state': target_state,
            })

    if method == 'CheckTransaction':
        ext_id = str(params.get('id') or '').strip()
        payment = Payment.objects.filter(
            external_id=ext_id,
            payment_method=Payment.PaymentMethod.PAYME,
            treatment__isnull=True,
            **clinic_filter,
        ).first()
        if payment is None:
            return _payme_error(rpc_id, -31003, "Tranzaksiya topilmadi")

        if payment.status == Payment.Status.CANCELLED:
            state = -2 if payment.was_paid_before_cancel else -1
        else:
            state = {
                Payment.Status.PENDING: 1,
                Payment.Status.PAID: 2,
                Payment.Status.FAILED: -1,
            }.get(payment.status, 1)
        return _payme_result(rpc_id, {
            'create_time': _to_epoch_ms(payment.payment_date),
            'perform_time': _to_epoch_ms(payment.payment_date) if (payment.status == Payment.Status.PAID or payment.was_paid_before_cancel) else 0,
            'cancel_time': _to_epoch_ms(payment.cancelled_at or payment.payment_date) if state < 0 else 0,
            'transaction': str(payment.id),
            'state': state,
            'reason': payment.cancel_reason if state < 0 else None,
        })

    return _payme_error(rpc_id, -32601, "Usul topilmadi", "Метод не найден", "Method not found")


def _compute_click_signature(
    *,
    click_trans_id,
    service_id,
    secret_key,
    merchant_trans_id,
    merchant_prepare_id,
    amount,
    action,
    sign_time,
):
    if str(action) == '1':
        raw = (
            f"{click_trans_id}{service_id}{secret_key}"
            f"{merchant_trans_id}{merchant_prepare_id}{amount}{action}{sign_time}"
        )
    else:
        raw = (
            f"{click_trans_id}{service_id}{secret_key}"
            f"{merchant_trans_id}{amount}{action}{sign_time}"
        )
    return hashlib.md5(raw.encode('utf-8')).hexdigest()


def handle_click_webhook_request(request, clinic=None):
    """Handles Click SHOP-API Prepare (action=0) and Complete (action=1) webhooks per clinic."""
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

    creds = _get_click_creds(clinic)
    configured_service_id = creds['service_id']
    secret_key = creds['secret_key']
    clinic_filter = {'clinic': clinic} if clinic is not None else {}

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
        payment = (
            Payment.objects.select_for_update()
            .filter(
                order_id=merchant_trans_id,
                payment_method=Payment.PaymentMethod.CLICK,
                treatment__isnull=True,
                **clinic_filter,
            )
            .first()
        )
        if payment is None:
            return {'error': -5 if action == '0' else -6, 'error_note': 'Order does not exist'}

        if abs(amount_dec - payment.amount_paid) >= Decimal('0.01'):
            return {'error': -2, 'error_note': 'Incorrect parameter amount'}

        if action == '0':
            if payment.status == Payment.Status.PAID:
                return {'error': -4, 'error_note': 'Already paid'}
            if payment.status in (Payment.Status.CANCELLED, Payment.Status.FAILED):
                return {'error': -9, 'error_note': 'Transaction cancelled'}

            payment.external_id = (click_trans_id or payment.external_id or '')[:128] or None
            if click_paydoc_id:
                payment.transaction_id = click_paydoc_id[:128]
            payment.save(update_fields=['external_id', 'transaction_id'])
            return {
                'click_trans_id': click_trans_id,
                'merchant_trans_id': merchant_trans_id,
                'merchant_prepare_id': payment.id,
                'error': 0,
                'error_note': 'Success',
            }

        # action == '1' (Complete)
        if not merchant_prepare_id or str(payment.id) != merchant_prepare_id:
            return {'error': -6, 'error_note': 'Transaction does not exist'}

        if click_error_code < 0:
            if payment.status == Payment.Status.PENDING:
                payment.status = Payment.Status.CANCELLED
                payment.save(update_fields=['status'])
            return {'error': -9, 'error_note': 'Transaction cancelled'}

        if payment.status == Payment.Status.PAID:
            if payment.external_id and click_trans_id and str(payment.external_id) == click_trans_id:
                return {
                    'click_trans_id': click_trans_id,
                    'merchant_trans_id': merchant_trans_id,
                    'merchant_confirm_id': payment.id,
                    'error': 0,
                    'error_note': 'Success',
                }
            return {'error': -4, 'error_note': 'Already paid'}

        if payment.status != Payment.Status.PENDING:
            return {'error': -9, 'error_note': 'Transaction cancelled'}

        tx_id = click_paydoc_id or click_trans_id
        payment, _ = confirm_payment_as_paid(
            payment,
            external_id=click_trans_id,
            transaction_id=tx_id,
        )
        return {
            'click_trans_id': click_trans_id,
            'merchant_trans_id': merchant_trans_id,
            'merchant_confirm_id': payment.id,
            'error': 0,
            'error_note': 'Success',
        }
