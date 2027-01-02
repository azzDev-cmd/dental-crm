from decimal import Decimal, InvalidOperation
from rest_framework import serializers
from django.db import transaction
from django.db.models import Q
from .models import (
    ClinicMember,
    ClinicSubscription,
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
    FDI_TEETH,
)


def _get_serializer_clinic(serializer):
    request = serializer.context.get('request') if hasattr(serializer, 'context') else None
    if request is not None:
        from .tenancy import get_request_clinic
        return get_request_clinic(request)
    return None


def _format_decimal(value):
    return f"{Decimal(value or 0):.2f}"


def _parse_money_input(raw_value):
    if raw_value is None:
        return None
    raw = str(raw_value).strip().replace(' ', '')
    if not raw:
        return raw_value
    if ',' in raw and '.' not in raw:
        parts = raw.split(',')
        if len(parts) == 2 and len(parts[1]) in (1, 2):
            raw = f"{parts[0]}.{parts[1]}"
        else:
            raw = raw.replace(',', '')
    else:
        raw = raw.replace(',', '')
    try:
        return Decimal(raw)
    except (InvalidOperation, TypeError, ValueError):
        return raw_value


# -------------------------------------------------------------
# CLINIC MEMBERS (MULTI-DOCTOR / STAFF) SERIALIZERS
# -------------------------------------------------------------

DOCTOR_ROLES = (ClinicMember.Role.DENTIST, ClinicMember.Role.CLINIC_ADMIN)


class ClinicMemberSummarySerializer(serializers.ModelSerializer):
    """Qabul va bemor portalida ko'rsatish uchun ixcham shifokor/xodim serializeri."""
    role_display = serializers.CharField(source='get_role_display', read_only=True)
    has_web_password = serializers.BooleanField(read_only=True)

    class Meta:
        model = ClinicMember
        fields = [
            'id',
            'full_name',
            'role',
            'role_display',
            'specialty',
            'avatar_data',
            'work_start_time',
            'work_end_time',
            'break_start_time',
            'break_end_time',
            'working_days',
            'slot_step_minutes',
            'is_active',
            'has_web_password',
        ]


class ClinicMemberSerializer(serializers.ModelSerializer):
    """Klinika xodimlari CRUD serializeri (tarif limiti va shaxsiy ish jadvali bilan)."""
    role_display = serializers.CharField(source='get_role_display', read_only=True)
    web_password = serializers.CharField(
        write_only=True,
        required=False,
        allow_blank=True,
        min_length=6,
    )
    has_web_password = serializers.BooleanField(read_only=True)

    class Meta:
        model = ClinicMember
        fields = [
            'id',
            'full_name',
            'role',
            'role_display',
            'specialty',
            'phone',
            'telegram_user_id',
            'avatar_data',
            'commission_percent',
            'work_start_time',
            'work_end_time',
            'break_start_time',
            'break_end_time',
            'working_days',
            'slot_step_minutes',
            'is_active',
            'web_password',
            'has_web_password',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'role_display', 'has_web_password', 'created_at', 'updated_at']

    def to_internal_value(self, data):
        if isinstance(data, dict):
            normalized = data.copy()
            if 'telegram_user_id' in normalized and normalized.get('telegram_user_id') in ('', None):
                normalized['telegram_user_id'] = None
            if 'commission_percent' in normalized and normalized.get('commission_percent') in ('', None):
                normalized['commission_percent'] = Decimal('0.00')
            if 'web_password' in normalized and not str(normalized.get('web_password') or '').strip():
                normalized.pop('web_password', None)
            data = normalized
        return super().to_internal_value(data)

    def create(self, validated_data):
        raw_password = validated_data.pop('web_password', None)
        instance = super().create(validated_data)
        if raw_password:
            instance.set_web_password(raw_password)
            instance.save(update_fields=['web_password_hash', 'updated_at'])
        return instance

    def update(self, instance, validated_data):
        raw_password = validated_data.pop('web_password', None)
        instance = super().update(instance, validated_data)
        if raw_password:
            instance.set_web_password(raw_password)
            instance.save(update_fields=['web_password_hash', 'updated_at'])
        return instance

    def validate_full_name(self, value):
        cleaned = str(value or '').strip()
        if not cleaned:
            raise serializers.ValidationError("Xodim ismini kiriting.")
        return cleaned

    def validate_commission_percent(self, value):
        if value is None:
            return Decimal('0.00')
        if value < Decimal('0.00') or value > Decimal('100.00'):
            raise serializers.ValidationError("Ulush foizi 0 dan 100 gacha bo'lishi kerak.")
        return value

    def validate_work_start_time(self, value):
        return ClinicProfileSerializer._parse_hhmm(value, "Ish boshlanish vaqti", allow_blank=False)

    def validate_work_end_time(self, value):
        return ClinicProfileSerializer._parse_hhmm(value, "Ish tugash vaqti", allow_blank=False)

    def validate_break_start_time(self, value):
        return ClinicProfileSerializer._parse_hhmm(value, "Tanaffus boshlanishi", allow_blank=True)

    def validate_break_end_time(self, value):
        return ClinicProfileSerializer._parse_hhmm(value, "Tanaffus tugashi", allow_blank=True)

    def validate_working_days(self, value):
        if not isinstance(value, list):
            raise serializers.ValidationError("Ish kunlari ro'yxat ko'rinishida bo'lishi kerak.")
        cleaned = []
        for item in value:
            try:
                day_num = int(item)
            except (TypeError, ValueError):
                continue
            if 0 <= day_num <= 6 and day_num not in cleaned:
                cleaned.append(day_num)
        cleaned.sort()
        return cleaned

    def validate_slot_step_minutes(self, value):
        if value not in (15, 30, 45, 60):
            raise serializers.ValidationError("Vaqt oralig'i 15, 30, 45 yoki 60 daqiqa bo'lishi kerak.")
        return value

    def validate_phone(self, value):
        cleaned = str(value or '').strip()
        if not cleaned:
            return ''
        from .portal_views import normalize_uz_phone
        normalized = normalize_uz_phone(cleaned)
        phone_val = normalized or cleaned[:32]
        clinic = _get_serializer_clinic(self)
        if clinic is not None:
            digits = ''.join(ch for ch in phone_val if ch.isdigit())
            tail9 = digits[-9:] if len(digits) >= 9 else ''
            qs = ClinicMember.objects.filter(clinic=clinic, is_active=True).exclude(phone='')
            if self.instance is not None:
                qs = qs.exclude(pk=self.instance.pk)
            for other in qs.only('id', 'phone'):
                other_norm = normalize_uz_phone(other.phone)
                other_digits = ''.join(ch for ch in str(other.phone or '') if ch.isdigit())
                if (
                    other.phone == phone_val
                    or (normalized and other_norm == normalized)
                    or (tail9 and other_digits.endswith(tail9))
                ):
                    raise serializers.ValidationError(
                        "Ushbu telefon raqami bu klinikada boshqa faol xodimga biriktirilgan."
                    )
        return phone_val

    def validate_telegram_user_id(self, value):
        if value is None:
            return None
        clinic = _get_serializer_clinic(self)
        if clinic is not None:
            qs = ClinicMember.objects.filter(clinic=clinic, telegram_user_id=value)
            if self.instance is not None:
                qs = qs.exclude(pk=self.instance.pk)
            if qs.exists():
                raise serializers.ValidationError("Ushbu Telegram ID bu klinikada boshqa xodimga biriktirilgan.")
        return value

    def validate(self, attrs):
        attrs = super().validate(attrs)
        instance = getattr(self, 'instance', None)
        clinic = _get_serializer_clinic(self) or (instance.clinic if instance else None)

        work_start = attrs.get('work_start_time', getattr(instance, 'work_start_time', '09:00'))
        work_end = attrs.get('work_end_time', getattr(instance, 'work_end_time', '19:00'))
        break_start = attrs.get('break_start_time', getattr(instance, 'break_start_time', '13:00'))
        break_end = attrs.get('break_end_time', getattr(instance, 'break_end_time', '14:00'))

        if work_start >= work_end:
            raise serializers.ValidationError({
                'work_end_time': "Ish tugash vaqti boshlanish vaqtidan kechroq bo'lishi kerak.",
            })
        if bool(break_start) != bool(break_end):
            raise serializers.ValidationError({
                'break_end_time': "Tanaffusning ham boshlanish, ham tugash vaqtini kiriting (yoki ikkalasini bo'sh qoldiring).",
            })
        if break_start and break_end:
            if break_start >= break_end:
                raise serializers.ValidationError({
                    'break_end_time': "Tanaffus tugash vaqti boshlanishidan kechroq bo'lishi kerak.",
                })
            if break_start < work_start or break_end > work_end:
                raise serializers.ValidationError({
                    'break_start_time': "Tanaffus ish vaqti oralig'ida bo'lishi kerak.",
                })

        role = attrs.get('role', getattr(instance, 'role', ClinicMember.Role.DENTIST))
        is_active = attrs.get('is_active', getattr(instance, 'is_active', True))
        if clinic is not None and is_active and role in DOCTOR_ROLES:
            was_active_doctor = bool(
                instance is not None and instance.is_active and instance.role in DOCTOR_ROLES
            )
            if not was_active_doctor:
                sub = ClinicSubscription.objects.filter(clinic=clinic).first()
                if sub is not None and sub.max_doctors:
                    active_doctors_qs = ClinicMember.objects.filter(
                        clinic=clinic,
                        is_active=True,
                        role__in=DOCTOR_ROLES,
                    )
                    if instance is not None:
                        active_doctors_qs = active_doctors_qs.exclude(pk=instance.pk)
                    if active_doctors_qs.count() >= sub.max_doctors:
                        raise serializers.ValidationError({
                            'role': f"Tarifingizdagi maksimal shifokorlar limiti ({sub.max_doctors} ta) to'ldi."
                        })
        return attrs


# -------------------------------------------------------------
# TREATMENT & PAYMENT SERIALIZERS
# -------------------------------------------------------------

class TreatmentSerializer(serializers.ModelSerializer):
    """Muolaja (bajarilgan ish) serializeri"""
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    doctor = serializers.PrimaryKeyRelatedField(
        queryset=ClinicMember.objects.all(),
        required=False,
        allow_null=True,
    )
    doctor_name = serializers.SerializerMethodField()
    is_paid = serializers.SerializerMethodField()
    is_completed = serializers.SerializerMethodField()

    def get_doctor_name(self, treatment):
        doctor = getattr(treatment, 'doctor', None)
        return doctor.full_name if doctor is not None else ''

    def get_is_paid(self, treatment):
        if treatment.status == Treatment.Status.CANCELLED:
            return False
        try:
            payment = treatment.payments
            return payment is not None and payment.status == Payment.Status.PAID
        except Payment.DoesNotExist:
            return False

    def get_is_completed(self, treatment):
        return treatment.status == Treatment.Status.COMPLETED

    def to_internal_value(self, data):
        if isinstance(data, dict):
            normalized = data.copy()
            if 'price' not in normalized and 'amount' in normalized:
                normalized['price'] = normalized.pop('amount')
            for money_field in ('price', 'original_price', 'discount_value'):
                if money_field in normalized and normalized.get(money_field) not in (None, ''):
                    normalized[money_field] = _parse_money_input(normalized.get(money_field))
            if 'status' not in normalized and ('is_completed' in normalized or 'completed' in normalized):
                raw_completed = normalized.pop('is_completed', normalized.pop('completed', None))
                is_done = (
                    raw_completed
                    if isinstance(raw_completed, bool)
                    else str(raw_completed).strip().lower() in ('true', '1', 'yes')
                )
                normalized['status'] = (
                    Treatment.Status.COMPLETED if is_done else Treatment.Status.PLANNED
                )
            if 'performed_at' not in normalized and 'completed_at' in normalized:
                normalized['performed_at'] = normalized.pop('completed_at')
            data = normalized
        return super().to_internal_value(data)

    def validate_price(self, value):
        if value is None or value < Decimal('0.00'):
            raise serializers.ValidationError("Xizmat narxi 0 dan kichik bo'lishi mumkin emas.")
        return value

    def validate_original_price(self, value):
        if value is not None and value < Decimal('0.00'):
            raise serializers.ValidationError("Asl narx 0 dan kichik bo'lishi mumkin emas.")
        return value

    def validate_discount_value(self, value):
        if value is not None and value < Decimal('0.00'):
            raise serializers.ValidationError("Chegirma qiymati manfiy bo'lishi mumkin emas.")
        return value

    def validate(self, attrs):
        attrs = super().validate(attrs)
        clinic = _get_serializer_clinic(self)
        appointment = attrs.get('appointment')
        if clinic is not None and appointment is not None and appointment.clinic_id != clinic.id:
            raise serializers.ValidationError({
                'appointment': "Qabul ushbu klinikaga tegishli emas."
            })
        doctor = attrs.get('doctor')
        if doctor is not None:
            if clinic is not None and doctor.clinic_id != clinic.id:
                raise serializers.ValidationError({
                    'doctor': "Shifokor ushbu klinikaga tegishli emas."
                })
            if not doctor.is_active or doctor.role not in DOCTOR_ROLES:
                raise serializers.ValidationError({
                    'doctor': "Faqat faol shifokor yoki klinika adminini biriktirish mumkin."
                })
        discount_type = attrs.get(
            'discount_type',
            self.instance.discount_type if self.instance else Treatment.DiscountType.NONE,
        )
        discount_value = attrs.get(
            'discount_value',
            self.instance.discount_value if self.instance else Decimal('0.00'),
        )
        original_price = attrs.get(
            'original_price',
            self.instance.original_price if self.instance else None,
        )
        if discount_type == Treatment.DiscountType.PERCENT and discount_value is not None:
            if discount_value > Decimal('100.00'):
                raise serializers.ValidationError({
                    'discount_value': "Foizli chegirma 100% dan oshishi mumkin emas."
                })
        elif discount_type == Treatment.DiscountType.AMOUNT and discount_value is not None and original_price is not None:
            if discount_value > original_price:
                raise serializers.ValidationError({
                    'discount_value': "Chegirma summasi asl narxdan oshishi mumkin emas."
                })
        return attrs

    class Meta:
        model = Treatment
        fields = [
            'id',
            'appointment',
            'doctor',
            'doctor_name',
            'tooth_number',
            'procedure_name',
            'price',
            'original_price',
            'discount_type',
            'discount_value',
            'status',
            'status_display',
            'is_completed',
            'is_paid',
            'performed_at',
        ]


class PromoBannerSerializer(serializers.ModelSerializer):
    """Patient Portal aksiya va yangilik bannerlari serializeri"""

    class Meta:
        model = PromoBanner
        fields = [
            'id',
            'badge',
            'title',
            'description',
            'cta_label',
            'theme',
            'action_type',
            'target_service_key',
            'is_active',
            'order',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['created_at', 'updated_at']

    def validate_title(self, value):
        cleaned = str(value or '').strip()
        if not cleaned:
            raise serializers.ValidationError("Banner sarlavhasi bo'sh bo'lishi mumkin emas.")
        return cleaned


class DentalServiceSerializer(serializers.ModelSerializer):
    """Klinika xizmatlari va umumiy narxlar katalogi serializeri"""

    def to_internal_value(self, data):
        if isinstance(data, dict):
            normalized = data.copy()
            if 'price' in normalized and normalized.get('price') not in (None, ''):
                normalized['price'] = _parse_money_input(normalized.get('price'))
            data = normalized
        return super().to_internal_value(data)

    def validate_name(self, value):
        cleaned = str(value or '').strip()
        if not cleaned:
            raise serializers.ValidationError("Xizmat nomini kiriting.")
        return cleaned

    def validate_price(self, value):
        if value is None or value < Decimal('0.00'):
            raise serializers.ValidationError("Xizmat narxi 0 dan kichik bo'lishi mumkin emas.")
        return value

    def validate_key(self, value):
        cleaned = str(value or '').strip()
        if cleaned:
            clinic = _get_serializer_clinic(self)
            if clinic is not None:
                qs = DentalService.objects.filter(clinic=clinic, key=cleaned)
                if self.instance is not None:
                    qs = qs.exclude(pk=self.instance.pk)
                if qs.exists():
                    raise serializers.ValidationError("Ushbu kalitli xizmat bu klinikada allaqachon mavjud.")
        return cleaned

    def validate_duration_minutes(self, value):
        if value is None or value < 15 or value > 240:
            raise serializers.ValidationError("Davomiylik 15 dan 240 daqiqagacha bo'lishi kerak.")
        return value

    class Meta:
        model = DentalService
        fields = [
            'id',
            'key',
            'name',
            'duration_minutes',
            'price',
            'is_active',
            'order',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['created_at', 'updated_at']


class PaymentSerializer(serializers.ModelSerializer):
    """To‘lov serializeri"""
    patient = serializers.PrimaryKeyRelatedField(queryset=Patient.objects.only('id'))
    payment_method_display = serializers.CharField(source='get_payment_method_display', read_only=True)
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    provider = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = Payment
        fields = [
            'id',
            'patient',
            'appointment',
            'treatment',
            'amount_paid',
            'payment_method',
            'payment_method_display',
            'status',
            'status_display',
            'order_id',
            'external_id',
            'transaction_id',
            'provider',
            'payment_date',
            'note',
        ]
        read_only_fields = ['treatment', 'status', 'external_id', 'transaction_id']

    def get_provider(self, obj):
        if obj.payment_method in (Payment.PaymentMethod.PAYME, Payment.PaymentMethod.CLICK):
            return obj.payment_method
        note_lower = (obj.note or '').lower()
        has_payme = 'payme' in note_lower
        has_click = 'click' in note_lower
        if has_payme and not has_click:
            return Payment.PaymentMethod.PAYME
        if has_click and not has_payme:
            return Payment.PaymentMethod.CLICK
        return obj.payment_method or Payment.PaymentMethod.CASH

    def to_internal_value(self, data):
        if isinstance(data, dict):
            normalized = data.copy()
            if 'patient' not in normalized and 'patient_id' in normalized:
                normalized['patient'] = normalized.get('patient_id')
            if 'amount_paid' not in normalized and 'amount' in normalized:
                normalized['amount_paid'] = normalized.get('amount')
            if 'payment_method' not in normalized and 'method' in normalized:
                normalized['payment_method'] = normalized.get('method')
            raw_method = str(normalized.get('payment_method') or '').strip().upper()
            if raw_method in (Payment.PaymentMethod.PAYME, Payment.PaymentMethod.CLICK):
                normalized['payment_method'] = raw_method
                if not str(normalized.get('note') or '').strip():
                    normalized['note'] = (
                        "Payme orqali balans to'ldirish"
                        if raw_method == Payment.PaymentMethod.PAYME
                        else "Click orqali balans to'ldirish"
                    )
            elif normalized.get('payment_method') in (None, ''):
                normalized['payment_method'] = Payment.PaymentMethod.CASH
            if normalized.get('amount_paid') is not None:
                parsed_amount = _parse_money_input(normalized.get('amount_paid'))
                if parsed_amount is not None:
                    normalized['amount_paid'] = parsed_amount
            data = normalized
        return super().to_internal_value(data)

    def validate_amount_paid(self, value):
        if value is None or value <= Decimal('0.00'):
            raise serializers.ValidationError("To'lov summasi 0 dan katta bo'lishi kerak.")
        return value

    def validate(self, attrs):
        attrs = super().validate(attrs)
        clinic = _get_serializer_clinic(self)
        patient = attrs.get('patient', getattr(self.instance, 'patient', None))
        appointment = attrs.get('appointment', getattr(self.instance, 'appointment', None))
        if clinic is not None:
            if patient is not None and patient.clinic_id != clinic.id:
                raise serializers.ValidationError({
                    'patient': "Bemor ushbu klinikaga tegishli emas."
                })
            if appointment is not None and appointment.clinic_id != clinic.id:
                raise serializers.ValidationError({
                    'appointment': "Qabul ushbu klinikaga tegishli emas."
                })
        if patient is not None and appointment is not None and appointment.patient_id != patient.id:
            raise serializers.ValidationError({
                'appointment': "Qabul ushbu bemorga tegishli emas."
            })
        return attrs


# -------------------------------------------------------------
# PATIENT SERIALIZERS
# -------------------------------------------------------------

class PatientSummarySerializer(serializers.ModelSerializer):
    """Qabul ro‘yxati ichida ko‘rsatish uchun soddalashtirilgan bemor ma'lumotlari"""
    telegram_linked = serializers.SerializerMethodField()

    def get_telegram_linked(self, patient):
        return patient.telegram_chat_id is not None

    class Meta:
        model = Patient
        fields = [
            'id',
            'first_name',
            'last_name',
            'full_name',
            'phone',
            'telegram_username',
            'telegram_display_name',
            'telegram_chat_id',
            'telegram_linked',
        ]


class _PatientFinancialsMixin(serializers.ModelSerializer):
    """Bemor moliyaviy yig'indilarini prefetch keshidan N+1 so'rovlarsiz hisoblaydi."""

    def get_total_cost(self, patient):
        prefetched = getattr(patient, '_prefetched_objects_cache', {})
        if 'appointments' in prefetched:
            total = sum(
                (
                    (item.price or Decimal('0.00'))
                    for appointment in patient.appointments.all()
                    if appointment.status != Appointment.Status.CANCELLED
                    for item in appointment.treatments.all()
                    if item.status == Treatment.Status.COMPLETED
                ),
                Decimal('0.00'),
            )
            return _format_decimal(total)
        return _format_decimal(patient.total_cost)

    def _compute_prefetched_totals(self, patient):
        paid_deposits = Decimal('0.00')
        service_charges = Decimal('0.00')
        for payment in patient.payments.all():
            if getattr(payment, 'status', Payment.Status.PAID) != Payment.Status.PAID:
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
        return paid_deposits, paid_deposits - service_charges

    def get_total_paid(self, patient):
        prefetched = getattr(patient, '_prefetched_objects_cache', {})
        if 'payments' in prefetched:
            total_paid, _ = self._compute_prefetched_totals(patient)
            return _format_decimal(total_paid)
        return _format_decimal(patient.total_paid)

    def get_balance_due(self, patient):
        prefetched = getattr(patient, '_prefetched_objects_cache', {})
        if 'payments' in prefetched:
            _, balance_due = self._compute_prefetched_totals(patient)
            return _format_decimal(balance_due)
        return _format_decimal(patient.balance_due)


class PatientListSerializer(_PatientFinancialsMixin):
    """Bemorlar umumiy ro'yxati (katalog) uchun serializer"""
    total_cost = serializers.SerializerMethodField()
    total_paid = serializers.SerializerMethodField()
    balance_due = serializers.SerializerMethodField()
    appointments_count = serializers.SerializerMethodField()
    unpaid_services_count = serializers.IntegerField(read_only=True)
    telegram_linked = serializers.SerializerMethodField()

    def get_telegram_linked(self, patient):
        return patient.telegram_chat_id is not None

    def get_appointments_count(self, patient):
        annotated_count = getattr(patient, 'appointments_count_annotated', None)
        if annotated_count is not None:
            return annotated_count
        prefetched = getattr(patient, '_prefetched_objects_cache', {})
        if 'appointments' in prefetched:
            return len(patient.appointments.all())
        return patient.appointments.count()

    class Meta:
        model = Patient
        fields = [
            'id',
            'first_name',
            'last_name',
            'full_name',
            'phone',
            'telegram_username',
            'telegram_display_name',
            'telegram_chat_id',
            'telegram_linked',
            'birth_date',
            'medical_notes',
            'total_cost',
            'total_paid',
            'balance_due',
            'appointments_count',
            'unpaid_services_count',
            'created_at',
        ]
        extra_kwargs = {
            'phone': {'required': False, 'allow_blank': True, 'allow_null': True},
        }

    def validate(self, attrs):
        attrs = super().validate(attrs)
        raw_phone = attrs.get('phone')
        phone = (raw_phone or '').strip()
        if self.instance is None and not phone:
            raise serializers.ValidationError({'phone': "Telefon raqamini kiriting."})
        if phone:
            clinic = _get_serializer_clinic(self)
            if clinic is not None:
                qs = Patient.objects.filter(clinic=clinic, phone=phone)
                if self.instance is not None:
                    qs = qs.exclude(pk=self.instance.pk)
                if qs.exists():
                    raise serializers.ValidationError({
                        'phone': "Ushbu telefon raqami bu klinikada allaqachon ro'yxatdan o'tgan."
                    })
        return attrs


# -------------------------------------------------------------
# APPOINTMENT SERIALIZERS
# -------------------------------------------------------------

class AppointmentListSerializer(serializers.ModelSerializer):
    """Kalendar va kunlik qabullar ro'yxati uchun serializer"""
    patient = PatientSummarySerializer(read_only=True)
    patient_id = serializers.PrimaryKeyRelatedField(
        queryset=Patient.objects.only('id'),
        source='patient',
        write_only=True
    )
    doctor = ClinicMemberSummarySerializer(read_only=True)
    doctor_id = serializers.PrimaryKeyRelatedField(
        queryset=ClinicMember.objects.all(),
        source='doctor',
        write_only=True,
        required=False,
        allow_null=True,
    )
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    appointment_total = serializers.SerializerMethodField()
    treatments_count = serializers.SerializerMethodField()
    treatments = TreatmentSerializer(many=True, read_only=True)
    is_reminded = serializers.SerializerMethodField()
    reminded_at = serializers.DateTimeField(source='reminder_sent_at', read_only=True)

    def get_is_reminded(self, appointment):
        return appointment.reminder_sent_at is not None

    def get_appointment_total(self, appointment):
        prefetched = getattr(appointment, '_prefetched_objects_cache', {})
        if 'treatments' in prefetched:
            return _format_decimal(
                sum(
                    (
                        (item.price or Decimal('0.00'))
                        for item in appointment.treatments.all()
                        if item.status != Treatment.Status.CANCELLED
                    ),
                    Decimal('0.00'),
                )
            )
        return _format_decimal(appointment.appointment_total)

    def get_treatments_count(self, appointment):
        prefetched = getattr(appointment, '_prefetched_objects_cache', {})
        if 'treatments' in prefetched:
            return len(appointment.treatments.all())
        return appointment.treatments.count()

    def validate(self, attrs):
        attrs = super().validate(attrs)
        clinic = _get_serializer_clinic(self)
        patient = attrs.get('patient')
        if clinic is not None and patient is not None and patient.clinic_id != clinic.id:
            raise serializers.ValidationError({
                'patient_id': "Bemor ushbu klinikaga tegishli emas."
            })
        doctor = attrs.get('doctor')
        if doctor is not None:
            if clinic is not None and doctor.clinic_id != clinic.id:
                raise serializers.ValidationError({
                    'doctor_id': "Shifokor ushbu klinikaga tegishli emas."
                })
            if not doctor.is_active or doctor.role not in DOCTOR_ROLES:
                raise serializers.ValidationError({
                    'doctor_id': "Faqat faol shifokor yoki klinika adminini biriktirish mumkin."
                })
        return attrs

    class Meta:
        model = Appointment
        fields = [
            'id',
            'patient',
            'patient_id',
            'doctor',
            'doctor_id',
            'appointment_time',
            'duration_minutes',
            'status',
            'status_display',
            'complaint_or_note',
            'appointment_total',
            'treatments_count',
            'treatments',
            'reminder_sent_at',
            'reminded_at',
            'is_reminded',
            'created_at',
        ]
        read_only_fields = ['reminder_sent_at', 'reminded_at', 'is_reminded']


class AppointmentDetailSerializer(serializers.ModelSerializer):
    """Bitta qabulning to‘liq tafsilotlari (muolajalar va to‘lovlar bilan)"""
    patient = PatientSummarySerializer(read_only=True)
    patient_id = serializers.PrimaryKeyRelatedField(
        queryset=Patient.objects.all(),
        source='patient',
        write_only=True
    )
    doctor = ClinicMemberSummarySerializer(read_only=True)
    doctor_id = serializers.PrimaryKeyRelatedField(
        queryset=ClinicMember.objects.all(),
        source='doctor',
        write_only=True,
        required=False,
        allow_null=True,
    )
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    treatments = TreatmentSerializer(many=True, read_only=True)
    payments = PaymentSerializer(many=True, read_only=True)
    appointment_total = serializers.SerializerMethodField()
    is_reminded = serializers.SerializerMethodField()
    reminded_at = serializers.DateTimeField(source='reminder_sent_at', read_only=True)

    def get_is_reminded(self, appointment):
        return appointment.reminder_sent_at is not None

    def get_appointment_total(self, appointment):
        prefetched = getattr(appointment, '_prefetched_objects_cache', {})
        if 'treatments' in prefetched:
            return _format_decimal(
                sum(
                    (
                        (item.price or Decimal('0.00'))
                        for item in appointment.treatments.all()
                        if item.status != Treatment.Status.CANCELLED
                    ),
                    Decimal('0.00'),
                )
            )
        return _format_decimal(appointment.appointment_total)
    treatment_id = serializers.IntegerField(write_only=True, required=False)
    procedure_name = serializers.CharField(write_only=True, required=False)
    price = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        min_value=0,
        write_only=True,
        required=False
    )

    class Meta:
        model = Appointment
        fields = [
            'id',
            'patient',
            'patient_id',
            'doctor',
            'doctor_id',
            'appointment_time',
            'duration_minutes',
            'status',
            'status_display',
            'complaint_or_note',
            'treatments',
            'payments',
            'appointment_total',
            'treatment_id',
            'procedure_name',
            'price',
            'reminder_sent_at',
            'reminded_at',
            'is_reminded',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['reminder_sent_at', 'reminded_at', 'is_reminded']

    def validate(self, attrs):
        attrs = super().validate(attrs)
        clinic = _get_serializer_clinic(self)
        patient = attrs.get('patient')
        if clinic is not None and patient is not None and patient.clinic_id != clinic.id:
            raise serializers.ValidationError({
                'patient_id': "Bemor ushbu klinikaga tegishli emas."
            })
        doctor = attrs.get('doctor')
        if doctor is not None:
            if clinic is not None and doctor.clinic_id != clinic.id:
                raise serializers.ValidationError({
                    'doctor_id': "Shifokor ushbu klinikaga tegishli emas."
                })
            if not doctor.is_active or doctor.role not in DOCTOR_ROLES:
                raise serializers.ValidationError({
                    'doctor_id': "Faqat faol shifokor yoki klinika adminini biriktirish mumkin."
                })
        return attrs

    def to_internal_value(self, data):
        if isinstance(data, dict) and 'procedure_name' not in data and 'service_name' in data:
            normalized = data.copy()
            normalized['procedure_name'] = normalized.pop('service_name')
            data = normalized
        return super().to_internal_value(data)

    @transaction.atomic
    def update(self, instance, validated_data):
        previous_appointment_time = instance.appointment_time
        previous_patient_id = instance.patient_id
        previous_doctor_id = instance.doctor_id
        treatment_id = validated_data.pop('treatment_id', None)
        procedure_name = validated_data.pop('procedure_name', None)
        price = validated_data.pop('price', None)
        has_procedure = procedure_name is not None
        has_price = price is not None
        if (
            has_price
            and not has_procedure
            and validated_data.get('status') == Appointment.Status.COMPLETED
        ):
            fallback_name = str(
                validated_data.get('complaint_or_note') or instance.complaint_or_note or ''
            ).strip()
            if fallback_name:
                procedure_name = fallback_name[:255]
                has_procedure = True
        if has_procedure != has_price:
            raise serializers.ValidationError(
                {'procedure_name': 'Xizmat nomi va narxi birgalikda berilishi kerak.'}
            )

        appointment = super().update(instance, validated_data)
        if appointment.doctor_id != previous_doctor_id:
            appointment.treatments.filter(
                Q(doctor_id=previous_doctor_id) | Q(doctor__isnull=True)
            ).update(doctor=appointment.doctor)
        if (
            appointment.reminder_sent_at
            and (
                appointment.appointment_time != previous_appointment_time
                or appointment.patient_id != previous_patient_id
            )
        ):
            appointment.reminder_sent_at = None
            appointment.reminder_sent_to_chat_id = None
            appointment.save(update_fields=['reminder_sent_at', 'reminder_sent_to_chat_id'])

        if has_procedure:
            if treatment_id is not None:
                try:
                    treatment = Treatment.objects.select_for_update().get(
                        pk=treatment_id,
                        appointment=appointment
                    )
                except Treatment.DoesNotExist as error:
                    raise serializers.ValidationError(
                        {'treatment_id': 'Xizmat ushbu qabulga tegishli emas.'}
                    ) from error
            else:
                treatment = appointment.treatments.select_for_update().first()

            if treatment is None:
                Treatment.objects.create(
                    clinic=appointment.clinic,
                    doctor=appointment.doctor,
                    appointment=appointment,
                    procedure_name=procedure_name,
                    price=price,
                    status=(
                        Treatment.Status.COMPLETED
                        if appointment.status == Appointment.Status.COMPLETED
                        else Treatment.Status.PLANNED
                    ),
                )
            elif Payment.objects.filter(treatment=treatment).exists() and (
                treatment.procedure_name != procedure_name or treatment.price != price
            ):
                raise serializers.ValidationError(
                    {'treatment_id': "To'langan xizmatning nomi yoki narxini o'zgartirib bo'lmaydi."}
                )
            else:
                treatment.procedure_name = procedure_name
                treatment.price = price
                treatment.save(update_fields=['procedure_name', 'price'])

        appointment.sync_status_effects(procedure_name=procedure_name, price=price)
        return appointment


class PatientToothSerializer(serializers.ModelSerializer):
    """Odontogramma: bemor tishlari holatini o'qish va yangilash serializeri"""
    status_display = serializers.CharField(source='get_status_display', read_only=True)

    class Meta:
        model = PatientTooth
        fields = [
            'id',
            'tooth_number',
            'status',
            'status_display',
            'note',
            'updated_at',
        ]
        read_only_fields = ['id', 'status_display', 'updated_at']

    def to_internal_value(self, data):
        if isinstance(data, dict):
            normalized = data.copy()
            if 'tooth_number' not in normalized and 'tooth' in normalized:
                normalized['tooth_number'] = normalized.pop('tooth')
            if 'note' not in normalized and 'notes' in normalized:
                normalized['note'] = normalized.pop('notes')
            if normalized.get('status') in (None, ''):
                normalized['status'] = PatientTooth.Status.HEALTHY
            else:
                normalized['status'] = str(normalized['status']).strip().lower()
            if 'note' not in normalized or normalized.get('note') is None:
                normalized['note'] = ''
            else:
                normalized['note'] = str(normalized['note']).strip()[:255]
            data = normalized
        return super().to_internal_value(data)

    def validate_tooth_number(self, value):
        if value not in FDI_TEETH:
            raise serializers.ValidationError("Noto'g'ri FDI tish raqami.")
        return value


class PatientDetailSerializer(_PatientFinancialsMixin):
    """Bemorning to‘liq kartasi: uning barcha tashriflari va to‘lovlari bilan"""
    total_cost = serializers.SerializerMethodField()
    total_paid = serializers.SerializerMethodField()
    balance_due = serializers.SerializerMethodField()
    unpaid_services_count = serializers.SerializerMethodField()
    appointments = AppointmentDetailSerializer(many=True, read_only=True)
    treatments = serializers.SerializerMethodField()
    completed_treatments = serializers.SerializerMethodField()
    payments = PaymentSerializer(many=True, read_only=True)
    teeth = PatientToothSerializer(many=True, read_only=True)
    telegram_linked = serializers.SerializerMethodField()

    def _active_treatments(self, patient):
        prefetched = getattr(patient, '_prefetched_objects_cache', {})
        if 'appointments' in prefetched:
            items = [
                treatment
                for appointment in patient.appointments.all()
                if appointment.status != Appointment.Status.CANCELLED
                for treatment in appointment.treatments.all()
                if treatment.status != Treatment.Status.CANCELLED
            ]
            items.sort(key=lambda item: item.performed_at, reverse=True)
            return items
        return list(
            Treatment.objects.filter(appointment__patient=patient)
            .exclude(status=Treatment.Status.CANCELLED)
            .exclude(appointment__status=Appointment.Status.CANCELLED)
            .select_related('payments')
            .order_by('-performed_at')
        )

    def get_treatments(self, patient):
        return TreatmentSerializer(self._active_treatments(patient), many=True).data

    def get_completed_treatments(self, patient):
        completed = [
            item
            for item in self._active_treatments(patient)
            if item.status == Treatment.Status.COMPLETED
        ]
        return TreatmentSerializer(completed, many=True).data

    def get_telegram_linked(self, patient):
        return patient.telegram_chat_id is not None

    def get_unpaid_services_count(self, patient):
        annotated_count = getattr(patient, 'unpaid_services_count', None)
        if annotated_count is not None:
            return annotated_count
        prefetched = getattr(patient, '_prefetched_objects_cache', {})
        if 'appointments' in prefetched:
            unpaid = 0
            for appointment in patient.appointments.all():
                if appointment.status == Appointment.Status.CANCELLED:
                    continue
                for treatment in appointment.treatments.all():
                    if treatment.status == Treatment.Status.CANCELLED:
                        continue
                    try:
                        payment = treatment.payments
                        has_payment = payment is not None and payment.status == Payment.Status.PAID
                    except Payment.DoesNotExist:
                        has_payment = False
                    if not has_payment:
                        unpaid += 1
            return unpaid
        return Treatment.objects.filter(
            appointment__patient=patient,
        ).filter(
            Q(payments__isnull=True) | ~Q(payments__status=Payment.Status.PAID)
        ).exclude(
            status=Treatment.Status.CANCELLED
        ).exclude(
            appointment__status=Appointment.Status.CANCELLED
        ).count()

    class Meta:
        model = Patient
        fields = [
            'id',
            'first_name',
            'last_name',
            'full_name',
            'phone',
            'telegram_username',
            'telegram_display_name',
            'telegram_chat_id',
            'telegram_linked',
            'birth_date',
            'medical_notes',
            'total_cost',
            'total_paid',
            'balance_due',
            'unpaid_services_count',
            'appointments',
            'treatments',
            'completed_treatments',
            'payments',
            'teeth',
            'created_at',
            'updated_at',
        ]


class ClinicProfileSerializer(serializers.ModelSerializer):
    """Barcha qurilmalar uchun umumiy shifokor/klinika profili serializeri"""
    full_name = serializers.CharField(source='doctor_name', read_only=True)

    class Meta:
        model = ClinicProfile
        fields = [
            'id',
            'doctor_name',
            'full_name',
            'specialty',
            'clinic_name',
            'phone',
            'telegram_username',
            'avatar_data',
            'work_start_time',
            'work_end_time',
            'break_start_time',
            'break_end_time',
            'working_days',
            'slot_step_minutes',
            'updated_at',
        ]
        read_only_fields = ['id', 'full_name', 'updated_at']

    @staticmethod
    def _parse_hhmm(raw_value, field_label, allow_blank=False):
        cleaned = str(raw_value or '').strip()
        if not cleaned:
            if allow_blank:
                return ''
            raise serializers.ValidationError(f"{field_label} HH:MM formatida bo'lishi kerak.")
        parts = cleaned.split(':')
        if len(parts) != 2:
            raise serializers.ValidationError(f"{field_label} HH:MM formatida bo'lishi kerak.")
        try:
            hh, mm = int(parts[0]), int(parts[1])
        except ValueError:
            raise serializers.ValidationError(f"{field_label} HH:MM formatida bo'lishi kerak.")
        if hh < 0 or hh > 23 or mm < 0 or mm > 59:
            raise serializers.ValidationError(f"{field_label} noto'g'ri vaqt.")
        return f"{hh:02d}:{mm:02d}"

    def to_internal_value(self, data):
        if isinstance(data, dict):
            normalized = data.copy()
            if 'doctor_name' not in normalized:
                if 'full_name' in normalized:
                    normalized['doctor_name'] = normalized.pop('full_name')
                elif 'name' in normalized:
                    normalized['doctor_name'] = normalized.pop('name')
            if 'clinic_name' not in normalized and 'clinic' in normalized:
                normalized['clinic_name'] = normalized.pop('clinic')
            if 'avatar_data' not in normalized and 'avatar' in normalized:
                normalized['avatar_data'] = normalized.pop('avatar')
            if 'telegram_username' in normalized and normalized['telegram_username'] is not None:
                normalized['telegram_username'] = str(normalized['telegram_username']).strip().lstrip('@')
            data = normalized
        return super().to_internal_value(data)

    def validate_doctor_name(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("Shifokor ismi bo'sh bo'lmasligi kerak.")
        return cleaned

    def validate_clinic_name(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("Klinika nomi bo'sh bo'lmasligi kerak.")
        return cleaned

    def validate_specialty(self, value):
        return value.strip() or 'Stomatolog-terapevt'

    def validate_work_start_time(self, value):
        return self._parse_hhmm(value, "Ish boshlanish vaqti", allow_blank=False)

    def validate_work_end_time(self, value):
        return self._parse_hhmm(value, "Ish tugash vaqti", allow_blank=False)

    def validate_break_start_time(self, value):
        return self._parse_hhmm(value, "Tanaffus boshlanishi", allow_blank=True)

    def validate_break_end_time(self, value):
        return self._parse_hhmm(value, "Tanaffus tugashi", allow_blank=True)

    def validate_working_days(self, value):
        if not isinstance(value, list):
            raise serializers.ValidationError("Ish kunlari ro'yxat ko'rinishida bo'lishi kerak.")
        cleaned = []
        for item in value:
            try:
                day_num = int(item)
            except (TypeError, ValueError):
                continue
            if 0 <= day_num <= 6 and day_num not in cleaned:
                cleaned.append(day_num)
        cleaned.sort()
        return cleaned

    def validate_slot_step_minutes(self, value):
        if value not in (15, 30, 45, 60):
            raise serializers.ValidationError("Vaqt oralig'i 15, 30, 45 yoki 60 daqiqa bo'lishi kerak.")
        return value

    def validate(self, attrs):
        instance = getattr(self, 'instance', None)
        work_start = attrs.get('work_start_time', getattr(instance, 'work_start_time', '09:00'))
        work_end = attrs.get('work_end_time', getattr(instance, 'work_end_time', '19:00'))
        break_start = attrs.get('break_start_time', getattr(instance, 'break_start_time', '13:00'))
        break_end = attrs.get('break_end_time', getattr(instance, 'break_end_time', '14:00'))

        if work_start >= work_end:
            raise serializers.ValidationError({
                'work_end_time': "Ish tugash vaqti boshlanish vaqtidan kechroq bo'lishi kerak.",
            })
        if bool(break_start) != bool(break_end):
            raise serializers.ValidationError({
                'break_end_time': "Tanaffusning ham boshlanish, ham tugash vaqtini kiriting (yoki ikkalasini bo'sh qoldiring).",
            })
        if break_start and break_end:
            if break_start >= break_end:
                raise serializers.ValidationError({
                    'break_end_time': "Tanaffus tugash vaqti boshlanishidan kechroq bo'lishi kerak.",
                })
            if break_start < work_start or break_end > work_end:
                raise serializers.ValidationError({
                    'break_start_time': "Tanaffus ish vaqti oralig'ida bo'lishi kerak.",
                })
        return attrs


class ChatMessageSerializer(serializers.ModelSerializer):
    """Bemor va shifokor chat xabari serializeri."""
    patient_name = serializers.CharField(source='patient.full_name', read_only=True)

    class Meta:
        model = ChatMessage
        fields = [
            'id',
            'patient',
            'patient_name',
            'sender_role',
            'text',
            'is_read',
            'created_at',
        ]
        read_only_fields = ['id', 'patient', 'patient_name', 'sender_role', 'is_read', 'created_at']


class ClinicSubscriptionSerializer(serializers.ModelSerializer):
    """Klinika SaaS obuna holati serializeri."""
    plan_display = serializers.CharField(source='get_plan_display', read_only=True)
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    is_active_now = serializers.BooleanField(read_only=True)
    days_remaining = serializers.IntegerField(read_only=True, allow_null=True)

    class Meta:
        model = ClinicSubscription
        fields = [
            'plan',
            'plan_display',
            'status',
            'status_display',
            'max_doctors',
            'current_period_start',
            'current_period_end',
            'auto_renew',
            'is_active_now',
            'days_remaining',
        ]


class SubscriptionInvoiceSerializer(serializers.ModelSerializer):
    """Klinikaning platformaga to'laydigan obuna hisob-fakturasi serializeri."""
    plan_display = serializers.CharField(source='get_plan_display', read_only=True)
    payment_method_display = serializers.CharField(source='get_payment_method_display', read_only=True)
    status_display = serializers.CharField(source='get_status_display', read_only=True)

    class Meta:
        model = SubscriptionInvoice
        fields = [
            'id',
            'plan',
            'plan_display',
            'amount',
            'period_days',
            'payment_method',
            'payment_method_display',
            'status',
            'status_display',
            'order_id',
            'external_id',
            'transaction_id',
            'paid_at',
            'note',
            'created_at',
        ]
