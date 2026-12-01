import json
import logging
import secrets

from django.conf import settings
from django.db import IntegrityError, transaction
from django.http import HttpResponse, JsonResponse
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_POST

from .models import Patient
from .portal_views import is_dentist_telegram_user, resolve_or_create_telegram_patient
from .telegram import (
    TelegramError,
    get_webhook_secret,
    parse_verified_web_app_data,
    send_telegram_message,
)


logger = logging.getLogger(__name__)


def _parse_start_command(text):
    raw_text = text.strip()
    if raw_text.startswith("/start="):
        return "/start", raw_text[len("/start="):].strip()
    command, _, payload = raw_text.partition(" ")
    return command.split("@", 1)[0], payload.strip()


@csrf_exempt
@require_POST
def telegram_webhook(request):
    expected_secret = get_webhook_secret()
    supplied_secret = request.headers.get("X-Telegram-Bot-Api-Secret-Token", "")
    if not expected_secret:
        return HttpResponse(status=503)
    if not secrets.compare_digest(expected_secret, supplied_secret):
        return HttpResponse(status=403)

    try:
        update = json.loads(request.body)
    except (json.JSONDecodeError, UnicodeDecodeError):
        return JsonResponse({"error": "Invalid JSON."}, status=400)
    if not isinstance(update, dict):
        return JsonResponse({"error": "Invalid Telegram update."}, status=400)

    message = update.get("message", {})
    if not isinstance(message, dict):
        return JsonResponse({"error": "Invalid Telegram message."}, status=400)
    chat = message.get("chat", {})
    telegram_user = message.get("from", {})
    text = message.get("text", "")
    if not isinstance(chat, dict) or not isinstance(telegram_user, dict) or not isinstance(text, str):
        return JsonResponse({"error": "Invalid Telegram message."}, status=400)
    chat_id = chat.get("id")
    if chat.get("type") != "private" or chat_id is None or telegram_user.get("id") != chat_id:
        return JsonResponse({"ok": True})

    command, token_payload = _parse_start_command(text)
    if command != "/start":
        return JsonResponse({"ok": True})

    incoming_username = str(telegram_user.get("username") or "").strip().lstrip("@")
    incoming_first_name = str(telegram_user.get("first_name") or "").strip()
    incoming_last_name = str(telegram_user.get("last_name") or "").strip()

    if not token_payload:
        if is_dentist_telegram_user(chat_id):
            reply = "Assalomu alaykum! Siz shifokor (Dentist CRM) sifatida tasdiqlandingiz. Boshqaruv panelini ochish uchun ilova tugmasini bosing."
            try:
                send_telegram_message(chat_id, reply)
            except TelegramError:
                logger.exception("Could not send Telegram dentist /start response.")
            return JsonResponse({"ok": True, "linked": False, "role": "dentist"})

        reply = None
        linked = False
        created = False
        try:
            already_linked = Patient.objects.filter(telegram_chat_id=chat_id).exists()
            patient, created, _ = resolve_or_create_telegram_patient(
                chat_id=chat_id,
                username=incoming_username,
                first_name=incoming_first_name,
                last_name=incoming_last_name,
            )
            linked = patient is not None
            if created:
                reply = (
                    "Assalomu alaykum! Siz uchun klinika bemor profili yaratildi. "
                    "Mini App orqali bo'sh vaqtlarga yozilishingiz va balansingizni ko'rishingiz mumkin."
                )
            elif already_linked:
                reply = "Telegram hisobingiz allaqachon bemor kartasiga ulangan. Eslatmalar shu bot orqali yuboriladi."
            else:
                reply = "Telegram hisobingiz bemor kartasiga ulandi. Eslatmalar shu bot orqali yuboriladi."
        except IntegrityError:
            linked = False
            reply = "Salom! Bemor kartangizni ulash uchun klinika yuborgan maxsus bog'lash havolasi orqali kiring."

        try:
            send_telegram_message(chat_id, reply)
        except TelegramError:
            logger.exception("Could not send Telegram /start response.")
            if linked:
                return JsonResponse({"ok": True, "linked": True, "created": created, "warning": "reply_failed"})
            return JsonResponse({"error": "Telegram response could not be sent."}, status=502)
        return JsonResponse({"ok": True, "linked": linked, "created": created})

    now = timezone.now()
    patient = None
    try:
        with transaction.atomic():
            patient = Patient.objects.select_for_update().filter(
                telegram_link_token=token_payload,
                telegram_link_expires_at__gt=now,
            ).first()
            if patient is None:
                reply = "Ushbu bog'lash havolasi yaroqsiz yoki muddati o'tgan."
            elif patient.telegram_chat_id not in (None, chat_id):
                reply = "Ushbu havola boshqa Telegram hisobiga bog'langan."
                patient = None
            else:
                patient.telegram_chat_id = chat_id
                if incoming_username:
                    patient.telegram_username = incoming_username
                patient.save(update_fields=["telegram_chat_id", "telegram_username"])
                reply = "Telegram hisobingiz bemor kartasiga ulandi. Eslatmalar shu bot orqali yuboriladi."
    except IntegrityError:
        patient = None
        reply = "Ushbu Telegram hisobi boshqa bemor kartasiga bog'langan."

    try:
        send_telegram_message(chat_id, reply)
    except TelegramError:
        logger.exception("Could not send Telegram deep-link response.")
        if patient is not None:
            return JsonResponse({"ok": True, "linked": True, "warning": "reply_failed"})
        return JsonResponse({"error": "Telegram response could not be sent."}, status=502)

    return JsonResponse({"ok": True, "linked": patient is not None})


@csrf_exempt
@require_POST
def telegram_link_webapp(request):
    """Mini App startapp/start_param orqali kirgan bemorning chat_id sini bog'laydi."""
    body = {}
    if request.body:
        try:
            parsed = json.loads(request.body)
            if isinstance(parsed, dict):
                body = parsed
        except (json.JSONDecodeError, UnicodeDecodeError):
            body = {}

    init_data = request.headers.get("X-Telegram-Init-Data") or body.get("init_data") or ""
    try:
        auth_data = parse_verified_web_app_data(init_data)
    except TelegramError:
        return JsonResponse({"error": "Telegram bot sozlanmagan."}, status=503)
    if not auth_data:
        return JsonResponse({"error": "Telegram Mini App ma'lumotlari tasdiqlanmadi."}, status=403)

    chat_id = auth_data["user_id"]
    incoming_username = auth_data.get("username", "")
    token_payload = str(body.get("start_param") or body.get("token") or auth_data.get("start_param") or "").strip()

    now = timezone.now()
    patient = None
    linked = False
    conflict = False

    try:
        with transaction.atomic():
            if token_payload:
                patient = Patient.objects.select_for_update().filter(
                    telegram_link_token=token_payload,
                    telegram_link_expires_at__gt=now,
                ).first()
                if patient is not None:
                    if patient.telegram_chat_id not in (None, chat_id):
                        conflict = True
                        patient = None
                    else:
                        patient.telegram_chat_id = chat_id
                        if incoming_username:
                            patient.telegram_username = incoming_username
                        patient.save(update_fields=["telegram_chat_id", "telegram_username"])
                        linked = True

            if not linked and not conflict:
                existing = Patient.objects.filter(telegram_chat_id=chat_id).first()
                if existing is not None:
                    patient = existing
                    linked = True
                elif incoming_username:
                    matches = list(
                        Patient.objects.select_for_update().filter(
                            telegram_username__iexact=incoming_username,
                            telegram_chat_id__isnull=True,
                        )[:2]
                    )
                    if len(matches) == 1:
                        patient = matches[0]
                        patient.telegram_chat_id = chat_id
                        patient.telegram_username = incoming_username
                        patient.save(update_fields=["telegram_chat_id", "telegram_username"])
                        linked = True
    except IntegrityError:
        conflict = True
        linked = False
        patient = None

    if conflict:
        return JsonResponse({"ok": False, "linked": False, "error": "Ushbu hisob boshqa bemorga bog'langan."}, status=409)

    return JsonResponse({
        "ok": True,
        "linked": linked,
        "patient_id": patient.id if patient is not None else None,
    })
