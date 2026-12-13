import { useCallback, useEffect, useState } from 'react';
import { tick } from '../lib/haptic';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { Switch } from '../lib/motion.tsx';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api } from '../lib/session.ts';
import { goBack } from '../lib/nav.ts';
import { t } from '../lib/i18n.ts';
import { Page } from '../lib/responsive.tsx';
import { hasMore, noticesQuery, phoneRoute, timeAgo, type Notice, type NoticePage } from '../lib/inbox.ts';
import { Button, Empty, ErrorText, Failed, Line, Loading, Soft, Title, color, s } from '../lib/ui.tsx';

const ago = (iso: string) => { const a = timeAgo(iso); const m = /^(\d+) (min|h) ago$/.exec(a) ?? /^(\d+) days ago$/.exec(a); return m ? (a.endsWith('min ago') ? t('{n} min ago', { n: m[1] }) : a.endsWith('h ago') ? t('{n} h ago', { n: m[1] }) : t('{n} days ago', { n: m[1] })) : a === 'just now' || a === 'yesterday' ? t(a) : a; };

/* Notifications (the weekly summary arrives here every Monday morning, with low stock, unusual numbers and the rest): read and mark read. What to be told about is under Settings > Alerts. */
export default function Notifications() {
  const [items, setItems] = useState<Notice[] | null>(null);
  const [unread, setUnread] = useState(0);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [more, setMore] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (append = false, current: Notice[] | null = null) => {
    setBusy(true); setError('');
    try {
      const before = append && current?.length ? current[current.length - 1].notification_id : null;
      const d = await api.get<NoticePage>(`/notifications?${noticesQuery(unreadOnly, before)}`);
      setItems(append && current ? [...current, ...d.items] : d.items); setUnread(d.unread); setMore(hasMore(d.items));
    } catch (e) { setError(e instanceof Error ? e.message : t('Could not load.')); }
    finally { setBusy(false); }
  }, [unreadOnly]);
  useEffect(() => { setItems(null); void load(false); }, [load]);

  const open = async (n: Notice) => {
    if (!n.read_at) {
      setItems((cur) => (cur ? cur.map((x) => (x === n ? { ...x, read_at: new Date().toISOString() } : x)) : cur)); setUnread((u) => Math.max(0, u - 1));
      api.call(`/notifications/${n.notification_id}/read`, { method: 'POST', body: {} }).catch(() => {});
    }
    const route = phoneRoute(n);
    if (route) router.push(route as never);
  };
  const readAll = async () => { try { await api.call('/notifications/read-all', { method: 'POST', body: {} }); void load(false); } catch (e) { setError(e instanceof Error ? e.message : t('Could not save. Check the connection and try again.')); } };

  return (
    <SafeAreaView style={s.screen}>
      <Page max={720}>
        <View style={{ padding: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}><Title>Notifications</Title><Button title="Back" kind="quiet" onPress={() => goBack()} /></View>
        <ScrollView refreshControl={<RefreshControl refreshing={busy && !items} onRefresh={() => { tick(); void load(false); }} />} contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 32 }}>
          <Soft>{t("What needs your attention, so you don't have to go looking.")}</Soft>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Switch value={unreadOnly} onValueChange={(v) => { setUnreadOnly(v); }} accessibilityLabel={t('Unread only')} /><Text style={{ color: color.ink }}>{t('Unread only')}</Text></View>
            <Button title="Mark all read" kind="quiet" onPress={() => { void readAll(); }} disabled={!unread} />
          </View>
          {error && !items ? <Failed message={error} onRetry={() => { void load(false); }} /> : null}
          {!items && !error ? <Loading /> : null}
          {items && items.length === 0 ? <Empty>{unreadOnly ? 'Nothing unread.' : 'No notifications yet.'}</Empty> : null}
          {items?.map((n) => (
            <Line key={n.notification_id} left={`${n.read_at ? '' : '● '}${t(n.title)}`} sub={n.body ?? undefined} right={ago(n.created_at)} selected={!n.read_at} onPress={() => { void open(n); }} />
          ))}
          {items && more ? <Button title="Show older" kind="quiet" onPress={() => { void load(true, items); }} busy={busy} /> : null}
        </ScrollView>
      </Page>
    </SafeAreaView>
  );
}
