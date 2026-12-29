from decimal import Decimal
from django.db import models
from django.utils import timezone
from django.core.validators import MinValueValidator, MaxValueValidator


class Patient(models.Model):
    """
    Bemor modeli: Klinika bemorlari haqidagi umumiy va tibbiy ma'lumotlar.
    """
    class OnboardingStep(models.TextChoices):
        NONE = '', 'Yakunlangan'
        AWAITING_LANGUAGE = 'AWAITING_LANGUAGE', 'Til tanlash kutilmoqda'
        AWAITING_FULL_NAME = 'AWAITING_FULL_NAME', 'Ism-familiya kutilmoqda'
        AWAITING_PHONE = 'AWAITING_PHONE', 'Telefon kutilmoqda'
        AWAITING_BIRTH_DATE = 'AWAITING_BIRTH_DATE', "Tug'ilgan sana kutilmoqda"

    class LanguageChoices(models.TextChoices):
        UZ = 'uz', "O'zbekcha"
        RU = 'ru', 'Русский'
        EN = 'en', 'English'

    first_name = models.CharField(max_length=100, verbose_name="Ism")
    last_name = models.CharField(max_length=100, blank=True, verbose_name="Familiya")
    phone = models.CharField(
        max_length=20,
        unique=True,
        null=True,
        blank=True,
        db_index=True,
        verbose_name="Telefon raqami",
        help_text="Masalan: +998901234567"
    )
    telegram_username = models.CharField(max_length=64, blank=True, null=True, verbose_name="Telegram username")
    telegram_display_name = models.CharField(max_length=128, blank=True, default='', verbose_name="Telegram profil nomi")
    telegram_chat_id = models.BigIntegerField(
        blank=True,
        null=True,
        unique=True,
        editable=False,
        verbose_name="Telegram chat ID"
    )
    telegram_link_token = models.CharField(
        max_length=64,
        blank=True,
        null=True,
        unique=True,
        editable=False,
        verbose_name="Telegram bog'lash tokeni"
    )
    telegram_link_expires_at = models.DateTimeField(
        blank=True,
        null=True,
        editable=False,
        verbose_name="Telegram bog'lash muddati"
    )
    telegram_onboarding_step = models.CharField(
        max_length=32,
        choices=OnboardingStep.choices,
        blank=True,
        default=OnboardingStep.NONE,
        editable=False,
        verbose_name="Telegram ro'yxatdan o'tish bosqichi"
    )
    preferred_language = models.CharField(
        max_length=8,
        choices=LanguageChoices.choices,
        blank=True,
        default='',
        verbose_name="Tanlangan til"
    )
    birth_date = models.DateField(null=True, blank=True, verbose_name="Tug‘ilgan sana")
    medical_notes = models.TextField(
        blank=True,
        verbose_name="Tibbiy tarix / Eslatmalar",
        help_text="Allergiyalar, surunkali kasalliklar, dori ta'siri yoki shifokor maxsus eslatmalari"
    )
    created_at = models.DateTimeField(auto_now_add=True, verbose_name="Ro‘yxatga olingan vaqt")
    updated_at = models.DateTimeField(auto_now=True, verbose_name="O‘zgartirilgan vaqt")

    class Meta:
        verbose_name = "Bemor"
        verbose_name_plural = "Bemorlar"
        ordering = ['-created_at']

    @property
    def full_name(self):
        return f"{self.first_name} {self.last_name}".strip()
    @property
    def total_cost(self):
        """Bemorga ko‘rsatilgan barcha muolajalar umumiy narxi"""
        from django.db.models import Sum
        total = Treatment.objects.filter(
            appointment__patient=self,
            status=Treatment.Status.COMPLETED
        ).exclude(
            appointment__status=Appointment.Status.CANCELLED
        ).aggregate(total=Sum('price'))['total']
        return total or 0

    @property
    def total_paid(self):
        """Bemor kiritgan tasdiqlangan balans to‘ldirishlar jami."""
        from django.db.models import Sum
        total = self.payments.filter(
            treatment__isnull=True,
            status=Payment.Status.PAID,
        ).aggregate(total=Sum('amount_paid'))['total']
        return total or 0

    @property
    def balance_due(self):
        """Musbat qiymat kredit, manfiy qiymat xizmatlar uchun qarzdorlik."""
        from django.db.models import Sum
        service_charges = self.payments.filter(
            treatment__isnull=False,
            status=Payment.Status.PAID,
        ).exclude(
            treatment__status=Treatment.Status.CANCELLED
        ).exclude(
            treatment__appointment__status=Appointment.Status.CANCELLED
        ).aggregate(total=Sum('amount_paid'))['total'] or 0
        return self.total_paid - service_charges

    def __str__(self):
        return f"{self.full_name} ({self.phone or 'Telegram'})"


class Appointment(models.Model):
    """
    Qabul modeli: Shifokor va bemor o‘rtasidagi uchrashuv/qabul vaqti.
    """
    class Status(models.TextChoices):
        PENDING = 'PENDING', 'Kutilmoqda'
        CONFIRMED = 'CONFIRMED', 'Tasdiqlangan'
        COMPLETED = 'COMPLETED', 'Yakunlangan'
        CANCELLED = 'CANCELLED', 'Bekor qilingan'

    patient = models.ForeignKey(
        Patient,
        on_delete=models.CASCADE,
        related_name='appointments',
        verbose_name="Bemor"
    )
    appointment_time = models.DateTimeField(
        db_index=True,
        verbose_name="Qabul vaqti"
    )
    duration_minutes = models.PositiveSmallIntegerField(
        default=30,
        validators=[MinValueValidator(15), MaxValueValidator(240)],
        verbose_name="Davomiyligi (daqiqa)"
    )
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.PENDING,
        db_index=True,
        verbose_name="Qabul holati"
    )
    complaint_or_note = models.TextField(
        blank=True,
        verbose_name="Shikoyat yoki qabul sababi",
        help_text="Masalan: Tish og‘rig‘i, rejaviy tekshiruv, breket almashtirish"
    )
    reminder_sent_at = models.DateTimeField(
        blank=True,
        null=True,
        editable=False,
        verbose_name="Eslatma yuborilgan vaqt"
    )
    reminder_sent_to_chat_id = models.BigIntegerField(
        blank=True,
        null=True,
        editable=False,
        verbose_name="Eslatma yuborilgan Telegram chat ID"
    )
    created_at = models.DateTimeField(auto_now_add=True, verbose_name="Yaratilgan vaqt")
    updated_at = models.DateTimeField(auto_now=True, verbose_name="O‘zgartirilgan vaqt")

    class Meta:
        verbose_name = "Qabul"
        verbose_name_plural = "Qabullar"
        ordering = ['appointment_time']

    @property
    def appointment_total(self):
        """Ushbu qabuldagi bekor qilinmagan muolajalar summasi"""
        from django.db.models import Sum
        total = self.treatments.exclude(
            status=Treatment.Status.CANCELLED
        ).aggregate(total=Sum('price'))['total']
        return total or 0

    def sync_status_effects(self, procedure_name=None, price=None):
        """Qabul holatiga mos ravishda bog'langan muolajalar va to'lovlarni sinxronlaydi."""
        now = timezone.now()
        if self.status == self.Status.COMPLETED:
            updated_count = self.treatments.exclude(
                status__in=[Treatment.Status.COMPLETED, Treatment.Status.CANCELLED]
            ).update(
                status=Treatment.Status.COMPLETED,
                performed_at=now,
            )
            if updated_count == 0 and not self.treatments.exists():
                candidate_name = str(procedure_name or self.complaint_or_note or '').strip()
                final_name = (candidate_name or 'Ko‘rik')[:255]
                try:
                    parsed_price = Decimal(str(price)) if price not in (None, '') else Decimal('0.00')
                    if parsed_price < 0:
                        parsed_price = Decimal('0.00')
                except Exception:
                    parsed_price = Decimal('0.00')
                if not Treatment.objects.filter(appointment=self).exists():
                    Treatment.objects.create(
                        appointment=self,
                        procedure_name=final_name,
                        price=parsed_price,
                        status=Treatment.Status.COMPLETED,
                        performed_at=now,
                    )
        elif self.status == self.Status.CANCELLED:
            self.treatments.exclude(status=Treatment.Status.CANCELLED).update(
                status=Treatment.Status.CANCELLED
            )
            Payment.objects.filter(treatment__appointment=self).delete()

    def __str__(self):
        local_dt = timezone.localtime(self.appointment_time)
        return f"{self.patient.full_name} - {local_dt.strftime('%d.%m.%Y %H:%M')} [{self.get_status_display()}]"


class Treatment(models.Model):
    """
    Bajarilgan ish / Muolaja modeli: Qabul davomida qilingan stomatologik amaliyotlar.
    """
    class Status(models.TextChoices):
        PLANNED = 'PLANNED', 'Rejalashtirilgan'
        COMPLETED = 'COMPLETED', 'Bajarilgan'
        CANCELLED = 'CANCELLED', 'Bekor qilingan'

    class DiscountType(models.TextChoices):
        NONE = 'NONE', 'Chegirmasiz'
        PERCENT = 'PERCENT', 'Foiz (%)'
        AMOUNT = 'AMOUNT', "Summa (so'm)"

    appointment = models.ForeignKey(
        Appointment,
        on_delete=models.CASCADE,
        related_name='treatments',
        verbose_name="Tegishli qabul"
    )
    tooth_number = models.PositiveSmallIntegerField(
        null=True,
        blank=True,
        validators=[MinValueValidator(11), MaxValueValidator(85)],
        verbose_name="Tish raqami (FDI)",
        help_text="Xalqaro FDI standarti (masalan: 11-48 katta yoshlilar, 51-85 sut tishlari)"
    )
    procedure_name = models.CharField(
        max_length=255,
        verbose_name="Muolaja nomi",
        help_text="Masalan: Tish plombalash (nurlar yordamida), Kanal davolash, Tish toshini tozalash"
    )
    price = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        default=0.00,
        validators=[MinValueValidator(0)],
        verbose_name="Narxi (so‘m)"
    )
    original_price = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        null=True,
        blank=True,
        validators=[MinValueValidator(0)],
        verbose_name="Asl narxi (so‘m)"
    )
    discount_type = models.CharField(
        max_length=16,
        choices=DiscountType.choices,
        default=DiscountType.NONE,
        verbose_name="Chegirma turi"
    )
    discount_value = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        default=0.00,
        validators=[MinValueValidator(0)],
        verbose_name="Chegirma qiymati"
    )
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.COMPLETED,
        db_index=True,
        verbose_name="Muolaja holati"
    )
    performed_at = models.DateTimeField(
        default=timezone.now,
        verbose_name="Bajarilgan vaqt"
    )

    class Meta:
        verbose_name = "Muolaja"
        verbose_name_plural = "Muolajalar"
        ordering = ['-performed_at']

    def sync_appointment_completion(self):
        """Barcha faol muolajalar tugagan bo'lsa, tegishli qabulni COMPLETED holatiga o'tkazadi."""
        if self.status != self.Status.COMPLETED:
            return

        appointment = getattr(self, 'appointment', None)
        if appointment is not None:
            if appointment.status not in (
                Appointment.Status.COMPLETED,
                Appointment.Status.CANCELLED,
            ):
                has_unfinished = appointment.treatments.exclude(
                    status__in=[self.Status.COMPLETED, self.Status.CANCELLED]
                ).exists()
                if not has_unfinished:
                    appointment.status = Appointment.Status.COMPLETED
                    appointment.save(update_fields=['status', 'updated_at'])
            return

        fallback_patient = getattr(self, 'patient', None)
        if fallback_patient is not None and self.procedure_name:
            from django.db.models import Q
            matched_appointment = Appointment.objects.filter(
                patient=fallback_patient,
                status__in=[Appointment.Status.PENDING, Appointment.Status.CONFIRMED],
            ).filter(
                Q(treatments__procedure_name__iexact=self.procedure_name)
                | Q(complaint_or_note__icontains=self.procedure_name)
            ).order_by('-appointment_time').first()
            if matched_appointment is not None:
                matched_appointment.status = Appointment.Status.COMPLETED
                matched_appointment.save(update_fields=['status', 'updated_at'])

    def __str__(self):
        tooth_str = f" (#{self.tooth_number}-tish)" if self.tooth_number else ""
        return f"{self.procedure_name}{tooth_str} - {self.price:,.0f} so'm"


class Payment(models.Model):
    """
    To‘lov modeli: Bemor tomonidan amalga oshirilgan to‘lovlar.
    """
    class PaymentMethod(models.TextChoices):
        CASH = 'CASH', 'Naqd'
        CARD = 'CARD', 'Karta'
        CLICK = 'CLICK', 'Click'
        PAYME = 'PAYME', 'Payme'
        ONLINE = 'ONLINE', 'Click / Payme'
        TRANSFER = 'TRANSFER', 'Click / Payme (bank)'

    class Status(models.TextChoices):
        PENDING = 'PENDING', 'Kutilmoqda'
        PAID = 'PAID', "To'langan"
        FAILED = 'FAILED', 'Xatolik'
        CANCELLED = 'CANCELLED', 'Bekor qilingan'

    patient = models.ForeignKey(
        Patient,
        on_delete=models.CASCADE,
        related_name='payments',
        verbose_name="Bemor"
    )
    appointment = models.ForeignKey(
        Appointment,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='payments',
        verbose_name="Tegishli qabul (ixtiyoriy)"
    )
    treatment = models.OneToOneField(
        Treatment,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='payments',
        verbose_name="Tegishli muolaja (ixtiyoriy)"
    )
    amount_paid = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        validators=[MinValueValidator(Decimal('0.01'))],
        verbose_name="To‘langan summa (so‘m)"
    )
    payment_method = models.CharField(
        max_length=20,
        choices=PaymentMethod.choices,
        default=PaymentMethod.CASH,
        verbose_name="To‘lov usuli"
    )
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.PAID,
        db_index=True,
        verbose_name="To‘lov holati"
    )
    order_id = models.CharField(
        max_length=64,
        unique=True,
        null=True,
        blank=True,
        db_index=True,
        verbose_name="Buyurtma ID (Order ID)"
    )
    external_id = models.CharField(
        max_length=128,
        null=True,
        blank=True,
        db_index=True,
        verbose_name="Tashqi to‘lov ID (External ID)"
    )
    transaction_id = models.CharField(
        max_length=128,
        null=True,
        blank=True,
        db_index=True,
        verbose_name="Tranzaksiya ID"
    )
    cancelled_at = models.DateTimeField(
        null=True,
        blank=True,
        verbose_name="Bekor qilingan vaqt"
    )
    cancel_reason = models.IntegerField(
        null=True,
        blank=True,
        verbose_name="Bekor qilish sababi kodi"
    )
    was_paid_before_cancel = models.BooleanField(
        default=False,
        verbose_name="Bekor qilinishidan oldin to‘langan edi"
    )
    payment_date = models.DateTimeField(
        default=timezone.now,
        verbose_name="To‘lov vaqti"
    )
    note = models.CharField(
        max_length=255,
        blank=True,
        verbose_name="Izoh"
    )

    class Meta:
        verbose_name = "To‘lov"
        verbose_name_plural = "To‘lovlar"
        ordering = ['-payment_date']

    def __str__(self):
        return f"{self.patient.full_name} - {self.amount_paid:,.0f} so'm ({self.get_payment_method_display()})"


def default_working_days():
    return [0, 1, 2, 3, 4, 5]


class ClinicProfile(models.Model):
    """
    Shifokor va klinika profili: barcha qurilmalar uchun umumiy yagona profil sozlamalari.
    """
    doctor_name = models.CharField(
        max_length=120,
        default='Dr. Azizbek',
        verbose_name="Shifokor ismi",
    )
    specialty = models.CharField(
        max_length=120,
        default='Stomatolog-terapevt',
        verbose_name="Mutaxassislik",
    )
    clinic_name = models.CharField(
        max_length=150,
        default='Dental CRM',
        verbose_name="Klinika nomi",
    )
    phone = models.CharField(
        max_length=32,
        blank=True,
        verbose_name="Telefon raqami",
    )
    telegram_username = models.CharField(
        max_length=64,
        blank=True,
        verbose_name="Telegram username",
    )
    avatar_data = models.TextField(
        blank=True,
        verbose_name="Profil rasmi",
    )
    work_start_time = models.CharField(
        max_length=5,
        default='09:00',
        verbose_name="Ish boshlanish vaqti",
    )
    work_end_time = models.CharField(
        max_length=5,
        default='19:00',
        verbose_name="Ish tugash vaqti",
    )
    break_start_time = models.CharField(
        max_length=5,
        default='13:00',
        blank=True,
        verbose_name="Tanaffus boshlanishi",
    )
    break_end_time = models.CharField(
        max_length=5,
        default='14:00',
        blank=True,
        verbose_name="Tanaffus tugashi",
    )
    working_days = models.JSONField(
        default=default_working_days,
        verbose_name="Ish kunlari (0=Du ... 6=Ya)",
    )
    slot_step_minutes = models.PositiveSmallIntegerField(
        default=30,
        verbose_name="Vaqt oralig'i (daqiqa)",
    )
    updated_at = models.DateTimeField(auto_now=True, verbose_name="O‘zgartirilgan vaqt")

    class Meta:
        verbose_name = "Klinika profili"
        verbose_name_plural = "Klinika profili"

    @classmethod
    def get_solo(cls):
        profile, _ = cls.objects.get_or_create(pk=1)
        return profile

    def __str__(self):
        return f"{self.doctor_name} — {self.clinic_name}"


FDI_TEETH = (
    18, 17, 16, 15, 14, 13, 12, 11,
    21, 22, 23, 24, 25, 26, 27, 28,
    48, 47, 46, 45, 44, 43, 42, 41,
    31, 32, 33, 34, 35, 36, 37, 38,
)


class PatientTooth(models.Model):
    """
    Odontogramma: bemorning 32 ta tishi bo'yicha FDI holat xaritasi.
    """
    class Status(models.TextChoices):
        HEALTHY = 'healthy', "Sog'lom"
        CARIES = 'caries', 'Karies'
        FILLING = 'filling', 'Plomba'
        EXTRACTED = 'extracted', 'Olingan'
        IMPLANT = 'implant', 'Implant'
        CROWN = 'crown', 'Koronka'

    patient = models.ForeignKey(
        Patient,
        on_delete=models.CASCADE,
        related_name='teeth',
        verbose_name="Bemor",
    )
    tooth_number = models.PositiveSmallIntegerField(
        db_index=True,
        verbose_name="Tish raqami (FDI)",
    )
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.HEALTHY,
        verbose_name="Holati",
    )
    note = models.CharField(
        max_length=255,
        blank=True,
        verbose_name="Izoh",
    )
    updated_at = models.DateTimeField(auto_now=True, verbose_name="O‘zgartirilgan vaqt")

    class Meta:
        verbose_name = "Bemor tishi"
        verbose_name_plural = "Bemor tishlari"
        ordering = ['tooth_number']
        constraints = [
            models.UniqueConstraint(
                fields=['patient', 'tooth_number'],
                name='unique_patient_tooth',
            ),
        ]

    def __str__(self):
        return f"{self.patient.full_name} — #{self.tooth_number}: {self.get_status_display()}"


DEFAULT_DENTAL_SERVICES = (
    {'key': 'checkup', 'name': 'Ko‘rik', 'duration_minutes': 30, 'price': Decimal('100000.00'), 'order': 1},
    {'key': 'cleaning', 'name': 'Tish tozalash', 'duration_minutes': 30, 'price': Decimal('300000.00'), 'order': 2},
    {'key': 'filling', 'name': 'Plomba', 'duration_minutes': 45, 'price': Decimal('400000.00'), 'order': 3},
    {'key': 'extraction', 'name': 'Tish olish', 'duration_minutes': 30, 'price': Decimal('350000.00'), 'order': 4},
    {'key': 'implant', 'name': 'Implant', 'duration_minutes': 60, 'price': Decimal('3500000.00'), 'order': 5},
)


class DentalService(models.Model):
    """
    Klinika xizmatlari katalogi: Dentist CRM va Patient Portal uchun yagona dinamik narxlar ro'yxati.
    """
    key = models.SlugField(
        max_length=64,
        unique=True,
        blank=True,
        verbose_name="Kalit",
    )
    name = models.CharField(
        max_length=150,
        verbose_name="Xizmat nomi",
    )
    duration_minutes = models.PositiveSmallIntegerField(
        default=30,
        validators=[MinValueValidator(15), MaxValueValidator(240)],
        verbose_name="Davomiyligi (daqiqa)",
    )
    price = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        default=0.00,
        validators=[MinValueValidator(0)],
        verbose_name="Narxi (so‘m)",
    )
    is_active = models.BooleanField(
        default=True,
        db_index=True,
        verbose_name="Faol",
    )
    order = models.PositiveIntegerField(
        default=0,
        db_index=True,
        verbose_name="Tartib",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Xizmat (Narxlar katalogi)"
        verbose_name_plural = "Xizmatlar (Narxlar katalogi)"
        ordering = ['order', 'id']

    def save(self, *args, **kwargs):
        if not self.key:
            import uuid
            from django.utils.text import slugify
            base_slug = slugify(self.name or '')[:48] or 'service'
            candidate = base_slug
            if DentalService.objects.filter(key=candidate).exclude(pk=self.pk).exists():
                candidate = f"{base_slug[:40]}-{uuid.uuid4().hex[:6]}"
            self.key = candidate
        super().save(*args, **kwargs)

    @classmethod
    def ensure_defaults(cls):
        if cls.objects.exists():
            return
        for item in DEFAULT_DENTAL_SERVICES:
            cls.objects.get_or_create(
                key=item['key'],
                defaults={
                    'name': item['name'],
                    'duration_minutes': item['duration_minutes'],
                    'price': item['price'],
                    'is_active': True,
                    'order': item['order'],
                },
            )

    def __str__(self):
        return f"{self.name} — {self.price:,.0f} so'm ({self.duration_minutes} daq)"


DEFAULT_PROMO_BANNERS = [
    {
        'badge': '-20% CHEGIRMA',
        'title': 'Qishki aksiya: Tish tozalash',
        'description': 'Ultratovushli professional tozalashga 20% chegirma amal qiladi',
        'cta_label': 'Tanlash',
        'theme': 'sky',
        'action_type': 'service',
        'target_service_key': 'cleaning',
        'order': 1,
    },
    {
        'badge': 'AKSIYA',
        'title': "Birinchi ko'rik va maslahat",
        'description': 'Onlayn navbatga yoziling va individual davolash rejasini oling',
        'cta_label': 'Yozilish',
        'theme': 'emerald',
        'action_type': 'service',
        'target_service_key': 'checkup',
        'order': 2,
    },
    {
        'badge': 'YANGILIK',
        'title': 'Zamonaviy implantatsiya',
        'description': "Kafolatlangan implantlar va og'riqsiz davolash texnologiyasi",
        'cta_label': "Ko'rish",
        'theme': 'indigo',
        'action_type': 'service',
        'target_service_key': 'implant',
        'order': 3,
    },
    {
        'badge': 'QULAYLIK',
        'title': "Onlayn to'lov va tezkor qabul",
        'description': "Click yoki Payme orqali balansni to'ldirib navbatsiz kiring",
        'cta_label': 'Balansim',
        'theme': 'amber',
        'action_type': 'balance',
        'target_service_key': '',
        'order': 4,
    },
]


class PromoBanner(models.Model):
    """Patient Portal onlayn qabul bo'limidagi dinamik aksiya va yangilik bannerlari."""

    class Theme(models.TextChoices):
        SKY = 'sky', 'Moviy (Sky)'
        EMERALD = 'emerald', 'Yashil (Emerald)'
        INDIGO = 'indigo', 'Binafsha (Indigo)'
        AMBER = 'amber', 'Oltin / To‘q sariq (Amber)'

    class ActionType(models.TextChoices):
        SERVICE = 'service', 'Xizmat tanlash'
        BALANCE = 'balance', 'Balansim bo‘limi'

    badge = models.CharField(max_length=32, default='AKSIYA', verbose_name="Yorliq (Badge)")
    title = models.CharField(max_length=120, verbose_name="Sarlavha")
    description = models.CharField(max_length=240, blank=True, default='', verbose_name="Tavsif")
    cta_label = models.CharField(max_length=32, default='Tanlash', verbose_name="Tugma matni")
    theme = models.CharField(max_length=20, choices=Theme.choices, default=Theme.SKY, verbose_name="Rang mavzusi")
    action_type = models.CharField(
        max_length=20,
        choices=ActionType.choices,
        default=ActionType.SERVICE,
        verbose_name="Bosilgandagi harakat",
    )
    target_service_key = models.CharField(
        max_length=64,
        blank=True,
        default='',
        verbose_name="Bog‘langan xizmat kaliti",
    )
    is_active = models.BooleanField(default=True, db_index=True, verbose_name="Faol")
    order = models.PositiveIntegerField(default=0, db_index=True, verbose_name="Tartib")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Aksiya banneri"
        verbose_name_plural = "Aksiya bannerlari"
        ordering = ['order', 'id']

    @classmethod
    def ensure_defaults(cls):
        if cls.objects.exists():
            return
        for item in DEFAULT_PROMO_BANNERS:
            cls.objects.create(**item, is_active=True)

    def __str__(self):
        return f"[{self.badge}] {self.title}"


class ChatMessage(models.Model):
    """Bemor va shifokor o'rtasidagi ilova ichidagi chat xabari."""

    class SenderRole(models.TextChoices):
        PATIENT = 'patient', 'Bemor'
        DENTIST = 'dentist', 'Shifokor'

    patient = models.ForeignKey(
        Patient,
        on_delete=models.CASCADE,
        related_name='chat_messages',
        verbose_name="Bemor",
    )
    sender_role = models.CharField(
        max_length=16,
        choices=SenderRole.choices,
        db_index=True,
        verbose_name="Yuboruvchi",
    )
    text = models.TextField(verbose_name="Xabar matni")
    is_read = models.BooleanField(default=False, db_index=True, verbose_name="O'qilgan")
    created_at = models.DateTimeField(auto_now_add=True, db_index=True, verbose_name="Yuborilgan vaqt")

    class Meta:
        verbose_name = "Chat xabari"
        verbose_name_plural = "Chat xabarlari"
        ordering = ['created_at', 'id']
        indexes = [
            models.Index(fields=['patient', 'created_at']),
            models.Index(fields=['patient', 'sender_role', 'is_read']),
        ]

    def __str__(self):
        preview = (self.text or '')[:36]
        return f"[{self.sender_role}] {self.patient.full_name}: {preview}"
