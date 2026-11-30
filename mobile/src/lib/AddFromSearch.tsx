import { View } from 'react-native';
import { t } from './i18n.ts';
import { Button } from './ui.tsx';

/* "Add “Amul butter” as a new item", under a search that did not find it. */
export default function AddFromSearch({ typed, onPress }: { typed: { name: string; barcode: string } | null; onPress: (typed: { name: string; barcode: string }) => void }) {
  if (!typed) return null;
  return <View style={{ paddingHorizontal: 16, paddingVertical: 8 }}><Button title={t('Add “{name}” as a new item', { name: typed.name || typed.barcode })} onPress={() => onPress(typed)} /></View>;
}
