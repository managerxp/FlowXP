import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { tick } from '../../lib/haptic';
import { ActivityIndicator, Alert, FlatList, Image, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { API_URL, api, currentBusiness, useSession } from '../../lib/session.ts';
import { logoSrc } from '../../lib/logo.ts';
import { isWholesale } from '../../lib/retail.ts';
import { kvGet, kvSet, useScope } from '../../lib/local.ts';
import { bump, parseUsage, popular, trim, type Usage } from '../../lib/billing.ts';
import { startAutoSync, syncAll, useSyncState } from '../../lib/sync.ts';
import { add, addCustomItem, clearSale, setCustomer, setKitchen, setOffers, setQty, setTable, useSale, saleStore } from '../../lib/sale.ts';
import { gstView } from '../../lib/gst.ts';
import { KITCHEN_TYPES, lineName, linePricePaise, totals, type Line } from '../../lib/cart.ts';
import { noOffers, previewOffers } from '../../lib/offers.ts';
import { qty, rupees, toPaise } from '../../lib/money.ts';
import { useFavourites } from '../../lib/favourites.ts';
import { pname, type Product } from '../../lib/catalog.ts';
import { cachedShelves, loadShelves, noShelves, type Shelves } from '../../lib/shelves.ts';
import { SyncBadge } from '../../lib/SyncBadge.tsx';
import { Hint, markDone } from '../../lib/learn.tsx';
import { t } from '../../lib/i18n.ts';
import { ApiError, newKey } from '../../lib/api.ts';
import { estimateOf, holdBill, toSnapshot, type HeldRow } from '../../lib/held.ts';
import { useWide } from '../../lib/responsive.tsx';
import { Ionicons } from '../../lib/icons.tsx';
import { Button, Chips, ErrorText, Soft, StepButton, Title, color, s, TextInput } from '../../lib/ui.tsx';
import { display, radius, shadow } from '../../lib/theme.ts';
import Sheet from '../../lib/Sheet.tsx';
import CustomItem from '../../lib/CustomItem.tsx';
import AddFromSearch from '../../lib/AddFromSearch.tsx';
import ProductThumb from '../../lib/ProductThumb.tsx';
import { SHOP_TYPES } from '../../lib/categorySuggest.ts';
import QuickAddSheet from '../../lib/QuickAddSheet.tsx';
import { barcodeShown, newFromSearch } from '../../lib/newFromSearch.ts';
import { BarcodePill } from '../../lib/Ticket.tsx';
import { SkeletonRows, Switch } from '../../lib/motion.tsx';
import { allowed } from '../../lib/access.ts';
import { canQuickAdd } from '../../lib/stockCount.ts';
import { scanFeedback } from '../../lib/scanFeedback.ts';
import { looksScanned } from '../../lib/scannerRules.ts';
import { WholesaleHome } from '../../lib/WholesaleHome.tsx';
import { SalonTill } from '../../lib/SalonTill.tsx';
import { PharmacyTill } from '../../lib/PharmacyTill.tsx';
import { ClothingMenu, StyleSheet } from '../../lib/ClothingMenu.tsx';
import type { StyleRow } from '../../lib/clothing.ts';

/* The till. On a phone: search or scan at the top, then the Menu (tap a tile) or the Bill, with the total and Take payment always at the bottom.
   On a tablet: the menu on the left and the bill on the right, so nothing is a screen away. */
const MenuTile = memo(({ item, n, cols, offer, shop, onPick }: { item: Product; n: number; cols: number; offer?: string; shop: boolean; onPick: (p: Product) => void }) => (
  <Pressable
    accessibilityRole="button" accessibilityLabel={`${item.name}, ${rupees(toPaise(item.selling_price))}${offer ? `, offer: ${offer}` : ''}${n ? `, ${qty(n)} on the bill` : ''}`} onPress={() => onPick(item)}
    style={({ pressed }) => [{ flex: 1 / cols, minHeight: 96, padding: 14, borderRadius: radius.card - 2, borderCurve: 'continuous', boxShadow: n ? undefined : shadow.card, borderWidth: n ? 2 : 1, borderColor: n ? color.brand : color.line, backgroundColor: n ? color.tint : item.is_available ? color.card : color.wash, justifyContent: 'space-between' }, pressed && { backgroundColor: color.press }]}
  >
    {n ? <View style={{ position: 'absolute', top: 6, right: 6, minWidth: 26, height: 26, borderRadius: 13, paddingHorizontal: 6, backgroundColor: color.action, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: color.onAction, fontWeight: '600', fontSize: 13 }}>{qty(n)}</Text></View> : null}
    <View style={{ gap: 4 }}>
      {item.image_url ? <Image source={{ uri: logoSrc(item.image_url, API_URL) ?? '' }} accessibilityIgnoresInvertColors style={{ height: 64, borderRadius: 8, backgroundColor: color.wash }} resizeMode="cover" /> : shop ? <ProductThumb name={item.name} category={item.category_name} shop size={40} /> : null}
      {offer ? <Text numberOfLines={1} style={{ alignSelf: 'flex-start', fontSize: 11, fontWeight: '600', color: color.onAction, backgroundColor: color.action, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6, overflow: 'hidden' }}>{offer}</Text> : null}
      <Text numberOfLines={2} style={{ fontSize: 15, fontWeight: '600', color: item.is_available ? color.ink : color.soft, paddingRight: n ? 28 : 0 }}>{pname(item)}</Text>
    </View>
    <Text style={{ color: item.is_available ? color.ink : color.soft, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{item.is_available ? rupees(toPaise(item.selling_price)) : 'Not available'}{item.modifier_group_ids.length ? ' · options' : ''}</Text>
  </Pressable>
));

const POPULAR = '__popular__';
const FAVOURITES = '__favourites__';
const ALL = '__all__';   // the whole menu at once
const OFFERS = '__offers__';
const PAGE = 120;   // tiles / results shown at first; scrolling to the end shows the next page, so every product is reachable

export default function Sell() {
  const session = useSession();
  const scope = useScope();
  const sync = useSyncState();
  const wide = useWide();
  const business = currentBusiness(session);
  const shop = SHOP_TYPES.includes(business?.business_type ?? '');   // category icons on products with no photo
  const gst = gstView(business);
  const outlet = business?.outlets.find((o) => o.branch_id === session.branchId);
  const { cart, kitchen, offers, customer, table } = useSale();
  const [text, setText] = useState('');
  const [results, setResults] = useState<Product[]>([]);
  const [answered, setAnswered] = useState('');   // the search `results` answers; until it matches what is typed, they are still loading
  const [categories, setCategories] = useState<{ name: string; count: number }[]>([]);
  const [category, setCategory] = useState<string>('__first__');
  const [tiles, setTiles] = useState<Product[]>([]);
  const [tilesFor, setTilesFor] = useState('');   // the category `tiles` belongs to; '' before the first answer
  const [view, setView] = useState<'menu' | 'bill'>('menu');
  const [openStyle, setOpenStyle] = useState<StyleRow | null>(null);   // clothing: the style whose size and colour grid is open
  const [note, setNote] = useState('');
  const [holding, setHolding] = useState(false);
  const [otherOpen, setOtherOpen] = useState(false);   // the "Add another item" sheet
  const [making, setMaking] = useState<{ name: string; barcode: string } | null>(null);   // a searched item being added to the products
  const [holdLabel, setHoldLabel] = useState('');
  const [heldCount, setHeldCount] = useState(0);
  const [usage, setUsage] = useState<Usage>({});
  const billRef = useRef<FlatList<Line>>(null);
  const stripRef = useRef<ScrollView>(null);
  const before = useRef<Map<string, number>>(new Map());
  const [flash, setFlash] = useState('');   // the bill line that was just added or changed
  const usageKey = `popular:${session.businessId}:${session.branchId}`;
  const holdKey = useRef(newKey());   // one key for this Hold: a double tap holds the bill once

  useEffect(() => { void kvGet(usageKey).then((r) => setUsage(parseUsage(r))); }, [usageKey]);
  useEffect(() => (scope ? startAutoSync() : undefined), [scope?.key]);   // eslint-disable-line react-hooks/exhaustive-deps

  // the search runs on the phone's own copy, so it works with no signal; products arriving from a sync refresh the lists
  const [resultLimit, setResultLimit] = useState(40);
  useEffect(() => { setResultLimit(40); }, [text]);
  useEffect(() => {
    let alive = true;
    if (!scope || !text.trim()) { setResults([]); return; }
    void scope.catalog.search(text, resultLimit).then((r) => { if (alive) { setResults(r); setAnswered(text); } });
    return () => { alive = false; };
  }, [scope, text, resultLimit, sync.products, sync.syncedAt]);

  useEffect(() => { if (scope) void scope.catalog.categories().then(setCategories); }, [scope, sync.products, sync.syncedAt]);

  // Popular and Offers come from the server (the same as the web till); the last answer is kept for when there is no signal
  const [shelves, setShelves] = useState<Shelves>(noShelves());
  const shelvesKey = `shelves:${session.businessId}:${session.branchId}`;
  useEffect(() => {
    let alive = true;
    void cachedShelves(shelvesKey).then((c) => { if (alive) setShelves((cur) => (cur.popular.length || cur.offers.size ? cur : c)); });
    void loadShelves(shelvesKey).then((fresh) => { if (alive && fresh) setShelves(fresh); });
    return () => { alive = false; };
  }, [shelvesKey, sync.syncedAt]);
  const localHot = popular(usage);
  const hot = shelves.popular.length ? shelves.popular : localHot;   // until the shop has enough sales, what this phone sells most
  const hasPopular = hot.length > 0;
  const hasOffers = shelves.offers.size > 0;
  const offerIds = useMemo(() => [...shelves.offers.keys()], [shelves.offers]);
  const [favs] = useFavourites(session.businessId);
  const chosen = category === '__first__' ? ALL : category;
  const [limit, setLimit] = useState(PAGE);
  useEffect(() => { setLimit(PAGE); }, [chosen]);
  const [more, setMore] = useState(false);   // the last page came back full, so there may be more
  useEffect(() => {
    let alive = true;
    if (!scope || chosen === undefined) { setTiles([]); return; }
    if (chosen === POPULAR || chosen === OFFERS || chosen === FAVOURITES) {
      const ids = chosen === POPULAR ? hot : chosen === OFFERS ? offerIds : favs;
      void Promise.all(ids.map((id) => scope.catalog.byId(id))).then((r) => { if (alive) { setTiles(r.filter((x): x is Product => Boolean(x))); setMore(false); setTilesFor(chosen); } });
      return () => { alive = false; };
    }
    void scope.catalog.search('', limit, chosen === ALL ? undefined : chosen).then((r) => { if (alive) { setTiles(r); setMore(r.length >= limit); setTilesFor(chosen); } });
    return () => { alive = false; };
  }, [scope, chosen, limit, sync.products, sync.syncedAt, chosen === POPULAR ? hot.join(',') : '', chosen === OFFERS ? offerIds.join(',') : '', chosen === FAVOURITES ? favs.join(',') : '']);   // eslint-disable-line react-hooks/exhaustive-deps

  // the server owns the offers: ask what they save on this bill (online only; with no signal the total stays "about")
  useEffect(() => {
    if (!cart.lines.length) return;
    let alive = true;
    const t = setTimeout(() => { previewOffers(api, cart).then((o) => { if (alive) setOffers(o); }).catch(() => { if (alive) setOffers(noOffers()); }); }, 400);
    return () => { alive = false; clearTimeout(t); };
  }, [cart]);

  // how many bills are on hold: the outlet's (on the server) plus any kept on this phone
  const countHeld = () => {
    if (!scope) return;
    void (async () => {
      const local = await scope.held.count();
      const remote = await api.get<HeldRow[]>('/held-bills').then((r) => r.length).catch(() => 0);
      setHeldCount(local + remote);
    })();
  };
  useEffect(countHeld, [scope, cart.lines.length]);   // eslint-disable-line react-hooks/exhaustive-deps

  const hold = async () => {
    if (!scope || !cart.lines.length) return;
    try {
      const where = await holdBill({ api, held: scope.held, bill: toSnapshot(cart, customer, saleStore.get().cuts), label: holdLabel.trim() || null, estimate: estimateOf(cart, gst), key: holdKey.current }); holdKey.current = newKey();
      markDone('first_hold'); setHolding(false); setHoldLabel(''); clearSale();
      setNote(where === 'server' ? 'Bill held. Any till at this outlet can carry on with it.' : 'No internet: the bill is held on this phone only.');
      countHeld();
    } catch (e) { setHolding(false); setNote(e instanceof ApiError ? e.message : 'Could not hold the bill'); }
  };

  const sum = totals(cart, offers.byKey, gst);
  const inBill = useMemo(() => { const m = new Map<number, number>(); for (const l of cart.lines) m.set(l.product.product_id, (m.get(l.product.product_id) ?? 0) + l.quantity); return m; }, [cart]);
  // an item added or changed lights up in the bill for a moment, and the bill scrolls to it, so a tap is always seen
  useEffect(() => {
    const prev = before.current; let changed = ''; let added = false;
    for (const l of cart.lines) { if (prev.get(l.key) !== l.quantity) { changed = l.key; if (!prev.has(l.key)) added = true; } }
    before.current = new Map(cart.lines.map((l) => [l.key, l.quantity]));
    if (!changed) return;
    setFlash(changed);
    if (added) setTimeout(() => { billRef.current?.scrollToEnd({ animated: true }); stripRef.current?.scrollToEnd({ animated: true }); }, 60);
    const timer = setTimeout(() => setFlash(''), 1400);
    return () => clearTimeout(timer);
  }, [cart]);
  const kitchenShop = KITCHEN_TYPES.includes(business?.business_type ?? '');
  const empty = sync.products === 0;

  const pick = (p: Product) => {
    if (!p.is_available) { setNote(`${p.name} is not available at this outlet`); return; }
    setNote(''); setText('');
    const next = trim(bump(usage, p.product_id, Date.now())); setUsage(next); void kvSet(usageKey, JSON.stringify(next));
    if (p.modifier_group_ids?.length) router.push({ pathname: '/options', params: { id: String(p.product_id) } });   // size, milk, sugar... first
    else add(p);
  };

  // a scanner or keyboard that ends with Enter: an exact barcode adds straight away
  const submit = async () => {
    const code = text.trim();
    const hit = await scope?.catalog.findByBarcode(code);
    if (hit) { scanFeedback(); pick(hit); return; }
    // a scanned barcode that is not in the products opens the add box, as the camera scanner does
    if (looksScanned(code) && canQuickAdd((p) => allowed(business, p)) && allowed(business, 'billing')) { scanFeedback(); setText(''); setMaking({ name: '', barcode: code }); return; }
    if (results.length === 1) pick(results[0]);
  };

  const Header = (
    <View style={{ padding: 16, gap: 10 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <View style={{ flex: 1, minWidth: 120 }}>
          <Text numberOfLines={1} style={{ fontWeight: '600', fontSize: 20, letterSpacing: -0.3, color: color.ink }}>{outlet?.name}</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={heldCount > 0 ? `${t('Bills on hold')}: ${heldCount}` : t('Bills on hold')} onPress={() => router.push('/held')}
          style={{ minHeight: 48, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 24, backgroundColor: heldCount > 0 ? color.tint : color.card, borderWidth: 1, borderColor: heldCount > 0 ? color.tintLine : color.line }}>
          <Ionicons name="pause-circle-outline" size={20} color={color.brand} />
          <Text style={{ color: color.brand, fontWeight: '600' }}>{t('Hold')}</Text>
          <View style={{ minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: heldCount > 0 ? color.brand : color.wash }}>
            <Text style={{ color: heldCount > 0 ? color.onAction : color.soft, fontSize: 12, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{heldCount}</Text>
          </View>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/customers', params: { pick: '1' } })}
          style={{ minHeight: 48, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 24, backgroundColor: customer ? color.tint : color.action, borderWidth: 1, borderColor: customer ? color.tintLine : color.action }}>
          <Ionicons name={customer ? 'person-outline' : 'person-add-outline'} size={18} color={customer ? color.brand : color.onAction} />
          <Text style={{ color: customer ? color.brand : color.onAction, fontWeight: '600' }}>{customer ? customer.name : t('Add customer')}</Text>
        </Pressable>
      </View>
      <SyncBadge />
      <Hint id="sell" />
      {sync.stopped === 'offline' || sync.pending > 0 ? <Hint id="offline" /> : null}
      {table ? (
        <View style={[s.card, { gap: 8 }]}>
          <Text style={{ color: color.ink, fontWeight: '600' }}>{t('Table {name}', { name: table.name.replace(/^table\s*/i, '') })}</Text>
          <Soft>{t('No internet, so no kitchen ticket can be sent. Tell the kitchen yourself. This table is billed here and kept on the phone to send later.')}</Soft>
          <Button title="Not a table bill" kind="quiet" onPress={() => setTable(null)} />
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TextInput style={[s.input, { flex: 1 }]} value={text} onChangeText={setText} onSubmitEditing={submit} placeholder={kitchenShop ? 'Search for an item' : 'Search or scan a barcode'} returnKeyType="search" autoCorrect={false} accessibilityLabel="Search products" />
        {kitchenShop ? null : <Button title="Scan" kind="quiet" onPress={() => router.push('/scan')} />}
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={t('+ Add another item')} onPress={() => setOtherOpen(true)} style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' }}>
        <Ionicons name="add" size={20} color={color.brand} />
        <Text style={{ color: color.brand, fontWeight: '600' }}>{t('+ Add another item').replace(/^\+\s*/, '')}</Text>
      </Pressable>
      {empty && sync.busy ? <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><ActivityIndicator /><Soft>Getting the products… {sync.progress}</Soft></View> : null}
      {empty && !sync.busy ? <Soft>No products on this phone yet. Connect once so they can be downloaded.</Soft> : null}
      {empty && !sync.busy ? <Button title="Download now" kind="quiet" onPress={() => { void syncAll(); }} /> : null}
      <ErrorText>{sync.error}</ErrorText>
      <ErrorText>{note}</ErrorText>
    </View>
  );

  const canAdd = canQuickAdd((p) => allowed(business, p)) && allowed(business, 'billing');
  const SearchResults = (
    <FlatList
      style={{ flex: 1 }} keyboardShouldPersistTaps="handled" data={results} keyExtractor={(p) => String(p.product_id)}
      onEndReachedThreshold={0.5} onEndReached={() => { if (results.length >= resultLimit) setResultLimit((n) => n + 40); }}
      ListEmptyComponent={answered !== text ? <SkeletonRows rows={5} /> : <Soft style={{ padding: 16 }}>{empty ? 'No products yet.' : 'No product matches.'}</Soft>}
      ListFooterComponent={canAdd && answered === text ? <AddFromSearch typed={newFromSearch(text, results)} onPress={setMaking} /> : null}
      renderItem={({ item }) => {
        const bar = barcodeShown(item.barcodes, text);
        return (
        <Pressable accessibilityRole="button" accessibilityLabel={`${item.name}, ${rupees(toPaise(item.selling_price))}`} onPress={() => pick(item)} style={{ minHeight: 56, paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: 1, borderColor: color.line, backgroundColor: inBill.get(item.product_id) ? color.tint : color.card, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View style={{ marginRight: 12 }}><ProductThumb name={item.name} category={item.category_name} image={item.image_url} shop={shop} /></View>
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text style={{ fontSize: 16, color: color.ink }}>{pname(item)}{inBill.get(item.product_id) ? `  ·  ${qty(inBill.get(item.product_id) ?? 0)} on the bill` : ''}</Text>
            <Soft>{item.track_inventory ? `about ${qty(item.current_stock ?? 0)} in stock` : item.category_name || ' '}</Soft>
            {bar ? <BarcodePill code={bar.code} tone={bar.found ? 'solid' : 'tint'} style={{ marginTop: 4 }} /> : null}
          </View>
          <Text style={{ fontSize: 16, fontWeight: '600', color: color.ink }}>{rupees(toPaise(item.selling_price))}</Text>
        </Pressable>
        );
      }}
    />
  );

  const cols = wide ? 3 : 2;
  const pickRef = useRef(pick); pickRef.current = pick;
  const onPick = useCallback((p: Product) => pickRef.current(p), []);
  const renderTile = useCallback(({ item }: { item: Product }) => <MenuTile item={item} n={inBill.get(item.product_id) ?? 0} cols={cols} offer={shelves.offers.get(item.product_id)} shop={shop} onPick={onPick} />, [inBill, cols, onPick, shelves.offers, shop]);
  const CategoryMenu = (
    <View style={{ flex: 1 }}>
      {categories.length > 1 || hasPopular || hasOffers || favs.length ? (
        <Chips items={[{ id: ALL, label: 'All' }, ...(favs.length ? [{ id: FAVOURITES, label: 'Favourites' }] : []), ...(hasOffers ? [{ id: OFFERS, label: `Offers (${offerIds.length})` }] : []), ...(hasPopular ? [{ id: POPULAR, label: 'Popular' }] : []), ...categories.map((c) => ({ id: c.name, label: c.name || 'Other' }))]} value={chosen ?? ''} onChange={setCategory} />
      ) : null}
      <FlatList keyboardShouldPersistTaps="handled"
        key={cols} numColumns={cols} data={tiles} keyExtractor={(p) => String(p.product_id)} initialNumToRender={16} maxToRenderPerBatch={12} windowSize={7} removeClippedSubviews={Platform.OS === 'android'}
        onEndReachedThreshold={0.6} onEndReached={() => { if (more) setLimit((n) => n + PAGE); }}
        contentContainerStyle={{ padding: 8 }} columnWrapperStyle={{ gap: 8 }} ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
        ListEmptyComponent={tilesFor !== chosen ? <SkeletonRows rows={5} /> : <Soft style={{ padding: 16 }}>{empty ? '' : 'Nothing in this category.'}</Soft>}
        renderItem={renderTile} extraData={[inBill, shelves.offers]}
      />
    </View>
  );

  const clothing = business?.business_type === 'CLOTHING';
  const Menu = clothing ? <View style={{ flex: 1 }}><ClothingMenu cols={cols} search={text} inBill={inBill} onOpen={setOpenStyle} fallback={CategoryMenu} /></View> : CategoryMenu;

  const Bill = (
    <FlatList keyboardShouldPersistTaps="handled"
      ref={billRef} style={{ flex: 1 }} data={cart.lines} keyExtractor={(l) => l.key} extraData={flash}
      ListEmptyComponent={<View style={{ padding: 24, gap: 8, alignItems: 'center' }}><Text style={{ fontSize: 17, fontWeight: '600', color: color.ink }}>{t('This bill is empty')}</Text><Soft style={{ textAlign: 'center' }}>{t('Tap an item on the Menu, search above, or tap Scan to read a barcode.')}</Soft><Button title="Back to the menu" kind="quiet" onPress={() => setView('menu')} /></View>}
      renderItem={({ item: l }) => (
        <View style={{ paddingHorizontal: 16, paddingVertical: 8, borderTopWidth: 1, borderColor: color.line, backgroundColor: l.key === flash ? color.press : color.card, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 16, color: color.ink, fontWeight: l.key === flash ? '600' : '400' }}>{lineName(l)}</Text>
            <Soft>{rupees(linePricePaise(l))} each</Soft>
          </View>
          <Text style={{ minWidth: 64, textAlign: 'right', fontSize: 15, fontWeight: '600', color: color.ink, fontVariant: ['tabular-nums'] }}>{rupees(Math.round(linePricePaise(l) * l.quantity))}</Text>
          <StepButton kind="remove" label={`One less ${l.product.name}`} onPress={() => setQty(l.key, l.quantity - 1)} />
          <Text style={{ minWidth: 28, textAlign: 'center', fontSize: 16, fontWeight: '600' }}>{qty(l.quantity)}</Text>
          <StepButton kind="add" label={`One more ${l.product.name}`} onPress={() => setQty(l.key, l.quantity + 1)} />
        </View>
      )}
    />
  );

  // under the menu when the bill is not beside it: every item on the bill, the one just added lit, so a tap is always seen. Tap it to open the bill.
  const Strip = cart.lines.length ? (
    <View accessibilityLabel="On the bill" style={{ borderTopWidth: 1, borderColor: color.line, backgroundColor: color.wash }}>
      <ScrollView ref={stripRef} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, padding: 8 }}>
        {cart.lines.map((l) => (
          <Pressable key={l.key} accessibilityRole="button" accessibilityLabel={`${qty(l.quantity)} ${lineName(l)} on the bill. Open the bill`} onPress={() => setView('bill')}
            style={{ minHeight: 48, paddingHorizontal: 12, justifyContent: 'center', borderRadius: 24, borderWidth: l.key === flash ? 2 : 1, borderColor: l.key === flash ? color.brand : color.line, backgroundColor: l.key === flash ? color.press : color.card }}>
            <Text style={{ color: color.ink, fontWeight: l.key === flash ? '600' : '600' }}>{qty(l.quantity)}× {lineName(l)}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  ) : null;

  const Footer = (
    <View style={{ padding: 16, gap: 10, backgroundColor: color.card, borderTopWidth: 1, borderColor: color.line, borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card, borderCurve: 'continuous', boxShadow: '0 -6px 24px rgba(17, 23, 47, 0.06)' }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Soft>{gst.on ? t(sum.itemCount === 1 ? '{n} item · GST {gst}' : '{n} items · GST {gst}', { n: qty(sum.itemCount), gst: rupees(sum.taxPaise) }) : t(sum.itemCount === 1 ? '{n} item' : '{n} items', { n: qty(sum.itemCount) })}</Soft>
        <Text accessibilityLabel={`About ${rupees(sum.totalPaise)}`} style={{ fontSize: 28, fontFamily: display.bold, letterSpacing: -0.6, color: color.ink, fontVariant: ['tabular-nums'] }}>≈ {rupees(sum.totalPaise)}</Text>
      </View>
      {offers.savingPaise > 0 ? <Text style={{ color: color.ok, fontWeight: '600' }}>{t('Offer')}: −{rupees(offers.savingPaise)} · {offers.names.join(', ')}</Text> : null}
      {kitchenShop ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 }}>
          <Text style={{ color: color.ink }}>{t('Send to the kitchen / barista')}</Text>
          <Switch value={kitchen} onValueChange={(v) => { setKitchen(v); }} accessibilityLabel="Send to the kitchen" />
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button title="Hold bill" kind="quiet" onPress={() => setHolding(true)} disabled={!cart.lines.length} why="Add an item first" />
        <Button title="Clear bill" kind="quiet" onPress={() => { if (cart.lines.length > 2) Alert.alert(t('Clear this bill?'), t('All {n} items will be removed.', { n: cart.lines.length }), [{ text: t('Keep the bill'), style: 'cancel' }, { text: t('Clear bill'), style: 'destructive', onPress: clearSale }]); else clearSale(); }} disabled={!cart.lines.length && !customer} why="Nothing to clear" />
        <Button title={cart.lines.length ? `${t('Take payment')} · ${rupees(sum.totalPaise)}` : 'Take payment'} onPress={() => router.push('/pay')} disabled={!cart.lines.length} why="Add an item first" style={{ flex: 1, minHeight: 56 }} />
      </View>
      {customer ? <Pressable accessibilityRole="button" onPress={() => setCustomer(null)} style={{ minHeight: 48, justifyContent: 'center' }}><Text style={{ color: color.soft, textAlign: 'center' }}>{t('Customer: {name}. Tap to remove.', { name: customer.name })}</Text></Pressable> : null}
    </View>
  );

  const HoldDialog = (
    <>
    {making ? <QuickAddSheet start={making} gstOn={business?.gst_enabled === true} onClose={() => setMaking(null)} onAdded={(message) => { setMaking(null); setText(''); setNote(message); }} /> : null}
    <CustomItem open={otherOpen} businessType={business?.business_type ?? ''} gstOn={business?.gst_enabled === true} onAdd={(name, paise, quantity, rate) => { addCustomItem(name, paise, quantity, rate); setView('bill'); }} onClose={() => setOtherOpen(false)} />
    {holding ? (
      <Sheet title={t('Hold this bill')} onClose={() => setHolding(false)} footer={<Button title="Hold" onPress={() => { void hold(); }} />}>
          <Soft>Give it a name to find it later, like a person or a table.</Soft>
          <TextInput style={s.input} value={holdLabel} onChangeText={setHoldLabel} placeholder="For example: Ravi" accessibilityLabel="Name for the held bill" autoFocus onSubmitEditing={() => { void hold(); }} />
      </Sheet>
    ) : null}
    </>
  );

  if (business?.business_type === 'SALON') return <SalonTill />;
  if (business?.business_type === 'PHARMACY') return <PharmacyTill />;

  if (isWholesale(business)) return <WholesaleHome />;

  if (wide) {
    return (
      <SafeAreaView style={s.screen} edges={['top', 'right', 'bottom']}>
        {Header}
        {HoldDialog}
      {openStyle ? <StyleSheet style={openStyle} inBill={inBill} onAdd={(p) => { add(p); }} onClose={() => setOpenStyle(null)} /> : null}
        <View style={{ flex: 1, flexDirection: 'row', borderTopWidth: 1, borderColor: color.line }}>
          <View style={{ flex: 3 }}>{text.trim() ? SearchResults : Menu}</View>
          <View style={{ flex: 2, borderLeftWidth: 1, borderColor: color.line }}>
            <Text style={{ padding: 12, fontWeight: '600', color: color.ink }}>Bill{cart.lines.length ? ` · ${cart.lines.length} lines` : ''}</Text>
            {Bill}
            {Footer}
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={s.screen} edges={['top']}>
      {Header}
      {HoldDialog}
      {openStyle ? <StyleSheet style={openStyle} inBill={inBill} onAdd={(p) => { add(p); }} onClose={() => setOpenStyle(null)} /> : null}
      {text.trim() ? SearchResults : (
        <>
          <Chips items={[{ id: 'menu', label: t('Menu') }, { id: 'bill', label: `${t('Bill')} (${qty(sum.itemCount)})` }]} value={view} onChange={setView} />
          {view === 'menu' ? Menu : Bill}
        </>
      )}
      {view === 'menu' || text.trim() ? Strip : null}
      {Footer}
    </SafeAreaView>
  );
}

