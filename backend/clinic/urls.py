from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import (
    ClinicMemberViewSet,
    PatientViewSet,
    AppointmentViewSet,
    TreatmentViewSet,
    PaymentViewSet,
    DentalServiceViewSet,
    PromoBannerViewSet,
    billing_click_webhook_view,
    billing_payme_webhook_view,
    clinic_integrations_view,
    clinic_profile_view,
    clinic_register_view,
    clinic_subscription_view,
    click_webhook_view,
    carrier_call_redirect_view,
    dentist_chat_mark_read_view,
    dentist_chat_messages_view,
    dentist_chat_threads_view,
    health_check,
    payme_webhook_view,
    portal_doctors_view,
    portal_services_view,
    register_clinic_webhook_view,
    revenue_stats_view,
    subscription_checkout_view,
)
from .telegram_views import telegram_link_webapp, telegram_webhook
from .auth_views import (
    web_auth_login_view,
    web_auth_logout_view,
    web_auth_me_view,
    web_auth_request_otp_view,
    web_auth_verify_otp_view,
)
from .portal_views import (
    portal_available_slots_view,
    portal_book_view,
    portal_chat_mark_read_view,
    portal_chat_messages_view,
    portal_me_view,
    portal_role_view,
    portal_topup_view,
)

router = DefaultRouter()
router.register(r'patients', PatientViewSet, basename='patient')
router.register(r'appointments', AppointmentViewSet, basename='appointment')
router.register(r'treatments', TreatmentViewSet, basename='treatment')
router.register(r'payments', PaymentViewSet, basename='payment')
router.register(r'services', DentalServiceViewSet, basename='service')
router.register(r'banners', PromoBannerViewSet, basename='banner')
router.register(r'members', ClinicMemberViewSet, basename='member')

urlpatterns = [
    path('health/', health_check, name='health-check'),
    path('call/', carrier_call_redirect_view, name='carrier-call-redirect'),
    path('stats/revenue/', revenue_stats_view, name='revenue-stats'),
    path('profile/', clinic_profile_view, name='clinic-profile'),
    path('clinic-profile/', clinic_profile_view, name='clinic-profile-alias'),
    path('integrations/', clinic_integrations_view, name='clinic-integrations'),
    path('integrations/register-webhook/', register_clinic_webhook_view, name='clinic-register-webhook'),
    path('subscription/', clinic_subscription_view, name='clinic-subscription'),
    path('subscription/checkout/', subscription_checkout_view, name='clinic-subscription-checkout'),
    path('billing/payme/webhook/', billing_payme_webhook_view, name='billing-payme-webhook'),
    path('billing/click/webhook/', billing_click_webhook_view, name='billing-click-webhook'),
    path('clinics/register/', clinic_register_view, name='clinic-register'),
    path('auth/login/', web_auth_login_view, name='web-auth-login'),
    path('auth/request-otp/', web_auth_request_otp_view, name='web-auth-request-otp'),
    path('auth/verify-otp/', web_auth_verify_otp_view, name='web-auth-verify-otp'),
    path('auth/me/', web_auth_me_view, name='web-auth-me'),
    path('auth/logout/', web_auth_logout_view, name='web-auth-logout'),
    path('portal/services/', portal_services_view, name='portal-services'),
    path('portal/doctors/', portal_doctors_view, name='portal-doctors'),
    path('telegram/webhook/', telegram_webhook, name='telegram-webhook'),
    path('telegram/webhook/<slug:clinic_slug>/', telegram_webhook, name='telegram-webhook-clinic'),
    path('telegram/link-webapp/', telegram_link_webapp, name='telegram-link-webapp'),
    path('portal/role/', portal_role_view, name='portal-role'),
    path('portal/me/', portal_me_view, name='portal-me'),
    path('portal/available-slots/', portal_available_slots_view, name='portal-available-slots'),
    path('portal/book/', portal_book_view, name='portal-book'),
    path('portal/topup/', portal_topup_view, name='portal-topup'),
    path('portal/chat/messages/', portal_chat_messages_view, name='portal-chat-messages'),
    path('portal/chat/mark-read/', portal_chat_mark_read_view, name='portal-chat-mark-read'),
    path('chat/threads/', dentist_chat_threads_view, name='dentist-chat-threads'),
    path('chat/messages/', dentist_chat_messages_view, name='dentist-chat-messages'),
    path('chat/mark-read/', dentist_chat_mark_read_view, name='dentist-chat-mark-read'),
    path('payments/payme/webhook/', payme_webhook_view, name='payme-webhook'),
    path('payments/payme/<slug:clinic_slug>/webhook/', payme_webhook_view, name='payme-webhook-clinic'),
    path('payments/click/webhook/', click_webhook_view, name='click-webhook'),
    path('payments/click/<slug:clinic_slug>/webhook/', click_webhook_view, name='click-webhook-clinic'),
    path('', include(router.urls)),
]
