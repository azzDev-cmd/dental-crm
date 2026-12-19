from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("clinic", "0018_promo_banner_and_payment_cancel_fields"),
    ]

    operations = [
        migrations.AddField(
            model_name="patient",
            name="telegram_display_name",
            field=models.CharField(
                blank=True,
                default="",
                max_length=128,
                verbose_name="Telegram profil nomi",
            ),
        ),
    ]
