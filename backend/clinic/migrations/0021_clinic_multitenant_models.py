from decimal import Decimal
import clinic.models
import django.core.validators
import django.db.models.deletion
import django.utils.timezone
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
        ('clinic', '0020_chatmessage'),
    ]

    operations = [
        migrations.CreateModel(
            name='Clinic',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('slug', models.SlugField(max_length=64, unique=True, verbose_name='Klinika slug')),
                ('name', models.CharField(default='Dental CRM', max_length=150, verbose_name='Klinika nomi')),
                ('phone', models.CharField(blank=True, default='', max_length=32, verbose_name='Telefon raqami')),
                ('address', models.CharField(blank=True, default='', max_length=255, verbose_name='Manzil')),
                ('timezone_name', models.CharField(default='Asia/Tashkent', max_length=64, verbose_name='Vaqt mintaqasi')),
                ('is_active', models.BooleanField(db_index=True, default=True, verbose_name='Faol')),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
            ],
            options={
                'verbose_name': 'Klinika',
                'verbose_name_plural': 'Klinikalar',
                'ordering': ['id'],
            },
        ),
        migrations.CreateModel(
            name='ClinicMember',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('telegram_user_id', models.BigIntegerField(blank=True, db_index=True, null=True, verbose_name='Telegram user ID')),
                ('role', models.CharField(choices=[('CLINIC_ADMIN', 'Klinika admini'), ('RECEPTIONIST', 'Registratura'), ('DENTIST', 'Shifokor')], db_index=True, default='DENTIST', max_length=20, verbose_name='Rol')),
                ('full_name', models.CharField(max_length=120, verbose_name='To‘liq ism')),
                ('specialty', models.CharField(blank=True, default='Stomatolog-terapevt', max_length=120, verbose_name='Mutaxassislik')),
                ('phone', models.CharField(blank=True, default='', max_length=32, verbose_name='Telefon raqami')),
                ('avatar_data', models.TextField(blank=True, default='', verbose_name='Profil rasmi')),
                ('commission_percent', models.DecimalField(decimal_places=2, default=Decimal('0.00'), max_digits=5, validators=[django.core.validators.MinValueValidator(0), django.core.validators.MaxValueValidator(100)], verbose_name='Ulush foizi (%)')),
                ('work_start_time', models.CharField(default='09:00', max_length=5)),
                ('work_end_time', models.CharField(default='19:00', max_length=5)),
                ('break_start_time', models.CharField(blank=True, default='13:00', max_length=5)),
                ('break_end_time', models.CharField(blank=True, default='14:00', max_length=5)),
                ('working_days', models.JSONField(default=clinic.models.default_working_days)),
                ('slot_step_minutes', models.PositiveSmallIntegerField(default=30)),
                ('is_active', models.BooleanField(db_index=True, default=True, verbose_name='Faol')),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('clinic', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='members', to='clinic.clinic', verbose_name='Klinika')),
                ('user', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='clinic_memberships', to=settings.AUTH_USER_MODEL, verbose_name='Django foydalanuvchi')),
            ],
            options={
                'verbose_name': 'Klinika xodimi',
                'verbose_name_plural': 'Klinika xodimlari',
                'ordering': ['id'],
            },
        ),
        migrations.CreateModel(
            name='ClinicSubscription',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('plan', models.CharField(choices=[('TRIAL', 'Sinov (Trial)'), ('SOLO', 'Solo'), ('CLINIC', 'Clinic'), ('PRO', 'Pro')], default='TRIAL', max_length=20, verbose_name='Tarif')),
                ('status', models.CharField(choices=[('ACTIVE', 'Faol'), ('PAST_DUE', "To'lov kutilmoqda"), ('SUSPENDED', "To'xtatilgan")], db_index=True, default='ACTIVE', max_length=20, verbose_name='Obuna holati')),
                ('max_doctors', models.PositiveSmallIntegerField(default=1, verbose_name='Maksimal shifokorlar soni')),
                ('current_period_start', models.DateTimeField(default=django.utils.timezone.now, verbose_name='Davr boshlanishi')),
                ('current_period_end', models.DateTimeField(blank=True, null=True, verbose_name='Davr tugashi')),
                ('auto_renew', models.BooleanField(default=False, verbose_name='Avto-uzaytirish')),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('clinic', models.OneToOneField(on_delete=django.db.models.deletion.CASCADE, related_name='subscription', to='clinic.clinic', verbose_name='Klinika')),
            ],
            options={
                'verbose_name': 'Klinika obunasi',
                'verbose_name_plural': 'Klinika obunalari',
            },
        ),
        migrations.AddField(
            model_name='clinicprofile',
            name='clinic',
            field=models.OneToOneField(blank=True, null=True, on_delete=django.db.models.deletion.CASCADE, related_name='profile', to='clinic.clinic', verbose_name='Klinika'),
        ),
        migrations.AddField(
            model_name='patient',
            name='clinic',
            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.CASCADE, related_name='patients', to='clinic.clinic', verbose_name='Klinika'),
        ),
        migrations.AddField(
            model_name='appointment',
            name='clinic',
            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.CASCADE, related_name='appointments', to='clinic.clinic', verbose_name='Klinika'),
        ),
        migrations.AddField(
            model_name='appointment',
            name='doctor',
            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='appointments', to='clinic.clinicmember', verbose_name='Shifokor'),
        ),
        migrations.AddField(
            model_name='treatment',
            name='clinic',
            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.CASCADE, related_name='treatments', to='clinic.clinic', verbose_name='Klinika'),
        ),
        migrations.AddField(
            model_name='treatment',
            name='doctor',
            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='treatments', to='clinic.clinicmember', verbose_name='Shifokor'),
        ),
        migrations.AddField(
            model_name='payment',
            name='clinic',
            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.CASCADE, related_name='payments', to='clinic.clinic', verbose_name='Klinika'),
        ),
        migrations.AddField(
            model_name='patienttooth',
            name='clinic',
            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.CASCADE, related_name='patient_teeth', to='clinic.clinic', verbose_name='Klinika'),
        ),
        migrations.AddField(
            model_name='dentalservice',
            name='clinic',
            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.CASCADE, related_name='services', to='clinic.clinic', verbose_name='Klinika'),
        ),
        migrations.AddField(
            model_name='promobanner',
            name='clinic',
            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.CASCADE, related_name='promo_banners', to='clinic.clinic', verbose_name='Klinika'),
        ),
        migrations.AddField(
            model_name='chatmessage',
            name='clinic',
            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.CASCADE, related_name='chat_messages', to='clinic.clinic', verbose_name='Klinika'),
        ),
        migrations.AddField(
            model_name='chatmessage',
            name='sender_member',
            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='sent_chat_messages', to='clinic.clinicmember', verbose_name='Yuboruvchi xodim'),
        ),
        migrations.AlterField(
            model_name='patient',
            name='phone',
            field=models.CharField(blank=True, db_index=True, help_text='Masalan: +998901234567', max_length=20, null=True, verbose_name='Telefon raqami'),
        ),
        migrations.AlterField(
            model_name='patient',
            name='telegram_chat_id',
            field=models.BigIntegerField(blank=True, db_index=True, editable=False, null=True, verbose_name='Telegram chat ID'),
        ),
        migrations.AlterField(
            model_name='dentalservice',
            name='key',
            field=models.SlugField(blank=True, db_index=True, max_length=64, verbose_name='Kalit'),
        ),
    ]
