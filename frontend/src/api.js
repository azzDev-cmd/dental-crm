import axios from 'axios';
import {
  normalizeDateForApi,
  normalizePatientSearchParam,
  normalizeTelegramUsernameForApi,
  normalizeUzbekPhoneForApi,
} from './utils/inputFormatters';

const PRODUCTION_API_URL = 'https://dental-crm-backend-516l.onrender.com/api';
const configuredApiUrl = import.meta.env.VITE_API_URL
  ?.trim()
  .replace('dental-crm-backend-5161.onrender.com', 'dental-crm-backend-516l.onrender.com');
const apiUrl = (configuredApiUrl || PRODUCTION_API_URL).replace(/\/+$/, '');
export const API_BASE_URL = /\/api$/i.test(apiUrl) ? apiUrl : `${apiUrl}/api`;

export const PATIENTS_CACHE_STORAGE_KEY = 'cached_patients';
export const PATIENT_DETAILS_CACHE_STORAGE_KEY = 'cached_patient_details';
export const DASHBOARD_CACHE_STORAGE_KEY = 'cached_dashboard';
export const CLINIC_PROFILE_CACHE_STORAGE_KEY = 'clinic_profile_cache';
export const PORTAL_ROLE_CACHE_STORAGE_KEY = 'cached_portal_role';
export const PORTAL_ME_CACHE_STORAGE_KEY = 'cached_portal_me';
export const REVENUE_STATS_CACHE_STORAGE_KEY = 'cached_revenue_stats';

const scopedCacheKey = (baseKey) => `${baseKey}::${getActiveClinicSlug() || 'default'}`;

export const clearTenantLocalCaches = () => {
  if (typeof window === 'undefined') return;
  const bases = [
    PATIENTS_CACHE_STORAGE_KEY,
    PATIENT_DETAILS_CACHE_STORAGE_KEY,
    DASHBOARD_CACHE_STORAGE_KEY,
    CLINIC_PROFILE_CACHE_STORAGE_KEY,
    PORTAL_ROLE_CACHE_STORAGE_KEY,
    PORTAL_ME_CACHE_STORAGE_KEY,
    REVENUE_STATS_CACHE_STORAGE_KEY,
    'cached_chat_messages_v1',
    'cached_chat_threads_v1',
    'dental_crm_services_v1',
  ];
  try {
    for (const base of bases) {
      window.localStorage.removeItem(scopedCacheKey(base));
      window.localStorage.removeItem(base);
    }
  } catch {
    // ignore storage errors
  }
};

export const getCachedPortalRole = (telegramUserId) => {
  if (!telegramUserId) return null;
  try {
    const raw = window.localStorage.getItem(scopedCacheKey(PORTAL_ROLE_CACHE_STORAGE_KEY));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const role = parsed?.[String(telegramUserId)];
    return role === 'patient' || role === 'dentist' ? role : null;
  } catch {
    return null;
  }
};

export const saveCachedPortalRole = (telegramUserId, role) => {
  if (!telegramUserId || (role !== 'patient' && role !== 'dentist')) return;
  try {
    const key = scopedCacheKey(PORTAL_ROLE_CACHE_STORAGE_KEY);
    const raw = window.localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : {};
    const existing = parsed && typeof parsed === 'object' ? parsed : {};
    window.localStorage.setItem(
      key,
      JSON.stringify({ ...existing, [String(telegramUserId)]: role })
    );
  } catch {
    // ignore storage quota errors
  }
};

export const getCachedPortalMe = (telegramUserId) => {
  if (!telegramUserId) return null;
  try {
    const raw = window.localStorage.getItem(scopedCacheKey(PORTAL_ME_CACHE_STORAGE_KEY));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const data = parsed?.[String(telegramUserId)];
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  }
};

export const saveCachedPortalMe = (telegramUserId, data) => {
  if (!telegramUserId || !data || typeof data !== 'object') return;
  try {
    const key = scopedCacheKey(PORTAL_ME_CACHE_STORAGE_KEY);
    const raw = window.localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : {};
    const existing = parsed && typeof parsed === 'object' ? parsed : {};
    window.localStorage.setItem(
      key,
      JSON.stringify({ ...existing, [String(telegramUserId)]: data })
    );
  } catch {
    // ignore storage quota errors
  }
};

export const getCachedRevenueStats = (cacheKey) => {
  if (!cacheKey) return null;
  try {
    const raw = window.localStorage.getItem(scopedCacheKey(REVENUE_STATS_CACHE_STORAGE_KEY));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const entry = parsed?.[cacheKey];
    return entry && typeof entry === 'object' ? entry : null;
  } catch {
    return null;
  }
};

export const saveCachedRevenueStats = (cacheKey, data) => {
  if (!cacheKey || !data || typeof data !== 'object') return;
  try {
    const key = scopedCacheKey(REVENUE_STATS_CACHE_STORAGE_KEY);
    const raw = window.localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : {};
    const existing = parsed && typeof parsed === 'object' ? parsed : {};
    const next = { ...existing, [cacheKey]: data };
    const keys = Object.keys(next);
    if (keys.length > 18) {
      delete next[keys[0]];
    }
    window.localStorage.setItem(key, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
};

export const getCachedProfile = () => {
  try {
    const raw = window.localStorage.getItem(scopedCacheKey(CLINIC_PROFILE_CACHE_STORAGE_KEY));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (error) {
    console.warn('Could not read cached clinic profile:', error);
    return null;
  }
};

export const saveCachedProfile = (profile) => {
  if (!profile || typeof profile !== 'object') return;
  try {
    window.localStorage.setItem(scopedCacheKey(CLINIC_PROFILE_CACHE_STORAGE_KEY), JSON.stringify(profile));
  } catch (error) {
    console.warn('Could not save cached clinic profile:', error);
  }
};

export const getCachedPatients = () => {
  try {
    const raw = window.localStorage.getItem(scopedCacheKey(PATIENTS_CACHE_STORAGE_KEY));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    console.warn('Could not read cached patients:', error);
    return [];
  }
};

export const saveCachedPatients = (patientsList) => {
  if (!Array.isArray(patientsList)) return;
  try {
    window.localStorage.setItem(scopedCacheKey(PATIENTS_CACHE_STORAGE_KEY), JSON.stringify(patientsList));
  } catch (error) {
    console.warn('Could not save cached patients:', error);
  }
};

export const getCachedPatientDetail = (patientId) => {
  if (!patientId) return null;
  try {
    const raw = window.localStorage.getItem(scopedCacheKey(PATIENT_DETAILS_CACHE_STORAGE_KEY));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed[String(patientId)] || null : null;
  } catch (error) {
    console.warn('Could not read cached patient detail:', error);
    return null;
  }
};

export const saveCachedPatientDetail = (patientDetail) => {
  if (!patientDetail || !patientDetail.id) return;
  try {
    const key = scopedCacheKey(PATIENT_DETAILS_CACHE_STORAGE_KEY);
    const raw = window.localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : {};
    const existing = parsed && typeof parsed === 'object' ? parsed : {};
    const nextCache = {
      ...existing,
      [String(patientDetail.id)]: patientDetail,
    };
    window.localStorage.setItem(key, JSON.stringify(nextCache));
  } catch (error) {
    console.warn('Could not save cached patient detail:', error);
  }
};

export const getCachedDashboard = (date) => {
  try {
    const raw = window.localStorage.getItem(scopedCacheKey(DASHBOARD_CACHE_STORAGE_KEY));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      todayData: parsed.byDate?.[date] || null,
      stats: parsed.stats || null,
      overdueAppointments: Array.isArray(parsed.overdueAppointments)
        ? parsed.overdueAppointments
        : null,
    };
  } catch (error) {
    console.warn('Could not read cached dashboard:', error);
    return null;
  }
};

export const saveCachedDashboard = (date, { todayData, stats, overdueAppointments }) => {
  try {
    const key = scopedCacheKey(DASHBOARD_CACHE_STORAGE_KEY);
    const raw = window.localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : {};
    const existingByDate =
      parsed?.byDate && typeof parsed.byDate === 'object' ? parsed.byDate : {};
    const nextCache = {
      byDate: {
        ...existingByDate,
        ...(date && todayData ? { [date]: todayData } : {}),
      },
      stats: stats ?? parsed?.stats ?? null,
      overdueAppointments: Array.isArray(overdueAppointments)
        ? overdueAppointments
        : (parsed?.overdueAppointments ?? null),
    };
    window.localStorage.setItem(key, JSON.stringify(nextCache));
  } catch (error) {
    console.warn('Could not save cached dashboard:', error);
  }
};

const DEFAULT_REQUEST_TIMEOUT_MS = 20000;
const DEFAULT_MUTATION_TIMEOUT_MS = 30000;
const DEFAULT_MUTATION_MAX_DURATION_MS = 35000;
const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: DEFAULT_REQUEST_TIMEOUT_MS,
  headers: {
    Accept: 'application/json',
  },
});

export const ACTIVE_CLINIC_SLUG_STORAGE_KEY = 'active_clinic_slug';
export const WEB_AUTH_TOKEN_STORAGE_KEY = 'web_auth_token_v1';

export const getWebAuthToken = () => {
  if (typeof window === 'undefined') return '';
  try {
    return (window.localStorage.getItem(WEB_AUTH_TOKEN_STORAGE_KEY) || '').trim();
  } catch {
    return '';
  }
};

export const saveWebAuthToken = (token) => {
  if (typeof window === 'undefined') return;
  try {
    if (token) {
      window.localStorage.setItem(WEB_AUTH_TOKEN_STORAGE_KEY, String(token).trim());
    } else {
      window.localStorage.removeItem(WEB_AUTH_TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
};

export const clearWebAuthToken = () => saveWebAuthToken('');

export const setActiveClinicSlug = (slug) => {
  if (typeof window === 'undefined') return;
  try {
    const cleaned = String(slug || '').trim().toLowerCase();
    if (cleaned) {
      window.localStorage.setItem(ACTIVE_CLINIC_SLUG_STORAGE_KEY, cleaned);
    }
  } catch {
    // ignore storage errors
  }
};

export const getActiveClinicSlug = () => {
  if (typeof window === 'undefined') return '';
  try {
    const querySlug = new URLSearchParams(window.location.search).get('clinic')?.trim().toLowerCase();
    if (querySlug) {
      window.localStorage.setItem(ACTIVE_CLINIC_SLUG_STORAGE_KEY, querySlug);
      return querySlug;
    }
    return (window.localStorage.getItem(ACTIVE_CLINIC_SLUG_STORAGE_KEY) || '').trim().toLowerCase();
  } catch {
    return '';
  }
};

api.interceptors.request.use((config) => {
  const nextHeaders = config.headers || {};
  if (!nextHeaders['X-Telegram-Init-Data'] && typeof window !== 'undefined') {
    const tgInitData = window.Telegram?.WebApp?.initData || '';
    if (tgInitData) {
      nextHeaders['X-Telegram-Init-Data'] = tgInitData;
    }
  }
  if (!nextHeaders['X-Telegram-Init-Data'] && !nextHeaders.Authorization) {
    const webToken = getWebAuthToken();
    if (webToken) {
      nextHeaders.Authorization = `Bearer ${webToken}`;
    }
  }
  if (!nextHeaders['X-Clinic-Slug']) {
    const clinicSlug = getActiveClinicSlug();
    if (clinicSlug) {
      nextHeaders['X-Clinic-Slug'] = clinicSlug;
    }
  }
  config.headers = nextHeaders;
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (
      typeof window !== 'undefined' &&
      error?.response?.status === 402 &&
      error?.response?.data?.code === 'subscription_expired'
    ) {
      window.dispatchEvent(new CustomEvent('dental:subscription-expired'));
    }
    return Promise.reject(error);
  }
);

const DEFAULT_RETRY_COUNT = 1;
const DEFAULT_RETRY_DELAY_MS = 800;
const DEFAULT_MUTATION_RETRY_DELAY_MS = 1000;
const DEFAULT_MAX_DURATION_MS = 42000;

const isCanceledError = (error, signal) =>
  Boolean(signal?.aborted) || error?.code === 'ERR_CANCELED' || error?.name === 'CanceledError';

const shouldRetryRequest = (error, signal, retryOnTimeout = true) => {
  if (isCanceledError(error, signal)) return false;
  if (error?.code === 'ECONNABORTED') return retryOnTimeout;
  const status = error?.response?.status;
  if (!status) return true; // network error
  return status >= 500 || status === 429;
};

const sleepWithSignal = (ms, signal) =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new axios.CanceledError('Request canceled'));
      return;
    }

    const onAbort = () => {
      clearTimeout(timerId);
      reject(new axios.CanceledError('Request canceled'));
    };

    const timerId = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);

    signal?.addEventListener('abort', onAbort, { once: true });
  });

export const withRetry = async (
  requestFn,
  {
    retries = DEFAULT_RETRY_COUNT,
    delayMs = DEFAULT_RETRY_DELAY_MS,
    maxDurationMs = DEFAULT_MAX_DURATION_MS,
    retryOnTimeout = true,
    signal,
  } = {}
) => {
  const deadlineController = new AbortController();
  let deadlineExceeded = false;

  const onExternalAbort = () => deadlineController.abort();
  if (signal?.aborted) {
    throw new axios.CanceledError('Request canceled');
  }
  signal?.addEventListener('abort', onExternalAbort, { once: true });

  const deadlineTimer = setTimeout(() => {
    deadlineExceeded = true;
    deadlineController.abort();
  }, maxDurationMs);

  let attempt = 0;
  try {
    while (true) {
      try {
        return await requestFn(deadlineController.signal);
      } catch (error) {
        if (deadlineExceeded && !signal?.aborted) {
          throw new axios.AxiosError(
            `Request exceeded ${Math.round(maxDurationMs / 1000)}s limit`,
            'ECONNABORTED'
          );
        }
        if (attempt >= retries || !shouldRetryRequest(error, signal, retryOnTimeout)) {
          throw error;
        }
        attempt += 1;
        await sleepWithSignal(delayMs, deadlineController.signal);
      }
    }
  } catch (error) {
    if (deadlineExceeded && !signal?.aborted) {
      throw new axios.AxiosError(
        `Request exceeded ${Math.round(maxDurationMs / 1000)}s limit`,
        'ECONNABORTED'
      );
    }
    throw error;
  } finally {
    clearTimeout(deadlineTimer);
    signal?.removeEventListener('abort', onExternalAbort);
  }
};

const runMutationRequest = (requestFn, config = {}) =>
  withRetry(
    (attemptSignal) => requestFn({
      timeout: config.timeout ?? DEFAULT_MUTATION_TIMEOUT_MS,
      ...(attemptSignal ? { signal: attemptSignal } : {}),
    }),
    {
      retries: config.retries ?? DEFAULT_RETRY_COUNT,
      delayMs: config.retryDelayMs ?? DEFAULT_MUTATION_RETRY_DELAY_MS,
      maxDurationMs: config.maxDurationMs ?? DEFAULT_MUTATION_MAX_DURATION_MS,
      retryOnTimeout: config.retryOnTimeout ?? true,
      signal: config.signal,
    }
  );

const noCacheParams = (params = {}, config = {}, attemptSignal) => {
  const {
    retries: _retries,
    retryDelayMs: _retryDelayMs,
    maxDurationMs: _maxDurationMs,
    ...axiosConfig
  } = config;
  return {
    ...axiosConfig,
    ...(attemptSignal ? { signal: attemptSignal } : {}),
    params: {
      ...params,
      _t: Date.now(),
    },
  };
};

let overdueEndpointSupported = true;
let dashboardEndpointSupported = true;

const normalizeMoneyAmountString = (value) => {
  const cleaned = String(value ?? '').trim().replace(/\s+/g, '');
  if (!cleaned) return '';
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(cleaned)) {
    return cleaned.replace(/,/g, '');
  }
  return cleaned.replace(',', '.');
};

export const dentalApi = {
  // Statistika
  getStats: async (date, config = {}, doctorId = null) => {
    try {
      const params = {
        ...(date ? { date } : {}),
        ...(doctorId && doctorId !== 'all' ? { doctor: doctorId } : {}),
      };
      const response = await withRetry(
        (attemptSignal) =>
          api.get('/appointments/stats/', noCacheParams(params, config, attemptSignal)),
        {
          retries: config.retries ?? 1,
          delayMs: config.retryDelayMs,
          maxDurationMs: config.maxDurationMs,
          signal: config.signal,
        }
      );
      if (response?.data && typeof response.data === 'object' && (!doctorId || doctorId === 'all')) {
        saveCachedDashboard(date, { stats: response.data });
      }
      return response;
    } catch (error) {
      if (!isCanceledError(error, config.signal)) {
        const cached = getCachedDashboard(date);
        if (cached?.stats && error && typeof error === 'object') {
          error.cachedStats = cached.stats;
        }
      }
      throw error;
    }
  },
  getRevenueStats: async (params = {}, config = {}) => {
    const cacheKey = `${params.period || 'monthly'}:${params.month || ''}:${params.year || ''}`;
    try {
      const response = await withRetry(
        (attemptSignal) =>
          api.get('/stats/revenue/', noCacheParams(params, config, attemptSignal)),
        {
          retries: config.retries ?? 1,
          delayMs: config.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS,
          maxDurationMs: config.maxDurationMs ?? DEFAULT_MAX_DURATION_MS,
          signal: config.signal,
        }
      );
      if (response?.data && typeof response.data === 'object') {
        saveCachedRevenueStats(cacheKey, response.data);
      }
      return response;
    } catch (error) {
      if (!isCanceledError(error, config.signal)) {
        const cached = getCachedRevenueStats(cacheKey);
        if (cached && error && typeof error === 'object') {
          error.cachedRevenueStats = cached;
        }
      }
      throw error;
    }
  },

  // Bugungi va haftalik qabullar
  getTodayAppointments: (config = {}) =>
    withRetry(
      (attemptSignal) =>
        api.get('/appointments/today/', noCacheParams({}, config, attemptSignal)),
      {
        retries: config.retries ?? 1,
        delayMs: config.retryDelayMs,
        maxDurationMs: config.maxDurationMs,
        signal: config.signal,
      }
    ),
  getAppointmentsForDate: async (date, config = {}) => {
    try {
      const response = await withRetry(
        (attemptSignal) =>
          api.get('/appointments/', noCacheParams({ date }, config, attemptSignal)),
        {
          retries: config.retries ?? 1,
          delayMs: config.retryDelayMs,
          maxDurationMs: config.maxDurationMs,
          signal: config.signal,
        }
      );
      if (date && response?.data) {
        const appointments = Array.isArray(response.data)
          ? response.data
          : response.data?.results;
        if (Array.isArray(appointments)) {
          saveCachedDashboard(date, {
            todayData: {
              date,
              count: response.data.count ?? appointments.length,
              results: appointments,
            },
          });
        }
      }
      return response;
    } catch (error) {
      if (!isCanceledError(error, config.signal)) {
        const cached = getCachedDashboard(date);
        if (cached?.todayData && error && typeof error === 'object') {
          error.cachedTodayData = cached.todayData;
        }
      }
      throw error;
    }
  },
  getWeekAppointments: (config = {}) =>
    withRetry(
      (attemptSignal) =>
        api.get('/appointments/this_week/', noCacheParams({}, config, attemptSignal)),
      {
        retries: config.retries ?? 1,
        delayMs: config.retryDelayMs,
        maxDurationMs: config.maxDurationMs,
        signal: config.signal,
      }
    ),
  getDashboard: async (date, config = {}, doctorId = null) => {
    if (dashboardEndpointSupported) {
      try {
        const params = {
          ...(date ? { date } : {}),
          ...(doctorId && doctorId !== 'all' ? { doctor: doctorId } : {}),
        };
        const response = await withRetry(
          (attemptSignal) =>
            api.get(
              '/appointments/dashboard/',
              noCacheParams(params, config, attemptSignal)
            ),
          {
            retries: config.retries ?? 1,
            delayMs: config.retryDelayMs,
            maxDurationMs: config.maxDurationMs,
            signal: config.signal,
          }
        );
        const payload = response?.data;
        if (date && payload && (!doctorId || doctorId === 'all')) {
          saveCachedDashboard(date, {
            todayData: payload.appointments || null,
            stats: payload.stats || null,
            overdueAppointments: Array.isArray(payload.overdue?.results)
              ? payload.overdue.results
              : undefined,
          });
        }
        return response;
      } catch (error) {
        if (error?.response?.status !== 404) {
          throw error;
        }
        dashboardEndpointSupported = false;
      }
    }
    return null;
  },
  getOverdueAppointments: async (config = {}) => {
    if (overdueEndpointSupported) {
      try {
        return await withRetry(
          (attemptSignal) =>
            api.get('/appointments/overdue/', noCacheParams({}, config, attemptSignal)),
          {
            retries: config.retries ?? 0,
            delayMs: config.retryDelayMs,
            maxDurationMs: config.maxDurationMs,
            signal: config.signal,
          }
        );
      } catch (error) {
        if (error?.response?.status !== 404) {
          throw error;
        }
        overdueEndpointSupported = false;
      }
    }
    const fallbackRes = await api.get('/appointments/', noCacheParams({}, config, config.signal));
    const all = Array.isArray(fallbackRes.data)
      ? fallbackRes.data
      : fallbackRes.data?.results || [];
    const nowMs = Date.now();
    const parseApptTimeMs = (raw) => {
      if (!raw) return NaN;
      return new Date(String(raw).trim().replace(' ', 'T')).getTime();
    };
    const overdue = all
      .filter((item) => {
        if (!item?.appointment_time) return false;
        if (item.status === 'COMPLETED' || item.status === 'CANCELLED') return false;
        const startMs = parseApptTimeMs(item.appointment_time);
        if (Number.isNaN(startMs)) return false;
        const durationMs = Math.max(15, Number(item.duration_minutes) || 30) * 60 * 1000;
        return startMs + durationMs <= nowMs;
      })
      .sort((a, b) => parseApptTimeMs(b.appointment_time) - parseApptTimeMs(a.appointment_time));
    return {
      ...fallbackRes,
      data: { count: overdue.length, results: overdue },
    };
  },

  // Qabul holatini o'zgartirish (PENDING, CONFIRMED, COMPLETED, CANCELLED)
  updateAppointmentStatus: (id, status, config = {}) =>
    runMutationRequest(
      (reqConfig) => api.patch(`/appointments/${id}/status/`, { status }, reqConfig),
      config
    ),
  updateAppointment: (id, data, config = {}) =>
    runMutationRequest(
      (reqConfig) => api.patch(`/appointments/${id}/`, data, reqConfig),
      config
    ),
  cancelAppointment: (id, config = {}) =>
    runMutationRequest(
      (reqConfig) => api.post(`/appointments/${id}/cancel/`, {}, reqConfig),
      config
    ),
  deleteAppointment: (id, config = {}) =>
    runMutationRequest(
      (reqConfig) => api.delete(`/appointments/${id}/`, reqConfig),
      config
    ),
  sendAppointmentReminder: (id, initData, config = {}) =>
    runMutationRequest(
      (reqConfig) => api.post(
        `/appointments/${id}/send-reminder/`,
        {},
        {
          ...reqConfig,
          headers: { 'X-Telegram-Init-Data': initData || '' },
        }
      ),
      { retryOnTimeout: false, timeout: config.timeout ?? 25000, ...config }
    ),
  generatePatientTelegramLink: (patientId, config = {}) =>
    runMutationRequest(
      (reqConfig) => api.post(`/patients/${patientId}/telegram-link/`, {}, reqConfig),
      { retryOnTimeout: false, ...config }
    ),
  linkTelegramWebApp: (startParam, initData, config = {}) =>
    runMutationRequest(
      (reqConfig) => api.post(
        '/telegram/link-webapp/',
        { start_param: startParam || '' },
        {
          ...reqConfig,
          headers: { 'X-Telegram-Init-Data': initData || '' },
        }
      ),
      { retryOnTimeout: false, timeout: config.timeout ?? 15000, ...config }
    ),

  // Yangi qabul yaratish
  createAppointment: (data, config = {}) =>
    runMutationRequest(
      (reqConfig) => api.post('/appointments/', data, reqConfig),
      { retryOnTimeout: false, ...config }
    ),

  // Bemorlar
  getPatients: async (search = '', config = {}) => {
    const normalizedSearch = normalizePatientSearchParam(search);
    try {
      const response = await withRetry(
        (attemptSignal) => api.get(
          '/patients/',
          noCacheParams(normalizedSearch ? { search: normalizedSearch } : {}, config, attemptSignal)
        ),
        {
          retries: config.retries ?? 1,
          delayMs: config.retryDelayMs,
          maxDurationMs: config.maxDurationMs,
          signal: config.signal,
        }
      );
      if (!normalizedSearch) {
        const list = Array.isArray(response.data) ? response.data : response.data?.results;
        if (Array.isArray(list)) {
          saveCachedPatients(list);
        }
      }
      return response;
    } catch (error) {
      if (!isCanceledError(error, config.signal)) {
        const cached = getCachedPatients();
        if (cached.length > 0 && error && typeof error === 'object') {
          error.cachedPatients = cached;
        }
      }
      throw error;
    }
  },
  getPatient: async (id, config = {}) => {
    const detailTimeout = config.timeout ?? DEFAULT_REQUEST_TIMEOUT_MS;
    const detailMaxDuration = config.maxDurationMs ?? DEFAULT_MAX_DURATION_MS;
    try {
      const response = await withRetry(
        (attemptSignal) => api.get(
          `/patients/${id}/`,
          noCacheParams({}, { timeout: detailTimeout, ...config }, attemptSignal)
        ),
        {
          retries: config.retries ?? DEFAULT_RETRY_COUNT,
          delayMs: config.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS,
          maxDurationMs: detailMaxDuration,
          signal: config.signal,
        }
      );
      if (response?.data?.id) {
        saveCachedPatientDetail(response.data);
      }
      return response;
    } catch (error) {
      if (!isCanceledError(error, config.signal)) {
        const cached = getCachedPatientDetail(id);
        if (cached && error && typeof error === 'object') {
          error.cachedPatientDetail = cached;
        }
      }
      throw error;
    }
  },
  getPatientDetail: (id, config = {}) => dentalApi.getPatient(id, config),
  getPatientTeeth: (patientId, config = {}) =>
    withRetry(
      (attemptSignal) => api.get(
        `/patients/${patientId}/teeth/`,
        noCacheParams({}, { timeout: config.timeout ?? DEFAULT_REQUEST_TIMEOUT_MS, ...config }, attemptSignal)
      ),
      {
        retries: config.retries ?? DEFAULT_RETRY_COUNT,
        delayMs: config.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS,
        maxDurationMs: config.maxDurationMs ?? DEFAULT_MAX_DURATION_MS,
        signal: config.signal,
      }
    ),
  updatePatientTooth: async (patientId, data, config = {}) => {
    const mutationConfig = {
      timeout: config.timeout ?? 45000,
      maxDurationMs: config.maxDurationMs ?? 60000,
      ...config,
    };
    const payload = {
      tooth_number: Number(data?.tooth_number),
      status: String(data?.status || 'healthy').trim().toLowerCase(),
      note: data?.note ? String(data.note).trim() : '',
    };
    try {
      return await runMutationRequest(
        (reqConfig) => api.patch(`/patients/${patientId}/teeth/`, payload, reqConfig),
        mutationConfig
      );
    } catch (error) {
      if (error?.response?.status === 405) {
        return runMutationRequest(
          (reqConfig) => api.post(`/patients/${patientId}/teeth/`, payload, reqConfig),
          mutationConfig
        );
      }
      throw error;
    }
  },
  getPatientAppointments: (patientId, config = {}) =>
    withRetry(
      (attemptSignal) => api.get(
        '/appointments/',
        noCacheParams(
          { patient: patientId },
          { timeout: config.timeout ?? DEFAULT_REQUEST_TIMEOUT_MS, ...config },
          attemptSignal
        )
      ),
      {
        retries: config.retries ?? DEFAULT_RETRY_COUNT,
        delayMs: config.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS,
        maxDurationMs: config.maxDurationMs ?? DEFAULT_MAX_DURATION_MS,
        signal: config.signal,
      }
    ),
  createPatient: (data, config = {}) =>
    runMutationRequest(
      (reqConfig) => api.post('/patients/', {
        ...data,
        ...(data.phone !== undefined ? { phone: normalizeUzbekPhoneForApi(data.phone) } : {}),
        ...(data.telegram_username !== undefined
          ? { telegram_username: normalizeTelegramUsernameForApi(data.telegram_username) }
          : {}),
        ...(data.birth_date !== undefined
          ? { birth_date: normalizeDateForApi(data.birth_date) }
          : {}),
      }, reqConfig),
      { retryOnTimeout: false, ...config }
    ),

  // Bemor uchun rejalashtirilgan xizmat
  planPatientService: (data, config = {}) =>
    runMutationRequest(
      (reqConfig) => api.post('/appointments/plan-service/', data, reqConfig),
      { retryOnTimeout: false, ...config }
    ),
  updateTreatmentStatus: async (id, status, config = {}) => {
    try {
      return await runMutationRequest(
        (reqConfig) => api.patch(`/treatments/${id}/`, { status }, reqConfig),
        config
      );
    } catch (error) {
      if (error?.response?.status === 405 && status === 'COMPLETED') {
        return runMutationRequest(
          (reqConfig) => api.post(`/treatments/${id}/complete/`, {}, reqConfig),
          config
        );
      }
      throw error;
    }
  },
  updateTreatment: (id, data, config = {}) =>
    runMutationRequest(
      (reqConfig) => api.patch(`/treatments/${id}/`, data, reqConfig),
      config
    ),
  updateTreatmentPrice: (id, price, config = {}) => {
    const raw = String(price ?? '').trim().replace(/\s+/g, '');
    const normalizedPrice = raw.replace(/,/g, (match, offset, full) => {
      const after = full.slice(offset + 1);
      return /^\d{3}(?:,\d{3})*(?:\.\d+)?$/.test(after) ? '' : '.';
    });
    return runMutationRequest(
      (reqConfig) => api.patch(`/treatments/${id}/`, { price: normalizedPrice }, reqConfig),
      config
    );
  },

  // Klinika xizmatlari va umumiy narxlar katalogi
  getServices: (params = {}, config = {}) =>
    withRetry(
      (attemptSignal) => api.get('/services/', noCacheParams(params, config, attemptSignal)),
      {
        retries: config.retries ?? DEFAULT_RETRY_COUNT,
        delayMs: config.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS,
        maxDurationMs: config.maxDurationMs ?? DEFAULT_MAX_DURATION_MS,
        signal: config.signal,
      }
    ),
  createService: (data, config = {}) =>
    runMutationRequest(
      (reqConfig) => api.post('/services/', data, reqConfig),
      { retryOnTimeout: false, ...config }
    ),
  updateService: (id, data, config = {}) =>
    runMutationRequest(
      (reqConfig) => api.patch(`/services/${id}/`, data, reqConfig),
      config
    ),
  deleteService: (id, config = {}) =>
    runMutationRequest(
      (reqConfig) => api.delete(`/services/${id}/`, reqConfig),
      config
    ),

  // Patient Portal aksiya va yangilik bannerlari
  getBanners: (params = {}, config = {}) =>
    withRetry(
      (attemptSignal) => api.get('/banners/', noCacheParams(params, config, attemptSignal)),
      {
        retries: config.retries ?? DEFAULT_RETRY_COUNT,
        delayMs: config.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS,
        maxDurationMs: config.maxDurationMs ?? DEFAULT_MAX_DURATION_MS,
        signal: config.signal,
      }
    ),
  createBanner: (data, config = {}) =>
    runMutationRequest(
      (reqConfig) => api.post('/banners/', data, reqConfig),
      { retryOnTimeout: false, ...config }
    ),
  updateBanner: (id, data, config = {}) =>
    runMutationRequest(
      (reqConfig) => api.patch(`/banners/${id}/`, data, reqConfig),
      config
    ),
  deleteBanner: (id, config = {}) =>
    runMutationRequest(
      (reqConfig) => api.delete(`/banners/${id}/`, reqConfig),
      config
    ),

  // Bemor balansi va xizmat to'lovlari
  createPayment: (data, config = {}) =>
    runMutationRequest(
      (reqConfig) => api.post('/payments/', data, reqConfig),
      { retryOnTimeout: false, ...config }
    ),
  topUpBalance: (data, config = {}) =>
    runMutationRequest(
      (reqConfig) => api.post('/payments/', {
        ...data,
        ...(data?.amount_paid !== undefined
          ? { amount_paid: normalizeMoneyAmountString(data.amount_paid) }
          : {}),
        payment_method: data?.payment_method || 'CASH',
      }, reqConfig),
      { retryOnTimeout: false, ...config }
    ),
  payTreatment: (treatmentId, config = {}) =>
    runMutationRequest(
      (reqConfig) => api.post('/payments/pay-treatment/', { treatment_id: treatmentId }, reqConfig),
      config
    ),

  // Umumiy shifokor / klinika profili
  getProfile: async (config = {}) => {
    try {
      const response = await withRetry(
        (attemptSignal) => api.get('/profile/', noCacheParams({}, config, attemptSignal)),
        {
          retries: config.retries ?? DEFAULT_RETRY_COUNT,
          delayMs: config.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS,
          maxDurationMs: config.maxDurationMs ?? DEFAULT_MAX_DURATION_MS,
          signal: config.signal,
        }
      );
      if (response?.data && typeof response.data === 'object') {
        saveCachedProfile(response.data);
      }
      return response;
    } catch (error) {
      if (!isCanceledError(error, config.signal)) {
        const cached = getCachedProfile();
        if (cached && error && typeof error === 'object') {
          error.cachedProfile = cached;
        }
      }
      throw error;
    }
  },
  updateProfile: async (data, config = {}) => {
    const payload = {
      ...data,
      ...(data.telegram_username !== undefined
        ? { telegram_username: normalizeTelegramUsernameForApi(data.telegram_username) || '' }
        : {}),
    };
    const response = await runMutationRequest(
      (reqConfig) => api.patch('/profile/', payload, reqConfig),
      config
    );
    if (response?.data && typeof response.data === 'object') {
      saveCachedProfile(response.data);
    }
    return response;
  },

  // Mijoz portali (Patient Mini App) API lari
  getPortalRole: (initData, config = {}) =>
    withRetry(
      (attemptSignal) =>
        api.get('/portal/role/', {
          ...noCacheParams({}, config, attemptSignal),
          headers: {
            ...(config.headers || {}),
            'X-Telegram-Init-Data': initData || '',
          },
        }),
      {
        retries: config.retries ?? 1,
        delayMs: config.retryDelayMs ?? 800,
        maxDurationMs: config.maxDurationMs ?? 30000,
        signal: config.signal,
      }
    ),
  getPortalMe: (initData, config = {}) =>
    withRetry(
      (attemptSignal) =>
        api.get('/portal/me/', {
          ...noCacheParams({}, config, attemptSignal),
          headers: {
            ...(config.headers || {}),
            'X-Telegram-Init-Data': initData || '',
          },
        }),
      {
        retries: config.retries ?? DEFAULT_RETRY_COUNT,
        delayMs: config.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS,
        maxDurationMs: config.maxDurationMs ?? DEFAULT_MAX_DURATION_MS,
        signal: config.signal,
      }
    ),
  updatePortalMe: (data, initData, config = {}) =>
    runMutationRequest(
      (reqConfig) =>
        api.patch(
          '/portal/me/',
          {
            ...data,
            ...(data.phone !== undefined ? { phone: normalizeUzbekPhoneForApi(data.phone) || '' } : {}),
            ...(data.birth_date !== undefined
              ? { birth_date: data.birth_date ? normalizeDateForApi(data.birth_date) : null }
              : {}),
          },
          {
            ...reqConfig,
            headers: {
              ...(reqConfig.headers || {}),
              'X-Telegram-Init-Data': initData || '',
            },
          }
        ),
      config
    ),
  getPortalAvailableSlots: (date, duration = 30, initData = '', config = {}, doctorId = null) =>
    api.get('/portal/available-slots/', {
      ...noCacheParams(
        {
          date,
          duration,
          ...(doctorId ? { doctor_id: doctorId } : {}),
        },
        config
      ),
      headers: {
        ...(config.headers || {}),
        'X-Telegram-Init-Data': initData || '',
      },
    }),
  getPortalDoctors: (initData = '', config = {}) =>
    api.get('/portal/doctors/', {
      ...noCacheParams({}, config),
      headers: {
        ...(config.headers || {}),
        'X-Telegram-Init-Data': initData || '',
      },
    }),
  getMembers: (params = {}, config = {}) =>
    api.get('/members/', noCacheParams(params, config)),
  createMember: (data, config = {}) =>
    runMutationRequest((reqConfig) => api.post('/members/', data, reqConfig), config),
  updateMember: (id, data, config = {}) =>
    runMutationRequest((reqConfig) => api.patch(`/members/${id}/`, data, reqConfig), config),
  deleteMember: (id, config = {}) =>
    runMutationRequest((reqConfig) => api.delete(`/members/${id}/`, reqConfig), config),
  getMemberCommissions: (month = '', config = {}) =>
    api.get('/members/commissions/', noCacheParams(month ? { month } : {}, config)),
  getIntegrations: (config = {}) =>
    api.get('/integrations/', noCacheParams({}, config)),
  updateIntegrations: (data, config = {}) =>
    runMutationRequest((reqConfig) => api.patch('/integrations/', data, reqConfig), config),
  registerClinicWebhook: (config = {}) =>
    runMutationRequest((reqConfig) => api.post('/integrations/register-webhook/', {}, reqConfig), config),
  getSubscription: (config = {}) =>
    api.get('/subscription/', noCacheParams({}, config)),
  checkoutSubscription: (data, config = {}) =>
    runMutationRequest(
      (reqConfig) => api.post('/subscription/checkout/', data, reqConfig),
      { retryOnTimeout: false, ...config }
    ),
  registerClinic: (data, config = {}) =>
    runMutationRequest(
      (reqConfig) => api.post('/clinics/register/', data, reqConfig),
      { retryOnTimeout: false, ...config }
    ),
  webLogin: (data, config = {}) =>
    runMutationRequest(
      (reqConfig) => api.post('/auth/login/', data, reqConfig),
      { retryOnTimeout: false, ...config }
    ),
  requestWebOtp: (data, config = {}) =>
    runMutationRequest(
      (reqConfig) => api.post('/auth/request-otp/', data, reqConfig),
      { retryOnTimeout: false, ...config }
    ),
  verifyWebOtp: (data, config = {}) =>
    runMutationRequest(
      (reqConfig) => api.post('/auth/verify-otp/', data, reqConfig),
      { retryOnTimeout: false, ...config }
    ),
  getWebAuthMe: (config = {}) =>
    api.get('/auth/me/', noCacheParams({}, config)),
  webLogout: (config = {}) =>
    runMutationRequest(
      (reqConfig) => api.post('/auth/logout/', {}, reqConfig),
      { retryOnTimeout: false, ...config }
    ),
  bookPortalAppointment: (data, initData, config = {}) =>
    runMutationRequest(
      (reqConfig) =>
        api.post(
          '/portal/book/',
          {
            ...data,
            ...(data.phone ? { phone: normalizeUzbekPhoneForApi(data.phone) || '' } : {}),
          },
          {
            ...reqConfig,
            headers: {
              ...(reqConfig.headers || {}),
              'X-Telegram-Init-Data': initData || '',
            },
          }
        ),
      { retryOnTimeout: false, ...config }
    ),
  topUpPortalBalance: (data, initData, config = {}) =>
    runMutationRequest(
      (reqConfig) =>
        api.post(
          '/portal/topup/',
          {
            ...data,
            ...(data?.amount !== undefined
              ? { amount: normalizeMoneyAmountString(data.amount) }
              : {}),
          },
          {
            ...reqConfig,
            headers: {
              ...(reqConfig.headers || {}),
              'X-Telegram-Init-Data': initData || '',
            },
          }
        ),
      { retryOnTimeout: false, ...config }
    ),

  // Dentist & Patient Chat endpoints (supports fast incremental after_id + conditional check_read)
  getChatThreads: (config = {}) =>
    api.get('/chat/threads/', { timeout: 10000, ...noCacheParams({}, config) }),
  getChatMessages: (patientId, { markRead = true, afterId = null, checkRead = false } = {}, config = {}) => {
    const params = { patient_id: patientId, mark_read: markRead ? '1' : '0' };
    if (afterId !== null && afterId !== undefined) params.after_id = afterId;
    if (checkRead) params.check_read = '1';
    return api.get('/chat/messages/', { timeout: 10000, ...noCacheParams(params, config) });
  },
  sendChatMessage: (patientId, text, config = {}) =>
    api.post('/chat/messages/', { patient_id: patientId, text }, { timeout: 12000, ...config }),
  markChatRead: (patientId, config = {}) =>
    api.post('/chat/mark-read/', { patient_id: patientId }, { timeout: 8000, ...config }),

  getPortalChatMessages: (initData, { markRead = false, afterId = null, checkRead = false } = {}, config = {}) => {
    const params = { mark_read: markRead ? '1' : '0' };
    if (afterId !== null && afterId !== undefined) params.after_id = afterId;
    if (checkRead) params.check_read = '1';
    return api.get('/portal/chat/messages/', {
      timeout: 10000,
      ...noCacheParams(params, config),
      headers: {
        ...(config.headers || {}),
        'X-Telegram-Init-Data': initData || '',
      },
    });
  },
  sendPortalChatMessage: (text, initData, config = {}) =>
    api.post(
      '/portal/chat/messages/',
      { text },
      {
        timeout: 12000,
        ...config,
        headers: {
          ...(config.headers || {}),
          'X-Telegram-Init-Data': initData || '',
        },
      }
    ),
  markPortalChatRead: (initData, config = {}) =>
    api.post(
      '/portal/chat/mark-read/',
      {},
      {
        timeout: 8000,
        ...config,
        headers: {
          ...(config.headers || {}),
          'X-Telegram-Init-Data': initData || '',
        },
      }
    ),
};

const CHAT_MESSAGES_CACHE_KEY = 'cached_chat_messages_v1';
const CHAT_THREADS_CACHE_KEY = 'cached_chat_threads_v1';

export const getCachedChatMessages = (cacheKey) => {
  if (!cacheKey) return [];
  try {
    const raw = window.localStorage.getItem(scopedCacheKey(CHAT_MESSAGES_CACHE_KEY));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    const list = parsed?.[String(cacheKey)];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
};

export const saveCachedChatMessages = (cacheKey, messages) => {
  if (!cacheKey || !Array.isArray(messages)) return;
  try {
    const key = scopedCacheKey(CHAT_MESSAGES_CACHE_KEY);
    const raw = window.localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : {};
    const existing = parsed && typeof parsed === 'object' ? parsed : {};
    const trimmed = messages.filter((m) => m && !String(m.id || '').startsWith('temp-')).slice(-80);
    const next = { ...existing, [String(cacheKey)]: trimmed };
    const keys = Object.keys(next);
    if (keys.length > 25) {
      delete next[keys[0]];
    }
    window.localStorage.setItem(key, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
};

export const getCachedChatThreads = () => {
  try {
    const raw = window.localStorage.getItem(scopedCacheKey(CHAT_THREADS_CACHE_KEY));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

export const saveCachedChatThreads = (threads) => {
  if (!Array.isArray(threads)) return;
  try {
    window.localStorage.setItem(scopedCacheKey(CHAT_THREADS_CACHE_KEY), JSON.stringify(threads.slice(0, 50)));
  } catch {
    // ignore storage quota errors
  }
};

export default api;