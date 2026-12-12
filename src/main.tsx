import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from 'react-router-dom'
import { configureApiInterceptors } from './api/client'
import { router } from './router'
import './styles/index.css'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: (failureCount, error) => {
      const status = typeof error === 'object' && error !== null && 'status' in error ? error.status : undefined
      return status === 401 || status === 403 || status === 409 ? false : failureCount < 3
    } },
    mutations: { retry: false },
  },
})

configureApiInterceptors(queryClient)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
)
