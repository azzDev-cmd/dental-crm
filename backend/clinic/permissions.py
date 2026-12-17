from django.conf import settings
from rest_framework.permissions import BasePermission, SAFE_METHODS

from .telegram import TelegramError, parse_verified_web_app_data


def _is_verified_dentist_request(request):
    """
    Verifies whether the incoming request comes from an authorized Dentist:
    - If `X-Telegram-Init-Data` is provided, strictly validates HMAC signature and
      checks `user_id in DENTIST_TELEGRAM_IDS` (blocking any Telegram patient).
    - If `X-Telegram-Init-Data` is absent:
        * Allowed in local DEBUG mode or authenticated Django staff sessions.
        * Denied in production when Telegram bot + DENTIST_TELEGRAM_IDS are configured.
    """
    init_data = (request.headers.get('X-Telegram-Init-Data') or '').strip()
    dentist_ids = getattr(settings, 'DENTIST_TELEGRAM_IDS', frozenset())

    if init_data:
        try:
            auth_data = parse_verified_web_app_data(init_data)
        except TelegramError:
            return False
        if dentist_ids:
            return auth_data.get('user_id') in dentist_ids
        return True

    user = getattr(request, 'user', None)
    if user and getattr(user, 'is_authenticated', False) and getattr(user, 'is_staff', False):
        return True

    if getattr(settings, 'DEBUG', False):
        return True

    # In production, enforce Telegram initData when dentist IDs & bot token are configured
    if getattr(settings, 'TELEGRAM_BOT_TOKEN', '') and dentist_ids:
        return False
    return True


class IsDentistAPI(BasePermission):
    """Restricts Dentist CRM endpoints to verified dentists (or local DEBUG)."""

    message = "Ushbu bo'limga faqat klinika shifokori kira oladi."

    def has_permission(self, request, view):
        return _is_verified_dentist_request(request)


class IsDentistWriteOrReadOnly(BasePermission):
    """Allows public read-only GET (e.g. services/banners) and dentist-only writes."""

    message = "O'zgartirish huquqi faqat klinika shifokorida mavjud."

    def has_permission(self, request, view):
        if request.method in SAFE_METHODS:
            return True
        return _is_verified_dentist_request(request)
