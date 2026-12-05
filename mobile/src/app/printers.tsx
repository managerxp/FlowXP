import { useCallback, useEffect, useState } from 'react';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { goBack } from '../lib/nav.ts';
import { Ionicons } from '../lib/icons.tsx';
import { t } from '../lib/i18n.ts';
import { kvGet, kvSet } from '../lib/local.ts';
import { Page } from '../lib/responsive.tsx';
import { COLUMNS, escposBytes } from '../lib/escpos.ts';
import { DEFAULT_PREFS, getRawBT, loadLayout, printViaRawBT, readMode, readPrefs, saveLayout, savePrefs, setMode, type PrinterMode, type PrinterPrefs } from '../lib/thermal.ts';
import LogoSetting from '../lib/LogoSetting.tsx';
import { logoUrlOf } from '../lib/logo.ts';
import { api, currentBusiness, useSession } from '../lib/session.ts';
import { allowed, hasFeature } from '../lib/access.ts';
import { KIND_LABEL, type FailedJob } from '../lib/printQueue.ts';
import { checkPrinter, dropFailed, openDrawer, printBillDirect, printKitchenDirect, printReceiptDirect, readFailed, readPrinters, savePrinters, pairedPrinters, printingAvailable, scanPrinters, sendToPrinter, type Found } from '../lib/printerLink.ts';
import {
  DEFAULT_PORT, JOBS, MAX_PRINTERS, ROLES, roleOf, setRole, hostProblem, nameOf, newId, portProblem, printerFor, printerLine, removePrinter, setJob, setPaper, upsertPrinter, type SavedPrinter
} from '../lib/printerSetup.ts';
import { Badge, IconTile, Row, Section, Segmented, Stepper, SwitchRow, cardStyle, type Tone } from '../lib/hardwareUi.tsx';
import type { Paper } from '../lib/print.ts';
import { Button, ErrorText, Loading, Soft, Title, color, s, TextInput } from '../lib/ui.tsx';

const testText = (name: string, paper: Paper) => { const w = COLUMNS[paper]; return ['FlowXP', name, 'Test receipt', '-'.repeat(w), '1234567890'.repeat(5).slice(0, w), 'Total'.padEnd(w - 7) + '  ₹1.00', '-'.repeat(w), 'If this lines up, the printer is set.'].join('\n'); };
const PAPERS: { id: Paper; label: string }[] = [{ id: '58', label: '58 mm' }, { id: '80', label: '80 mm' }];
type Tab = 'bluetooth' | 'wifi' | 'usb';
type Health = 'checking' | 'ok' | 'off';
const HEALTH: Record<Health, { label: string; tone: Tone }> = { checking: { label: 'Checking…', tone: 'warn' }, ok: { label: 'Connected', tone: 'ok' }, off: { label: 'Not reachable', tone: 'danger' } };

/* Everything about printing from this phone, on one page: the printers it has (how each is connected and whether it answers), adding one by Bluetooth, Wi-Fi or USB,
   how receipts come out, and what to try when they do not. */
export default function Printers() {
  const business = currentBusiness(useSession());
  const kitchen = hasFeature(business, 'kitchen');   // only a restaurant, cafe or cloud kitchen has a kitchen ticket
  const [list, setList] = useState<SavedPrinter[] | null>(null);
  const [health, setHealth] = useState<Record<string, Health>>({});
  const [mode, setModeState] = useState<PrinterMode>('system');
  const [prefs, setPrefs] = useState<PrinterPrefs>(DEFAULT_PREFS);
  const [paper, setPaperChoice] = useState<Paper>('58');   // for printing without a printer saved here (USB through RawBT, the phone's print screen)
  const [tab, setTab] = useState<Tab>('bluetooth');
  const [available, setAvailable] = useState(true);
  const [paired, setPaired] = useState<Found[] | null>(null);
  const [looking, setLooking] = useState(false);
  const [host, setHost] = useState('');
  const [port, setPort] = useState(String(DEFAULT_PORT));
  const [label, setLabel] = useState('');
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState('');
  const [failed, setFailed] = useState<FailedJob[]>([]);
  const [shared, setShared] = useState<Record<string, unknown> | null>(null);   // the business's receipt settings: the logo, and the cut, copies and blank lines every printer follows
  const owner = business?.role === 'OWNER';

  const check = useCallback(async (p: SavedPrinter): Promise<string> => {
    setHealth((h) => ({ ...h, [p.id]: 'checking' }));
    try { await checkPrinter(p); setHealth((h) => ({ ...h, [p.id]: 'ok' })); return ''; }
    catch (e) { setHealth((h) => ({ ...h, [p.id]: 'off' })); return e instanceof Error ? e.message : 'Could not print.'; }
  }, []);

  useEffect(() => {
    void readFailed().then(setFailed); void readMode().then(setModeState); void loadLayout(api).then((rs) => { setShared(rs); void readPrefs().then(setPrefs); }); void readPrefs().then(setPrefs); void kvGet('paper').then((v) => { if (v === '80') setPaperChoice('80'); });
    void Promise.all([readPrinters(), printingAvailable()]).then(([saved, has]) => {
      const a = has && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;   // Expo Go carries the library's script but not its native half
      setList(saved); setAvailable(a);
      if (!a) return;
      saved.forEach((p) => { void check(p); });   // each card says at once whether its printer answers
      void pairedPrinters().then(setPaired).catch(() => {});   // the paired printers are listed straight away: the owner only has to tap theirs
    });
  }, [check]);

  const commit = useCallback((next: SavedPrinter[]) => {
    setList(next); void savePrinters(next);
    const receipt = next.find((p) => p.jobs.includes('receipt'));
    if (receipt) { setPaperChoice(receipt.paper); void kvSet('paper', receipt.paper).catch(() => {}); }   // the bill is laid out for the paper of the printer that prints it
  }, []);
  const say = (message: string, problem = '') => { setNote(message); setError(problem); };
  /* Cut, copies and blank lines are the business's: saved once on the server and kept here, so every till and phone prints the same. The rest stay on this phone. */
  const change = (patch: Partial<PrinterPrefs>) => {
    const next = { ...prefs, ...patch }; setPrefs(next); void savePrefs(next);
    const body: Record<string, number | boolean> = {};
    if ('cut' in patch) body.auto_cut = next.cut; if ('copies' in patch) body.copies = next.copies; if ('extraLines' in patch) body.extra_lines = next.extraLines; if ('topLines' in patch) body.top_lines = next.topLines;
    if (!Object.keys(body).length) return;
    void saveLayout({ cut: next.cut, copies: next.copies, extraLines: next.extraLines, topLines: next.topLines });
    api.call('/businesses/current', { method: 'PATCH', body: { receipt_settings: body } }).catch(() => say('', t('Could not save. Check the connection and try again.')));
  };
  const chooseMode = async (m: PrinterMode) => { await setMode(m); setModeState(m); setError(''); };
  const choosePaper = (p: Paper) => { setPaperChoice(p); void kvSet('paper', p).catch(() => {}); };

  const run = async (key: string, work: () => Promise<void>, done = '') => {
    say(''); setBusy(key);
    try { await work(); setNote(done); }
    catch (e) { setError(t(e instanceof Error ? e.message : 'Could not print.')); } finally { setBusy(''); }
  };
  const sent = () => t('Test sent. If nothing printed, check the printer is on, in range, and has paper.');
  const testPrinter = (p: SavedPrinter) => run(p.id, () => sendToPrinter(p, escposBytes(testText(p.name, p.paper), p.paper, { cut: prefs.cut, extraLines: prefs.extraLines, topLines: prefs.topLines, rs: prefs.rs })), sent());
  /** The troubleshooting tests go wherever receipts go: through RawBT, or to the receipt printer saved here. */
  const testReceipt = (key: string, plain: boolean) => run(key, async () => {
    const target = printerFor(list ?? [], 'receipt');
    const size = target && mode !== 'rawbt' ? target.paper : paper;
    const text = plain ? 'FlowXP\nPlain text test\n1234567890\nABCDEFGHIJ' : testText('FlowXP', size);
    const options = plain ? { cut: false, extraLines: 3, rs: true } : { cut: prefs.cut, extraLines: prefs.extraLines, topLines: prefs.topLines, rs: prefs.rs };
    if (mode === 'rawbt') await printViaRawBT(text, size, options);
    else if (target) await sendToPrinter(target, escposBytes(text, size, options));
    else throw new Error('Add a printer first.');
  }, sent());

  const add = (p: Omit<SavedPrinter, 'id' | 'jobs' | 'paper'>) => {
    if ((list?.length ?? 0) >= MAX_PRINTERS && !list?.some((x) => x.address.toLowerCase() === p.address.toLowerCase())) { say('', t('You can keep up to {n} printers.', { n: MAX_PRINTERS })); return; }
    const next = upsertPrinter(list ?? [], { ...p, id: newId(), paper: '58', jobs: [] });   // the first printer prints the receipts (and kitchen tickets), with no switch to find
    commit(next);
    if (mode !== 'direct') void chooseMode('direct');
    const saved = next.find((x) => x.kind === p.kind && x.address.toLowerCase() === p.address.toLowerCase());
    if (saved) void testPrinter(saved).then(() => check(saved));   // a test slip comes out straight away, so the person sees at once that it works
  };
  const loadPaired = () => run('paired', async () => { setPaired(await pairedPrinters()); });
  const look = async () => { say(''); setLooking(true); try { const found = await scanPrinters(); setPaired((cur) => [...(cur ?? []), ...found.filter((f) => !(cur ?? []).some((c) => c.address === f.address))]); } catch (e) { setError(t(e instanceof Error ? e.message : 'Could not print.')); } finally { setLooking(false); } };
  const addNetwork = () => {
    const problem = hostProblem(host) || portProblem(port);
    if (problem) { say('', t(problem)); return; }
    add({ name: nameOf(label, host.trim()), kind: 'network', address: host.trim(), port: Number(port) });
    setHost(''); setLabel('');
  };
  const again = (j: FailedJob) => run(j.id, async () => {
    if (j.kind === 'receipt') await printReceiptDirect(j.text ?? '', { cut: prefs.cut, copies: prefs.copies, extraLines: prefs.extraLines, topLines: prefs.topLines, rs: prefs.rs, drawer: false, ...(j.qr ? { qr: j.qr, qrTitle: j.qrTitle, below: j.below } : {}) });
    else if (j.kind === 'kot') await printKitchenDirect(api, j.ref ?? 0, false);
    else await printBillDirect(api, j.ref ?? 0, false);
    setFailed(await dropFailed(j.id));
  }, t('Printed.'));
  const forget = (p: SavedPrinter) => Alert.alert(t('Remove “{name}”?', { name: p.name }), '', [{ text: t('Cancel'), style: 'cancel' }, { text: t('Remove'), style: 'destructive', onPress: () => commit(removePrinter(list ?? [], p.id)) }]);
  const reset = () => Alert.alert(t('Reset printer settings?'), t('Copies, paper feed, cutting and the other printing choices go back to how they started. Your printers stay.'), [{ text: t('Cancel'), style: 'cancel' }, { text: t('Reset'), style: 'destructive', onPress: () => { setPrefs(DEFAULT_PREFS); void savePrefs(DEFAULT_PREFS); if (owner) change({ cut: DEFAULT_PREFS.cut, copies: DEFAULT_PREFS.copies, extraLines: DEFAULT_PREFS.extraLines, topLines: DEFAULT_PREFS.topLines }); say(t('Saved')); } }]);

  const spinner = (key: string) => (busy === key ? <ActivityIndicator color={color.brand} /> : undefined);
  const rawbtInUse = mode === 'rawbt';
  const pick = (d: Found) => add({ name: nameOf(d.name, d.address), kind: 'bluetooth', address: d.address, port: DEFAULT_PORT });

  return (
    <SafeAreaView style={s.screen}>
      <Page max={640}>
        <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Pressable accessibilityRole="button" accessibilityLabel={t('Back')} onPress={() => goBack()} style={{ width: 44, height: 44, justifyContent: 'center' }}><Ionicons name="chevron-back" size={26} color={color.ink} /></Pressable>
          <Title>Printers</Title>
        </View>
        {!list ? <Loading /> : (
          <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 4, gap: 20, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
            {!available ? <Soft>{t('Printing straight to a printer needs the FlowXP development app. In the Expo Go test copy, use the phone print screen or RawBT in Settings.')}</Soft> : null}

            {failed.length ? (
              <Section title="Waiting to print">
                {failed.map((j) => (
                  <View key={j.id}>
                    <Row icon="print-outline" tone="warn" title={KIND_LABEL[j.kind]} sub={new Date(j.at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} />
                    <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 14, paddingBottom: 12 }}>
                      <View style={{ flex: 1 }}><Button title="Print again" onPress={() => { void again(j); }} busy={busy === j.id} /></View>
                      <View style={{ flex: 1 }}><Button title="Remove" kind="quiet" onPress={() => { void dropFailed(j.id).then(setFailed); }} /></View>
                    </View>
                  </View>
                ))}
              </Section>
            ) : null}

            {kitchen && list.length ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
                {([{ job: 'receipt', title: 'Counter printer', icon: 'receipt-outline' }, { job: 'kot', title: 'Kitchen printer', icon: 'restaurant-outline' }] as const).map((x) => {
                  const p = mode === 'rawbt' && x.job === 'receipt' ? null : printerFor(list, x.job);
                  const name = mode === 'rawbt' && x.job === 'receipt' ? t('USB printer') : p?.name ?? t('Not set');
                  const set = name !== t('Not set');
                  return (
                    <View key={x.job} accessible accessibilityLabel={`${t(x.title)}: ${name}`} style={[cardStyle(), { flexGrow: 1, flexBasis: 220, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 }]}>
                      <IconTile icon={x.icon} tone={set ? 'ok' : 'warn'} />
                      <View style={{ flex: 1 }}><Soft>{t(x.title)}</Soft><Text numberOfLines={1} style={{ color: set ? color.ink : color.warn, fontSize: 16, fontWeight: '600' }}>{name}</Text></View>
                    </View>
                  );
                })}
              </View>
            ) : null}
            {kitchen && list.length === 1 && roleOf(list[0]) === 'both' ? <Soft>{t('One printer can do both. For a separate kitchen printer, add it below and choose Kitchen.')}</Soft> : null}
            {kitchen && list.length && !printerFor(list, 'kot') ? <Text style={{ color: color.warn, fontWeight: '600' }}>{t('Kitchen tickets are not printed from this phone. To print them, choose Kitchen or Both for a printer.')}</Text> : null}
            {list.length && mode === 'system' ? (
              <View style={[cardStyle(), { padding: 16, gap: 10 }]}>
                <Text style={{ color: color.warn, fontWeight: '600' }}>{t('Receipts are going to the phone print screen, not to your printer.')}</Text>
                <Button title="Print to my printer" onPress={() => { void chooseMode('direct'); }} />
              </View>
            ) : null}

            {rawbtInUse ? (
              <View style={[cardStyle(), { padding: 16, gap: 14 }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <IconTile icon="usb-outline" tone="ok" size={52} />
                  <View style={{ flex: 1 }}><Text style={{ color: color.ink, fontSize: 17, fontWeight: '600' }}>{t('USB printer')}</Text><Soft>{t('USB · through the RawBT app')}</Soft></View>
                  <Badge label="In use" tone="ok" />
                </View>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <View style={{ flex: 1 }}><Button title="Test print" onPress={() => { void testReceipt('rawbt', false); }} busy={busy === 'rawbt'} /></View>
                  <View style={{ flex: 1 }}><Button title="Stop using" kind="quiet" onPress={() => { void chooseMode(list.length ? 'direct' : 'system'); }} /></View>
                </View>
              </View>
            ) : null}

            {list.map((p) => {
              const state = HEALTH[health[p.id] ?? 'checking'];
              return (
                <View key={p.id} style={[cardStyle(), { padding: 16, gap: 14 }]}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                    <IconTile icon={p.kind === 'bluetooth' ? 'bluetooth-outline' : 'wifi-outline'} tone={health[p.id] === 'ok' ? 'ok' : 'brand'} size={52} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text numberOfLines={1} style={{ color: color.ink, fontSize: 17, fontWeight: '600' }}>{p.name}</Text>
                      <Soft>{printerLine(p)}</Soft>
                      <Text selectable style={{ color: color.soft, fontSize: 12 }}>{p.kind === 'bluetooth' ? p.address : `${p.address}:${p.port}`}</Text>
                    </View>
                    {available ? <Badge label={state.label} tone={state.tone} onPress={() => { say(''); void check(p).then((problem) => { if (problem) setError(t(problem)); }); }} /> : null}
                  </View>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <View style={{ flex: 1 }}><Button title="Test print" onPress={() => { void testPrinter(p); }} busy={busy === p.id} /></View>
                    <View style={{ flex: 1 }}><Button title="Remove" kind="quiet" onPress={() => forget(p)} /></View>
                  </View>
                  <Text style={{ color: color.ink, fontWeight: '600' }}>{t('Paper width')}</Text>
                  <Segmented items={PAPERS} value={p.paper} onChange={(size) => commit(setPaper(list, p.id, size))} />
                  {kitchen ? <>
                    <Text style={{ color: color.ink, fontWeight: '600' }}>{t('Use this printer for')}</Text>
                    <Segmented<string> items={ROLES.map((r) => ({ id: r.id, label: r.label }))} value={roleOf(p)} onChange={(role) => commit(setRole(list, p.id, role as 'counter' | 'kitchen' | 'both'))} />
                    <Text accessibilityLiveRegion="polite" style={{ color: roleOf(p) ? color.soft : color.warn, fontSize: 13 }}>{t(ROLES.find((r) => r.id === roleOf(p))?.hint ?? 'Not used yet. Choose what this printer is for.')}</Text>
                  </> : (
                    <View style={{ marginHorizontal: -14, marginBottom: -12 }}>
                      {JOBS.filter((j) => j.id !== 'kot').map((j) => <SwitchRow key={j.id} title={j.label} sub={j.hint} value={p.jobs.includes(j.id)} onChange={(on) => commit(setJob(list, p.id, j.id, on))} />)}
                    </View>
                  )}
                </View>
              );
            })}

            <View style={{ gap: 12 }}>
              <Text accessibilityRole="header" style={{ color: color.ink, fontSize: 18, fontWeight: '600' }}>{t(list.length ? 'Add another printer' : 'Add your printer')}</Text>
              <Segmented<Tab> items={[{ id: 'bluetooth', label: 'Bluetooth', icon: 'bluetooth-outline' }, { id: 'wifi', label: 'Wi-Fi', icon: 'wifi-outline' }, { id: 'usb', label: 'USB', icon: 'usb-outline' }]} value={tab} onChange={(x) => { setTab(x); say(''); }} />

              {tab === 'bluetooth' && available ? (
                <>
                  <Soft>{t("Pair the printer first in the phone's Bluetooth settings (the code is usually 0000 or 1234), then come back and pick it here.")}</Soft>
                  {paired?.length ? (
                    <Section title="Paired Bluetooth printers">
                      {paired.map((d) => {
                        const added = list.some((p) => p.kind === 'bluetooth' && p.address.toLowerCase() === d.address.toLowerCase());
                        return <Row key={d.address} icon="bluetooth-outline" title={d.name} sub={d.address} onPress={added ? undefined : () => pick(d)} right={<Badge label={added ? 'Added' : 'Add'} tone={added ? 'ok' : 'brand'} onPress={added ? undefined : () => pick(d)} />} />;
                      })}
                    </Section>
                  ) : paired ? <Soft>{t("No Bluetooth printers found. Switch the printer on and pair it in the phone's Bluetooth settings.")}</Soft> : null}
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <View style={{ flex: 1 }}><Button title="Refresh the list" kind="quiet" onPress={() => { void loadPaired(); }} busy={busy === 'paired'} /></View>
                    <View style={{ flex: 1 }}><Button title={looking ? 'Looking…' : 'Look for printers nearby'} kind="quiet" onPress={() => { void look(); }} busy={looking} /></View>
                  </View>
                </>
              ) : null}

              {tab === 'wifi' && available ? (
                <>
                  <Soft>{t("The printer and this phone must be on the same Wi-Fi. The printer's address is on its self-test slip (usually: hold the feed button while switching it on).")}</Soft>
                  <TextInput style={s.input} value={label} onChangeText={setLabel} placeholder={t('Printer name')} maxLength={40} accessibilityLabel={t('Printer name')} />
                  <TextInput style={s.input} value={host} onChangeText={setHost} placeholder="192.168.1.50" autoCapitalize="none" autoCorrect={false} keyboardType="numbers-and-punctuation" accessibilityLabel={t('Address on the network')} />
                  <TextInput style={s.input} value={port} onChangeText={(v) => setPort(v.replace(/\D/g, ''))} keyboardType="numeric" maxLength={5} accessibilityLabel={t('Port')} />
                  <Button title="Add this printer" onPress={addNetwork} />
                </>
              ) : null}

              {tab === 'usb' ? (
                <>
                  <Soft>{t('A USB printer prints through the free RawBT app. Kitchen tickets do not print this way: they need a Bluetooth or Wi-Fi printer.')}</Soft>
                  <Section>
                    <Row icon="download-outline" title="1. Install RawBT" sub="Free, from the Play Store" onPress={() => { void getRawBT(); }} />
                    <Row icon="usb-outline" title="2. Plug in the printer" sub="Use an OTG cable, then connect the printer inside RawBT" />
                    <Row icon="checkmark-circle" tone="ok" title="3. Use my USB printer" sub={rawbtInUse ? 'In use' : 'Receipts then go to it with no questions'} onPress={rawbtInUse ? undefined : () => { void chooseMode('rawbt').then(() => say(t('Receipts now go to your thermal printer through RawBT. Print a test receipt to check it.'))); }} />
                  </Section>
                  {mode !== 'system' ? <Button title="Use the phone print screen instead" kind="quiet" onPress={() => { void chooseMode('system').then(() => say(t("Printing with the phone's print screen."))); }} /> : null}
                </>
              ) : null}
            </View>

            <Section title="Printing">
              {list.length ? null : <View style={{ padding: 14, gap: 10 }}><Text style={{ color: color.ink, fontWeight: '600' }}>{t('Paper width')}</Text><Segmented items={PAPERS} value={paper} onChange={choosePaper} /></View>}
              <SwitchRow icon="sparkles-outline" title="Print automatically" sub="Print the receipt as soon as a bill is paid" value={prefs.auto} onChange={(auto) => change({ auto })} />
              {owner ? <>
                <Row icon="copy-outline" title="Copies per receipt" sub="2 for a shop copy" right={<Stepper label="Copies per receipt" value={prefs.copies} min={1} max={5} onChange={(copies) => change({ copies })} />} />
                <Row icon="arrow-up-outline" title="Blank space before the receipt" sub="Blank lines above the logo" right={<Stepper label="Blank space before the receipt" value={prefs.topLines} min={0} max={10} onChange={(topLines) => change({ topLines })} />} />
                <Row icon="document-text-outline" title="Paper feed" sub="Blank lines after the receipt" right={<Stepper label="Paper feed" value={prefs.extraLines} min={0} max={10} onChange={(extraLines) => change({ extraLines })} />} />
                <SwitchRow icon="cut-outline" title="Auto cut" sub="Cut the paper after each receipt" value={prefs.cut} onChange={(cut) => change({ cut })} />
              </> : null}
              <SwitchRow icon="file-tray-stacked-outline" title="Open the cash drawer with each receipt" sub="The drawer must be plugged into the printer" value={prefs.drawer} onChange={(drawer) => change({ drawer })} />
              <SwitchRow icon="text" title="Print ₹ as Rs." sub="Switch on if the ₹ sign prints as strange marks" value={prefs.rs} onChange={(rs) => change({ rs })} />
            </Section>

            {owner ? <Section title="Logo"><View style={{ padding: 14 }}><LogoSetting url={logoUrlOf(shared ?? undefined)} onChange={() => { void loadLayout(api).then(setShared); }} /></View></Section> : null}

            {business?.role === 'OWNER' || allowed(business, 'products') ? (
              <Section title="Receipt content">
                {business?.role === 'OWNER' ? <Row icon="receipt-outline" title="Receipt layout" sub="Logo, header, footer and what is shown" onPress={() => router.push('/business-settings')} /> : null}
                {allowed(business, 'products') ? <Row icon="barcode-outline" title="Price and barcode labels" sub="Barcode and QR labels, many items at once" onPress={() => router.push('/labels')} /> : null}
              </Section>
            ) : null}

            <Section title="Troubleshooting">
              <Row icon="print-outline" title="Print a test page" sub="Checks the width and the cut" onPress={() => { void testReceipt('page', false); }} right={spinner('page')} />
              <Row icon="document-text-outline" title="Plain text test" sub="Letters and numbers only, for a printer that prints rubbish" onPress={() => { void testReceipt('plain', true); }} right={spinner('plain')} />
              <Row icon="file-tray-stacked-outline" title="Open the cash drawer" sub="Sends the opening signal to the receipt printer" onPress={() => { void run('drawer', openDrawer); }} right={spinner('drawer')} />
            </Section>
            <Button title="Reset printer settings" kind="quiet" onPress={reset} />
          </ScrollView>
        )}
        {error || note ? (
          <View style={{ paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: 1, borderColor: color.line, backgroundColor: color.card }}>
            <ErrorText>{error}</ErrorText>
            {note ? <Text accessibilityLiveRegion="polite" style={{ color: color.ok, fontWeight: '600' }}>{note}</Text> : null}
          </View>
        ) : null}
      </Page>
    </SafeAreaView>
  );
}
