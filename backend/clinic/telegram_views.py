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
from .portal_views import (
    is_dentist_telegram_user,
    is_patient_profile_complete,
    normalize_uz_phone,
    resolve_or_create_telegram_patient,
)
from .telegram import (
    TelegramError,
    answer_callback_query,
    get_webhook_secret,
    parse_verified_web_app_data,
    send_telegram_message,
)


logger = logging.getLogger(__name__)

ONBOARDING_RESTART_CALLBACK = "onboarding:restart"


def _parse_start_command(text):
    raw_text = (text or "").strip()
    if raw_text.lower().startswith("/start="):
        return "/start", raw_text[len("/start="):].strip()
    command, _, payload = raw_text.partition(" ")
    return command.split("@", 1)[0].lower(), payload.strip()


def _mini_app_inline_keyboard(include_restart=True, button_text="🦷 Mijoz portalini ochish"):
    rows = []
    webapp_url = (getattr(settings, "TELEGRAM_WEBAPP_URL", "") or "").strip()
    if webapp_url.startswith("https://"):
        rows.append([{"text": button_text, "web_app": {"url": webapp_url}}])
    if include_restart:
        rows.append([{"text": "✏️ Ma'lumotlarni yangilash", "callback_data": ONBOARDING_RESTART_CALLBACK}])
    return {"inline_keyboard": rows} if rows else None


def _phone_lookup_variants(normalized_phone):
    """Return both +998901234567 and spaced +998 90 123 45 67 forms for matching legacy records."""
    variants = [normalized_phone]
    digits = "".join(ch for ch in str(normalized_phone or "") if ch.isdigit())
    if digits.startswith("998") and len(digits) == 12:
        spaced = f"+{digits[:3]} {digits[3:5]} {digits[5:8]} {digits[8:10]} {digits[10:12]}"
        if spaced not in variants:
            variants.append(spaced)
    return variants


def _phone_request_keyboard():
    return {
        "keyboard": [[{"text": "📱 Telefon raqamni yuborish", "request_contact": True}]],
        "resize_keyboard": True,
        "one_time_keyboard": True,
    }


def _name_prompt_message(with_greeting=False):
    prompt = "Iltimos, ism va familiyangizni kiriting (masalan: Azizbek Rustamov):"
    if with_greeting:
        return f"Dentistry ga xush kelibsiz! 👋\n\n{prompt}"
    return prompt


def _phone_prompt_message(first_name="", retry=False):
    if retry:
        return (
            "Telefon raqam formati noto'g'ri. "
            "Iltimos, +998 94 466 86 00 ko'rinishida kiriting yoki pastdagi tugma orqali yuboring:"
        )
    prefix = f"Rahmat, {first_name}! " if first_name else "Rahmat! "
    return (
        f"{prefix}Endi telefon raqamingizni kiriting "
        "(masalan: +998 94 466 86 00) yoki pastdagi tugma orqali yuboring:"
    )


def _merge_telegram_onboarding_patient(*, stub_patient, phone_owner, chat_id, username):
    """Merge stub Telegram record into an existing Patient matching the phone number."""
    stub_patient.appointments.update(patient=phone_owner)
    stub_patient.payments.update(patient=phone_owner)
    existing_tooth_numbers = set(phone_owner.teeth.values_list("tooth_number", flat=True))
    stub_patient.teeth.filter(tooth_number__in=existing_tooth_numbers).delete()
    stub_patient.teeth.update(patient=phone_owner)

    entered_first = (stub_patient.first_name or "").strip()
    entered_last = (stub_patient.last_name or "").strip()
    stub_patient.delete()

    update_fields = ["telegram_chat_id", "telegram_onboarding_step", "updated_at"]
    phone_owner.telegram_chat_id = chat_id
    phone_owner.telegram_onboarding_step = Patient.OnboardingStep.NONE

    if username and phone_owner.telegram_username != username:
        phone_owner.telegram_username = username
        update_fields.append("telegram_username")

    if entered_first and (
        not (phone_owner.first_name or "").strip()
        or phone_owner.first_name.startswith("Mijoz ")
    ):
        phone_owner.first_name = entered_first[:100]
        update_fields.append("first_name")

    if entered_last and not (phone_owner.last_name or "").strip():
        phone_owner.last_name = entered_last[:100]
        update_fields.append("last_name")

    phone_owner.save(update_fields=update_fields)
    return phone_owner


def _handle_callback_query(callback_query):
    callback_id = callback_query.get("id")
    from_user = callback_query.get("from", {})
    message = callback_query.get("message", {})
    chat = message.get("chat", {}) if isinstance(message, dict) else {}
    data = str(callback_query.get("data") or "").strip()
    chat_id = chat.get("id")

    if (
        not isinstance(from_user, dict)
        or chat.get("type") != "private"
        or chat_id is None
        or from_user.get("id") != chat_id
    ):
        return JsonResponse({"ok": True})

    try:
        answer_callback_query(callback_id)
    except TelegramError:
        logger.debug("Could not answer Telegram callback query.", exc_info=True)

    if is_dentist_telegram_user(chat_id):
        return JsonResponse({"ok": True, "role": "dentist"})

    if data == ONBOARDING_RESTART_CALLBACK:
        patient, _, _ = resolve_or_create_telegram_patient(
            chat_id=chat_id,
            username=str(from_user.get("username") or "").strip().lstrip("@"),
            first_name=str(from_user.get("first_name") or "").strip(),
            last_name=str(from_user.get("last_name") or "").strip(),
        )
        patient.telegram_onboarding_step = Patient.OnboardingStep.AWAITING_FULL_NAME
        patient.save(update_fields=["telegram_onboarding_step", "updated_at"])
        try:
            send_telegram_message(
                chat_id,
                _name_prompt_message(with_greeting=False),
                reply_markup={"remove_keyboard": True},
            )
        except TelegramError:
            logger.exception("Could not send Telegram onboarding restart prompt.")
            return JsonResponse({"ok": True, "warning": "reply_failed"})
        return JsonResponse({"ok": True, "step": patient.telegram_onboarding_step})

    return JsonResponse({"ok": True})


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

    if isinstance(update.get("callback_query"), dict):
        return _handle_callback_query(update["callback_query"])

    message = update.get("message", {})
    if not isinstance(message, dict):
        return JsonResponse({"error": "Invalid Telegram message."}, status=400)
    chat = message.get("chat", {})
    telegram_user = message.get("from", {})
    raw_text = message.get("text")
    text = raw_text if isinstance(raw_text, str) else ""
    contact = message.get("contact")
    if not isinstance(chat, dict) or not isinstance(telegram_user, dict):
        return JsonResponse({"error": "Invalid Telegram message."}, status=400)
    if raw_text is not None and not isinstance(raw_text, str):
        return JsonResponse({"error": "Invalid Telegram message."}, status=400)

    chat_id = chat.get("id")
    if chat.get("type") != "private" or chat_id is None or telegram_user.get("id") != chat_id:
        return JsonResponse({"ok": True})

    incoming_username = str(telegram_user.get("username") or "").strip().lstrip("@")
    incoming_first_name = str(telegram_user.get("first_name") or "").strip()
    incoming_last_name = str(telegram_user.get("last_name") or "").strip()

    command, token_payload = _parse_start_command(text)

    if command != "/start":
        if is_dentist_telegram_user(chat_id):
            return JsonResponse({"ok": True, "role": "dentist"})

        patient = Patient.objects.filter(telegram_chat_id=chat_id).first()
        if patient is None:
            try:
                send_telegram_message(
                    chat_id,
                    "Dentistry ga xush kelibsiz! Ro'yxatdan o'tishni boshlash uchun /start buyrug'ini yuboring.",
                )
            except TelegramError:
                logger.exception("Could not send Telegram /start instruction.")
                return JsonResponse({"error": "Telegram response could not be sent."}, status=502)
            return JsonResponse({"ok": True, "linked": False})

        if patient.telegram_onboarding_step == Patient.OnboardingStep.AWAITING_FULL_NAME:
            cleaned_name = " ".join(text.strip().split())
            if not cleaned_name or cleaned_name.startswith("/") or not any(ch.isalpha() for ch in cleaned_name):
                try:
                    send_telegram_message(
                        chat_id,
                        _name_prompt_message(with_greeting=False),
                        reply_markup={"remove_keyboard": True},
                    )
                except TelegramError:
                    logger.exception("Could not re-prompt patient for full name.")
                    return JsonResponse({"ok": True, "warning": "reply_failed"})
                return JsonResponse({"ok": True, "step": patient.telegram_onboarding_step})

            parts = cleaned_name.split(" ")
            patient.first_name = parts[0][:100]
            patient.last_name = " ".join(parts[1:])[:100] if len(parts) > 1 else ""
            update_fields = ["first_name", "last_name", "telegram_onboarding_step", "updated_at"]
            patient.telegram_onboarding_step = Patient.OnboardingStep.AWAITING_PHONE
            if incoming_username and patient.telegram_username != incoming_username:
                patient.telegram_username = incoming_username
                update_fields.append("telegram_username")
            patient.save(update_fields=update_fields)

            try:
                send_telegram_message(
                    chat_id,
                    _phone_prompt_message(patient.first_name, retry=False),
                    reply_markup=_phone_request_keyboard(),
                )
            except TelegramError:
                logger.exception("Could not send Telegram phone request.")
                return JsonResponse({"ok": True, "step": patient.telegram_onboarding_step, "warning": "reply_failed"})
            return JsonResponse({"ok": True, "step": patient.telegram_onboarding_step})

        if patient.telegram_onboarding_step == Patient.OnboardingStep.AWAITING_PHONE:
            raw_phone = ""
            if isinstance(contact, dict) and contact.get("user_id") in (None, chat_id):
                raw_phone = str(contact.get("phone_number") or "").strip()
            else:
                raw_phone = text.strip()

            normalized_phone = normalize_uz_phone(raw_phone)
            if normalized_phone is None:
                try:
                    send_telegram_message(
                        chat_id,
                        _phone_prompt_message(retry=True),
                        reply_markup=_phone_request_keyboard(),
                    )
                except TelegramError:
                    logger.exception("Could not send Telegram invalid-phone retry.")
                    return JsonResponse({"ok": True, "step": patient.telegram_onboarding_step, "warning": "reply_failed"})
                return JsonResponse({"ok": True, "step": patient.telegram_onboarding_step})

            conflict = False
            try:
                with transaction.atomic():
                    locked = Patient.objects.select_for_update().get(pk=patient.pk)
                    phone_owner = (
                        Patient.objects.select_for_update()
                        .filter(phone__in=_phone_lookup_variants(normalized_phone))
                        .exclude(pk=locked.pk)
                        .first()
                    )
                    if phone_owner is not None:
                        if phone_owner.telegram_chat_id not in (None, chat_id):
                            conflict = True
                        else:
                            patient = _merge_telegram_onboarding_patient(
                                stub_patient=locked,
                                phone_owner=phone_owner,
                                chat_id=chat_id,
                                username=incoming_username,
                            )
                    else:
                        locked.phone = normalized_phone
                        locked.telegram_onboarding_step = Patient.OnboardingStep.NONE
                        update_fields = ["phone", "telegram_onboarding_step", "updated_at"]
                        if incoming_username and locked.telegram_username != incoming_username:
                            locked.telegram_username = incoming_username
                            update_fields.append("telegram_username")
                        locked.save(update_fields=update_fields)
                        patient = locked
            except IntegrityError:
                conflict = True

            if conflict:
                try:
                    send_telegram_message(
                        chat_id,
                        "Ushbu telefon raqami boshqa Telegram hisobiga bog'langan. Iltimos, boshqa raqam kiriting yoki klinika bilan bog'laning.",
                        reply_markup=_phone_request_keyboard(),
                    )
                except TelegramError:
                    logger.exception("Could not send Telegram phone conflict message.")
                return JsonResponse({"ok": True, "linked": False, "step": Patient.OnboardingStep.AWAITING_PHONE})

            reply = (
                f"✅ Ma'lumotlaringiz muvaffaqiyatli saqlandi!\n\n"
                f"👤 {patient.full_name}\n"
                f"📞 {patient.phone}\n\n"
                "Endi quyidagi tugma orqali Mijoz portalini ochishingiz mumkin:"
            )
            try:
                send_telegram_message(
                    chat_id,
                    reply,
                    reply_markup=_mini_app_inline_keyboard(include_restart=True),
                )
            except TelegramError:
                logger.exception("Could not send Telegram onboarding completion message.")
                return JsonResponse({"ok": True, "linked": True, "completed": True, "warning": "reply_failed"})
            return JsonResponse({"ok": True, "linked": True, "completed": True, "patient_id": patient.id})

        reply = "Mijoz portalini ochish uchun quyidagi tugmani bosing:"
        try:
            send_telegram_message(
                chat_id,
                reply,
                reply_markup=_mini_app_inline_keyboard(include_restart=True),
            )
        except TelegramError:
            logger.exception("Could not send Telegram default message.")
            return JsonResponse({"ok": True, "warning": "reply_failed"})
        return JsonResponse({"ok": True, "linked": True})

    if not token_payload:
        if is_dentist_telegram_user(chat_id):
            reply = "Assalomu alaykum! Siz shifokor (Dentist CRM) sifatida tasdiqlandingiz. Boshqaruv panelini ochish uchun ilova tugmasini bosing."
            try:
                send_telegram_message(
                    chat_id,
                    reply,
                    reply_markup=_mini_app_inline_keyboard(
                        include_restart=False,
                        button_text="🦷 Dental CRM ni ochish",
                    ),
                )
            except TelegramError:
                logger.exception("Could not send Telegram dentist /start response.")
            return JsonResponse({"ok": True, "linked": False, "role": "dentist"})

        reply = _name_prompt_message(with_greeting=True)
        reply_markup = None
        linked = False
        created = False
        step = Patient.OnboardingStep.NONE
        try:
            patient, created, _ = resolve_or_create_telegram_patient(
                chat_id=chat_id,
                username=incoming_username,
                first_name=incoming_first_name,
                last_name=incoming_last_name,
            )
            linked = patient is not None
            if patient is not None and is_patient_profile_complete(patient) and not created:
                if patient.telegram_onboarding_step:
                    patient.telegram_onboarding_step = Patient.OnboardingStep.NONE
                    patient.save(update_fields=["telegram_onboarding_step", "updated_at"])
                reply = (
                    f"Dentistry ga xush kelibsiz, {patient.first_name}! 👋\n\n"
                    f"Profilingiz tayyor:\n👤 {patient.full_name}\n📞 {patient.phone}\n\n"
                    "Quyidagi tugma orqali Mijoz portalini ochishingiz mumkin:"
                )
                reply_markup = _mini_app_inline_keyboard(include_restart=True)
            elif patient is not None:
                step = Patient.OnboardingStep.AWAITING_FULL_NAME
                if patient.telegram_onboarding_step != step:
                    patient.telegram_onboarding_step = step
                    patient.save(update_fields=["telegram_onboarding_step", "updated_at"])
                reply = _name_prompt_message(with_greeting=True)
                reply_markup = {"remove_keyboard": True}
        except IntegrityError:
            linked = False
            reply = "Salom! Bemor kartangizni ulash uchun klinika yuborgan maxsus bog'lash havolasi orqali kiring."

        try:
            send_telegram_message(chat_id, reply, reply_markup=reply_markup)
        except TelegramError:
            logger.exception("Could not send Telegram /start response.")
            if linked:
                return JsonResponse({"ok": True, "linked": True, "created": created, "step": step, "warning": "reply_failed"})
            return JsonResponse({"error": "Telegram response could not be sent."}, status=502)
        return JsonResponse({"ok": True, "linked": linked, "created": created, "step": step})

    now = timezone.now()
    patient = None
    reply_markup = None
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
                update_fields = ["telegram_chat_id", "updated_at"]
                if incoming_username and patient.telegram_username != incoming_username:
                    patient.telegram_username = incoming_username
                    update_fields.append("telegram_username")

                if is_patient_profile_complete(patient):
                    if patient.telegram_onboarding_step:
                        patient.telegram_onboarding_step = Patient.OnboardingStep.NONE
                        update_fields.append("telegram_onboarding_step")
                    reply = "Telegram hisobingiz bemor kartasiga ulandi. Eslatmalar shu bot orqali yuboriladi."
                    reply_markup = _mini_app_inline_keyboard(include_restart=True)
                else:
                    if not (patient.first_name or "").strip():
                        patient.telegram_onboarding_step = Patient.OnboardingStep.AWAITING_FULL_NAME
                        reply = _name_prompt_message(with_greeting=True)
                        reply_markup = {"remove_keyboard": True}
                    else:
                        patient.telegram_onboarding_step = Patient.OnboardingStep.AWAITING_PHONE
                        reply = _phone_prompt_message(patient.first_name, retry=False)
                        reply_markup = _phone_request_keyboard()
                    update_fields.append("telegram_onboarding_step")
                patient.save(update_fields=update_fields)
    except IntegrityError:
        patient = None
        reply = "Ushbu Telegram hisobi boshqa bemor kartasiga bog'langan."

    try:
        send_telegram_message(chat_id, reply, reply_markup=reply_markup)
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
