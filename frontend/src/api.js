import axios from 'axios';
import {
  normalizeDateForApi,
  normalizePatientSearchParam,
  normalizeTelegramUsernameForApi,
  normalizeUzbekPhoneForApi,
} from './utils/inputFormatters';

const configuredApiUrl = import.meta.env.VITE_API_URL;
const apiUrl = (
  configuredApiUrl ||
  (import.meta.env.DEV ? '/api' : 'https://dental-crm-backend-516l.onrender.com/api')
).replace(/\/+$/, '');
const API_BASE_URL = /\/api$/i.test(apiUrl) ? apiUrl : `${apiUrl}/api`;

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 12000,
  headers: {
    Accept: 'application/json',
  },
});

const noCacheParams = (params = {}, config = {}) => ({
  ...config,
  params: {
    ...params,
    _t: Date.now(),
  },
});

export const dentalApi = {
  // Statistika
  getStats: (date, config = {}) =>
    api.get('/appointments/stats/', noCacheParams(date ? { date } : {}, config)),
  
  // Bugungi va haftalik qabullar
  getTodayAppointments: (config = {}) => api.get('/appointments/today/', noCacheParams({}, config)),
  getAppointmentsForDate: (date, config = {}) =>
    api.get('/appointments/', noCacheParams({ date }, config)),
  getWeekAppointments: (config = {}) => api.get('/appointments/this_week/', noCacheParams({}, config)),
  
  // Qabul holatini o'zgartirish (PENDING, CONFIRMED, COMPLETED, CANCELLED)
  updateAppointmentStatus: (id, status) => api.patch(`/appointments/${id}/status/`, { status }),
  updateAppointment: (id, data) => api.patch(`/appointments/${id}/`, data),
  cancelAppointment: (id) => api.post(`/appointments/${id}/cancel/`),
  deleteAppointment: (id) => api.delete(`/appointments/${id}/`),
  sendAppointmentReminder: (id, initData) => api.post(
    `/appointments/${id}/send-reminder/`,
    {},
    { headers: { 'X-Telegram-Init-Data': initData } }
  ),
  
  // Yangi qabul yaratish
  createAppointment: (data) => api.post('/appointments/', data),

  // Bemorlar
  getPatients: (search = '', config = {}) => {
    const normalizedSearch = normalizePatientSearchParam(search);
    return api.get(
      '/patients/',
      noCacheParams(normalizedSearch ? { search: normalizedSearch } : {}, config)
    );
  },
  getPatient: (id) => api.get(`/patients/${id}/`, noCacheParams()),
  createPatient: (data) => api.post('/patients/', {
    ...data,
    ...(data.phone !== undefined ? { phone: normalizeUzbekPhoneForApi(data.phone) } : {}),
    ...(data.telegram_username !== undefined
      ? { telegram_username: normalizeTelegramUsernameForApi(data.telegram_username) }
      : {}),
    ...(data.birth_date !== undefined
      ? { birth_date: normalizeDateForApi(data.birth_date) }
      : {}),
  }),

  // Bemor uchun rejalashtirilgan xizmat
  planPatientService: (data) => api.post('/appointments/plan-service/', data),
  updateTreatmentStatus: (id, status) => api.patch(`/treatments/${id}/`, { status }),

  // Bemor balansi va xizmat to'lovlari
  createPayment: (data) => api.post('/payments/', data),
  topUpBalance: (data) => api.post('/payments/', data),
  payTreatment: (treatmentId) => api.post('/payments/pay-treatment/', { treatment_id: treatmentId }),
};

export default api;