import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api, currentBusiness, useSession } from '../lib/session.ts';
import { hasFeature } from '../lib/access.ts';
import { goBack } from '../lib/nav.ts';
import { t } from '../lib/i18n.ts';
import { Page } from '../lib/responsive.tsx';
import { canDesign, cardBody, isHex, lookOf, type CardLook, type Programme } from '../lib/cardDesign.ts';
import CardLookEditor from '../lib/CardLookEditor.tsx';
import CardFace from '../lib/CardFace.tsx';
import { Button, Empty, ErrorText, Loading, Soft, Title, color, s } from '../lib/ui.tsx';

/* One card's look: live preview, colours (a theme or your own), stamp colour, an icon from five that suit the business, heading and message. */
export default function LoyaltyCardDesign() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const me = currentBusiness(useSession());
  const ok = canDesign(me?.role) && hasFeature(me, 'loyalty_programmes');
  const [p, setP] = useState<Programme | null>(null);
  const [look, setLook] = useState<CardLook | null>(null);
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!ok) return;
    api.get<Programme[]>('/loyalty/programmes').then((list) => {
      const found = list.find((x) => x.programme_id === Number(id)) ?? null;
      setP(found); if (found) setLook(lookOf(found)); else setError(t('Not found'));
    }).catch((e: Error) => setError(e.message));
  }, [id, ok]);

  const change = (patch: Partial<CardLook>) => { setLook((l) => (l ? { ...l, ...patch } : l)); setSaved(false); };
  const save = async () => {
    if (!p || !look) return;
    if (!isHex(look.bg) || !isHex(look.accent)) { setError(t('Use a colour like #0f766e.')); return; }
    setBusy(true); setError('');
    try { await api.call(`/loyalty/programmes/${p.programme_id}`, { method: 'PUT', body: cardBody(look) }); setSaved(true); }
    catch (e) { setError(e instanceof Error ? e.message : t('Could not save. Check the connection and try again.')); }
    finally { setBusy(false); }
  };

  return (
    <SafeAreaView style={s.screen}>
      <Page max={640}>
        <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}><Title>{t('Card design')}</Title><Button title="Cancel" kind="quiet" onPress={() => goBack()} /></View>
          {!ok ? <Empty>You do not have access to the card designer.</Empty> : !p || !look ? (error ? <ErrorText>{error}</ErrorText> : <Loading />) : (
            <>
              <CardFace look={look} business={me?.name ?? ''} name={p.name} kind={p.kind} balance={p.kind === 'POINTS' ? 120 : Math.min(2, p.redeem_points)} redeemAt={p.redeem_points} />
              <CardLookEditor look={look} change={change} businessType={me?.business_type} />
              <ErrorText>{error}</ErrorText>
              {saved ? <Soft style={{ color: color.brand }}>{t('Saved')}</Soft> : null}
              <Button title="Save the look" onPress={() => { void save(); }} busy={busy} />
            </>
          )}
        </ScrollView>
      </Page>
    </SafeAreaView>
  );
}
