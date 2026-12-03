/*
 * "Your customers get the bill on WhatsApp": a phone showing the real messages FlowXP sends (the wording is the approved
 * templates in backend/src/modules/messaging/templates.js), with the shop, customer and amounts from a demo business.
 * Three tabs switch the message: the bill, a bill waiting for UPI money, and loyalty points.
 */
import { useState } from 'react';
import { BadgeCheck, Check, ExternalLink, Gift, QrCode, ReceiptText } from 'lucide-react';
import { Section } from '../components/ui.jsx';
import Reveal from '../components/Reveal.jsx';
import { PhoneFrame } from './parts.jsx';

const SHOP = 'The Food Hub';

const MESSAGES = [
  {
    key: 'bill', tab: 'The bill', icon: ReceiptText, time: '7:42 pm',
    lines: [
      ['Hi Anita,'],
      ['Thank you for your order at ', ['b', SHOP], '.'],
      ['Your bill of ', ['b', '₹1,315.00'], ' is ready.'],
      ['Invoice No.: ', 'INV-1042', ['br'], 'Date & Time: 2 Dec 2026, 7:42 pm', ['br'], 'Payment Status: Paid in full'],
      ['Tap View Invoice below to see every item and the GST.'],
      ['We hope you enjoyed your meal.'],
      ['Thank you for choosing us.']
    ],
    footer: 'Billing powered by FlowXP', buttons: ['View Invoice', 'Rate Us']
  },
  {
    key: 'upi', tab: 'Pay by UPI', icon: QrCode, time: '8:05 pm',
    lines: [
      ['Hi Anita,'],
      ['Thank you for visiting ', ['b', SHOP], '.'],
      [['b', 'Amount to pay: '], '₹840.00', ['br'], ['b', 'Invoice No.: '], 'INV-1043', ['br'], ['b', 'For: '], 'Family dinner, table 6'],
      ['Tap Pay by UPI below to pay from any UPI app. We will confirm once the payment reaches us.'],
      ['Thank you for choosing us.']
    ],
    footer: 'Billing powered by FlowXP', buttons: ['Pay by UPI', 'Rate Us']
  },
  {
    key: 'points', tab: 'Loyalty points', icon: Gift, time: '7:43 pm',
    lines: [
      ['Hi Anita,'],
      ['Thank you for visiting ', ['b', SHOP], '.'],
      [['b', 'Points earned: '], '13', ['br'], ['b', 'Your balance: '], '142 points'],
      ['Use them on your next visit.']
    ],
    footer: 'Billing powered by FlowXP', buttons: []
  }
];

const Piece = ({ p }) => (Array.isArray(p) ? (p[0] === 'br' ? <br /> : <strong className="mx-[0.12em] font-semibold"><em>{p[1]}</em></strong>) : p);

const Chat = ({ m }) => (
  <div className="flex h-full flex-col bg-(--color-wa-wall) text-(color:--color-wa-ink)">
    <div className="flex items-center gap-2.5 bg-(--color-wa-bar) px-3.5 pb-2.5 pt-[12%] text-white">
      <span aria-hidden="true" className="grid h-8 w-8 place-items-center rounded-full bg-white/90 text-[11px] font-semibold text-(color:--color-wa-bar)">TF</span>
      <div className="min-w-0 leading-tight">
        <p className="flex items-center gap-1 text-[13px] font-semibold">{SHOP}<BadgeCheck aria-hidden="true" className="h-3.5 w-3.5 fill-(--color-wa-green) text-(color:--color-wa-bar)" /></p>
        <p className="text-[10.5px] text-white/75">Business account</p>
      </div>
    </div>
    <div className="flex-1 space-y-2 px-2.5 pt-3">
      <p className="mx-auto w-fit rounded-md bg-white/70 px-2 py-0.5 text-[10px] text-(color:--color-wa-note)">Today</p>
      <div key={m.key} className="rise max-w-[93%] rounded-lg rounded-tl-none bg-white p-2 shadow-(--shadow-chip)" style={{ '--d': '0ms' }}>
        <div className="space-y-1.5 px-1 pt-1 text-[11.5px] leading-[1.4]">
          {m.lines.map((parts, i) => <p key={i}>{parts.map((p, j) => <Piece key={j} p={p} />)}</p>)}
        </div>
        <p className="px-1 pt-1.5 text-[10px] text-(color:--color-wa-meta)">{m.footer}</p>
        <p className="flex items-center justify-end gap-1 px-1 text-[10px] text-(color:--color-wa-meta)">{m.time}</p>
        {m.buttons.map((b) => (
          <p key={b} className="mt-1.5 flex items-center justify-center gap-1.5 border-t border-(--color-wa-line) pt-1.5 text-[12px] font-medium text-(color:--color-wa-link)"><ExternalLink aria-hidden="true" className="h-3.5 w-3.5" />{b}</p>
        ))}
      </div>
    </div>
  </div>
);

const POINTS = [
  'The bill reaches the customer\'s own WhatsApp number the moment it is made, from the till or the phone app.',
  'One tap opens the full invoice with every item and the GST, and a second button asks for a Google review.',
  'A bill with money still due carries a Pay by UPI button for exactly that amount.',
  'Points earned and the next free reward arrive as their own message.'
];

export default function WhatsAppDemo() {
  const [i, setI] = useState(0);
  const m = MESSAGES[i];
  return (
    <Section id="whatsapp" title="The bill reaches your customer on WhatsApp." lead="FlowXP sends from your own business number, so customers see your shop's name, not a stranger's. These are the messages as they arrive.">
      <div className="grid items-center gap-12 lg:grid-cols-12">
        <Reveal className="lg:col-span-6">
          <p className="inline-flex items-center gap-2 rounded-full bg-(--color-wa-tint) px-3 py-1 text-small font-medium text-(color:--color-wa-bar)">Live now</p>
          <ul className="mt-6 space-y-4">
            {POINTS.map((t) => (
              <li key={t} className="flex gap-3 text-body text-ink-700"><Check aria-hidden="true" strokeWidth={2.25} className="mt-1 h-4 w-4 shrink-0 text-brand-500" />{t}</li>
            ))}
          </ul>
          <div role="tablist" aria-label="Choose a message" className="mt-8 inline-flex flex-wrap gap-2">
            {MESSAGES.map((x, n) => (
              <button key={x.key} type="button" role="tab" aria-selected={n === i} onClick={() => setI(n)}
                      className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-small font-medium transition-colors duration-(--duration-fast) ${n === i ? 'border-brand-500 bg-brand-500 text-white' : 'border-line bg-surface text-ink-700 hover:border-line-strong'}`}>
                <x.icon aria-hidden="true" className="h-4 w-4" />{x.tab}
              </button>
            ))}
          </div>
          <p className="mt-4 text-small text-ink-500">Example messages from the FlowXP demo business. Customer opt-outs are respected for offers.</p>
        </Reveal>
        <Reveal index={1} className="lg:col-span-6">
          <PhoneFrame className="max-w-[19.5rem]"><Chat m={m} /></PhoneFrame>
        </Reveal>
      </div>
    </Section>
  );
}
