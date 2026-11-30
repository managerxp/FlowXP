import { useState } from 'react';
import { Text, View } from 'react-native';
import { router } from 'expo-router';
import { currentBusiness, useSession } from '../lib/session.ts';
import { allowed } from '../lib/access.ts';
import { t } from '../lib/i18n.ts';
import { rupees, toPaise } from '../lib/money.ts';
import { Card, Panel, SetupShell, useList } from '../lib/formKit.tsx';
import { Hero } from '../lib/Hero.tsx';
import { lastMonths, type Profit } from '../lib/dayBook.ts';
import { Chips, Failed, Group, Line, Loading, Soft, color } from '../lib/ui.tsx';

const money = (n: number) => rupees(toPaise(n));

/* Profit and loss for one month: the same figures as the website's report, with a warning when cost prices are missing. */
export default function ProfitLoss() {
  const me = currentBusiness(useSession());
  const months = lastMonths();
  const [id, setId] = useState(months[0].id);
  const month = months.find((m) => m.id === id)!;
  const ok = allowed(me, 'reports');
  const report = useList<Profit>(ok ? `/reports/profit-loss?from=${month.from}&to=${month.to}` : null);
  const [shown, setShown] = useState<{ id: string; data: Profit } | null>(null);
  if (report.data && shown?.data !== report.data) setShown({ id, data: report.data });
  const d = shown?.id === id ? shown.data : null;   // never last month's figures under this month's name

  return (
    <SetupShell title="Profit and loss" sub="What is left after cost and expenses" ok={ok} denied="You do not have access to this.">
      <Panel>
        <Chips items={months.map((m) => ({ id: m.id, label: `${t(m.name)} ${m.year}` }))} value={id} onChange={setId} />
        {report.error && !d ? <Failed message={report.error} onRetry={report.reload} /> : !d ? <Loading /> : (
          <>
            <Hero label={t('Net profit')} value={money(d.net_profit)}
              stats={[{ label: 'Sales', value: money(d.net_sales) }, { label: 'Bills', value: String(d.bills) }, { label: 'Margin', value: d.net_margin_pct == null ? '–' : `${d.net_margin_pct}%` }]} />
            <Group>
              <Line left="Sales (without tax)" right={money(d.net_sales)} />
              <Line left="Cost of items sold" right={money(d.cost_of_goods)} />
              <Line left="Gross profit" right={money(d.gross_profit)} />
              <Line left="Expenses" right={money(d.total_expenses)} onPress={allowed(me, 'expenses') ? () => router.push('/expenses') : undefined} />
              {d.total_other_income ? <Line left="Other money in" right={money(d.total_other_income)} /> : null}
              {d.discounts_at_payment ? <Line left="Discounts given at payment" right={money(d.discounts_at_payment)} /> : null}
              <Line left="Net profit" right={money(d.net_profit)} />
            </Group>
            {d.uncosted_items ? (
              <Card>
                <View accessibilityRole="alert" style={{ gap: 4 }}>
                  <Text style={{ color: color.warn, fontSize: 16, fontWeight: '600' }}>{t('Sold items without a cost price: {n}', { n: d.uncosted_items })}</Text>
                  <Soft>{t('They sold for {amount}, but their cost is not counted, so profit looks higher than it is. Add cost prices in Products.', { amount: money(d.uncosted_sales ?? 0) })}</Soft>
                </View>
              </Card>
            ) : null}
          </>
        )}
      </Panel>
    </SetupShell>
  );
}
