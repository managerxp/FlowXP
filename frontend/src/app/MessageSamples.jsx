/*
 * Messaging, "What we send": the WhatsApp messages FlowXP sends to this business's customers, each as a sample of what the customer receives.
 * Read only on purpose: the wording is fixed and approved by WhatsApp, so a business cannot create or change a template. (GET /messaging/templates)
 */
import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { Card, ListState } from '../components/ui.jsx';
import { useT } from '../i18n/useT.js';

/* WhatsApp's own marks: *bold*, and *_bold italic_* for the shop's name. Anything else is shown as written. */
const MARKS = /\*_(.+?)_\*|\*(.+?)\*/g;
const marked = (text) => {
  const out = []; let last = 0; let key = 0;
  for (const m of text.matchAll(MARKS)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push(m[1] != null ? <strong key={key++}><em>{m[1]}</em></strong> : <strong key={key++}>{m[2]}</strong>);
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
};

const Sample = ({ m }) => (
  <Card className="flex flex-col gap-3 p-5">
    <div>
      <p className="text-body font-semibold text-ink-900">{m.title}</p>
      <p className="mt-0.5 text-small text-ink-500">{m.when}</p>
    </div>
    <p className="flex items-center gap-2 text-small font-semibold text-ink-900"><img src="/icon-192.png" alt="" aria-hidden="true" width="28" height="28" className="h-7 w-7 rounded-full" />FlowXP</p>
    <div className="rounded-xl border border-success/25 bg-success/10 p-3.5">
      <p className="whitespace-pre-line text-small leading-relaxed text-ink-900">{marked(m.body)}</p>
      <p className="mt-2 text-caption text-ink-500">{m.footer}</p>
      {m.buttons.length > 0 && (
        <div className="mt-3 grid gap-1.5 border-t border-success/25 pt-2.5">
          {m.buttons.map((b) => <p key={b} className="rounded-lg bg-surface py-1.5 text-center text-small font-medium text-brand-600">{b}</p>)}
        </div>
      )}
    </div>
  </Card>
);

const MessageSamples = () => {
  const tr = useT();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api('/messaging/templates').then(setRows).catch((e) => setError(e.message)); }, []);
  return (
    <div>
      <p className="mb-5 max-w-2xl text-small text-ink-500">{tr('These are the messages FlowXP sends to your customers for you. The wording is set by FlowXP and approved by WhatsApp, so it cannot be changed. Names, amounts and dates are filled in for each customer; these samples use made-up details.')}</p>
      <ListState loading={!rows && !error} error={error} />
      {rows && <div className="grid gap-5 md:grid-cols-2">{rows.map((m) => <Sample key={m.kind} m={m} />)}</div>}
    </div>
  );
};

export default MessageSamples;
