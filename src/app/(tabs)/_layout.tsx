import { Tabs } from 'expo-router/js-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, type IconName } from '../../components/ui';
import { font, useTheme } from '../../theme';

export default function TabsLayout() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const tab = (title: string, icon: IconName, activeIcon: IconName) => ({
    title, tabBarIcon: ({ focused, color }: { focused: boolean; color: unknown }) => <Icon name={focused ? activeIcon : icon} color={color as string} />,
  });
  return (
    <Tabs screenOptions={{
      headerShown: false, tabBarHideOnKeyboard: true, tabBarActiveTintColor: t.ink, tabBarInactiveTintColor: t.soft,
      tabBarLabelStyle: { fontFamily: font.bold, fontSize: 12 },
      tabBarStyle: { backgroundColor: t.bg, borderTopColor: t.line, height: 64 + insets.bottom, paddingTop: 6 },
    }}>
      <Tabs.Screen name="index" options={tab('Today', 'calendar-today-outline', 'calendar-today')} />
      <Tabs.Screen name="food" options={tab('Food', 'food-apple-outline', 'food-apple')} />
      <Tabs.Screen name="train" options={tab('Train', 'dumbbell', 'dumbbell')} />
      <Tabs.Screen name="progress" options={tab('Progress', 'chart-box-outline', 'chart-box')} />
    </Tabs>
  );
}
