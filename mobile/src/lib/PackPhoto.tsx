import { Image, Pressable, Text, View } from 'react-native';
import { PHOTO_CREDIT } from './barcodeName.ts';
import { t } from './i18n.ts';
import { Soft, color } from './ui.tsx';

/* The pack photo found for a scanned barcode: shown before saving, with its credit, and one tap leaves it out. */
export default function PackPhoto({ url, use, onUse }: { url: string; use: boolean; onUse: (use: boolean) => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Image source={{ uri: url }} accessibilityLabel={t('Product photo')} style={{ width: 72, height: 72, borderRadius: 12, backgroundColor: color.wash, opacity: use ? 1 : 0.35 }} resizeMode="contain" />
      <View style={{ flex: 1 }}>
        <Soft>{t(PHOTO_CREDIT)}</Soft>
        <Pressable accessibilityRole="button" onPress={() => onUse(!use)} style={{ minHeight: 44, justifyContent: 'center' }}>
          <Text style={{ color: color.brand, fontWeight: '700' }}>{t(use ? 'No photo' : 'Use this photo')}</Text>
        </Pressable>
      </View>
    </View>
  );
}
