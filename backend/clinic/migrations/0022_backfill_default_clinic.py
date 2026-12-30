from django.db import migrations


def backfill_default_clinic(apps, schema_editor):
    Clinic = apps.get_model('clinic', 'Clinic')
    ClinicSubscription = apps.get_model('clinic', 'ClinicSubscription')
    ClinicProfile = apps.get_model('clinic', 'ClinicProfile')
    Patient = apps.get_model('clinic', 'Patient')
    Appointment = apps.get_model('clinic', 'Appointment')
    Treatment = apps.get_model('clinic', 'Treatment')
    Payment = apps.get_model('clinic', 'Payment')
    PatientTooth = apps.get_model('clinic', 'PatientTooth')
    DentalService = apps.get_model('clinic', 'DentalService')
    PromoBanner = apps.get_model('clinic', 'PromoBanner')
    ChatMessage = apps.get_model('clinic', 'ChatMessage')

    first_profile = ClinicProfile.objects.order_by('id').first()
    clinic_name = (first_profile.clinic_name if first_profile and first_profile.clinic_name else 'Dental CRM')[:150]
    clinic_phone = (first_profile.phone if first_profile and first_profile.phone else '')[:32]

    default_clinic, _ = Clinic.objects.get_or_create(
        slug='default',
        defaults={
            'name': clinic_name,
            'phone': clinic_phone,
            'is_active': True,
        },
    )
    ClinicSubscription.objects.get_or_create(
        clinic=default_clinic,
        defaults={
            'plan': 'PRO',
            'status': 'ACTIVE',
            'max_doctors': 50,
        },
    )

    if first_profile is not None:
        if first_profile.clinic_id is None:
            first_profile.clinic = default_clinic
            first_profile.save(update_fields=['clinic'])
        # Ensure no extra orphan profile rows break the OneToOne constraint on default_clinic
        ClinicProfile.objects.filter(clinic__isnull=True).exclude(pk=first_profile.pk).delete()

    for model in (
        Patient,
        Appointment,
        Treatment,
        Payment,
        PatientTooth,
        DentalService,
        PromoBanner,
        ChatMessage,
    ):
        model.objects.filter(clinic__isnull=True).update(clinic=default_clinic)


class Migration(migrations.Migration):

    dependencies = [
        ('clinic', '0021_clinic_multitenant_models'),
    ]

    operations = [
        migrations.RunPython(backfill_default_clinic, migrations.RunPython.noop),
    ]
