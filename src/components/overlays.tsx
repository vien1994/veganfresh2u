import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GUTTER, useTheme } from '../theme';
import { Button, T, type IconName } from './ui';

/** Bottom sheet, within thumb reach. The back gesture and a tap outside both close it. */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Pressable accessibilityLabel="Close" onPress={onClose} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: t.scrim }} />
        <View accessibilityViewIsModal style={{ backgroundColor: t.bg, borderTopLeftRadius: 16, borderTopRightRadius: 16, borderWidth: t.dark ? 1 : 0, borderColor: t.line, paddingHorizontal: GUTTER, paddingTop: 20, paddingBottom: 20 + insets.bottom, gap: 12 }}>
          <T v="heading" accessibilityRole="header">{title}</T>
          {children}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

type Action = { label: string; icon?: IconName; danger?: boolean; run: () => void };
type Ask = { title: string; message?: string; actions: Action[] };
type Toast = { text: string; undo?: () => void; id: number };
type Overlays = { ask: (a: Ask) => void; toast: (text: string, undo?: () => void) => void };
const Context = createContext<Overlays | null>(null);

export function useOverlays() {
  const o = useContext(Context);
  if (!o) throw new Error('useOverlays needs OverlayProvider');
  return o;
}

export function OverlayProvider({ children }: { children: ReactNode }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [asked, setAsked] = useState<Ask | null>(null);
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const nextId = useRef(0);

  const show = useCallback((text: string, undo?: () => void) => setToast({ text, undo, id: ++nextId.current }), []);
  const ask = useCallback((a: Ask) => { setAsked(a); setOpen(true); }, []);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), toast.undo ? 6000 : 3500);
    return () => clearTimeout(timer);
  }, [toast]);
  const value = useMemo(() => ({ ask, toast: show }), [ask, show]);

  return (
    <Context.Provider value={value}>
      {children}
      {toast ? (
        <View pointerEvents="box-none" style={{ position: 'absolute', left: 12, right: 12, bottom: insets.bottom + 84 }}>
          <View accessibilityLiveRegion="polite" style={{ backgroundColor: t.ink, borderRadius: 8, flexDirection: 'row', alignItems: 'center', paddingLeft: 16, minHeight: 52 }}>
            <T v="small" tone="onInk" style={{ flex: 1, paddingVertical: 12, paddingRight: 12 }}>{toast.text}</T>
            {toast.undo ? (
              <Pressable accessibilityRole="button" onPress={() => { toast.undo?.(); setToast(null); }} style={{ minHeight: 52, minWidth: 64, alignItems: 'center', justifyContent: 'center' }}>
                <T v="smallStrong" tone="onInk" style={{ textDecorationLine: 'underline' }}>Undo</T>
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : null}
      <Sheet open={open} onClose={() => setOpen(false)} title={asked?.title ?? ''}>
        {asked?.message ? <T tone="soft">{asked.message}</T> : null}
        {asked?.actions.map((a) => (
          <Button key={a.label} label={a.label} icon={a.icon} kind={a.danger ? 'danger' : 'secondary'} onPress={() => { setOpen(false); a.run(); }} />
        ))}
        <Button label="Cancel" kind="secondary" onPress={() => setOpen(false)} />
      </Sheet>
    </Context.Provider>
  );
}
