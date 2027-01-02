import { Figtree_500Medium } from '@expo-google-fonts/figtree/500Medium';
import { Figtree_700Bold } from '@expo-google-fonts/figtree/700Bold';
import { Figtree_800ExtraBold } from '@expo-google-fonts/figtree/800ExtraBold';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect, type ReactNode } from 'react';
import { useColorScheme, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { OverlayProvider } from '../components/overlays';
import { T } from '../components/ui';
import { DataProvider, useData } from '../lib/data';
import { DeviceSync } from '../lib/useDevices';
import { ThemeContext, themes } from '../theme';

void SplashScreen.preventAutoHideAsync();

function Themed({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const { settings } = useData();
  const theme = themes[(settings.theme === 'system' ? system : settings.theme) === 'dark' ? 'dark' : 'light'];
  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(theme.bg);
    void SplashScreen.hideAsync();
  }, [theme]);
  return (
    <ThemeContext.Provider value={theme}>
      <StatusBar style={theme.dark ? 'light' : 'dark'} />
      <OverlayProvider>{children}</OverlayProvider>
    </ThemeContext.Provider>
  );
}

function Startup({ error }: { error: Error | null }) {
  useEffect(() => { if (error) void SplashScreen.hideAsync(); }, [error]);
  if (!error) return null;
  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 12, backgroundColor: themes.light.bg }}>
      <T v="title">Your data could not be opened</T>
      <T>{error.message}</T>
      <T tone="soft">Nothing was deleted. Close the app and open it again. If this keeps happening, free up some storage.</T>
    </View>
  );
}

export default function RootLayout() {
  const [ready, fontError] = useFonts({ Figtree_500Medium, Figtree_700Bold, Figtree_800ExtraBold, ...MaterialCommunityIcons.font });
  if (!ready && !fontError) return null;
  return (
    <SafeAreaProvider>
      <DataProvider fallback={(error) => <Startup error={error} />}>
        <Themed>
          <DeviceSync />
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: 'transparent' } }}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="scan" options={{ animation: 'fade' }} />
          </Stack>
        </Themed>
      </DataProvider>
    </SafeAreaProvider>
  );
}
