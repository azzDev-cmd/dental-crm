# Generated manually in sync with clinic/models.py

from decimal import Decimal
import django.core.validators
from django.db import migrations, models


def seed_default_dental_services(apps, schema_editor):
    DentalService = apps.get_model('clinic', 'DentalService')
    if DentalService.objects.exists():
        return
    defaults = [
        {'key': 'checkup', 'name': 'Ko‘rik', 'duration_minutes': 30, 'price': Decimal('100000.00'), 'order': 1},
        {'key': 'cleaning', 'name': 'Tish tozalash', 'duration_minutes': 30, 'price': Decimal('300000.00'), 'order': 2},
        {'key': 'filling', 'name': 'Plomba', 'duration_minutes': 45, 'price': Decimal('400000.00'), 'order': 3},
        {'key': 'extraction', 'name': 'Tish olish', 'duration_minutes': 30, 'price': Decimal('350000.00'), 'order': 4},
        {'key': 'implant', 'name': 'Implant', 'duration_minutes': 60, 'price': Decimal('3500000.00'), 'order': 5},
    ]
    for item in defaults:
        DentalService.objects.get_or_create(
            key=item['key'],
            defaults={
                'name': item['name'],
                'duration_minutes': item['duration_minutes'],
                'price': item['price'],
                'is_active': True,
                'order': item['order'],
            },
        )


class Migration(migrations.Migration):

    dependencies = [
        ('clinic', '0015_payment_external_id_payment_order_id_payment_status_and_more'),
    ]

    operations = [
        migrations.CreateModel(
            name='DentalService',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('key', models.SlugField(blank=True, max_length=64, unique=True, verbose_name='Kalit')),
                ('name', models.CharField(max_length=150, verbose_name='Xizmat nomi')),
                ('duration_minutes', models.PositiveSmallIntegerField(default=30, validators=[django.core.validators.MinValueValidator(15), django.core.validators.MaxValueValidator(240)], verbose_name='Davomiyligi (daqiqa)')),
                ('price', models.DecimalField(decimal_places=2, default=0.0, max_digits=12, validators=[django.core.validators.MinValueValidator(0)], verbose_name='Narxi (so‘m)')),
                ('is_active', models.BooleanField(db_index=True, default=True, verbose_name='Faol')),
                ('order', models.PositiveIntegerField(db_index=True, default=0, verbose_name='Tartib')),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
            ],
            options={
                'verbose_name': 'Xizmat (Narxlar katalogi)',
                'verbose_name_plural': 'Xizmatlar (Narxlar katalogi)',
                'ordering': ['order', 'id'],
            },
        ),
        migrations.AddField(
            model_name='treatment',
            name='discount_type',
            field=models.CharField(choices=[('NONE', 'Chegirmasiz'), ('PERCENT', 'Foiz (%)'), ('AMOUNT', "Summa (so'm)")], default='NONE', max_length=16, verbose_name='Chegirma turi'),
        ),
        migrations.AddField(
            model_name='treatment',
            name='discount_value',
            field=models.DecimalField(decimal_places=2, default=0.0, max_digits=12, validators=[django.core.validators.MinValueValidator(0)], verbose_name='Chegirma qiymati'),
        ),
        migrations.AddField(
            model_name='treatment',
            name='original_price',
            field=models.DecimalField(blank=True, decimal_places=2, max_digits=12, null=True, validators=[django.core.validators.MinValueValidator(0)], verbose_name='Asl narxi (so‘m)'),
        ),
        migrations.RunPython(seed_default_dental_services, migrations.RunPython.noop),
    ]
