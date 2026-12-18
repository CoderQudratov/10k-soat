'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { apiClient, syncQueue } from '@/lib/api';

const AuthContext = createContext<{
  client: typeof apiClient;
  queue: typeof syncQueue;
}>({
  client: apiClient,
  queue: syncQueue,
});

export function useApi() {
  return useContext(AuthContext);
}

export function AppProviders({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            retry: 1,
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <AuthContext.Provider value={{ client: apiClient, queue: syncQueue }}>
        {children}
      </AuthContext.Provider>
    </QueryClientProvider>
  );
}
