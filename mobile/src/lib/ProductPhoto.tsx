import { useState } from 'react';
import { Image, View } from 'react-native';
import { API_URL, sessionStore } from './session.ts';
import { authHeaders } from './backup.ts';
import { filePart } from './filePart.ts';
import { Grow } from './fx.tsx';
import { LOGO_TYPES, logoFileName, logoSrc } from './logo.ts';
import { Button, ErrorText, Soft, color } from './ui.tsx';

const FAILED = 'Could not save the photo. Check the connection and try again.';

/* One photo from the phone's photos or the camera. null: nothing chosen. Throws with the sentence to show. */
export const pickPhoto = async (from: 'library' | 'camera'): Promise<string | null> => {
  const Picker = await import('expo-image-picker');
  const opts = { mediaTypes: ['images' as const], quality: 0.6, allowsEditing: true, aspect: [4, 3] as [number, number] };
  if (from === 'camera' && !(await Picker.requestCameraPermissionsAsync()).granted) throw new Error('Allow the camera to take a photo, or choose one from your photos.');
  const got = from === 'camera' ? await Picker.launchCameraAsync(opts) : await Picker.launchImageLibraryAsync(opts);
  if (got.canceled || !got.assets?.[0]) return null;
  const a = got.assets[0];
  if (!LOGO_TYPES.includes((a.mimeType ?? 'image/jpeg').toLowerCase())) throw new Error('The photo must be a PNG, JPEG or WebP image');
  if (a.fileSize != null && a.fileSize > 5 * 1024 * 1024) throw new Error('The photo must be 5 MB or smaller');
  return a.uri;
};

/* Send it to the same place as the website's photo; gives back the photo's address. */
export const uploadPhoto = async (productId: number, uri: string): Promise<string> => {
  const form = new FormData();
  form.append('image', await filePart(uri));
  const res = await fetch(`${API_URL}/api/products/${productId}/image`, { method: 'POST', headers: authHeaders(sessionStore.get()), body: form });
  const json = (await res.json().catch(() => ({}))) as { data?: { image_url?: string }; message?: string };
  if (!res.ok || !json.data?.image_url) throw new Error(json.message || FAILED);
  return json.data.image_url;
};

/* A product's photo: shown, and chosen from the phone's photos (or taken with the camera). */
export default function ProductPhoto({ productId, url, onChange }: { productId: number; url: string | null | undefined; onChange: (url: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const src = logoSrc(url, API_URL);

  const send = async (from: 'library' | 'camera') => {
    setError('');
    try {
      const uri = await pickPhoto(from);
      if (!uri) return;
      setBusy(true);
      onChange(await uploadPhoto(productId, uri));
    } catch (e) { setError(e instanceof Error && !/network|fetch/i.test(e.message) ? e.message : FAILED); } finally { setBusy(false); }
  };

  return (
    <View style={{ gap: 8 }}>
      {src
        ? <Grow label="Enlarge the photo" big={(w) => <Image source={{ uri: src }} style={{ width: w, height: w * 0.75, borderRadius: 12 }} resizeMode="contain" />}>
            <Image source={{ uri: src }} accessibilityLabel="Product photo" style={{ height: 180, borderRadius: 12, backgroundColor: color.wash }} resizeMode="cover" />
          </Grow>
        : <View style={{ height: 120, borderRadius: 12, backgroundColor: color.wash, alignItems: 'center', justifyContent: 'center' }}><Soft>No photo yet</Soft></View>}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}><Button title={src ? 'Change photo' : 'Add a photo'} kind="quiet" onPress={() => { void send('library'); }} busy={busy} /></View>
        <View style={{ flex: 1 }}><Button title="Take a photo" kind="quiet" onPress={() => { void send('camera'); }} disabled={busy} /></View>
      </View>
      <ErrorText>{error}</ErrorText>
    </View>
  );
}
