from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import (
    PatientViewSet,
    AppointmentViewSet,
    TreatmentViewSet,
    PaymentViewSet,
    DentalServiceViewSet,
    PromoBannerViewSet,
    clinic_profile_view,
    click_webhook_view,
    health_check,
    payme_webhook_view,
    portal_services_view,
    revenue_stats_view,
)
from .telegram_views import telegram_link_webapp, telegram_webhook
from .portal_views import (
    portal_available_slots_view,
    portal_book_view,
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

urlpatterns = [
    path('health/', health_check, name='health-check'),
    path('stats/revenue/', revenue_stats_view, name='revenue-stats'),
    path('profile/', clinic_profile_view, name='clinic-profile'),
    path('clinic-profile/', clinic_profile_view, name='clinic-profile-alias'),
    path('portal/services/', portal_services_view, name='portal-services'),
    path('telegram/webhook/', telegram_webhook, name='telegram-webhook'),
    path('telegram/link-webapp/', telegram_link_webapp, name='telegram-link-webapp'),
    path('portal/role/', portal_role_view, name='portal-role'),
    path('portal/me/', portal_me_view, name='portal-me'),
    path('portal/available-slots/', portal_available_slots_view, name='portal-available-slots'),
    path('portal/book/', portal_book_view, name='portal-book'),
    path('portal/topup/', portal_topup_view, name='portal-topup'),
    path('payments/payme/webhook/', payme_webhook_view, name='payme-webhook'),
    path('payments/click/webhook/', click_webhook_view, name='click-webhook'),
    path('', include(router.urls)),
]
