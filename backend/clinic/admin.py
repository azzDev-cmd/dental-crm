import secrets
from datetime import timedelta

from django.contrib import admin
from django.contrib import messages
from django.conf import settings
from django.utils.html import format_html
from django.utils.html import format_html_join
from django.urls import reverse
from django.utils import timezone
from django.contrib.auth.models import Group
from unfold.admin import ModelAdmin, TabularInline
from .models import (
    Clinic,
    ClinicMember,
    ClinicSubscription,
    SubscriptionInvoice,
    StaffAuthSession,
    Patient,
    Appointment,
    Treatment,
    Payment,
    ClinicProfile,
    DentalService,
    PromoBanner,
    ChatMessage,
)
from .billing import confirm_subscription_invoice_as_paid
from .management.commands.reset_clinic_data import reset_clinic_operational_records


admin.site.site_header = "Dental CRM Admin"
admin.site.site_title = "Dental CRM"
admin.site.index_title = "Klinika boshqaruv paneli"
if admin.site.is_registered(Group):
    admin.site.unregister(Group)


# -------------------------------------------------------------
# INLINE MODELLAR (Bemor va Qabul ichida ko'rinadigan qismlar)
# -------------------------------------------------------------

class AppointmentInline(TabularInline):
    """Bemor kartasi ichida uning barcha qabullari ro'yxati"""
    model = Appointment
    extra = 0
    fields = ('appointment_time', 'status', 'complaint_or_note', 'view_appointment_link')
    readonly_fields = ('view_appointment_link',)
    ordering = ('-appointment_time',)
    show_change_link = True

    def view_appointment_link(self, obj):
        if obj.id:
            url = reverse('admin:clinic_appointment_change', args=[obj.id])
            return format_html('<a href="{}" target="_blank" style="font-weight: bold; color: #2563eb;">Ochish ↗</a>', url)
        return "-"
    view_appointment_link.short_description = "Batafsil"


class TreatmentInline(TabularInline):
    """Qabul ichida bajarilgan barcha muolajalar va narxlari"""
    model = Treatment
    extra = 1
    fields = ('tooth_number', 'procedure_name', 'price', 'performed_at')
    ordering = ('performed_at',)


class PaymentInline(TabularInline):
    """Bemor yoki Qabul ichida amalga oshirilgan to‘lovlar"""
    model = Payment
    extra = 0
    fields = ('amount_paid', 'payment_method', 'status', 'order_id', 'payment_date', 'note')
    ordering = ('-payment_date',)


# -------------------------------------------------------------
# MULTI-TENANT SAAS MODELLAR
# -------------------------------------------------------------

class ClinicMemberInline(TabularInline):
    model = ClinicMember
    extra = 0
    fields = ('full_name', 'role', 'specialty', 'telegram_user_id', 'commission_percent', 'is_active')


class ClinicSubscriptionInline(TabularInline):
    model = ClinicSubscription
    extra = 0
    can_delete = False
    fields = ('plan', 'status', 'max_doctors', 'current_period_start', 'current_period_end', 'auto_renew')


class SubscriptionInvoiceInline(TabularInline):
    model = SubscriptionInvoice
    extra = 0
    can_delete = False
    fields = ('order_id', 'plan', 'amount', 'payment_method', 'status', 'period_days', 'paid_at')
    readonly_fields = ('order_id', 'plan', 'amount', 'payment_method', 'status', 'period_days', 'paid_at')
    ordering = ('-created_at',)


@admin.register(Clinic)
class ClinicAdmin(ModelAdmin):
    list_display = ('name', 'slug', 'phone', 'is_active', 'subscription_status', 'members_count', 'created_at')
    list_filter = ('is_active',)
    search_fields = ('name', 'slug', 'phone')
    prepopulated_fields = {'slug': ('name',)}
    inlines = [ClinicSubscriptionInline, ClinicMemberInline, SubscriptionInvoiceInline]
    actions = ['reset_clinic_operational_data']

    @admin.action(description="Tanlangan klinika test ma'lumotlarini tozalash (bemorlar, qabullar, to'lovlar, chat)")
    def reset_clinic_operational_data(self, request, queryset):
        from django.db import transaction
        total_deleted = 0
        clinic_count = 0
        with transaction.atomic():
            for clinic in queryset:
                counts = reset_clinic_operational_records(clinic, reset_profile=False)
                total_deleted += sum(counts.values())
                clinic_count += 1
        self.message_user(
            request,
            f"{clinic_count} ta klinikaning test ma'lumotlari tozalandi (jami {total_deleted} ta yozuv).",
            level=messages.WARNING,
        )
    fieldsets = (
        ("Asosiy ma'lumotlar", {
            'fields': ('name', 'slug', 'phone', 'address', 'timezone_name', 'is_active'),
        }),
        ("White-label Telegram Bot", {
            'fields': ('telegram_bot_username', 'telegram_bot_token', 'telegram_webhook_secret'),
            'classes': ('collapse',),
            'description': "Maxfiy tokenlar bazada shifrlangan holda saqlanadi (enc:v1:).",
        }),
        ("Click / Payme To'lov Shlyuzlari", {
            'fields': (
                ('payme_merchant_id', 'payme_secret_key', 'payme_test_key'),
                ('click_service_id', 'click_merchant_id', 'click_merchant_user_id', 'click_secret_key'),
            ),
            'classes': ('collapse',),
        }),
    )

    def subscription_status(self, obj):
        sub = getattr(obj, 'subscription', None)
        if sub is None:
            return "-"
        return f"{sub.get_plan_display()} ({sub.get_status_display()})"
    subscription_status.short_description = "Obuna"

    def members_count(self, obj):
        return obj.members.filter(is_active=True).count()
    members_count.short_description = "Faol xodimlar"


@admin.register(ClinicMember)
class ClinicMemberAdmin(ModelAdmin):
    list_display = ('full_name', 'clinic', 'role', 'specialty', 'phone', 'telegram_user_id', 'has_web_password', 'commission_percent', 'is_active')
    list_filter = ('clinic', 'role', 'is_active')
    search_fields = ('full_name', 'specialty', 'phone', 'clinic__name', 'clinic__slug')


@admin.register(StaffAuthSession)
class StaffAuthSessionAdmin(ModelAdmin):
    list_display = ('member', 'clinic', 'device_name', 'expires_at', 'last_used_at', 'revoked_at', 'created_at')
    list_filter = ('clinic', 'revoked_at')
    search_fields = ('member__full_name', 'device_name', 'clinic__slug')
    readonly_fields = ('token_hash', 'created_at', 'last_used_at')
    actions = ['revoke_sessions']

    @admin.action(description="Tanlangan web sessiyalarni bekor qilish")
    def revoke_sessions(self, request, queryset):
        updated = queryset.filter(revoked_at__isnull=True).update(revoked_at=timezone.now())
        self.message_user(request, f"{updated} ta sessiya bekor qilindi.", level=messages.WARNING)


@admin.register(ClinicSubscription)
class ClinicSubscriptionAdmin(ModelAdmin):
    list_display = (
        'clinic',
        'plan',
        'status_badge',
        'max_doctors',
        'days_remaining_display',
        'current_period_end',
        'auto_renew',
    )
    list_filter = ('plan', 'status', 'auto_renew')
    search_fields = ('clinic__name', 'clinic__slug')
    actions = ['extend_30_days', 'activate_subscriptions', 'suspend_subscriptions']

    def status_badge(self, obj):
        if obj.status == ClinicSubscription.Status.ACTIVE and not obj.is_active_now:
            text_color, bg_color, label = ("#b45309", "#fef3c7", "Muddati tugagan")
        elif obj.status == ClinicSubscription.Status.ACTIVE:
            text_color, bg_color, label = ("#166534", "#dcfce7", "Faol")
        elif obj.status == ClinicSubscription.Status.PAST_DUE:
            text_color, bg_color, label = ("#b45309", "#fef3c7", "To'lov kutilmoqda")
        else:
            text_color, bg_color, label = ("#991b1b", "#fee2e2", "To'xtatilgan")
        return format_html(
            '<span style="color: {}; background: {}; padding: 3px 9px; border-radius: 9999px; font-weight: 600; font-size: 11px;">{}</span>',
            text_color, bg_color, label
        )
    status_badge.short_description = "Holat"

    def days_remaining_display(self, obj):
        days = obj.days_remaining
        if days is None:
            return "Cheksiz"
        return f"{days} kun"
    days_remaining_display.short_description = "Qolgan kun"

    @admin.action(description="Tanlangan obunalarni +30 kun uzaytirish")
    def extend_30_days(self, request, queryset):
        count = 0
        for sub in queryset:
            sub.extend_period(days=30)
            count += 1
        self.message_user(
            request,
            f"{count} ta klinika obunasi +30 kun uzaytirildi.",
            level=messages.SUCCESS,
        )

    @admin.action(description="Tanlangan obunalarni faollashtirish")
    def activate_subscriptions(self, request, queryset):
        now = timezone.now()
        count = 0
        for sub in queryset:
            if sub.current_period_end is not None and sub.current_period_end < now:
                sub.extend_period(days=30)
            else:
                sub.status = ClinicSubscription.Status.ACTIVE
                sub.save(update_fields=['status', 'updated_at'])
            count += 1
        self.message_user(
            request,
            f"{count} ta klinika obunasi faollashtirildi.",
            level=messages.SUCCESS,
        )

    @admin.action(description="Tanlangan obunalarni muzlatish (to'xtatish)")
    def suspend_subscriptions(self, request, queryset):
        updated = queryset.update(status=ClinicSubscription.Status.SUSPENDED, updated_at=timezone.now())
        self.message_user(
            request,
            f"{updated} ta klinika obunasi muzlatildi.",
            level=messages.WARNING,
        )


@admin.register(SubscriptionInvoice)
class SubscriptionInvoiceAdmin(ModelAdmin):
    list_display = (
        'order_id',
        'clinic',
        'plan',
        'amount_formatted',
        'payment_method',
        'status_badge',
        'period_days',
        'paid_at',
        'created_at',
    )
    list_filter = ('status', 'plan', 'payment_method', 'clinic', 'created_at')
    search_fields = ('order_id', 'external_id', 'transaction_id', 'clinic__name', 'clinic__slug', 'note')
    readonly_fields = ('created_at', 'updated_at', 'paid_at', 'cancelled_at')
    actions = ['confirm_paid_and_extend']

    def amount_formatted(self, obj):
        return format_html('<span style="font-weight: 700; color: #047857;">{:,.0f} so‘m</span>', obj.amount)
    amount_formatted.short_description = "Summa"

    def status_badge(self, obj):
        colors = {
            SubscriptionInvoice.Status.PENDING: ("#b45309", "#fef3c7"),
            SubscriptionInvoice.Status.PAID: ("#166534", "#dcfce7"),
            SubscriptionInvoice.Status.FAILED: ("#991b1b", "#fee2e2"),
            SubscriptionInvoice.Status.CANCELLED: ("#475569", "#f1f5f9"),
        }
        text_color, bg_color = colors.get(obj.status, ("#475569", "#f1f5f9"))
        return format_html(
            '<span style="color: {}; background: {}; padding: 3px 9px; border-radius: 9999px; font-weight: 600; font-size: 11px;">{}</span>',
            text_color, bg_color, obj.get_status_display()
        )
    status_badge.short_description = "Holat"

    @admin.action(description="Tanlangan hisob-fakturalarni to'langan deb tasdiqlash va obunani uzaytirish")
    def confirm_paid_and_extend(self, request, queryset):
        confirmed = 0
        for invoice in queryset:
            if invoice.status == SubscriptionInvoice.Status.PENDING:
                _, _, newly_confirmed = confirm_subscription_invoice_as_paid(invoice)
                if newly_confirmed:
                    confirmed += 1
        self.message_user(
            request,
            f"{confirmed} ta hisob-faktura tasdiqlandi va tegishli obunalar uzaytirildi.",
            level=messages.SUCCESS,
        )


# -------------------------------------------------------------
# ASOSIY ADMIN MODELLAR
# -------------------------------------------------------------

@admin.register(Patient)
class PatientAdmin(ModelAdmin):
    list_display = ('full_name', 'clinic', 'phone', 'telegram_username', 'birth_date', 'display_balance', 'appointments_count', 'created_at_formatted')
    list_display_links = ('full_name',)
    list_filter = ('clinic',)
    search_fields = ('first_name', 'last_name', 'phone', 'telegram_username', 'clinic__slug')
    readonly_fields = ('created_at', 'updated_at', 'display_total_cost', 'display_total_paid', 'display_balance')
    inlines = [AppointmentInline, PaymentInline]
    actions = ['generate_telegram_link']

    fieldsets = (
        ("Asosiy ma'lumotlar", {
            'fields': (('first_name', 'last_name'), ('phone', 'telegram_username'), 'birth_date')
        }),
        ("Tibbiy karta va anamnez", {
            'fields': ('medical_notes',),
            'classes': ('collapse',),
            'description': "Bemorning allergiyalari, surunkali kasalliklari yoki shifokorning muhim eslatmalari"
        }),
        ("Moliyaviy ko‘rsatkichlar", {
            'fields': (('display_total_cost', 'display_total_paid', 'display_balance'),),
            'description': "Muolajalar umumiy qiymati va to‘lovlar balansi"
        }),
        ("Tizim ma'lumotlari", {
            'fields': (('created_at', 'updated_at'),),
            'classes': ('collapse',)
        }),
    )

    def appointments_count(self, obj):
        count = obj.appointments.count()
        return f"{count} ta qabul"
    appointments_count.short_description = "Qabullar soni"

    def created_at_formatted(self, obj):
        return obj.created_at.strftime("%d.%m.%Y")
    created_at_formatted.short_description = "Ro‘yxat sanasi"

    def display_total_cost(self, obj):
        return f"{obj.total_cost:,.0f} so‘m"
    display_total_cost.short_description = "Jami xizmatlar summasi"

    def display_total_paid(self, obj):
        return f"{obj.total_paid:,.0f} so‘m"
    display_total_paid.short_description = "Jami to‘langan"

    def display_balance(self, obj):
        balance = obj.balance_due
        formatted_balance = f"{abs(balance):,.0f} so'm"

        if balance < 0:
            return format_html(
                '<span style="color: red; font-weight: bold;">{} (Qarz)</span>',
                formatted_balance
            )
        elif balance > 0:
            return format_html(
                '<span style="color: green; font-weight: bold;">{} (Haqdor)</span>',
                formatted_balance
            )
        return "0 so'm"

    display_balance.short_description = "Balans (Qoldiq)"

    @admin.action(description="Telegram botga bir martalik bog'lash havolasi yaratish")
    def generate_telegram_link(self, request, queryset):
        if not settings.TELEGRAM_BOT_USERNAME:
            self.message_user(
                request,
                "TELEGRAM_BOT_USERNAME backend sozlamalarida ko'rsatilmagan.",
                level=messages.ERROR
            )
            return

        expires_at = timezone.now() + timedelta(minutes=30)
        links = []
        for patient in queryset:
            patient.telegram_link_token = secrets.token_urlsafe(32)
            patient.telegram_link_expires_at = expires_at
            patient.save(update_fields=['telegram_link_token', 'telegram_link_expires_at'])
            link = (
                f"https://t.me/{settings.TELEGRAM_BOT_USERNAME}"
                f"?start={patient.telegram_link_token}"
            )
            links.append(format_html(
                '<li><strong>{}</strong>: <a href="{}" target="_blank">{}</a></li>',
                patient.full_name,
                link,
                link
            ))

        self.message_user(
            request,
            format_html(
                '<p>30 daqiqada tugaydigan havolalar:</p><ul>{}</ul>',
                format_html_join('', '{}', ((link,) for link in links))
            ),
            level=messages.SUCCESS
        )


@admin.register(Appointment)
class AppointmentAdmin(ModelAdmin):
    list_display = ('patient_link', 'clinic', 'doctor', 'appointment_time_formatted', 'status_badge', 'complaint_or_note_short', 'total_price_formatted')
    list_filter = ('clinic', 'status', 'appointment_time')
    search_fields = ('patient__first_name', 'patient__last_name', 'patient__phone', 'complaint_or_note')
    autocomplete_fields = ('patient',)
    date_hierarchy = 'appointment_time'
    inlines = [TreatmentInline, PaymentInline]
    actions = ['mark_as_confirmed', 'mark_as_completed', 'mark_as_cancelled']

    def patient_link(self, obj):
        url = reverse('admin:clinic_patient_change', args=[obj.patient.id])
        return format_html('<a href="{}" style="font-weight: 600; color: #0284c7;">{}</a>', url, obj.patient.full_name)
    patient_link.short_description = "Bemor"

    def appointment_time_formatted(self, obj):
        local_dt = timezone.localtime(obj.appointment_time)
        is_today = local_dt.date() == timezone.localdate()
        date_str = local_dt.strftime("%d.%m.%Y — %H:%M")
        if is_today:
            return format_html('<span style="color: #2563eb; font-weight: bold;">⭐ Bugun ({})</span>', local_dt.strftime("%H:%M"))
        return date_str
    appointment_time_formatted.short_description = "Qabul vaqti"

    def status_badge(self, obj):
        colors = {
            Appointment.Status.PENDING: ("#d97706", "#fef3c7"),    # sariq
            Appointment.Status.CONFIRMED: ("#2563eb", "#dbeafe"),  # ko'k
            Appointment.Status.COMPLETED: ("#16a34a", "#dcfce7"),  # yashil
            Appointment.Status.CANCELLED: ("#dc2626", "#fee2e2"),  # qizil
        }
        text_color, bg_color = colors.get(obj.status, ("#475569", "#f1f5f9"))
        return format_html(
            '<span style="color: {}; background-color: {}; padding: 4px 10px; border-radius: 9999px; font-weight: 600; font-size: 12px;">{}</span>',
            text_color, bg_color, obj.get_status_display()
        )
    status_badge.short_description = "Holat"

    def complaint_or_note_short(self, obj):
        if not obj.complaint_or_note:
            return "-"
        return obj.complaint_or_note[:45] + ("..." if len(obj.complaint_or_note) > 45 else "")
    complaint_or_note_short.short_description = "Shikoyat / Izoh"

    def total_price_formatted(self, obj):
        return f"{obj.appointment_total:,.0f} so‘m"
    total_price_formatted.short_description = "Qabul summasi"

    # Tezkor boshqaruv amallari (Actions)
    @admin.action(description="Tanlangan qabullarni 'Tasdiqlangan' holatiga o‘tkazish")
    def mark_as_confirmed(self, request, queryset):
        queryset.update(status=Appointment.Status.CONFIRMED)

    @admin.action(description="Tanlangan qabullarni 'Yakunlangan' holatiga o‘tkazish")
    def mark_as_completed(self, request, queryset):
        for appt in queryset:
            appt.status = Appointment.Status.COMPLETED
            appt.save(update_fields=['status', 'updated_at'])
            appt.sync_status_effects()

    @admin.action(description="Tanlangan qabullarni 'Bekor qilingan' holatiga o‘tkazish")
    def mark_as_cancelled(self, request, queryset):
        for appt in queryset:
            appt.status = Appointment.Status.CANCELLED
            appt.save(update_fields=['status', 'updated_at'])
            appt.sync_status_effects()


@admin.register(Treatment)
class TreatmentAdmin(ModelAdmin):
    list_display = ('procedure_name', 'clinic', 'doctor', 'tooth_badge', 'price_formatted', 'patient_name', 'performed_at_formatted')
    list_filter = ('clinic', 'performed_at', 'tooth_number')
    search_fields = ('procedure_name', 'appointment__patient__first_name', 'appointment__patient__last_name', 'appointment__patient__phone')
    autocomplete_fields = ('appointment',)

    def tooth_badge(self, obj):
        if obj.tooth_number:
            return format_html(
                '<span style="background: #e0e7ff; color: #4338ca; padding: 2px 8px; border-radius: 4px; font-weight: bold;">№ {}</span>',
                obj.tooth_number
            )
        return "-"
    tooth_badge.short_description = "Tish raqami"

    def price_formatted(self, obj):
        return f"{obj.price:,.0f} so‘m"
    price_formatted.short_description = "Narxi"

    def patient_name(self, obj):
        return obj.appointment.patient.full_name
    patient_name.short_description = "Bemor"

    def performed_at_formatted(self, obj):
        return timezone.localtime(obj.performed_at).strftime("%d.%m.%Y %H:%M")
    performed_at_formatted.short_description = "Bajarilgan vaqt"


@admin.register(Payment)
class PaymentAdmin(ModelAdmin):
    list_display = ('patient', 'clinic', 'amount_paid_formatted', 'payment_method_badge', 'status', 'order_id', 'payment_date_formatted', 'appointment')
    list_filter = ('clinic', 'payment_method', 'status', 'payment_date')
    search_fields = ('patient__first_name', 'patient__last_name', 'patient__phone', 'order_id', 'external_id', 'transaction_id', 'note')
    autocomplete_fields = ('patient', 'appointment')

    def amount_paid_formatted(self, obj):
        return format_html('<span style="font-weight: 700; color: #047857;">{:,.0f} so‘m</span>', obj.amount_paid)
    amount_paid_formatted.short_description = "To‘langan summa"

    def payment_method_badge(self, obj):
        colors = {
            Payment.PaymentMethod.CASH: ("#065f46", "#d1fae5"),
            Payment.PaymentMethod.CARD: ("#1e40af", "#dbeafe"),
            Payment.PaymentMethod.CLICK: ("#0369a1", "#e0f2fe"),
            Payment.PaymentMethod.PAYME: ("#0f766e", "#ccfbf1"),
            Payment.PaymentMethod.TRANSFER: ("#6b21a8", "#f3e8ff"),
        }
        text_color, bg_color = colors.get(obj.payment_method, ("#374151", "#f3f4f6"))
        return format_html(
            '<span style="color: {}; background: {}; padding: 3px 8px; border-radius: 4px; font-size: 11px; font-weight: 600;">{}</span>',
            text_color, bg_color, obj.get_payment_method_display()
        )
    payment_method_badge.short_description = "To‘lov usuli"

    def payment_date_formatted(self, obj):
        return timezone.localtime(obj.payment_date).strftime("%d.%m.%Y %H:%M")
    payment_date_formatted.short_description = "To‘lov vaqti"


@admin.register(ClinicProfile)
class ClinicProfileAdmin(ModelAdmin):
    list_display = ('doctor_name', 'clinic', 'specialty', 'clinic_name', 'phone', 'telegram_username', 'updated_at')
    list_filter = ('clinic',)
    readonly_fields = ('updated_at',)


@admin.register(DentalService)
class DentalServiceAdmin(ModelAdmin):
    list_display = ('name', 'clinic', 'key', 'duration_minutes', 'price', 'is_active', 'order')
    list_filter = ('clinic', 'is_active')
    search_fields = ('name', 'key')


@admin.register(PromoBanner)
class PromoBannerAdmin(ModelAdmin):
    list_display = ('title', 'clinic', 'badge', 'theme', 'action_type', 'is_active', 'order')
    list_filter = ('clinic', 'is_active', 'theme', 'action_type')
    search_fields = ('title', 'badge', 'description')
    ordering = ('order', 'id')


@admin.register(ChatMessage)
class ChatMessageAdmin(ModelAdmin):
    list_display = ('patient', 'clinic', 'sender_role', 'text', 'is_read', 'created_at')
    list_filter = ('clinic', 'sender_role', 'is_read')
    search_fields = ('patient__first_name', 'patient__last_name', 'text')
    ordering = ('-created_at',)
