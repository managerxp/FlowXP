/*
 * A panel from the bottom of the screen that stays above the keyboard. The fields scroll; the main button is pinned under them, so it
 * is never behind the keys. 'padding' on Android too: with the app drawn edge to edge, Android no longer shrinks the window by itself.
 * It comes up on a spring with no overshoot while the dim behind it fades (not slides) in; closing is quicker. Reduce motion: a plain fade.
 */
import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, Easing, KeyboardAvoidingView, Modal, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from './icons.tsx';
import { t } from './i18n.ts';
import { useReduceMotion } from './motion.tsx';
import { color } from './ui.tsx';

export default function Sheet({ title, onClose, footer, children }: { title: string; onClose: () => void; footer?: ReactNode; children: ReactNode }) {
  const reduce = useReduceMotion();
  const { height } = useWindowDimensions();
  const up = useRef(new Animated.Value(0)).current;   // 0 = away, 1 = shown
  const leaving = useRef(false);
  useEffect(() => {
    const run = reduce
      ? Animated.timing(up, { toValue: 1, duration: 150, useNativeDriver: true })
      : Animated.spring(up, { toValue: 1, stiffness: 300, damping: 35, mass: 1, overshootClamping: true, useNativeDriver: true });
    run.start();
    return () => run.stop();
  }, [reduce, up]);
  const close = () => {
    if (leaving.current) return;
    leaving.current = true;
    Animated.timing(up, { toValue: 0, duration: 160, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start(() => onClose());
  };
  return (
    <Modal visible transparent animationType="none" onRequestClose={close} statusBarTranslucent navigationBarTranslucent>
      <Animated.View pointerEvents="none" style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: '#11172f88', opacity: up }} />
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <SafeAreaView edges={['top']} style={{ flex: 1, justifyContent: 'flex-end' }}>
          <Pressable accessibilityRole="button" accessibilityLabel={t('Close')} style={{ flexGrow: 1, minHeight: 24 }} onPress={close} />
          <Animated.View style={{ width: '100%', maxWidth: 560, alignSelf: 'center', flexShrink: 1, opacity: reduce ? up : 1, transform: reduce ? [] : [{ translateY: up.interpolate({ inputRange: [0, 1], outputRange: [Math.round(height * 0.6), 0] }) }] }}>
            <SafeAreaView edges={['bottom']} style={{ flexShrink: 1, width: '100%', backgroundColor: color.card, borderTopLeftRadius: 28, borderTopRightRadius: 28, borderCurve: 'continuous' }}>
              <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: color.lineStrong, marginTop: 10 }} />
              <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 20, paddingRight: 8 }}>
                <Text accessibilityRole="header" style={{ flex: 1, fontSize: 20, fontWeight: '600', color: color.ink }}>{title}</Text>
                <Pressable accessibilityRole="button" accessibilityLabel={t('Close')} onPress={close} hitSlop={6} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="close" size={24} color={color.soft} /></Pressable>
              </View>
              <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 4, paddingBottom: 12, gap: 12 }} keyboardShouldPersistTaps="handled">{children}</ScrollView>
              {footer ? <View style={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12, gap: 8 }}>{footer}</View> : null}
            </SafeAreaView>
          </Animated.View>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}
