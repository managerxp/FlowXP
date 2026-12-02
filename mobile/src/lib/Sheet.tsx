/*
 * A panel from the bottom of the screen that stays above the keyboard. The fields scroll; the main button is pinned under them, so it
 * is never behind the keys. 'padding' on Android too: with the app drawn edge to edge, Android no longer shrinks the window by itself.
 * It comes up on a spring with no overshoot while the dim behind it fades in. Drag the top bar down, or flick it, to dismiss: the panel follows the finger,
 * carries its speed into the spring, resists when pulled up, and gives a light tap if it snaps back. Reduce motion: no movement at all.
 * Reanimated runs all of it on the UI thread, so it stays smooth while the screen is busy.
 */
import { useCallback, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import Animated, { Easing, Extrapolation, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from './icons.tsx';
import { t } from './i18n.ts';
import { project, rubberband } from './gestureMath.ts';
import { light } from './haptic.ts';
import { color } from './ui.tsx';

export default function Sheet({ title, onClose, footer, children }: { title: string; onClose: () => void; footer?: ReactNode; children: ReactNode }) {
  const reduced = useReducedMotion();
  const { height: away } = useWindowDimensions();   // far enough to be off screen whatever the panel's height
  const y = useSharedValue(reduced ? 0 : away);
  const from = useSharedValue(0);
  const panelHeight = useSharedValue(320);
  const closing = useRef(false);
  const latest = useRef(onClose);
  latest.current = onClose;
  const finish = useCallback(() => { if (!closing.current) { closing.current = true; latest.current(); } }, []);

  useEffect(() => { if (!reduced) y.set(withSpring(0, { duration: 300, dampingRatio: 1, overshootClamping: true })); }, [reduced, y]);

  /* the Close button, the dim area and Android's Back */
  const dismiss = useCallback(() => {
    if (closing.current) return;
    if (reduced) { finish(); return; }
    y.set(withTiming(away, { duration: 200, easing: Easing.bezier(0.23, 1, 0.32, 1) }, (done) => { if (done) scheduleOnRN(finish); }));
  }, [reduced, away, y, finish]);

  const pan = useMemo(() => Gesture.Pan()
    .activeOffsetY([-10, 10])
    .onStart(() => { from.set(y.get()); })
    .onUpdate((e) => {
      const next = from.get() + e.translationY;
      y.set(next >= 0 ? next : rubberband(next, 300));
    })
    .onEnd((e) => {
      if (y.get() + project(e.velocityY) > panelHeight.get() * 0.4) {
        y.set(withSpring(away, { duration: 300, dampingRatio: 1, velocity: e.velocityY, overshootClamping: true }, (done) => { if (done) scheduleOnRN(finish); }));
      } else {
        const moved = Math.abs(y.get()) > 24;
        y.set(withSpring(0, { duration: 300, dampingRatio: 0.8, velocity: e.velocityY }));
        if (moved) scheduleOnRN(light);
      }
    }), [away, finish, from, panelHeight, y]);

  const backdrop = useAnimatedStyle(() => ({ opacity: interpolate(y.get(), [0, away], [1, 0], Extrapolation.CLAMP) }));
  const panel = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() }] }));

  return (
    <Modal visible transparent animationType="none" onRequestClose={dismiss} statusBarTranslucent navigationBarTranslucent>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: '#11172f88' }, backdrop]} />
        <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
          <SafeAreaView edges={['top']} style={{ flex: 1, justifyContent: 'flex-end' }}>
            <Pressable accessibilityRole="button" accessibilityLabel={t('Close')} style={{ flexGrow: 1, minHeight: 24 }} onPress={dismiss} />
            <Animated.View onLayout={(e) => { panelHeight.set(e.nativeEvent.layout.height); }} style={[{ width: '100%', maxWidth: 560, alignSelf: 'center', flexShrink: 1 }, panel]}>
              <SafeAreaView edges={['bottom']} style={{ flexShrink: 1, width: '100%', backgroundColor: color.card, borderTopLeftRadius: 28, borderTopRightRadius: 28, borderCurve: 'continuous' }}>
                <GestureDetector gesture={pan}>
                  <View collapsable={false}>
                    <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: color.lineStrong, marginTop: 10 }} />
                    <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 20, paddingRight: 8 }}>
                      <Text accessibilityRole="header" style={{ flex: 1, fontSize: 20, fontWeight: '600', color: color.ink }}>{title}</Text>
                      <Pressable accessibilityRole="button" accessibilityLabel={t('Close')} onPress={dismiss} hitSlop={6} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="close" size={24} color={color.soft} /></Pressable>
                    </View>
                  </View>
                </GestureDetector>
                <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 4, paddingBottom: 12, gap: 12 }} keyboardShouldPersistTaps="handled">{children}</ScrollView>
                {footer ? <View style={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12, gap: 8 }}>{footer}</View> : null}
              </SafeAreaView>
            </Animated.View>
          </SafeAreaView>
        </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </Modal>
  );
}
