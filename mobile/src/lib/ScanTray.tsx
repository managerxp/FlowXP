/* The new items waiting under the camera: one row each, amber until it has a name and price, green when ready. */
import { Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from './icons.tsx';
import { isReady, type TrayItem } from './scanTray.ts';
import { t } from './i18n.ts';
import { color } from './ui.tsx';
import { useSideBySide } from './ScanScreen.tsx';

export default function ScanTray({ items, onOpen, onRemove }: { items: TrayItem[]; onOpen: (code: string) => void; onRemove: (code: string) => void }) {
  const { height } = useWindowDimensions();
  const side = useSideBySide();   // beside the camera the list has the whole height; under it, it leaves the camera most of the screen
  return (
    <View style={{ gap: 8, ...(side ? { flex: 1 } : {}) }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text accessibilityRole="header" style={{ fontSize: 17, fontWeight: '600', color: color.ink }}>{t('New items')}</Text>
        <View style={{ minWidth: 26, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 99, backgroundColor: color.action, alignItems: 'center' }}><Text style={{ color: color.onAction, fontWeight: '600' }}>{items.length}</Text></View>
      </View>
      <ScrollView style={side ? { flex: 1 } : { maxHeight: height * 0.3, flexGrow: 0 }} contentContainerStyle={{ gap: 8 }} keyboardShouldPersistTaps="handled">
        {items.map((x) => {
          const ready = isReady(x);
          return (
            <View key={x.code} style={{ flexDirection: 'row', alignItems: 'center', borderRadius: 14, borderCurve: 'continuous', borderWidth: 1, borderColor: color.line, borderLeftWidth: 5, borderLeftColor: ready ? color.ok : color.warn, backgroundColor: color.card }}>
              <Pressable accessibilityRole="button" onPress={() => onOpen(x.code)} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 60, paddingVertical: 8, paddingHorizontal: 12 }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text numberOfLines={1} style={{ fontSize: 16, fontWeight: '600', color: x.form.name ? color.ink : color.soft }}>{x.form.name || t(x.looking ? 'Looking up the name…' : 'Tap to add name and price')}</Text>
                  <Text style={{ fontSize: 13, color: x.error ? color.danger : color.soft, fontVariant: ['tabular-nums'] }}>{x.error || x.code}</Text>
                </View>
                {ready
                  ? <Text style={{ fontSize: 17, fontWeight: '600', color: color.ink, fontVariant: ['tabular-nums'] }}>₹{x.form.selling_price}</Text>
                  : <View style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 99, backgroundColor: color.warnBg }}><Text style={{ color: color.warn, fontWeight: '600' }}>{t('Add price')}</Text></View>}
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={`${t('Remove')} ${x.form.name || x.code}`} onPress={() => onRemove(x.code)} style={{ width: 48, height: 60, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="close" size={20} color={color.soft} /></Pressable>
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}
