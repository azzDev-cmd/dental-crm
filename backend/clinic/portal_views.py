from datetime import datetime, time, timedelta
from decimal import Decimal, InvalidOperation

from django.conf import settings
from django.db import IntegrityError, transaction
from django.db.models import Sum, Q
from django.utils import timezone
from django.utils.dateparse import parse_date, parse_datetime
from rest_framework import status
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from .models import Appointment, ChatMessage, Clinic, ClinicMember, ClinicProfile, ClinicSubscription, DentalService, Patient, Payment, PromoBanner, StaffAuthSession, Treatment
from .permissions import HasActiveSubscription, extract_bearer_token
from .tenancy import extract_clinic_slug, get_request_clinic
from .payment_gateways import (
    build_gateway_checkout_info,
    generate_payment_order_id,
    is_click_configured,
    is_payme_configured,
)
from .serializers import (
    AppointmentDetailSerializer,
    ChatMessageSerializer,
    ClinicMemberSummarySerializer,
    ClinicProfileSerializer,
    ClinicSubscriptionSerializer,
    DOCTOR_ROLES,
    DentalServiceSerializer,
    PatientToothSerializer,
    PaymentSerializer,
    PromoBannerSerializer,
    TreatmentSerializer,
    _format_decimal,
)
from .telegram import TelegramError, parse_verified_web_app_data


def _get_active_portal_services(clinic=None):
    target = clinic or Clinic.get_default()
    DentalService.ensure_defaults(clinic=target)
    services = DentalService.objects.filter(clinic=target, is_active=True).order_by('order', 'id')
    return DentalServiceSerializer(services, many=True).data


def _get_active_portal_banners(clinic=None):
    target = clinic or Clinic.get_default()
    PromoBanner.ensure_defaults(clinic=target)
    banners = PromoBanner.objects.filter(clinic=target, is_active=True).order_by('order', 'id')
    return PromoBannerSerializer(banners, many=True).data


def _get_active_portal_doctors(clinic=None):
    target = clinic or Clinic.get_default()
    doctors = ClinicMember.objects.filter(
        clinic=target,
        is_active=True,
        role__in=DOCTOR_ROLES,
    ).order_by('id')
    return ClinicMemberSummarySerializer(doctors, many=True).data


def _resolve_portal_doctor(clinic, raw_doctor_id):
    if raw_doctor_id in (None, '', 'any', 'all'):
        return None, None
    try:
        doctor_pk = int(raw_doctor_id)
    except (TypeError, ValueError):
        return None, Response(
            {'doctor_id': ["Shifokor ID noto'g'ri."]},
            status=status.HTTP_400_BAD_REQUEST,
        )
    doctor = ClinicMember.objects.filter(
        pk=doctor_pk,
        clinic=clinic,
        is_active=True,
        role__in=DOCTOR_ROLES,
    ).first()
    if doctor is None:
        return None, Response(
            {'doctor_id': ["Tanlangan shifokor ushbu klinikada topilmadi."]},
            status=status.HTTP_400_BAD_REQUEST,
        )
    return doctor, None


def _extract_init_data(request):
    header_value = request.headers.get('X-Telegram-Init-Data', '')
    if header_value:
        return header_value
    if hasattr(request, 'data') and isinstance(request.data, dict):
        body_value = request.data.get('init_data', '')
        if body_value:
            return str(body_value)
    return ''


def _require_verified_telegram_user(request):
    """Verify X-Telegram-Init-Data against the resolved clinic's bot token."""
    clinic = get_request_clinic(request)
    init_data = _extract_init_data(request)
    if not init_data:
        return None, Response(
            {'error': "Telegram Mini App orqali kiring (initData topilmadi)."},
            status=status.HTTP_401_UNAUTHORIZED,
        )
    try:
        auth_data = parse_verified_web_app_data(init_data, clinic=clinic)
    except TelegramError:
        return None, Response(
            {'error': "Telegram bot sozlamalari to‘liq emas."},
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )
    if not auth_data:
        return None, Response(
            {'error': "Telegram Mini App ma'lumotlari tasdiqlanmadi."},
            status=status.HTTP_403_FORBIDDEN,
        )
    return auth_data, None


def is_dentist_telegram_user(user_id, clinic=None):
    target_clinic = clinic or Clinic.get_default()
    if ClinicMember.objects.filter(
        clinic=target_clinic,
        telegram_user_id=user_id,
        is_active=True,
    ).exists():
        return True
    if target_clinic.slug == 'default':
        return user_id in settings.DENTIST_TELEGRAM_IDS
    return False


def normalize_uz_phone(raw_phone):
    """Normalize Uzbekistan phone input to +998XXXXXXXXX or return None if invalid."""
    digits = ''.join(ch for ch in str(raw_phone or '') if ch.isdigit())
    if digits.startswith('998') and len(digits) == 12:
        return f"+{digits}"
    if len(digits) == 9:
        return f"+998{digits}"
    return None


def is_patient_profile_complete(patient_obj):
    """Return True when patient has first_name, last_name, phone, and birth_date filled."""
    if patient_obj is None:
        return False
    return (
        bool((patient_obj.first_name or '').strip())
        and bool((patient_obj.last_name or '').strip())
        and bool((patient_obj.phone or '').strip())
        and patient_obj.birth_date is not None
    )


def resolve_or_create_telegram_patient(
    *,
    chat_id,
    username='',
    first_name='',
    last_name='',
    token_payload='',
    clinic=None,
):
    """
    Telegram foydalanuvchisi (chat_id) bo'yicha bemor profilini topadi,
    token yoki username bilan bog'laydi yoki yangisini yaratadi (klinika bo'yicha izolyatsiyalangan).
    Returns (patient, created, conflict_message).
    """
    target_clinic = clinic or Clinic.get_default()
    clean_username = str(username or '').strip().lstrip('@')
    clean_first = str(first_name or '').strip()[:100]
    clean_last = str(last_name or '').strip()[:100]
    clean_display_name = f"{clean_first} {clean_last}".strip()[:128]
    clean_token = str(token_payload or '').strip()
    now = timezone.now()

    with transaction.atomic():
        if clean_token:
            token_patient = (
                Patient.objects.select_for_update()
                .filter(
                    clinic=target_clinic,
                    telegram_link_token=clean_token,
                    telegram_link_expires_at__gt=now,
                )
                .first()
            )
            if token_patient is not None:
                if token_patient.telegram_chat_id not in (None, chat_id):
                    return None, False, "Ushbu havola boshqa Telegram hisobiga bog'langan."
                update_fields = ['telegram_chat_id', 'telegram_link_token', 'telegram_link_expires_at']
                token_patient.telegram_chat_id = chat_id
                token_patient.telegram_link_token = None
                token_patient.telegram_link_expires_at = None
                if clean_username and token_patient.telegram_username != clean_username:
                    token_patient.telegram_username = clean_username
                    update_fields.append('telegram_username')
                if clean_display_name and token_patient.telegram_display_name != clean_display_name:
                    token_patient.telegram_display_name = clean_display_name
                    update_fields.append('telegram_display_name')
                token_patient.save(update_fields=update_fields)
                return token_patient, False, None

        existing = Patient.objects.select_for_update().filter(
            clinic=target_clinic,
            telegram_chat_id=chat_id,
        ).first()
        if existing is not None:
            update_fields = []
            if clean_username and existing.telegram_username != clean_username:
                existing.telegram_username = clean_username
                update_fields.append('telegram_username')
            if clean_display_name and existing.telegram_display_name != clean_display_name:
                existing.telegram_display_name = clean_display_name
                update_fields.append('telegram_display_name')
            if update_fields:
                existing.save(update_fields=update_fields)
            return existing, False, None

        if clean_username:
            matches = list(
                Patient.objects.select_for_update().filter(
                    clinic=target_clinic,
                    telegram_username__iexact=clean_username,
                    telegram_chat_id__isnull=True,
                )[:2]
            )
            if len(matches) == 1:
                matched = matches[0]
                matched.telegram_chat_id = chat_id
                matched.telegram_username = clean_username
                matched.telegram_display_name = clean_display_name
                matched.save(update_fields=['telegram_chat_id', 'telegram_username', 'telegram_display_name'])
                return matched, False, None

        fallback_first = clean_first or clean_username or f"Mijoz {str(chat_id)[-4:]}"
        created_patient = Patient.objects.create(
            clinic=target_clinic,
            first_name=fallback_first,
            last_name=clean_last,
            phone=None,
            telegram_username=clean_username or None,
            telegram_display_name=clean_display_name,
            telegram_chat_id=chat_id,
        )
        return created_patient, True, None


def _build_portal_payload(patient):
    patient_obj = (
        Patient.objects.select_related('clinic').prefetch_related(
            'appointments__patient',
            'appointments__doctor',
            'appointments__treatments__payments',
            'appointments__payments',
            'payments__treatment__appointment',
            'teeth',
        )
        .get(pk=patient.pk)
    )
    appointments = sorted(
        patient_obj.appointments.all(),
        key=lambda item: item.appointment_time,
        reverse=True,
    )
    payments = sorted(
        patient_obj.payments.all(),
        key=lambda item: item.payment_date,
        reverse=True,
    )
    treatments = [
        treatment
        for appointment in appointments
        if appointment.status != Appointment.Status.CANCELLED
        for treatment in appointment.treatments.all()
        if treatment.status != Treatment.Status.CANCELLED
    ]
    treatments.sort(key=lambda item: item.performed_at, reverse=True)

    paid_deposits = Decimal('0.00')
    service_charges = Decimal('0.00')
    for payment in payments:
        if payment.status != Payment.Status.PAID:
            continue
        amount = payment.amount_paid or Decimal('0.00')
        if payment.treatment_id is None:
            paid_deposits += amount
        else:
            treatment = getattr(payment, 'treatment', None)
            if treatment is not None and (
                treatment.status == Treatment.Status.CANCELLED
                or (
                    treatment.appointment is not None
                    and treatment.appointment.status == Appointment.Status.CANCELLED
                )
            ):
                continue
            service_charges += amount

    total_cost = sum(
        (
            (item.price or Decimal('0.00'))
            for item in treatments
            if item.status == Treatment.Status.COMPLETED
        ),
        Decimal('0.00'),
    )
    unpaid_services_count = 0
    for item in treatments:
        try:
            payment = item.payments
            has_payment = payment is not None and payment.status == Payment.Status.PAID
        except Payment.DoesNotExist:
            has_payment = False
        if not has_payment:
            unpaid_services_count += 1

    balance_due = paid_deposits - service_charges
    tenant_clinic = patient_obj.clinic
    clinic_profile = ClinicProfile.get_for_clinic(tenant_clinic)

    unread_dentist_qs = (
        ChatMessage.objects.filter(
            clinic=tenant_clinic,
            patient=patient_obj,
            sender_role=ChatMessage.SenderRole.DENTIST,
            is_read=False,
        )
        .select_related('patient')
        .order_by('-created_at', '-id')
    )
    unread_chat_count = unread_dentist_qs.count()
    unread_chat_messages = list(unread_dentist_qs[:5])

    return {
        'patient': {
            'id': patient_obj.id,
            'first_name': patient_obj.first_name,
            'last_name': patient_obj.last_name,
            'full_name': patient_obj.full_name,
            'phone': patient_obj.phone or '',
            'telegram_username': patient_obj.telegram_username or '',
            'telegram_linked': patient_obj.telegram_chat_id is not None,
            'birth_date': patient_obj.birth_date.isoformat() if patient_obj.birth_date else None,
            'medical_notes': patient_obj.medical_notes or '',
            'preferred_language': patient_obj.preferred_language or None,
            'language': patient_obj.preferred_language or None,
            'needs_profile_completion': not (
                bool((patient_obj.first_name or '').strip())
                and bool((patient_obj.phone or '').strip())
            ),
            'total_cost': _format_decimal(total_cost),
            'total_paid': _format_decimal(paid_deposits),
            'balance_due': _format_decimal(balance_due),
            'unpaid_services_count': unpaid_services_count,
        },
        'appointments': AppointmentDetailSerializer(appointments, many=True).data,
        'treatments': TreatmentSerializer(treatments, many=True).data,
        'payments': PaymentSerializer(payments, many=True).data,
        'teeth': PatientToothSerializer(patient_obj.teeth.all(), many=True).data,
        'clinic': ClinicProfileSerializer(clinic_profile).data,
        'doctors': _get_active_portal_doctors(tenant_clinic),
        'services': _get_active_portal_services(tenant_clinic),
        'banners': _get_active_portal_banners(tenant_clinic),
        'unread_chat_count': unread_chat_count,
        'unread_chat_messages': ChatMessageSerializer(unread_chat_messages, many=True).data,
    }


def _parse_hhmm_to_time(raw_value, fallback_hour, fallback_minute=0):
    cleaned = str(raw_value or '').strip()
    if not cleaned:
        return None
    parts = cleaned.split(':')
    if len(parts) == 2:
        try:
            hh, mm = int(parts[0]), int(parts[1])
            if 0 <= hh <= 23 and 0 <= mm <= 59:
                return time(hh, mm)
        except ValueError:
            pass
    return time(fallback_hour, fallback_minute)


def _get_clinic_schedule(clinic=None, doctor=None):
    target_clinic = clinic or Clinic.get_default()
    schedule_source = doctor if doctor is not None else ClinicProfile.get_for_clinic(target_clinic)
    default_start_h = getattr(settings, 'PORTAL_WORK_START_HOUR', 9)
    default_end_h = getattr(settings, 'PORTAL_WORK_END_HOUR', 19)
    default_break_start_h = getattr(settings, 'PORTAL_BREAK_START_HOUR', 13)
    default_break_end_h = getattr(settings, 'PORTAL_BREAK_END_HOUR', 14)

    work_start = _parse_hhmm_to_time(schedule_source.work_start_time, default_start_h) or time(default_start_h, 0)
    work_end = _parse_hhmm_to_time(schedule_source.work_end_time, default_end_h) or time(default_end_h, 0)
    if work_start >= work_end:
        work_start = time(default_start_h, 0)
        work_end = time(default_end_h, 0)

    has_break = bool((schedule_source.break_start_time or '').strip()) and bool((schedule_source.break_end_time or '').strip())
    break_start = _parse_hhmm_to_time(schedule_source.break_start_time, default_break_start_h) if has_break else None
    break_end = _parse_hhmm_to_time(schedule_source.break_end_time, default_break_end_h) if has_break else None
    if break_start and break_end and break_start >= break_end:
        break_start = None
        break_end = None

    raw_days = schedule_source.working_days
    if isinstance(raw_days, list):
        working_days = [int(d) for d in raw_days if isinstance(d, (int, str)) and str(d).isdigit() and 0 <= int(d) <= 6]
    else:
        working_days = [0, 1, 2, 3, 4, 5]

    step_minutes = schedule_source.slot_step_minutes if schedule_source.slot_step_minutes in (15, 30, 45, 60) else 30

    return {
        'work_start': work_start,
        'work_end': work_end,
        'break_start': break_start,
        'break_end': break_end,
        'working_days': working_days,
        'step_minutes': step_minutes,
    }


def _compute_slots_for_date(target_date, duration_minutes=30, clinic=None, doctor=None):
    target_clinic = clinic or Clinic.get_default()
    tz = timezone.get_current_timezone()
    schedule = _get_clinic_schedule(clinic=target_clinic, doctor=doctor)
    work_start_t = schedule['work_start']
    work_end_t = schedule['work_end']
    break_start_t = schedule['break_start']
    break_end_t = schedule['break_end']
    working_days = schedule['working_days']
    step_minutes = schedule['step_minutes']

    work_start_str = work_start_t.strftime('%H:%M')
    work_end_str = work_end_t.strftime('%H:%M')
    break_start_str = break_start_t.strftime('%H:%M') if break_start_t else ''
    break_end_str = break_end_t.strftime('%H:%M') if break_end_t else ''
    work_hours_str = f"{work_start_str}-{work_end_str}"
    break_hours_str = f"{break_start_str}-{break_end_str}" if break_start_t and break_end_t else ''

    meta = {
        'doctor_id': doctor.id if doctor is not None else None,
        'doctor_name': doctor.full_name if doctor is not None else None,
        'work_start': work_start_str,
        'work_end': work_end_str,
        'break_start': break_start_str,
        'break_end': break_end_str,
    }

    if target_date.weekday() not in working_days:
        return {
            'date': target_date.isoformat(),
            'duration': duration_minutes,
            'work_hours': work_hours_str,
            'break_hours': break_hours_str,
            'is_day_off': True,
            'slots': [],
            **meta,
        }

    day_start = timezone.make_aware(datetime.combine(target_date, work_start_t), tz)
    day_end = timezone.make_aware(datetime.combine(target_date, work_end_t), tz)
    break_start = timezone.make_aware(datetime.combine(target_date, break_start_t), tz) if break_start_t else None
    break_end = timezone.make_aware(datetime.combine(target_date, break_end_t), tz) if break_end_t else None

    calendar_day_start = timezone.make_aware(datetime.combine(target_date, time(0, 0)), tz)
    calendar_day_end = calendar_day_start + timedelta(days=1)

    busy_intervals = []
    appointments_qs = (
        Appointment.objects.filter(
            clinic=target_clinic,
            appointment_time__gte=calendar_day_start,
            appointment_time__lt=calendar_day_end,
        )
        .exclude(status=Appointment.Status.CANCELLED)
    )
    if doctor is not None:
        appointments_qs = appointments_qs.filter(doctor=doctor)
    appointments = appointments_qs.only('id', 'appointment_time', 'duration_minutes')
    for appt in appointments:
        appt_start = timezone.localtime(appt.appointment_time, tz)
        appt_duration = max(15, int(appt.duration_minutes or 30))
        busy_intervals.append((appt_start, appt_start + timedelta(minutes=appt_duration)))

    now = timezone.now()
    slot_delta = timedelta(minutes=duration_minutes)
    step_delta = timedelta(minutes=step_minutes)
    slots = []
    cursor = day_start

    while cursor + slot_delta <= day_end:
        slot_end = cursor + slot_delta
        overlaps_break = bool(break_start and break_end and cursor < break_end and break_start < slot_end)
        if not overlaps_break:
            is_past = cursor <= now
            is_busy = any(cursor < busy_end and busy_start < slot_end for busy_start, busy_end in busy_intervals)
            available = not is_past and not is_busy
            reason = 'past' if is_past else ('booked' if is_busy else None)
            slots.append({
                'time': cursor.strftime('%H:%M'),
                'end_time': slot_end.strftime('%H:%M'),
                'start_at': cursor.isoformat(),
                'available': available,
                'reason': reason,
            })
        cursor += step_delta

    return {
        'date': target_date.isoformat(),
        'duration': duration_minutes,
        'work_hours': work_hours_str,
        'break_hours': break_hours_str,
        'is_day_off': False,
        'slots': slots,
        **meta,
    }


@api_view(['GET'])
@authentication_classes([])
@permission_classes([AllowAny])
def portal_role_view(request):
    """Foydalanuvchi rolini (dentist/admin/registratura yoki patient) aniqlaydi."""
    clinic = get_request_clinic(request)
    clinic_info = {'id': clinic.id, 'slug': clinic.slug, 'name': clinic.name}
    init_data = _extract_init_data(request)
    if not init_data:
        subscription = ClinicSubscription.get_for_clinic(clinic)
        bearer_token = extract_bearer_token(request)
        if bearer_token:
            web_session = StaffAuthSession.resolve_token(bearer_token, clinic=clinic)
            if web_session is None:
                return Response(
                    {
                        'error': "Sessiya muddati tugagan. Qayta kiring.",
                        'requires_web_login': True,
                    },
                    status=status.HTTP_401_UNAUTHORIZED,
                )
            member = web_session.member
            return Response({
                'role': 'dentist',
                'staff_role': member.role,
                'member': ClinicMemberSummarySerializer(member).data,
                'clinic': clinic_info,
                'subscription': ClinicSubscriptionSerializer(subscription).data,
                'in_telegram': False,
                'authenticated': True,
                'auth_mode': 'web_token',
                'requires_web_login': False,
            })

        has_staff = ClinicMember.objects.filter(clinic=clinic, is_active=True).exists() or (
            clinic.slug == 'default' and bool(settings.DENTIST_TELEGRAM_IDS)
        )
        requires_web_login = (not getattr(settings, 'DEBUG', False)) and has_staff
        return Response({
            'role': 'dentist',
            'staff_role': ClinicMember.Role.CLINIC_ADMIN,
            'member': None,
            'clinic': clinic_info,
            'subscription': ClinicSubscriptionSerializer(subscription).data,
            'in_telegram': False,
            'authenticated': not requires_web_login,
            'auth_mode': 'none',
            'requires_web_login': requires_web_login,
            'dentist_ids_configured': bool(settings.DENTIST_TELEGRAM_IDS),
        })

    try:
        auth_data = parse_verified_web_app_data(init_data, clinic=clinic)
    except TelegramError:
        return Response(
            {'error': "Telegram bot sozlamalari to‘liq emas."},
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )
    if not auth_data:
        return Response(
            {'error': "Telegram Mini App ma'lumotlari tasdiqlanmadi."},
            status=status.HTTP_403_FORBIDDEN,
        )

    user_id = auth_data['user_id']
    start_param = auth_data.get('start_param', '')
    if not extract_clinic_slug(request) and start_param:
        token_patient = (
            Patient.objects.select_related('clinic')
            .filter(
                telegram_link_token=start_param,
                telegram_link_expires_at__gt=timezone.now(),
                clinic__is_active=True,
            )
            .first()
        )
        if token_patient is not None:
            clinic = token_patient.clinic
            request.clinic = clinic
            clinic_info = {'id': clinic.id, 'slug': clinic.slug, 'name': clinic.name}

    if is_dentist_telegram_user(user_id, clinic=clinic):
        member = ClinicMember.objects.filter(
            clinic=clinic,
            telegram_user_id=user_id,
            is_active=True,
        ).first()
        subscription = ClinicSubscription.get_for_clinic(clinic)
        return Response({
            'role': 'dentist',
            'staff_role': member.role if member is not None else ClinicMember.Role.CLINIC_ADMIN,
            'member': ClinicMemberSummarySerializer(member).data if member is not None else None,
            'clinic': clinic_info,
            'subscription': ClinicSubscriptionSerializer(subscription).data,
            'in_telegram': True,
            'telegram_user_id': user_id,
        })

    # When launching the shared Mini App without pinning ?clinic=<slug>, route registered
    # clinic staff automatically to their own clinic instead of treating them as patients.
    if not extract_clinic_slug(request):
        other_member = (
            ClinicMember.objects.select_related('clinic')
            .filter(
                telegram_user_id=user_id,
                is_active=True,
                clinic__is_active=True,
            )
            .order_by('id')
            .first()
        )
        if other_member is not None:
            other_clinic = other_member.clinic
            other_sub = ClinicSubscription.get_for_clinic(other_clinic)
            return Response({
                'role': 'dentist',
                'staff_role': other_member.role,
                'member': ClinicMemberSummarySerializer(other_member).data,
                'clinic': {'id': other_clinic.id, 'slug': other_clinic.slug, 'name': other_clinic.name},
                'subscription': ClinicSubscriptionSerializer(other_sub).data,
                'in_telegram': True,
                'telegram_user_id': user_id,
            })

    try:
        patient, _, conflict_msg = resolve_or_create_telegram_patient(
            chat_id=user_id,
            username=auth_data.get('username', ''),
            first_name=auth_data.get('first_name', ''),
            last_name=auth_data.get('last_name', ''),
            token_payload=auth_data.get('start_param', ''),
            clinic=clinic,
        )
    except IntegrityError:
        return Response(
            {'error': "Telegram hisobi boshqa bemorga bog'langan."},
            status=status.HTTP_409_CONFLICT,
        )

    if conflict_msg:
        return Response({'error': conflict_msg}, status=status.HTTP_409_CONFLICT)

    return Response({
        'role': 'patient',
        'clinic': clinic_info,
        'in_telegram': True,
        'telegram_user_id': user_id,
        'patient_id': patient.id,
        'preferred_language': patient.preferred_language or None,
        'language': patient.preferred_language or None,
    })


@api_view(['GET', 'PATCH'])
@authentication_classes([])
@permission_classes([HasActiveSubscription])
def portal_me_view(request):
    """Mijozning o'z bemor kartasi, qabullari, muolajalari va balansini qaytaradi / yangilaydi."""
    clinic = get_request_clinic(request)
    auth_data, err_response = _require_verified_telegram_user(request)
    if err_response is not None:
        return err_response

    start_param = auth_data.get('start_param', '')
    if not extract_clinic_slug(request) and start_param:
        token_patient = (
            Patient.objects.select_related('clinic')
            .filter(
                telegram_link_token=start_param,
                telegram_link_expires_at__gt=timezone.now(),
                clinic__is_active=True,
            )
            .first()
        )
        if token_patient is not None:
            clinic = token_patient.clinic
            request.clinic = clinic

    try:
        patient, _, conflict_msg = resolve_or_create_telegram_patient(
            chat_id=auth_data['user_id'],
            username=auth_data.get('username', ''),
            first_name=auth_data.get('first_name', ''),
            last_name=auth_data.get('last_name', ''),
            token_payload=start_param,
            clinic=clinic,
        )
    except IntegrityError:
        return Response(
            {'error': "Telegram hisobi boshqa bemorga bog'langan."},
            status=status.HTTP_409_CONFLICT,
        )

    if conflict_msg:
        return Response({'error': conflict_msg}, status=status.HTTP_409_CONFLICT)

    if request.method == 'PATCH':
        data = request.data if isinstance(request.data, dict) else {}
        update_fields = []

        if 'first_name' in data:
            first_name = str(data.get('first_name') or '').strip()
            if not first_name:
                return Response(
                    {'first_name': ["Ism bo'sh bo'lmasligi kerak."]},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            patient.first_name = first_name[:100]
            update_fields.append('first_name')

        if 'last_name' in data:
            patient.last_name = str(data.get('last_name') or '').strip()[:100]
            update_fields.append('last_name')

        if 'phone' in data:
            raw_phone = str(data.get('phone') or '').strip()
            if raw_phone:
                normalized_phone = normalize_uz_phone(raw_phone)
                if normalized_phone is None:
                    return Response(
                        {'phone': ["Telefon raqamini +998 XX XXX XX XX formatida kiriting."]},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                if Patient.objects.filter(clinic=clinic, phone=normalized_phone).exclude(pk=patient.pk).exists():
                    return Response(
                        {'phone': ["Ushbu telefon raqami boshqa bemor kartasiga bog'langan."]},
                        status=status.HTTP_409_CONFLICT,
                    )
                patient.phone = normalized_phone
            else:
                patient.phone = None
            update_fields.append('phone')

        if 'birth_date' in data:
            raw_birth = data.get('birth_date')
            if raw_birth in (None, ''):
                patient.birth_date = None
                update_fields.append('birth_date')
            else:
                parsed_birth = parse_date(str(raw_birth).strip())
                if parsed_birth is None:
                    return Response(
                        {'birth_date': ["Tug'ilgan sana YYYY-MM-DD formatida bo'lishi kerak."]},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                patient.birth_date = parsed_birth
                update_fields.append('birth_date')

        raw_lang = data.get('preferred_language') if 'preferred_language' in data else data.get('language')
        if raw_lang is not None:
            normalized_lang = str(raw_lang or '').strip().lower()[:2]
            if normalized_lang in ('uz', 'ru', 'en'):
                patient.preferred_language = normalized_lang
                update_fields.append('preferred_language')
            elif normalized_lang == '':
                patient.preferred_language = ''
                update_fields.append('preferred_language')
            else:
                return Response(
                    {'preferred_language': ["Til 'uz', 'ru' yoki 'en' bo'lishi kerak."]},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        if update_fields:
            if (patient.first_name or '').strip() and (patient.phone or '').strip() and patient.telegram_onboarding_step:
                patient.telegram_onboarding_step = Patient.OnboardingStep.NONE
                update_fields.append('telegram_onboarding_step')
            patient.save(update_fields=[*update_fields, 'updated_at'])

    return Response(_build_portal_payload(patient), status=status.HTTP_200_OK)


@api_view(['GET'])
@authentication_classes([])
@permission_classes([AllowAny])
def portal_available_slots_view(request):
    """Tanlangan sana uchun bo'sh vaqt slotlarini qaytaradi."""
    date_param = request.query_params.get('date')
    if date_param:
        target_date = parse_date(date_param)
        if target_date is None:
            return Response(
                {'date': ["Sana YYYY-MM-DD formatida bo'lishi kerak."]},
                status=status.HTTP_400_BAD_REQUEST,
            )
    else:
        target_date = timezone.localdate()

    raw_duration = request.query_params.get('duration', '30')
    try:
        duration_minutes = int(raw_duration)
    except (TypeError, ValueError):
        return Response(
            {'duration': ["Davomiylik daqiqada butun son bo'lishi kerak."]},
            status=status.HTTP_400_BAD_REQUEST,
        )
    if duration_minutes < 15 or duration_minutes > 240:
        return Response(
            {'duration': ["Davomiylik 15 dan 240 daqiqagacha bo'lishi kerak."]},
            status=status.HTTP_400_BAD_REQUEST,
        )

    clinic = get_request_clinic(request)
    raw_doctor_id = request.query_params.get('doctor_id') or request.query_params.get('doctor')
    doctor, doctor_err = _resolve_portal_doctor(clinic, raw_doctor_id)
    if doctor_err is not None:
        return doctor_err

    return Response(
        _compute_slots_for_date(target_date, duration_minutes, clinic=clinic, doctor=doctor),
        status=status.HTTP_200_OK,
    )


@api_view(['POST'])
@authentication_classes([])
@permission_classes([HasActiveSubscription])
def portal_book_view(request):
    """Mijoz tomonidan bo'sh vaqtga yangi qabul (PENDING) yaratadi."""
    clinic = get_request_clinic(request)
    auth_data, err_response = _require_verified_telegram_user(request)
    if err_response is not None:
        return err_response

    data = request.data if isinstance(request.data, dict) else {}

    try:
        patient, _, conflict_msg = resolve_or_create_telegram_patient(
            chat_id=auth_data['user_id'],
            username=auth_data.get('username', ''),
            first_name=auth_data.get('first_name', ''),
            last_name=auth_data.get('last_name', ''),
            token_payload=auth_data.get('start_param', ''),
            clinic=clinic,
        )
    except IntegrityError:
        return Response(
            {'error': "Telegram hisobi boshqa bemorga bog'langan."},
            status=status.HTTP_409_CONFLICT,
        )
    if conflict_msg:
        return Response({'error': conflict_msg}, status=status.HTTP_409_CONFLICT)

    tz = timezone.get_current_timezone()
    raw_appointment_time = data.get('appointment_time')
    slot_start = None
    if raw_appointment_time:
        parsed_dt = parse_datetime(str(raw_appointment_time).strip())
        if parsed_dt is not None:
            slot_start = timezone.make_aware(parsed_dt, tz) if timezone.is_naive(parsed_dt) else timezone.localtime(parsed_dt, tz)
    elif data.get('date') and data.get('time'):
        parsed_date = parse_date(str(data.get('date')).strip())
        try:
            hh, mm = str(data.get('time')).strip().split(':', 1)
            parsed_time = time(int(hh), int(mm))
        except (ValueError, TypeError):
            parsed_time = None
        if parsed_date is not None and parsed_time is not None:
            slot_start = timezone.make_aware(datetime.combine(parsed_date, parsed_time), tz)

    if slot_start is None:
        return Response(
            {'error': "Qabul sanasi va vaqtini to'g'ri tanlang."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    DentalService.ensure_defaults(clinic=clinic)
    active_services = list(DentalService.objects.filter(clinic=clinic, is_active=True).order_by('order', 'id'))
    services_by_key = {item.key.lower(): item for item in active_services if item.key}
    services_by_name = {item.name.strip().lower(): item for item in active_services}

    service_key = str(data.get('service_key') or '').strip().lower()
    raw_procedure = str(data.get('procedure_name') or '').strip()
    matched_service = (
        services_by_key.get(service_key)
        or services_by_name.get(raw_procedure.lower())
    )
    procedure_name = (matched_service.name if matched_service else raw_procedure)[:255]

    if matched_service:
        duration_minutes = int(matched_service.duration_minutes or 30)
    else:
        raw_duration = data.get('duration_minutes') or data.get('duration') or getattr(
            settings, 'PORTAL_DEFAULT_SLOT_MINUTES', 30
        )
        try:
            duration_minutes = int(raw_duration)
        except (TypeError, ValueError):
            return Response(
                {'error': "Davomiylik noto'g'ri ko'rsatilgan."},
                status=status.HTTP_400_BAD_REQUEST,
            )
    if duration_minutes < 15 or duration_minutes > 240:
        return Response(
            {'error': "Davomiylik 15 dan 240 daqiqagacha bo'lishi kerak."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    if matched_service:
        service_price = Decimal(matched_service.price)
    else:
        try:
            service_price = Decimal(str(data.get('price') or '0').strip() or '0')
        except (InvalidOperation, ValueError):
            service_price = Decimal('0.00')
        if service_price < 0:
            service_price = Decimal('0.00')

    doctor, doctor_err = _resolve_portal_doctor(clinic, data.get('doctor_id') or data.get('doctor'))
    if doctor_err is not None:
        return doctor_err

    slot_end = slot_start + timedelta(minutes=duration_minutes)
    schedule = _get_clinic_schedule(clinic=clinic, doctor=doctor)
    work_start_t = schedule['work_start']
    work_end_t = schedule['work_end']
    break_start_t = schedule['break_start']
    break_end_t = schedule['break_end']

    slot_date = slot_start.date()
    if slot_date.weekday() not in schedule['working_days']:
        return Response(
            {'error': "Tanlangan kun dam olish kuni. Boshqa ish kunini tanlang."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    day_start = timezone.make_aware(datetime.combine(slot_date, work_start_t), tz)
    day_end = timezone.make_aware(datetime.combine(slot_date, work_end_t), tz)
    break_start = timezone.make_aware(datetime.combine(slot_date, break_start_t), tz) if break_start_t else None
    break_end = timezone.make_aware(datetime.combine(slot_date, break_end_t), tz) if break_end_t else None

    if slot_start <= timezone.now():
        return Response(
            {'error': "O'tgan vaqtga yozilib bo'lmaydi."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    if slot_start < day_start or slot_end > day_end:
        return Response(
            {'error': f"Ish vaqti {work_start_t.strftime('%H:%M')} dan {work_end_t.strftime('%H:%M')} gacha."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    if break_start and break_end and slot_start < break_end and break_start < slot_end:
        return Response(
            {'error': f"{break_start_t.strftime('%H:%M')}–{break_end_t.strftime('%H:%M')} tushlik tanaffusi vaqtiga yozilib bo'lmaydi."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    complaint_or_note = str(data.get('complaint_or_note') or data.get('note') or '').strip()

    with transaction.atomic():
        patient_locked = Patient.objects.select_for_update().get(pk=patient.pk)
        profile_fields = []
        if data.get('first_name'):
            cleaned_first = str(data.get('first_name')).strip()[:100]
            if cleaned_first:
                patient_locked.first_name = cleaned_first
                profile_fields.append('first_name')
        if data.get('last_name') is not None and str(data.get('last_name')).strip():
            patient_locked.last_name = str(data.get('last_name')).strip()[:100]
            profile_fields.append('last_name')
        if data.get('phone'):
            normalized_phone = normalize_uz_phone(data.get('phone'))
            if normalized_phone is None:
                return Response(
                    {'error': "Telefon raqamini +998 XX XXX XX XX formatida kiriting."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if Patient.objects.filter(clinic=clinic, phone=normalized_phone).exclude(pk=patient_locked.pk).exists():
                return Response(
                    {'error': "Ushbu telefon raqami boshqa bemorga tegishli."},
                    status=status.HTTP_409_CONFLICT,
                )
            patient_locked.phone = normalized_phone
            profile_fields.append('phone')
        if profile_fields:
            if (
                (patient_locked.first_name or '').strip()
                and (patient_locked.phone or '').strip()
                and patient_locked.telegram_onboarding_step
            ):
                patient_locked.telegram_onboarding_step = Patient.OnboardingStep.NONE
                profile_fields.append('telegram_onboarding_step')
            patient_locked.save(update_fields=[*profile_fields, 'updated_at'])

        # Serialize concurrent slot bookings per doctor (or clinic profile when unassigned)
        if doctor is not None:
            ClinicMember.objects.select_for_update().get(pk=doctor.pk)
        else:
            ClinicProfile.objects.select_for_update().get(pk=ClinicProfile.get_for_clinic(clinic).pk)
        day_start = timezone.make_aware(datetime.combine(slot_date, time.min), tz)
        day_end = day_start + timedelta(days=1)
        same_day_qs = (
            Appointment.objects.select_for_update()
            .filter(clinic=clinic, appointment_time__gte=day_start, appointment_time__lt=day_end)
            .exclude(status=Appointment.Status.CANCELLED)
        )
        if doctor is not None:
            same_day_qs = same_day_qs.filter(doctor=doctor)
        for existing in same_day_qs:
            existing_start = timezone.localtime(existing.appointment_time, tz)
            existing_end = existing_start + timedelta(minutes=max(15, int(existing.duration_minutes or 30)))
            if slot_start < existing_end and existing_start < slot_end:
                return Response(
                    {'error': "Ushbu vaqt allaqachon band qilingan. Boshqa bo'sh vaqt tanlang."},
                    status=status.HTTP_409_CONFLICT,
                )

        appointment = Appointment.objects.create(
            clinic=clinic,
            doctor=doctor,
            patient=patient_locked,
            appointment_time=slot_start,
            duration_minutes=duration_minutes,
            status=Appointment.Status.PENDING,
            complaint_or_note=complaint_or_note,
        )
        if procedure_name:
            Treatment.objects.create(
                clinic=clinic,
                doctor=doctor,
                appointment=appointment,
                procedure_name=procedure_name,
                price=service_price,
                status=Treatment.Status.PLANNED,
            )

    portal_data = _build_portal_payload(patient_locked)
    appointment_data = next(
        (item for item in portal_data['appointments'] if item['id'] == appointment.id),
        AppointmentDetailSerializer(appointment).data,
    )
    return Response(
        {
            'appointment': appointment_data,
            'available_slots': _compute_slots_for_date(slot_date, duration_minutes, clinic=clinic, doctor=doctor),
            'portal': portal_data,
        },
        status=status.HTTP_201_CREATED,
    )


@api_view(['POST'])
@authentication_classes([])
@permission_classes([HasActiveSubscription])
def portal_topup_view(request):
    """Mijoz balansini to'ldirish (Click / Payme / Karta)."""
    clinic = get_request_clinic(request)
    auth_data, err_response = _require_verified_telegram_user(request)
    if err_response is not None:
        return err_response

    data = request.data if isinstance(request.data, dict) else {}
    raw_input = str(data.get('amount') or data.get('amount_paid') or '').strip().replace(' ', '')
    if raw_input and raw_input.count(',') >= 1 and '.' not in raw_input and all(
        len(part) == 3 for part in raw_input.split(',')[1:]
    ):
        raw_amount = raw_input.replace(',', '')
    else:
        raw_amount = raw_input.replace(',', '.')
    try:
        amount = Decimal(raw_amount)
    except (InvalidOperation, ValueError, TypeError):
        return Response(
            {'amount': ["To'lov summasini to'g'ri kiriting."]},
            status=status.HTTP_400_BAD_REQUEST,
        )
    if amount <= Decimal('0.00'):
        return Response(
            {'amount': ["To'lov summasi 0 dan katta bo'lishi kerak."]},
            status=status.HTTP_400_BAD_REQUEST,
        )

    raw_method = str(
        data.get('payment_method') or data.get('method') or Payment.PaymentMethod.ONLINE
    ).strip().upper()
    raw_provider = str(data.get('provider') or '').strip()[:32]
    provider_upper = raw_provider.upper()

    if raw_method == Payment.PaymentMethod.PAYME or provider_upper == 'PAYME':
        payment_method = Payment.PaymentMethod.PAYME
    elif raw_method == Payment.PaymentMethod.CLICK or provider_upper == 'CLICK':
        payment_method = Payment.PaymentMethod.CLICK
    elif raw_method == Payment.PaymentMethod.CARD or provider_upper in ('CARD', 'KARTA', 'КАРТА'):
        payment_method = Payment.PaymentMethod.CARD
    elif raw_method == Payment.PaymentMethod.CASH or provider_upper in ('CASH', 'NAQD', 'НАЛИЧНЫЕ'):
        return Response(
            {'payment_method': ["Naqd to'lov faqat klinika tomonidan kiritiladi."]},
            status=status.HTTP_400_BAD_REQUEST,
        )
    else:
        payment_method = Payment.PaymentMethod.ONLINE

    custom_note = str(data.get('note') or '').strip()[:200]
    default_notes = {
        Payment.PaymentMethod.PAYME: "Payme orqali balans to'ldirish",
        Payment.PaymentMethod.CLICK: "Click orqali balans to'ldirish",
        Payment.PaymentMethod.CARD: "Karta orqali balans to'ldirish",
        Payment.PaymentMethod.CASH: "Naqd orqali balans to'ldirish",
        Payment.PaymentMethod.ONLINE: "Click / Payme orqali balans to'ldirish",
        Payment.PaymentMethod.TRANSFER: "Click / Payme orqali balans to'ldirish",
    }
    note = custom_note or default_notes.get(payment_method, "Balansni to'ldirish")

    try:
        patient, _, conflict_msg = resolve_or_create_telegram_patient(
            chat_id=auth_data['user_id'],
            username=auth_data.get('username', ''),
            first_name=auth_data.get('first_name', ''),
            last_name=auth_data.get('last_name', ''),
            token_payload=auth_data.get('start_param', ''),
            clinic=clinic,
        )
    except IntegrityError:
        return Response(
            {'error': "Telegram hisobi boshqa bemorga bog'langan."},
            status=status.HTTP_409_CONFLICT,
        )
    if conflict_msg:
        return Response({'error': conflict_msg}, status=status.HTTP_409_CONFLICT)

    order_id = generate_payment_order_id(patient.id)
    gateway_info = build_gateway_checkout_info(payment_method, order_id, amount, clinic=clinic)
    any_live_gateway = is_payme_configured(clinic=clinic) or is_click_configured(clinic=clinic)
    if not gateway_info['configured'] and any_live_gateway and not getattr(settings, 'DEBUG', False):
        return Response(
            {'error': "Ushbu to'lov usuli hozircha faol emas. Payme yoki Click orqali to'lang."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    payment_status = Payment.Status.PENDING if gateway_info['configured'] else Payment.Status.PAID

    with transaction.atomic():
        patient_locked = Patient.objects.select_for_update().get(pk=patient.pk)
        payment = Payment.objects.create(
            clinic=clinic,
            patient=patient_locked,
            appointment=None,
            treatment=None,
            amount_paid=amount,
            payment_method=payment_method,
            status=payment_status,
            order_id=order_id,
            note=note,
        )

    portal_data = _build_portal_payload(patient_locked)
    return Response(
        {
            'order_id': payment.order_id,
            'status': payment.status,
            'mode': gateway_info['mode'],
            'configured': gateway_info['configured'],
            'payment_url': gateway_info['payment_url'],
            'payment': PaymentSerializer(payment).data,
            'patient_balance_due': portal_data['patient']['balance_due'],
            'patient_total_paid': portal_data['patient']['total_paid'],
            'portal': portal_data,
        },
        status=status.HTTP_201_CREATED,
    )


_PATIENT_ID_BY_CHAT_ID = {}


def invalidate_patient_chat_cache(clinic_id=None, chat_id=None):
    """Evict stale (clinic_id, telegram_chat_id) -> patient_id entries from in-memory chat cache."""
    if clinic_id is None and chat_id is None:
        _PATIENT_ID_BY_CHAT_ID.clear()
        return
    if clinic_id is not None and chat_id is not None:
        _PATIENT_ID_BY_CHAT_ID.pop((clinic_id, chat_id), None)
        return
    for key in list(_PATIENT_ID_BY_CHAT_ID.keys()):
        if (clinic_id is not None and key[0] == clinic_id) or (chat_id is not None and key[1] == chat_id):
            _PATIENT_ID_BY_CHAT_ID.pop(key, None)


def _resolve_patient_id_fast(auth_data, clinic=None):
    """Zero-query cached (clinic_id, telegram_chat_id) -> patient_id lookup for tenant-safe real-time chat."""
    target_clinic = clinic or Clinic.get_default()
    chat_id = auth_data.get('user_id')
    cache_key = (target_clinic.id, chat_id)
    if chat_id is not None:
        cached_pid = _PATIENT_ID_BY_CHAT_ID.get(cache_key)
        if cached_pid:
            return cached_pid, None
        existing_id = (
            Patient.objects.filter(clinic=target_clinic, telegram_chat_id=chat_id)
            .values_list('id', flat=True)
            .first()
        )
        if existing_id is not None:
            if len(_PATIENT_ID_BY_CHAT_ID) > 2000:
                _PATIENT_ID_BY_CHAT_ID.clear()
            _PATIENT_ID_BY_CHAT_ID[cache_key] = existing_id
            return existing_id, None

    try:
        patient, _, conflict_msg = resolve_or_create_telegram_patient(
            chat_id=chat_id,
            username=auth_data.get('username', ''),
            first_name=auth_data.get('first_name', ''),
            last_name=auth_data.get('last_name', ''),
            token_payload=auth_data.get('start_param', ''),
            clinic=target_clinic,
        )
    except IntegrityError:
        return None, Response(
            {'error': "Telegram hisobi boshqa bemorga bog'langan."},
            status=status.HTTP_409_CONFLICT,
        )
    if conflict_msg:
        return None, Response({'error': conflict_msg}, status=status.HTTP_409_CONFLICT)
    if chat_id is not None and patient is not None:
        _PATIENT_ID_BY_CHAT_ID[cache_key] = patient.id
    return patient.id, None


def _serialize_chat_rows(rows):
    return [
        {
            'id': r['id'],
            'patient': r['patient_id'],
            'sender_role': r['sender_role'],
            'text': r['text'],
            'is_read': r['is_read'],
            'created_at': r['created_at'].isoformat() if r['created_at'] else None,
        }
        for r in rows
    ]


@api_view(['GET', 'POST'])
@authentication_classes([])
@permission_classes([HasActiveSubscription])
def portal_chat_messages_view(request):
    """Bemor uchun shifokor bilan minimal-query tezkor real-time chat."""
    clinic = get_request_clinic(request)
    auth_data, err_response = _require_verified_telegram_user(request)
    if err_response is not None:
        return err_response

    patient_id, patient_err = _resolve_patient_id_fast(auth_data, clinic=clinic)
    if patient_err is not None:
        return patient_err

    if request.method == 'GET':
        mark_read = str(request.query_params.get('mark_read', '0')).strip().lower() in ('1', 'true', 'yes')
        check_read = str(request.query_params.get('check_read', '0')).strip().lower() in ('1', 'true', 'yes')
        after_id_raw = request.query_params.get('after_id')
        after_id = None
        if after_id_raw not in (None, ''):
            try:
                after_id = int(after_id_raw)
            except (TypeError, ValueError):
                after_id = None

        if after_id is not None:
            new_rows = list(
                ChatMessage.objects.filter(clinic=clinic, patient_id=patient_id, id__gt=after_id)
                .order_by('id')
                .values('id', 'patient_id', 'sender_role', 'text', 'is_read', 'created_at')[:100]
            )
            if mark_read and any(
                r['sender_role'] == ChatMessage.SenderRole.DENTIST and not r['is_read']
                for r in new_rows
            ):
                ChatMessage.objects.filter(
                    clinic=clinic,
                    patient_id=patient_id,
                    sender_role=ChatMessage.SenderRole.DENTIST,
                    is_read=False,
                ).update(is_read=True)

            read_up_to_id = 0
            if check_read:
                read_up_to_id = (
                    ChatMessage.objects.filter(
                        clinic=clinic,
                        patient_id=patient_id,
                        sender_role=ChatMessage.SenderRole.PATIENT,
                        is_read=True,
                    )
                    .order_by('-id')
                    .values_list('id', flat=True)
                    .first()
                    or 0
                )

            return Response({
                'incremental': True,
                'messages': _serialize_chat_rows(new_rows),
                'read_up_to_id': read_up_to_id,
                'unread_count': 0 if mark_read else sum(
                    1 for r in new_rows
                    if r['sender_role'] == ChatMessage.SenderRole.DENTIST and not r['is_read']
                ),
            })

        recent_rows = list(
            ChatMessage.objects.filter(clinic=clinic, patient_id=patient_id)
            .order_by('-id')
            .values('id', 'patient_id', 'sender_role', 'text', 'is_read', 'created_at')[:100]
        )
        recent_rows.reverse()

        unread_dentist_rows = [
            r for r in recent_rows
            if r['sender_role'] == ChatMessage.SenderRole.DENTIST and not r['is_read']
        ]
        if mark_read and unread_dentist_rows:
            ChatMessage.objects.filter(
                clinic=clinic,
                patient_id=patient_id,
                sender_role=ChatMessage.SenderRole.DENTIST,
                is_read=False,
            ).update(is_read=True)
            unread_dentist_rows = []

        return Response({
            'incremental': False,
            'messages': _serialize_chat_rows(recent_rows),
            'unread_count': len(unread_dentist_rows),
            'unread_messages': _serialize_chat_rows(list(reversed(unread_dentist_rows))[:5]),
        })

    text = str(request.data.get('text') or '').strip()
    if not text:
        return Response(
            {'error': 'Xabar matni bo‘sh bo‘lishi mumkin emas.'},
            status=status.HTTP_400_BAD_REQUEST,
        )
    try:
        msg = ChatMessage.objects.create(
            clinic=clinic,
            patient_id=patient_id,
            sender_role=ChatMessage.SenderRole.PATIENT,
            text=text[:2000],
            is_read=False,
        )
    except IntegrityError:
        invalidate_patient_chat_cache(clinic_id=clinic.id, chat_id=auth_data.get('user_id'))
        patient_id, patient_err = _resolve_patient_id_fast(auth_data, clinic=clinic)
        if patient_err is not None:
            return patient_err
        msg = ChatMessage.objects.create(
            clinic=clinic,
            patient_id=patient_id,
            sender_role=ChatMessage.SenderRole.PATIENT,
            text=text[:2000],
            is_read=False,
        )
    return Response(
        {
            'id': msg.id,
            'patient': msg.patient_id,
            'sender_role': msg.sender_role,
            'text': msg.text,
            'is_read': msg.is_read,
            'created_at': msg.created_at.isoformat(),
        },
        status=status.HTTP_201_CREATED,
    )


@api_view(['POST'])
@authentication_classes([])
@permission_classes([HasActiveSubscription])
def portal_chat_mark_read_view(request):
    """Bemor tomonidan shifokor xabarlarini o'qilgan deb belgilash."""
    clinic = get_request_clinic(request)
    auth_data, err_response = _require_verified_telegram_user(request)
    if err_response is not None:
        return err_response

    patient_id, patient_err = _resolve_patient_id_fast(auth_data, clinic=clinic)
    if patient_err is not None:
        return patient_err

    updated = ChatMessage.objects.filter(
        clinic=clinic,
        patient_id=patient_id,
        sender_role=ChatMessage.SenderRole.DENTIST,
        is_read=False,
    ).update(is_read=True)
    return Response({'updated': updated})
