from django.http import JsonResponse

from .models import Clinic, StaffAuthSession

CLINIC_HEADER = 'X-Clinic-Slug'
EXEMPT_PREFIXES = (
    '/admin/',
    '/static/',
    '/api/health/',
    '/api/call/',
    '/api/billing/',
    '/api/clinics/register/',
    '/api/auth/',
)


def _extract_bearer_token(request):
    auth_header = ''
    if hasattr(request, 'headers'):
        auth_header = request.headers.get('Authorization', '') or ''
    if not auth_header and hasattr(request, 'META'):
        auth_header = request.META.get('HTTP_AUTHORIZATION', '') or ''
    if auth_header.startswith('Bearer '):
        return auth_header[7:].strip()
    return ''


def extract_clinic_slug(request):
    """Extract normalized clinic slug from X-Clinic-Slug header or ?clinic= query param."""
    raw_slug = ''
    if hasattr(request, 'headers'):
        raw_slug = request.headers.get(CLINIC_HEADER, '') or ''
    if not raw_slug and hasattr(request, 'GET'):
        raw_slug = request.GET.get('clinic', '') or ''
    return str(raw_slug).strip().lower()


def get_request_clinic(request):
    """Return resolved Clinic tenant for request (falls back to default clinic if absent)."""
    clinic = getattr(request, 'clinic', None)
    if clinic is not None:
        return clinic

    slug = extract_clinic_slug(request)
    if slug:
        clinic = Clinic.objects.filter(slug=slug, is_active=True).first()
        if clinic is not None:
            request.clinic = clinic
            return clinic

    clinic = Clinic.get_default()
    request.clinic = clinic
    return clinic


class ClinicTenantMiddleware:
    """
    Resolves `request.clinic` for API requests based on `X-Clinic-Slug` header
    (or `?clinic=<slug>` query param), or active Bearer web session, defaulting
    to the `'default'` clinic.
    """

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        path = request.path or ''
        if not path.startswith('/api/') or any(path.startswith(prefix) for prefix in EXEMPT_PREFIXES):
            return self.get_response(request)

        slug = extract_clinic_slug(request)
        if slug:
            clinic = Clinic.objects.filter(slug=slug, is_active=True).first()
            if clinic is None:
                return JsonResponse(
                    {'error': "Klinika topilmadi yoki faol emas."},
                    status=404,
                )
        else:
            bearer_token = _extract_bearer_token(request)
            session = StaffAuthSession.resolve_token(bearer_token) if bearer_token else None
            if session is not None:
                request._web_auth_session = session
                request._web_auth_session_checked = True
                request.clinic_member = session.member
                request._clinic_member_resolved = True
                clinic = session.clinic
            else:
                clinic = Clinic.get_default()

        request.clinic = clinic
        return self.get_response(request)
