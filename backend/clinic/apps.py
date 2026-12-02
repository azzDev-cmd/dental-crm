import os
import sys
import threading

from django.apps import AppConfig


def _auto_configure_webhook():
    try:
        from .telegram import ensure_telegram_webhook
        ensure_telegram_webhook()
    except Exception:
        pass


class ClinicConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'clinic'
    verbose_name = 'Stomatologiya Bo‘limi'

    def ready(self):
        argv0 = os.path.basename(sys.argv[0]) if sys.argv else ''
        blocked_cmds = {'test', 'makemigrations', 'migrate', 'collectstatic', 'shell', 'check', 'set_telegram_webhook'}
        if any(arg in blocked_cmds for arg in sys.argv[1:]):
            return
        if 'gunicorn' in argv0 or os.environ.get('RUN_MAIN') == 'true':
            threading.Thread(target=_auto_configure_webhook, daemon=True).start()
