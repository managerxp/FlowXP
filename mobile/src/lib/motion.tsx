import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, Pressable, View, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { color } from './theme.ts';
import { staggerDelay } from './motionRules.ts';
import { fail, tick } from './haptic.ts';

export { staggerDelay };

/* The few movements the app uses, in one place: things fade and rise a little into view, loading shows grey shapes that shimmer instead of a bare spinner.
   Everything stands still for a person who has asked their phone to reduce motion. Built on React Native's own Animated, running on the native side. */

/** True when the phone's "reduce motion" / "remove animations" setting is on. */
export const useReduceMotion = (): boolean => {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((v) => { if (live) setReduce(v); }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => { live = false; sub.remove(); };
  }, []);
  return reduce;
};

/** Fades its children in while lifting them a few points, once, when they first appear. `index` staggers a row of tiles or a list. */
export const FadeIn = ({ children, index = 0, style, lift = 10 }: { children: ReactNode; index?: number; style?: ViewStyle; lift?: number }) => {
  const reduce = useReduceMotion();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduce) { v.setValue(1); return; }
    const run = Animated.timing(v, { toValue: 1, duration: 260, delay: staggerDelay(index), easing: Easing.out(Easing.cubic), useNativeDriver: true });
    run.start();
    return () => run.stop();
  }, [reduce, index, v]);
  return <Animated.View style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [lift, 0] }) }] }]}>{children}</Animated.View>;
};

/** Springs its child up once: the tick that says the money is in. */
export const Pop = ({ children }: { children: ReactNode }) => {
  const reduce = useReduceMotion();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduce) { v.setValue(1); return; }
    const run = Animated.spring(v, { toValue: 1, friction: 5, tension: 90, useNativeDriver: true });
    run.start();
    return () => run.stop();
  }, [reduce, v]);
  return <Animated.View style={{ opacity: v.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' }), transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) }] }}>{children}</Animated.View>;
};

/** A short side-to-side shake with one error tap, each time `on` changes to something new. */
export const Shake = ({ on, children }: { on: unknown; children: ReactNode }) => {
  const reduce = useReduceMotion();
  const x = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!on) return;
    fail();
    if (reduce) return;
    const run = Animated.sequence([8, -7, 5, -3, 0].map((to) => Animated.timing(x, { toValue: to, duration: 60, useNativeDriver: true })));
    run.start();
    return () => run.stop();
  }, [on]);   // eslint-disable-line react-hooks/exhaustive-deps
  return <Animated.View style={{ transform: [{ translateX: x }] }}>{children}</Animated.View>;
};

/** The app's on/off switch: the knob springs across with a small bounce, and is felt once. Same props as React Native's Switch. */
export const Switch = ({ value, onValueChange, disabled, accessibilityLabel }: { value: boolean; onValueChange: (v: boolean) => void; disabled?: boolean; accessibilityLabel?: string; trackColor?: unknown; thumbColor?: string }) => {
  const reduce = useReduceMotion();
  const v = useRef(new Animated.Value(value ? 1 : 0)).current;
  useEffect(() => {
    if (reduce) { v.setValue(value ? 1 : 0); return; }
    Animated.spring(v, { toValue: value ? 1 : 0, friction: 5, tension: 120, useNativeDriver: true }).start();
  }, [value, reduce, v]);
  return (
    <Pressable accessibilityRole="switch" accessibilityState={{ checked: value, disabled: Boolean(disabled) }} accessibilityLabel={accessibilityLabel} disabled={disabled} onPress={() => { tick(); onValueChange(!value); }}
      style={{ width: 56, height: 48, justifyContent: 'center', alignItems: 'center', opacity: disabled ? 0.45 : 1 }}>
      <View style={{ width: 52, height: 30, borderRadius: 15, backgroundColor: value ? color.brand : color.lineStrong, padding: 3 }}>
        <Animated.View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: '#ffffff', elevation: 2, transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [0, 22] }) }] }} />
      </View>
    </Pressable>
  );
};

/** A heart to keep something close at hand: it pops when filled. */
export const Heart = ({ on, onPress, label }: { on: boolean; onPress: () => void; label: string }) => {
  const reduce = useReduceMotion();
  const v = useRef(new Animated.Value(1)).current;
  const press = () => {
    tick();
    if (!on && !reduce) { v.setValue(0.6); Animated.spring(v, { toValue: 1, friction: 3, tension: 160, useNativeDriver: true }).start(); }
    onPress();
  };
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: on }} onPress={press} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={{ transform: [{ scale: v }] }}>
        <Svg width={26} height={26} viewBox="0 0 24 24"><Path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.600-7 10-7 10z" fill={on ? color.danger : 'none'} stroke={on ? color.danger : color.soft} strokeWidth={2} strokeLinejoin="round" /></Svg>
      </Animated.View>
    </Pressable>
  );
};

/** A grey shape that breathes while something loads. */
export const Shimmer = ({ width = '100%', height = 14, radius = 8, style }: { width?: ViewStyle['width']; height?: number; radius?: number; style?: ViewStyle }) => {
  const reduce = useReduceMotion();
  const v = useRef(new Animated.Value(0.45)).current;
  useEffect(() => {
    if (reduce) { v.setValue(0.6); return; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(v, { toValue: 1, duration: 750, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(v, { toValue: 0.45, duration: 750, easing: Easing.inOut(Easing.quad), useNativeDriver: true })
    ]));
    loop.start();
    return () => loop.stop();
  }, [reduce, v]);
  return <Animated.View style={[{ width, height, borderRadius: radius, backgroundColor: color.line, opacity: v }, style]} />;
};

/** The shape of a list while it loads: a round icon and two lines, a few times over. */
export const SkeletonRows = ({ rows = 4 }: { rows?: number }) => (
  <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ gap: 10, paddingHorizontal: 16 }}>
    {Array.from({ length: rows }, (_, i) => (
      <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }}>
        <Shimmer width={36} height={36} radius={18} />
        <View style={{ flex: 1, gap: 8 }}><Shimmer width={`${70 - (i % 3) * 12}%`} height={14} /><Shimmer width={`${45 - (i % 2) * 10}%`} height={11} /></View>
      </View>
    ))}
  </View>
);
