import { api } from './client'
import type { AuthResponse, Credentials, Registration, User } from './types'

export async function register(data: Registration): Promise<User> {
  const response = await api.post<AuthResponse>('/auth/register', data)
  return response.data.user
}

export async function login(data: Credentials): Promise<User> {
  const response = await api.post<AuthResponse>('/auth/login', data)
  return response.data.user
}

export async function logout(): Promise<void> {
  await api.post('/auth/logout')
}

export async function getMe(): Promise<User> {
  const response = await api.get<AuthResponse>('/auth/me')
  return response.data.user
}
