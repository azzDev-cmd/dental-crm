import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('clinic', '0022_backfill_default_clinic'),
    ]

    operations = [
        migrations.AlterField(
            model_name='clinicprofile',
            name='clinic',
            field=models.OneToOneField(on_delete=django.db.models.deletion.CASCADE, related_name='profile', to='clinic.clinic', verbose_name='Klinika'),
        ),
        migrations.AlterField(
            model_name='patient',
            name='clinic',
            field=models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='patients', to='clinic.clinic', verbose_name='Klinika'),
        ),
        migrations.AlterField(
            model_name='appointment',
            name='clinic',
            field=models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='appointments', to='clinic.clinic', verbose_name='Klinika'),
        ),
        migrations.AlterField(
            model_name='treatment',
            name='clinic',
            field=models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='treatments', to='clinic.clinic', verbose_name='Klinika'),
        ),
        migrations.AlterField(
            model_name='payment',
            name='clinic',
            field=models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='payments', to='clinic.clinic', verbose_name='Klinika'),
        ),
        migrations.AlterField(
            model_name='patienttooth',
            name='clinic',
            field=models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='patient_teeth', to='clinic.clinic', verbose_name='Klinika'),
        ),
        migrations.AlterField(
            model_name='dentalservice',
            name='clinic',
            field=models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='services', to='clinic.clinic', verbose_name='Klinika'),
        ),
        migrations.AlterField(
            model_name='promobanner',
            name='clinic',
            field=models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='promo_banners', to='clinic.clinic', verbose_name='Klinika'),
        ),
        migrations.AlterField(
            model_name='chatmessage',
            name='clinic',
            field=models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='chat_messages', to='clinic.clinic', verbose_name='Klinika'),
        ),
        migrations.AddConstraint(
            model_name='clinicmember',
            constraint=models.UniqueConstraint(
                condition=models.Q(('telegram_user_id__isnull', False)),
                fields=('clinic', 'telegram_user_id'),
                name='unique_clinic_member_telegram_user',
            ),
        ),
        migrations.AddConstraint(
            model_name='clinicmember',
            constraint=models.UniqueConstraint(
                condition=models.Q(('user__isnull', False)),
                fields=('clinic', 'user'),
                name='unique_clinic_member_user',
            ),
        ),
        migrations.AddConstraint(
            model_name='patient',
            constraint=models.UniqueConstraint(
                condition=models.Q(('phone__isnull', False), models.Q(('phone', ''), _negated=True)),
                fields=('clinic', 'phone'),
                name='unique_patient_phone_per_clinic',
            ),
        ),
        migrations.AddConstraint(
            model_name='patient',
            constraint=models.UniqueConstraint(
                condition=models.Q(('telegram_chat_id__isnull', False)),
                fields=('clinic', 'telegram_chat_id'),
                name='unique_patient_telegram_chat_per_clinic',
            ),
        ),
        migrations.AddConstraint(
            model_name='dentalservice',
            constraint=models.UniqueConstraint(
                fields=('clinic', 'key'),
                name='unique_dental_service_key_per_clinic',
            ),
        ),
        migrations.AddIndex(
            model_name='appointment',
            index=models.Index(fields=['clinic', 'appointment_time'], name='clinic_appo_clinic__8e61c7_idx'),
        ),
        migrations.AddIndex(
            model_name='payment',
            index=models.Index(fields=['clinic', 'payment_date'], name='clinic_paym_clinic__86e76b_idx'),
        ),
        migrations.AddIndex(
            model_name='chatmessage',
            index=models.Index(fields=['clinic', 'patient', 'created_at'], name='clinic_chat_clinic__42b95f_idx'),
        ),
    ]
