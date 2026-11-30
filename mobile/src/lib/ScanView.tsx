/*
 * The barcode camera: the whole picture reads codes (no box or line to aim at). Over it: back, a USB / Bluetooth scanner, typing the
 * number, the torch and zoom. A typed number goes the same way as a scanned one. Zoom helps with small or far codes.
 */
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { CameraView, type BarcodeType } from 'expo-camera';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from './icons.tsx';
import Sheet from './Sheet.tsx';
import { useSideBySide } from './ScanScreen.tsx';
import { t } from './i18n.ts';
import { Button, TextInput, s } from './ui.tsx';

/* The camera takes zoom as a share of its own maximum, which differs between phones: the labels count the steps, near enough to "times". */
const ZOOMS = [{ label: '1×', value: 0 }, { label: '2×', value: 0.12 }, { label: '3×', value: 0.25 }];
const TYPES: BarcodeType[] = ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'code39', 'itf14', 'qr'];

type Icon = React.ComponentProps<typeof Ionicons>['name'];
const Round = ({ label, icon, text, on, onPress }: { label: string; icon?: Icon; text?: string; on?: boolean; onPress: () => void }) => (
  <Pressable accessibilityRole="button" accessibilityLabel={t(label)} accessibilityState={{ selected: on }} onPress={onPress} style={{ alignItems: 'center', gap: 6, minWidth: 72 }}>
    <View style={{ width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? '#ffffff' : '#00000066' }}>
      {icon ? <Ionicons name={icon} size={26} color={on ? '#111827' : '#ffffff'} /> : <Text style={{ fontSize: 17, fontWeight: '600', color: on ? '#111827' : '#ffffff' }}>{text}</Text>}
    </View>
    <Text style={{ color: '#ffffff', fontSize: 13, fontWeight: '600', textShadowColor: '#000000aa', textShadowRadius: 4 }}>{t(label)}</Text>
  </Pressable>
);

export default function ScanView({ onCode, onBack, title = 'Scan' }: { onCode: (code: string) => void; onBack: () => void; title?: string }) {
  const [torch, setTorch] = useState(false);
  const [zoom, setZoom] = useState(0);
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState('');
  const side = useSideBySide();
  const send = () => { const code = typed.trim(); if (!code) return; setTyping(false); setTyped(''); onCode(code); };

  return (
    <View style={{ flex: 1, minHeight: 220, backgroundColor: '#000', overflow: 'hidden', borderBottomRightRadius: 28, ...(side ? { borderTopRightRadius: 28 } : { borderBottomLeftRadius: 28 }) }}>
      <CameraView style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 }} facing="back" enableTorch={torch} zoom={ZOOMS[zoom].value}
        onBarcodeScanned={typing ? undefined : ({ data }) => onCode(data)} barcodeScannerSettings={{ barcodeTypes: TYPES }} />
      <SafeAreaView edges={side ? ['top', 'bottom', 'left'] : ['top']} style={{ flex: 1, justifyContent: 'space-between' }} pointerEvents="box-none">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8 }}>
          <Pressable accessibilityRole="button" accessibilityLabel={t('Back')} onPress={onBack} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="chevron-back" size={28} color="#ffffff" /></Pressable>
          <Text accessibilityRole="header" style={{ color: '#ffffff', fontSize: 20, fontWeight: '600', textShadowColor: '#000000aa', textShadowRadius: 4 }}>{t(title)}</Text>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-evenly', paddingVertical: 12 }}>
          <Round label="Scanner" icon="barcode-outline" onPress={() => router.push('/scanner-setup')} />
          <Round label="Type code" icon="keypad-outline" onPress={() => setTyping(true)} />
          <Round label="Torch" icon="flashlight-outline" on={torch} onPress={() => setTorch((v) => !v)} />
          <Round label="Zoom" text={ZOOMS[zoom].label} on={zoom > 0} onPress={() => setZoom((z) => (z + 1) % ZOOMS.length)} />
        </View>
      </SafeAreaView>
      {typing ? (
        <Sheet title={t('Type the barcode')} onClose={() => setTyping(false)} footer={<Button title="Find" onPress={send} disabled={!typed.trim()} />}>
          <TextInput style={[s.input, { fontSize: 20, letterSpacing: 1 }]} value={typed} onChangeText={setTyped} onSubmitEditing={send} autoFocus autoCapitalize="characters" autoCorrect={false} returnKeyType="search" keyboardType="visible-password" placeholder={t('The number under the bars')} accessibilityLabel={t('Type the barcode')} />
        </Sheet>
      ) : null}
    </View>
  );
}
