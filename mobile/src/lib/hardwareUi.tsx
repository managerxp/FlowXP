/*
 * The pieces the Hardware pages are built from: a titled card of rows, a row with a coloured icon square (and a switch, a stepper or an arrow on its right),
 * a choice shown as one bar (Bluetooth, Wi-Fi, USB), and a small badge that says in words how a device is doing.
 */
import { Children, type ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Switch } from './motion.tsx';
import { Ionicons, type IconName } from './icons.tsx';
import { t } from './i18n.ts';
import { color, display, radius, shadow } from './theme.ts';

export type Tone = 'brand' | 'ok' | 'warn' | 'danger';
const toneOf = (tone: Tone) => ({ brand: [color.brand, color.tint], ok: [color.ok, color.okBg], warn: [color.warn, color.warnBg], danger: [color.danger, color.dangerBg] }[tone] as [string, string]);

export const IconTile = ({ icon, tone = 'brand', size = 44 }: { icon: IconName; tone?: Tone; size?: number }) => (
  <View style={{ width: size, height: size, borderRadius: 14, borderCurve: 'continuous', backgroundColor: toneOf(tone)[1], alignItems: 'center', justifyContent: 'center' }}><Ionicons name={icon} size={size / 2} color={toneOf(tone)[0]} /></View>
);

export const cardStyle = () => ({ backgroundColor: color.card, borderRadius: radius.card, borderCurve: 'continuous' as const, borderWidth: 1, borderColor: color.line, boxShadow: shadow.card });

/** A small heading in capitals, then one card; its rows are separated by hairlines. */
export const Section = ({ title, children }: { title?: string; children: ReactNode }) => (
  <View style={{ gap: 8 }}>
    {title ? <Text accessibilityRole="header" style={{ color: color.soft, fontSize: 12, fontWeight: '600', letterSpacing: 0.8, textTransform: 'uppercase', paddingHorizontal: 4 }}>{t(title)}</Text> : null}
    <View style={[cardStyle(), { overflow: 'hidden' }]}>
      {Children.toArray(children).map((child, i) => <View key={i} style={i ? { borderTopWidth: 1, borderColor: color.line } : undefined}>{child}</View>)}
    </View>
  </View>
);

export const Row = ({ icon, tone, title, sub, right, onPress }: { icon?: IconName; tone?: Tone; title: string; sub?: string; right?: ReactNode; onPress?: () => void }) => (
  <Pressable disabled={!onPress} onPress={onPress} accessibilityRole={onPress ? 'button' : undefined} android_ripple={onPress ? { color: color.press } : undefined}
    style={({ pressed }) => ({ minHeight: 68, paddingHorizontal: 14, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: pressed ? color.press : 'transparent' })}>
    {icon ? <IconTile icon={icon} tone={tone} /> : null}
    <View style={{ flex: 1, gap: 2 }}>
      <Text style={{ color: color.ink, fontSize: 16, fontWeight: '600' }}>{t(title)}</Text>
      {sub ? <Text style={{ color: color.soft, fontSize: 13, lineHeight: 18 }}>{t(sub)}</Text> : null}
    </View>
    {right ?? (onPress ? <Ionicons name="chevron-forward" size={20} color={color.soft} /> : null)}
  </Pressable>
);

export const SwitchRow = ({ icon, tone, title, sub, value, onChange }: { icon?: IconName; tone?: Tone; title: string; sub?: string; value: boolean; onChange: (on: boolean) => void }) => (
  <Row icon={icon} tone={tone} title={title} sub={sub} right={<Switch value={value} onValueChange={onChange} accessibilityLabel={t(title)} trackColor={{ true: color.brand, false: color.lineStrong }} thumbColor="#ffffff" />} />
);

const Step = ({ sign, label, off, onPress }: { sign: string; label: string; off: boolean; onPress: () => void }) => (
  <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: off }} disabled={off} onPress={onPress} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
    <Text style={{ color: off ? color.lineStrong : color.ink, fontSize: 22 }}>{sign}</Text>
  </Pressable>
);
export const Stepper = ({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void }) => (
  <View style={{ flexDirection: 'row', alignItems: 'center', borderRadius: radius.pill, borderWidth: 1, borderColor: color.line, backgroundColor: color.bg }}>
    <Step sign="−" label={`${t(label)} −`} off={value <= min} onPress={() => onChange(value - 1)} />
    <Text accessibilityLiveRegion="polite" style={{ minWidth: 22, textAlign: 'center', color: color.brand, fontSize: 16, fontFamily: display.bold }}>{value}</Text>
    <Step sign="+" label={`${t(label)} +`} off={value >= max} onPress={() => onChange(value + 1)} />
  </View>
);

/** One bar with the choices side by side; the chosen one is filled. */
export const Segmented = <T extends string>({ items, value, onChange }: { items: { id: T; label: string; icon?: IconName }[]; value: T; onChange: (id: T) => void }) => (
  <View style={{ flexDirection: 'row', gap: 4, padding: 4, borderRadius: radius.pill, borderWidth: 1, borderColor: color.line, backgroundColor: color.bg }}>
    {items.map((i) => {
      const on = i.id === value;
      return (
        <Pressable key={i.id} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => onChange(i.id)}
          style={{ flex: 1, minHeight: 48, borderRadius: radius.pill, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6, backgroundColor: on ? color.action : 'transparent' }}>
          {i.icon ? <Ionicons name={i.icon} size={16} color={on ? color.onAction : color.soft} /> : null}
          <Text numberOfLines={1} style={{ color: on ? color.onAction : color.soft, fontWeight: '600', fontSize: 14 }}>{t(i.label)}</Text>
        </Pressable>
      );
    })}
  </View>
);

/** Words in a coloured badge (Connected, Not reachable), tappable when there is something to do about it. */
export const Badge = ({ label, tone, onPress }: { label: string; tone: Tone; onPress?: () => void }) => (
  <Pressable disabled={!onPress} onPress={onPress} accessibilityRole={onPress ? 'button' : undefined} hitSlop={12} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: toneOf(tone)[1] }}>
    <Text accessibilityLiveRegion="polite" style={{ color: toneOf(tone)[0], fontSize: 12, fontWeight: '600' }}>{t(label)}</Text>
  </Pressable>
);
