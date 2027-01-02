from datetime import datetime
import json
import logging
import re
import secrets

from django.conf import settings
from django.db import IntegrityError, transaction
from django.db.models import Q
from django.http import HttpResponse, JsonResponse
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_POST

from .models import Clinic, ClinicMember, Patient
from .tenancy import extract_clinic_slug, get_request_clinic
from .portal_views import (
    invalidate_patient_chat_cache,
    is_dentist_telegram_user,
    is_patient_profile_complete,
    normalize_uz_phone,
    resolve_or_create_telegram_patient,
)
from .telegram import (
    TelegramError,
    answer_callback_query,
    bot_token_kwargs,
    get_webhook_secret,
    parse_verified_web_app_data,
    send_telegram_message,
)


logger = logging.getLogger(__name__)

ONBOARDING_RESTART_CALLBACK = "onboarding:restart"
ONBOARDING_SKIP_BIRTHDATE_CALLBACK = "onboarding:skip_birth_date"
LANGUAGE_PROMPT_CALLBACK = "onboarding:language"
LANGUAGE_CALLBACK_PREFIX = "lang:"
SUPPORTED_LANGUAGES = ("uz", "ru", "en")

SKIP_BIRTHDATE_TEXTS = {
    "o'tkazib yuborish",
    "otkazib yuborish",
    "o‘tkazib yuborish",
    "keyinroq",
    "skip",
    "/skip",
    "пропустить",
    "-",
}

BOT_TEXTS = {
    "uz": {
        "welcome_and_ask_name": (
            "Dentistry ga xush kelibsiz! 👋\n\n"
            "Iltimos, ism va familiyangizni kiriting (masalan: Azizbek Rustamov):"
        ),
        "ask_name": "Iltimos, ism va familiyangizni kiriting (masalan: Azizbek Rustamov):",
        "ask_phone": (
            "Rahmat, {name}! Endi telefon raqamingizni kiriting "
            "(masalan: +998 94 466 86 00) yoki pastdagi tugma orqali yuboring:"
        ),
        "ask_phone_generic": (
            "Endi telefon raqamingizni kiriting "
            "(masalan: +998 94 466 86 00) yoki pastdagi tugma orqali yuboring:"
        ),
        "invalid_phone": (
            "Telefon raqam formati noto'g'ri. "
            "Iltimos, +998 94 466 86 00 ko'rinishida kiriting yoki pastdagi tugma orqali yuboring:"
        ),
        "share_phone_btn": "📱 Telefon raqamni yuborish",
        "ask_birth_date": (
            "Rahmat! Endi tug'ilgan sanangizni kiriting "
            "(DD.MM.YYYY formatida, masalan: 15.05.1995).\n\n"
            "Agar xohlasangiz, pastdagi tugma orqali o'tkazib yuborishingiz mumkin:"
        ),
        "invalid_birth_date": (
            "Tug'ilgan sana formati noto'g'ri. "
            "Iltimos, DD.MM.YYYY ko'rinishida kiriting (masalan: 15.05.1995) yoki o'tkazib yuboring:"
        ),
        "skip_birth_date_btn": "⏭ O'tkazib yuborish",
        "not_entered": "Kiritilmagan",
        "phone_conflict": (
            "Ushbu telefon raqami boshqa Telegram hisobiga bog'langan. "
            "Iltimos, boshqa raqam kiriting yoki klinika bilan bog'laning."
        ),
        "completed": (
            "✅ Ma'lumotlaringiz muvaffaqiyatli saqlandi!\n\n"
            "{summary}\n\n"
            "Endi quyidagi tugma orqali Mijoz portalini ochishingiz mumkin:"
        ),
        "ready": (
            "Dentistry ga xush kelibsiz, {name}! 👋\n\n"
            "Profilingiz tayyor:\n"
            "{summary}\n\n"
            "Quyidagi tugma orqali Mijoz portalini ochishingiz mumkin:"
        ),
        "open_portal_btn": "🦷 Mijoz portalini ochish",
        "restart_btn": "✏️ Ma'lumotlarni yangilash",
        "change_lang_btn": "🌐 Tilni o'zgartirish",
        "default_hint": "Mijoz portalini ochish uchun quyidagi tugmani bosing:",
        "start_hint": "Dentistry ga xush kelibsiz! Ro'yxatdan o'tishni boshlash uchun /start buyrug'ini yuboring.",
        "token_linked_complete": "Telegram hisobingiz bemor kartasiga ulandi. Eslatmalar shu bot orqali yuboriladi.",
    },
    "ru": {
        "welcome_and_ask_name": (
            "Добро пожаловать в Dentistry! 👋\n\n"
            "Пожалуйста, введите ваше имя и фамилию (например: Азизбек Рустамов):"
        ),
        "ask_name": "Пожалуйста, введите ваше имя и фамилию (например: Азизбек Рустамов):",
        "ask_phone": (
            "Спасибо, {name}! Теперь введите ваш номер телефона "
            "(например: +998 94 466 86 00) или отправьте через кнопку ниже:"
        ),
        "ask_phone_generic": (
            "Теперь введите ваш номер телефона "
            "(например: +998 94 466 86 00) или отправьте через кнопку ниже:"
        ),
        "invalid_phone": (
            "Неверный формат номера телефона. "
            "Пожалуйста, введите в формате +998 94 466 86 00 или отправьте через кнопку ниже:"
        ),
        "share_phone_btn": "📱 Отправить номер телефона",
        "ask_birth_date": (
            "Спасибо! Теперь введите вашу дату рождения "
            "(в формате ДД.ММ.ГГГГ, например: 15.05.1995).\n\n"
            "При желании вы можете пропустить этот шаг кнопкой ниже:"
        ),
        "invalid_birth_date": (
            "Неверный формат даты рождения. "
            "Пожалуйста, введите в формате ДД.ММ.ГГГГ (например: 15.05.1995) или нажмите пропустить:"
        ),
        "skip_birth_date_btn": "⏭ Пропустить",
        "not_entered": "Не указана",
        "phone_conflict": (
            "Этот номер телефона уже привязан к другому аккаунту Telegram. "
            "Пожалуйста, введите другой номер или свяжитесь с клиникой."
        ),
        "completed": (
            "✅ Ваши данные успешно сохранены!\n\n"
            "{summary}\n\n"
            "Теперь вы можете открыть клиентский портал по кнопке ниже:"
        ),
        "ready": (
            "Добро пожаловать в Dentistry, {name}! 👋\n\n"
            "Ваш профиль готов:\n"
            "{summary}\n\n"
            "Вы можете открыть клиентский портал по кнопке ниже:"
        ),
        "open_portal_btn": "🦷 Открыть портал клиента",
        "restart_btn": "✏️ Обновить данные",
        "change_lang_btn": "🌐 Сменить язык",
        "default_hint": "Нажмите кнопку ниже, чтобы открыть портал клиента:",
        "start_hint": "Добро пожаловать в Dentistry! Нажмите /start для начала регистрации.",
        "token_linked_complete": "Ваш аккаунт Telegram привязан к карте пациента. Напоминания будут приходить сюда.",
    },
    "en": {
        "welcome_and_ask_name": (
            "Welcome to Dentistry! 👋\n\n"
            "Please enter your first and last name (e.g., Azizbek Rustamov):"
        ),
        "ask_name": "Please enter your first and last name (e.g., Azizbek Rustamov):",
        "ask_phone": (
            "Thank you, {name}! Now please enter your phone number "
            "(e.g., +998 94 466 86 00) or share it using the button below:"
        ),
        "ask_phone_generic": (
            "Now please enter your phone number "
            "(e.g., +998 94 466 86 00) or share it using the button below:"
        ),
        "invalid_phone": (
            "Invalid phone number format. "
            "Please enter it like +998 94 466 86 00 or share using the button below:"
        ),
        "share_phone_btn": "📱 Share phone number",
        "ask_birth_date": (
            "Thank you! Now please enter your date of birth "
            "(in DD.MM.YYYY format, e.g., 15.05.1995).\n\n"
            "If you prefer, you can skip this step using the button below:"
        ),
        "invalid_birth_date": (
            "Invalid date of birth format. "
            "Please enter it as DD.MM.YYYY (e.g., 15.05.1995) or tap skip:"
        ),
        "skip_birth_date_btn": "⏭ Skip",
        "not_entered": "Not provided",
        "phone_conflict": (
            "This phone number is already linked to another Telegram account. "
            "Please enter another number or contact the clinic."
        ),
        "completed": (
            "✅ Your profile has been saved!\n\n"
            "{summary}\n\n"
            "You can now open the Patient Portal using the button below:"
        ),
        "ready": (
            "Welcome to Dentistry, {name}! 👋\n\n"
            "Your profile is ready:\n"
            "{summary}\n\n"
            "You can open the Patient Portal using the button below:"
        ),
        "open_portal_btn": "🦷 Open Patient Portal",
        "restart_btn": "✏️ Update details",
        "change_lang_btn": "🌐 Change language",
        "default_hint": "Tap the button below to open the Patient Portal:",
        "start_hint": "Welcome to Dentistry! Please send /start to begin registration.",
        "token_linked_complete": "Your Telegram account has been linked to your patient card. Reminders will arrive here.",
    },
}

LANGUAGE_PROMPT_TEXT = (
    "Assalomu alaykum! Tilni tanlang:\n"
    "Здравствуйте! Выберите язык:\n"
    "Hello! Please choose your language:"
)

LANGUAGE_TEXT_ALIASES = {
    "uz": "uz",
    "o'zbekcha": "uz",
    "ozbekcha": "uz",
    "uzbek": "uz",
    "🇺🇿 o'zbekcha": "uz",
    "ru": "ru",
    "русский": "ru",
    "russian": "ru",
    "🇷🇺 русский": "ru",
    "en": "en",
    "english": "en",
    "inglizcha": "en",
    "🇬🇧 english": "en",
}


def _resolve_lang(lang_code):
    code = str(lang_code or "").strip().lower()[:2]
    return code if code in SUPPORTED_LANGUAGES else "uz"


def _msg(lang_code, key, **kwargs):
    bundle = BOT_TEXTS[_resolve_lang(lang_code)]
    template = bundle[key]
    return template.format(**kwargs) if kwargs else template


def _parse_start_command(text):
    raw_text = (text or "").strip()
    if raw_text.lower().startswith("/start="):
        return "/start", raw_text[len("/start="):].strip()
    command, _, payload = raw_text.partition(" ")
    return command.split("@", 1)[0].lower(), payload.strip()


def _language_selection_keyboard():
    return {
        "inline_keyboard": [
            [
                {"text": "🇺🇿 O'zbekcha", "callback_data": f"{LANGUAGE_CALLBACK_PREFIX}uz"},
                {"text": "🇷🇺 Русский", "callback_data": f"{LANGUAGE_CALLBACK_PREFIX}ru"},
                {"text": "🇬🇧 English", "callback_data": f"{LANGUAGE_CALLBACK_PREFIX}en"},
            ]
        ]
    }


def _parse_clinic_slug_from_start_payload(payload):
    raw = str(payload or "").strip()
    lower = raw.lower()
    if lower.startswith("clinic_") and len(raw) > 7:
        return lower[7:].strip()
    if lower.startswith("c_") and len(raw) > 2:
        return lower[2:].strip()
    return None


def _build_clinic_webapp_url(clinic=None):
    base_url = (getattr(settings, "TELEGRAM_WEBAPP_URL", "") or "").strip()
    if not base_url or clinic is None or clinic.slug == "default":
        return base_url
    separator = "&" if "?" in base_url else "?"
    return f"{base_url}{separator}clinic={clinic.slug}"


def _find_dentist_clinic_for_chat(chat_id):
    member = (
        ClinicMember.objects.select_related("clinic")
        .filter(
            telegram_user_id=chat_id,
            is_active=True,
            clinic__is_active=True,
        )
        .order_by("id")
        .first()
    )
    return member.clinic if member is not None else None


def _find_shared_bot_patient(chat_id):
    onboarding_match = (
        Patient.objects.filter(telegram_chat_id=chat_id)
        .exclude(telegram_onboarding_step=Patient.OnboardingStep.NONE)
        .order_by("-updated_at", "-id")
        .first()
    )
    if onboarding_match is not None:
        return onboarding_match
    return (
        Patient.objects.filter(telegram_chat_id=chat_id)
        .order_by("-updated_at", "-id")
        .first()
    )


def _mini_app_inline_keyboard(lang_code="uz", include_restart=True, button_text=None, clinic=None):
    rows = []
    webapp_url = _build_clinic_webapp_url(clinic)
    if webapp_url.startswith("https://"):
        rows.append([
            {
                "text": button_text or _msg(lang_code, "open_portal_btn"),
                "web_app": {"url": webapp_url},
            }
        ])
    if include_restart:
        rows.append([
            {"text": _msg(lang_code, "restart_btn"), "callback_data": ONBOARDING_RESTART_CALLBACK},
            {"text": _msg(lang_code, "change_lang_btn"), "callback_data": LANGUAGE_PROMPT_CALLBACK},
        ])
    return {"inline_keyboard": rows} if rows else None


def _phone_request_keyboard(lang_code="uz"):
    return {
        "keyboard": [[{"text": _msg(lang_code, "share_phone_btn"), "request_contact": True}]],
        "resize_keyboard": True,
        "one_time_keyboard": True,
    }


def _birth_date_skip_keyboard(lang_code="uz"):
    return {
        "inline_keyboard": [
            [
                {
                    "text": _msg(lang_code, "skip_birth_date_btn"),
                    "callback_data": ONBOARDING_SKIP_BIRTHDATE_CALLBACK,
                }
            ]
        ]
    }


def _parse_birth_date_text(raw_text):
    cleaned = str(raw_text or "").strip()
    if not cleaned:
        return None

    dmy_match = re.match(r"^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$", cleaned)
    ymd_match = re.match(r"^(\d{4})[./-](\d{1,2})[./-](\d{1,2})$", cleaned)
    if dmy_match:
        day, month, year = map(int, dmy_match.groups())
    elif ymd_match:
        year, month, day = map(int, ymd_match.groups())
    else:
        return None

    today = timezone.localdate()
    if year < 1900 or year > today.year:
        return None

    try:
        parsed = datetime(year, month, day).date()
    except ValueError:
        return None

    if parsed > today:
        return None
    return parsed


def _format_profile_summary(lang_code, patient):
    birth_display = (
        patient.birth_date.strftime("%d.%m.%Y")
        if patient.birth_date
        else _msg(lang_code, "not_entered")
    )
    return (
        f"👤 {patient.full_name}\n"
        f"📞 {patient.phone or _msg(lang_code, 'not_entered')}\n"
        f"🎂 {birth_display}"
    )


def _phone_lookup_variants(normalized_phone):
    """Return both +998901234567 and spaced +998 90 123 45 67 forms for matching legacy records."""
    variants = [normalized_phone]
    digits = "".join(ch for ch in str(normalized_phone or "") if ch.isdigit())
    if digits.startswith("998") and len(digits) == 12:
        spaced = f"+{digits[:3]} {digits[3:5]} {digits[5:8]} {digits[8:10]} {digits[10:12]}"
        if spaced not in variants:
            variants.append(spaced)
    return variants


def _merge_telegram_onboarding_patient(*, stub_patient, phone_owner, chat_id, username):
    """Merge stub Telegram record into an existing Patient matching the phone number."""
    stub_patient.appointments.update(patient=phone_owner)
    stub_patient.payments.update(patient=phone_owner)
    stub_patient.chat_messages.update(patient=phone_owner)
    existing_tooth_numbers = set(phone_owner.teeth.values_list("tooth_number", flat=True))
    stub_patient.teeth.filter(tooth_number__in=existing_tooth_numbers).delete()
    stub_patient.teeth.update(patient=phone_owner)
    invalidate_patient_chat_cache(clinic_id=phone_owner.clinic_id, chat_id=chat_id)

    entered_first = (stub_patient.first_name or "").strip()
    entered_last = (stub_patient.last_name or "").strip()
    entered_lang = (stub_patient.preferred_language or "").strip()
    stub_patient.delete()

    update_fields = ["telegram_chat_id", "telegram_onboarding_step", "updated_at"]
    phone_owner.telegram_chat_id = chat_id
    phone_owner.telegram_onboarding_step = (
        Patient.OnboardingStep.NONE
        if phone_owner.birth_date is not None
        else Patient.OnboardingStep.AWAITING_BIRTH_DATE
    )

    if username and phone_owner.telegram_username != username:
        phone_owner.telegram_username = username
        update_fields.append("telegram_username")

    if entered_lang in SUPPORTED_LANGUAGES and phone_owner.preferred_language != entered_lang:
        phone_owner.preferred_language = entered_lang
        update_fields.append("preferred_language")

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


def _apply_language_choice(patient, chosen_lang, clinic=None):
    """Persist chosen language on Patient and advance/return the localized step message."""
    target_clinic = clinic or patient.clinic
    lang = _resolve_lang(chosen_lang)
    patient.preferred_language = lang
    update_fields = ["preferred_language", "updated_at"]

    if is_patient_profile_complete(patient) and patient.telegram_onboarding_step in (
        Patient.OnboardingStep.NONE,
        Patient.OnboardingStep.AWAITING_LANGUAGE,
    ):
        if patient.telegram_onboarding_step != Patient.OnboardingStep.NONE:
            patient.telegram_onboarding_step = Patient.OnboardingStep.NONE
            update_fields.append("telegram_onboarding_step")
        patient.save(update_fields=update_fields)
        return (
            _msg(
                lang,
                "ready",
                name=patient.first_name,
                summary=_format_profile_summary(lang, patient),
            ),
            _mini_app_inline_keyboard(lang_code=lang, include_restart=True, clinic=target_clinic),
        )

    has_name_and_phone = (
        bool((patient.first_name or "").strip())
        and bool((patient.last_name or "").strip())
        and bool((patient.phone or "").strip())
    )
    if patient.telegram_onboarding_step == Patient.OnboardingStep.AWAITING_BIRTH_DATE or (
        has_name_and_phone
        and patient.birth_date is None
        and patient.telegram_onboarding_step in (
            Patient.OnboardingStep.NONE,
            Patient.OnboardingStep.AWAITING_LANGUAGE,
        )
    ):
        patient.telegram_onboarding_step = Patient.OnboardingStep.AWAITING_BIRTH_DATE
        update_fields.append("telegram_onboarding_step")
        patient.save(update_fields=update_fields)
        return (
            _msg(lang, "ask_birth_date"),
            _birth_date_skip_keyboard(lang),
        )

    if patient.telegram_onboarding_step == Patient.OnboardingStep.AWAITING_PHONE:
        patient.save(update_fields=update_fields)
        return (
            _msg(lang, "ask_phone", name=patient.first_name or ""),
            _phone_request_keyboard(lang),
        )

    patient.telegram_onboarding_step = Patient.OnboardingStep.AWAITING_FULL_NAME
    update_fields.append("telegram_onboarding_step")
    patient.save(update_fields=update_fields)
    return (
        _msg(lang, "welcome_and_ask_name"),
        {"remove_keyboard": True},
    )


def _handle_callback_query(callback_query, clinic=None, is_white_label=False):
    callback_id = callback_query.get("id")
    from_user = callback_query.get("from", {})
    message = callback_query.get("message", {})
    chat = message.get("chat", {}) if isinstance(message, dict) else {}
    data = str(callback_query.get("data") or "").strip()
    chat_id = chat.get("id")
    bot_kw = bot_token_kwargs(clinic) if is_white_label else {}

    if (
        not isinstance(from_user, dict)
        or chat.get("type") != "private"
        or chat_id is None
        or from_user.get("id") != chat_id
    ):
        return JsonResponse({"ok": True})

    try:
        answer_callback_query(callback_id, **bot_kw)
    except TelegramError:
        logger.debug("Could not answer Telegram callback query.", exc_info=True)

    target_clinic = clinic or Clinic.get_default()
    if is_dentist_telegram_user(chat_id, clinic=target_clinic) or (
        not is_white_label and _find_dentist_clinic_for_chat(chat_id) is not None
    ):
        return JsonResponse({"ok": True, "role": "dentist"})

    patient = None if is_white_label else _find_shared_bot_patient(chat_id)
    if patient is None:
        patient, _, _ = resolve_or_create_telegram_patient(
            chat_id=chat_id,
            username=str(from_user.get("username") or "").strip().lstrip("@"),
            first_name=str(from_user.get("first_name") or "").strip(),
            last_name=str(from_user.get("last_name") or "").strip(),
            clinic=target_clinic,
        )
    else:
        target_clinic = patient.clinic

    if data.startswith(LANGUAGE_CALLBACK_PREFIX):
        selected = data[len(LANGUAGE_CALLBACK_PREFIX):].strip().lower()
        if selected not in SUPPORTED_LANGUAGES:
            return JsonResponse({"ok": True})
        reply, reply_markup = _apply_language_choice(patient, selected, clinic=target_clinic)
        try:
            send_telegram_message(chat_id, reply, reply_markup=reply_markup, **bot_kw)
        except TelegramError:
            logger.exception("Could not send localized Telegram onboarding reply.")
            return JsonResponse({"ok": True, "language": selected, "warning": "reply_failed"})
        return JsonResponse({
            "ok": True,
            "language": selected,
            "step": patient.telegram_onboarding_step,
        })

    if data == LANGUAGE_PROMPT_CALLBACK:
        patient.telegram_onboarding_step = Patient.OnboardingStep.AWAITING_LANGUAGE
        patient.save(update_fields=["telegram_onboarding_step", "updated_at"])
        try:
            send_telegram_message(chat_id, LANGUAGE_PROMPT_TEXT, reply_markup=_language_selection_keyboard(), **bot_kw)
        except TelegramError:
            logger.exception("Could not send Telegram language selection prompt.")
            return JsonResponse({"ok": True, "warning": "reply_failed"})
        return JsonResponse({"ok": True, "step": patient.telegram_onboarding_step})

    if data == ONBOARDING_RESTART_CALLBACK:
        lang = _resolve_lang(patient.preferred_language)
        patient.telegram_onboarding_step = Patient.OnboardingStep.AWAITING_FULL_NAME
        patient.save(update_fields=["telegram_onboarding_step", "updated_at"])
        try:
            send_telegram_message(
                chat_id,
                _msg(lang, "ask_name"),
                reply_markup={"remove_keyboard": True},
                **bot_kw,
            )
        except TelegramError:
            logger.exception("Could not send Telegram onboarding restart prompt.")
            return JsonResponse({"ok": True, "warning": "reply_failed"})
        return JsonResponse({"ok": True, "step": patient.telegram_onboarding_step})

    if data == ONBOARDING_SKIP_BIRTHDATE_CALLBACK:
        lang = _resolve_lang(patient.preferred_language)
        patient.telegram_onboarding_step = Patient.OnboardingStep.NONE
        patient.save(update_fields=["telegram_onboarding_step", "updated_at"])
        reply = _msg(lang, "completed", summary=_format_profile_summary(lang, patient))
        try:
            send_telegram_message(
                chat_id,
                reply,
                reply_markup=_mini_app_inline_keyboard(lang_code=lang, include_restart=True, clinic=target_clinic),
                **bot_kw,
            )
        except TelegramError:
            logger.exception("Could not send Telegram onboarding completion after skip.")
            return JsonResponse({"ok": True, "linked": True, "completed": True, "warning": "reply_failed"})
        return JsonResponse({
            "ok": True,
            "linked": True,
            "completed": True,
            "patient_id": patient.id,
            "language": lang,
            "birth_date_skipped": True,
        })

    return JsonResponse({"ok": True})


@csrf_exempt
@require_POST
def telegram_webhook(request, clinic_slug=None):
    is_white_label = bool(clinic_slug)
    if is_white_label:
        clinic = Clinic.objects.filter(slug=clinic_slug.strip().lower(), is_active=True).first()
        if clinic is None:
            return JsonResponse({"error": "Klinika topilmadi yoki faol emas."}, status=404)
        request.clinic = clinic
        expected_secret = get_webhook_secret(clinic=clinic)
        bot_kw = bot_token_kwargs(clinic)
    else:
        clinic = get_request_clinic(request)
        expected_secret = get_webhook_secret()
        bot_kw = {}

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
        return _handle_callback_query(update["callback_query"], clinic=clinic, is_white_label=is_white_label)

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
        if is_dentist_telegram_user(chat_id, clinic=clinic) or (
            not is_white_label and _find_dentist_clinic_for_chat(chat_id) is not None
        ):
            return JsonResponse({"ok": True, "role": "dentist"})

        patient = (
            Patient.objects.filter(clinic=clinic, telegram_chat_id=chat_id).first()
            if is_white_label
            else _find_shared_bot_patient(chat_id)
        )
        if patient is None:
            try:
                send_telegram_message(chat_id, _msg("uz", "start_hint"), **bot_kw)
            except TelegramError:
                logger.exception("Could not send Telegram /start instruction.")
                return JsonResponse({"error": "Telegram response could not be sent."}, status=502)
            return JsonResponse({"ok": True, "linked": False})

        target_clinic = patient.clinic
        lang = _resolve_lang(patient.preferred_language)

        if patient.telegram_onboarding_step == Patient.OnboardingStep.AWAITING_LANGUAGE:
            chosen_lang = LANGUAGE_TEXT_ALIASES.get(text.strip().lower())
            if chosen_lang:
                reply, reply_markup = _apply_language_choice(patient, chosen_lang, clinic=target_clinic)
                try:
                    send_telegram_message(chat_id, reply, reply_markup=reply_markup, **bot_kw)
                except TelegramError:
                    logger.exception("Could not send Telegram language selection reply.")
                    return JsonResponse({"ok": True, "warning": "reply_failed"})
                return JsonResponse({
                    "ok": True,
                    "language": chosen_lang,
                    "step": patient.telegram_onboarding_step,
                })
            try:
                send_telegram_message(chat_id, LANGUAGE_PROMPT_TEXT, reply_markup=_language_selection_keyboard(), **bot_kw)
            except TelegramError:
                logger.exception("Could not re-prompt patient for language.")
                return JsonResponse({"ok": True, "warning": "reply_failed"})
            return JsonResponse({"ok": True, "step": patient.telegram_onboarding_step})

        if patient.telegram_onboarding_step == Patient.OnboardingStep.AWAITING_FULL_NAME:
            cleaned_name = " ".join(text.strip().split())
            if not cleaned_name or cleaned_name.startswith("/") or not any(ch.isalpha() for ch in cleaned_name):
                try:
                    send_telegram_message(
                        chat_id,
                        _msg(lang, "ask_name"),
                        reply_markup={"remove_keyboard": True},
                        **bot_kw,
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
                    _msg(lang, "ask_phone", name=patient.first_name),
                    reply_markup=_phone_request_keyboard(lang),
                    **bot_kw,
                )
            except TelegramError:
                logger.exception("Could not send Telegram phone request.")
                return JsonResponse({"ok": True, "step": patient.telegram_onboarding_step, "warning": "reply_failed"})
            return JsonResponse({"ok": True, "step": patient.telegram_onboarding_step})

        if patient.telegram_onboarding_step == Patient.OnboardingStep.AWAITING_PHONE:
            if isinstance(contact, dict) and contact.get("user_id") in (None, chat_id):
                raw_phone = str(contact.get("phone_number") or "").strip()
            else:
                raw_phone = text.strip()

            normalized_phone = normalize_uz_phone(raw_phone)
            if normalized_phone is None:
                try:
                    send_telegram_message(
                        chat_id,
                        _msg(lang, "invalid_phone"),
                        reply_markup=_phone_request_keyboard(lang),
                        **bot_kw,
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
                        .filter(clinic=target_clinic, phone__in=_phone_lookup_variants(normalized_phone))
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
                        locked.telegram_onboarding_step = (
                            Patient.OnboardingStep.NONE
                            if locked.birth_date is not None
                            else Patient.OnboardingStep.AWAITING_BIRTH_DATE
                        )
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
                        _msg(lang, "phone_conflict"),
                        reply_markup=_phone_request_keyboard(lang),
                        **bot_kw,
                    )
                except TelegramError:
                    logger.exception("Could not send Telegram phone conflict message.")
                return JsonResponse({"ok": True, "linked": False, "step": Patient.OnboardingStep.AWAITING_PHONE})

            lang = _resolve_lang(patient.preferred_language)
            if patient.telegram_onboarding_step == Patient.OnboardingStep.AWAITING_BIRTH_DATE:
                try:
                    send_telegram_message(
                        chat_id,
                        _msg(lang, "ask_birth_date"),
                        reply_markup=_birth_date_skip_keyboard(lang),
                        **bot_kw,
                    )
                except TelegramError:
                    logger.exception("Could not send Telegram birth_date prompt.")
                    return JsonResponse({
                        "ok": True,
                        "linked": True,
                        "step": patient.telegram_onboarding_step,
                        "warning": "reply_failed",
                    })
                return JsonResponse({
                    "ok": True,
                    "linked": True,
                    "step": patient.telegram_onboarding_step,
                    "patient_id": patient.id,
                    "language": lang,
                })

            reply = _msg(lang, "completed", summary=_format_profile_summary(lang, patient))
            try:
                send_telegram_message(
                    chat_id,
                    reply,
                    reply_markup=_mini_app_inline_keyboard(lang_code=lang, include_restart=True, clinic=target_clinic),
                    **bot_kw,
                )
            except TelegramError:
                logger.exception("Could not send Telegram onboarding completion message.")
                return JsonResponse({"ok": True, "linked": True, "completed": True, "warning": "reply_failed"})
            return JsonResponse({
                "ok": True,
                "linked": True,
                "completed": True,
                "patient_id": patient.id,
                "language": lang,
            })

        if patient.telegram_onboarding_step == Patient.OnboardingStep.AWAITING_BIRTH_DATE:
            cleaned_text = text.strip()
            if cleaned_text.lower() in SKIP_BIRTHDATE_TEXTS:
                patient.telegram_onboarding_step = Patient.OnboardingStep.NONE
                patient.save(update_fields=["telegram_onboarding_step", "updated_at"])
                reply = _msg(lang, "completed", summary=_format_profile_summary(lang, patient))
                try:
                    send_telegram_message(
                        chat_id,
                        reply,
                        reply_markup=_mini_app_inline_keyboard(lang_code=lang, include_restart=True, clinic=target_clinic),
                        **bot_kw,
                    )
                except TelegramError:
                    logger.exception("Could not send Telegram onboarding completion message.")
                    return JsonResponse({"ok": True, "linked": True, "completed": True, "warning": "reply_failed"})
                return JsonResponse({
                    "ok": True,
                    "linked": True,
                    "completed": True,
                    "patient_id": patient.id,
                    "language": lang,
                    "birth_date_skipped": True,
                })

            parsed_birth_date = _parse_birth_date_text(cleaned_text)
            if parsed_birth_date is None:
                try:
                    send_telegram_message(
                        chat_id,
                        _msg(lang, "invalid_birth_date"),
                        reply_markup=_birth_date_skip_keyboard(lang),
                        **bot_kw,
                    )
                except TelegramError:
                    logger.exception("Could not send Telegram invalid birth_date retry.")
                    return JsonResponse({"ok": True, "step": patient.telegram_onboarding_step, "warning": "reply_failed"})
                return JsonResponse({"ok": True, "step": patient.telegram_onboarding_step})

            update_fields = ["birth_date", "telegram_onboarding_step", "updated_at"]
            patient.birth_date = parsed_birth_date
            patient.telegram_onboarding_step = Patient.OnboardingStep.NONE
            if incoming_username and patient.telegram_username != incoming_username:
                patient.telegram_username = incoming_username
                update_fields.append("telegram_username")
            patient.save(update_fields=update_fields)

            reply = _msg(lang, "completed", summary=_format_profile_summary(lang, patient))
            try:
                send_telegram_message(
                    chat_id,
                    reply,
                    reply_markup=_mini_app_inline_keyboard(lang_code=lang, include_restart=True, clinic=target_clinic),
                    **bot_kw,
                )
            except TelegramError:
                logger.exception("Could not send Telegram onboarding completion message.")
                return JsonResponse({"ok": True, "linked": True, "completed": True, "warning": "reply_failed"})
            return JsonResponse({
                "ok": True,
                "linked": True,
                "completed": True,
                "patient_id": patient.id,
                "language": lang,
                "birth_date": parsed_birth_date.isoformat(),
            })

        reply = _msg(lang, "default_hint")
        try:
            send_telegram_message(
                chat_id,
                reply,
                reply_markup=_mini_app_inline_keyboard(lang_code=lang, include_restart=True, clinic=target_clinic),
                **bot_kw,
            )
        except TelegramError:
            logger.exception("Could not send Telegram default message.")
            return JsonResponse({"ok": True, "warning": "reply_failed"})
        return JsonResponse({"ok": True, "linked": True})

    # Handle shared-bot clinic deep link: /start clinic_<slug> or /start c_<slug>
    routed_slug = _parse_clinic_slug_from_start_payload(token_payload) if not is_white_label else None
    if routed_slug:
        routed_clinic = Clinic.objects.filter(slug=routed_slug, is_active=True).first()
        if routed_clinic is None:
            try:
                send_telegram_message(chat_id, "Ushbu klinika topilmadi yoki faol emas.", **bot_kw)
            except TelegramError:
                logger.exception("Could not send unknown clinic response.")
            return JsonResponse({"ok": False, "linked": False, "error": "clinic_not_found"}, status=404)
        clinic = routed_clinic
        token_payload = ""

    if not token_payload:
        dentist_clinic = None
        if is_dentist_telegram_user(chat_id, clinic=clinic):
            dentist_clinic = clinic
        elif not is_white_label:
            dentist_clinic = _find_dentist_clinic_for_chat(chat_id)
        if dentist_clinic is not None:
            clinic = dentist_clinic
            reply = "Assalomu alaykum! Siz shifokor (Dentist CRM) sifatida tasdiqlandingiz. Boshqaruv panelini ochish uchun ilova tugmasini bosing."
            try:
                send_telegram_message(
                    chat_id,
                    reply,
                    reply_markup=_mini_app_inline_keyboard(
                        lang_code="uz",
                        include_restart=False,
                        button_text="🦷 Dental CRM ni ochish",
                        clinic=clinic,
                    ),
                    **bot_kw,
                )
            except TelegramError:
                logger.exception("Could not send Telegram dentist /start response.")
            return JsonResponse({"ok": True, "linked": False, "role": "dentist", "clinic": clinic.slug})

        reply = LANGUAGE_PROMPT_TEXT
        reply_markup = _language_selection_keyboard()
        linked = False
        created = False
        step = Patient.OnboardingStep.AWAITING_LANGUAGE
        try:
            patient, created, _ = resolve_or_create_telegram_patient(
                chat_id=chat_id,
                username=incoming_username,
                first_name=incoming_first_name,
                last_name=incoming_last_name,
                clinic=clinic,
            )
            linked = patient is not None
            if patient is not None:
                if patient.telegram_onboarding_step != step:
                    patient.telegram_onboarding_step = step
                    patient.save(update_fields=["telegram_onboarding_step", "updated_at"])
        except IntegrityError:
            linked = False
            reply = "Salom! Bemor kartangizni ulash uchun klinika yuborgan maxsus bog'lash havolasi orqali kiring."
            reply_markup = None
            step = Patient.OnboardingStep.NONE

        try:
            send_telegram_message(chat_id, reply, reply_markup=reply_markup, **bot_kw)
        except TelegramError:
            logger.exception("Could not send Telegram /start response.")
            if linked:
                return JsonResponse({"ok": True, "linked": True, "created": created, "step": step, "warning": "reply_failed"})
            return JsonResponse({"error": "Telegram response could not be sent."}, status=502)
        return JsonResponse({"ok": True, "linked": linked, "created": created, "step": step, "clinic": clinic.slug})

    now = timezone.now()
    patient = None
    reply_markup = None
    try:
        with transaction.atomic():
            token_qs = Patient.objects.select_for_update().filter(
                telegram_link_token=token_payload,
                telegram_link_expires_at__gt=now,
            )
            if is_white_label:
                token_qs = token_qs.filter(clinic=clinic)
            patient = token_qs.first()
            if patient is None:
                reply = "Ushbu bog'lash havolasi yaroqsiz yoki muddati o'tgan."
            elif patient.telegram_chat_id not in (None, chat_id):
                reply = "Ushbu havola boshqa Telegram hisobiga bog'langan."
                patient = None
            else:
                target_clinic = patient.clinic
                patient.telegram_chat_id = chat_id
                patient.telegram_link_token = None
                patient.telegram_link_expires_at = None
                update_fields = [
                    "telegram_chat_id",
                    "telegram_link_token",
                    "telegram_link_expires_at",
                    "updated_at",
                ]
                if incoming_username and patient.telegram_username != incoming_username:
                    patient.telegram_username = incoming_username
                    update_fields.append("telegram_username")

                lang = _resolve_lang(patient.preferred_language)
                if is_patient_profile_complete(patient):
                    if patient.telegram_onboarding_step:
                        patient.telegram_onboarding_step = Patient.OnboardingStep.NONE
                        update_fields.append("telegram_onboarding_step")
                    reply = _msg(lang, "token_linked_complete")
                    reply_markup = _mini_app_inline_keyboard(lang_code=lang, include_restart=True, clinic=target_clinic)
                else:
                    patient.telegram_onboarding_step = Patient.OnboardingStep.AWAITING_LANGUAGE
                    update_fields.append("telegram_onboarding_step")
                    reply = LANGUAGE_PROMPT_TEXT
                    reply_markup = _language_selection_keyboard()
                patient.save(update_fields=update_fields)
    except IntegrityError:
        patient = None
        reply = "Ushbu Telegram hisobi boshqa bemor kartasiga bog'langan."

    try:
        send_telegram_message(chat_id, reply, reply_markup=reply_markup, **bot_kw)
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
    clinic = get_request_clinic(request)
    try:
        auth_data = parse_verified_web_app_data(init_data, clinic=clinic)
    except TelegramError:
        return JsonResponse({"error": "Telegram bot sozlanmagan."}, status=503)
    if not auth_data:
        return JsonResponse({"error": "Telegram Mini App ma'lumotlari tasdiqlanmadi."}, status=403)

    chat_id = auth_data["user_id"]
    incoming_username = auth_data.get("username", "")
    incoming_display_name = f"{auth_data.get('first_name', '')} {auth_data.get('last_name', '')}".strip()[:128]
    token_payload = str(body.get("start_param") or body.get("token") or auth_data.get("start_param") or "").strip()

    now = timezone.now()
    patient = None
    linked = False
    conflict = False

    try:
        with transaction.atomic():
            if token_payload:
                token_qs = Patient.objects.select_for_update().select_related("clinic").filter(
                    telegram_link_token=token_payload,
                    telegram_link_expires_at__gt=now,
                    clinic__is_active=True,
                )
                if extract_clinic_slug(request):
                    token_qs = token_qs.filter(clinic=clinic)
                patient = token_qs.first()
                if patient is not None:
                    if patient.telegram_chat_id not in (None, chat_id):
                        conflict = True
                        patient = None
                    else:
                        clinic = patient.clinic
                        patient.telegram_chat_id = chat_id
                        patient.telegram_link_token = None
                        patient.telegram_link_expires_at = None
                        update_fields = [
                            "telegram_chat_id",
                            "telegram_link_token",
                            "telegram_link_expires_at",
                        ]
                        if incoming_username:
                            patient.telegram_username = incoming_username
                            update_fields.append("telegram_username")
                        if incoming_display_name:
                            patient.telegram_display_name = incoming_display_name
                            update_fields.append("telegram_display_name")
                        patient.save(update_fields=update_fields)
                        linked = True

            if not linked and not conflict:
                existing = Patient.objects.filter(clinic=clinic, telegram_chat_id=chat_id).first()
                if existing is not None:
                    patient = existing
                    linked = True
                elif incoming_username:
                    matches = list(
                        Patient.objects.select_for_update().filter(
                            clinic=clinic,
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
