from django.conf import settings
from rest_framework import status
from rest_framework.exceptions import APIException
from rest_framework.permissions import BasePermission, SAFE_METHODS

from .models import ClinicMember, ClinicSubscription, StaffAuthSession
from .telegram import TelegramError, parse_verified_web_app_data
from .tenancy import get_request_clinic


def extract_bearer_token(request):
    """Extracts Bearer token string from Authorization header if present."""
    auth_header = (request.headers.get('Authorization') or '').strip()
    if auth_header.startswith('Bearer '):
        return auth_header[7:].strip()
    return ''


def get_request_web_session(request, clinic=None):
    """Resolves and caches active StaffAuthSession from Authorization: Bearer header."""
    if getattr(request, '_web_auth_session_checked', False):
        cached = getattr(request, '_web_auth_session', None)
        if cached is not None and clinic is not None and cached.clinic_id != clinic.id:
            return None
        return cached

    token = extract_bearer_token(request)
    session = StaffAuthSession.resolve_token(token, clinic=clinic) if token else None
    request._web_auth_session = session
    request._web_auth_session_checked = True
    if session is not None:
        request.clinic_member = session.member
        request._clinic_member_resolved = True
    return session


def _is_verified_dentist_request(request):
    """
    Verifies whether the incoming request comes from an authorized staff member
    of the resolved tenant clinic:
    - If `X-Telegram-Init-Data` is provided, strictly validates HMAC signature and
      checks `ClinicMember` for `request.clinic` (with legacy `DENTIST_TELEGRAM_IDS`
      fallback ONLY on the `'default'` clinic).
    - If `X-Telegram-Init-Data` is absent:
        * Superusers are always allowed.
        * Staff users are allowed if they belong to `request.clinic` (or on `'default'`
          when no staff memberships are configured).
        * Allowed in local DEBUG mode.
        * Denied in production when Telegram bot + dentist IDs / clinic members are configured.
    """
    clinic = get_request_clinic(request)
    init_data = (request.headers.get('X-Telegram-Init-Data') or '').strip()
    dentist_ids = getattr(settings, 'DENTIST_TELEGRAM_IDS', frozenset())

    if init_data:
        try:
            auth_data = parse_verified_web_app_data(init_data, clinic=clinic)
        except TelegramError:
            return False
        if not auth_data:
            return False

        user_id = auth_data.get('user_id')
        member = ClinicMember.objects.filter(
            clinic=clinic,
            telegram_user_id=user_id,
            is_active=True,
        ).first()
        if member is not None:
            request.clinic_member = member
            return True

        if clinic.slug == 'default':
            if dentist_ids:
                return user_id in dentist_ids
            has_any_members = ClinicMember.objects.filter(clinic=clinic, is_active=True).exists()
            return not has_any_members
        return False

    bearer_token = extract_bearer_token(request)
    if bearer_token:
        web_session = get_request_web_session(request, clinic=clinic)
        if web_session is not None and web_session.clinic_id == clinic.id and web_session.member.is_active:
            request.clinic_member = web_session.member
            return True
        return False

    user = getattr(request, 'user', None)
    if user and getattr(user, 'is_authenticated', False):
        if getattr(user, 'is_superuser', False):
            return True
        if getattr(user, 'is_staff', False):
            if ClinicMember.objects.filter(clinic=clinic, user=user, is_active=True).exists():
                return True
            if clinic.slug == 'default' and not ClinicMember.objects.filter(
                clinic=clinic, user__isnull=False, is_active=True
            ).exists():
                return True
            return False

    if getattr(settings, 'DEBUG', False):
        return True

    # In production, enforce authentication whenever active clinic members exist
    # (or legacy DENTIST_TELEGRAM_IDS + bot token on the default clinic).
    has_members = ClinicMember.objects.filter(clinic=clinic, is_active=True).exists()
    if has_members:
        return False
    if getattr(settings, 'TELEGRAM_BOT_TOKEN', '') and clinic.slug == 'default' and dentist_ids:
        return False
    return True


def get_request_member(request):
    """
    Returns active ClinicMember for `request.clinic`, caching it on `request.clinic_member`.
    Resolves from verified `X-Telegram-Init-Data` or authenticated `request.user`.
    """
    cached = getattr(request, 'clinic_member', None)
    if cached is not None:
        return cached
    if getattr(request, '_clinic_member_resolved', False):
        return None

    clinic = get_request_clinic(request)
    member = None
    init_data = (request.headers.get('X-Telegram-Init-Data') or '').strip()

    if init_data:
        try:
            auth_data = parse_verified_web_app_data(init_data, clinic=clinic)
        except TelegramError:
            auth_data = None
        if auth_data and auth_data.get('user_id') is not None:
            member = ClinicMember.objects.filter(
                clinic=clinic,
                telegram_user_id=auth_data['user_id'],
                is_active=True,
            ).first()
    else:
        web_session = get_request_web_session(request, clinic=clinic)
        if web_session is not None and web_session.clinic_id == clinic.id:
            member = web_session.member
        else:
            user = getattr(request, 'user', None)
            if user and getattr(user, 'is_authenticated', False):
                member = ClinicMember.objects.filter(
                    clinic=clinic,
                    user=user,
                    is_active=True,
                ).first()

    request.clinic_member = member
    request._clinic_member_resolved = True
    return member


def is_clinic_admin_request(request):
    """
    Returns True when the verified request belongs to a Clinic Admin (or superuser,
    or legacy single-doctor default clinic / local DEBUG without explicit members).
    """
    if not _is_verified_dentist_request(request):
        return False

    user = getattr(request, 'user', None)
    if user and getattr(user, 'is_authenticated', False) and getattr(user, 'is_superuser', False):
        return True

    member = get_request_member(request)
    if member is not None:
        return member.role == ClinicMember.Role.CLINIC_ADMIN

    return True


class IsDentistAPI(BasePermission):
    """Restricts Dentist CRM endpoints to verified clinic staff (or local DEBUG)."""

    message = "Ushbu bo'limga faqat klinika xodimi kira oladi."

    def has_permission(self, request, view):
        return _is_verified_dentist_request(request)


class IsDentistWriteOrReadOnly(BasePermission):
    """Allows public read-only GET (e.g. services/banners) and staff-only writes."""

    message = "O'zgartirish huquqi faqat klinika xodimida mavjud."

    def has_permission(self, request, view):
        if request.method in SAFE_METHODS:
            return True
        return _is_verified_dentist_request(request)


class IsClinicAdminAPI(BasePermission):
    """Restricts endpoint to verified clinic admins (or legacy default-clinic owner)."""

    message = "Ushbu amal faqat klinika admini uchun ruxsat etilgan."

    def has_permission(self, request, view):
        return is_clinic_admin_request(request)


class IsClinicAdminWriteOrStaffReadOnly(BasePermission):
    """Allows staff read-only GET and clinic-admin-only writes."""

    message = "Xodimlarni o'zgartirish huquqi faqat klinika adminida mavjud."

    def has_permission(self, request, view):
        if request.method in SAFE_METHODS:
            return _is_verified_dentist_request(request)
        return is_clinic_admin_request(request)


class SubscriptionExpiredAPIException(APIException):
    status_code = status.HTTP_402_PAYMENT_REQUIRED
    default_code = 'subscription_expired'
    default_detail = {
        'error': "Klinika obuna muddati tugagan. Ma'lumot kiritish uchun obunani uzaytiring.",
        'code': 'subscription_expired',
    }


class HasActiveSubscription(BasePermission):
    """
    Blocks mutating requests (POST/PUT/PATCH/DELETE) with HTTP 402 when a clinic's
    subscription has expired or is suspended. Read-only GET requests and exempt
    subscription/auth/integration/webhook endpoints remain open.
    """

    EXEMPT_PREFIXES = (
        '/api/subscription/',
        '/api/health/',
        '/api/portal/role/',
        '/api/integrations/',
        '/api/clinics/register/',
        '/api/billing/',
        '/api/auth/',
        '/api/payments/payme/',
        '/api/payments/click/',
        '/api/telegram/',
    )

    def has_permission(self, request, view):
        if request.method in SAFE_METHODS:
            return True
        path = request.path or ''
        if any(path.startswith(prefix) for prefix in self.EXEMPT_PREFIXES):
            return True

        clinic = get_request_clinic(request)
        sub = ClinicSubscription.objects.filter(clinic=clinic).first()
        if sub is None:
            return True
        if not sub.is_active_now:
            raise SubscriptionExpiredAPIException()
        return True
