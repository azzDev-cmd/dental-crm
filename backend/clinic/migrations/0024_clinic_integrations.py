from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('clinic', '0023_enforce_clinic_not_null_and_constraints'),
    ]

    operations = [
        migrations.AddField(
            model_name='clinic',
            name='telegram_bot_username',
            field=models.CharField(blank=True, default='', max_length=64, verbose_name='Telegram bot username'),
        ),
        migrations.AddField(
            model_name='clinic',
            name='telegram_bot_token',
            field=models.TextField(blank=True, default='', verbose_name='Telegram bot token'),
        ),
        migrations.AddField(
            model_name='clinic',
            name='telegram_webhook_secret',
            field=models.CharField(blank=True, default='', max_length=128, verbose_name='Telegram webhook secret'),
        ),
        migrations.AddField(
            model_name='clinic',
            name='payme_merchant_id',
            field=models.CharField(blank=True, default='', max_length=128, verbose_name='Payme Merchant ID'),
        ),
        migrations.AddField(
            model_name='clinic',
            name='payme_secret_key',
            field=models.TextField(blank=True, default='', verbose_name='Payme Secret Key'),
        ),
        migrations.AddField(
            model_name='clinic',
            name='payme_test_key',
            field=models.TextField(blank=True, default='', verbose_name='Payme Test Key'),
        ),
        migrations.AddField(
            model_name='clinic',
            name='click_service_id',
            field=models.CharField(blank=True, default='', max_length=64, verbose_name='Click Service ID'),
        ),
        migrations.AddField(
            model_name='clinic',
            name='click_merchant_id',
            field=models.CharField(blank=True, default='', max_length=64, verbose_name='Click Merchant ID'),
        ),
        migrations.AddField(
            model_name='clinic',
            name='click_merchant_user_id',
            field=models.CharField(blank=True, default='', max_length=64, verbose_name='Click Merchant User ID'),
        ),
        migrations.AddField(
            model_name='clinic',
            name='click_secret_key',
            field=models.TextField(blank=True, default='', verbose_name='Click Secret Key'),
        ),
    ]
