import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Stack } from 'expo-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { mobileTokenStorage } from '@/lib/api';
import { bindMobileNetworkListener } from '@/lib/sync-storage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 2,
    },
  },
});

export default function RootLayout() {
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    bindMobileNetworkListener();
    mobileTokenStorage
      .getTokens()
      .catch(() => null)
      .finally(() => setHydrated(true));
  }, []);

  if (!hydrated) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <Stack>
        <Stack.Screen name="index" options={{ title: '10K SOAT Shell' }} />
        <Stack.Screen name="auth" options={{ title: 'Auth' }} />
        <Stack.Screen name="skills" options={{ title: 'Skills' }} />
        <Stack.Screen name="timer" options={{ title: 'Focus Timer' }} />
        <Stack.Screen name="sync" options={{ title: 'Sync' }} />
      </Stack>
    </QueryClientProvider>
  );
}
