from django.core.management.base import BaseCommand
from django.db import transaction

from clinic.management.commands.seed_demo_patients import DEMO_SEED_TAG
from clinic.models import Patient


class Command(BaseCommand):
    help = "Faqat [DEMO_SEED] belgili vaqtinchalik test bemorlarni va bog'liq yozuvlarni o'chiradi."

    @transaction.atomic
    def handle(self, *args, **options):
        demo_patients = Patient.objects.filter(medical_notes__contains=DEMO_SEED_TAG)
        patient_count = demo_patients.count()

        if patient_count == 0:
            self.stdout.write(self.style.WARNING("O'chiriladigan demo bemorlar topilmadi."))
            return

        deleted_total, deleted_breakdown = demo_patients.delete()
        deleted_patients = deleted_breakdown.get('clinic.Patient', patient_count)
        self.stdout.write(
            self.style.SUCCESS(
                f"{deleted_patients} ta demo bemor (jami {deleted_total} ta bog'liq yozuv) o'chirildi."
            )
        )
