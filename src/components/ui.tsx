import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState, type ComponentProps, type ComponentRef, type ReactNode, type Ref } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Pressable, ScrollView, Text, TextInput, View,
  type StyleProp, type TextInputProps, type TextProps, type TextStyle, type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { font, GUTTER, OnCard, useQuiet, useTheme } from '../theme';

export type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];
export function Icon({ name, size = 24, color }: { name: IconName; size?: number; color?: string }) {
  const t = useTheme();
  return <MaterialCommunityIcons name={name} size={size} color={color ?? t.ink} aria-hidden importantForAccessibility="no" />;
}

const VARIANTS = {
  hero: { fontSize: 40, lineHeight: 48, fontFamily: font.heavy, letterSpacing: -1 },
  title: { fontSize: 28, lineHeight: 34, fontFamily: font.heavy, letterSpacing: -0.4 },
  heading: { fontSize: 19, lineHeight: 25, fontFamily: font.heavy },
  strong: { fontSize: 16, lineHeight: 22, fontFamily: font.bold },
  body: { fontSize: 16, lineHeight: 22, fontFamily: font.regular },
  small: { fontSize: 14, lineHeight: 19, fontFamily: font.regular },
  smallStrong: { fontSize: 14, lineHeight: 19, fontFamily: font.bold },
} satisfies Record<string, TextStyle>;

type TProps = TextProps & { v?: keyof typeof VARIANTS; tone?: 'ink' | 'soft' | 'bad' | 'good' | 'onInk' | 'accentInk' | 'onAccent' | 'onBar' | 'onBarSoft'; tabular?: boolean };
export function T({ v = 'body', tone = 'ink', tabular, style, ...rest }: TProps) {
  const t = useTheme();
  return (
    <Text
      // Large sizes already read well; letting them double would push numbers off the screen.
      maxFontSizeMultiplier={v === 'hero' ? 1.2 : v === 'title' ? 1.4 : 1.8}
      style={[VARIANTS[v], { color: t[tone] }, tabular && { fontVariant: ['tabular-nums'] }, style]} {...rest} />
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  return (
    <OnCard.Provider value>
      <View style={[{ backgroundColor: t.card, borderRadius: 28, padding: 18, marginTop: 12 }, style]}>{children}</View>
    </OnCard.Provider>
  );
}

/** A titled card. */
export function Section({ title, action, children, style }: { title?: string; action?: ReactNode; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <Card style={[title ? { paddingTop: 8 } : null, style]}>
      {title ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 48 }}>
          <T v="heading" accessibilityRole="header" style={{ flexShrink: 1 }}>{title}</T>
          {action}
        </View>
      ) : null}
      {children}
    </Card>
  );
}

const dim = ({ pressed }: { pressed: boolean }) => (pressed ? { opacity: 0.6 } : null);

export function Button({ label, icon, kind = 'primary', onPress, disabled, busy, style }: {
  label: string; icon?: IconName; kind?: 'primary' | 'secondary' | 'danger' | 'finish'; onPress: () => void; disabled?: boolean; busy?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  const quiet = useQuiet();
  const color = kind === 'primary' || kind === 'finish' ? t.onAccent : kind === 'danger' ? t.bad : t.ink;
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled, busy: !!busy }} disabled={disabled || busy} onPress={onPress}
      style={({ pressed }) => [{
        minHeight: 54, borderRadius: 27, paddingHorizontal: 20, flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center',
        backgroundColor: kind === 'primary' ? t.accent : kind === 'finish' ? t.finish : quiet, opacity: disabled ? 0.4 : pressed ? 0.75 : 1,
      }, style]}>
      {busy ? <ActivityIndicator color={color} /> : icon ? <Icon name={icon} size={22} color={color} /> : null}
      <T v="strong" style={{ color, textAlign: 'center', flexShrink: 1 }}>{label}</T>
    </Pressable>
  );
}

export function TextButton({ label, onPress, tone = 'accentInk', style }: { label: string; onPress: () => void; tone?: 'accentInk' | 'bad'; style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={(s) => [{ minHeight: 48, justifyContent: 'center' }, dim(s), style]}>
      <T v="smallStrong" tone={tone}>{label}</T>
    </Pressable>
  );
}

/** `round` gives it a filled circle: for actions that stand alone rather than sit in a row. */
export function IconButton({ icon, label, onPress, color, disabled, size = 24, round, style }: {
  icon: IconName; label: string; onPress: () => void; color?: string; disabled?: boolean; size?: number; round?: boolean | 'accent'; style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  const quiet = useQuiet();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [{
        width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.35 : pressed ? 0.6 : 1,
        backgroundColor: round === 'accent' ? t.accentWell : round ? quiet : 'transparent',
      }, style]}>
      <Icon name={icon} size={size} color={color ?? (round === 'accent' ? t.accentInk : undefined)} />
    </Pressable>
  );
}

export function Row({ title, detail, detailLines = 2, value, onPress, right, icon, label }: {
  title: string; detail?: string | null; /** 0 shows all of it. */ detailLines?: number; value?: string; onPress?: () => void; right?: ReactNode; icon?: IconName; label?: string;
}) {
  const t = useTheme();
  const body = (
    <>
      {icon ? <Icon name={icon} size={22} /> : null}
      <View style={{ flex: 1, paddingVertical: 8 }}>
        <T v="strong" numberOfLines={2}>{title}</T>
        {detail ? <T v="small" tone="soft" numberOfLines={detailLines}>{detail}</T> : null}
      </View>
      {value ? <T tabular>{value}</T> : null}
      {onPress && !right && !value ? <Icon name="chevron-right" color={t.soft} /> : null}
    </>
  );
  const inner: ViewStyle = { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 54 };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      {onPress ? <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={(s) => [inner, dim(s)]}>{body}</Pressable> : <View style={inner}>{body}</View>}
      {right}
    </View>
  );
}

export function Choices<K extends string | number>({ options, value, onChange, label, wrap }: {
  options: { key: K; label: string }[]; value: K | null; onChange: (k: K) => void; label: string; wrap?: boolean;
}) {
  const t = useTheme();
  const quiet = useQuiet();
  const items = options.map((o) => {
    const on = o.key === value;
    return (
      <Pressable key={o.key} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => onChange(o.key)} style={{ minHeight: 48, justifyContent: 'center' }}>
        <View style={{ minHeight: 42, paddingHorizontal: 15, paddingVertical: 6, borderRadius: 21, justifyContent: 'center', backgroundColor: on ? t.ink : quiet }}>
          <T v="smallStrong" tone={on ? 'onInk' : 'ink'}>{o.label}</T>
        </View>
      </Pressable>
    );
  });
  return wrap
    ? <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 6 }}>{items}</View>
    : (
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" accessibilityRole="radiogroup" accessibilityLabel={label}
        style={{ flexGrow: 0, marginHorizontal: -GUTTER }} contentContainerStyle={{ gap: 6, paddingHorizontal: GUTTER }}>{items}</ScrollView>
    );
}

type FieldProps = Omit<TextInputProps, 'style'> & { ref?: Ref<ComponentRef<typeof TextInput>>; label?: string; suffix?: string; error?: string | null; hint?: string; style?: StyleProp<ViewStyle>; inputStyle?: StyleProp<TextStyle>; left?: ReactNode; right?: ReactNode };
export function Field({ label, suffix, error, hint, style, inputStyle, left, right, onFocus, onBlur, ...rest }: FieldProps) {
  const t = useTheme();
  const quiet = useQuiet();
  const [focused, setFocused] = useState(false);
  return (
    <View style={style}>
      {label ? <T v="smallStrong" style={{ marginBottom: 6, marginLeft: 4 }}>{label}</T> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: quiet, borderRadius: 18, borderWidth: 2, borderColor: error ? t.bad : focused ? t.accentInk : quiet, minHeight: 54 }}>
        {left}
        <TextInput placeholderTextColor={t.soft} accessibilityLabel={label ?? rest.placeholder} selectionColor={t.accentInk} maxFontSizeMultiplier={1.6}
          onFocus={(e) => { setFocused(true); onFocus?.(e); }} onBlur={(e) => { setFocused(false); onBlur?.(e); }}
          style={[{ flex: 1, minWidth: 0, color: t.ink, fontFamily: font.regular, fontSize: 16, paddingHorizontal: 14, paddingVertical: 10, outlineWidth: 0 }, inputStyle]} {...rest} />
        {suffix ? <T v="small" tone="soft" style={{ paddingRight: 14 }}>{suffix}</T> : null}
        {right}
      </View>
      {error ? <T v="small" tone="bad" style={{ marginTop: 4, marginLeft: 4 }} accessibilityLiveRegion="polite">{error}</T> : hint ? <T v="small" tone="soft" style={{ marginTop: 4, marginLeft: 4 }}>{hint}</T> : null}
    </View>
  );
}

export function Meter({ fraction, color, height = 8, style }: { fraction: number; color?: string; height?: number; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  return (
    <View style={[{ height, borderRadius: height / 2, backgroundColor: t.line, overflow: 'hidden' }, style]}>
      <View style={{ height, borderRadius: height / 2, width: `${Math.min(100, Math.max(0, fraction * 100))}%`, backgroundColor: color ?? t.accent }} />
    </View>
  );
}

/** Screen frame: title bar, scrolling body, and an optional footer that stays above the keyboard and system bar. */
export function Screen({ title, subtitle, back, right, footer, children, scroll = true, tab, headerBelow, topOn }: {
  title?: string; subtitle?: string; back?: boolean | 'close'; right?: ReactNode; footer?: ReactNode; children: ReactNode; scroll?: boolean; tab?: boolean; headerBelow?: ReactNode; /** Scrolls back to the top when this changes. */ topOn?: string | number;
}) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const bottom = tab ? 0 : insets.bottom;
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  useEffect(() => { scroller.current?.scrollTo({ y: 0, animated: false }); }, [topOn]);
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: t.bg, paddingTop: insets.top }}>
      {title != null || back ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 64, paddingLeft: back ? 6 : GUTTER + 6, paddingRight: GUTTER, gap: 4 }}>
          {back ? <IconButton icon={back === 'close' ? 'close' : 'arrow-left'} label={back === 'close' ? 'Close' : 'Back'} onPress={goBack} /> : null}
          <View style={{ flex: 1, paddingVertical: 6 }}>
            <T v={back ? 'heading' : 'title'} accessibilityRole="header" numberOfLines={1}>{title}</T>
            {subtitle ? <T v="small" tone="soft" tabular>{subtitle}</T> : null}
          </View>
          {right}
        </View>
      ) : null}
      {headerBelow}
      {scroll ? (
        <ScrollView ref={scroller} keyboardShouldPersistTaps="handled" style={{ flex: 1 }}
          contentContainerStyle={{ paddingHorizontal: GUTTER, paddingBottom: 24 + (footer ? 0 : bottom) }}>{children}</ScrollView>
      ) : <View style={{ flex: 1 }}>{children}</View>}
      {footer ? <View style={{ paddingHorizontal: GUTTER, paddingTop: 10, paddingBottom: 12 + bottom }}>{footer}</View> : null}
    </KeyboardAvoidingView>
  );
}

export function Loading() {
  const t = useTheme();
  return <View style={{ paddingVertical: 48, alignItems: 'center' }}><ActivityIndicator color={t.accentInk} accessibilityLabel="Loading" /></View>;
}
