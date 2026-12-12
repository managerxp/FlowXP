import { useState } from 'react';
import { FlatList, Modal, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { t } from './i18n.ts';
import { findCountries, flagOf, joinPhone, splitPhone, type Country } from './countries.ts';
import { Button, color, s, TextInput } from './ui.tsx';

/* A mobile number with its country: a flag and dial code to tap (India first, +91), then the number. India is kept as typed, any other
   country as "+<code> <number>", so WhatsApp reaches the right country. Drop-in for a plain phone TextInput. */
export function PhoneField({ value, onChange, label = 'Mobile number', placeholder, maxLength = 20 }: { value: string; onChange: (v: string) => void; label?: string; placeholder?: string; maxLength?: number }) {
  const { country, national } = splitPhone(value);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const pick = (c: Country) => { onChange(joinPhone(c, national)); setOpen(false); setQ(''); };
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${t('Country code')} +${country.dial}, ${country.name}`} onPress={() => setOpen(true)} style={({ pressed }) => [s.input, { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 10, backgroundColor: pressed ? color.press : color.card }]}>
        <Text style={{ fontSize: 20 }}>{flagOf(country.iso)}</Text>
        <Text style={{ color: color.ink, fontSize: 16, fontWeight: '600' }}>+{country.dial}</Text>
      </Pressable>
      <TextInput style={[s.input, { flex: 1 }]} value={national} onChangeText={(v) => onChange(joinPhone(country, v))} placeholder={placeholder ?? t('Mobile number')} keyboardType="phone-pad" autoComplete="tel" maxLength={maxLength} accessibilityLabel={t(label)} />
      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <SafeAreaView style={s.screen}>
          <View style={{ padding: 16, gap: 12, flex: 1 }}>
            <Text style={{ color: color.ink, fontSize: 20, fontWeight: '600' }}>{t('Choose a country')}</Text>
            <TextInput style={s.input} value={q} onChangeText={setQ} placeholder={t('Search country or code')} autoCorrect={false} accessibilityLabel={t('Search country or code')} />
            <FlatList
              data={findCountries(q)}
              keyExtractor={(c) => c.iso}
              keyboardShouldPersistTaps="handled"
              renderItem={({ item }) => (
                <Pressable accessibilityRole="button" accessibilityState={{ selected: item.iso === country.iso }} onPress={() => pick(item)} style={({ pressed }) => ({ minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 4, backgroundColor: pressed ? color.press : 'transparent' })}>
                  <Text style={{ fontSize: 24 }}>{flagOf(item.iso)}</Text>
                  <Text style={{ flex: 1, color: color.ink, fontSize: 16, fontWeight: item.iso === country.iso ? '600' : '400' }}>{item.name}</Text>
                  <Text style={{ color: color.soft, fontSize: 16 }}>+{item.dial}</Text>
                </Pressable>
              )}
              ListEmptyComponent={<Text style={{ color: color.soft, fontSize: 16 }}>{t('No country found.')}</Text>}
            />
            <Button title="Close" kind="quiet" onPress={() => { setOpen(false); setQ(''); }} />
          </View>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

