/* "Scan the supplier's bill" on Receive stock: take photos (or choose photos or a PDF), send them to be read, and hand the draft back. The files are not kept. */
import { useState } from 'react';
import { Text, View } from 'react-native';
import { API_URL, sessionStore } from './session.ts';
import { authHeaders } from './backup.ts';
import { filePart } from './filePart.ts';
import { MAX_PAGES, type BillDraft } from './billScan.ts';
import { cardStyle, IconTile } from './hardwareUi.tsx';
import { t } from './i18n.ts';
import { Button, ErrorText, Soft, color } from './ui.tsx';

export default function BillScan({ onRead }: { onRead: (draft: BillDraft) => void }) {
  const [pages, setPages] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const keep = (uris: string[]) => {
    setError(pages.length + uris.length > MAX_PAGES ? t('Use at most 5 pages at a time.') : '');
    setPages((p) => [...p, ...uris].slice(0, MAX_PAGES));
  };
  const pick = async (from: 'camera' | 'photos' | 'pdf') => {
    setError('');
    try {
      if (from === 'pdf') {
        const Documents = await import('expo-document-picker');
        const got = await Documents.getDocumentAsync({ type: ['application/pdf'], copyToCacheDirectory: true });
        if (!got.canceled && got.assets?.[0]) keep([got.assets[0].uri]);
        return;
      }
      const Picker = await import('expo-image-picker');
      if (from === 'camera' && !(await Picker.requestCameraPermissionsAsync()).granted) { setError(t('Allow the camera to photograph a bill, or choose a photo.')); return; }
      // a smaller file reads just as well and sends far quicker on mobile data
      const got = from === 'camera' ? await Picker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.6 }) : await Picker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.6, allowsMultipleSelection: true, selectionLimit: MAX_PAGES });
      if (!got.canceled && got.assets?.length) keep(got.assets.map((a) => a.uri));
    } catch { setError(t('Could not read the bill. Check the connection and try again.')); }
  };
  const read = async () => {
    setBusy(true); setError('');
    try {
      const form = new FormData();
      for (const uri of pages) form.append('files', await filePart(uri));
      const res = await fetch(`${API_URL}/api/retail/invoice-import/scan`, { method: 'POST', headers: authHeaders(sessionStore.get()), body: form });
      const json = (await res.json().catch(() => ({}))) as { data?: BillDraft; message?: string };
      if (!res.ok || !json.data) { setError(json.message ? t(json.message) : t('Could not read the bill. Check the connection and try again.')); return; }
      if (!json.data.lines.length) { setError(json.data.notes || t('No item lines were found. Try a clearer, closer photo of the whole bill.')); return; }
      setPages([]); onRead(json.data);
    } catch { setError(t('Could not read the bill. Check the connection and try again.')); } finally { setBusy(false); }
  };

  return (
    <View style={[cardStyle(), { marginHorizontal: 16, marginTop: 8, padding: 14, gap: 10 }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <IconTile icon="scan-outline" />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: color.ink, fontSize: 16, fontWeight: '600' }}>{t("Scan the supplier's bill")}</Text>
          <Soft>{t('Take a photo or choose a PDF. FlowXP reads the items; you check each one before the stock goes in.')}</Soft>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}><Button title="Take a photo" kind={pages.length ? 'quiet' : 'primary'} onPress={() => { void pick('camera'); }} disabled={busy} /></View>
        <View style={{ flex: 1 }}><Button title="Choose photos" kind="quiet" onPress={() => { void pick('photos'); }} disabled={busy} /></View>
        <View style={{ flex: 1 }}><Button title="Choose a PDF" kind="quiet" onPress={() => { void pick('pdf'); }} disabled={busy} /></View>
      </View>
      {pages.length ? (
        <>
          <Soft>{t('Pages added: {n}', { n: pages.length })}</Soft>
          <Button title={busy ? 'Reading the bill…' : 'Read the bill'} onPress={() => { void read(); }} busy={busy} />
          {busy ? null : <Button title="Remove the pages" kind="quiet" onPress={() => { setPages([]); setError(''); }} />}
        </>
      ) : null}
      <ErrorText>{error}</ErrorText>
    </View>
  );
}
