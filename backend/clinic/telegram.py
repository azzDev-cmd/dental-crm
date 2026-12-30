import hashlib
import hmac
import json
import logging
import time
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qsl, urlencode
from urllib.request import Request, urlopen

from django.conf import settings


logger = logging.getLogger(__name__)
_BOT_USERNAME_CACHE = {}
_REGISTERED_WEBHOOKS = set()


class TelegramError(Exception):
    """Raised when Telegram rejects or cannot process a Bot API request."""


def resolve_bot_token(clinic=None, bot_token=None):
    """Resolve effective Telegram bot token (explicit > clinic custom > global settings)."""
    if bot_token is not None:
        return str(bot_token or '').strip()
    if clinic is not None:
        return clinic.get_telegram_bot_token()
    return (getattr(settings, 'TELEGRAM_BOT_TOKEN', '') or '').strip()


def bot_token_kwargs(clinic=None):
    """Return {'bot_token': ...} ONLY when clinic has a custom white-label bot (keeps default call signatures intact)."""
    if clinic is not None and clinic.has_custom_telegram_bot:
        return {'bot_token': clinic.get_custom_telegram_bot_token()}
    return {}


def get_webhook_secret(clinic=None, bot_token=None):
    """Return configured webhook secret or derive a stable secret from the bot token."""
    if clinic is not None and bot_token is None:
        return clinic.get_telegram_webhook_secret()
    explicit_secret = (getattr(settings, 'TELEGRAM_WEBHOOK_SECRET', '') or '').strip()
    if explicit_secret and bot_token is None:
        return explicit_secret
    token = resolve_bot_token(clinic=clinic, bot_token=bot_token)
    if not token:
        return ''
    return hashlib.sha256(f"dental-crm-webhook:{token}".encode()).hexdigest()[:32]


def telegram_api_request(method, data, timeout=5, bot_token=None):
    token = resolve_bot_token(bot_token=bot_token)
    if not token:
        raise TelegramError("Telegram bot is not configured.")

    request = Request(
        f"https://api.telegram.org/bot{token}/{method}",
        data=urlencode(data).encode(),
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        method="POST",
    )
    try:
        with urlopen(request, timeout=timeout) as response:
            result = json.loads(response.read())
    except HTTPError as error:
        description = ''
        try:
            body = json.loads(error.read().decode('utf-8', errors='ignore'))
            if isinstance(body, dict):
                description = str(body.get('description') or '').strip()
        except (ValueError, UnicodeDecodeError):
            description = ''
        detail = f"HTTP {error.code}" + (f": {description}" if description else '')
        raise TelegramError(f"Telegram Bot API request failed ({detail}).") from error
    except (URLError, TimeoutError, json.JSONDecodeError) as error:
        raise TelegramError(f"Telegram Bot API request failed ({error}).") from error

    if not isinstance(result, dict) or not result.get("ok"):
        description = result.get("description") if isinstance(result, dict) else ''
        raise TelegramError(
            f"Telegram Bot API rejected the request{f': {description}' if description else '.'}"
        )
    return result.get("result")


def _normalize_bot_username(raw_value):
    return (
        (raw_value or '')
        .strip()
        .removeprefix('https://t.me/')
        .removeprefix('http://t.me/')
        .removeprefix('t.me/')
        .lstrip('@')
        .split('?')[0]
        .strip()
    )


def get_bot_username(clinic=None, bot_token=None):
    """Return normalized Telegram bot username from clinic/settings or Bot API getMe."""
    explicit_override = False
    if clinic is not None and clinic.has_custom_telegram_bot:
        clinic_username = _normalize_bot_username(clinic.telegram_bot_username)
        if clinic_username:
            return clinic_username
        token = clinic.get_custom_telegram_bot_token()
        explicit_override = True
    elif bot_token is not None:
        token = str(bot_token or '').strip()
        explicit_override = True
    else:
        configured = _normalize_bot_username(getattr(settings, 'TELEGRAM_BOT_USERNAME', ''))
        if configured:
            return configured
        token = (getattr(settings, 'TELEGRAM_BOT_TOKEN', '') or '').strip()

    if not token:
        return ''
    if token in _BOT_USERNAME_CACHE:
        return _BOT_USERNAME_CACHE[token]

    try:
        req_kwargs = {"timeout": 3}
        if explicit_override:
            req_kwargs["bot_token"] = token
        me = telegram_api_request("getMe", {}, **req_kwargs)
    except TelegramError:
        return ''
    username = str((me or {}).get("username") or "").strip().lstrip("@")
    if username:
        _BOT_USERNAME_CACHE[token] = username
    return username


def ensure_telegram_webhook(default_webhook_url='', clinic=None, bot_token=None):
    """Ensure the Telegram bot webhook is registered once per server process."""
    if clinic is not None and clinic.has_custom_telegram_bot:
        token = clinic.get_custom_telegram_bot_token()
        target_url = (default_webhook_url or '').strip()
        secret = clinic.get_telegram_webhook_secret()
    else:
        token = resolve_bot_token(clinic=clinic, bot_token=bot_token)
        target_url = (getattr(settings, 'TELEGRAM_WEBHOOK_URL', '') or '').strip() or default_webhook_url
        secret = get_webhook_secret(clinic=clinic, bot_token=bot_token)

    if not token or not target_url or not secret or not target_url.startswith('https://'):
        return False

    cache_key = (token, target_url, secret)
    if cache_key in _REGISTERED_WEBHOOKS:
        return True

    try:
        telegram_api_request(
            "setWebhook",
            {
                "url": target_url,
                "secret_token": secret,
                "allowed_updates": json.dumps(["message", "callback_query"]),
            },
            timeout=3,
            bot_token=token,
        )
        _REGISTERED_WEBHOOKS.add(cache_key)
        return True
    except TelegramError as error:
        logger.warning("Could not verify/register Telegram webhook automatically: %s", error)
        return False


def send_telegram_message(chat_id, text, reply_markup=None, timeout=5, bot_token=None):
    payload = {"chat_id": chat_id, "text": text}
    if reply_markup is not None:
        payload["reply_markup"] = json.dumps(reply_markup)
    req_kwargs = {"timeout": timeout}
    if bot_token is not None:
        req_kwargs["bot_token"] = bot_token
    try:
        return telegram_api_request("sendMessage", payload, **req_kwargs)
    except TelegramError:
        if reply_markup is None:
            raise
        logger.warning("Telegram sendMessage failed with reply_markup; retrying plain text.", exc_info=True)
        return telegram_api_request("sendMessage", {"chat_id": chat_id, "text": text}, **req_kwargs)


def answer_callback_query(callback_query_id, text="", timeout=5, bot_token=None):
    if not callback_query_id:
        return None
    payload = {"callback_query_id": callback_query_id}
    if text:
        payload["text"] = text
    req_kwargs = {"timeout": timeout}
    if bot_token is not None:
        req_kwargs["bot_token"] = bot_token
    return telegram_api_request("answerCallbackQuery", payload, **req_kwargs)


def get_telegram_chat(chat_id, timeout=2.5, bot_token=None):
    """Fetch basic Telegram profile info (username, display_name) for a linked chat_id."""
    if not chat_id:
        return None
    req_kwargs = {"timeout": timeout}
    if bot_token is not None:
        req_kwargs["bot_token"] = bot_token
    result = telegram_api_request("getChat", {"chat_id": chat_id}, **req_kwargs)
    if not isinstance(result, dict):
        return None
    first = str(result.get("first_name") or "").strip()
    last = str(result.get("last_name") or "").strip()
    display_name = f"{first} {last}".strip()[:128]
    username = str(result.get("username") or "").strip().lstrip("@")[:64]
    return {
        "display_name": display_name,
        "username": username,
    }


def parse_verified_web_app_data(init_data, clinic=None, bot_token=None):
    """Validate Telegram Mini App initData against the clinic's bot token (or global shared bot)."""
    token = resolve_bot_token(clinic=clinic, bot_token=bot_token)
    if not token:
        raise TelegramError("Telegram bot is not configured.")
    if not init_data:
        return None

    try:
        values = parse_qsl(init_data, keep_blank_values=True, strict_parsing=False)
        data = dict(values)
        received_hash = data.pop("hash")
        if not received_hash:
            return None
        auth_date = int(data["auth_date"])
        user = json.loads(data["user"])
        user_id = int(user["id"])
    except (KeyError, TypeError, ValueError, json.JSONDecodeError):
        logger.warning("Rejected malformed Telegram initData payload.")
        return None

    data_check_string = "\n".join(
        f"{key}={value}" for key, value in sorted(data.items())
    )
    secret_key = hmac.new(
        b"WebAppData",
        token.encode(),
        hashlib.sha256,
    ).digest()
    expected_hash = hmac.new(
        secret_key,
        data_check_string.encode(),
        hashlib.sha256,
    ).hexdigest()
    if not hmac.compare_digest(received_hash, expected_hash):
        logger.warning("Rejected Telegram initData: HMAC signature mismatch.")
        return None

    now = int(time.time())
    if auth_date > now + 60 or now - auth_date > 86400:
        logger.warning("Rejected Telegram initData: expired auth_date (%s vs %s).", auth_date, now)
        return None

    return {
        "user_id": user_id,
        "username": str(user.get("username") or "").strip().lstrip("@"),
        "first_name": str(user.get("first_name") or "").strip(),
        "last_name": str(user.get("last_name") or "").strip(),
        "start_param": str(data.get("start_param") or "").strip(),
    }


def validate_web_app_init_data(init_data, clinic=None, bot_token=None):
    parsed = parse_verified_web_app_data(init_data, clinic=clinic, bot_token=bot_token)
    return parsed["user_id"] if parsed else None
