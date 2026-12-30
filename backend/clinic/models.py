import hashlib
import math
import secrets
from datetime import timedelta
from decimal import Decimal
from django.conf import settings
from django.contrib.auth.hashers import check_password, make_password
from django.db import models
from django.db.models import Q
from django.utils import timezone
from django.core.validators import MinValueValidator, MaxValueValidator
from .crypto import decrypt_secret, encrypt_secret


def default_working_days():
    return [0, 1, 2, 3, 4, 5]


class Clinic(models.Model):
    """
    Multi-tenant SaaS asosiy modeli: har bir stomatologiya klinikasi alohida tenant.
    """
    slug = models.SlugField(
        max_length=64,
        unique=True,
        db_index=True,
        verbose_name="Klinika slug",
    )
    name = models.CharField(
        max_length=150,
        default='Dental CRM',
        verbose_name="Klinika nomi",
    )
    phone = models.CharField(
        max_length=32,
        blank=True,
        default='',
        verbose_name="Telefon raqami",
    )
    address = models.CharField(
        max_length=255,
        blank=True,
        default='',
        verbose_name="Manzil",
    )
    timezone_name = models.CharField(
        max_length=64,
        default='Asia/Tashkent',
        verbose_name="Vaqt mintaqasi",
    )
    is_active = models.BooleanField(
        default=True,
        db_index=True,
        verbose_name="Faol",
    )
    # White-label Telegram bot integration (optional per clinic)
    telegram_bot_username = models.CharField(
        max_length=64,
        blank=True,
        default='',
        verbose_name="Telegram bot username",
    )
    telegram_bot_token = models.TextField(
        blank=True,
        default='',
        verbose_name="Telegram bot token",
    )
    telegram_webhook_secret = models.CharField(
        max_length=128,
        blank=True,
        default='',
        verbose_name="Telegram webhook secret",
    )
    # Per-clinic Payme Merchant credentials
    payme_merchant_id = models.CharField(
        max_length=128,
        blank=True,
        default='',
        verbose_name="Payme Merchant ID",
    )
    payme_secret_key = models.TextField(
        blank=True,
        default='',
        verbose_name="Payme Secret Key",
    )
    payme_test_key = models.TextField(
        blank=True,
        default='',
        verbose_name="Payme Test Key",
    )
    # Per-clinic Click Merchant credentials
    click_service_id = models.CharField(
        max_length=64,
        blank=True,
        default='',
        verbose_name="Click Service ID",
    )
    click_merchant_id = models.CharField(
        max_length=64,
        blank=True,
        default='',
        verbose_name="Click Merchant ID",
    )
    click_merchant_user_id = models.CharField(
        max_length=64,
        blank=True,
        default='',
        verbose_name="Click Merchant User ID",
    )
    click_secret_key = models.TextField(
        blank=True,
        default='',
        verbose_name="Click Secret Key",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Klinika"
        verbose_name_plural = "Klinikalar"
        ordering = ['id']

    def save(self, *args, **kwargs):
        if self.telegram_bot_username:
            self.telegram_bot_username = (
                str(self.telegram_bot_username)
                .strip()
                .removeprefix('https://t.me/')
                .removeprefix('http://t.me/')
                .removeprefix('t.me/')
                .lstrip('@')
                .split('?')[0]
                .strip()[:64]
            )
        for secret_field in (
            'telegram_bot_token',
            'payme_secret_key',
            'payme_test_key',
            'click_secret_key',
        ):
            raw_val = (getattr(self, secret_field, '') or '').strip()
            setattr(self, secret_field, encrypt_secret(raw_val) if raw_val else '')
        super().save(*args, **kwargs)

    def get_custom_telegram_bot_token(self):
        return decrypt_secret(self.telegram_bot_token).strip()

    @property
    def has_custom_telegram_bot(self):
        return bool(self.get_custom_telegram_bot_token())

    def get_telegram_bot_token(self):
        custom_token = self.get_custom_telegram_bot_token()
        if custom_token:
            return custom_token
        return (getattr(settings, 'TELEGRAM_BOT_TOKEN', '') or '').strip()

    def get_telegram_webhook_secret(self):
        explicit_secret = (self.telegram_webhook_secret or '').strip()
        if explicit_secret:
            return explicit_secret
        custom_token = self.get_custom_telegram_bot_token()
        if custom_token:
            return hashlib.sha256(f'dental-crm-webhook:{custom_token}'.encode()).hexdigest()[:32]
        global_secret = (getattr(settings, 'TELEGRAM_WEBHOOK_SECRET', '') or '').strip()
        if global_secret:
            return global_secret
        global_token = (getattr(settings, 'TELEGRAM_BOT_TOKEN', '') or '').strip()
        if not global_token:
            return ''
        return hashlib.sha256(f'dental-crm-webhook:{global_token}'.encode()).hexdigest()[:32]

    def get_payme_credentials(self):
        has_own = bool(
            (self.payme_merchant_id or '').strip()
            or (self.payme_secret_key or '').strip()
            or (self.payme_test_key or '').strip()
        )
        if has_own:
            return {
                'merchant_id': (self.payme_merchant_id or '').strip(),
                'secret_key': decrypt_secret(self.payme_secret_key).strip(),
                'test_key': decrypt_secret(self.payme_test_key).strip(),
            }
        if self.slug == 'default':
            return {
                'merchant_id': (getattr(settings, 'PAYME_MERCHANT_ID', '') or '').strip(),
                'secret_key': (getattr(settings, 'PAYME_SECRET_KEY', '') or '').strip(),
                'test_key': (getattr(settings, 'PAYME_TEST_KEY', '') or '').strip(),
            }
        return {'merchant_id': '', 'secret_key': '', 'test_key': ''}

    def get_click_credentials(self):
        has_own = bool(
            (self.click_service_id or '').strip()
            or (self.click_secret_key or '').strip()
        )
        if has_own:
            return {
                'service_id': (self.click_service_id or '').strip(),
                'merchant_id': (self.click_merchant_id or '').strip(),
                'merchant_user_id': (self.click_merchant_user_id or '').strip(),
                'secret_key': decrypt_secret(self.click_secret_key).strip(),
            }
        if self.slug == 'default':
            return {
                'service_id': (getattr(settings, 'CLICK_SERVICE_ID', '') or '').strip(),
                'merchant_id': (getattr(settings, 'CLICK_MERCHANT_ID', '') or '').strip(),
                'merchant_user_id': (getattr(settings, 'CLICK_MERCHANT_USER_ID', '') or '').strip(),
                'secret_key': (getattr(settings, 'CLICK_SECRET_KEY', '') or '').strip(),
            }
        return {'service_id': '', 'merchant_id': '', 'merchant_user_id': '', 'secret_key': ''}

    @classmethod
    def get_default(cls):
        clinic, _ = cls.objects.get_or_create(
            slug='default',
            defaults={'name': 'Dental CRM'},
        )
        return clinic

    def __str__(self):
        return f"{self.name} ({self.slug})"


class ClinicMember(models.Model):
    """
    Klinika xodimlari: admin, registratura va shifokorlar (ko'p shifokorli arxitektura).
    """
    class Role(models.TextChoices):
        CLINIC_ADMIN = 'CLINIC_ADMIN', 'Klinika admini'
        RECEPTIONIST = 'RECEPTIONIST', 'Registratura'
        DENTIST = 'DENTIST', 'Shifokor'

    clinic = models.ForeignKey(
        Clinic,
        on_delete=models.CASCADE,
        related_name='members',
        verbose_name="Klinika",
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='clinic_memberships',
        verbose_name="Django foydalanuvchi",
    )
    telegram_user_id = models.BigIntegerField(
        null=True,
        blank=True,
        db_index=True,
        verbose_name="Telegram user ID",
    )
    role = models.CharField(
        max_length=20,
        choices=Role.choices,
        default=Role.DENTIST,
        db_index=True,
        verbose_name="Rol",
    )
    full_name = models.CharField(
        max_length=120,
        verbose_name="To‘liq ism",
    )
    specialty = models.CharField(
        max_length=120,
        blank=True,
        default='Stomatolog-terapevt',
        verbose_name="Mutaxassislik",
    )
    phone = models.CharField(
        max_length=32,
        blank=True,
        default='',
        verbose_name="Telefon raqami",
    )
    web_password_hash = models.CharField(
        max_length=128,
        blank=True,
        default='',
        verbose_name="Web parol (hash)",
    )
    avatar_data = models.TextField(
        blank=True,
        default='',
        verbose_name="Profil rasmi",
    )
    commission_percent = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        default=Decimal('0.00'),
        validators=[MinValueValidator(0), MaxValueValidator(100)],
        verbose_name="Ulush foizi (%)",
    )
    work_start_time = models.CharField(max_length=5, default='09:00')
    work_end_time = models.CharField(max_length=5, default='19:00')
    break_start_time = models.CharField(max_length=5, default='13:00', blank=True)
    break_end_time = models.CharField(max_length=5, default='14:00', blank=True)
    working_days = models.JSONField(default=default_working_days)
    slot_step_minutes = models.PositiveSmallIntegerField(default=30)
    is_active = models.BooleanField(
        default=True,
        db_index=True,
        verbose_name="Faol",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Klinika xodimi"
        verbose_name_plural = "Klinika xodimlari"
        ordering = ['id']
        constraints = [
            models.UniqueConstraint(
                fields=['clinic', 'telegram_user_id'],
                condition=Q(telegram_user_id__isnull=False),
                name='unique_clinic_member_telegram_user',
            ),
            models.UniqueConstraint(
                fields=['clinic', 'user'],
                condition=Q(user__isnull=False),
                name='unique_clinic_member_user',
            ),
        ]

    def set_web_password(self, raw_password):
        cleaned = str(raw_password or '')
        self.web_password_hash = make_password(cleaned) if cleaned else ''

    def check_web_password(self, raw_password):
        if not self.web_password_hash or not raw_password:
            return False
        return check_password(str(raw_password), self.web_password_hash)

    @property
    def has_web_password(self):
        return bool(self.web_password_hash)

    def save(self, *args, **kwargs):
        if self.clinic_id is None:
            self.clinic = Clinic.get_default()
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.full_name} [{self.get_role_display()}] — {self.clinic.slug}"


class StaffAuthSession(models.Model):
    """
    Telegram'siz web / PWA sessiya tokeni (SHA-256 hash bazada saqlanadi).
    """
    clinic = models.ForeignKey(
        Clinic,
        on_delete=models.CASCADE,
        related_name='auth_sessions',
        verbose_name="Klinika",
    )
    member = models.ForeignKey(
        ClinicMember,
        on_delete=models.CASCADE,
        related_name='auth_sessions',
        verbose_name="Xodim",
    )
    token_hash = models.CharField(
        max_length=64,
        unique=True,
        db_index=True,
        verbose_name="Token hash (SHA-256)",
    )
    device_name = models.CharField(
        max_length=120,
        blank=True,
        default='',
        verbose_name="Qurilma nomi",
    )
    expires_at = models.DateTimeField(
        db_index=True,
        verbose_name="Amal qilish muddati",
    )
    last_used_at = models.DateTimeField(
        auto_now=True,
        verbose_name="Oxirgi faollik",
    )
    revoked_at = models.DateTimeField(
        null=True,
        blank=True,
        verbose_name="Bekor qilingan vaqt",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "Web sessiya"
        verbose_name_plural = "Web sessiyalar"
        ordering = ['-created_at']

    @staticmethod
    def hash_token(raw_token):
        return hashlib.sha256(str(raw_token).encode('utf-8')).hexdigest()

    @classmethod
    def issue_for_member(cls, member, *, device_name='', ttl_days=30):
        raw_token = secrets.token_urlsafe(32)
        session = cls.objects.create(
            clinic=member.clinic,
            member=member,
            token_hash=cls.hash_token(raw_token),
            device_name=str(device_name or '').strip()[:120],
            expires_at=timezone.now() + timedelta(days=ttl_days),
        )
        return session, raw_token

    @classmethod
    def resolve_token(cls, raw_token, clinic=None):
        cleaned = str(raw_token or '').strip()
        if not cleaned:
            return None
        qs = (
            cls.objects.select_related('clinic', 'member')
            .filter(
                token_hash=cls.hash_token(cleaned),
                revoked_at__isnull=True,
                expires_at__gt=timezone.now(),
                member__is_active=True,
                clinic__is_active=True,
            )
        )
        if clinic is not None:
            qs = qs.filter(clinic=clinic)
        return qs.first()

    def __str__(self):
        return f"{self.member.full_name} ({self.clinic.slug})"


class StaffLoginOTP(models.Model):
    """
    Telegram orqali yuboriladigan bir martalik 6 raqamli kirish kodi.
    """
    clinic = models.ForeignKey(
        Clinic,
        on_delete=models.CASCADE,
        related_name='login_otps',
        verbose_name="Klinika",
    )
    member = models.ForeignKey(
        ClinicMember,
        on_delete=models.CASCADE,
        related_name='login_otps',
        verbose_name="Xodim",
    )
    code_hash = models.CharField(
        max_length=64,
        db_index=True,
        verbose_name="Kod hash (SHA-256)",
    )
    expires_at = models.DateTimeField(
        db_index=True,
        verbose_name="Muddat",
    )
    attempts = models.PositiveSmallIntegerField(
        default=0,
        verbose_name="Urinishlar soni",
    )
    used_at = models.DateTimeField(
        null=True,
        blank=True,
        verbose_name="Ishlatilgan vaqt",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "Bir martalik kirish kodi (OTP)"
        verbose_name_plural = "Bir martalik kirish kodlari (OTP)"
        ordering = ['-created_at']

    @staticmethod
    def hash_code(code):
        return hashlib.sha256(str(code).strip().encode('utf-8')).hexdigest()

    @classmethod
    def issue_for_member(cls, member, *, ttl_minutes=5):
        now = timezone.now()
        cls.objects.filter(member=member, used_at__isnull=True).update(used_at=now)
        code = f"{secrets.randbelow(1000000):06d}"
        otp = cls.objects.create(
            clinic=member.clinic,
            member=member,
            code_hash=cls.hash_code(code),
            expires_at=now + timedelta(minutes=ttl_minutes),
        )
        return otp, code

    def __str__(self):
        return f"OTP {self.member.full_name} ({self.clinic.slug})"


SUBSCRIPTION_PLANS = {
    'TRIAL': {
        'code': 'TRIAL',
        'name': 'Sinov (Trial)',
        'price_uzs': Decimal('0.00'),
        'max_doctors': 3,
        'duration_days': 14,
        'is_purchasable': False,
    },
    'SOLO': {
        'code': 'SOLO',
        'name': 'Solo',
        'price_uzs': Decimal('199000.00'),
        'max_doctors': 1,
        'duration_days': 30,
        'is_purchasable': True,
    },
    'CLINIC': {
        'code': 'CLINIC',
        'name': 'Clinic',
        'price_uzs': Decimal('499000.00'),
        'max_doctors': 5,
        'duration_days': 30,
        'is_purchasable': True,
    },
    'PRO': {
        'code': 'PRO',
        'name': 'Pro',
        'price_uzs': Decimal('999000.00'),
        'max_doctors': 50,
        'duration_days': 30,
        'is_purchasable': True,
    },
}


def get_subscription_plan_config(plan_code):
    if not plan_code:
        return None
    return SUBSCRIPTION_PLANS.get(str(plan_code).strip().upper())


class ClinicSubscription(models.Model):
    """
    Klinikaning oylik obuna holati va limiti (SaaS billing).
    """
    class Plan(models.TextChoices):
        TRIAL = 'TRIAL', 'Sinov (Trial)'
        SOLO = 'SOLO', 'Solo'
        CLINIC = 'CLINIC', 'Clinic'
        PRO = 'PRO', 'Pro'

    class Status(models.TextChoices):
        ACTIVE = 'ACTIVE', 'Faol'
        PAST_DUE = 'PAST_DUE', "To'lov kutilmoqda"
        SUSPENDED = 'SUSPENDED', "To'xtatilgan"

    clinic = models.OneToOneField(
        Clinic,
        on_delete=models.CASCADE,
        related_name='subscription',
        verbose_name="Klinika",
    )
    plan = models.CharField(
        max_length=20,
        choices=Plan.choices,
        default=Plan.TRIAL,
        verbose_name="Tarif",
    )
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.ACTIVE,
        db_index=True,
        verbose_name="Obuna holati",
    )
    max_doctors = models.PositiveSmallIntegerField(
        default=1,
        verbose_name="Maksimal shifokorlar soni",
    )
    current_period_start = models.DateTimeField(
        default=timezone.now,
        verbose_name="Davr boshlanishi",
    )
    current_period_end = models.DateTimeField(
        null=True,
        blank=True,
        verbose_name="Davr tugashi",
    )
    auto_renew = models.BooleanField(
        default=False,
        verbose_name="Avto-uzaytirish",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Klinika obunasi"
        verbose_name_plural = "Klinika obunalari"

    @property
    def is_active_now(self):
        return self.status == self.Status.ACTIVE and (
            self.current_period_end is None or self.current_period_end >= timezone.now()
        )

    @property
    def days_remaining(self):
        if self.status != self.Status.ACTIVE:
            return 0
        if self.current_period_end is None:
            return None
        remaining_seconds = (self.current_period_end - timezone.now()).total_seconds()
        if remaining_seconds <= 0:
            return 0
        return int(math.ceil(remaining_seconds / 86400))

    def extend_period(self, *, days=30, plan=None):
        now = timezone.now()
        if self.current_period_end and self.current_period_end > now:
            self.current_period_end = self.current_period_end + timedelta(days=days)
        else:
            self.current_period_start = now
            self.current_period_end = now + timedelta(days=days)
        self.status = self.Status.ACTIVE
        if plan and plan in SUBSCRIPTION_PLANS:
            self.plan = plan
            self.max_doctors = SUBSCRIPTION_PLANS[plan]['max_doctors']
        self.save(update_fields=[
            'plan',
            'status',
            'max_doctors',
            'current_period_start',
            'current_period_end',
            'updated_at',
        ])
        return self

    @classmethod
    def get_for_clinic(cls, clinic):
        existing = cls.objects.filter(clinic=clinic).first()
        if existing is not None:
            return existing
        now = timezone.now()
        if clinic.slug == 'default':
            return cls.objects.create(
                clinic=clinic,
                plan=cls.Plan.PRO,
                status=cls.Status.ACTIVE,
                max_doctors=SUBSCRIPTION_PLANS['PRO']['max_doctors'],
                current_period_start=now,
                current_period_end=None,
            )
        trial_cfg = SUBSCRIPTION_PLANS['TRIAL']
        return cls.objects.create(
            clinic=clinic,
            plan=cls.Plan.TRIAL,
            status=cls.Status.ACTIVE,
            max_doctors=trial_cfg['max_doctors'],
            current_period_start=now,
            current_period_end=now + timedelta(days=trial_cfg['duration_days']),
        )

    def __str__(self):
        return f"{self.clinic.slug} — {self.get_plan_display()} [{self.get_status_display()}]"


class SubscriptionInvoice(models.Model):
    """
    Klinikaning platformaga to'laydigan SaaS obuna hisob-fakturasi
    (bemor to'lovlaridan butunlay alohida).
    """
    class PaymentMethod(models.TextChoices):
        PAYME = 'PAYME', 'Payme'
        CLICK = 'CLICK', 'Click'
        MANUAL = 'MANUAL', "Qo'lda / Hisob-faktura"

    class Status(models.TextChoices):
        PENDING = 'PENDING', 'Kutilmoqda'
        PAID = 'PAID', "To'langan"
        FAILED = 'FAILED', 'Xatolik'
        CANCELLED = 'CANCELLED', 'Bekor qilingan'

    clinic = models.ForeignKey(
        Clinic,
        on_delete=models.CASCADE,
        related_name='subscription_invoices',
        verbose_name="Klinika",
    )
    plan = models.CharField(
        max_length=20,
        choices=ClinicSubscription.Plan.choices,
        default=ClinicSubscription.Plan.SOLO,
        verbose_name="Tarif",
    )
    amount = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        validators=[MinValueValidator(Decimal('0.01'))],
        verbose_name="Summa (so‘m)",
    )
    period_days = models.PositiveSmallIntegerField(
        default=30,
        verbose_name="Muddat (kun)",
    )
    payment_method = models.CharField(
        max_length=20,
        choices=PaymentMethod.choices,
        default=PaymentMethod.PAYME,
        verbose_name="To‘lov usuli",
    )
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.PENDING,
        db_index=True,
        verbose_name="Holat",
    )
    order_id = models.CharField(
        max_length=64,
        unique=True,
        db_index=True,
        verbose_name="Buyurtma ID (Order ID)",
    )
    external_id = models.CharField(
        max_length=128,
        null=True,
        blank=True,
        db_index=True,
        verbose_name="Tashqi to‘lov ID",
    )
    transaction_id = models.CharField(
        max_length=128,
        null=True,
        blank=True,
        db_index=True,
        verbose_name="Tranzaksiya ID",
    )
    paid_at = models.DateTimeField(
        null=True,
        blank=True,
        verbose_name="To‘langan vaqt",
    )
    cancelled_at = models.DateTimeField(
        null=True,
        blank=True,
        verbose_name="Bekor qilingan vaqt",
    )
    cancel_reason = models.IntegerField(
        null=True,
        blank=True,
        verbose_name="Bekor qilish sababi kodi",
    )
    was_paid_before_cancel = models.BooleanField(
        default=False,
        verbose_name="Bekor qilinishidan oldin to‘langan edi",
    )
    note = models.CharField(
        max_length=255,
        blank=True,
        default='',
        verbose_name="Izoh",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Obuna hisob-fakturasi"
        verbose_name_plural = "Obuna hisob-fakturalari"
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['clinic', 'created_at'], name='clinic_subi_clinic__c9c3f1_idx'),
        ]

    def __str__(self):
        return f"{self.order_id} — {self.clinic.slug} [{self.get_plan_display()}] ({self.get_status_display()})"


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

    clinic = models.ForeignKey(
        Clinic,
        on_delete=models.CASCADE,
        related_name='patients',
        verbose_name="Klinika",
    )
    first_name = models.CharField(max_length=100, verbose_name="Ism")
    last_name = models.CharField(max_length=100, blank=True, verbose_name="Familiya")
    phone = models.CharField(
        max_length=20,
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
        db_index=True,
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
        constraints = [
            models.UniqueConstraint(
                fields=['clinic', 'phone'],
                condition=Q(phone__isnull=False) & ~Q(phone=''),
                name='unique_patient_phone_per_clinic',
            ),
            models.UniqueConstraint(
                fields=['clinic', 'telegram_chat_id'],
                condition=Q(telegram_chat_id__isnull=False),
                name='unique_patient_telegram_chat_per_clinic',
            ),
        ]

    def save(self, *args, **kwargs):
        if self.clinic_id is None:
            self.clinic = Clinic.get_default()
        super().save(*args, **kwargs)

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

    clinic = models.ForeignKey(
        Clinic,
        on_delete=models.CASCADE,
        related_name='appointments',
        verbose_name="Klinika",
    )
    doctor = models.ForeignKey(
        'ClinicMember',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='appointments',
        verbose_name="Shifokor",
    )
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
        indexes = [
            models.Index(fields=['clinic', 'appointment_time'], name='clinic_appo_clinic__8e61c7_idx'),
        ]

    def save(self, *args, **kwargs):
        if self.clinic_id is None:
            if self.patient_id:
                self.clinic_id = self.patient.clinic_id
            else:
                self.clinic = Clinic.get_default()
        super().save(*args, **kwargs)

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
                        clinic=self.clinic,
                        doctor=self.doctor,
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

    clinic = models.ForeignKey(
        Clinic,
        on_delete=models.CASCADE,
        related_name='treatments',
        verbose_name="Klinika",
    )
    doctor = models.ForeignKey(
        'ClinicMember',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='treatments',
        verbose_name="Shifokor",
    )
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

    def save(self, *args, **kwargs):
        if self.clinic_id is None:
            if self.appointment_id:
                self.clinic_id = self.appointment.clinic_id
            else:
                self.clinic = Clinic.get_default()
        super().save(*args, **kwargs)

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

    clinic = models.ForeignKey(
        Clinic,
        on_delete=models.CASCADE,
        related_name='payments',
        verbose_name="Klinika",
    )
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
        indexes = [
            models.Index(fields=['clinic', 'payment_date'], name='clinic_paym_clinic__86e76b_idx'),
        ]

    def save(self, *args, **kwargs):
        if self.clinic_id is None:
            if self.patient_id:
                self.clinic_id = self.patient.clinic_id
            elif self.appointment_id:
                self.clinic_id = self.appointment.clinic_id
            else:
                self.clinic = Clinic.get_default()
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.patient.full_name} - {self.amount_paid:,.0f} so'm ({self.get_payment_method_display()})"


class ClinicProfile(models.Model):
    """
    Shifokor va klinika profili: har bir klinika uchun yagona profil sozlamalari.
    """
    clinic = models.OneToOneField(
        Clinic,
        on_delete=models.CASCADE,
        related_name='profile',
        verbose_name="Klinika",
    )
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

    def save(self, *args, **kwargs):
        if self.clinic_id is None:
            self.clinic = Clinic.get_default()
        super().save(*args, **kwargs)

    @classmethod
    def get_for_clinic(cls, clinic=None):
        target = clinic or Clinic.get_default()
        profile, _ = cls.objects.get_or_create(
            clinic=target,
            defaults={
                'clinic_name': target.name or 'Dental CRM',
                'phone': target.phone or '',
            },
        )
        return profile

    @classmethod
    def get_solo(cls, clinic=None):
        return cls.get_for_clinic(clinic)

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

    clinic = models.ForeignKey(
        Clinic,
        on_delete=models.CASCADE,
        related_name='patient_teeth',
        verbose_name="Klinika",
    )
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

    def save(self, *args, **kwargs):
        if self.clinic_id is None:
            if self.patient_id:
                self.clinic_id = self.patient.clinic_id
            else:
                self.clinic = Clinic.get_default()
        super().save(*args, **kwargs)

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
    clinic = models.ForeignKey(
        Clinic,
        on_delete=models.CASCADE,
        related_name='services',
        verbose_name="Klinika",
    )
    key = models.SlugField(
        max_length=64,
        db_index=True,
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
        constraints = [
            models.UniqueConstraint(
                fields=['clinic', 'key'],
                name='unique_dental_service_key_per_clinic',
            ),
        ]

    def save(self, *args, **kwargs):
        if self.clinic_id is None:
            self.clinic = Clinic.get_default()
        if not self.key:
            import uuid
            from django.utils.text import slugify
            base_slug = slugify(self.name or '')[:48] or 'service'
            candidate = base_slug
            if DentalService.objects.filter(clinic_id=self.clinic_id, key=candidate).exclude(pk=self.pk).exists():
                candidate = f"{base_slug[:40]}-{uuid.uuid4().hex[:6]}"
            self.key = candidate
        super().save(*args, **kwargs)

    @classmethod
    def ensure_defaults(cls, clinic=None):
        target = clinic or Clinic.get_default()
        if cls.objects.filter(clinic=target).exists():
            return
        for item in DEFAULT_DENTAL_SERVICES:
            cls.objects.get_or_create(
                clinic=target,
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

    clinic = models.ForeignKey(
        Clinic,
        on_delete=models.CASCADE,
        related_name='promo_banners',
        verbose_name="Klinika",
    )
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

    def save(self, *args, **kwargs):
        if self.clinic_id is None:
            self.clinic = Clinic.get_default()
        super().save(*args, **kwargs)

    @classmethod
    def ensure_defaults(cls, clinic=None):
        target = clinic or Clinic.get_default()
        if cls.objects.filter(clinic=target).exists():
            return
        for item in DEFAULT_PROMO_BANNERS:
            cls.objects.create(clinic=target, **item, is_active=True)

    def __str__(self):
        return f"[{self.badge}] {self.title}"


class ChatMessage(models.Model):
    """Bemor va shifokor o'rtasidagi ilova ichidagi chat xabari."""

    class SenderRole(models.TextChoices):
        PATIENT = 'patient', 'Bemor'
        DENTIST = 'dentist', 'Shifokor'

    clinic = models.ForeignKey(
        Clinic,
        on_delete=models.CASCADE,
        related_name='chat_messages',
        verbose_name="Klinika",
    )
    patient = models.ForeignKey(
        Patient,
        on_delete=models.CASCADE,
        related_name='chat_messages',
        verbose_name="Bemor",
    )
    sender_member = models.ForeignKey(
        'ClinicMember',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='sent_chat_messages',
        verbose_name="Yuboruvchi xodim",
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
            models.Index(fields=['clinic', 'patient', 'created_at'], name='clinic_chat_clinic__42b95f_idx'),
            models.Index(fields=['patient', 'created_at'], name='clinic_chat_patient_f67502_idx'),
            models.Index(fields=['patient', 'sender_role', 'is_read'], name='clinic_chat_patient_a90d62_idx'),
        ]

    def save(self, *args, **kwargs):
        if self.clinic_id is None:
            if self.patient_id:
                self.clinic_id = self.patient.clinic_id
            else:
                self.clinic = Clinic.get_default()
        super().save(*args, **kwargs)

    def __str__(self):
        preview = (self.text or '')[:36]
        return f"[{self.sender_role}] {self.patient.full_name}: {preview}"
