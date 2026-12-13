import { ActivityIndicator, Pressable, Pressable as P2, ScrollView as S2, StyleSheet, Text, TextInput as NativeInput, Text as T2, View, View as V2, type ViewStyle } from 'react-native';
import { ago } from './ranges.ts';
import { isOfflineMessage } from './net.ts';
import { t, tx } from './i18n.ts';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Ionicons } from './icons.tsx';
import { Pop, Shake, SkeletonRows } from './motion.tsx';

import { color, display, radius, shadow } from './theme.ts';
/** The app's colours (lib/theme.ts): one shared object that follows the theme chosen in Settings > Display. */
export { color };

/** `selected` is for a choice among options (a payment method, a paper size): the chosen one is solid blue with a tick, the others are outlined, so it reads without relying on colour alone.
 *  `done` shows a tick in place of the words (see useDone). `why` is for a grey button: tapping it says what is missing, inside the button. */
export const Button = ({ title, onPress, kind: asked = 'primary', busy = false, disabled = false, selected, done = false, why, style }: { title: string; onPress: () => void; kind?: 'primary' | 'quiet' | 'danger'; busy?: boolean; disabled?: boolean; selected?: boolean; done?: boolean; why?: string; style?: ViewStyle }) => {
  const kind = selected === undefined ? asked : selected ? 'primary' : 'quiet';
  const [telling, setTelling] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => { if (!disabled) setTelling(false); return () => clearTimeout(timer.current); }, [disabled]);
  const explains = disabled && !busy && Boolean(why);
  const say = () => { setTelling(true); clearTimeout(timer.current); timer.current = setTimeout(() => setTelling(false), 2500); };
  const ink = kind === 'primary' ? color.onAction : kind === 'danger' ? color.danger : color.ink;
  return (
    <Pressable
      accessibilityRole="button" accessibilityState={{ disabled: busy || disabled, busy, ...(selected === undefined ? {} : { selected }) }} accessibilityHint={explains ? t(why!) : undefined}
      onPress={explains ? say : onPress} disabled={busy || (disabled && !explains)} android_ripple={{ color: '#ffffff33' }}
      style={({ pressed }) => [s.button, kind === 'primary' && s.primary, kind === 'quiet' && s.quiet, kind === 'danger' && s.dangerBtn, (disabled || busy) && { opacity: 0.5 }, pressed && { transform: [{ scale: 0.98 }] }, style, telling && explains && s.telling]}
    >
      {busy ? <ActivityIndicator color={kind === 'primary' ? color.onAction : color.ink} />
        : done ? <Pop><Ionicons name="checkmark" size={24} color={ink} /></Pop>
        : telling && explains ? <Shake on={why}><Text accessibilityLiveRegion="polite" style={[s.buttonText, { color: color.ink, fontSize: 14 }]}>{t(why!)}</Text></Shake>
        : <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>{selected ? <Ionicons name="checkmark" size={18} color={ink} /> : null}<Text style={[s.buttonText, { color: ink }]}>{t(title)}</Text></View>}
    </Pressable>
  );
};

/** For `<Button done={done}>`: call `flash()` once the work has succeeded and the tick shows for a moment. */
export const useDone = (): [boolean, () => void] => {
  const [done, setDone] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return [done, () => { setDone(true); clearTimeout(timer.current); timer.current = setTimeout(() => setDone(false), 1200); }];
};

/** The round - and + beside a quantity: one size (48), one look, drawn icons. `tone="tint"` is the blue one used where the order is already sent. */
export const StepButton = ({ kind, label, onPress, disabled, tone = 'wash', size = 48 }: { kind: 'add' | 'remove'; label: string; onPress: () => void; disabled?: boolean; tone?: 'wash' | 'tint'; size?: number }) => (
  <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: Boolean(disabled) }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => ({ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: tone === 'tint' ? color.tint : color.wash, opacity: disabled ? 0.4 : 1, ...(pressed ? { transform: [{ scale: 0.94 }] } : null) })}>
    <Ionicons name={kind} size={22} color={tone === 'tint' ? color.brand : color.ink} />
  </Pressable>
);

export const Screen = ({ children, pad = true }: { children: ReactNode; pad?: boolean }) => <View style={[s.screen, pad && { padding: 16 }]}>{children}</View>;
export const Title = ({ children }: { children: ReactNode }) => <Text accessibilityRole="header" style={s.title}>{tx(children)}</Text>;
export const Soft = ({ children, style }: { children: ReactNode; style?: object }) => <Text style={[s.soft, style]}>{tx(children)}</Text>;
export const ErrorText = ({ children }: { children: ReactNode }) => (children ? <Shake on={typeof children === 'string' ? children : Boolean(children)}><Text accessibilityRole="alert" style={s.error}>{children}</Text></Shake> : null);

/* Every text box in the app is this one. Android's own hint colour follows the device's theme and came out white on a white box on a dark-mode tablet,
   which left whole forms as blank boxes; the hint colour is therefore always set here. The guard is test/textboxes.test.ts. */
export type TextInput = NativeInput;
export const TextInput = (props: React.ComponentProps<typeof NativeInput> & { ref?: React.Ref<NativeInput> }) => <NativeInput placeholderTextColor={color.soft} {...props} />;

const makeStyles = () => StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  title: { fontSize: 26, fontFamily: display.bold, color: color.ink, letterSpacing: -0.4 },
  soft: { color: color.soft, fontSize: 14 },
  error: { color: color.danger, fontSize: 14, marginVertical: 6 },
  button: { minHeight: 52, borderRadius: radius.control, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  primary: { backgroundColor: color.action },
  quiet: { backgroundColor: color.card, borderWidth: 1, borderColor: color.lineStrong },
  dangerBtn: { backgroundColor: color.dangerBg },
  buttonText: { textAlign: 'center', color: color.onAction, fontSize: 16, fontWeight: '600', letterSpacing: 0.1 },
  telling: { opacity: 1, backgroundColor: color.card, borderWidth: 1, borderColor: color.lineStrong },
  input: { minHeight: 52, borderWidth: 1, borderColor: color.lineStrong, borderRadius: radius.control, borderCurve: 'continuous', paddingHorizontal: 14, fontSize: 16, backgroundColor: color.card, color: color.ink },
  card: { backgroundColor: color.card, borderRadius: radius.card, borderCurve: 'continuous', borderWidth: 1, borderColor: color.line, padding: 16, boxShadow: shadow.card }
});

export const s = makeStyles();
/** After the theme changes: the shared styles take the new colours (the screens then redraw, see app/_layout.tsx). */
export const rebuildStyles = () => { Object.assign(s, makeStyles()); };

/* ── pieces shared by the pages ───────────────────────────────────────── */

/** A row of filter chips (a date range, a category). The chosen one is filled. */
export const Chips = <T extends string>({ items, value, onChange }: { items: { id: T; label: string }[]; value: T; onChange: (id: T) => void }) => (
  <S2 horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingVertical: 4 }} style={{ flexGrow: 0, flexShrink: 0 }}>
    {/* a ScrollView shrinks by default, which cut the chips off at the bottom when the screen was full */}
    {items.map((i) => (
      <P2 key={i.id} accessibilityRole="button" accessibilityState={{ selected: value === i.id }} onPress={() => onChange(i.id)}
        style={({ pressed }) => ({ minHeight: 48, paddingHorizontal: 16, justifyContent: 'center', borderRadius: radius.pill, backgroundColor: value === i.id ? color.action : color.card, borderWidth: 1, borderColor: value === i.id ? color.action : color.lineStrong, ...(pressed ? { transform: [{ scale: 0.97 }] } : null) })}>
        <T2 style={{ color: value === i.id ? color.onAction : color.ink, fontWeight: '600' }}>{t(i.label)}</T2>
      </P2>
    ))}
  </S2>
);

/** One figure with its label: a day's sales, the bills owed. */
export const Stat = ({ label, value, note, tone }: { label: string; value: string; note?: string; tone?: string }) => (
  <V2 style={[s.card, { flex: 1, minWidth: 140, gap: 2 }]}>
    <T2 style={{ color: color.soft, fontSize: 13 }}>{t(label)}</T2>
    <T2 style={{ color: tone ?? color.ink, fontSize: 24, fontFamily: display.bold, letterSpacing: -0.4, fontVariant: ['tabular-nums'] }}>{value}</T2>
    {note ? <T2 style={{ color: color.soft, fontSize: 12 }}>{t(note)}</T2> : null}
  </V2>
);

/** A label on the left and a value on the right, in a list. */
export const Line = ({ left, right, sub, onPress, icon, lead, selected, extra }: { left: string; right?: string; sub?: string; onPress?: () => void; icon?: React.ComponentProps<typeof Ionicons>['name']; lead?: ReactNode; selected?: boolean; /** under the second line, e.g. a barcode label */ extra?: ReactNode }) => (
  <P2 disabled={!onPress} onPress={onPress} accessibilityRole={onPress ? 'button' : undefined} accessibilityState={selected === undefined ? undefined : { selected }} android_ripple={onPress ? { color: '#0b57ff22' } : undefined}
    style={({ pressed }) => ({ minHeight: 56, paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: 1, borderColor: color.line, backgroundColor: pressed || selected ? color.press : color.card, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 })}>
    {lead}
    {icon ? <V2 style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: color.wash, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={icon} size={20} color={color.ink} /></V2> : null}
    <V2 style={{ flex: 1 }}>
      <T2 style={{ fontSize: 16, fontWeight: '500', color: color.ink }}>{t(left)}</T2>
      {sub ? <T2 style={{ color: color.soft, fontSize: 13 }}>{t(sub)}</T2> : null}
      {extra}
    </V2>
    {right ? <T2 style={{ fontSize: 16, fontWeight: '600', color: color.ink, fontVariant: ['tabular-nums'] }}>{t(right)}</T2> : null}
    {selected ? <Ionicons name="checkmark-circle" size={22} color={color.brand} /> : null}
  </P2>
);

/** A small rounded label for a state (Paid, Unpaid, Cancelled). Always words, never colour alone. */
export const Pill = ({ label, tone, bg }: { label: string; tone: string; bg?: string }) => (
  <V2 style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: bg ?? color.wash }}><T2 style={{ color: tone, fontSize: 12, fontWeight: '600' }}>{t(label)}</T2></V2>
);

/** Rows kept together in one rounded card, with hairlines between them. Put `Line` or `ListRow` rows inside. */
/** True inside a padded panel or card (formKit), where a Group must not add its own side margin on top. */
export const InsetContext = createContext(false);
export const Group = ({ children, flush = false }: { children: ReactNode; flush?: boolean }) => {
  const inset = useContext(InsetContext);
  return (
  <V2 style={{ marginHorizontal: flush || inset ? 0 : 16, borderRadius: radius.card, borderCurve: 'continuous', borderWidth: 1, borderColor: color.line, backgroundColor: color.card, overflow: 'hidden', boxShadow: shadow.card }}>
    <V2 style={{ marginTop: -1 }}>{children}</V2>
  </V2>
);
};

/** The days of a period as bars: the tallest is the best day and the last one is the accent colour. `money` formats the spoken label. */
export const TrendBars = ({ days, money, heights }: { days: { date: string; total: number }[]; money: (n: number) => string; heights: number[] }) => (
  <V2 style={[s.card, { marginHorizontal: 16, gap: 10 }]}>
    <V2 style={{ flexDirection: 'row', alignItems: 'flex-end', height: 120, gap: 4 }}>
      {days.map((d, i) => <V2 key={d.date} accessibilityLabel={`${d.date}: ${money(d.total)}`} style={{ flex: 1, height: `${Math.max(heights[i] * 100, 3)}%`, backgroundColor: i === days.length - 1 ? color.brand : color.tintLine, borderRadius: 6, borderCurve: 'continuous' }} />)}
    </V2>
    <V2 style={{ flexDirection: 'row', justifyContent: 'space-between' }}><T2 style={{ color: color.soft, fontSize: 13 }}>{days[0]?.date.slice(5)}</T2><T2 style={{ color: color.soft, fontSize: 13 }}>{days[days.length - 1]?.date.slice(5)}</T2></V2>
  </V2>
);

/** A round avatar made of initials (a customer, a person). */
export const Initials = ({ name, size = 44 }: { name?: string | null; size?: number }) => (
  <V2 style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: color.wash }}>
    <T2 style={{ color: color.ink, fontWeight: '600', fontSize: size * 0.36 }}>{(name ?? '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?'}</T2>
  </V2>
);

/** A row in a list of records (a bill, an order): title and detail on the left, the amount and a state pill on the right. */
export const ListRow = ({ title, sub, right, rightTone, pill, pillTone, pillBg, onPress, dim, avatar }: { title: string; sub?: string; right?: string; rightTone?: string; pill?: string; pillTone?: string; pillBg?: string; onPress?: () => void; dim?: boolean; avatar?: string }) => (
  <P2 disabled={!onPress} onPress={onPress} accessibilityRole={onPress ? 'button' : undefined} android_ripple={onPress ? { color: color.press } : undefined}
    style={({ pressed }) => ({ minHeight: 64, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1, borderColor: color.line, backgroundColor: pressed ? color.wash : color.card, flexDirection: 'row', alignItems: 'center', gap: 12, opacity: dim ? 0.6 : 1 })}>
    {avatar ? <Initials name={avatar} /> : null}
    <V2 style={{ flex: 1, gap: 2 }}>
      <T2 numberOfLines={1} style={{ fontSize: 16, fontWeight: '600', color: color.ink }}>{title}</T2>
      {sub ? <T2 numberOfLines={1} style={{ fontSize: 13, color: color.soft }}>{sub}</T2> : null}
    </V2>
    <V2 style={{ alignItems: 'flex-end', gap: 4 }}>
      {right ? <T2 style={{ fontSize: 16, fontWeight: '600', color: rightTone ?? color.ink, fontVariant: ['tabular-nums'] }}>{right}</T2> : null}
      {pill ? <Pill label={pill} tone={pillTone ?? color.soft} bg={pillBg} /> : null}
    </V2>
  </P2>
);

export const SectionTitle = ({ children }: { children: ReactNode }) => <T2 style={{ fontSize: 17, fontFamily: display.bold, letterSpacing: -0.2, color: color.ink, paddingHorizontal: 16, paddingTop: 24, paddingBottom: 8 }}>{tx(children)}</T2>;

/** Shown above a page that is displaying what was saved last time because there is no signal. */
export const SavedNote = ({ at }: { at: number | null }) => (at ? <T2 accessibilityLiveRegion="polite" style={{ color: color.warn, paddingHorizontal: 16, paddingVertical: 6, fontSize: 13 }}>{t('No internet. Showing what was saved {when}.', { when: ago(at) })}</T2> : null);

export const Empty = ({ children }: { children: ReactNode }) => <T2 style={{ color: color.soft, padding: 24, textAlign: 'center' }}>{tx(children)}</T2>;

/** Something is loading: a spinner and, after a moment, what it is waiting for (never a blank screen). */
export const Loading = ({ what = 'Loading' }: { what?: string }) => (
  <V2 accessibilityLiveRegion="polite" accessibilityLabel={`${t(what)}…`} style={{ paddingVertical: 16, gap: 8 }}>
    <SkeletonRows rows={3} />
    <T2 style={{ color: color.soft, textAlign: 'center', fontSize: 13 }}>{t(what)}…</T2>
  </V2>
);

/** Something failed: what happened, in the server's words, and a way to try again. */
export const Failed = ({ message, onRetry }: { message: string; onRetry?: () => void }) => isOfflineMessage(message) ? (
  <V2 accessibilityRole="alert" style={[s.card, { margin: 16, gap: 10, alignItems: 'center', borderColor: color.warnLine, backgroundColor: color.warnBg }]}>
    <Ionicons name="cloud-offline-outline" size={40} color={color.warn} />
    <T2 style={{ color: color.warn, fontWeight: '600', fontSize: 18 }}>{t('No internet')}</T2>
    <T2 style={{ color: color.ink, textAlign: 'center' }}>{t('This needs a connection. Check your Wi-Fi or mobile data, then try again. Bills you make are saved on this phone and sent later.')}</T2>
    {onRetry ? <Button title="Try again" onPress={onRetry} /> : null}
  </V2>
) : (
  <V2 accessibilityRole="alert" style={[s.card, { margin: 16, gap: 10, borderColor: color.dangerLine, backgroundColor: color.dangerBg }]}>
    <T2 style={{ color: color.danger, fontWeight: '600' }}>{message}</T2>
    {onRetry ? <Button title="Try again" kind="quiet" onPress={onRetry} /> : null}
  </V2>
);
