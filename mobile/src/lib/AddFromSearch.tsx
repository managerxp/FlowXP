import { View } from 'react-native';
import { t } from './i18n.ts';
import { Ionicons } from './icons.tsx';
import { color } from './ui.tsx';
import Ticket from './Ticket.tsx';
import { FadeIn } from './motion.tsx';

/* "Add “Amul butter” as a new item", under a search that did not find it. A searched barcode shows on its own label. */
export default function AddFromSearch({ typed, onPress }: { typed: { name: string; barcode: string } | null; onPress: (typed: { name: string; barcode: string }) => void }) {
  if (!typed) return null;
  const title = typed.barcode ? t('Add this product') : t('Add “{name}” as a new item', { name: typed.name });
  return (
    <View style={{ paddingHorizontal: 16, paddingVertical: 8 }}>
      <FadeIn>
        <Ticket title={title} code={typed.barcode} label={`${title} ${typed.barcode}`.trim()} action={t('Add')} actionIcon="add" onPress={() => onPress(typed)}
          lead={<Ionicons name={typed.barcode ? 'barcode-outline' : 'cube-outline'} size={24} color={color.brand} />} />
      </FadeIn>
    </View>
  );
}
