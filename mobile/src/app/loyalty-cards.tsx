import { useCallback, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { Share, Text, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import * as Location from 'expo-location';
import { api, currentBusiness, useSession } from '../lib/session.ts';
import { hasFeature } from '../lib/access.ts';
import { t, fill } from '../lib/i18n.ts';
import { qrSvg } from '../lib/qr.ts';
import { withinMs } from '../lib/spot.ts';
import { Card, Msg, Panel, SetupShell, confirm, useAct, useList } from '../lib/formKit.tsx';
import { Button, Empty, ErrorText, Failed, Loading, Soft, color } from '../lib/ui.tsx';
import { CopyButton } from '../lib/fx.tsx';
import { canDesign, lookOf, type CardLook } from '../lib/cardDesign.ts';
import type { Saved } from '../lib/cardSetup.ts';
import CardFace from '../lib/CardFace.tsx';
import CardRewards from '../lib/CardRewards.tsx';

/* Your loyalty cards, each shown as customers see it: make one, change its rules and rewards or its look, switch it on or off, and show the QR customers scan to join. */
export default function LoyaltyCards() {
  const me = currentBusiness(useSession());
  const ok = canDesign(me?.role) && hasFeature(me, 'loyalty_programmes');
  const { data, error, reload } = useList<Saved[]>(ok ? '/loyalty/programmes' : null);
  useFocusEffect(useCallback(() => { reload(); }, [reload]));   // coming back from making or editing a card
  const [shown, setShown] = useState<number | null>(null);
  const a = useAct();
  const setOn = (p: Saved) => void a.run('', async () => { await api.call(`/loyalty/programmes/${p.programme_id}`, { method: 'PUT', body: { is_active: !p.is_active } }); reload(); });
  const flip = (p: Saved) => (p.is_active ? confirm(t('Switch this card off?'), t('Customers stop earning on it until it is switched on again. Their balances are kept.'), 'Switch off', () => setOn(p)) : setOn(p));
  const half = { flexGrow: 1, flexBasis: '45%' as const };
  return (
    <SetupShell title="Loyalty cards" sub="Make cards, rewards and the join QR" ok={ok} denied="You do not have access to loyalty cards.">
      {!data ? (error ? <Failed message={error} onRetry={reload} /> : <Loading />) : (
        <Panel>
          <Button title="Make a card" onPress={() => router.push('/loyalty-card-setup')} />
          {!data.length ? <Empty>No cards yet. Make your first one in three steps.</Empty> : null}
          <Msg a={a} />
          {data.map((p) => (
            <Card key={p.programme_id}>
              <CardFace look={lookOf(p as { card: Partial<CardLook> | null })} business={me?.name ?? ''} name={p.name} kind={p.kind} balance={p.kind === 'POINTS' ? 120 : Math.min(2, p.redeem_points)} redeemAt={p.redeem_points} />
              <Text style={{ color: p.is_active ? color.ok : color.soft, fontWeight: '600' }}>{`${t(p.is_active ? 'On' : 'Off')} · ${fill(t('{n} members'), { n: String(p.members ?? 0) })}`}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <Button style={half} title="Edit" kind="quiet" onPress={() => router.push({ pathname: '/loyalty-card-setup', params: { id: String(p.programme_id) } })} />
                <Button style={half} title="Colours and icon" kind="quiet" onPress={() => router.push({ pathname: '/loyalty-card-design', params: { id: String(p.programme_id) } })} />
                {p.join_url ? <Button style={half} title={shown === p.programme_id ? 'Hide QR' : 'Share QR'} kind="quiet" onPress={() => setShown(shown === p.programme_id ? null : p.programme_id)} /> : null}
                <Button style={half} title={p.is_active ? 'Switch off' : 'Switch on'} kind="quiet" onPress={() => flip(p)} />
              </View>
              {shown === p.programme_id && p.join_url ? (
                <View style={{ alignItems: 'center', gap: 8 }}>
                  <View style={{ backgroundColor: '#fff', padding: 12, borderRadius: 12 }}><SvgXml xml={qrSvg(p.join_url, 220)} width={220} height={220} /></View>
                  <Soft>Customers scan this QR to join. Print it for the counter or a table.</Soft>
                  <Text selectable style={{ color: color.soft }}>{p.join_url}</Text>
                  <Button title="Send the join link" kind="quiet" onPress={() => { void Share.share({ message: p.join_url! }); }} />
                  <CopyButton text={p.join_url} title="Copy link" />
                </View>
              ) : null}
              <CardRewards programme={p} bare />
            </Card>
          ))}
          <Locations />
        </Panel>
      )}
    </SetupShell>
  );
}

type Outlet = { branch_id: number; name: string; latitude: number | null; longitude: number | null };

/* Where each outlet is, so a card saved in Google Wallet can show when the member is nearby. Optional. The website can also set it on a map. */
function Locations() {
  const { data, error, reload } = useList<Outlet[]>('/loyalty/locations');
  const a = useAct();
  const put = async (o: Outlet, latitude: number | null, longitude: number | null) => { await api.call(`/loyalty/locations/${o.branch_id}`, { method: 'PUT', body: { latitude, longitude } }); reload(); };
  const here = (o: Outlet) => void a.run('', async () => {
    const perm = await Location.requestForegroundPermissionsAsync();
    if (!perm.granted) throw new Error(t('Allow location access for FlowXP in the phone settings and try again.'));
    const spot = await withinMs(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }), 15000);
    if (!spot) throw new Error(t('Could not read the location. Try again outside or near a window.'));
    await put(o, Number(spot.coords.latitude.toFixed(6)), Number(spot.coords.longitude.toFixed(6)));
  }, 'Location saved');
  if (!data?.length) return <ErrorText>{error}</ErrorText>;
  return (
    <Card>
      <Text accessibilityRole="header" style={{ color: color.ink, fontWeight: '600', fontSize: 16 }}>{t('Outlet locations')}</Text>
      <Soft>Stand at the outlet and tap the button. Members who saved the card in Google Wallet can then be reminded when they are nearby.</Soft>
      {data.map((o) => (
        <View key={o.branch_id} style={{ gap: 6 }}>
          <Text style={{ color: color.ink, fontWeight: '600' }}>{`${o.name} · ${t(o.latitude === null ? 'Not set' : 'Location set')}`}</Text>
          <Button title="Use this phone's location" kind="quiet" busy={a.busy} onPress={() => here(o)} />
          {o.latitude !== null ? <Button title="Clear location" kind="quiet" onPress={() => void a.run('', () => put(o, null, null))} /> : null}
        </View>
      ))}
      <Msg a={a} />
    </Card>
  );
}
