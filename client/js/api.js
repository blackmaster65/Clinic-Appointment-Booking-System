// Talks to the Express API. The access token lives only in memory
// (a plain JS variable) — never localStorage — so it can't be lifted
// by an XSS payload reading storage. On a fresh page load we don't
// have it anymore, so `init()` silently calls /auth/refresh, which
// rides on the httpOnly refresh cookie the browser already holds.
const API_BASE = 'http://localhost:4000/api';

const Api = (() => {
  let accessToken = null;
  let currentUser = null;

  async function request(path, { method = 'GET', body, retry = true } = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

    const res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      credentials: 'include', // send the httpOnly refresh cookie
      body: body ? JSON.stringify(body) : undefined,
    });

    if (res.status === 401 && retry) {
      const refreshed = await tryRefresh();
      if (refreshed) return request(path, { method, body, retry: false });
    }

    let data = null;
    try { data = await res.json(); } catch { /* e.g. 204 No Content */ }

    if (!res.ok) {
      const message = (data && data.error) || `Request failed (${res.status})`;
      throw new Error(message);
    }
    return data;
  }

  async function tryRefresh() {
    try {
      const res = await fetch(`${API_BASE}/auth/refresh`, { method: 'POST', credentials: 'include' });
      if (!res.ok) return false;
      const data = await res.json();
      accessToken = data.accessToken;
      return true;
    } catch {
      return false;
    }
  }

  /** Call once per page load. Returns the logged-in user, or null. */
  async function init() {
    const ok = await tryRefresh();
    if (!ok) return null;
    try {
      const data = await request('/auth/me');
      currentUser = data.user;
      return currentUser;
    } catch {
      return null;
    }
  }

  async function register(payload) {
    const data = await request('/auth/register', { method: 'POST', body: payload });
    accessToken = data.accessToken;
    currentUser = data.user;
    return currentUser;
  }

  async function login(email, password) {
    const data = await request('/auth/login', { method: 'POST', body: { email, password } });
    accessToken = data.accessToken;
    currentUser = data.user;
    return currentUser;
  }

  async function logout() {
    await request('/auth/logout', { method: 'POST' });
    accessToken = null;
    currentUser = null;
  }

  function getUser() { return currentUser; }

  return {
    init, register, login, logout, getUser,
    listDoctors: (specialty) => request(`/doctors${specialty ? `?specialty=${encodeURIComponent(specialty)}` : ''}`),
    getDoctor: (doctorId) => request(`/doctors/${doctorId}`),
    getMyDoctorProfile: () => request('/doctors/me'),
    getSlots: (doctorId, date) => request(`/doctors/${doctorId}/slots?date=${date}`),
    getAvailability: (doctorId) => request(`/doctors/${doctorId}/availability`),
    setAvailability: (slots) => request('/doctors/me/availability', { method: 'PUT', body: { slots } }),
    bookAppointment: (payload) => request('/appointments', { method: 'POST', body: payload }),
    myAppointments: () => request('/appointments/mine'),
    doctorAppointments: (params = {}) => {
      const qs = new URLSearchParams(params).toString();
      return request(`/appointments/doctor${qs ? `?${qs}` : ''}`);
    },
    cancelAppointment: (id) => request(`/appointments/${id}/cancel`, { method: 'PATCH' }),
    updateAppointmentStatus: (id, status, notes) =>
      request(`/appointments/${id}/status`, { method: 'PATCH', body: { status, notes } }),
  };
})();

function showToast(message, isError = false) {
  const el = document.createElement('div');
  el.className = `toast${isError ? ' error' : ''}`;
  el.textContent = message;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

function vitalLineSvg() {
  return `<svg class="vital-line" viewBox="0 0 340 28" xmlns="http://www.w3.org/2000/svg">
    <path d="M0 14 H110 L122 3 L134 25 L146 14 H340" />
  </svg>`;
}

function formatDate(dateStr) {
  const d = new Date(`${dateStr.split('T')[0]}T00:00:00`);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatTime(timeStr) {
  const [h, m] = timeStr.split(':').map(Number);
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

function initials(name) {
  return name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();
}
