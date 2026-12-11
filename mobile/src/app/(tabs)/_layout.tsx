import { Pressable, Text, View, type ColorValue } from 'react-native';
import { Tabs, router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '../../lib/icons.tsx';
import { useWide } from '../../lib/responsive.tsx';
import { useSyncState } from '../../lib/sync.ts';
import { currentBusiness, useSession } from '../../lib/session.ts';
import { allowed, hasFeature } from '../../lib/access.ts';
import { KITCHEN_TYPES } from '../../lib/cart.ts';
import { GYM_TYPES } from '../../lib/gym.ts';
import { workshopOn } from '../../lib/workshopExtras.ts';
import { Rail, type RailProps } from '../../lib/Rail.tsx';
import { hasScanBar } from '../../lib/scanBar.ts';
import { color } from '../../lib/ui.tsx';
import { t } from '../../lib/i18n.ts';

type IconName = React.ComponentProps<typeof Ionicons>['name'];
const tab = (title: string, icon: IconName, iconOn: IconName) => ({
  title: t(title),
  tabBarIcon: ({ focused, color: c, size }: { focused: boolean; color: ColorValue; size: number }) => <Ionicons name={focused ? iconOn : icon} size={size} color={c} />
});

/* The big Scan button (middle of a shop's bar on a phone, in the side menu on a tablet): one tap opens the camera, and Done lands on the bill. */
const openScan = () => router.push({ pathname: '/scan', params: { then: 'sell' } });
const ScanButton = () => (
  <Pressable accessibilityRole="button" accessibilityLabel={t('Scan')} onPress={openScan} style={({ pressed }) => ({ flex: 1, alignItems: 'center', gap: 2, opacity: pressed ? 0.75 : 1 })}>
    <View style={{ width: 58, height: 58, marginTop: -24, borderRadius: 29, alignItems: 'center', justifyContent: 'center', backgroundColor: color.action, borderWidth: 4, borderColor: color.card, boxShadow: '0 6px 16px rgba(17, 23, 47, 0.22)' }}>
      <Ionicons name="scan-outline" size={26} color={color.onAction} />
    </View>
    <Text style={{ fontSize: 11.5, fontWeight: '600', color: color.brand }}>{t('Scan')}</Text>
  </Pressable>
);

/* The main places, always one tap away: a bar along the bottom on a phone, a rail down the left on a tablet or a phone turned sideways. */
export default function TabsLayout() {
  const wide = useWide();
  const bottom = useSafeAreaInsets().bottom + 12;   // room under the bar's labels, above the phone's own gesture line or buttons
  const sync = useSyncState();
  const waiting = sync.pending + sync.failed;
  // a restaurant or café works by the table: it gets a Tables tab, and Products moves into More to keep the bar to five
  const business = currentBusiness(useSession());
  const food = KITCHEN_TYPES.includes(business?.business_type ?? '');
  const diningRoom = business?.business_type !== 'CLOUD_KITCHEN';   // a cloud kitchen has no tables: the same tab holds its takeaway and delivery orders
  // a gym works from its members, a dashboard, reports and its own set-up: four places, and nothing for tills, tables or stock
  const gym = GYM_TYPES.includes(business?.business_type ?? '');
  // only the places this person may use: someone who cannot make bills does not get Sell, Tables or Bills
  const noSell = gym || !allowed(business, 'billing', 'sales_orders', 'fulfilment', 'field_sales', 'collections', 'appointments', 'dispensing', 'vehicles');
  // a salon works from its appointments and clients: both get a place in the sidebar; the phone's bar holds five, so there Clients stays in More and Products makes room
  const salon = business?.business_type === 'SALON';
  // a garage (a parts shop in mechanic mode) works from its job cards: they get a place on the bar next to Home, and Products moves into More to keep the bar to five
  const garage = (business?.business_type === 'MECHANIC' || (business?.business_type === 'AUTO_PARTS' && workshopOn(business))) && allowed(business, 'billing');
  // a mechanic garage bills from its job cards and keeps its money on the bar: no counter till, no product list
  const mechanic = business?.business_type === 'MECHANIC';
  const gymOnly = ['home', 'jobs', 'money', 'sell', 'tables', 'appointments', 'salon-clients', 'sales', 'products', 'more'];
  // a shop on the standard till, on a phone held upright: Scan sits in the middle (Home, Sell, Scan, Bills, More) and Products moves into More
  // on a tablet or a phone on its side the side menu has room for both: Scan above More, and Products stays
  const scans = !noSell && hasScanBar(business);
  const scanBar = !wide && scans;
  const hidden = gym ? [...gymOnly, 'scanner'] : [
    ...(scanBar ? ['products'] : ['scanner']),
    'members', 'dashboard', 'gymreports', 'gymhub',
    ...(garage ? [] : ['jobs']),   // the side rail reads this list, not each tab's href: without it a café on a tablet saw Jobs
    ...(mechanic ? ['sell'] : []), ...(mechanic && allowed(business, 'payments', 'expenses') ? [] : ['money']),
    ...(food || garage ? ['products'] : []), ...(food && hasFeature(business, 'tables') ? [] : ['tables']), ...(noSell ? ['sell', 'tables', 'sales'] : []), ...(!allowed(business, 'products', 'inventory') ? ['products'] : []),
    ...(salon && allowed(business, 'appointments') && hasFeature(business, 'salon_appointments') ? [] : ['appointments']), ...(salon ? [] : ['salon-clients']),
    ...(salon && !wide ? ['products', 'salon-clients'] : [])
  ];
  return (
    <Tabs
      tabBar={wide ? (p) => <Rail {...(p as unknown as Omit<RailProps, 'hidden' | 'onScan'>)} hidden={hidden} onScan={scans ? openScan : undefined} /> : undefined}
      screenOptions={{
        headerShown: false,
        animation: 'none',   // the main places are peers, visited all day: switching is instant, never a transition
        tabBarPosition: wide ? 'left' : 'bottom',
        tabBarActiveTintColor: color.brand,
        tabBarInactiveTintColor: color.soft,
        tabBarLabelStyle: { fontSize: 11.5, fontWeight: '600' },
        tabBarStyle: { backgroundColor: color.card, borderTopWidth: 1, borderColor: color.line, boxShadow: '0 -4px 20px rgba(17, 23, 47, 0.05)', ...(wide ? {} : { height: 58 + bottom, paddingBottom: bottom, paddingTop: 6 }) }
      }}
    >
      <Tabs.Screen name="home" options={{ ...tab('Home', 'home-outline', 'home'), href: gym ? null : undefined }} />
      <Tabs.Screen name="members" options={{ ...tab('Members', 'people-outline', 'people-outline'), href: gym ? undefined : null }} />
      <Tabs.Screen name="dashboard" options={{ ...tab('Dashboard', 'grid-outline', 'grid'), href: gym ? undefined : null }} />
      <Tabs.Screen name="gymreports" options={{ ...tab('Reports', 'stats-chart-outline', 'stats-chart-outline'), href: gym ? undefined : null }} />
      <Tabs.Screen name="gymhub" options={{ ...tab('Gym', 'barbell-outline', 'barbell-outline'), href: gym ? undefined : null }} />
      <Tabs.Screen name="jobs" options={{ ...tab('Jobs', 'build-outline', 'build'), href: garage ? undefined : null }} />
      <Tabs.Screen name="money" options={{ ...tab('Money', 'wallet-outline', 'wallet'), href: hidden.includes('money') ? null : undefined }} />
      <Tabs.Screen name="sell" options={{ ...tab('Sell', 'cart-outline', 'cart'), href: noSell || mechanic ? null : undefined }} />
      <Tabs.Screen name="tables" options={{ ...tab(diningRoom ? 'Tables' : 'Orders', 'grid-outline', 'grid'), href: hidden.includes('tables') ? null : undefined }} />
      <Tabs.Screen name="appointments" options={{ ...tab('Appointments', 'calendar-outline', 'calendar'), tabBarLabelStyle: { fontSize: 11, fontWeight: '600' }, href: hidden.includes('appointments') ? null : undefined }} />
      <Tabs.Screen name="salon-clients" options={{ ...tab('Clients', 'heart-outline', 'heart'), href: hidden.includes('salon-clients') ? null : undefined }} />
      <Tabs.Screen name="scanner" options={scanBar ? { tabBarButton: () => <ScanButton /> } : { href: null }} />
      <Tabs.Screen name="sales" options={{ ...tab('Bills', 'receipt-outline', 'receipt'), tabBarBadge: waiting > 0 ? waiting : undefined, href: noSell ? null : undefined }} />
      <Tabs.Screen name="products" options={{ ...tab('Products', 'cube-outline', 'cube'), href: hidden.includes('products') ? null : undefined }} />
      <Tabs.Screen name="more" options={{ ...tab('More', 'menu-outline', 'menu'), href: gym ? null : undefined }} />
    </Tabs>
  );
}
