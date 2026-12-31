import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Linking, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Sheet } from '../components/overlays';
import { Button, Field, IconButton, Screen, T } from '../components/ui';
import { normalizeBarcode, printedBarcode } from '../domain/barcode';
import { today } from '../domain/dates';
import type { Meal } from '../domain/food';
import { useData } from '../lib/data';
import { setDraft } from '../lib/handoff';
import { explainLookupError, lookupBarcode } from '../lib/lookup';

type State = { step: 'scanning' } | { step: 'looking'; code: string } | { step: 'missing'; code: string } | { step: 'failed'; code: string; message: string };

export default function Scan() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const { db, settings } = useData();
  const params = useLocalSearchParams<{ day?: string; meal?: Meal }>();
  const day = params.day ?? today();
  const meal = params.meal ?? 'snacks';
  const [permission, request] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState('');
  const [typedError, setTypedError] = useState<string | null>(null);
  const [state, setState] = useState<State>({ step: 'scanning' });
  // The camera reports the same code many times a second, faster than state updates.
  const busy = useRef(false);

  const find = useCallback(async (code: string) => {
    busy.current = true;
    setState({ step: 'looking', code });
    try {
      const food = await lookupBarcode(db, code, settings.usdaKey);
      if (food) {
        setDraft({ food, day, meal });
        router.replace('/log');
      } else setState({ step: 'missing', code });
    } catch (e) {
      setState({ step: 'failed', code, message: explainLookupError(e) });
    }
  }, [db, settings.usdaKey, day, meal, router]);

  const onScan = (r: BarcodeScanningResult) => {
    if (busy.current) return;
    const code = normalizeBarcode(r.data, r.type);
    if (!code) return; // a misread, or not a product code: keep looking
    busy.current = true;
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    void find(code);
  };
  const again = () => { busy.current = false; setState({ step: 'scanning' }); };
  const submitTyped = () => {
    const code = normalizeBarcode(typed);
    if (!code) { setTypedError('That is not a valid barcode. Type every digit, including the small ones at the ends.'); return; }
    setTyping(false);
    void find(code);
  };
  const create = (code: string) => router.replace({ pathname: '/new-food', params: { barcode: code, day, meal } });

  const dialogs = (
    <>
      <Sheet open={typing} onClose={() => setTyping(false)} title="Type the barcode">
        <Field label="Number under the bars" value={typed} onChangeText={(v) => { setTyped(v); setTypedError(null); }} error={typedError} keyboardType="number-pad" autoFocus onSubmitEditing={submitTyped} />
        <Button label="Look it up" onPress={submitTyped} />
      </Sheet>
      <Sheet open={state.step === 'missing'} onClose={again} title="Not in the food databases">
        <T tone="soft">Copy the numbers from its label once, and barcode {state.step === 'missing' ? printedBarcode(state.code) : ''} will scan from then on.</T>
        <Button label="Create from label" onPress={() => { if (state.step === 'missing') create(state.code); }} />
        <Button kind="secondary" label="Scan again" onPress={again} />
      </Sheet>
      <Sheet open={state.step === 'failed'} onClose={again} title="Could not look that up">
        <T tone="soft">{state.step === 'failed' ? state.message : ''}</T>
        <Button label="Try again" onPress={() => { if (state.step === 'failed') void find(state.code); }} />
        <Button kind="secondary" label="Create from label" onPress={() => { if (state.step === 'failed') create(state.code); }} />
      </Sheet>
    </>
  );

  if (!permission?.granted) {
    return (
      <Screen back="close" title="Scan a barcode">
        {permission ? (
          <View style={{ gap: 12, paddingTop: 24 }}>
            <T v="title">Allow the camera to scan</T>
            <T tone="soft" style={{ marginBottom: 8 }}>Tare reads the barcode on your phone. No photo is taken or sent.</T>
            {permission.canAskAgain ? <Button label="Allow camera" onPress={() => void request()} />
              : <Button label="Open phone settings" onPress={() => void Linking.openSettings()} />}
            <Button kind="secondary" label="Type the number instead" onPress={() => setTyping(true)} />
            {state.step === 'looking' ? <ActivityIndicator accessibilityLabel="Looking up the product" /> : null}
          </View>
        ) : null}
        {dialogs}
      </Screen>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      {focused ? (
        <CameraView style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} facing="back" enableTorch={torch}
          barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'] }} onBarcodeScanned={state.step === 'scanning' && !typing ? onScan : undefined} />
      ) : null}
      <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 6, flexDirection: 'row', justifyContent: 'space-between' }}>
        <IconButton icon="close" color="#FFF" label="Close" onPress={() => router.back()} style={{ backgroundColor: 'rgba(0,0,0,0.55)' }} />
        <IconButton icon={torch ? 'flashlight' : 'flashlight-off'} color="#FFF" label={torch ? 'Turn light off' : 'Turn light on'} onPress={() => setTorch(!torch)} style={{ backgroundColor: 'rgba(0,0,0,0.55)' }} />
      </View>
      <View pointerEvents="none" style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: '82%', maxWidth: 420, aspectRatio: 1.7, borderWidth: 4, borderColor: '#FFF', borderRadius: 16, alignItems: 'center', justifyContent: 'center' }}>
          {state.step === 'looking' ? <ActivityIndicator size="large" color="#FFF" accessibilityLabel="Looking up the product" /> : null}
        </View>
      </View>
      <View style={{ backgroundColor: 'rgba(0,0,0,0.75)', padding: 20, paddingBottom: 20 + insets.bottom, gap: 12 }}>
        <T v="strong" accessibilityLiveRegion="polite" style={{ color: '#FFF', textAlign: 'center' }}>{state.step === 'looking' ? 'Looking it up' : 'Fit the barcode inside the frame'}</T>
        <Button kind="secondary" label="Type the number" onPress={() => setTyping(true)} />
      </View>
      {dialogs}
    </View>
  );
}
