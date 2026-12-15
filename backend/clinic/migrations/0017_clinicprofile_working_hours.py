from django.db import migrations, models
import clinic.models


class Migration(migrations.Migration):

    dependencies = [
        ('clinic', '0016_dentalservice_and_treatment_discounts'),
    ]

    operations = [
        migrations.AddField(
            model_name='clinicprofile',
            name='break_end_time',
            field=models.CharField(blank=True, default='14:00', max_length=5, verbose_name='Tanaffus tugashi'),
        ),
        migrations.AddField(
            model_name='clinicprofile',
            name='break_start_time',
            field=models.CharField(blank=True, default='13:00', max_length=5, verbose_name='Tanaffus boshlanishi'),
        ),
        migrations.AddField(
            model_name='clinicprofile',
            name='slot_step_minutes',
            field=models.PositiveSmallIntegerField(default=30, verbose_name="Vaqt oralig'i (daqiqa)"),
        ),
        migrations.AddField(
            model_name='clinicprofile',
            name='work_end_time',
            field=models.CharField(default='19:00', max_length=5, verbose_name='Ish tugash vaqti'),
        ),
        migrations.AddField(
            model_name='clinicprofile',
            name='work_start_time',
            field=models.CharField(default='09:00', max_length=5, verbose_name='Ish boshlanish vaqti'),
        ),
        migrations.AddField(
            model_name='clinicprofile',
            name='working_days',
            field=models.JSONField(default=clinic.models.default_working_days, verbose_name='Ish kunlari (0=Du ... 6=Ya)'),
        ),
    ]
