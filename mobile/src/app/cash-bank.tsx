import { useState } from 'react';
import { View } from 'react-native';
import { currentBusiness, useSession, api } from '../lib/session.ts';
import { allowed, hasFeature } from '../lib/access.ts';
import { t } from '../lib/i18n.ts';
import { rupees, toPaise } from '../lib/money.ts';
import { formatDate } from '../lib/display.ts';
import { Card, Input, Msg, Panel, SetupShell, useAct, useList } from '../lib/formKit.tsx';
import { Hero } from '../lib/Hero.tsx';
import { lastMonths, moneyHeld, transferBody, transferProblem, type Account, type MoneyAction, type Statement } from '../lib/dayBook.ts';
import { Button, Chips, Failed, Group, Line, Loading, SectionTitle, Soft } from '../lib/ui.tsx';

const money = (n: number) => rupees(toPaise(n));

/* Cash and bank: what is in each account, this month's movements, and money put in, taken out or moved between them. */
export default function CashBank() {
  const me = currentBusiness(useSession());
  const ok = allowed(me, 'reports') && hasFeature(me, 'money_accounts');
  const book = useList<{ accounts: Account[] }>(ok ? '/money-accounts' : null);
  const accounts = (book.data?.accounts ?? []).filter((x) => x.is_active);
  const [pickedId, setPickedId] = useState<number | null>(null);
  const picked = accounts.find((x) => x.account_id === pickedId) ?? accounts[0];
  const month = lastMonths()[0];
  const statement = useList<Statement>(picked ? `/money-accounts/${picked.account_id}/statement?from=${month.from}&to=${month.to}` : null);
  const a = useAct();
  const [form, setForm] = useState<{ action: MoneyAction; amount: string; note: string; to: number | null } | null>(null);
  const [bank, setBank] = useState<{ name: string; opening: string } | null>(null);
  const others = accounts.filter((x) => x.kind !== 'LOAN' && x.account_id !== picked?.account_id);
  const reload = () => { book.reload(); statement.reload(); };
  const open = (action: MoneyAction) => { a.setError(''); a.setNote(''); setBank(null); setForm({ action, amount: '', note: '', to: others[0]?.account_id ?? null }); };
  const holds = picked && picked.kind !== 'LOAN';

  return (
    <SetupShell title="Cash and bank" sub="Where your money is" ok={ok} denied="You do not have access to this.">
      <Panel>
        {book.error && !book.data ? <Failed message={book.error} onRetry={book.reload} /> : !book.data ? <Loading /> : (
          <>
            <Hero label={t('All your money')} value={money(moneyHeld(accounts))} />
            <Group>{accounts.map((x) => <Line key={x.account_id} left={x.name} sub={x.kind === 'LOAN' ? 'Loan: still owed' : x.kind === 'BANK' ? 'Bank' : 'Cash'} right={money(x.balance)} selected={x.account_id === picked?.account_id} onPress={() => { setPickedId(x.account_id); setForm(null); }} />)}</Group>
            {form && picked ? (
              <Card>
                <SectionTitle>{t(form.action === 'in' ? 'Into {name}' : form.action === 'out' ? 'Out of {name}' : 'From {name} to', { name: picked.name })}</SectionTitle>
                {form.action === 'move' ? <Chips items={others.map((x) => ({ id: String(x.account_id), label: x.name }))} value={String(form.to ?? '')} onChange={(v) => setForm({ ...form, to: Number(v) })} /> : null}
                <Input label="Amount" numeric max={10} value={form.amount} onChange={(amount) => setForm({ ...form, amount })} />
                <Input label="Note (if you like)" max={150} value={form.note} onChange={(note) => setForm({ ...form, note })} />
                <Button title="Save" busy={a.busy} onPress={() => { void a.run(transferProblem(form.action, form.amount, form.to), async () => { await api.post('/money-accounts/transfers', transferBody(form.action, picked.account_id, form.amount, form.note, form.to)); setForm(null); reload(); }); }} />
                <Button title="Cancel" kind="quiet" onPress={() => setForm(null)} />
              </Card>
            ) : holds && allowed(me, 'payments') ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <Button title="Money in" style={{ flex: 1 }} onPress={() => open('in')} />
                <Button title="Money out" kind="quiet" style={{ flex: 1 }} onPress={() => open('out')} />
                {others.length ? <Button title="Move money" kind="quiet" style={{ flex: 1 }} onPress={() => open('move')} /> : null}
              </View>
            ) : null}
            <Msg a={a} />
            {bank ? (
              <Card>
                <Input label="Bank name" max={80} value={bank.name} onChange={(name) => setBank({ ...bank, name })} />
                <Input label="Money in it today" numeric max={12} value={bank.opening} onChange={(opening) => setBank({ ...bank, opening })} />
                <Button title="Save" busy={a.busy} onPress={() => { void a.run(bank.name.trim() ? '' : 'Give the account a name', async () => { await api.post('/money-accounts', { name: bank.name.trim(), bank_name: bank.name.trim(), kind: 'BANK', opening_balance: Number(bank.opening) || 0 }); setBank(null); reload(); }); }} />
                <Button title="Cancel" kind="quiet" onPress={() => setBank(null)} />
              </Card>
            ) : allowed(me, 'settings') ? <Button title="Add bank account" kind="quiet" onPress={() => { a.setError(''); setForm(null); setBank({ name: '', opening: '' }); }} /> : null}

            {picked ? <SectionTitle>{`${picked.name} · ${t('This month')}`}</SectionTitle> : null}
            {statement.error ? <Failed message={statement.error} onRetry={statement.reload} /> : !statement.data ? <Loading /> : (
              <Group>
                <Line left="Opening balance" right={money(statement.data.opening_balance)} />
                {[...statement.data.lines].reverse().map((l, i) => <Line key={`${l.date}-${i}`} left={l.what} sub={[formatDate(l.date), l.detail, money(l.balance)].filter(Boolean).join(' · ')} right={l.in ? `+${money(l.in)}` : `−${money(l.out)}`} />)}
                {statement.data.lines.length ? null : <Soft style={{ padding: 16 }}>Nothing yet.</Soft>}
              </Group>
            )}
          </>
        )}
      </Panel>
    </SetupShell>
  );
}
