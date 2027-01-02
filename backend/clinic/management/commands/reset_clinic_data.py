from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from clinic.models import (
    Appointment,
    ChatMessage,
    Clinic,
    ClinicProfile,
    DentalService,
    Patient,
    PatientTooth,
    Payment,
    StaffAuthSession,
    StaffLoginOTP,
    SubscriptionInvoice,
    Treatment,
)


def reset_clinic_operational_records(clinic, *, reset_profile=False):
    """Deletes all operational/test data for a single clinic inside the active transaction."""
    counts = {
        'chat_messages': ChatMessage.objects.filter(clinic=clinic).delete()[0],
        'payments': Payment.objects.filter(clinic=clinic).delete()[0],
        'treatments': Treatment.objects.filter(clinic=clinic).delete()[0],
        'appointments': Appointment.objects.filter(clinic=clinic).delete()[0],
        'teeth': PatientTooth.objects.filter(clinic=clinic).delete()[0],
        'patients': Patient.objects.filter(clinic=clinic).delete()[0],
        'invoices': SubscriptionInvoice.objects.filter(clinic=clinic).delete()[0],
        'sessions': StaffAuthSession.objects.filter(clinic=clinic).delete()[0],
        'otps': StaffLoginOTP.objects.filter(clinic=clinic).delete()[0],
    }
    if reset_profile:
        profile = ClinicProfile.get_for_clinic(clinic)
        profile.doctor_name = ''
        profile.phone = ''
        profile.telegram_username = ''
        profile.avatar_data = ''
        profile.save(update_fields=['doctor_name', 'phone', 'telegram_username', 'avatar_data', 'updated_at'])
    from clinic.portal_views import invalidate_patient_chat_cache
    invalidate_patient_chat_cache(clinic_id=clinic.id)
    DentalService.ensure_defaults(clinic=clinic)
    return counts


class Command(BaseCommand):
    help = "Klinikaning barcha test/bemor ma'lumotlarini (qabullar, to'lovlar, muolajalar, chat) tozalaydi."

    def add_arguments(self, parser):
        parser.add_argument(
            '--clinic',
            default='default',
            help="Tozalanadigan klinika slug nomi (default: 'default').",
        )
        parser.add_argument(
            '--all-clinics',
            action='store_true',
            help="Barcha klinikalarning test ma'lumotlarini tozalash.",
        )
        parser.add_argument(
            '--reset-profile',
            action='store_true',
            help="Shifokor profilini ham tozalash (birinchi ochilganda sozlash oynasi chiqadi).",
        )
        parser.add_argument(
            '--yes',
            action='store_true',
            help="O'chirishni tasdiqlash bayrog'i (majburiy).",
        )

    def handle(self, *args, **options):
        if not options['yes']:
            raise CommandError(
                "Xavfsizlik uchun '--yes' bayrog'ini qo'shing (masalan: manage.py reset_clinic_data --yes)."
            )

        if options['all_clinics']:
            clinics = list(Clinic.objects.all().order_by('id'))
        else:
            slug = str(options['clinic'] or 'default').strip().lower()
            clinic = Clinic.objects.filter(slug=slug).first()
            if clinic is None:
                raise CommandError(f"Klinika topilmadi: {slug}")
            clinics = [clinic]

        reset_profile = bool(options['reset_profile'])
        with transaction.atomic():
            for clinic in clinics:
                counts = reset_clinic_operational_records(clinic, reset_profile=reset_profile)
                total = sum(counts.values())
                self.stdout.write(
                    self.style.SUCCESS(
                        f"[{clinic.slug}] Tozalandi: jami {total} ta yozuv "
                        f"(bemor={counts['patients']}, qabul={counts['appointments']}, "
                        f"muolaja={counts['treatments']}, to'lov={counts['payments']}, "
                        f"chat={counts['chat_messages']})."
                    )
                )
