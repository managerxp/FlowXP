/* The new items waiting under the camera: one blue ticket each, saying "Add price" until it has a name and price, then the price and a tick. */
import { ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from './icons.tsx';
import { isReady, type TrayItem } from './scanTray.ts';
import { t } from './i18n.ts';
import { color } from './ui.tsx';
import Ticket from './Ticket.tsx';
import { FadeIn } from './motion.tsx';
import { firstLetter } from './categoryIcon.ts';
import { useSideBySide } from './ScanScreen.tsx';
import { currencySymbol } from './currency.ts';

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
          const title = x.form.name || t(x.looking ? 'Looking up the name…' : 'Tap to add name and price');
          const action = ready ? `${currencySymbol()}${x.form.selling_price}` : t('Add price');
          return (
            <FadeIn key={x.code}>
              <Ticket title={title} code={x.code} note={x.error} looking={Boolean(x.looking) && !x.form.name} onPress={() => onOpen(x.code)} onRemove={() => onRemove(x.code)}
                removeLabel={`${t('Remove')} ${x.form.name || x.code}`} label={`${title}, ${x.code}, ${action}`} action={action} actionIcon={ready ? 'checkmark' : 'add'}
                lead={x.form.name ? <Text style={{ fontSize: 22, fontWeight: '600', color: color.brand }}>{firstLetter(x.form.name)}</Text> : <Ionicons name="cube-outline" size={24} color={color.brand} />} />
            </FadeIn>
          );
        })}
      </ScrollView>
    </View>
  );
}
