import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { LibraryProvider } from '@/context/LibraryContext';
import { PersonalOverridesProvider } from '@/context/PersonalOverridesContext';
import { ReaderPrefsProvider } from '@/context/ReaderPrefsContext';
import { darkPalette } from '@/theme/tokens';

export default function RootLayout() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 1000 * 60 * 5,
            retry: 1,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <ReaderPrefsProvider>
          <LibraryProvider>
            <PersonalOverridesProvider>
              <StatusBar style="light" />
              <Stack
                screenOptions={{
                  headerStyle: { backgroundColor: darkPalette.headerBg },
                  headerTintColor: darkPalette.text,
                  headerTitleStyle: { fontWeight: '700' },
                  contentStyle: { backgroundColor: darkPalette.bg },
                  headerShadowVisible: false,
                }}
              >
                <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
                <Stack.Screen
                  name="tab/[id]"
                  options={{
                    title: 'Tab Reader',
                    headerBackTitle: 'Back',
                  }}
                />
              </Stack>
            </PersonalOverridesProvider>
          </LibraryProvider>
        </ReaderPrefsProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
