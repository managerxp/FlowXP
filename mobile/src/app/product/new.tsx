import CategoryPick, { useCategory } from '../../lib/CategoryPick.tsx';
import { useEffect, useState } from 'react';
import { Alert, Image, ScrollView, Switch, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ApiError, newKey } from '../../lib/api.ts';
import { api, currentBusiness, useSession } from '../../lib/session.ts';
import { KITCHEN_TYPES, MRP_TYPES } from '../../lib/cart.ts';
import { gstView } from '../../lib/gst.ts';
import { t } from '../../lib/i18n.ts';
import { syncAll } from '../../lib/sync.ts';
import { goBack } from '../../lib/nav.ts';
import { setCaptured, useCaptured } from '../../lib/capture.ts';
import { pickPhoto, uploadPhoto } from '../../lib/ProductPhoto.tsx';
import { unitChips } from '../../lib/units.ts';
import { useBarcodeName } from '../../lib/QuickAddForm.tsx';
import PackPhoto from '../../lib/PackPhoto.tsx';
import { hasFeature } from '../../lib/access.ts';
import { Page } from '../../lib/responsive.tsx';
import { Button, Chips, ErrorText, Soft, Title, color, s, TextInput } from '../../lib/ui.tsx';

const GST = ['0', '5', '12', '18', '28'];
type TaxRate = { tax_rate_id: number; name: string; rate: number; kind: string };

/* A new product: name, category, unit, price, barcode. The rest is under More details; brand and recipe are on the FlowXP website. */
export default function NewProduct() {
  const captured = useCaptured();
  const food = ['GYM', ...KITCHEN_TYPES].includes(currentBusiness(useSession())?.business_type ?? '');   // a menu item has no barcode to scan
  const typed = useLocalSearchParams<{ name?: string; barcode?: string }>();   // what a search did not find
  const [name, setName] = useState(typed.name ?? '');
  const [price, setPrice] = useState('');
  const [mrp, setMrp] = useState('');
  const [gst, setGst] = useState('5');
  // goods with a printed MRP: the price already includes GST (on by default in shops, as on the website)
  const [inclusive, setInclusive] = useState(MRP_TYPES.includes(currentBusiness(useSession())?.business_type ?? ''));
  const { on: gstOn, cess: cessOn } = gstView(currentBusiness(useSession()));   // GST off: no GST boxes, and the item carries none
  const [cess, setCess] = useState('');
  const [unit, setUnit] = useState('pc');
  const [barcode, setBarcode] = useState(typed.barcode ?? '');
  const [cost, setCost] = useState('');
  const [stock, setStock] = useState('');   // a number here means: count this product's stock
  const [photo, setPhoto] = useState('');
  const [more, setMore] = useState(false);
  const [allUnits, setAllUnits] = useState(false);
  // a scanned barcode (from here or from a search) is looked up once: it fills an empty name box and offers the pack photo
  const [scanned, setScanned] = useState(typed.barcode ?? '');
  const lookupOn = hasFeature(currentBusiness(useSession()), 'barcode_name_lookup');
  const found = useBarcodeName(scanned && !food ? scanned : null, lookupOn);
  const [noPack, setNoPack] = useState(false);
  const packPhoto = scanned === barcode && !photo ? found.photo : '';   // the person's own photo wins
  useEffect(() => { if (found.name) setName((n) => (n.trim() ? n : found.name)); }, [found.name]);
  const category = useCategory(name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [key] = useState(newKey());   // one key for this form: saving twice (a double tap, a retry) makes one product

  // the business's named GST rates (website: Settings > GST rates); without them the plain slabs below
  const [rates, setRates] = useState<TaxRate[]>([]);
  const [rateId, setRateId] = useState('');
  useEffect(() => {
    void api.get<TaxRate[]>('/tax-rates').then((r) => { setRates(r); const five = r.find((x) => x.kind === 'TAXABLE' && x.rate === 5); if (five) setRateId(String(five.tax_rate_id)); }).catch(() => {});
  }, []);
  const pickRate = (id: string) => { setRateId(id); const r = rates.find((x) => String(x.tax_rate_id) === id); if (r) setGst(String(r.rate)); };
  useEffect(() => { if (captured) { setBarcode(captured); setScanned(captured); setNoPack(false); setCaptured(null); } }, [captured]);

  const save = async () => {
    setError('');
    if (!name.trim()) return setError('Give the product a name');
    if (price.trim() === '' || !(Number(price) >= 0)) return setError('Enter the selling price');
    if (cost.trim() && !(Number(cost) >= 0)) return setError('Cost price must be zero or more');
    if (stock.trim() && !(Number(stock) >= 0)) return setError('Stock on hand must be zero or more');
    setBusy(true);
    try {
      const made = await api.call<{ product_id: number }>('/products', {
        method: 'POST', idempotencyKey: key,
        body: {
          name: name.trim(), selling_price: Number(price), ...(gstOn ? { tax_rate: Number(gst), ...(rateId ? { tax_rate_id: Number(rateId) } : {}), price_includes_tax: inclusive } : {}), ...(cessOn && Number(cess) > 0 ? { cess_rate: Number(cess) } : {}), unit,
          ...(mrp.trim() ? { mrp: Number(mrp) } : {}), ...(cost.trim() ? { purchase_price: Number(cost) } : {}), ...(barcode.trim() ? { barcode: barcode.trim() } : {}),
          ...category.body, ...(packPhoto && !noPack ? { photo_url: packPhoto } : {}),
          track_inventory: !!stock.trim(), ...(stock.trim() ? { opening_stock: Number(stock) } : {})
        }
      });
      // the product is saved by now: a photo that fails must not read as "not saved", or it gets added twice
      if (photo) await uploadPhoto(made.data.product_id, photo).catch(() => Alert.alert(t('Product saved'), t('The photo did not upload. Add it from the product page.')));
      void syncAll();
      goBack();
    } catch (e) { setError(e instanceof ApiError ? e.message : e instanceof Error ? e.message : 'Could not save'); }
    finally { setBusy(false); }
  };

  const choosePhoto = (from: 'library' | 'camera') => {
    setError('');
    void pickPhoto(from).then((uri) => { if (uri) setPhoto(uri); }).catch((e) => setError(e instanceof Error ? e.message : 'Could not open the photo'));
  };

  return (
    <SafeAreaView style={s.screen}>
      <Page>
        <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}><Title>New product</Title><Button title="Cancel" kind="quiet" onPress={() => goBack()} /></View>
          <TextInput style={s.input} value={name} onChangeText={setName} placeholder="Name" accessibilityLabel="Name" autoFocus />
          <CategoryPick cat={category} />
          <Soft>Sold in</Soft>
          <Chips items={unitChips(unit, allUnits)} value={unit} onChange={(v) => { if (v === 'more') setAllUnits(true); else setUnit(v); }} />
          <TextInput style={s.input} value={price} onChangeText={setPrice} keyboardType="decimal-pad" placeholder="Selling price" accessibilityLabel="Selling price" />
          {gstOn ? <>
          <Soft>GST rate</Soft>
          {rates.length
            ? <Chips items={rates.map((r) => ({ id: String(r.tax_rate_id), label: r.name }))} value={rateId} onChange={pickRate} />
            : <Chips items={GST.map((g) => ({ id: g, label: `${g}%` }))} value={gst} onChange={setGst} />}
          {gst !== '0' ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 }}>
              <Text style={{ color: color.ink, flex: 1 }}>{t('Price includes GST')}</Text>
              <Switch value={inclusive} onValueChange={setInclusive} accessibilityLabel={t('Price includes GST')} />
            </View>
          ) : null}
          </> : null}
          {food ? null : (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput style={[s.input, { flex: 1 }]} value={barcode} onChangeText={setBarcode} placeholder="Barcode (optional)" accessibilityLabel="Barcode" keyboardType="number-pad" />
              <Button title="Scan" kind="quiet" onPress={() => router.push({ pathname: '/scan', params: { capture: '1' } })} />
            </View>
          )}
          {found.looking ? <Soft>{t('Looking up the name…')}</Soft> : found.name && name === found.name ? <Soft>{t('Name from Open Food Facts. Check it before saving.')}</Soft> : null}
          {packPhoto ? <PackPhoto url={packPhoto} use={!noPack} onUse={(use) => setNoPack(!use)} /> : null}
          <Button title={more ? 'Hide details' : 'More details'} kind="quiet" onPress={() => setMore((m) => !m)} />
          {more ? <>
            <TextInput style={s.input} value={cost} onChangeText={setCost} keyboardType="decimal-pad" placeholder="Cost price (optional)" accessibilityLabel="Cost price" />
            <TextInput style={s.input} value={mrp} onChangeText={setMrp} keyboardType="decimal-pad" placeholder="MRP (optional)" accessibilityLabel="MRP" />
            <TextInput style={s.input} value={stock} onChangeText={setStock} keyboardType="decimal-pad" placeholder="How many do you have now?" accessibilityLabel="Stock on hand" />
            {cessOn ? <TextInput style={s.input} value={cess} onChangeText={setCess} keyboardType="decimal-pad" placeholder={t('Cess % (optional)')} accessibilityLabel={t('Cess %')} /> : null}
            {photo ? <Image source={{ uri: photo }} accessibilityLabel="Product photo" style={{ height: 160, borderRadius: 12 }} resizeMode="cover" /> : null}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}><Button title={photo ? 'Change photo' : 'Add a photo'} kind="quiet" onPress={() => choosePhoto('library')} /></View>
              <View style={{ flex: 1 }}><Button title="Take a photo" kind="quiet" onPress={() => choosePhoto('camera')} /></View>
            </View>
          </> : null}
          <ErrorText>{error}</ErrorText>
          <Button title="Save product" onPress={save} busy={busy} />
        </ScrollView>
      </Page>
    </SafeAreaView>
  );
}
