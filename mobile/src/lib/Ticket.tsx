/* The blue "ticket" card for a new item: what it is on the left (a spinner while its name is looked up), the barcode on its own label,
   and past the tear line one big round button. The same barcode label is used in search results, so a barcode always looks like a barcode. */
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, Text, View, type ViewStyle } from 'react-native';
import { Ionicons } from './icons.tsx';
import { color } from './theme.ts';

/* `onBlue`: on the ticket. `solid`: the barcode that was searched for or is being saved. `tint`: a barcode just listed. */
export const BarcodePill = ({ code, tone = 'tint', check = false, style }: { code: string; tone?: 'onBlue' | 'solid' | 'tint'; check?: boolean; style?: ViewStyle }) => {
  const ink = tone === 'tint' ? color.brand : color.onAction;
  const big = check;
  return (
    <View style={[{ alignSelf: 'flex-start', maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: big ? 10 : 6, paddingHorizontal: big ? 14 : 8, paddingVertical: big ? 12 : 3, borderRadius: big ? 14 : 8, borderCurve: 'continuous', borderWidth: tone === 'tint' ? 1 : 0, borderColor: color.tintLine, backgroundColor: tone === 'tint' ? color.tint : tone === 'solid' ? color.action : '#ffffff2e' }, style]}>
      <Ionicons name="barcode-outline" size={big ? 22 : 14} color={ink} />
      <Text selectable={big} numberOfLines={1} style={{ flexShrink: 1, flexGrow: big ? 1 : 0, color: ink, fontSize: big ? 17 : 12.5, fontWeight: '600', letterSpacing: big ? 2 : 1, fontVariant: ['tabular-nums'] }}>{code}</Text>
      {check ? <Ionicons name="checkmark-circle" size={20} color={ink} /> : null}
    </View>
  );
};

const STUB = 76;
const Notch = ({ at, bg }: { at: 'top' | 'bottom'; bg: string }) => <View style={{ position: 'absolute', right: STUB - 8, width: 16, height: 16, borderRadius: 8, backgroundColor: bg, ...(at === 'top' ? { top: -9 } : { bottom: -9 }) }} />;

export default function Ticket({ title, code, note, looking = false, lead, action, actionIcon, label, onPress, onRemove, removeLabel, notch }: {
  title: string; code?: string; note?: string; looking?: boolean; lead: ReactNode; action: string; actionIcon: React.ComponentProps<typeof Ionicons>['name']; label: string;
  onPress: () => void; onRemove?: () => void; removeLabel?: string; /** the colour behind the card, which shows through the two notches */ notch?: string;
}) {
  return (
    <View style={{ borderRadius: 18, borderCurve: 'continuous', backgroundColor: color.action, overflow: 'hidden' }}>
      <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'stretch', opacity: pressed ? 0.85 : 1 })}>
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 80, padding: 12 }}>
          <View style={{ width: 48, height: 48, borderRadius: 14, borderCurve: 'continuous', backgroundColor: color.card, alignItems: 'center', justifyContent: 'center' }}>
            {looking ? <ActivityIndicator color={color.brand} /> : lead}
          </View>
          <View style={{ flex: 1, gap: 6 }}>
            <Text numberOfLines={2} style={{ fontSize: 16, fontWeight: '600', color: color.onAction, paddingRight: onRemove ? 28 : 0 }}>{title}</Text>
            {code ? <BarcodePill code={code} tone="onBlue" /> : null}
            {note ? <Text style={{ alignSelf: 'flex-start', fontSize: 12.5, fontWeight: '600', color: color.danger, backgroundColor: color.card, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, overflow: 'hidden' }}>{note}</Text> : null}
          </View>
        </View>
        {/* the tear line: drawn as small dashes, since a one-sided dashed border does not draw on Android */}
        <View style={{ width: 2, marginVertical: 12, justifyContent: 'space-between', overflow: 'hidden' }}>
          {[0, 1, 2, 3, 4, 5].map((i) => <View key={i} style={{ width: 2, height: 6, borderRadius: 1, backgroundColor: color.onAction, opacity: 0.55 }} />)}
        </View>
        <View style={{ width: STUB - 2, alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 4 }}>
          <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: color.onAction, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={actionIcon} size={22} color={color.action} /></View>
          <Text numberOfLines={2} adjustsFontSizeToFit style={{ fontSize: 12, fontWeight: '600', color: color.onAction, textAlign: 'center', fontVariant: ['tabular-nums'] }}>{action}</Text>
        </View>
      </Pressable>
      {onRemove ? <Pressable accessibilityRole="button" accessibilityLabel={removeLabel} onPress={onRemove} hitSlop={8} style={{ position: 'absolute', top: 2, right: STUB + 2, width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="close" size={18} color={color.onAction} /></Pressable> : null}
      <Notch at="top" bg={notch ?? color.bg} />
      <Notch at="bottom" bg={notch ?? color.bg} />
    </View>
  );
}
