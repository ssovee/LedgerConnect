import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios';

const apiOrigin = (import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8080').replace(/\/+$/, '');

export const apiClient = axios.create({
  baseURL: `${apiOrigin}/api`,
  headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
  timeout: 15_000,
});

let businessToken: string | null = null;

export function setBusinessToken(token: string | null) {
  businessToken = token;
}

export class ApiError extends Error {
  constructor(message: string, public readonly status?: number) {
    super(message);
    this.name = 'ApiError';
  }
}

apiClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  if (businessToken) config.headers.set('Authorization', `Bearer ${businessToken}`);
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error: AxiosError<{ error?: string }>) => {
    const status = error.response?.status;
    if (status === 401) setBusinessToken(null);
    const message = error.response?.data?.error || error.message || 'The API request failed.';
    return Promise.reject(new ApiError(message, status));
  },
);
