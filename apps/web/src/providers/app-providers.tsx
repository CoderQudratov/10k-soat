'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { apiClient, syncQueue, tokenStorage } from '@/lib/api';

interface ApiContextValue {
  client: typeof apiClient;
  queue: typeof syncQueue;
  hydrated: boolean;
  hasToken: boolean;
  refreshTokenPresence: () => Promise<void>;
}

const ApiContext = createContext<ApiContextValue>({
  client: apiClient,
  queue: syncQueue,
  hydrated: false,
  hasToken: false,
  refreshTokenPresence: async () => {},
});

export function useApi() {
  return useContext(ApiContext);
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
  const [hydrated, setHydrated] = useState(false);
  const [hasToken, setHasToken] = useState(false);

  const refreshTokenPresence = async () => {
    const tokens = await tokenStorage.getTokens();
    setHasToken(Boolean(tokens?.accessToken));
  };

  useEffect(() => {
    tokenStorage
      .getTokens()
      .then((t) => setHasToken(Boolean(t?.accessToken)))
      .finally(() => setHydrated(true));
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <ApiContext.Provider
        value={{
          client: apiClient,
          queue: syncQueue,
          hydrated,
          hasToken,
          refreshTokenPresence,
        }}
      >
        {children}
      </ApiContext.Provider>
    </QueryClientProvider>
  );
}
