import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Stack } from 'expo-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MobileProviders, useMobileAuth } from '@/lib/auth-context';
import { colors } from '@/theme';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60_000,
      gcTime: 24 * 60 * 60_000,
      networkMode: 'offlineFirst',
      retry: 1,
      refetchOnReconnect: true,
    },
    mutations: {
      networkMode: 'always',
    },
  },
});

function RootNavigator() {
  const { hydrated } = useMobileAuth();

  if (!hydrated) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.bgCanvas,
        }}
      >
        <ActivityIndicator color={colors.green500} />
      </View>
    );
  }

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.bgSurface },
        headerTintColor: colors.textPrimary,
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.bgCanvas },
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="onboarding" options={{ title: 'Setup Workspace', headerShown: false }} />
      <Stack.Screen name="auth/login" options={{ title: 'Sign In' }} />
      <Stack.Screen name="auth/register" options={{ title: 'Create Account' }} />
      <Stack.Screen name="auth/recover" options={{ title: 'Reset Password' }} />
      <Stack.Screen name="skills/[id]" options={{ title: 'Skill Details' }} />
      <Stack.Screen name="planner" options={{ title: 'Work Planner' }} />
      <Stack.Screen name="sessions/index" options={{ title: 'Session History' }} />
      <Stack.Screen name="sessions/[id]" options={{ title: 'Session Details' }} />
      <Stack.Screen name="journal/index" options={{ title: 'Practice Journal' }} />
      <Stack.Screen name="journey" options={{ title: '10K Journey' }} />
      <Stack.Screen name="achievements" options={{ title: 'Achievements' }} />
      <Stack.Screen name="calendar" options={{ title: 'Calendar' }} />
      <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
      <Stack.Screen name="settings" options={{ title: 'Settings' }} />
      <Stack.Screen
        name="modals/create-skill"
        options={{
          title: 'Skill',
          presentation: 'formSheet',
          sheetGrabberVisible: true,
        }}
      />
      <Stack.Screen
        name="modals/add-session"
        options={{
          title: 'Log Practice Session',
          presentation: 'formSheet',
          sheetGrabberVisible: true,
        }}
      />
      <Stack.Screen
        name="modals/create-journal"
        options={{
          title: 'Practice Journal',
          presentation: 'formSheet',
          sheetGrabberVisible: true,
        }}
      />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <QueryClientProvider client={queryClient}>
      <MobileProviders>
        <RootNavigator />
      </MobileProviders>
    </QueryClientProvider>
  );
}
