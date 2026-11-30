/* The big blue card at the top of a money screen: one large figure, and two or three small ones under a line. */
import { Text, View } from 'react-native';
import { t } from './i18n.ts';
import { color, display, radius } from './theme.ts';

export const Hero = ({ label, value, note, stats = [], children }: { label: string; value: string; note?: string; stats?: { label: string; value: string }[]; children?: React.ReactNode }) => (
  <View style={{ backgroundColor: color.action, borderRadius: radius.card, borderCurve: 'continuous', padding: 18, gap: 4 }}>
    <Text style={{ color: color.onAction, opacity: 0.85, fontSize: 14 }}>{label}</Text>
    <Text style={{ color: color.onAction, fontSize: 34, fontFamily: display.bold, letterSpacing: -0.6, fontVariant: ['tabular-nums'] }}>{value}</Text>
    {note ? <Text style={{ color: color.onAction, opacity: 0.85, fontSize: 14 }}>{note}</Text> : null}
    {stats.length ? (
      <View style={{ flexDirection: 'row', gap: 12, marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderColor: '#ffffff40' }}>
        {stats.map((x) => (
          <View key={x.label} style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: color.onAction, fontSize: 18, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{x.value}</Text>
            <Text style={{ color: color.onAction, opacity: 0.85, fontSize: 12 }}>{t(x.label)}</Text>
          </View>
        ))}
      </View>
    ) : null}
    {children}
  </View>
);
