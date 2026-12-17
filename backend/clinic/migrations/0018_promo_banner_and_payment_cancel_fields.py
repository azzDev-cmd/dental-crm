from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('clinic', '0017_clinicprofile_working_hours'),
    ]

    operations = [
        migrations.AddField(
            model_name='payment',
            name='cancel_reason',
            field=models.IntegerField(blank=True, null=True, verbose_name='Bekor qilish sababi kodi'),
        ),
        migrations.AddField(
            model_name='payment',
            name='cancelled_at',
            field=models.DateTimeField(blank=True, null=True, verbose_name='Bekor qilingan vaqt'),
        ),
        migrations.AddField(
            model_name='payment',
            name='was_paid_before_cancel',
            field=models.BooleanField(default=False, verbose_name='Bekor qilinishidan oldin to‘langan edi'),
        ),
        migrations.CreateModel(
            name='PromoBanner',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('badge', models.CharField(default='AKSIYA', max_length=32, verbose_name='Yorliq (Badge)')),
                ('title', models.CharField(max_length=120, verbose_name='Sarlavha')),
                ('description', models.CharField(blank=True, default='', max_length=240, verbose_name='Tavsif')),
                ('cta_label', models.CharField(default='Tanlash', max_length=32, verbose_name='Tugma matni')),
                ('theme', models.CharField(choices=[('sky', 'Moviy (Sky)'), ('emerald', 'Yashil (Emerald)'), ('indigo', 'Binafsha (Indigo)'), ('amber', 'Oltin / To‘q sariq (Amber)')], default='sky', max_length=20, verbose_name='Rang mavzusi')),
                ('action_type', models.CharField(choices=[('service', 'Xizmat tanlash'), ('balance', 'Balansim bo‘limi')], default='service', max_length=20, verbose_name='Bosilgandagi harakat')),
                ('target_service_key', models.CharField(blank=True, default='', max_length=64, verbose_name='Bog‘langan xizmat kaliti')),
                ('is_active', models.BooleanField(db_index=True, default=True, verbose_name='Faol')),
                ('order', models.PositiveIntegerField(db_index=True, default=0, verbose_name='Tartib')),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
            ],
            options={
                'verbose_name': 'Aksiya banneri',
                'verbose_name_plural': 'Aksiya bannerlari',
                'ordering': ['order', 'id'],
            },
        ),
    ]
