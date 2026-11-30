import { View } from 'react-native';
import { currentBusiness, useSession, api } from '../lib/session.ts';
import { allowed, hasFeature } from '../lib/access.ts';
import { t } from '../lib/i18n.ts';
import { rupees, toPaise } from '../lib/money.ts';
import { formatDate } from '../lib/display.ts';
import { Card, Msg, Panel, SetupShell, confirm, useAct, useList } from '../lib/formKit.tsx';
import { BIN_KIND, restorePath, type Binned } from '../lib/dayBook.ts';
import { Button, Empty, Failed, Line, Loading, Soft } from '../lib/ui.tsx';

/* What was deleted, and a way to put it back. */
export default function RecycleBin() {
  const me = currentBusiness(useSession());
  const ok = allowed(me, 'expenses', 'products') && hasFeature(me, 'recycle_bin');
  const bin = useList<{ keep_days: number; rows: Binned[] }>(ok ? '/recycle-bin' : null);
  const a = useAct();
  const d = bin.data;
  return (
    <SetupShell title="Recycle bin" sub="Put back what was deleted" ok={ok} denied="You do not have access to this.">
      <Panel>
        {bin.error && !d ? <Failed message={bin.error} onRetry={bin.reload} /> : !d ? <Loading /> : (
          <>
            <Soft>{t('Deleted expenses and income stay here for {n} days. Archived items stay until you bring them back.', { n: d.keep_days })}</Soft>
            <Msg a={a} />
            {d.rows.length === 0 ? <Empty>Nothing has been deleted.</Empty> : d.rows.map((r) => (
              <Card key={`${r.kind}-${r.id}`}>
                <Line left={r.label} right={r.amount == null ? undefined : rupees(toPaise(r.amount))}
                  sub={[t(BIN_KIND[r.kind]), formatDate(r.deleted_at), r.deleted_by ?? '', r.days_left == null ? '' : t('{n} days left', { n: r.days_left })].filter(Boolean).join(' · ')} />
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Button title="Put back" style={{ flex: 1 }} disabled={a.busy} onPress={() => { void a.run('', async () => { await api.post(restorePath(r), {}); bin.reload(); }, 'Put back. It is where it was.'); }} />
                  {r.kind === 'PRODUCT' ? null : <Button title="Delete for good" kind="danger" disabled={a.busy} onPress={() => confirm(t('Delete for good?'), t('It cannot be brought back after this.'), 'Delete', () => { void a.run('', async () => { await api.call(`/recycle-bin/${r.id}`, { method: 'DELETE' }); bin.reload(); }); })} />}
                </View>
              </Card>
            ))}
          </>
        )}
      </Panel>
    </SetupShell>
  );
}
