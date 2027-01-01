import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { Icon, T, type IconName } from './ui';

const TABS: Record<string, { label: string; icon: IconName; active: IconName }> = {
  index: { label: 'Home', icon: 'home-variant-outline', active: 'home-variant' },
  food: { label: 'Food', icon: 'silverware-fork-knife', active: 'silverware-fork-knife' },
  workouts: { label: 'Workouts', icon: 'dumbbell', active: 'dumbbell' },
  timer: { label: 'Timer', icon: 'timer-outline', active: 'timer' },
  progress: { label: 'Progress', icon: 'chart-line', active: 'chart-line' },
};

/**
 * Floating pill. Always there: the keyboard covers it by itself on Android. Hiding it on keyboard events once left people
 * stuck, because the event for closing can go missing.
 */
export function TabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ backgroundColor: t.bg, paddingHorizontal: 16, paddingTop: 2, paddingBottom: 12 + insets.bottom }}>
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', minHeight: 68, borderRadius: 34, paddingHorizontal: 6, backgroundColor: t.card }}>
        {state.routes.map((route, i) => {
          const tab = TABS[route.name];
          if (!tab) return null;
          const on = state.index === i;
          const press = () => {
            const e = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!on && !e.defaultPrevented) navigateToTab(route.key);
          };
          return (
            <Pressable key={route.key} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={tab.label} onPress={press}
              style={({ pressed }) => ({ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, opacity: pressed ? 0.6 : 1 })}>
              <Icon name={on ? tab.active : tab.icon} color={on ? t.accentInk : t.soft} />
              <T v="smallStrong" maxFontSizeMultiplier={1.2} tone={on ? 'accentInk' : 'soft'} style={{ fontSize: 12, lineHeight: 16 }}>{tab.label}</T>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
