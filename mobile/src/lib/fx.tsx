/* The small touches: hold to fill, slide to confirm, a photo that grows to the screen, "Copied", the plus menu, and the paper plane when something is sent.
   One place, so they all behave alike. Every one of them stands still for a person who has asked their phone to reduce motion, and none of them loops. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
// ponytail: React Native's own clipboard (deprecated, still in 0.86) so this ships as an update; move to expo-clipboard with the next APK build
import { Clipboard, Modal, Pressable, Text, View, useWindowDimensions, type ViewStyle } from 'react-native';
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { Ionicons, type IconName } from './icons.tsx';
import { light, success } from './haptic.ts';
import { t } from './i18n.ts';
import { Button, color } from './ui.tsx';
import { radius } from './theme.ts';

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const HOLD_MS = 900;

/** For something that cannot be undone: the button fills while it is held and acts only when full; letting go empties it. A screen reader cannot hold,
 *  so for it (`ask`) the usual yes/no question opens instead. */
export function HoldButton({ title, onDone, ask, style }: { title: string; onDone: () => void; ask: () => void; style?: ViewStyle }) {
  const reduced = useReducedMotion();
  const p = useSharedValue(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [hint, setHint] = useState(false);
  useEffect(() => () => clearTimeout(timer.current), []);
  const start = () => {
    setHint(false);
    // the timer does the work, not the animation: with "reduce motion" on an animation would finish at once
    p.set(withTiming(1, { duration: HOLD_MS, easing: Easing.linear, reduceMotion: ReduceMotion.Never }));
    timer.current = setTimeout(() => { timer.current = undefined; success(); p.set(0); onDone(); }, HOLD_MS);
  };
  const stop = () => {
    if (!timer.current) return;
    clearTimeout(timer.current); timer.current = undefined; setHint(true);
    p.set(withTiming(0, { duration: 180, easing: EASE_OUT }));
  };
  const fill = useAnimatedStyle(() => (reduced ? { opacity: p.get(), width: '100%' } : { width: `${p.get() * 100}%` }));
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={t(title)} accessibilityActions={[{ name: 'activate' }]} onAccessibilityAction={ask} onAccessibilityTap={ask}
      onPressIn={start} onPressOut={stop}
      style={[{ minHeight: 52, borderRadius: radius.control, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, borderWidth: 1, borderColor: color.dangerLine, backgroundColor: color.card }, style]}>
      <Animated.View style={[{ position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: color.dangerBg }, fill]} />
      <Text style={{ color: color.danger, fontSize: 16, fontWeight: '600', textAlign: 'center' }}>{t(title)}</Text>
      {hint ? <Text accessibilityLiveRegion="polite" style={{ color: color.danger, fontSize: 12 }}>{t('Keep holding')}</Text> : null}
    </Pressable>
  );
}

const KNOB = 52;
/** For the one big, final step: the knob is dragged to the end. Short of the end it springs back. A screen reader's double tap does it directly. */
export function SlideConfirm({ title, onDone }: { title: string; onDone: () => void }) {
  const x = useSharedValue(0);
  const max = useSharedValue(0);
  const fired = useRef(false);
  const finish = () => { if (!fired.current) { fired.current = true; success(); onDone(); } };
  const pan = Gesture.Pan()
    .activeOffsetX(8)
    .onUpdate((e) => { x.set(Math.max(0, Math.min(max.get(), e.translationX))); })
    .onEnd(() => {
      if (max.get() > 0 && x.get() >= max.get() * 0.85) { x.set(withTiming(max.get(), { duration: 120 })); scheduleOnRN(finish); }
      else { x.set(withSpring(0, { duration: 300, dampingRatio: 0.8 })); scheduleOnRN(light); }
    });
  const knob = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
  const words = useAnimatedStyle(() => ({ opacity: max.get() ? 1 - (x.get() / max.get()) * 0.8 : 1 }));
  return (
    <View accessible accessibilityRole="button" accessibilityLabel={t(title)} accessibilityActions={[{ name: 'activate' }]} onAccessibilityAction={finish} onAccessibilityTap={finish}
      onLayout={(e) => max.set(e.nativeEvent.layout.width - KNOB - 8)}
      style={{ height: 60, borderRadius: 30, backgroundColor: color.tint, borderWidth: 1, borderColor: color.tintLine, justifyContent: 'center', paddingHorizontal: 3 }}>
      <Animated.Text style={[{ position: 'absolute', left: KNOB, right: 12, textAlign: 'center', color: color.ink, fontSize: 16, fontWeight: '600' }, words]}>{t(title)}</Animated.Text>
      <GestureDetector gesture={pan}>
        <Animated.View style={[{ width: KNOB, height: KNOB, borderRadius: KNOB / 2, backgroundColor: color.action, alignItems: 'center', justifyContent: 'center' }, knob]}>
          <Ionicons name="chevron-forward" size={24} color={color.onAction} />
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

type Rect = { x: number; y: number; w: number };
/** A small picture that grows from where it is to fill the screen, and goes back the same way. `big` draws it at a given width. */
export function Grow({ children, big, caption, label, disabled }: { children: ReactNode; big: (width: number) => ReactNode; caption?: string; label: string; disabled?: boolean }) {
  const reduced = useReducedMotion();
  const screen = useWindowDimensions();
  const thumb = useRef<View>(null);
  const [from, setFrom] = useState<Rect | null>(null);
  const [height, setHeight] = useState(0);
  const p = useSharedValue(0);
  const width = Math.min(screen.width - 32, 520);
  const open = () => thumb.current?.measureInWindow((x, y, w, h) => { setFrom({ x: x + w / 2, y: y + h / 2, w }); p.set(0); p.set(withTiming(1, { duration: 260, easing: EASE_OUT })); });
  const close = () => {
    if (reduced) { setFrom(null); return; }
    p.set(withTiming(0, { duration: 200, easing: EASE_OUT }, (done) => { if (done) scheduleOnRN(setFrom, null); }));
  };
  const dim = useAnimatedStyle(() => ({ opacity: p.get() }));
  const picture = useAnimatedStyle(() => {
    if (!from || reduced) return { opacity: p.get() };
    const k = from.w / width; const at = p.get();
    return { opacity: height ? 1 : 0, transform: [{ translateX: (from.x - screen.width / 2) * (1 - at) }, { translateY: (from.y - screen.height / 2) * (1 - at) }, { scale: k + (1 - k) * at }] };
  });
  return (
    <>
      <Pressable ref={thumb} collapsable={false} accessibilityRole="imagebutton" accessibilityLabel={t(label)} onPress={open} disabled={disabled}>{children}</Pressable>
      <Modal visible={Boolean(from)} transparent animationType="none" onRequestClose={close} statusBarTranslucent navigationBarTranslucent>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Close')} onPress={close} style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Animated.View style={[{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: '#000000e6' }, dim]} />
          <Animated.View onLayout={(e) => setHeight(e.nativeEvent.layout.height)} style={picture}>{big(width)}</Animated.View>
          {caption ? <Animated.Text style={[{ position: 'absolute', bottom: 64, color: '#ffffff', fontSize: 16, fontWeight: '600' }, dim]}>{caption}</Animated.Text> : null}
        </Pressable>
      </Modal>
    </>
  );
}

/** Puts `text` on the clipboard and says so on the button itself. */
export function CopyButton({ text, title = 'Copy', style }: { text: string; title?: string; style?: ViewStyle }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return <Button kind="quiet" style={style} title={copied ? 'Copied' : title}
    onPress={() => { Clipboard.setString(text); light(); setCopied(true); clearTimeout(timer.current); timer.current = setTimeout(() => setCopied(false), 1600); }} />;
}

/* Frosted, not real glass: Android has no liquid-glass surface without a new native build, so this is a nearly solid card with a light edge (text stays easy to read). */
export const glass = (): ViewStyle => ({ backgroundColor: `${color.card}f0`, borderWidth: 1, borderColor: '#ffffff66', boxShadow: '0 8px 30px rgba(17, 23, 47, 0.18)' });

export type MenuItem = { icon: IconName; label: string; go: () => void };
/** The round + at the bottom corner: it turns to a cross and the choices rise above it, nearest the thumb first. */
export function PlusMenu({ items }: { items: MenuItem[] }) {
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(false);
  const p = useSharedValue(0);
  useEffect(() => { p.set(withSpring(open ? 1 : 0, { duration: 300, dampingRatio: 0.8 })); }, [open, p]);
  const turn = useAnimatedStyle(() => ({ transform: [{ rotate: `${p.get() * 45}deg` }] }));
  const rise = useAnimatedStyle(() => ({ opacity: Math.min(1, p.get()), transform: [{ translateY: reduced ? 0 : (1 - p.get()) * 16 }] }));
  if (!items.length) return null;
  return (
    <>
      {open ? <Pressable accessibilityRole="button" accessibilityLabel={t('Close')} onPress={() => setOpen(false)} style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: '#11172f55' }} /> : null}
      <View pointerEvents="box-none" style={{ position: 'absolute', right: 16, bottom: 16, alignItems: 'flex-end', gap: 12 }}>
        {open ? (
          <Animated.View style={[glass(), { borderRadius: radius.card, paddingVertical: 4, minWidth: 210 }, rise]}>
            {items.map((i) => (
              <Pressable key={i.label} accessibilityRole="button" onPress={() => { setOpen(false); i.go(); }} style={({ pressed }) => ({ minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, backgroundColor: pressed ? color.press : 'transparent' })}>
                <Ionicons name={i.icon} size={20} color={color.brand} />
                <Text style={{ color: color.ink, fontSize: 16, fontWeight: '600' }}>{t(i.label)}</Text>
              </Pressable>
            ))}
          </Animated.View>
        ) : null}
        <Pressable accessibilityRole="button" accessibilityLabel={t(open ? 'Close' : 'Add')} accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)}
          style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: color.action, alignItems: 'center', justifyContent: 'center', elevation: 4 }}>
          <Animated.View style={turn}><Ionicons name="add" size={28} color={color.onAction} /></Animated.View>
        </Pressable>
      </View>
    </>
  );
}

/** "It went": a paper plane glides in beside the words, once, with a tap. */
export function Sent({ children }: { children: string }) {
  const reduced = useReducedMotion();
  const p = useSharedValue(reduced ? 1 : 0);
  useEffect(() => { success(); p.set(0); p.set(withTiming(1, { duration: 420, easing: EASE_OUT })); }, [children, p]);
  const plane = useAnimatedStyle(() => ({ opacity: p.get(), transform: [{ translateX: (1 - p.get()) * -36 }, { translateY: (1 - p.get()) * 14 }] }));
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Animated.View style={plane}><Ionicons name="send" size={20} color={color.ok} /></Animated.View>
      <Text accessibilityLiveRegion="polite" style={{ flex: 1, color: color.ok, fontWeight: '600' }}>{children}</Text>
    </View>
  );
}
