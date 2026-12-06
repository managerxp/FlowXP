/*
 * Settings, Hardware: what is plugged into this computer, one card each: barcode scanner, weighing scale and card machine, then the printers
 * (PrintersSettings). Scanner, scale and card machine are remembered on this computer (lib/hardware.js); printers are saved for the outlet.
 */
import { useEffect, useRef, useState } from 'react';
import { Barcode, CreditCard, Scale } from 'lucide-react';
import { Badge, Button, Card, Field, Input, Select } from '../components/ui.jsx';
import { Toggle } from './salon/parts.jsx';
import { getHardware, openScale, serialAvailable, setHardware } from '../lib/hardware.js';
import PrintersSettings from './PrintersSettings.jsx';
import { useT } from '../i18n/useT.js';

const MACHINES = ['Paytm', 'Pine Labs', 'Razorpay', 'Mswipe', 'HDFC Bank', 'SBI', 'ICICI Bank', 'Axis Bank'];   // brand names are not translated

const Head = ({ icon: Icon, title, hint, badge }) => (
  <div className="mb-4 flex items-start gap-3">
    <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600"><Icon className="size-5" /></span>
    <div className="min-w-0 flex-1"><h2 className="text-base font-semibold text-ink-900">{title}</h2><p className="mt-0.5 text-small text-ink-500">{hint}</p></div>
    {badge}
  </div>
);

const ScannerCard = () => {
  const tr = useT();
  const [seen, setSeen] = useState([]);
  const take = (e) => {
    if (e.key !== 'Enter') return;
    const code = e.currentTarget.value.trim(); e.currentTarget.value = '';
    if (code) setSeen((s) => [{ code, at: new Date().toLocaleTimeString() }, ...s].slice(0, 4));
  };
  return (
    <Card>
      <Head icon={Barcode} title={tr('Barcode scanner')} hint={tr('A USB or Bluetooth scanner works like a keyboard. Nothing to install.')} badge={seen.length ? <Badge tone="success">{tr('Working')}</Badge> : null} />
      <Field id="hw_scan" label={tr('Try it: click here, then scan any item')}><Input id="hw_scan" onKeyDown={take} placeholder={tr('Scan a barcode')} autoComplete="off" /></Field>
      {seen.length > 0 && (
        <ul className="mt-3 divide-y divide-line rounded-lg border border-line text-small">
          {seen.map((s, i) => <li key={i} className="flex justify-between gap-3 px-3 py-2"><span className="tabular font-medium text-ink-900">{s.code}</span><span className="text-ink-500">{s.at}</span></li>)}
        </ul>
      )}
      <p className="mt-3 text-caption text-ink-500">{tr('If a code never shows here, the scanner is in the wrong mode: scan the "USB keyboard" code from its manual.')}</p>
    </Card>
  );
};

const ScaleCard = () => {
  const tr = useT();
  const [baud, setBaud] = useState(getHardware().scale.baud);
  const [reading, setReading] = useState(null);
  const [error, setError] = useState('');
  const link = useRef(null);
  const supported = serialAvailable();
  useEffect(() => () => { link.current?.close(); }, []);
  const connect = async () => {
    setError('');
    try { setHardware('scale', { baud }); link.current = await openScale({ baud }, setReading, () => { setReading(null); link.current = null; }); }
    catch (e) { setError(e?.name === 'NotFoundError' ? tr('No scale was picked.') : tr('The scale did not answer. Check the cable and the speed, then try again.')); }
  };
  const disconnect = async () => { await link.current?.close(); link.current = null; setReading(null); };
  const on = Boolean(link.current) || reading !== null;
  return (
    <Card>
      <Head icon={Scale} title={tr('Weighing scale')} hint={tr('A counter scale on a USB or serial cable. FlowXP reads the weight it sends.')} badge={on ? <Badge tone="success">{tr('Connected')}</Badge> : null} />
      {!supported ? (
        <p className="rounded-lg bg-surface-2 px-3 py-2 text-small text-ink-700">{tr('This browser cannot talk to a scale. Open FlowXP in Chrome or Edge on the till computer.')}</p>
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-3">
            <Field id="hw_baud" label={tr('Speed of the scale')} hint={tr('Most scales use 9600.')} className="w-40">
              <Select id="hw_baud" value={baud} onChange={(e) => setBaud(Number(e.target.value))}>{[1200, 2400, 4800, 9600, 19200].map((b) => <option key={b} value={b}>{b}</option>)}</Select>
            </Field>
            {on ? <Button variant="secondary" onClick={disconnect}>{tr('Disconnect')}</Button> : <Button onClick={connect}>{tr('Connect the scale')}</Button>}
          </div>
          {error && <p role="alert" className="mt-3 text-small text-danger">{error}</p>}
          {on && <p className="mt-4 text-small text-ink-500">{tr('Put something on the scale:')} <span className="tabular ml-1 text-title font-semibold text-ink-900">{reading ? `${reading.kg.toFixed(3)} kg` : '…'}</span></p>}
        </>
      )}
    </Card>
  );
};

const CardMachineCard = () => {
  const tr = useT();
  const [card, setCard] = useState(getHardware().card);
  const set = (patch) => { const next = { ...card, ...patch }; setCard(next); setHardware('card', next); };
  return (
    <Card>
      <Head icon={CreditCard} title={tr('Card machine')} hint={tr('Any card machine works: Paytm, Pine Labs, a bank machine or any other. Swipe on the machine, then record the payment here.')} />
      <Field id="hw_machine" label={tr('Which machine is at this counter')}>
        <Select id="hw_machine" value={card.machine} onChange={(e) => set({ machine: e.target.value })}>
          <option value="">{tr('Not set')}</option>
          {MACHINES.map((m) => <option key={m} value={m}>{m}</option>)}
          <option value="Other">{tr('Another machine')}</option>
        </Select>
      </Field>
      <div className="mt-4"><Toggle id="hw_needcode" checked={card.needCode} onChange={(on) => set({ needCode: on })} label={tr('Ask for the approval code on every card payment')} hint={tr('The code is printed on the machine\'s slip. It is saved on the bill so you can match your settlement.')} /></div>
    </Card>
  );
};

export default function HardwareSettings() {
  return (<><div className="grid gap-6 xl:grid-cols-2"><ScannerCard /><ScaleCard /></div><CardMachineCard /><PrintersSettings /></>);
}
