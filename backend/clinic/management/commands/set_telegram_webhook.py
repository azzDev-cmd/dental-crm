import json

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from clinic.telegram import TelegramError, get_webhook_secret, telegram_api_request


class Command(BaseCommand):
    help = "Configure the Telegram bot webhook for this deployment."

    def handle(self, *args, **options):
        webhook_url = (settings.TELEGRAM_WEBHOOK_URL or "").strip()
        if not webhook_url:
            webhook_url = "https://dental-crm-backend-516l.onrender.com/api/telegram/webhook/"

        secret = get_webhook_secret()
        if not secret:
            raise CommandError("Neither TELEGRAM_WEBHOOK_SECRET nor TELEGRAM_BOT_TOKEN is configured.")

        try:
            telegram_api_request("setWebhook", {
                "url": webhook_url,
                "secret_token": secret,
                "allowed_updates": json.dumps(["message", "callback_query"]),
            })
        except TelegramError as error:
            raise CommandError(str(error)) from error

        self.stdout.write(self.style.SUCCESS(f"Telegram webhook configured successfully: {webhook_url}"))
