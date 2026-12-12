import axios, { type AxiosError } from 'axios'
import type { QueryClient } from '@tanstack/react-query'
import type { ApiError } from './types'
import { router } from '../router'

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL,
  withCredentials: true,
})

let redirecting = false
let queryClientRef: QueryClient | undefined
let redirectToLogin: (() => void) | undefined

export function configureApiInterceptors(queryClient: QueryClient) {
  queryClientRef = queryClient
  redirectToLogin = () => { void router.navigate('/login') }
}

export function clearUnauthorizedSession() {
  queryClientRef?.clear()
  if (window.location.pathname !== '/login') {
    if (redirectToLogin) redirectToLogin()
    else window.location.assign('/login')
  }
}

api.interceptors.request.use((config) => {
  config.headers.set('Accept', 'application/json')
  // The browser sends the httpOnly authentication cookie automatically.
  return config
})

api.interceptors.response.use(
  (response) => {
    redirecting = false
    return response
  },
  (error: AxiosError<{ error?: string; message?: string }>) => {
    const status = error.response?.status ?? 0
    const message = error.response?.data?.error || error.response?.data?.message ||
      (error.response ? 'Something went wrong. Please try again.' : 'Unable to reach the server. Check your connection and try again.')
    const normalized = Object.assign(new Error(message), { status }) as ApiError
    const url = error.config?.url ?? ''
    const excluded = ['/auth/login', '/auth/register', '/auth/me'].some((path) => url.includes(path))

    if (status === 401 && !excluded && !redirecting) {
      redirecting = true
      queryClientRef?.clear()
      if (redirectToLogin) redirectToLogin()
      else if (window.location.pathname !== '/login') window.location.assign('/login')
    }
    return Promise.reject(normalized)
  },
)
