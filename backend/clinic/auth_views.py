import hmac

from django.conf import settings
from django.db import transaction
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from .models import ClinicMember, ClinicSubscription, StaffAuthSession, StaffLoginOTP
from .permissions import extract_bearer_token
from .portal_views import normalize_uz_phone
from .serializers import ClinicMemberSummarySerializer, ClinicSubscriptionSerializer
from .telegram import TelegramError, bot_token_kwargs, send_telegram_message

MAX_OTP_ATTEMPTS = 5


def _phone_digits(raw):
    return ''.join(ch for ch in str(raw or '') if ch.isdigit())


def _find_staff_candidates(*, phone='', telegram_user_id=None, clinic_slug=''):
    """Locate active ClinicMember candidates by phone and/or telegram_user_id, optionally scoped to clinic_slug."""
    qs = ClinicMember.objects.select_related('clinic').filter(
        is_active=True,
        clinic__is_active=True,
    )
    clean_slug = str(clinic_slug or '').strip().lower()
    if clean_slug:
        qs = qs.filter(clinic__slug=clean_slug)

    if telegram_user_id not in (None, ''):
        try:
            tg_id = int(str(telegram_user_id).strip())
        except (TypeError, ValueError):
            return [], "Telegram user ID noto'g'ri."
        return list(qs.filter(telegram_user_id=tg_id).order_by('id')), None

    clean_phone = str(phone or '').strip()
    if not clean_phone:
        return [], "Telefon raqamini kiriting."

    normalized = normalize_uz_phone(clean_phone)
    digits = _phone_digits(clean_phone)
    tail9 = digits[-9:] if len(digits) >= 9 else digits

    matches = []
    for member in qs.exclude(phone='').order_by('id'):
        m_norm = normalize_uz_phone(member.phone)
        m_digits = _phone_digits(member.phone)
        if (normalized and m_norm == normalized) or (tail9 and len(tail9) == 9 and m_digits.endswith(tail9)):
            matches.append(member)
    return matches, None


def _build_auth_payload(member, *, session=None, raw_token=None):
    subscription = ClinicSubscription.get_for_clinic(member.clinic)
    payload = {
        'clinic': {
            'id': member.clinic.id,
            'slug': member.clinic.slug,
            'name': member.clinic.name,
        },
        'member': ClinicMemberSummarySerializer(member).data,
        'staff_role': member.role,
        'subscription': ClinicSubscriptionSerializer(subscription).data,
    }
    if session is not None and raw_token is not None:
        payload['token'] = raw_token
        payload['expires_at'] = session.expires_at
    return payload


@api_view(['POST'])
@authentication_classes([])
@permission_classes([AllowAny])
def web_auth_login_view(request):
    """Telegram'siz telefon + parol orqali ClinicMember login."""
    data = request.data if isinstance(request.data, dict) else {}
    phone = str(data.get('phone') or '').strip()
    password = str(data.get('password') or '')
    clinic_slug = str(data.get('clinic_slug') or data.get('clinic') or '').strip().lower()
    device_name = str(data.get('device_name') or request.headers.get('User-Agent', '')[:120]).strip()

    if not phone or not password:
        return Response(
            {'error': "Telefon raqami va parolni kiriting."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    candidates, err = _find_staff_candidates(phone=phone, clinic_slug=clinic_slug)
    if err:
        return Response({'error': err}, status=status.HTTP_400_BAD_REQUEST)
    if not candidates:
        return Response(
            {'error': "Telefon raqami yoki parol noto'g'ri."},
            status=status.HTTP_401_UNAUTHORIZED,
        )
    distinct_clinics = {}
    for m in candidates:
        distinct_clinics.setdefault(m.clinic_id, m.clinic)
    if len(distinct_clinics) > 1:
        return Response(
            {
                'error': "Bir nechta klinika topildi. Klinikani tanlang.",
                'clinics': [
                    {'slug': c.slug, 'name': c.name}
                    for c in distinct_clinics.values()
                ],
            },
            status=status.HTTP_400_BAD_REQUEST,
        )

    member = next((m for m in candidates if m.check_web_password(password)), None)
    if member is None:
        return Response(
            {'error': "Telefon raqami yoki parol noto'g'ri."},
            status=status.HTTP_401_UNAUTHORIZED,
        )

    session, raw_token = StaffAuthSession.issue_for_member(member, device_name=device_name)
    return Response(
        _build_auth_payload(member, session=session, raw_token=raw_token),
        status=status.HTTP_200_OK,
    )


@api_view(['POST'])
@authentication_classes([])
@permission_classes([AllowAny])
def web_auth_request_otp_view(request):
    """Telegram orqali bir martalik 6 raqamli kirish kodini yuborish."""
    data = request.data if isinstance(request.data, dict) else {}
    phone = str(data.get('phone') or '').strip()
    telegram_user_id = data.get('telegram_user_id')
    clinic_slug = str(data.get('clinic_slug') or data.get('clinic') or '').strip().lower()

    if not phone and telegram_user_id in (None, ''):
        return Response(
            {'error': "Telefon raqami yoki Telegram ID kiriting."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    candidates, err = _find_staff_candidates(
        phone=phone,
        telegram_user_id=telegram_user_id,
        clinic_slug=clinic_slug,
    )
    if err:
        return Response({'error': err}, status=status.HTTP_400_BAD_REQUEST)

    candidates = [m for m in candidates if m.telegram_user_id]
    if not candidates:
        return Response(
            {'error': "Ushbu ma'lumotga bog'langan faol Telegram xodimi topilmadi."},
            status=status.HTTP_404_NOT_FOUND,
        )
    if len(candidates) > 1:
        return Response(
            {
                'error': "Bir nechta klinika topildi. Klinikani tanlang.",
                'clinics': [
                    {'slug': m.clinic.slug, 'name': m.clinic.name}
                    for m in candidates
                ],
            },
            status=status.HTTP_400_BAD_REQUEST,
        )

    member = candidates[0]
    _, code = StaffLoginOTP.issue_for_member(member, ttl_minutes=5)

    bot_token = member.clinic.get_telegram_bot_token()
    if bot_token:
        try:
            send_telegram_message(
                member.telegram_user_id,
                (
                    f"🔐 Dental CRM ({member.clinic.name}) kirish kodi: {code}\n"
                    f"Kod 5 daqiqa amal qiladi. Uni hech kimga bermang."
                ),
                timeout=5,
                **bot_token_kwargs(member.clinic),
            )
            return Response(
                {
                    'ok': True,
                    'clinic_slug': member.clinic.slug,
                    'expires_in': 300,
                    'sent_via': 'telegram',
                },
                status=status.HTTP_200_OK,
            )
        except TelegramError as tg_err:
            if not getattr(settings, 'DEBUG', False):
                return Response(
                    {'error': f"Telegram orqali kod yuborib bo'lmadi: {tg_err}"},
                    status=status.HTTP_502_BAD_GATEWAY,
                )

    if getattr(settings, 'DEBUG', False):
        return Response(
            {
                'ok': True,
                'clinic_slug': member.clinic.slug,
                'expires_in': 300,
                'sent_via': 'debug',
                'dev_code': code,
            },
            status=status.HTTP_200_OK,
        )

    return Response(
        {'error': "Telegram bot sozlanmagan. Parol bilan kirishdan foydalaning."},
        status=status.HTTP_503_SERVICE_UNAVAILABLE,
    )


@api_view(['POST'])
@authentication_classes([])
@permission_classes([AllowAny])
def web_auth_verify_otp_view(request):
    """6 raqamli Telegram OTP kodini tasdiqlab Bearer sessiya tokeni qaytarish."""
    data = request.data if isinstance(request.data, dict) else {}
    phone = str(data.get('phone') or '').strip()
    telegram_user_id = data.get('telegram_user_id')
    clinic_slug = str(data.get('clinic_slug') or data.get('clinic') or '').strip().lower()
    code = str(data.get('code') or '').strip()
    device_name = str(data.get('device_name') or request.headers.get('User-Agent', '')[:120]).strip()

    if not code or not code.isdigit() or len(code) != 6:
        return Response(
            {'error': "6 raqamli kodni kiriting."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    candidates, err = _find_staff_candidates(
        phone=phone,
        telegram_user_id=telegram_user_id,
        clinic_slug=clinic_slug,
    )
    if err:
        return Response({'error': err}, status=status.HTTP_400_BAD_REQUEST)
    if not candidates:
        return Response(
            {'error': "Xodim topilmadi."},
            status=status.HTTP_404_NOT_FOUND,
        )
    if len(candidates) > 1:
        return Response(
            {
                'error': "Bir nechta klinika topildi. Klinikani tanlang.",
                'clinics': [
                    {'slug': m.clinic.slug, 'name': m.clinic.name}
                    for m in candidates
                ],
            },
            status=status.HTTP_400_BAD_REQUEST,
        )

    member = candidates[0]
    now = timezone.now()
    with transaction.atomic():
        otp = (
            StaffLoginOTP.objects.select_for_update()
            .filter(
                member=member,
                used_at__isnull=True,
                expires_at__gt=now,
            )
            .order_by('-created_at')
            .first()
        )
        if otp is None:
            return Response(
                {'error': "Kod topilmadi yoki muddati tugagan. Yangi kod so'rang."},
                status=status.HTTP_401_UNAUTHORIZED,
            )
        if otp.attempts >= MAX_OTP_ATTEMPTS:
            return Response(
                {'error': "Urinishlar limiti tugadi. Yangi kod so'rang."},
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )
        if not hmac.compare_digest(otp.code_hash, StaffLoginOTP.hash_code(code)):
            otp.attempts += 1
            otp.save(update_fields=['attempts'])
            return Response(
                {'error': "Kod noto'g'ri."},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        otp.used_at = now
        otp.save(update_fields=['used_at'])
        session, raw_token = StaffAuthSession.issue_for_member(member, device_name=device_name)

    return Response(
        _build_auth_payload(member, session=session, raw_token=raw_token),
        status=status.HTTP_200_OK,
    )


@api_view(['GET'])
@authentication_classes([])
@permission_classes([AllowAny])
def web_auth_me_view(request):
    """Joriy Bearer web sessiyasi haqida ma'lumot qaytaradi."""
    token = extract_bearer_token(request)
    session = StaffAuthSession.resolve_token(token) if token else None
    if session is None:
        return Response(
            {'authenticated': False, 'error': "Sessiya topilmadi yoki muddati tugagan."},
            status=status.HTTP_401_UNAUTHORIZED,
        )
    payload = _build_auth_payload(session.member)
    payload['authenticated'] = True
    payload['expires_at'] = session.expires_at
    return Response(payload, status=status.HTTP_200_OK)


@api_view(['POST'])
@authentication_classes([])
@permission_classes([AllowAny])
def web_auth_logout_view(request):
    """Joriy Bearer web sessiyasini bekor qiladi."""
    token = extract_bearer_token(request)
    if token:
        StaffAuthSession.objects.filter(
            token_hash=StaffAuthSession.hash_token(token),
            revoked_at__isnull=True,
        ).update(revoked_at=timezone.now())
    return Response({'ok': True}, status=status.HTTP_200_OK)
