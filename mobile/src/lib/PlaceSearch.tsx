import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { api } from './session.ts';
import { t } from './i18n.ts';
import { Field } from './formKit.tsx';
import { Soft, color, s, TextInput } from './ui.tsx';

export type Place = { place_id: string; name: string; formatted: string; lat: number; lon: number; city: string; state: string; postal_code: string; country: string };

/* "Find your shop on Google", as on the website: type the name, pick the listing, and the address and map pin fill in.
   Hidden when the server has no Places key; typing the address by hand always works. */
export function PlaceSearch({ near, onPick }: { near: { lat: number; lon: number } | null; onPick: (p: Place) => void }) {
  const [q, setQ] = useState('');
  const [list, setList] = useState<Place[]>([]);
  const [available, setAvailable] = useState(true);
  const [note, setNote] = useState('');

  useEffect(() => {
    const text = q.trim();
    setNote('');
    if (text.length < 3) { setList([]); return; }
    let live = true;
    const timer = setTimeout(() => {
      setNote(t('Searching…'));
      const where = near ? `&lat=${near.lat}&lon=${near.lon}` : '';
      api.call(`/businesses/places?q=${encodeURIComponent(text)}${where}`)
        .then((r) => {
          if (!live) return;
          const got = r as unknown as { available?: boolean; places?: Place[] };
          setAvailable(got.available !== false); setList(got.places ?? []);
          setNote(got.places?.length ? '' : t('No shop found. Type the address below instead.'));
        })
        .catch((e: Error) => { if (live) { setList([]); setNote(t(e.message)); } });
    }, 500);
    return () => { live = false; clearTimeout(timer); };
  }, [q]);   // eslint-disable-line react-hooks/exhaustive-deps

  if (!available) return null;
  return (
    <View style={{ gap: 4 }}>
      <Field label="Find your shop on Google">
        <TextInput style={s.input} value={q} onChangeText={setQ} placeholder={t('Shop name and area')} autoCorrect={false} accessibilityLabel={t('Find your shop on Google')} />
      </Field>
      {note ? <Soft>{note}</Soft> : null}
      {list.map((p) => (
        <Pressable key={p.place_id} accessibilityRole="button" onPress={() => { onPick(p); setQ(''); setList([]); }} style={({ pressed }) => ({ minHeight: 56, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: color.line, backgroundColor: pressed ? color.press : color.card })}>
          <Text style={{ color: color.ink, fontSize: 16, fontWeight: '600' }}>{p.name}</Text>
          <Text style={{ color: color.soft, fontSize: 13 }}>{p.formatted}</Text>
        </Pressable>
      ))}
    </View>
  );
}
