import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("clinic", "0019_patient_telegram_display_name"),
    ]

    operations = [
        migrations.CreateModel(
            name="ChatMessage",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True,
                        primary_key=True,
                        serialize=False,
                        verbose_name="ID",
                    ),
                ),
                (
                    "sender_role",
                    models.CharField(
                        choices=[("patient", "Bemor"), ("dentist", "Shifokor")],
                        db_index=True,
                        max_length=16,
                        verbose_name="Yuboruvchi",
                    ),
                ),
                ("text", models.TextField(verbose_name="Xabar matni")),
                (
                    "is_read",
                    models.BooleanField(
                        db_index=True, default=False, verbose_name="O'qilgan"
                    ),
                ),
                (
                    "created_at",
                    models.DateTimeField(
                        auto_now_add=True,
                        db_index=True,
                        verbose_name="Yuborilgan vaqt",
                    ),
                ),
                (
                    "patient",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="chat_messages",
                        to="clinic.patient",
                        verbose_name="Bemor",
                    ),
                ),
            ],
            options={
                "verbose_name": "Chat xabari",
                "verbose_name_plural": "Chat xabarlari",
                "ordering": ["created_at", "id"],
                "indexes": [
                    models.Index(
                        fields=["patient", "created_at"],
                        name="clinic_chat_patient_f67502_idx",
                    ),
                    models.Index(
                        fields=["patient", "sender_role", "is_read"],
                        name="clinic_chat_patient_a90d62_idx",
                    ),
                ],
            },
        ),
    ]
