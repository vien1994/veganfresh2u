import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useRouter } from 'expo-router';
import { useState, type ComponentProps, type ReactNode } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
  type StyleProp, type TextInputProps, type TextProps, type TextStyle, type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { font, GUTTER, useTheme, type Theme } from '../theme';

export type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];
export function Icon({ name, size = 24, color }: { name: IconName; size?: number; color?: string }) {
  const t = useTheme();
  return <MaterialCommunityIcons name={name} size={size} color={color ?? t.ink} />;
}

const VARIANTS = {
  hero: { fontSize: 60, lineHeight: 62, fontFamily: font.heavy, letterSpacing: -2 },
  title: { fontSize: 28, lineHeight: 32, fontFamily: font.heavy, letterSpacing: -0.6 },
  heading: { fontSize: 20, lineHeight: 25, fontFamily: font.heavy, letterSpacing: -0.2 },
  strong: { fontSize: 16, lineHeight: 22, fontFamily: font.bold },
  body: { fontSize: 16, lineHeight: 22, fontFamily: font.regular },
  small: { fontSize: 14, lineHeight: 19, fontFamily: font.regular },
  smallStrong: { fontSize: 14, lineHeight: 19, fontFamily: font.bold },
} satisfies Record<string, TextStyle>;

type TProps = TextProps & { v?: keyof typeof VARIANTS; tone?: 'ink' | 'soft' | 'bad' | 'good' | 'onInk'; tabular?: boolean };
export function T({ v = 'body', tone = 'ink', tabular, style, ...rest }: TProps) {
  const t = useTheme();
  return (
    <Text
      // Large sizes already read well; letting them double would push numbers off the screen.
      maxFontSizeMultiplier={v === 'hero' ? 1.2 : v === 'title' ? 1.4 : 1.8}
      style={[VARIANTS[v], { color: t[tone] }, tabular && { fontVariant: ['tabular-nums'] }, style]} {...rest} />
  );
}

/** Nutrition Facts rules: a heavy bar opens a section, a thin one separates rows. */
export function Rule({ heavy, style }: { heavy?: boolean; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  return <View style={[{ height: heavy ? 8 : StyleSheet.hairlineWidth, backgroundColor: heavy ? t.ink : t.line }, style]} />;
}

export function Section({ title, action, children, style }: { title?: string; action?: ReactNode; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ marginTop: 28 }, style]}>
      <Rule heavy />
      {title ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 }}>
          <T v="heading" accessibilityRole="header" style={{ flexShrink: 1 }}>{title}</T>
          {action}
        </View>
      ) : null}
      {children}
    </View>
  );
}

const pressed = (t: Theme) => ({ pressed: p }: { pressed: boolean }) => (p ? { backgroundColor: t.fill } : null);

export function Button({ label, icon, kind = 'primary', onPress, disabled, busy, style }: {
  label: string; icon?: IconName; kind?: 'primary' | 'secondary' | 'danger'; onPress: () => void; disabled?: boolean; busy?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  const solid = kind === 'primary';
  const color = solid ? t.onInk : kind === 'danger' ? t.bad : t.ink;
  return (
    <Pressable
      accessibilityRole="button" accessibilityState={{ disabled: !!disabled, busy: !!busy }} disabled={disabled || busy} onPress={onPress}
      style={({ pressed: p }) => [{
        minHeight: 52, borderRadius: 8, paddingHorizontal: 18, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center',
        backgroundColor: solid ? t.ink : t.fill, opacity: disabled ? 0.35 : p ? 0.75 : 1,
      }, style]}>
      {busy ? <ActivityIndicator color={color} /> : icon ? <Icon name={icon} size={22} color={color} /> : null}
      <T v="strong" style={{ color, textAlign: 'center', flexShrink: 1 }}>{label}</T>
    </Pressable>
  );
}

export function TextButton({ label, onPress, tone = 'ink', style }: { label: string; onPress: () => void; tone?: 'ink' | 'bad'; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={(s) => [{ minHeight: 48, justifyContent: 'center', borderRadius: 8 }, pressed(t)(s), style]}>
      <T v="smallStrong" tone={tone} style={{ textDecorationLine: 'underline' }}>{label}</T>
    </Pressable>
  );
}

export function IconButton({ icon, label, onPress, color, disabled, size = 24, style }: {
  icon: IconName; label: string; onPress: () => void; color?: string; disabled?: boolean; size?: number; style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress}
      style={(s) => [{ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.3 : 1 }, pressed(t)(s), style]}>
      <Icon name={icon} size={size} color={color} />
    </Pressable>
  );
}

export function Row({ title, detail, value, onPress, right, icon, label }: {
  title: string; detail?: string | null; value?: string; onPress?: () => void; right?: ReactNode; icon?: IconName; label?: string;
}) {
  const t = useTheme();
  const body = (
    <>
      {icon ? <Icon name={icon} size={22} /> : null}
      <View style={{ flex: 1, paddingVertical: 11 }}>
        <T v="strong" numberOfLines={2}>{title}</T>
        {detail ? <T v="small" tone="soft" numberOfLines={2}>{detail}</T> : null}
      </View>
      {value ? <T tabular>{value}</T> : null}
      {onPress && !right && !value ? <Icon name="chevron-right" color={t.soft} /> : null}
    </>
  );
  return (
    <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.line, flexDirection: 'row', alignItems: 'center' }}>
      {onPress ? (
        <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
          style={(s) => [{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56 }, pressed(t)(s)]}>{body}</Pressable>
      ) : <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56 }}>{body}</View>}
      {right}
    </View>
  );
}

export function Choices<K extends string | number>({ options, value, onChange, label, wrap }: {
  options: { key: K; label: string }[]; value: K; onChange: (k: K) => void; label: string; wrap?: boolean;
}) {
  const t = useTheme();
  const items = options.map((o) => {
    const on = o.key === value;
    return (
      <Pressable key={o.key} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => onChange(o.key)}
        style={{ minHeight: 48, justifyContent: 'center' }}>
        <View style={{ minHeight: 38, paddingHorizontal: 14, borderRadius: 8, justifyContent: 'center', backgroundColor: on ? t.ink : t.fill }}>
          <T v="smallStrong" tone={on ? 'onInk' : 'ink'}>{o.label}</T>
        </View>
      </Pressable>
    );
  });
  return wrap
    ? <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 8 }}>{items}</View>
    : (
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" accessibilityRole="radiogroup" accessibilityLabel={label}
        style={{ flexGrow: 0, marginHorizontal: -GUTTER }} contentContainerStyle={{ gap: 8, paddingHorizontal: GUTTER }}>{items}</ScrollView>
    );
}

type FieldProps = Omit<TextInputProps, 'style'> & { label?: string; suffix?: string; error?: string | null; hint?: string; style?: StyleProp<ViewStyle>; inputStyle?: StyleProp<TextStyle>; left?: ReactNode; right?: ReactNode };
export function Field({ label, suffix, error, hint, style, inputStyle, left, right, onFocus, onBlur, ...rest }: FieldProps) {
  const t = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={style}>
      {label ? <T v="smallStrong" style={{ marginBottom: 6 }}>{label}</T> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: t.fill, borderRadius: 8, borderWidth: 2, borderColor: error ? t.bad : focused ? t.ink : t.fill, minHeight: 52 }}>
        {left}
        <TextInput placeholderTextColor={t.soft} accessibilityLabel={label ?? rest.placeholder} selectionColor={t.carbs} maxFontSizeMultiplier={1.6}
          onFocus={(e) => { setFocused(true); onFocus?.(e); }} onBlur={(e) => { setFocused(false); onBlur?.(e); }}
          style={[{ flex: 1, minWidth: 0, color: t.ink, fontFamily: font.regular, fontSize: 16, paddingHorizontal: 12, paddingVertical: 10, outlineWidth: 0 }, inputStyle]} {...rest} />
        {suffix ? <T v="small" tone="soft" style={{ paddingRight: 12 }}>{suffix}</T> : null}
        {right}
      </View>
      {error ? <T v="small" tone="bad" style={{ marginTop: 4 }} accessibilityLiveRegion="polite">{error}</T> : hint ? <T v="small" tone="soft" style={{ marginTop: 4 }}>{hint}</T> : null}
    </View>
  );
}

/** Screen frame: title bar, scrolling body, and an optional footer that stays above the keyboard and system bar. */
export function Screen({ title, back, right, footer, children, scroll = true, tab, headerBelow }: {
  title?: string; back?: boolean | 'close'; right?: ReactNode; footer?: ReactNode; children: ReactNode; scroll?: boolean; tab?: boolean; headerBelow?: ReactNode;
}) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const bottom = tab ? 0 : insets.bottom;
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));
  return (
    <KeyboardAvoidingView behavior="padding" enabled={!tab} style={{ flex: 1, backgroundColor: t.bg, paddingTop: insets.top }}>
      {title != null || back ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 60, paddingLeft: back ? 6 : GUTTER, paddingRight: right ? 8 : GUTTER, gap: 4 }}>
          {back ? <IconButton icon={back === 'close' ? 'close' : 'arrow-left'} label={back === 'close' ? 'Close' : 'Back'} onPress={goBack} /> : null}
          <T v={back ? 'heading' : 'title'} accessibilityRole="header" numberOfLines={1} style={{ flex: 1 }}>{title}</T>
          {right}
        </View>
      ) : null}
      {headerBelow}
      {scroll ? (
        <ScrollView keyboardShouldPersistTaps="handled" style={{ flex: 1 }}
          contentContainerStyle={{ paddingHorizontal: GUTTER, paddingBottom: 32 + (footer ? 0 : bottom) }}>{children}</ScrollView>
      ) : <View style={{ flex: 1 }}>{children}</View>}
      {footer ? (
        <View style={{ paddingHorizontal: GUTTER, paddingTop: 10, paddingBottom: 10 + bottom, borderTopWidth: StyleSheet.hairlineWidth, borderColor: t.line, backgroundColor: t.bg }}>{footer}</View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

export function Loading() {
  const t = useTheme();
  return <View style={{ paddingVertical: 48, alignItems: 'center' }}><ActivityIndicator color={t.ink} accessibilityLabel="Loading" /></View>;
}
