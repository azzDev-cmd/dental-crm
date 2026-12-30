import os
import warnings
from pathlib import Path
import dj_database_url
from corsheaders.defaults import default_headers
from dotenv import load_dotenv

# Build paths inside the project like this: BASE_DIR / 'subdir'.
BASE_DIR = Path(__file__).resolve().parent.parent

# Load environment variables from .env file
load_dotenv(BASE_DIR / '.env')

SECRET_KEY = os.getenv('SECRET_KEY', 'django-insecure-dental-clinic-super-secret-key-change-in-prod')

DEBUG = os.getenv('DEBUG', 'False').lower() == 'true'

RENDER_HOST = 'dental-crm-backend-516l.onrender.com'
DEFAULT_ALLOWED_HOSTS = f'{RENDER_HOST},localhost,127.0.0.1'
configured_allowed_hosts = [
    host.strip()
    for host in os.getenv('ALLOWED_HOSTS', DEFAULT_ALLOWED_HOSTS).split(',')
    if host.strip()
]
if not configured_allowed_hosts:
    raise ValueError('ALLOWED_HOSTS must contain at least one host.')
if not DEBUG and '*' in configured_allowed_hosts:
    warnings.warn(
        "Ignoring '*' in ALLOWED_HOSTS because DEBUG is disabled; "
        f"using the explicit Render host {RENDER_HOST}.",
        RuntimeWarning,
        stacklevel=2,
    )
    configured_allowed_hosts = [
        host for host in configured_allowed_hosts if host != '*'
    ]
if RENDER_HOST not in configured_allowed_hosts:
    configured_allowed_hosts.append(RENDER_HOST)

ALLOWED_HOSTS = configured_allowed_hosts

# Application definition
INSTALLED_APPS = [
    'unfold',
    'unfold.contrib.filters',
    'django.contrib.admin',
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',

    # Third party libraries
    'rest_framework',
    'corsheaders',

    # Local apps
    'clinic.apps.ClinicConfig',
]

UNFOLD = {
    'SITE_TITLE': 'Dental CRM',
    'SITE_HEADER': 'Dental CRM Admin',
    'SITE_SUBHEADER': 'Klinika boshqaruv paneli',
}

MIDDLEWARE = [
    'corsheaders.middleware.CorsMiddleware',  # CorsMiddleware must be at the top
    'django.middleware.gzip.GZipMiddleware',
    'django.middleware.security.SecurityMiddleware',
    'whitenoise.middleware.WhiteNoiseMiddleware',
    'django.contrib.sessions.middleware.SessionMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'clinic.tenancy.ClinicTenantMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
]

ROOT_URLCONF = 'config.urls'

TEMPLATES = [
    {
        'BACKEND': 'django.template.backends.django.DjangoTemplates',
        'DIRS': [BASE_DIR / 'templates'],
        'APP_DIRS': True,
        'OPTIONS': {
            'context_processors': [
                'django.template.context_processors.debug',
                'django.template.context_processors.request',
                'django.contrib.auth.context_processors.auth',
                'django.contrib.messages.context_processors.messages',
            ],
        },
    },
]

WSGI_APPLICATION = 'config.wsgi.application'

# Database
DATABASE_URL = os.getenv('DATABASE_URL', '').strip()
if DATABASE_URL:
    uses_transaction_pooler = 'pooler.supabase.com' in DATABASE_URL or ':6543/' in DATABASE_URL
    DATABASES = {
        'default': dj_database_url.config(
            default=DATABASE_URL,
            conn_max_age=0 if uses_transaction_pooler else 600,
            conn_health_checks=True,
            ssl_require=True,
        )
    }
    if uses_transaction_pooler:
        DATABASES['default']['DISABLE_SERVER_SIDE_CURSORS'] = True
else:
    DATABASES = {
        'default': {
            'ENGINE': 'django.db.backends.sqlite3',
            'NAME': BASE_DIR / 'db.sqlite3',
        }
    }

# Password validation
AUTH_PASSWORD_VALIDATORS = [
    {
        'NAME': 'django.contrib.auth.password_validation.UserAttributeSimilarityValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.MinimumLengthValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.CommonPasswordValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.NumericPasswordValidator',
    },
]

# Internationalization
LANGUAGE_CODE = 'uz'
TIME_ZONE = 'Asia/Tashkent'
USE_I18N = True
USE_TZ = True

# Static files (CSS, JavaScript, Images)
STATIC_URL = '/static/'
STATIC_ROOT = BASE_DIR / 'staticfiles'
STORAGES = {
    'default': {
        'BACKEND': 'django.core.files.storage.FileSystemStorage',
    },
    'staticfiles': {
        'BACKEND': 'whitenoise.storage.CompressedStaticFilesStorage',
    },
}
WHITENOISE_USE_FINDERS = os.getenv('WHITENOISE_USE_FINDERS', 'True').lower() == 'true'

SECURE_PROXY_SSL_HEADER = ('HTTP_X_FORWARDED_PROTO', 'https')
CSRF_TRUSTED_ORIGINS = [
    origin.strip().rstrip('/')
    for origin in os.getenv(
        'CSRF_TRUSTED_ORIGINS',
        f'https://{RENDER_HOST},https://dental-crm-delta.vercel.app',
    ).split(',')
    if origin.strip()
]

DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'

# Django REST Framework configuration
REST_FRAMEWORK = {
    'DEFAULT_PAGINATION_CLASS': 'rest_framework.pagination.PageNumberPagination',
    'PAGE_SIZE': 50,
    'DEFAULT_RENDERER_CLASSES': (
        [
            'rest_framework.renderers.JSONRenderer',
            'rest_framework.renderers.BrowsableAPIRenderer',
        ]
        if DEBUG
        else ['rest_framework.renderers.JSONRenderer']
    ),
    'DATETIME_FORMAT': '%Y-%m-%d %H:%M',
    'DATE_FORMAT': '%Y-%m-%d',
}

# Telegram Bot API configuration. Keep secrets in backend/.env.
TELEGRAM_BOT_TOKEN = os.getenv('TELEGRAM_BOT_TOKEN', '').strip()
TELEGRAM_BOT_USERNAME = (
    os.getenv('TELEGRAM_BOT_USERNAME', '')
    .strip()
    .removeprefix('https://t.me/')
    .removeprefix('http://t.me/')
    .removeprefix('t.me/')
    .lstrip('@')
    .split('?')[0]
    .strip()
)
TELEGRAM_WEBHOOK_SECRET = os.getenv('TELEGRAM_WEBHOOK_SECRET', '').strip()
TELEGRAM_WEBHOOK_URL = os.getenv('TELEGRAM_WEBHOOK_URL', '').strip()
TELEGRAM_WEBAPP_URL = os.getenv(
    'TELEGRAM_WEBAPP_URL',
    'https://dental-crm-delta.vercel.app',
).strip().rstrip('/')


def _parse_telegram_id_list(*env_names):
    parsed_ids = []
    for name in env_names:
        raw_value = os.getenv(name, '')
        for user_id in raw_value.split(','):
            cleaned = user_id.strip()
            if cleaned and cleaned.lstrip('-').isdigit():
                parsed_ids.append(int(cleaned))
    return frozenset(parsed_ids)


TELEGRAM_ADMIN_IDS = _parse_telegram_id_list('TELEGRAM_ADMIN_IDS')
DENTIST_TELEGRAM_IDS = (
    _parse_telegram_id_list('DENTIST_TELEGRAM_IDS', 'ADMIN_TELEGRAM_ID')
    or TELEGRAM_ADMIN_IDS
)
if not TELEGRAM_ADMIN_IDS and DENTIST_TELEGRAM_IDS:
    TELEGRAM_ADMIN_IDS = DENTIST_TELEGRAM_IDS

PORTAL_WORK_START_HOUR = 9
PORTAL_WORK_END_HOUR = 19
PORTAL_BREAK_START_HOUR = 13
PORTAL_BREAK_END_HOUR = 14
PORTAL_DEFAULT_SLOT_MINUTES = 30

# Payment gateways (Payme Merchant & Click Merchant / SHOP API). Keep secrets in backend/.env.
PAYME_MERCHANT_ID = os.getenv('PAYME_MERCHANT_ID', '').strip()
PAYME_SECRET_KEY = os.getenv('PAYME_SECRET_KEY', '').strip()
PAYME_TEST_KEY = os.getenv('PAYME_TEST_KEY', '').strip()
PAYME_CHECKOUT_URL = os.getenv('PAYME_CHECKOUT_URL', 'https://checkout.paycom.uz').strip().rstrip('/')
PAYME_RETURN_URL = os.getenv('PAYME_RETURN_URL', TELEGRAM_WEBAPP_URL).strip()

CLICK_SERVICE_ID = os.getenv('CLICK_SERVICE_ID', '').strip()
CLICK_MERCHANT_ID = os.getenv('CLICK_MERCHANT_ID', '').strip()
CLICK_MERCHANT_USER_ID = os.getenv('CLICK_MERCHANT_USER_ID', '').strip()
CLICK_SECRET_KEY = os.getenv('CLICK_SECRET_KEY', '').strip()
CLICK_CHECKOUT_URL = os.getenv('CLICK_CHECKOUT_URL', 'https://my.click.uz/services/pay').strip()
CLICK_RETURN_URL = os.getenv('CLICK_RETURN_URL', TELEGRAM_WEBAPP_URL).strip()

# Platform SaaS subscription billing credentials (falls back to global PAYME_*/CLICK_* when unset)
PLATFORM_PAYME_MERCHANT_ID = os.getenv('PLATFORM_PAYME_MERCHANT_ID', '').strip()
PLATFORM_PAYME_SECRET_KEY = os.getenv('PLATFORM_PAYME_SECRET_KEY', '').strip()
PLATFORM_PAYME_TEST_KEY = os.getenv('PLATFORM_PAYME_TEST_KEY', '').strip()
PLATFORM_CLICK_SERVICE_ID = os.getenv('PLATFORM_CLICK_SERVICE_ID', '').strip()
PLATFORM_CLICK_MERCHANT_ID = os.getenv('PLATFORM_CLICK_MERCHANT_ID', '').strip()
PLATFORM_CLICK_MERCHANT_USER_ID = os.getenv('PLATFORM_CLICK_MERCHANT_USER_ID', '').strip()
PLATFORM_CLICK_SECRET_KEY = os.getenv('PLATFORM_CLICK_SECRET_KEY', '').strip()

# CORS settings for Frontend & Telegram Mini App (TMA)
CORS_ALLOWED_ORIGINS = [
    origin.strip().rstrip('/')
    for origin in os.getenv(
        'CORS_ALLOWED_ORIGINS',
        'https://dental-crm-delta.vercel.app,http://localhost:5173,http://127.0.0.1:5173',
    ).split(',')
    if origin.strip()
]
CORS_ALLOW_ALL_ORIGINS = DEBUG
CORS_ALLOW_HEADERS = [
    *default_headers,
    'x-telegram-init-data',
    'x-clinic-slug',
]
APPEND_SLASH = True
