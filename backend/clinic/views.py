import calendar
import logging
import re
import secrets
from datetime import datetime, time, timedelta
from decimal import Decimal
from django.utils import timezone
from django.utils.text import slugify
from django.db import transaction
from django.db.models import Sum, Q, Count, Max, Prefetch
from django.shortcuts import get_object_or_404
from django.utils.dateparse import parse_date
from rest_framework import viewsets, filters, status
from rest_framework.decorators import action, api_view, authentication_classes, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from django.conf import settings
from django.urls import reverse
from django.utils.timezone import localtime

from .billing import (
    build_platform_checkout_info,
    confirm_subscription_invoice_as_paid,
    generate_subscription_order_id,
    handle_billing_click_webhook_request,
    handle_billing_payme_webhook_request,
    is_platform_click_configured,
    is_platform_payme_configured,
)
from .crypto import decrypt_secret, mask_secret
from .models import (
    Clinic,
    ClinicMember,
    ClinicSubscription,
    SUBSCRIPTION_PLANS,
    StaffAuthSession,
    SubscriptionInvoice,
    Patient,
    Appointment,
    Treatment,
    Payment,
    ClinicProfile,
    PatientTooth,
    DentalService,
    PromoBanner,
    ChatMessage,
    get_subscription_plan_config,
)
from .permissions import (
    HasActiveSubscription,
    IsClinicAdminAPI,
    IsClinicAdminWriteOrStaffReadOnly,
    IsDentistAPI,
    IsDentistWriteOrReadOnly,
    get_request_member,
    get_request_web_session,
)
from .tenancy import get_request_clinic
from .payment_gateways import (
    build_gateway_checkout_info,
    generate_payment_order_id,
    handle_click_webhook_request,
    handle_payme_webhook_request,
    is_click_configured,
    is_payme_configured,
)
from .serializers import (
    ClinicMemberSerializer,
    ClinicMemberSummarySerializer,
    ClinicSubscriptionSerializer,
    SubscriptionInvoiceSerializer,
    DOCTOR_ROLES,
    PatientListSerializer,
    PatientDetailSerializer,
    AppointmentListSerializer,
    AppointmentDetailSerializer,
    TreatmentSerializer,
    PaymentSerializer,
    ClinicProfileSerializer,
    PatientToothSerializer,
    DentalServiceSerializer,
    PromoBannerSerializer,
    ChatMessageSerializer,
)
from .telegram import (
    TelegramError,
    bot_token_kwargs,
    ensure_telegram_webhook,
    get_bot_username,
    get_telegram_chat,
    parse_verified_web_app_data,
    send_telegram_message,
    validate_web_app_init_data,
)

logger = logging.getLogger(__name__)


class PatientViewSet(viewsets.ModelViewSet):
    """
    Bemorlar boshqaruvi:
    - Ro'yxat, qidiruv (ism yoki telefon bo'yicha)
    - Yangi bemor qo'shish, o'zgartirish, o'chirish
    - Bemor tafsilotlari (qabullar va to'lovlar tarixi)
    """
    queryset = Patient.objects.all().order_by('-created_at')
    permission_classes = [IsDentistAPI, HasActiveSubscription]
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['first_name', 'last_name', 'phone']
    ordering_fields = ['created_at', 'first_name', 'last_name']

    def get_serializer_class(self):
        if self.action == 'retrieve':
            return PatientDetailSerializer
        return PatientListSerializer

    def get_queryset(self):
        clinic = get_request_clinic(self.request)
        queryset = super().get_queryset().filter(clinic=clinic)
        if self.action == 'list':
            return queryset.annotate(
                unpaid_services_count=Count(
                    'appointments__treatments',
                    filter=(
                        (
                            Q(appointments__treatments__payments__isnull=True)
                            | ~Q(appointments__treatments__payments__status=Payment.Status.PAID)
                        )
                        & ~Q(appointments__treatments__status=Treatment.Status.CANCELLED)
                        & ~Q(appointments__status=Appointment.Status.CANCELLED)
                    ),
                    distinct=True
                ),
                appointments_count_annotated=Count('appointments', distinct=True),
            ).prefetch_related(
                Prefetch(
                    'appointments',
                    queryset=Appointment.objects.only('id', 'patient_id', 'status').prefetch_related(
                        Prefetch(
                            'treatments',
                            queryset=Treatment.objects.only('id', 'appointment_id', 'price', 'status'),
                        )
                    ),
                ),
                Prefetch(
                    'payments',
                    queryset=Payment.objects.select_related('treatment__appointment').only(
                        'id',
                        'patient_id',
                        'treatment_id',
                        'amount_paid',
                        'status',
                        'treatment__status',
                        'treatment__appointment__status',
                    ),
                ),
            )
        if self.action == 'retrieve':
            return queryset.prefetch_related(
                'appointments__patient',
                'appointments__treatments__payments',
                'appointments__payments',
                'payments__treatment__appointment',
                'teeth',
            )
        return queryset

    def perform_create(self, serializer):
        serializer.save(clinic=get_request_clinic(self.request))

    def perform_destroy(self, instance):
        from .portal_views import invalidate_patient_chat_cache
        clinic_id = instance.clinic_id
        chat_id = instance.telegram_chat_id
        super().perform_destroy(instance)
        invalidate_patient_chat_cache(clinic_id=clinic_id, chat_id=chat_id)

    def retrieve(self, request, *args, **kwargs):
        instance = self.get_object()
        unsynced_completed = list(
            instance.appointments.filter(
                status=Appointment.Status.COMPLETED,
            ).filter(
                Q(treatments__isnull=True) | Q(treatments__status=Treatment.Status.PLANNED)
            ).select_related('clinic', 'doctor').distinct()
        )
        if unsynced_completed:
            with transaction.atomic():
                for appt in unsynced_completed:
                    appt.sync_status_effects()
            instance = self.get_object()
        if (
            instance.telegram_chat_id
            and not instance.telegram_username
            and not instance.telegram_display_name
            and instance.clinic.get_telegram_bot_token()
        ):
            try:
                chat_info = get_telegram_chat(
                    instance.telegram_chat_id,
                    timeout=2.5,
                    **bot_token_kwargs(instance.clinic),
                )
                if chat_info:
                    update_fields = []
                    if chat_info.get("display_name"):
                        instance.telegram_display_name = chat_info["display_name"]
                        update_fields.append("telegram_display_name")
                    if chat_info.get("username") and not instance.telegram_username:
                        instance.telegram_username = chat_info["username"]
                        update_fields.append("telegram_username")
                    if update_fields:
                        instance.save(update_fields=update_fields)
            except Exception:
                logger.debug("Could not fetch Telegram getChat for patient %s", instance.pk, exc_info=True)
        serializer = self.get_serializer(instance)
        return Response(serializer.data)

    @action(detail=True, methods=['get', 'post', 'patch', 'put'], url_path='teeth')
    @transaction.atomic
    def teeth(self, request, pk=None):
        """
        Bemorning 32 ta tish xaritasi (FDI odontogramma):
        - GET: bemorning saqlangan tish holatlarini qaytaradi
        - POST / PATCH / PUT: bitta tish (`tooth_number`, `status`, `note`) yoki ro'yxat (`teeth`) ni saqlaydi
        """
        patient = self.get_object()
        if request.method == 'GET':
            serializer = PatientToothSerializer(patient.teeth.all(), many=True)
            return Response(serializer.data)

        raw_items = request.data.get('teeth') if isinstance(request.data, dict) and 'teeth' in request.data else [request.data]
        if not isinstance(raw_items, list) or len(raw_items) == 0:
            return Response(
                {'error': "Tish ma'lumotlari ro'yxati bo'sh bo'lmasligi kerak."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        updated_teeth = []
        for item in raw_items:
            serializer = PatientToothSerializer(data=item)
            serializer.is_valid(raise_exception=True)
            validated = serializer.validated_data
            tooth_obj, _ = PatientTooth.objects.update_or_create(
                patient=patient,
                tooth_number=validated['tooth_number'],
                defaults={
                    'clinic': patient.clinic,
                    'status': validated.get('status', PatientTooth.Status.HEALTHY),
                    'note': validated.get('note', ''),
                },
            )
            updated_teeth.append(tooth_obj)

        all_teeth = PatientToothSerializer(patient.teeth.all(), many=True).data
        if len(updated_teeth) == 1 and not (isinstance(request.data, dict) and 'teeth' in request.data):
            single_data = PatientToothSerializer(updated_teeth[0]).data
            single_data['teeth'] = all_teeth
            return Response(single_data, status=status.HTTP_200_OK)

        return Response({'teeth': all_teeth}, status=status.HTTP_200_OK)

    @action(detail=True, methods=['post'], url_path='telegram-link')
    def telegram_link(self, request, pk=None):
        """Bemor uchun 30 daqiqalik Telegram bot deep-link havolasini yaratadi."""
        clinic = get_request_clinic(request)
        bot_username = get_bot_username(clinic=clinic)
        if not bot_username:
            return Response(
                {'error': "TELEGRAM_BOT_USERNAME backend sozlamalarida ko'rsatilmagan."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        webhook_route = (
            reverse('telegram-webhook-clinic', kwargs={'clinic_slug': clinic.slug})
            if clinic.has_custom_telegram_bot
            else reverse('telegram-webhook')
        )
        webhook_url = request.build_absolute_uri(webhook_route)
        if webhook_url.startswith('http://') and 'onrender.com' in webhook_url:
            webhook_url = 'https://' + webhook_url[len('http://'):]
        webhook_configured = ensure_telegram_webhook(webhook_url, clinic=clinic)

        with transaction.atomic():
            patient = get_object_or_404(Patient.objects.select_for_update(), pk=pk, clinic=clinic)
            expires_at = timezone.now() + timedelta(minutes=30)
            token = secrets.token_urlsafe(32)
            patient.telegram_link_token = token
            patient.telegram_link_expires_at = expires_at
            patient.save(update_fields=['telegram_link_token', 'telegram_link_expires_at'])

        link = f"https://t.me/{bot_username}?start={token}"
        return Response(
            {
                'link': link,
                'startapp_link': f"https://t.me/{bot_username}?startapp={token}",
                'bot_username': bot_username,
                'expires_at': expires_at,
                'telegram_linked': patient.telegram_chat_id is not None,
                'webhook_configured': webhook_configured,
            },
            status=status.HTTP_200_OK,
        )


class AppointmentViewSet(viewsets.ModelViewSet):
    """
    Qabullar (uchrashuvlar) boshqaruvi:
    - Barcha qabullar (rol bo'yicha shifokor o'z qabullarini, admin/registratura barchasini ko'radi)
    - Bugungi qabullar (/api/appointments/today/)
    - Haftalik qabullar (/api/appointments/this_week/)
    - Klinika statistikasi (/api/appointments/stats/)
    - Holatni o'zgartirish (/api/appointments/{id}/status/)
    """
    queryset = Appointment.objects.select_related('patient', 'doctor').order_by('appointment_time')
    permission_classes = [IsDentistAPI, HasActiveSubscription]
    filter_backends = [filters.SearchFilter]
    search_fields = ['patient__first_name', 'patient__last_name', 'patient__phone', 'complaint_or_note']

    def get_serializer_class(self):
        if self.action in ['retrieve', 'update', 'partial_update']:
            return AppointmentDetailSerializer
        return AppointmentListSerializer

    def _resolve_doctor_filter(self, request, clinic):
        member = get_request_member(request)
        if member is not None and member.role == ClinicMember.Role.DENTIST:
            return ('dentist_self', member.id)
        raw_doctor = (
            request.query_params.get('doctor')
            or request.query_params.get('doctor_id')
            or ''
        ).strip().lower()
        if not raw_doctor or raw_doctor == 'all':
            return ('all', None)
        if raw_doctor == 'unassigned':
            return ('unassigned', None)
        try:
            return ('explicit', int(raw_doctor))
        except (TypeError, ValueError):
            return ('invalid', None)

    def _apply_doctor_filter(self, queryset, doctor_filter):
        mode, value = doctor_filter
        if mode == 'dentist_self':
            return queryset.filter(Q(doctor_id=value) | Q(doctor__isnull=True))
        if mode == 'explicit':
            return queryset.filter(doctor_id=value)
        if mode == 'unassigned':
            return queryset.filter(doctor__isnull=True)
        if mode == 'invalid':
            return queryset.none()
        return queryset

    def get_queryset(self):
        clinic = get_request_clinic(self.request)
        queryset = super().get_queryset().filter(clinic=clinic)
        queryset = self._apply_doctor_filter(
            queryset,
            self._resolve_doctor_filter(self.request, clinic),
        )
        if self.action in ['retrieve', 'update', 'partial_update']:
            queryset = queryset.prefetch_related('treatments__payments', 'payments')
        else:
            queryset = queryset.prefetch_related('treatments__payments')
        
        # Qo'shimcha filter parametrlar: ?date=YYYY-MM-DD yoki ?status=PENDING
        date_param = self.request.query_params.get('date')
        status_param = self.request.query_params.get('status')
        patient_param = self.request.query_params.get('patient')

        if date_param:
            parsed_date = parse_date(date_param)
            if parsed_date is not None:
                tz = timezone.get_current_timezone()
                day_start = _aware_day_start(parsed_date, tz)
                day_end = _aware_day_start(parsed_date + timedelta(days=1), tz)
                queryset = queryset.filter(appointment_time__gte=day_start, appointment_time__lt=day_end)
            else:
                return queryset.none()
        if status_param:
            queryset = queryset.filter(status=status_param.upper())
        if patient_param:
            try:
                queryset = queryset.filter(patient_id=int(patient_param))
            except (TypeError, ValueError):
                return queryset.none()

        return queryset

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        clinic = get_request_clinic(request)
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        save_kwargs = {'clinic': clinic}
        if 'doctor_id' not in request.data and 'doctor' not in request.data:
            member = get_request_member(request)
            if member is not None and member.role in DOCTOR_ROLES:
                save_kwargs['doctor'] = member
        appointment = serializer.save(**save_kwargs)
        if appointment.status in (Appointment.Status.COMPLETED, Appointment.Status.CANCELLED):
            appointment.sync_status_effects(
                procedure_name=request.data.get('procedure_name') or request.data.get('service_name'),
                price=request.data.get('price'),
            )
            appointment = self.get_queryset().get(pk=appointment.pk)
        headers = self.get_success_headers(serializer.data)
        return Response(
            self.get_serializer(appointment).data,
            status=status.HTTP_201_CREATED,
            headers=headers,
        )

    @transaction.atomic
    def update(self, request, *args, **kwargs):
        partial = kwargs.pop('partial', False)
        instance = self.get_object()
        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        appointment = serializer.save()
        appointment = self.get_queryset().get(pk=appointment.pk)
        return Response(self.get_serializer(appointment).data)

    @action(detail=True, methods=['post'], url_path='send-reminder')
    @transaction.atomic
    def send_reminder(self, request, pk=None):
        clinic = get_request_clinic(request)
        web_session = get_request_web_session(request, clinic=clinic)
        if web_session is None:
            try:
                telegram_user_id = validate_web_app_init_data(
                    request.headers.get('X-Telegram-Init-Data', ''),
                    clinic=clinic,
                )
            except TelegramError:
                return Response(
                    {'error': 'Telegram bot sozlamalari to‘liq emas.'},
                    status=status.HTTP_503_SERVICE_UNAVAILABLE
                )
            if telegram_user_id is None:
                return Response(
                    {'error': 'Telegram Mini App tasdiqlanmadi.'},
                    status=status.HTTP_401_UNAUTHORIZED
                )
            is_member = ClinicMember.objects.filter(
                clinic=clinic,
                telegram_user_id=telegram_user_id,
                is_active=True,
            ).exists()
            if not is_member:
                if clinic.slug != 'default':
                    return Response(
                        {'error': 'Eslatma yuborish huquqi yo‘q.'},
                        status=status.HTTP_403_FORBIDDEN
                    )
                if not settings.TELEGRAM_ADMIN_IDS:
                    return Response(
                        {'error': 'Eslatma yuborish uchun Telegram admin ID sozlanmagan.'},
                        status=status.HTTP_503_SERVICE_UNAVAILABLE
                    )
                if telegram_user_id not in settings.TELEGRAM_ADMIN_IDS:
                    return Response(
                        {'error': 'Eslatma yuborish huquqi yo‘q.'},
                        status=status.HTTP_403_FORBIDDEN
                    )

        doctor_filter = self._resolve_doctor_filter(request, clinic)
        appointment = get_object_or_404(
            self._apply_doctor_filter(
                Appointment.objects.select_for_update().select_related('patient'),
                doctor_filter,
            ),
            pk=pk,
            clinic=clinic,
        )
        if appointment.status == Appointment.Status.CANCELLED:
            return Response(
                {'error': "Bekor qilingan qabulga eslatma yuborib bo'lmaydi."},
                status=status.HTTP_400_BAD_REQUEST
            )
        if appointment.reminder_sent_at:
            return Response(
                {'error': "Ushbu qabul uchun eslatma avval yuborilgan."},
                status=status.HTTP_409_CONFLICT
            )
        if not appointment.patient.telegram_chat_id:
            return Response(
                {'error': "Bemorning Telegram hisobi hali botga bog'lanmagan."},
                status=status.HTTP_400_BAD_REQUEST
            )
        if appointment.appointment_time <= timezone.now():
            return Response(
                {'error': "O'tgan qabul uchun eslatma yuborib bo'lmaydi."},
                status=status.HTTP_400_BAD_REQUEST
            )

        appointment_time = localtime(appointment.appointment_time)
        message = (
            f"Hurmatli {appointment.patient.first_name}, sizni "
            f"{appointment_time.strftime('%d.%m.%Y')} kuni soat "
            f"{appointment_time.strftime('%H:%M')} da stomatolog qabuliga kutamiz."
        )
        try:
            send_telegram_message(
                appointment.patient.telegram_chat_id,
                message,
                timeout=5,
                **bot_token_kwargs(clinic),
            )
        except TelegramError as error:
            return Response(
                {'error': f"Telegram orqali eslatma yuborilmadi: {error}"},
                status=status.HTTP_502_BAD_GATEWAY
            )

        appointment.reminder_sent_at = timezone.now()
        appointment.reminder_sent_to_chat_id = appointment.patient.telegram_chat_id
        appointment.save(update_fields=['reminder_sent_at', 'reminder_sent_to_chat_id'])
        return Response(AppointmentDetailSerializer(appointment).data)

    @action(detail=True, methods=['post'])
    @transaction.atomic
    def cancel(self, request, pk=None):
        clinic = get_request_clinic(request)
        doctor_filter = self._resolve_doctor_filter(request, clinic)
        appointment = get_object_or_404(
            self._apply_doctor_filter(
                Appointment.objects.select_for_update(),
                doctor_filter,
            ),
            pk=pk,
            clinic=clinic,
        )
        appointment.status = Appointment.Status.CANCELLED
        appointment.save(update_fields=['status', 'updated_at'])
        appointment.sync_status_effects()
        return Response(AppointmentDetailSerializer(appointment).data)

    @transaction.atomic
    def perform_destroy(self, instance):
        Payment.objects.filter(treatment__appointment=instance).delete()
        instance.delete()

    @action(detail=False, methods=['post'], url_path='plan-service')
    @transaction.atomic
    def plan_service(self, request):
        """Create an appointment and one or more planned treatments as one atomic operation."""
        clinic = get_request_clinic(request)
        appointment_serializer = AppointmentListSerializer(
            data=request.data,
            context={'request': request},
        )
        appointment_serializer.is_valid(raise_exception=True)

        raw_treatments = request.data.get('treatments')
        if isinstance(raw_treatments, list) and len(raw_treatments) > 0:
            items_to_create = raw_treatments
        else:
            items_to_create = [{
                'procedure_name': request.data.get('procedure_name'),
                'price': request.data.get('price'),
                **{
                    opt_field: request.data.get(opt_field)
                    for opt_field in ('tooth_number', 'original_price', 'discount_type', 'discount_value')
                    if opt_field in request.data and request.data.get(opt_field) not in (None, '')
                },
            }]

        save_kwargs = {'clinic': clinic}
        if 'doctor_id' not in request.data and 'doctor' not in request.data:
            member = get_request_member(request)
            if member is not None and member.role in DOCTOR_ROLES:
                save_kwargs['doctor'] = member
        appointment = appointment_serializer.save(**save_kwargs)
        for item in items_to_create:
            treatment_payload = {
                'appointment': appointment.pk,
                'procedure_name': item.get('procedure_name'),
                'price': item.get('price'),
            }
            for opt_field in ('tooth_number', 'original_price', 'discount_type', 'discount_value', 'doctor'):
                if opt_field in item and item.get(opt_field) not in (None, ''):
                    treatment_payload[opt_field] = item.get(opt_field)
            treatment_serializer = TreatmentSerializer(
                data=treatment_payload,
                context={'request': request},
            )
            treatment_serializer.is_valid(raise_exception=True)
            treatment_save_kwargs = {'clinic': clinic, 'status': Treatment.Status.PLANNED}
            if not treatment_serializer.validated_data.get('doctor') and appointment.doctor_id:
                treatment_save_kwargs['doctor'] = appointment.doctor
            treatment_serializer.save(**treatment_save_kwargs)

        appointment_prefetched = Appointment.objects.select_related('patient', 'doctor').prefetch_related(
            'treatments__payments',
            'payments',
        ).get(pk=appointment.pk, clinic=clinic)
        return Response(
            AppointmentDetailSerializer(appointment_prefetched).data,
            status=status.HTTP_201_CREATED
        )

    @action(detail=False, methods=['get'])
    def today(self, request):
        """Bugungi kundagi barcha qabullar ro'yxati"""
        today_date = timezone.localdate()
        tz = timezone.get_current_timezone()
        day_start = _aware_day_start(today_date, tz)
        day_end = _aware_day_start(today_date + timedelta(days=1), tz)
        today_appointments = self.get_queryset().filter(
            appointment_time__gte=day_start,
            appointment_time__lt=day_end,
        )
        data = self.get_serializer(today_appointments, many=True).data
        return Response({
            'date': today_date,
            'count': len(data),
            'results': data,
        })

    @action(detail=False, methods=['get'])
    def overdue(self, request):
        """Vaqti o'tib ketgan, lekin yakunlanmagan yoki bekor qilinmagan barcha qabullar"""
        now = timezone.now()
        candidates = self.get_queryset().filter(
            appointment_time__lt=now,
        ).exclude(
            status__in=[Appointment.Status.COMPLETED, Appointment.Status.CANCELLED]
        ).order_by('-appointment_time')
        overdue_appointments = [
            appt for appt in candidates
            if (appt.appointment_time + timedelta(minutes=max(15, int(appt.duration_minutes or 30)))) <= now
        ]
        data = self.get_serializer(overdue_appointments, many=True).data
        return Response({
            'count': len(data),
            'results': data,
        })

    @action(detail=False, methods=['get'])
    def this_week(self, request):
        """Joriy haftadagi (dushanbadan yakshanbagacha) qabullar ro'yxati"""
        today = timezone.localdate()
        start_of_week = today - timedelta(days=today.weekday())  # Dushanba
        end_of_week = start_of_week + timedelta(days=6)          # Yakshanba
        tz = timezone.get_current_timezone()
        week_start = _aware_day_start(start_of_week, tz)
        week_end = _aware_day_start(end_of_week + timedelta(days=1), tz)

        week_appointments = self.get_queryset().filter(
            appointment_time__gte=week_start,
            appointment_time__lt=week_end,
        )
        data = self.get_serializer(week_appointments, many=True).data
        return Response({
            'start_date': start_of_week,
            'end_date': end_of_week,
            'count': len(data),
            'results': data,
        })

    def _build_stats_payload(self, selected_date, clinic, doctor_filter=None):
        now = timezone.now()
        tz = timezone.get_current_timezone()
        local_now = timezone.localtime(now, tz)
        month_start = local_now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
        selected_day_start = _aware_day_start(selected_date, tz)
        selected_day_end = _aware_day_start(selected_date + timedelta(days=1), tz)

        day_appt_qs = Appointment.objects.filter(
            clinic=clinic,
            appointment_time__gte=selected_day_start,
            appointment_time__lt=selected_day_end,
        ).exclude(status=Appointment.Status.CANCELLED)
        all_appt_qs = Appointment.objects.filter(clinic=clinic).exclude(status=Appointment.Status.CANCELLED)
        if doctor_filter is not None:
            day_appt_qs = self._apply_doctor_filter(day_appt_qs, doctor_filter)
            all_appt_qs = self._apply_doctor_filter(all_appt_qs, doctor_filter)

        appt_counts = day_appt_qs.aggregate(
            total=Count('id'),
            pending=Count('id', filter=Q(status=Appointment.Status.PENDING)),
            completed=Count('id', filter=Q(status=Appointment.Status.COMPLETED)),
        )

        # Tanlangan kundagi tushum (faqat kassaga kirgan depozitlar; xizmat balansidan yechishlar ikki marta qo'shilmaydi)
        revenue_agg = _active_revenue_payments(clinic=clinic).aggregate(
            selected_income=Sum(
                'amount_paid',
                filter=Q(payment_date__gte=selected_day_start, payment_date__lt=selected_day_end),
            ),
            monthly_revenue=Sum(
                'amount_paid',
                filter=Q(payment_date__gte=month_start, payment_date__lte=now),
            ),
        )

        total_patients = Patient.objects.filter(clinic=clinic).count()
        total_appointments = all_appt_qs.count()

        return {
            'today': {
                'date': selected_date,
                'total_appointments': appt_counts['total'] or 0,
                'pending': appt_counts['pending'] or 0,
                'completed': appt_counts['completed'] or 0,
                'income': revenue_agg['selected_income'] or 0,
            },
            'monthly_revenue': revenue_agg['monthly_revenue'] or 0,
            'all_time': {
                'total_patients': total_patients,
                'total_appointments': total_appointments,
            },
        }

    @action(detail=False, methods=['get'])
    def dashboard(self, request):
        """
        Yagona tezkor Dashboard endpointi (1 ta HTTP so'rovda):
        tanlangan kun qabullari + statistika + muddati o'tgan qabullar + shifokorlar ro'yxati.
        """
        clinic = get_request_clinic(request)
        doctor_filter = self._resolve_doctor_filter(request, clinic)
        today = timezone.localdate()
        selected_date_param = request.query_params.get('date')
        selected_date = parse_date(selected_date_param) if selected_date_param else today
        if selected_date is None:
            return Response(
                {'date': ["Sana YYYY-MM-DD formatida bo'lishi kerak."]},
                status=status.HTTP_400_BAD_REQUEST
            )

        now = timezone.now()
        tz = timezone.get_current_timezone()
        day_start = _aware_day_start(selected_date, tz)
        day_end = _aware_day_start(selected_date + timedelta(days=1), tz)

        base_qs = self._apply_doctor_filter(
            Appointment.objects.filter(clinic=clinic).select_related('patient', 'doctor').prefetch_related(
                'treatments__payments'
            ),
            doctor_filter,
        )
        day_appointments = base_qs.filter(
            appointment_time__gte=day_start,
            appointment_time__lt=day_end,
        ).order_by('appointment_time')
        overdue_candidates = base_qs.filter(
            appointment_time__lt=now,
        ).exclude(
            status__in=[Appointment.Status.COMPLETED, Appointment.Status.CANCELLED]
        ).order_by('-appointment_time')
        overdue_appointments = [
            appt for appt in overdue_candidates
            if (appt.appointment_time + timedelta(minutes=max(15, int(appt.duration_minutes or 30)))) <= now
        ]

        day_data = self.get_serializer(day_appointments, many=True).data
        overdue_data = self.get_serializer(overdue_appointments, many=True).data
        stats_data = self._build_stats_payload(selected_date, clinic, doctor_filter=doctor_filter)
        active_doctors = ClinicMember.objects.filter(
            clinic=clinic,
            is_active=True,
            role__in=DOCTOR_ROLES,
        ).order_by('id')

        return Response({
            'date': selected_date,
            'appointments': {
                'date': selected_date,
                'count': len(day_data),
                'results': day_data,
            },
            'stats': stats_data,
            'overdue': {
                'count': len(overdue_data),
                'results': overdue_data,
            },
            'doctors': ClinicMemberSummarySerializer(active_doctors, many=True).data,
        })

    @action(detail=False, methods=['get'])
    def stats(self, request):
        """Shifokor boshqaruv paneli (Dashboard) uchun tezkor statistika"""
        clinic = get_request_clinic(request)
        doctor_filter = self._resolve_doctor_filter(request, clinic)
        today = timezone.localdate()
        selected_date_param = request.query_params.get('date')
        selected_date = parse_date(selected_date_param) if selected_date_param else today
        if selected_date is None:
            return Response(
                {'date': ["Sana YYYY-MM-DD formatida bo'lishi kerak."]},
                status=status.HTTP_400_BAD_REQUEST
            )
        return Response(self._build_stats_payload(selected_date, clinic, doctor_filter=doctor_filter))

    @action(detail=True, methods=['patch', 'post'], url_path='status')
    @transaction.atomic
    def change_status(self, request, pk=None):
        """Qabul holatini tezkor o'zgartirish (masalan, Telegram Mini App tugmasi orqali)"""
        clinic = get_request_clinic(request)
        doctor_filter = self._resolve_doctor_filter(request, clinic)
        appointment = get_object_or_404(
            self._apply_doctor_filter(
                Appointment.objects.select_for_update(),
                doctor_filter,
            ),
            pk=pk,
            clinic=clinic,
        )
        new_status = request.data.get('status')
        if not new_status or new_status not in Appointment.Status.values:
            return Response(
                {'error': f"Noto'g'ri holat. Mumkin bo'lgan qiymatlar: {Appointment.Status.values}"},
                status=status.HTTP_400_BAD_REQUEST
            )
        appointment.status = new_status
        appointment.save(update_fields=['status', 'updated_at'])
        appointment.sync_status_effects(
            procedure_name=request.data.get('procedure_name') or request.data.get('service_name'),
            price=request.data.get('price'),
        )
        refreshed = Appointment.objects.select_related('patient').prefetch_related(
            'treatments__payments',
            'payments',
        ).get(pk=appointment.pk, clinic=clinic)
        return Response(AppointmentDetailSerializer(refreshed).data)


class TreatmentViewSet(viewsets.ModelViewSet):
    """
    Muolajalar (bajarilgan ishlar) boshqaruvi:
    Qabul ichida amalga oshirilgan xizmatlar va narxlari.
    """
    queryset = Treatment.objects.select_related('appointment', 'appointment__patient', 'payments').order_by('-performed_at')
    permission_classes = [IsDentistAPI, HasActiveSubscription]
    serializer_class = TreatmentSerializer

    def get_queryset(self):
        clinic = get_request_clinic(self.request)
        queryset = super().get_queryset().filter(clinic=clinic)
        appointment_id = self.request.query_params.get('appointment')
        if appointment_id:
            queryset = queryset.filter(appointment_id=appointment_id)
        return queryset

    def perform_create(self, serializer):
        clinic = get_request_clinic(self.request)
        save_kwargs = {'clinic': clinic}
        appointment = serializer.validated_data.get('appointment')
        if not serializer.validated_data.get('doctor') and appointment is not None and appointment.doctor_id:
            save_kwargs['doctor'] = appointment.doctor
        serializer.save(**save_kwargs)

    @transaction.atomic
    def perform_update(self, serializer):
        treatment = serializer.instance
        if (
            serializer.validated_data.get('status') == Treatment.Status.COMPLETED
            and treatment.status != Treatment.Status.COMPLETED
        ):
            updated_treatment = serializer.save(performed_at=timezone.now())
        else:
            updated_treatment = serializer.save()

        updated_treatment.sync_appointment_completion()

        linked_payments = Payment.objects.select_for_update().filter(treatment=updated_treatment)
        if not linked_payments.exists():
            return

        if (
            updated_treatment.status == Treatment.Status.CANCELLED
            or (
                updated_treatment.appointment is not None
                and updated_treatment.appointment.status == Appointment.Status.CANCELLED
            )
            or (updated_treatment.price or Decimal('0.00')) <= 0
        ):
            linked_payments.delete()
        else:
            linked_payments.update(
                amount_paid=updated_treatment.price,
                note=f"Xizmat to'lovi: {updated_treatment.procedure_name}"
            )

    @action(detail=True, methods=['post', 'patch'], url_path='complete')
    @transaction.atomic
    def complete(self, request, pk=None):
        clinic = get_request_clinic(request)
        treatment = get_object_or_404(
            Treatment.objects.select_for_update().select_related('appointment'),
            pk=pk,
            clinic=clinic,
        )
        if (
            treatment.status == Treatment.Status.CANCELLED
            or (
                treatment.appointment is not None
                and treatment.appointment.status == Appointment.Status.CANCELLED
            )
        ):
            return Response(
                {'error': "Bekor qilingan xizmatni bajarilgan deb belgilab bo'lmaydi."},
                status=status.HTTP_400_BAD_REQUEST
            )
        if treatment.status != Treatment.Status.COMPLETED:
            treatment.status = Treatment.Status.COMPLETED
            treatment.performed_at = timezone.now()
            treatment.save(update_fields=['status', 'performed_at'])
        treatment.sync_appointment_completion()
        return Response(TreatmentSerializer(treatment).data, status=status.HTTP_200_OK)

    @transaction.atomic
    def perform_destroy(self, instance):
        Payment.objects.filter(treatment=instance).delete()
        instance.delete()


def _payment_response_data(payment):
    patient = payment.patient
    payment_totals = patient.payments.aggregate(
        total_paid=Sum(
            'amount_paid',
            filter=Q(treatment__isnull=True, status=Payment.Status.PAID),
        ),
        service_charges=Sum(
            'amount_paid',
            filter=(
                Q(treatment__isnull=False, status=Payment.Status.PAID)
                & ~Q(treatment__status=Treatment.Status.CANCELLED)
                & ~Q(treatment__appointment__status=Appointment.Status.CANCELLED)
            ),
        ),
    )
    total_paid = Decimal(payment_totals.get('total_paid') or 0)
    service_charges = Decimal(payment_totals.get('service_charges') or 0)
    balance_due = total_paid - service_charges
    data = PaymentSerializer(payment).data
    data['patient_balance_due'] = f"{balance_due:.2f}"
    data['patient_total_paid'] = f"{total_paid:.2f}"
    data['patient_total_cost'] = f"{Decimal(patient.total_cost or 0):.2f}"
    data['patient_unpaid_services_count'] = Treatment.objects.filter(
        appointment__patient=patient,
    ).filter(
        Q(payments__isnull=True) | ~Q(payments__status=Payment.Status.PAID)
    ).exclude(
        status=Treatment.Status.CANCELLED
    ).exclude(
        appointment__status=Appointment.Status.CANCELLED
    ).count()
    return data


class PaymentViewSet(viewsets.ModelViewSet):
    """
    To‘lovlar boshqaruvi:
    Bemor to‘lagan summalar tarixi va yangi to‘lov kiritish.
    """
    queryset = Payment.objects.select_related('patient', 'appointment', 'treatment').order_by('-payment_date')
    permission_classes = [IsDentistAPI, HasActiveSubscription]
    serializer_class = PaymentSerializer

    def get_queryset(self):
        clinic = get_request_clinic(self.request)
        queryset = super().get_queryset().filter(clinic=clinic)
        patient_id = self.request.query_params.get('patient')
        appointment_id = self.request.query_params.get('appointment')
        if patient_id:
            queryset = queryset.filter(patient_id=patient_id)
        if appointment_id:
            queryset = queryset.filter(appointment_id=appointment_id)
        return queryset

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        clinic = get_request_clinic(request)
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        patient = serializer.validated_data['patient']
        amount = serializer.validated_data['amount_paid']
        payment_method = serializer.validated_data.get('payment_method') or Payment.PaymentMethod.CASH
        order_id = serializer.validated_data.get('order_id') or generate_payment_order_id(patient.id)

        if payment_method in (Payment.PaymentMethod.PAYME, Payment.PaymentMethod.CLICK):
            gateway_info = build_gateway_checkout_info(payment_method, order_id, amount, clinic=clinic)
            payment_status = Payment.Status.PENDING if gateway_info['configured'] else Payment.Status.PAID
        elif payment_method in (Payment.PaymentMethod.ONLINE, Payment.PaymentMethod.TRANSFER):
            gateway_info = {'mode': 'demo', 'configured': False, 'payment_url': None}
            payment_status = Payment.Status.PAID
        else:
            gateway_info = {'mode': 'manual', 'configured': True, 'payment_url': None}
            payment_status = Payment.Status.PAID

        payment = serializer.save(clinic=clinic, order_id=order_id, status=payment_status)
        response_data = _payment_response_data(payment)
        response_data.update({
            'order_id': payment.order_id,
            'status': payment.status,
            'mode': gateway_info['mode'],
            'configured': gateway_info['configured'],
            'payment_url': gateway_info['payment_url'],
        })
        return Response(
            response_data,
            status=status.HTTP_201_CREATED,
        )

    @action(detail=False, methods=['post'], url_path='topup')
    @transaction.atomic
    def topup(self, request):
        return self.create(request)

    @action(detail=False, methods=['post'], url_path='pay-treatment')
    @transaction.atomic
    def pay_treatment(self, request):
        clinic = get_request_clinic(request)
        treatment = get_object_or_404(
            Treatment.objects.select_for_update().select_related(
                'appointment', 'appointment__patient'
            ),
            pk=request.data.get('treatment_id'),
            clinic=clinic,
        )
        if (
            treatment.status == Treatment.Status.CANCELLED
            or treatment.appointment.status == Appointment.Status.CANCELLED
        ):
            return Response(
                {'error': "Bekor qilingan xizmat uchun to'lov qilib bo'lmaydi."},
                status=status.HTTP_400_BAD_REQUEST
            )
        if Payment.objects.filter(treatment=treatment, status=Payment.Status.PAID).exists():
            return Response(
                {'error': "Ushbu xizmat uchun to'lov allaqachon qilingan."},
                status=status.HTTP_409_CONFLICT
            )
        # Clean up any stale non-PAID payment row so OneToOne creation succeeds
        Payment.objects.filter(treatment=treatment).exclude(status=Payment.Status.PAID).delete()
        if treatment.price <= 0:
            return Response(
                {'error': "Narxi 0 bo'lgan xizmat uchun to'lov yechib bo'lmaydi."},
                status=status.HTTP_400_BAD_REQUEST
            )

        payment_method = request.data.get('payment_method') or Payment.PaymentMethod.CASH
        if payment_method not in Payment.PaymentMethod.values:
            return Response(
                {'payment_method': [f"Noto'g'ri to'lov usuli: {payment_method}."]},
                status=status.HTTP_400_BAD_REQUEST
            )

        payment = Payment.objects.create(
            clinic=clinic,
            patient=treatment.appointment.patient,
            appointment=treatment.appointment,
            treatment=treatment,
            amount_paid=treatment.price,
            payment_method=payment_method,
            note=f"Xizmat to'lovi: {treatment.procedure_name}"
        )
        return Response(_payment_response_data(payment), status=status.HTTP_201_CREATED)


def _active_revenue_payments(clinic=None):
    """Kassaga kirgan faol to'lovlar (bekor qilingan qabul va balansdan yechishlarsiz)."""
    qs = Payment.objects.filter(
        treatment__isnull=True,
        status=Payment.Status.PAID,
    ).exclude(
        appointment__status=Appointment.Status.CANCELLED
    )
    if clinic is not None:
        qs = qs.filter(clinic=clinic)
    return qs


def _aware_day_start(day_value, tz):
    return timezone.make_aware(datetime.combine(day_value, time.min), tz)


WEEKDAY_LABELS_UZ = ('Dush', 'Sesh', 'Chor', 'Pay', 'Jum', 'Shan', 'Yak')
MONTH_LABELS_UZ = (
    'Yan', 'Fev', 'Mar', 'Apr', 'May', 'Iyun',
    'Iyul', 'Avg', 'Sen', 'Okt', 'Noy', 'Dek',
)


@api_view(['GET', 'HEAD'])
@authentication_classes([])
@permission_classes([AllowAny])
def health_check(request):
    """UptimeRobot monitoringi uchun DB so'rovisiz yengil health-check endpointi."""
    return Response({'status': 'ok'}, status=status.HTTP_200_OK)


@api_view(['GET'])
@permission_classes([IsDentistAPI])
def revenue_stats_view(request):
    """Haftalik, oylik va yillik tushum statistikasi (ustunli diagramma uchun)."""
    period = (request.query_params.get('period') or 'monthly').strip().lower()
    if period not in {'weekly', 'monthly', 'yearly'}:
        return Response(
            {'period': ["period 'weekly', 'monthly' yoki 'yearly' bo'lishi kerak."]},
            status=status.HTTP_400_BAD_REQUEST,
        )

    tz = timezone.get_current_timezone()
    local_today = timezone.localdate()
    payments_qs = _active_revenue_payments(clinic=get_request_clinic(request))

    if period == 'weekly':
        week_start = local_today - timedelta(days=local_today.weekday())
        week_end = week_start + timedelta(days=6)
        start_dt = _aware_day_start(week_start, tz)
        end_dt = _aware_day_start(week_end + timedelta(days=1), tz)

        buckets = [Decimal('0.00')] * 7
        rows = payments_qs.filter(
            payment_date__gte=start_dt,
            payment_date__lt=end_dt,
        ).values_list('payment_date', 'amount_paid')

        for payment_dt, amount_paid in rows:
            local_day = timezone.localtime(payment_dt, tz).date()
            day_idx = (local_day - week_start).days
            if 0 <= day_idx < 7:
                buckets[day_idx] += amount_paid or Decimal('0.00')

        items = []
        for idx in range(7):
            current_day = week_start + timedelta(days=idx)
            amount = buckets[idx]
            items.append({
                'key': current_day.isoformat(),
                'day_index': idx,
                'label': WEEKDAY_LABELS_UZ[idx],
                'date': current_day.isoformat(),
                'amount': float(amount),
            })

        total_revenue = sum(buckets, Decimal('0.00'))
        return Response({
            'period': 'weekly',
            'start_date': week_start.isoformat(),
            'end_date': week_end.isoformat(),
            'total_revenue': float(total_revenue),
            'items': items,
        })

    if period == 'monthly':
        month_param = (request.query_params.get('month') or '').strip()
        if month_param:
            try:
                parsed_month = datetime.strptime(month_param, '%Y-%m')
                year_val, month_val = parsed_month.year, parsed_month.month
            except ValueError:
                return Response(
                    {'month': ["month YYYY-MM formatida bo'lishi kerak."]},
                    status=status.HTTP_400_BAD_REQUEST,
                )
        else:
            year_val, month_val = local_today.year, local_today.month

        days_in_month = calendar.monthrange(year_val, month_val)[1]
        month_start = datetime(year_val, month_val, 1).date()
        next_month_start = (month_start.replace(day=28) + timedelta(days=4)).replace(day=1)
        start_dt = _aware_day_start(month_start, tz)
        end_dt = _aware_day_start(next_month_start, tz)

        week_ranges = (
            (1, 7),
            (8, 14),
            (15, 21),
            (22, days_in_month),
        )
        buckets = [Decimal('0.00')] * 4
        rows = payments_qs.filter(
            payment_date__gte=start_dt,
            payment_date__lt=end_dt,
        ).values_list('payment_date', 'amount_paid')

        for payment_dt, amount_paid in rows:
            day_num = timezone.localtime(payment_dt, tz).day
            week_idx = min(3, (day_num - 1) // 7)
            buckets[week_idx] += amount_paid or Decimal('0.00')

        items = []
        month_key = f"{year_val:04d}-{month_val:02d}"
        for idx, (start_day, end_day) in enumerate(week_ranges):
            week_number = idx + 1
            items.append({
                'key': f"{month_key}-w{week_number}",
                'week_number': week_number,
                'label': f"{week_number}-hafta",
                'start_day': start_day,
                'end_day': end_day,
                'date_range': f"{start_day}–{end_day}",
                'amount': float(buckets[idx]),
            })

        total_revenue = sum(buckets, Decimal('0.00'))
        return Response({
            'period': 'monthly',
            'month': month_key,
            'year': year_val,
            'month_number': month_val,
            'total_revenue': float(total_revenue),
            'items': items,
        })

    year_param = (request.query_params.get('year') or '').strip()
    if year_param:
        try:
            year_val = int(year_param)
            if not (1900 <= year_val <= 2100):
                raise ValueError('year out of range')
        except ValueError:
            return Response(
                {'year': ["year YYYY formatida bo'lishi kerak."]},
                status=status.HTTP_400_BAD_REQUEST,
            )
    else:
        year_val = local_today.year

    year_start = datetime(year_val, 1, 1).date()
    next_year_start = datetime(year_val + 1, 1, 1).date()
    start_dt = _aware_day_start(year_start, tz)
    end_dt = _aware_day_start(next_year_start, tz)

    buckets = [Decimal('0.00')] * 12
    rows = payments_qs.filter(
        payment_date__gte=start_dt,
        payment_date__lt=end_dt,
    ).values_list('payment_date', 'amount_paid')

    for payment_dt, amount_paid in rows:
        month_idx = timezone.localtime(payment_dt, tz).month - 1
        if 0 <= month_idx < 12:
            buckets[month_idx] += amount_paid or Decimal('0.00')

    items = []
    for idx in range(12):
        month_number = idx + 1
        items.append({
            'key': f"{year_val:04d}-{month_number:02d}",
            'month_number': month_number,
            'label': MONTH_LABELS_UZ[idx],
            'amount': float(buckets[idx]),
        })

    total_revenue = sum(buckets, Decimal('0.00'))
    return Response({
        'period': 'yearly',
        'year': year_val,
        'total_revenue': float(total_revenue),
        'items': items,
    })


@api_view(['GET', 'PUT', 'PATCH'])
@permission_classes([IsDentistWriteOrReadOnly, HasActiveSubscription])
def clinic_profile_view(request):
    """Har bir klinika uchun yagona shifokor va klinika profili endpointi."""
    clinic = get_request_clinic(request)
    if request.method == 'GET':
        profile = ClinicProfile.get_for_clinic(clinic)
        return Response(ClinicProfileSerializer(profile).data)

    with transaction.atomic():
        profile = ClinicProfile.get_for_clinic(clinic)
        profile = ClinicProfile.objects.select_for_update().get(pk=profile.pk)
        serializer = ClinicProfileSerializer(
            profile,
            data=request.data,
            partial=(request.method == 'PATCH'),
        )
        serializer.is_valid(raise_exception=True)
        updated_profile = serializer.save()
        clinic_update_fields = []
        new_clinic_name = (updated_profile.clinic_name or '').strip()
        if new_clinic_name and clinic.name != new_clinic_name:
            clinic.name = new_clinic_name[:150]
            clinic_update_fields.append('name')
        new_clinic_phone = (updated_profile.phone or '').strip()
        if clinic.phone != new_clinic_phone:
            clinic.phone = new_clinic_phone[:32]
            clinic_update_fields.append('phone')
        if clinic_update_fields:
            clinic.save(update_fields=[*clinic_update_fields, 'updated_at'])
        return Response(serializer.data)


class DentalServiceViewSet(viewsets.ModelViewSet):
    """
    Klinika xizmatlari va narxlar katalogi:
    Dentist CRM orqali tahrirlash/qo'shish/o'chirish va Patient Portal uchun ro'yxat.
    """
    serializer_class = DentalServiceSerializer
    permission_classes = [IsDentistWriteOrReadOnly, HasActiveSubscription]
    pagination_class = None

    def get_queryset(self):
        clinic = get_request_clinic(self.request)
        DentalService.ensure_defaults(clinic=clinic)
        queryset = DentalService.objects.filter(clinic=clinic).order_by('order', 'id')
        active_only = str(self.request.query_params.get('active_only') or '').strip().lower()
        if active_only in ('1', 'true', 'yes'):
            queryset = queryset.filter(is_active=True)
        return queryset

    def perform_create(self, serializer):
        serializer.save(clinic=get_request_clinic(self.request))


class PromoBannerViewSet(viewsets.ModelViewSet):
    """
    Patient Portal aksiya va yangilik bannerlari:
    Shifokor CRM orqali qo'shadi/tahrirlaydi/o'chiradi, Patient Portal faollarini o'qiydi.
    """
    serializer_class = PromoBannerSerializer
    permission_classes = [IsDentistWriteOrReadOnly, HasActiveSubscription]
    pagination_class = None

    def get_queryset(self):
        clinic = get_request_clinic(self.request)
        PromoBanner.ensure_defaults(clinic=clinic)
        queryset = PromoBanner.objects.filter(clinic=clinic).order_by('order', 'id')
        active_only = str(self.request.query_params.get('active_only') or '').strip().lower()
        if active_only in ('1', 'true', 'yes'):
            queryset = queryset.filter(is_active=True)
        return queryset

    def perform_create(self, serializer):
        serializer.save(clinic=get_request_clinic(self.request))


class ClinicMemberViewSet(viewsets.ModelViewSet):
    """
    Klinika xodimlari va shifokorlar boshqaruvi:
    - GET: barcha klinika xodimlari ko'ra oladi
    - POST / PATCH / DELETE: faqat CLINIC_ADMIN
    - GET /api/members/commissions/?month=YYYY-MM: oylik shifokor ulushlari hisobi
    """
    serializer_class = ClinicMemberSerializer
    permission_classes = [IsClinicAdminWriteOrStaffReadOnly, HasActiveSubscription]
    pagination_class = None

    def get_queryset(self):
        clinic = get_request_clinic(self.request)
        queryset = ClinicMember.objects.filter(clinic=clinic).order_by('id')
        role_param = str(self.request.query_params.get('role') or '').strip().upper()
        if role_param in ClinicMember.Role.values:
            queryset = queryset.filter(role=role_param)
        active_only = str(self.request.query_params.get('active_only') or '').strip().lower()
        if active_only in ('1', 'true', 'yes'):
            queryset = queryset.filter(is_active=True)
        return queryset

    def perform_create(self, serializer):
        serializer.save(clinic=get_request_clinic(self.request))

    @action(
        detail=False,
        methods=['get'],
        url_path='commissions',
        permission_classes=[IsClinicAdminAPI],
    )
    def commissions(self, request):
        clinic = get_request_clinic(request)
        tz = timezone.get_current_timezone()
        local_today = timezone.localdate()
        month_param = (request.query_params.get('month') or '').strip()
        if month_param:
            try:
                parsed_month = datetime.strptime(month_param, '%Y-%m')
                year_val, month_val = parsed_month.year, parsed_month.month
            except ValueError:
                return Response(
                    {'month': ["month YYYY-MM formatida bo'lishi kerak."]},
                    status=status.HTTP_400_BAD_REQUEST,
                )
        else:
            year_val, month_val = local_today.year, local_today.month

        month_start_date = datetime(year_val, month_val, 1).date()
        next_month_date = (month_start_date.replace(day=28) + timedelta(days=4)).replace(day=1)
        start_dt = _aware_day_start(month_start_date, tz)
        end_dt = _aware_day_start(next_month_date, tz)

        doctors = list(
            ClinicMember.objects.filter(clinic=clinic, role__in=DOCTOR_ROLES).order_by('id')
        )
        agg_rows = (
            Treatment.objects.filter(
                clinic=clinic,
                status=Treatment.Status.COMPLETED,
                performed_at__gte=start_dt,
                performed_at__lt=end_dt,
            )
            .exclude(appointment__status=Appointment.Status.CANCELLED)
            .values('doctor_id')
            .annotate(
                completed_count=Count('id'),
                total_revenue=Sum('price'),
            )
        )
        agg_by_doctor = {row['doctor_id']: row for row in agg_rows}

        items = []
        grand_revenue = Decimal('0.00')
        grand_commission = Decimal('0.00')
        for doc in doctors:
            stats = agg_by_doctor.get(doc.id) or {}
            doc_revenue = Decimal(stats.get('total_revenue') or 0)
            pct = Decimal(doc.commission_percent or 0)
            commission_amt = (doc_revenue * pct / Decimal('100')).quantize(Decimal('0.01'))
            grand_revenue += doc_revenue
            grand_commission += commission_amt
            items.append({
                'doctor_id': doc.id,
                'full_name': doc.full_name,
                'role': doc.role,
                'specialty': doc.specialty,
                'commission_percent': float(pct),
                'completed_count': int(stats.get('completed_count') or 0),
                'total_revenue': float(doc_revenue),
                'commission_amount': float(commission_amt),
            })

        return Response({
            'month': f"{year_val:04d}-{month_val:02d}",
            'total_revenue': float(grand_revenue),
            'total_commission': float(grand_commission),
            'items': items,
        })


@api_view(['GET'])
@authentication_classes([])
@permission_classes([AllowAny])
def portal_doctors_view(request):
    """Patient Portal uchun klinikadagi faol shifokorlar ro'yxati."""
    clinic = get_request_clinic(request)
    doctors = ClinicMember.objects.filter(
        clinic=clinic,
        is_active=True,
        role__in=DOCTOR_ROLES,
    ).order_by('id')
    return Response(ClinicMemberSummarySerializer(doctors, many=True).data)


@api_view(['GET'])
@authentication_classes([])
@permission_classes([AllowAny])
def portal_services_view(request):
    """Patient Portal uchun faol xizmatlar va narxlar ro'yxati."""
    clinic = get_request_clinic(request)
    DentalService.ensure_defaults(clinic=clinic)
    services = DentalService.objects.filter(clinic=clinic, is_active=True).order_by('order', 'id')
    return Response(DentalServiceSerializer(services, many=True).data)


def _absolute_https_url(request, route_name, kwargs=None):
    url = request.build_absolute_uri(reverse(route_name, kwargs=kwargs or {}))
    if url.startswith('http://') and 'onrender.com' in url:
        return 'https://' + url[len('http://'):]
    return url


def _serialize_clinic_integrations(request, clinic):
    shared_bot = get_bot_username(clinic=None)
    custom_token = clinic.get_custom_telegram_bot_token()
    payme_creds = clinic.get_payme_credentials()
    click_creds = clinic.get_click_credentials()
    return {
        'clinic_slug': clinic.slug,
        'clinic_name': clinic.name,
        'shared_bot_username': shared_bot,
        'shared_bot_link': (
            f'https://t.me/{shared_bot}?start=clinic_{clinic.slug}'
            if shared_bot
            else ''
        ),
        'telegram_bot_username': clinic.telegram_bot_username,
        'has_telegram_bot_token': bool(custom_token),
        'telegram_bot_token_masked': mask_secret(custom_token),
        'has_telegram_webhook_secret': bool((clinic.telegram_webhook_secret or '').strip()),
        'telegram_webhook_url': _absolute_https_url(
            request,
            'telegram-webhook-clinic',
            {'clinic_slug': clinic.slug},
        ),
        'payme_merchant_id': clinic.payme_merchant_id,
        'has_payme_secret_key': bool(decrypt_secret(clinic.payme_secret_key).strip()),
        'has_payme_test_key': bool(decrypt_secret(clinic.payme_test_key).strip()),
        'payme_configured': is_payme_configured(clinic=clinic),
        'payme_webhook_url': _absolute_https_url(
            request,
            'payme-webhook-clinic',
            {'clinic_slug': clinic.slug},
        ),
        'click_service_id': clinic.click_service_id,
        'click_merchant_id': clinic.click_merchant_id,
        'click_merchant_user_id': clinic.click_merchant_user_id,
        'has_click_secret_key': bool(decrypt_secret(clinic.click_secret_key).strip()),
        'click_configured': is_click_configured(clinic=clinic),
        'click_webhook_url': _absolute_https_url(
            request,
            'click-webhook-clinic',
            {'clinic_slug': clinic.slug},
        ),
        'using_global_payme': not (
            clinic.payme_merchant_id or clinic.payme_secret_key or clinic.payme_test_key
        ) and bool(payme_creds['merchant_id']),
        'using_global_click': not (
            clinic.click_service_id or clinic.click_secret_key
        ) and bool(click_creds['service_id']),
    }


@api_view(['GET', 'PATCH'])
@permission_classes([IsClinicAdminAPI])
def clinic_integrations_view(request):
    """Klinika admini uchun white-label Telegram bot va Click/Payme sozlamalari (sirlar hech qachon ochiq qaytmaydi)."""
    clinic = get_request_clinic(request)
    if request.method == 'GET':
        return Response(_serialize_clinic_integrations(request, clinic))

    data = request.data if isinstance(request.data, dict) else {}
    update_fields = []

    for text_field, max_len in (
        ('telegram_bot_username', 64),
        ('telegram_webhook_secret', 128),
        ('payme_merchant_id', 128),
        ('click_service_id', 64),
        ('click_merchant_id', 64),
        ('click_merchant_user_id', 64),
    ):
        if text_field in data:
            setattr(clinic, text_field, str(data.get(text_field) or '').strip()[:max_len])
            update_fields.append(text_field)

    for secret_field in (
        'telegram_bot_token',
        'payme_secret_key',
        'payme_test_key',
        'click_secret_key',
    ):
        clear_flag = f'clear_{secret_field}'
        if data.get(clear_flag):
            setattr(clinic, secret_field, '')
            update_fields.append(secret_field)
        elif secret_field in data:
            raw_secret = str(data.get(secret_field) or '').strip()
            if raw_secret:
                setattr(clinic, secret_field, raw_secret)
                update_fields.append(secret_field)

    if update_fields:
        clinic.save(update_fields=list(dict.fromkeys([*update_fields, 'updated_at'])))

    return Response(_serialize_clinic_integrations(request, clinic))


@api_view(['POST'])
@permission_classes([IsClinicAdminAPI])
def register_clinic_webhook_view(request):
    """Klinikaning white-label Telegram boti uchun webhookni avtomatik ro'yxatdan o'tkazadi."""
    clinic = get_request_clinic(request)
    if not clinic.has_custom_telegram_bot:
        return Response(
            {'error': "Avval klinikaning Telegram bot tokenini saqlang."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    webhook_url = _absolute_https_url(
        request,
        'telegram-webhook-clinic',
        {'clinic_slug': clinic.slug},
    )
    ok = ensure_telegram_webhook(webhook_url, clinic=clinic)
    bot_username = get_bot_username(clinic=clinic)
    if bot_username and bot_username != clinic.telegram_bot_username:
        clinic.telegram_bot_username = bot_username
        clinic.save(update_fields=['telegram_bot_username', 'updated_at'])

    return Response({
        'ok': ok,
        'webhook_url': webhook_url,
        'bot_username': bot_username or clinic.telegram_bot_username,
        'integrations': _serialize_clinic_integrations(request, clinic),
    })


@api_view(['POST'])
@authentication_classes([])
@permission_classes([AllowAny])
def payme_webhook_view(request, clinic_slug=None):
    """Payme Merchant JSON-RPC webhook endpoint (global or per clinic)."""
    if clinic_slug:
        clinic = Clinic.objects.filter(slug=clinic_slug.strip().lower(), is_active=True).first()
        if clinic is None:
            return Response({'error': 'Klinika topilmadi yoki faol emas.'}, status=status.HTTP_404_NOT_FOUND)
    else:
        clinic = get_request_clinic(request)
    payload = handle_payme_webhook_request(request, clinic=clinic)
    return Response(payload, status=status.HTTP_200_OK)


@api_view(['POST'])
@authentication_classes([])
@permission_classes([AllowAny])
def click_webhook_view(request, clinic_slug=None):
    """Click SHOP-API Prepare / Complete webhook endpoint (global or per clinic)."""
    if clinic_slug:
        clinic = Clinic.objects.filter(slug=clinic_slug.strip().lower(), is_active=True).first()
        if clinic is None:
            return Response({'error': 'Klinika topilmadi yoki faol emas.'}, status=status.HTTP_404_NOT_FOUND)
    else:
        clinic = get_request_clinic(request)
    payload = handle_click_webhook_request(request, clinic=clinic)
    return Response(payload, status=status.HTTP_200_OK)


RESERVED_CLINIC_SLUGS = frozenset({
    'admin', 'api', 'billing', 'static', 'media', 'health', 'register', 'webhook',
})
CLINIC_SLUG_RE = re.compile(r'^[a-z0-9]+(?:-[a-z0-9]+)*$')


def _build_subscription_payload(clinic):
    subscription = ClinicSubscription.get_for_clinic(clinic)
    active_doctors = ClinicMember.objects.filter(
        clinic=clinic,
        is_active=True,
        role__in=DOCTOR_ROLES,
    ).count()
    max_doctors = int(subscription.max_doctors or 1)
    invoices = SubscriptionInvoice.objects.filter(clinic=clinic).order_by('-created_at')[:20]
    plans_list = [
        {
            'code': cfg['code'],
            'name': cfg['name'],
            'price_uzs': float(cfg['price_uzs']),
            'max_doctors': cfg['max_doctors'],
            'duration_days': cfg['duration_days'],
            'is_purchasable': cfg['is_purchasable'],
        }
        for cfg in SUBSCRIPTION_PLANS.values()
    ]
    return {
        'clinic': {
            'id': clinic.id,
            'slug': clinic.slug,
            'name': clinic.name,
        },
        'subscription': ClinicSubscriptionSerializer(subscription).data,
        'usage': {
            'active_doctors': active_doctors,
            'max_doctors': max_doctors,
            'remaining_doctor_slots': max(0, max_doctors - active_doctors),
        },
        'plans': plans_list,
        'invoices': SubscriptionInvoiceSerializer(invoices, many=True).data,
        'gateways': {
            'payme_configured': is_platform_payme_configured(),
            'click_configured': is_platform_click_configured(),
        },
    }


@api_view(['GET'])
@permission_classes([IsDentistAPI])
def clinic_subscription_view(request):
    """Klinikaning joriy SaaS obunasi, shifokorlar limiti, tariflar katalogi va to'lovlar tarixi."""
    clinic = get_request_clinic(request)
    return Response(_build_subscription_payload(clinic), status=status.HTTP_200_OK)


@api_view(['POST'])
@permission_classes([IsClinicAdminAPI])
def subscription_checkout_view(request):
    """Tarif tanlab platforma hisobiga Payme/Click obuna hisob-fakturasini yaratish (demo rejimda darhol faollashtirish)."""
    clinic = get_request_clinic(request)
    data = request.data if isinstance(request.data, dict) else {}

    plan_code = str(data.get('plan') or '').strip().upper()
    plan_cfg = get_subscription_plan_config(plan_code)
    if not plan_cfg or not plan_cfg.get('is_purchasable'):
        return Response(
            {'plan': ["Sotib olinadigan tarifni tanlang: SOLO, CLINIC yoki PRO."]},
            status=status.HTTP_400_BAD_REQUEST,
        )

    payment_method = str(data.get('payment_method') or SubscriptionInvoice.PaymentMethod.PAYME).strip().upper()
    if payment_method not in (
        SubscriptionInvoice.PaymentMethod.PAYME,
        SubscriptionInvoice.PaymentMethod.CLICK,
    ):
        return Response(
            {'payment_method': ["To'lov usuli PAYME yoki CLICK bo'lishi kerak."]},
            status=status.HTTP_400_BAD_REQUEST,
        )

    order_id = generate_subscription_order_id(clinic.id)
    amount = plan_cfg['price_uzs']
    period_days = int(plan_cfg['duration_days'])
    gateway_info = build_platform_checkout_info(payment_method, order_id, amount)
    any_live = is_platform_payme_configured() or is_platform_click_configured()
    if not gateway_info['configured'] and any_live and not getattr(settings, 'DEBUG', False):
        return Response(
            {'error': "Ushbu to'lov usuli hozircha faol emas. Payme yoki Click orqali to'lang."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    with transaction.atomic():
        invoice = SubscriptionInvoice.objects.create(
            clinic=clinic,
            plan=plan_code,
            amount=amount,
            period_days=period_days,
            payment_method=payment_method,
            status=SubscriptionInvoice.Status.PENDING,
            order_id=order_id,
            note=f"{plan_cfg['name']} tarifi ({period_days} kun)",
        )
        if not gateway_info['configured']:
            invoice, _, _ = confirm_subscription_invoice_as_paid(
                invoice,
                external_id=f"DEMO-{order_id}",
                transaction_id=f"DEMO-{order_id}",
            )

    payload = _build_subscription_payload(clinic)
    payload.update({
        'order_id': invoice.order_id,
        'status': invoice.status,
        'mode': gateway_info['mode'],
        'configured': gateway_info['configured'],
        'payment_url': gateway_info['payment_url'],
        'invoice': SubscriptionInvoiceSerializer(invoice).data,
    })
    return Response(payload, status=status.HTTP_201_CREATED)


@api_view(['POST'])
@authentication_classes([])
@permission_classes([AllowAny])
def billing_payme_webhook_view(request):
    """Platform SaaS obuna Payme Merchant JSON-RPC webhook."""
    payload = handle_billing_payme_webhook_request(request)
    return Response(payload, status=status.HTTP_200_OK)


@api_view(['POST'])
@authentication_classes([])
@permission_classes([AllowAny])
def billing_click_webhook_view(request):
    """Platform SaaS obuna Click SHOP-API Prepare / Complete webhook."""
    payload = handle_billing_click_webhook_request(request)
    return Response(payload, status=status.HTTP_200_OK)


@api_view(['POST'])
@authentication_classes([])
@permission_classes([AllowAny])
def clinic_register_view(request):
    """Yangi klinika + 14 kunlik TRIAL obuna + birinchi CLINIC_ADMIN yaratish."""
    data = request.data if isinstance(request.data, dict) else {}
    name = str(data.get('name') or data.get('clinic_name') or '').strip()[:150]
    if not name:
        return Response(
            {'name': ["Klinika nomini kiriting."]},
            status=status.HTTP_400_BAD_REQUEST,
        )

    raw_slug = str(data.get('slug') or '').strip().lower()
    explicit_slug = bool(raw_slug)
    if explicit_slug:
        slug = slugify(raw_slug)[:64]
        if not slug or not CLINIC_SLUG_RE.match(slug) or slug in RESERVED_CLINIC_SLUGS:
            return Response(
                {'slug': ["Klinika slug faqat kichik lotin harflari, raqam va chiziqchadan iborat bo'lishi kerak."]},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if Clinic.objects.filter(slug=slug).exists():
            return Response(
                {'slug': ["Ushbu slug allaqachon band. Boshqa nom tanlang."]},
                status=status.HTTP_409_CONFLICT,
            )
    else:
        base_slug = slugify(name)[:52] or 'clinic'
        if base_slug in RESERVED_CLINIC_SLUGS:
            base_slug = f"{base_slug}-dental"
        slug = base_slug
        if Clinic.objects.filter(slug=slug).exists():
            slug = f"{base_slug[:55]}-{secrets.token_hex(3)}"

    phone = str(data.get('phone') or '').strip()[:32]
    address = str(data.get('address') or '').strip()[:255]
    admin_full_name = str(data.get('admin_name') or data.get('doctor_name') or name).strip()[:120]
    admin_specialty = str(data.get('specialty') or 'Stomatolog-terapevt').strip()[:120]
    admin_password = str(data.get('admin_password') or '').strip()
    if admin_password and len(admin_password) < 6:
        return Response(
            {'admin_password': ["Parol kamida 6 ta belgidan iborat bo'lishi kerak."]},
            status=status.HTTP_400_BAD_REQUEST,
        )

    admin_telegram_user_id = None
    raw_tg_id = data.get('admin_telegram_user_id')
    if raw_tg_id in (None, ''):
        raw_tg_id = data.get('telegram_user_id')
    if raw_tg_id not in (None, ''):
        try:
            admin_telegram_user_id = int(str(raw_tg_id).strip())
        except (TypeError, ValueError):
            return Response(
                {'admin_telegram_user_id': ["Telegram user ID butun son bo'lishi kerak."]},
                status=status.HTTP_400_BAD_REQUEST,
            )
    else:
        init_data = (request.headers.get('X-Telegram-Init-Data') or '').strip()
        if init_data:
            try:
                auth_data = parse_verified_web_app_data(init_data)
            except TelegramError:
                auth_data = None
            if auth_data and auth_data.get('user_id') is not None:
                admin_telegram_user_id = auth_data['user_id']

    now = timezone.now()
    trial_cfg = SUBSCRIPTION_PLANS['TRIAL']
    with transaction.atomic():
        clinic = Clinic.objects.create(
            slug=slug,
            name=name,
            phone=phone,
            address=address,
            is_active=True,
        )
        subscription = ClinicSubscription.objects.create(
            clinic=clinic,
            plan=ClinicSubscription.Plan.TRIAL,
            status=ClinicSubscription.Status.ACTIVE,
            max_doctors=trial_cfg['max_doctors'],
            current_period_start=now,
            current_period_end=now + timedelta(days=trial_cfg['duration_days']),
        )
        admin_member = ClinicMember(
            clinic=clinic,
            telegram_user_id=admin_telegram_user_id,
            role=ClinicMember.Role.CLINIC_ADMIN,
            full_name=admin_full_name,
            specialty=admin_specialty,
            phone=phone,
            is_active=True,
        )
        if admin_password:
            admin_member.set_web_password(admin_password)
        admin_member.save()
        ClinicProfile.objects.create(
            clinic=clinic,
            doctor_name=admin_full_name,
            specialty=admin_specialty,
            clinic_name=name,
            phone=phone,
        )
        DentalService.ensure_defaults(clinic=clinic)
        PromoBanner.ensure_defaults(clinic=clinic)
        session, raw_token = StaffAuthSession.issue_for_member(
            admin_member,
            device_name=str(data.get('device_name') or request.headers.get('User-Agent', '')[:120]).strip(),
        )

    shared_bot = get_bot_username(clinic=None)
    admin_summary = ClinicMemberSummarySerializer(admin_member).data
    return Response(
        {
            'token': raw_token,
            'expires_at': session.expires_at,
            'clinic': {
                'id': clinic.id,
                'slug': clinic.slug,
                'name': clinic.name,
                'phone': clinic.phone,
                'address': clinic.address,
            },
            'subscription': ClinicSubscriptionSerializer(subscription).data,
            'staff_role': admin_member.role,
            'member': admin_summary,
            'admin_member': admin_summary,
            'shared_bot_link': (
                f'https://t.me/{shared_bot}?start=clinic_{clinic.slug}'
                if shared_bot
                else ''
            ),
        },
        status=status.HTTP_201_CREATED,
    )


def _serialize_dentist_chat_rows(rows):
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


@api_view(['GET'])
@permission_classes([IsDentistAPI])
def dentist_chat_threads_view(request):
    """Shifokor uchun SQL-agregatsiyalangan tezkor chat suhbatlari ro'yxati."""
    clinic = get_request_clinic(request)
    agg_rows = list(
        ChatMessage.objects.filter(clinic=clinic).values('patient_id')
        .annotate(
            last_id=Max('id'),
            unread_count=Count(
                'id',
                filter=Q(sender_role=ChatMessage.SenderRole.PATIENT, is_read=False),
            ),
        )
        .order_by('-last_id')[:60]
    )
    if not agg_rows:
        return Response({'total_unread': 0, 'threads': [], 'unread_messages': []})

    last_ids = [row['last_id'] for row in agg_rows]
    unread_by_patient = {row['patient_id']: row['unread_count'] for row in agg_rows}
    last_msgs = {
        m.id: m
        for m in ChatMessage.objects.filter(clinic=clinic, id__in=last_ids).select_related('patient')
    }

    threads = []
    total_unread = 0
    for row in agg_rows:
        msg = last_msgs.get(row['last_id'])
        if msg is None:
            continue
        unread_cnt = unread_by_patient.get(row['patient_id'], 0)
        total_unread += unread_cnt
        threads.append({
            'patient_id': msg.patient_id,
            'patient_name': msg.patient.full_name,
            'patient_phone': msg.patient.phone or '',
            'last_message_id': msg.id,
            'last_message_text': msg.text,
            'last_sender_role': msg.sender_role,
            'last_message_at': msg.created_at.isoformat(),
            'unread_count': unread_cnt,
        })

    unread_messages_data = []
    if total_unread > 0:
        unread_qs = (
            ChatMessage.objects.filter(
                clinic=clinic,
                sender_role=ChatMessage.SenderRole.PATIENT,
                is_read=False,
            )
            .select_related('patient')
            .order_by('-id')[:8]
        )
        unread_messages_data = ChatMessageSerializer(unread_qs, many=True).data

    return Response({
        'total_unread': total_unread,
        'threads': threads,
        'unread_messages': unread_messages_data,
    })


@api_view(['GET', 'POST'])
@permission_classes([IsDentistAPI, HasActiveSubscription])
def dentist_chat_messages_view(request):
    """Shifokor uchun minimal-query tezkor real-time chat xabarlari."""
    clinic = get_request_clinic(request)
    if request.method == 'GET':
        patient_id_raw = request.query_params.get('patient_id')
        try:
            patient_id = int(patient_id_raw)
        except (TypeError, ValueError):
            return Response(
                {'error': 'patient_id parametri talab qilinadi.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not Patient.objects.filter(pk=patient_id, clinic=clinic).exists():
            return Response(
                {'error': 'Bemor topilmadi.'},
                status=status.HTTP_404_NOT_FOUND,
            )
        mark_read = str(request.query_params.get('mark_read', '1')).strip().lower() not in ('0', 'false', 'no')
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
                r['sender_role'] == ChatMessage.SenderRole.PATIENT and not r['is_read']
                for r in new_rows
            ):
                ChatMessage.objects.filter(
                    clinic=clinic,
                    patient_id=patient_id,
                    sender_role=ChatMessage.SenderRole.PATIENT,
                    is_read=False,
                ).update(is_read=True)

            read_up_to_id = 0
            if check_read:
                read_up_to_id = (
                    ChatMessage.objects.filter(
                        clinic=clinic,
                        patient_id=patient_id,
                        sender_role=ChatMessage.SenderRole.DENTIST,
                        is_read=True,
                    )
                    .order_by('-id')
                    .values_list('id', flat=True)
                    .first()
                    or 0
                )

            return Response({
                'incremental': True,
                'messages': _serialize_dentist_chat_rows(new_rows),
                'read_up_to_id': read_up_to_id,
            })

        recent_rows = list(
            ChatMessage.objects.filter(clinic=clinic, patient_id=patient_id)
            .order_by('-id')
            .values('id', 'patient_id', 'sender_role', 'text', 'is_read', 'created_at')[:100]
        )
        recent_rows.reverse()
        if mark_read and any(
            r['sender_role'] == ChatMessage.SenderRole.PATIENT and not r['is_read']
            for r in recent_rows
        ):
            ChatMessage.objects.filter(
                clinic=clinic,
                patient_id=patient_id,
                sender_role=ChatMessage.SenderRole.PATIENT,
                is_read=False,
            ).update(is_read=True)

        return Response({
            'incremental': False,
            'messages': _serialize_dentist_chat_rows(recent_rows),
        })

    patient_id_raw = request.data.get('patient_id')
    text = str(request.data.get('text') or '').strip()
    try:
        patient_id = int(patient_id_raw)
    except (TypeError, ValueError):
        return Response(
            {'error': 'patient_id talab qilinadi.'},
            status=status.HTTP_400_BAD_REQUEST,
        )
    if not text:
        return Response(
            {'error': 'Xabar matni bo‘sh bo‘lishi mumkin emas.'},
            status=status.HTTP_400_BAD_REQUEST,
        )
    if not Patient.objects.filter(pk=patient_id, clinic=clinic).exists():
        return Response(
            {'error': 'Bemor topilmadi.'},
            status=status.HTTP_404_NOT_FOUND,
        )
    msg = ChatMessage.objects.create(
        clinic=clinic,
        patient_id=patient_id,
        sender_member=getattr(request, 'clinic_member', None),
        sender_role=ChatMessage.SenderRole.DENTIST,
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
@permission_classes([IsDentistAPI, HasActiveSubscription])
def dentist_chat_mark_read_view(request):
    """Shifokor tomonidan bemorning o'qilmagan xabarlarini o'qilgan deb belgilash."""
    clinic = get_request_clinic(request)
    patient_id = request.data.get('patient_id')
    try:
        patient_id_int = int(patient_id)
    except (TypeError, ValueError):
        return Response(
            {'error': 'patient_id talab qilinadi.'},
            status=status.HTTP_400_BAD_REQUEST,
        )
    if not Patient.objects.filter(pk=patient_id_int, clinic=clinic).exists():
        return Response(
            {'error': 'Bemor topilmadi.'},
            status=status.HTTP_404_NOT_FOUND,
        )
    updated = ChatMessage.objects.filter(
        clinic=clinic,
        patient_id=patient_id_int,
        sender_role=ChatMessage.SenderRole.PATIENT,
        is_read=False,
    ).update(is_read=True)
    return Response({'updated': updated})


def carrier_call_redirect_view(request):
    """Lightweight HTML page that triggers native tel: dialer (works around iOS Telegram WKWebView tel: restriction)."""
    from django.http import HttpResponse
    from django.utils.html import escape

    raw_phone = str(request.GET.get('phone') or '').strip()
    digits = ''.join(ch for ch in raw_phone if ch.isdigit() or ch == '+')
    if digits.count('+') > 1 or (digits.startswith('+') and len(digits) < 7) or (not digits.startswith('+') and len(digits) < 7):
        return HttpResponse('Invalid phone number', status=400, content_type='text/plain')
    if not digits.startswith('+') and digits.startswith('998'):
        digits = f'+{digits}'

    safe_phone = escape(digits)
    html = f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>{safe_phone}</title>
  <meta http-equiv="refresh" content="0;url=tel:{safe_phone}" />
  <style>
    body {{ margin:0; min-height:100dvh; display:flex; align-items:center; justify-content:center; font-family:-apple-system,BlinkMacSystemFont,sans-serif; background:#eefaf8; color:#0b1b24; }}
    .card {{ background:#fff; padding:28px 24px; border-radius:24px; text-align:center; box-shadow:0 12px 32px rgba(13,148,136,0.14); max-width:320px; width:86%; }}
    .num {{ font-size:20px; font-weight:700; margin:0 0 18px; }}
    .btn {{ display:inline-block; width:100%; box-sizing:border-box; padding:14px 20px; border-radius:16px; background:linear-gradient(135deg,#14b8a6,#0d9488,#0891b2); color:#fff; font-weight:700; font-size:16px; text-decoration:none; }}
  </style>
</head>
<body>
  <div class="card">
    <p class="num">{safe_phone}</p>
    <a class="btn" href="tel:{safe_phone}">Call {safe_phone}</a>
  </div>
  <script>window.location.replace("tel:{safe_phone}");</script>
</body>
</html>"""
    return HttpResponse(html, content_type='text/html; charset=utf-8')
