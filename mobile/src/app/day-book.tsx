import { useCallback } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { currentBusiness, useSession } from '../lib/session.ts';
import { allowed, hasFeature } from '../lib/access.ts';
import { t } from '../lib/i18n.ts';
import { rupees, toPaise } from '../lib/money.ts';
import { Panel, SetupShell, useList } from '../lib/formKit.tsx';
import { Hero } from '../lib/Hero.tsx';
import type { Day } from '../lib/dayBook.ts';
import { OverdueBox } from '../lib/DayEndUi.tsx';
import { Group, Line, SectionTitle } from '../lib/ui.tsx';

type Entry = { left: string; sub: string; icon: React.ComponentProps<typeof Line>['icon']; go: string; show: boolean };
const money = (n: number) => rupees(toPaise(n));

/* The Day Book: how the day stands since the last closing, and every money and selling page one tap away. */
export default function DayBook() {
  const me = currentBusiness(useSession());
  const can = (...keys: string[]) => allowed(me, ...keys);
  const till = can('billing') && hasFeature(me, 'day_close');
  const day = useList<Day>(till ? '/day-close' : null);
  const { reload } = day;
  useFocusEffect(useCallback(() => { reload(); }, [reload]));   // back from a sale or a closing: the figures are new
  const d = day.data;

  const groups: { title: string; items: Entry[] }[] = [
    { title: 'Money', items: [
      { left: 'End of Day', sub: 'Count cash, match sales and close the day', icon: 'time-outline', go: '/day-close', show: till },
      { left: 'Profit and loss', sub: 'What is left after cost and expenses', icon: 'trending-up-outline', go: '/profit-loss', show: can('reports') },
      { left: 'Cash and bank', sub: 'Where your money is', icon: 'wallet-outline', go: '/cash-bank', show: can('reports') && hasFeature(me, 'money_accounts') },
      { left: 'Expenses', sub: 'Rent, salary, electricity: what you spent', icon: 'receipt-outline', go: '/expenses', show: can('expenses') },
      { left: 'Other income', sub: 'Interest, rent received, scrap: money in that is not from a bill', icon: 'cash-outline', go: '/other-income', show: can('expenses') && hasFeature(me, 'other_income') },
      { left: 'Suppliers and stock coming in', sub: 'Who you buy from, and receive a delivery', icon: 'people-outline', go: '/suppliers', show: can('suppliers', 'purchases') },
      { left: 'Recycle bin', sub: 'Put back what was deleted', icon: 'return-down-back-outline', go: '/recycle-bin', show: can('expenses', 'products') && hasFeature(me, 'recycle_bin') }
    ] },
    { title: 'Selling', items: [
      { left: 'Bills', sub: 'Today’s bills and older ones', icon: 'document-text-outline', go: '/sales', show: can('billing') },
      { left: 'Customers', sub: 'Their bills, and what they still owe', icon: 'person-outline', go: '/customers', show: can('customers', 'billing') },
      { left: 'Parked carts', sub: 'Bills waiting to be finished', icon: 'pause-circle-outline', go: '/held', show: can('billing') },
      { left: 'Estimates', sub: 'Quotes you can turn into bills', icon: 'clipboard-outline', go: '/estimates', show: can('billing') && hasFeature(me, 'estimates') }
    ] }
  ];

  return (
    <SetupShell title="Day Book" sub="End of Day, profit, cash and bank in one place" ok={can('billing', 'reports', 'expenses')} denied="You do not have access to this.">
      <Panel>
        {d?.overdue_since ? <OverdueBox since={d.overdue_since} onClose={() => router.push('/day-close')} /> : null}
        {d ? <Hero label={t(d.last_closed_at ? 'Since last closing' : 'Since this morning')} value={money(d.net_sales)}
          note={`${t('{n} bills', { n: d.bills })} · ${t('{n} items', { n: d.items })}`}
          stats={[{ label: 'Cash in drawer', value: money(d.expected) }, { label: 'Dues open', value: money(d.dues_open) }]} /> : null}
        {groups.map((g) => {
          const items = g.items.filter((i) => i.show);
          return items.length ? [<SectionTitle key={g.title}>{g.title}</SectionTitle>, <Group key={`${g.title}-list`}>{items.map((i) => <Line key={i.go} icon={i.icon} left={i.left} sub={i.sub} onPress={() => router.push(i.go as never)} />)}</Group>] : null;
        })}
      </Panel>
    </SetupShell>
  );
}
