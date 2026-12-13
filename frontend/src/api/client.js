import axios from 'axios';

// Use a relative path. Vite (or the Electron/Express server) will proxy this to the backend.
const dynamicBaseURL = '/api';

const baseURL = import.meta.env.VITE_API_URL || dynamicBaseURL;

const client = axios.create({
  baseURL,
  timeout: 40000,
});

// Separate bare client for refresh calls so interceptors don't recurse.
const refreshClient = axios.create({
  baseURL,
  timeout: 15000,
});

client.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let refreshPromise = null;

function clearAuthAndRedirect() {
  localStorage.removeItem('token');
  localStorage.removeItem('refresh');
  const path = window.location.pathname || '';
  if (!path.endsWith('/login') && !path.includes('/login')) {
    window.location.href = '/login';
  }
}

client.interceptors.response.use(
  (res) => res,
  async (err) => {
    const status = err.response?.status;
    const original = err.config || {};
    const url = original.url || '';

    const isAuthEndpoint =
      url.includes('/auth/login') ||
      url.includes('/auth/refresh') ||
      url.includes('/auth/logout');

    if (status === 401 && !isAuthEndpoint && !original._retry) {
      const refresh = localStorage.getItem('refresh');
      if (refresh) {
        original._retry = true;
        try {
          if (!refreshPromise) {
            refreshPromise = refreshClient
              .post('/auth/refresh', { refresh })
              .then((r) => r.data?.data?.token ?? r.data?.token ?? null)
              .finally(() => {
                refreshPromise = null;
              });
          }

          const newToken = await refreshPromise;
          if (newToken) {
            localStorage.setItem('token', newToken);
            original.headers = original.headers || {};
            original.headers.Authorization = `Bearer ${newToken}`;
            return client(original);
          }
        } catch {
          // Refresh failed; fall through to cleanup.
        }
      }

      clearAuthAndRedirect();
    }

    const msg = err.response?.data?.message || err.message || 'Request failed';
    return Promise.reject(new Error(msg));
  }
);

export default client;