/* Settings > Hardware: everything this phone is plugged into, each with a line saying how it is set up. */
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { readPrinters } from './printerLink.ts';
import { printerFor, printerLine } from './printerSetup.ts';
import { readMode } from './thermal.ts';
import { Row, Section } from './hardwareUi.tsx';
import { t } from './i18n.ts';

export default function HardwareSettings() {
  const [printer, setPrinter] = useState({ line: '', set: false });
  // read again on coming back, so the line matches what was just set up
  useFocusEffect(useCallback(() => {
    void Promise.all([readPrinters(), readMode()]).then(([list, mode]) => {
      const receipt = printerFor(list, 'receipt');
      setPrinter(mode === 'rawbt' ? { line: t('USB · through the RawBT app'), set: true }
        : receipt && mode === 'direct' ? { line: `${receipt.name} · ${printerLine(receipt)}`, set: true }
          : { line: t('No printer set up yet. Bluetooth, Wi-Fi or USB.'), set: false });
    });
  }, []));
  return (
    <View style={{ gap: 20 }}>
      <Section title="Printers">
        <Row icon="print-outline" tone={printer.set ? 'ok' : 'brand'} title="Receipt and kitchen printers" sub={printer.line} onPress={() => router.push('/printers')} />
      </Section>
      <Section title="Scanner">
        <Row icon="barcode-outline" title="Barcode scanner" sub="Scan sound, vibration, and a test for a USB or Bluetooth scanner" onPress={() => router.push('/scanner-setup')} />
      </Section>
    </View>
  );
}
