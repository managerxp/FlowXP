/*
 * A panel from the bottom of the screen that stays above the keyboard. The fields scroll; the main button is pinned under them, so it
 * is never behind the keys. 'padding' on Android too: with the app drawn edge to edge, Android no longer shrinks the window by itself.
 */
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from './icons.tsx';
import { t } from './i18n.ts';
import { color } from './ui.tsx';

export default function Sheet({ title, onClose, footer, children }: { title: string; onClose: () => void; footer?: ReactNode; children: ReactNode }) {
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: '#11172f88' }}>
        <SafeAreaView edges={['top']} style={{ flex: 1, justifyContent: 'flex-end' }}>
          <Pressable accessibilityRole="button" accessibilityLabel={t('Close')} style={{ flexGrow: 1, minHeight: 24 }} onPress={onClose} />
          <SafeAreaView edges={['bottom']} style={{ flexShrink: 1, width: '100%', maxWidth: 560, alignSelf: 'center', backgroundColor: color.card, borderTopLeftRadius: 28, borderTopRightRadius: 28, borderCurve: 'continuous' }}>
            <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: color.lineStrong, marginTop: 10 }} />
            <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 20, paddingRight: 8 }}>
              <Text accessibilityRole="header" style={{ flex: 1, fontSize: 20, fontWeight: '600', color: color.ink }}>{title}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={t('Close')} onPress={onClose} hitSlop={6} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="close" size={24} color={color.soft} /></Pressable>
            </View>
            <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 4, paddingBottom: 12, gap: 12 }} keyboardShouldPersistTaps="handled">{children}</ScrollView>
            {footer ? <View style={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12, gap: 8 }}>{footer}</View> : null}
          </SafeAreaView>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}
