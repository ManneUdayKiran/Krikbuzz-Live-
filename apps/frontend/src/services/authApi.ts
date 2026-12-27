import type {
  AuthResponse,
  CurrentUserResponse,
  LoginRequest,
  LogoutResponse,
  SignupRequest,
} from '@krikbuzz/shared';
import { apiClient } from './apiClient';

export async function signupApi(payload: SignupRequest): Promise<AuthResponse> {
  const response = await apiClient.post<AuthResponse>('/auth/signup', payload, {
    withCredentials: true,
  });
  return response.data;
}

export async function loginApi(payload: LoginRequest): Promise<AuthResponse> {
  const response = await apiClient.post<AuthResponse>('/auth/login', payload, {
    withCredentials: true,
  });
  return response.data;
}

export async function refreshApi(): Promise<AuthResponse> {
  const response = await apiClient.post<AuthResponse>('/auth/refresh', undefined, {
    withCredentials: true,
  });
  return response.data;
}

export async function getCurrentUserApi(): Promise<CurrentUserResponse> {
  const response = await apiClient.get<CurrentUserResponse>('/auth/me', {
    withCredentials: true,
  });
  return response.data;
}

export async function logoutApi(): Promise<LogoutResponse> {
  const response = await apiClient.post<LogoutResponse>('/auth/logout', undefined, {
    withCredentials: true,
  });
  return response.data;
}
