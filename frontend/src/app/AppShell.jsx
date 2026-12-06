/*
 * The authenticated shell: sidebar, top bar, trial banner, and the outlet.
 *
 * Also the gate. Everything under /app renders inside this, so "are you signed
 * in?" is answered once here rather than in every screen — a check repeated
 * per-page is a check that eventually gets missed on one.
 *
 * Layout (design.md §21–25): a sidebar grouped by what people do (sell, run
 * the floor, stock, customers, the business, the team), which can shrink to
 * icons on a desktop and is a drawer on a phone; a top bar with the business
 * and outlet, "Go to…" (Ctrl K), notifications and the person's menu.
 */
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { navKey } from '../i18n/navKey.js';
import { applyTheme, clearTheme, setDisplay } from '../lib/display.js';
import LanguageSelect from '../i18n/LanguageSelect.jsx';
import { Link, NavLink, Navigate, Outlet, useLocation } from 'react-router-dom';
import {
  ArrowLeftRight, BadgePercent, Tag, Boxes, CalendarClock, CalendarDays, ChartColumn, ChartLine, ChefHat, ChevronDown, ClipboardList, FileText, Gift,
  History, Landmark, LayoutDashboard, LayoutGrid, Lock, ToggleRight, LogOut, Barcode, Menu, MessageSquare, Package, PackagePlus, PanelLeftClose, PanelLeftOpen,
  Plug, Receipt, ReceiptText, Search, Settings, Shield, ShieldAlert, ShoppingCart, SlidersHorizontal, Sparkles, Star, Store,
  Scissors, TrendingUp, Truck, UserRound, Users, Wallet, X, Warehouse, PackageCheck, Undo2, HandCoins, ChartBar, ShoppingBag, Tags,
  Factory, MapPinned, Target, Percent, Container, Smartphone, Ellipsis, Compass, BedDouble, Moon, DoorOpen, UsersRound, CalendarCheck, Dumbbell, Gamepad2, Timer, Trophy, Sun, Wrench, BookOpen, Shirt, LifeBuoy,
  PhoneCall
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { Avatar, Button, EmptyState, Logo, PageLoader, useToast } from '../components/ui.jsx';
import { setPrintErrorHandler } from '../lib/printing.js';
import { ErrorBoundary } from '../components/ErrorBoundary.jsx';
import NotificationBell from '../components/NotificationBell.jsx';
import { InstallButton, OfflineStatus } from '../components/OfflineStatus.jsx';
import CommandPalette from '../components/CommandPalette.jsx';
import GuideHelper from '../components/GuideHelper.jsx';
import IncomingDeliveryAlert from '../components/IncomingDeliveryAlert.jsx';
import KitchenPrintWarning from '../components/KitchenPrintWarning.jsx';
import ConfirmContact from '../components/ConfirmContact.jsx';
import { AUTO_PARTS_TYPES, CLOTHING_TYPES, GAMING_TYPES, GYM_TYPES, PHARMACY_TYPES, RESTAURANT_TYPES, PLATFORMS_ON, RETAIL_TYPES, WHOLESALE_TYPES } from '../lib/business.js';
import { useMode } from './books/mode.js';
import { ScreenLockGate } from './ScreenLock.jsx';
import { PinOffer } from './PinLogin.jsx';

/*
 * The sidebar, grouped by the job rather than listed alphabetically: that
 * grouping is what makes a long product easy for a non-technical owner.
 *
 * `types` restricts an item to certain business types (a salon has no use
 * for a kitchen screen), `roles` to certain roles, `multiOutlet` to
 * businesses with more than one outlet. Absent means "everyone". `more` keeps
 * an item out of the main list and under "More" (the daily screens stay short).
 */
/* A cloud kitchen has no dine-in seating — it cooks for delivery/takeaway only — so Tables and
   Reservations are the two RESTAURANT_TYPES screens it doesn't need, unlike Kitchen/Orders/Modifiers/
   Integrations which every restaurant-family type (including it) still does. */
const DINE_IN_TYPES = RESTAURANT_TYPES.filter((t) => t !== 'CLOUD_KITCHEN');

const SALON = ['SALON'];
const GYM = GYM_TYPES;
const GAMING = GAMING_TYPES;
const PARTS = AUTO_PARTS_TYPES;
const CLOTHING = CLOTHING_TYPES;
const WHOLESALE = WHOLESALE_TYPES;
const PHARMACY = PHARMACY_TYPES;
const RETAIL = RETAIL_TYPES;

/* The header's business/outlet pickers: a native select dressed to match the search box (room for an icon on the
   left and our chevron on the right). */
const PICKER = 'h-9 pointer-coarse:h-11 pointer-coarse:text-base w-full cursor-pointer appearance-none truncate rounded-lg border border-line bg-surface-2 pl-8 pr-8 text-small '
  + 'transition-colors duration-(--duration-fast) hover:border-line-strong hover:bg-surface focus:border-brand-500 focus:bg-surface focus:outline-none focus:ring-3 focus:ring-brand-500/15 pointer-coarse:h-11';
const initials = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
/* the generic stock, buying and customer screens give way to the wholesale ones for a wholesaler */
const NOT_SALON_OR_WHOLESALE = [...SALON, ...WHOLESALE];

const NAV_GROUPS = [
  {
    label: null,
    items: [{ to: '/app', label: 'Dashboard', icon: LayoutDashboard, end: true }]
  },
  {
    label: 'Sell',
    items: [
      { to: '/app/billing', label: 'Billing', icon: ReceiptText, end: true, permission: 'billing', notTypes: [...SALON, ...PHARMACY] },
      { to: '/app/returns', label: 'Returns', icon: Undo2, types: RETAIL, permission: 'refunds' },
      { to: '/app/billing/invoices', label: 'Invoices', icon: FileText, permission: 'billing', more: true },
      { to: '/app/orders', label: 'Orders', icon: ClipboardList, types: RESTAURANT_TYPES, anyPermission: ['billing', 'kitchen'] },
      // sales orders and deliveries are for every kind of business; a wholesaler finds them in the Wholesale group below
      { to: '/app/wholesale/orders', label: 'Sales orders', icon: ClipboardList, notTypes: WHOLESALE, permission: 'sales_orders', feature: 'wholesale_orders' },
      { to: '/app/wholesale/fulfilment', label: 'Deliveries', icon: PackageCheck, notTypes: WHOLESALE, permission: 'fulfilment', feature: 'wholesale_fulfilment' },
      { to: '/app/payments', label: 'Payments', icon: Wallet, permission: 'payments', more: true }
    ]
  },
  {
    label: 'Wholesale',
    items: [
      { to: '/app/wholesale/orders', label: 'Sales orders', icon: ClipboardList, types: WHOLESALE, permission: 'sales_orders', feature: 'wholesale_orders' },
      { to: '/app/wholesale/fulfilment', label: 'Warehouse & delivery', icon: PackageCheck, types: WHOLESALE, permission: 'fulfilment', feature: 'wholesale_fulfilment' },
      { to: '/app/wholesale/customers', label: 'Customers', icon: UserRound, types: WHOLESALE, anyPermission: ['customers', 'sales_orders', 'payments'] },
      { to: '/app/wholesale/products', label: 'Products & pricing', icon: Tags, types: WHOLESALE, anyPermission: ['products', 'pricing', 'sales_orders', 'purchases', 'inventory'] },
      { to: '/app/wholesale/inventory', label: 'Inventory', icon: Warehouse, types: WHOLESALE, anyPermission: ['inventory', 'fulfilment', 'purchases', 'sales_orders'] },
      { to: '/app/wholesale/purchasing', label: 'Purchasing', icon: ShoppingBag, types: WHOLESALE, anyPermission: ['purchases', 'payments'] },
      { to: '/app/wholesale/suppliers', label: 'Suppliers', icon: Truck, types: WHOLESALE, anyPermission: ['suppliers', 'purchases'] },
      { to: '/app/wholesale/money', label: 'Receivables & payables', icon: HandCoins, types: WHOLESALE, anyPermission: ['payments', 'reports'] },
      { to: '/app/wholesale/returns', label: 'Returns', icon: Undo2, types: WHOLESALE, anyPermission: ['refunds', 'inventory', 'purchases'] }
    ]
  },
  {
    label: 'Distributor',
    items: [
      { to: '/app/distributor/field', label: 'Field sales', icon: Smartphone, types: WHOLESALE, distributor: true, permission: 'field_sales' },
      { to: '/app/distributor/principals', label: 'Principals & brands', icon: Factory, types: WHOLESALE, distributor: true, anyPermission: ['principals', 'products', 'purchases', 'reports'] },
      { to: '/app/distributor/territories', label: 'Territories & beats', icon: MapPinned, types: WHOLESALE, distributor: true, anyPermission: ['territories', 'field_sales', 'reports'] },
      { to: '/app/distributor/team', label: 'Sales team & targets', icon: Target, types: WHOLESALE, distributor: true, anyPermission: ['targets', 'territories', 'reports', 'field_sales'] },
      { to: '/app/distributor/schemes', label: 'Schemes', icon: Percent, types: WHOLESALE, distributor: true, anyPermission: ['schemes', 'sales_orders', 'field_sales', 'reports'] },
      { to: '/app/distributor/vehicles', label: 'Vehicle stock', icon: Container, types: WHOLESALE, distributor: true, anyPermission: ['vehicles', 'field_sales', 'reports'] }
    ]
  },
  {
    label: 'Salon',
    items: [
      { to: '/app/salon/appointments', label: 'Appointments', icon: CalendarDays, types: SALON, permission: 'appointments', feature: 'salon_appointments' },
      { to: '/app/salon/pos', label: 'Billing', icon: ReceiptText, types: SALON, permission: 'billing' },
      { to: '/app/salon/clients', label: 'Clients', icon: UserRound, types: SALON, anyPermission: ['customers', 'billing', 'appointments'] },
      { to: '/app/salon/services', label: 'Services', icon: Scissors, types: SALON, permission: 'products' },
      { to: '/app/salon/memberships', label: 'Memberships & offers', icon: BadgePercent, types: SALON, permission: 'products' },
      { to: '/app/salon/team', label: 'Team & commission', icon: Users, types: SALON, anyPermission: ['staff_commission', 'appointments'] },
      { to: '/app/salon/stock', label: 'Stock & alerts', icon: Boxes, types: SALON, anyPermission: ['inventory', 'reports'] }
    ]
  },
  {
    label: 'Clothing',
    items: [
      { to: '/app/clothing', label: 'Styles and sizes', icon: Shirt, end: true, types: CLOTHING, anyPermission: ['billing', 'products', 'inventory'], feature: 'cl_catalog' },
      { to: '/app/clothing/insights', label: 'Clothing insights', icon: ChartColumn, end: true, types: CLOTHING, anyPermission: ['reports', 'inventory', 'products'], feature: 'cl_catalog' }
    ]
  },
  {
    label: 'Spare parts',
    items: [
      { to: '/app/parts', label: 'Overview', icon: LayoutDashboard, end: true, types: PARTS, anyPermission: ['reports', 'inventory', 'warehouse', 'valuation', 'grn'], feature: 'ap_catalog' },
      { to: '/app/parts/catalogue', label: 'Parts', icon: Package, types: PARTS, anyPermission: ['billing', 'parts_catalog', 'warehouse', 'grn', 'stock_count', 'inventory'], feature: 'ap_catalog' },
      { to: '/app/parts/vehicles', label: 'Vehicles', icon: Truck, types: PARTS, anyPermission: ['billing', 'parts_catalog', 'warehouse'], feature: 'ap_catalog' },
      { to: '/app/parts/warehouse', label: 'Racks and bins', icon: Warehouse, types: PARTS, anyPermission: ['warehouse', 'grn', 'stock_count'], feature: 'ap_racks' },
      { to: '/app/parts/receive', label: 'Receive parts', icon: PackageCheck, types: PARTS, anyPermission: ['grn', 'purchases'], feature: 'ap_grn' },
      { to: '/app/parts/jobs', label: 'Job cards', icon: Wrench, types: PARTS, anyPermission: ['billing'], feature: 'ap_jobcards' },
      { to: '/app/parts/staff', label: 'Staff', icon: Users, types: PARTS, anyPermission: ['hr', 'payroll'], feature: 'ap_staff' },
      { to: '/app/parts/trade', label: 'Trade and accounts', icon: HandCoins, types: PARTS, anyPermission: ['billing', 'price_change', 'returns_process'], feature: 'ap_catalog' },
      { to: '/app/parts/reports', label: 'Parts reports', icon: ChartBar, types: PARTS, anyPermission: ['reports', 'valuation', 'inventory'], feature: 'ap_intelligence' }
    ]
  },
  {
    label: 'Gaming',
    items: [
      { to: '/app/gaming', label: 'Board', icon: Gamepad2, end: true, types: GAMING, anyPermission: ['gaming_desk', 'gaming_setup'], feature: 'gaming_stations' },
      { to: '/app/gaming/sessions', label: 'Sessions', icon: Timer, types: GAMING, anyPermission: ['gaming_desk', 'gaming_setup'], feature: 'gaming_stations' },
      { to: '/app/gaming/bookings', label: 'Bookings', icon: CalendarDays, types: GAMING, anyPermission: ['gaming_desk', 'gaming_setup'], feature: 'gaming_bookings' },
      { to: '/app/gaming/players', label: 'Players and wallet', icon: UsersRound, types: GAMING, anyPermission: ['gaming_desk', 'gaming_setup'], feature: 'gaming_stations' },
      { to: '/app/gaming/tournaments', label: 'Tournaments', icon: Trophy, types: GAMING, anyPermission: ['gaming_desk', 'gaming_setup'], feature: 'gaming_tournaments' },
      { to: '/app/gaming/reports', label: 'Gaming reports', icon: ChartBar, types: GAMING, anyPermission: ['gaming_setup', 'reports'], feature: 'gaming_stations' },
      { to: '/app/gaming/setup', label: 'Stations and rates', icon: Tag, types: GAMING, permission: 'gaming_setup', feature: 'gaming_stations' }
    ]
  },
  {
    label: 'Gym',
    items: [
      { to: '/app/gym/reception', label: 'Front desk', icon: DoorOpen, types: GYM, permission: 'gym_desk', feature: 'gym_access' },
      { to: '/app/gym/members', label: 'Members', icon: UsersRound, types: GYM, anyPermission: ['gym_desk', 'gym_members', 'gym_setup', 'gym_trainer'] },
      { to: '/app/gym/enquiries', label: 'Enquiries', icon: PhoneCall, types: GYM, anyPermission: ['gym_desk', 'gym_members', 'gym_setup'], feature: 'gym_enquiries' },
      { to: '/app/gym/plans', label: 'Memberships', icon: Tag, types: GYM, anyPermission: ['gym_desk', 'gym_setup'] },
      { to: '/app/gym/attendance', label: 'Attendance', icon: CalendarCheck, types: GYM, anyPermission: ['gym_desk', 'gym_setup', 'gym_trainer'], feature: 'gym_access' },
      { to: '/app/gym/classes', label: 'Bookings & classes', icon: Dumbbell, types: GYM, anyPermission: ['gym_desk', 'gym_trainer', 'gym_setup'], feature: 'gym_classes' },
      { to: '/app/gym/trainers', label: 'Trainers', icon: UserRound, types: GYM, anyPermission: ['gym_desk', 'gym_trainer', 'gym_setup'], feature: 'gym_classes' },
      { to: '/app/gym/dues', label: 'Dues & payments', icon: Receipt, types: GYM, anyPermission: ['gym_desk', 'gym_members', 'gym_setup', 'reports'], feature: 'gym_dues' },
      { to: '/app/gym/wallets', label: 'Wallet & credits', icon: Wallet, types: GYM, anyPermission: ['gym_desk', 'gym_members', 'gym_setup', 'reports'], feature: 'gym_wallet' },
      { to: '/app/gym/shop', label: 'Supplements', icon: ShoppingCart, types: GYM, anyPermission: ['gym_desk', 'gym_setup'], feature: 'gym_shop' },
      { to: '/app/gym/reports', label: 'Reports', icon: ChartColumn, types: GYM, anyPermission: ['reports', 'gym_setup'], feature: 'gym_reports' },
      { to: '/app/gym/rewards', label: 'Rewards', icon: Gift, types: GYM, anyPermission: ['gym_desk', 'gym_setup'], feature: 'gym_rewards' },
      { to: '/app/messaging', label: 'Messaging', icon: MessageSquare, types: GYM, roles: ['OWNER', 'ADMIN'], feature: 'messaging' },   // WhatsApp messages and the credit, one tap from the gym menu
      { to: '/app/gym/settings', label: 'Gym settings', icon: Settings, types: GYM, permission: 'gym_setup' }
    ]
  },
  {
    label: 'Pharmacy',
    items: [
      { to: '/app/pharmacy/pos', label: 'Billing', icon: ReceiptText, types: PHARMACY, permission: 'billing' },
      { to: '/app/pharmacy/products', label: 'Products', icon: Package, types: PHARMACY, anyPermission: ['products', 'inventory', 'billing', 'purchases'] },
      { to: '/app/pharmacy/inventory', label: 'Inventory', icon: Boxes, types: PHARMACY, permission: 'inventory' },
      { to: '/app/pharmacy/grn', label: 'Goods receipts', icon: PackageCheck, types: PHARMACY, anyPermission: ['purchases', 'inventory'] }
    ]
  },
  {
    label: 'Restaurant',
    items: [
      { to: '/app/tables', label: 'Tables', icon: LayoutGrid, types: DINE_IN_TYPES, permission: 'billing', feature: 'tables' },
      { to: '/app/menu-availability', label: 'Menu on / off', icon: ToggleRight, types: RESTAURANT_TYPES, anyPermission: ['billing', 'products'], nested: true },
      { to: '/app/kitchen', label: 'Kitchen', icon: ChefHat, types: RESTAURANT_TYPES, anyPermission: ['billing', 'kitchen'], feature: 'kitchen' },
      { to: '/app/reservations', label: 'Reservations', icon: CalendarClock, types: DINE_IN_TYPES, permission: 'billing', feature: 'reservations', more: true }
    ]
  },
  {
    label: 'Stock',
    items: [
      { to: '/app/add-items', label: 'Add items', icon: PackagePlus, anyPermission: ['products', 'inventory'], notTypes: [...WHOLESALE, ...PHARMACY, ...CLOTHING, ...GYM] },
      { to: '/app/products', label: 'Products', icon: Package, permission: 'products', notTypes: [...WHOLESALE, ...PHARMACY] },
      { to: '/app/barcodes', label: 'Barcodes', icon: Barcode, permission: 'products', feature: 'barcode_labels', nested: true },
      { to: '/app/modifiers', label: 'Options & add-ons', icon: SlidersHorizontal, types: RESTAURANT_TYPES, permission: 'products', nested: true },
      // a supermarket works from the Stock center (scan in, count, expiry, import); Inventory stays for single-item changes
      { to: '/app/stock', label: 'Stock center', icon: Warehouse, types: RETAIL, permission: 'inventory' },
      { to: '/app/inventory', label: 'Inventory', icon: Boxes, permission: 'inventory', notTypes: [...WHOLESALE, ...PHARMACY, ...RETAIL] },
      { to: '/app/inventory', label: 'Adjust & wastage', icon: Boxes, types: RETAIL, permission: 'inventory', more: true },
      // pharmacy's GRN is the only receiving document it has — no generic Purchase Order screen for it (see
      // pharmacy.routes.js's header note: no PO route exists anywhere in that module, by design)
      { to: '/app/purchases', label: 'Purchases', icon: ShoppingCart, permission: 'purchases', feature: 'purchases', notTypes: [...WHOLESALE, ...PHARMACY], more: true },
      { to: '/app/suppliers', label: 'Suppliers', icon: Truck, permission: 'suppliers', feature: 'purchases', notTypes: WHOLESALE, more: true },
      { to: '/app/stock-requests', label: 'Stock requests', icon: ArrowLeftRight, multiOutlet: true, permission: 'inventory', more: true }
    ]
  },
  {
    label: 'Customers',
    items: [
      // Looking a customer up is for anyone who bills or manages customers (the server's rule: customers or billing), so a cook has no link
      // to a page that would only say "no access". Editing needs 'customers' and is rejected there if not.
      { to: '/app/customers', label: 'Customers', icon: UserRound, anyPermission: ['customers', 'billing'], notTypes: NOT_SALON_OR_WHOLESALE },
      { to: '/app/offers', label: 'Offers', icon: Tag, types: [...RETAIL, ...RESTAURANT_TYPES], anyPermission: ['products', 'settings'], more: true },
      { to: '/app/member-desk', label: 'Member desk', icon: Gift, anyPermission: ['billing'], feature: 'loyalty_programmes', more: true },
      { to: '/app/loyalty', label: 'Loyalty & coupons', icon: Gift, roles: ['OWNER', 'ADMIN'], feature: 'loyalty', more: true },
      { to: '/app/messaging', label: 'Messaging', icon: MessageSquare, roles: ['OWNER', 'ADMIN'], feature: 'messaging', notTypes: GYM, more: true },
      { to: '/app/reviews', label: 'Reviews', icon: Star, roles: ['OWNER', 'ADMIN'], permission: 'settings', feature: 'reviews', more: true }
    ]
  },
  {
    label: 'Business',
    items: [
      { to: '/app/reports', label: 'Reports', icon: ChartColumn, permission: 'reports', notTypes: NOT_SALON_OR_WHOLESALE },
      { to: '/app/wholesale/reports', label: 'Reports', icon: ChartBar, types: WHOLESALE, permission: 'reports' },
      { to: '/app/salon/reports', label: 'Reports', icon: ChartColumn, types: SALON, permission: 'reports' },
      { to: '/app/profitability', label: 'Profitability', icon: TrendingUp, types: RESTAURANT_TYPES, permission: 'reports', feature: 'advanced_reports', more: true },
      { to: '/app/forecast', label: 'Forecast', icon: ChartLine, types: RESTAURANT_TYPES, permission: 'reports', feature: 'advanced_reports', more: true },
      { to: '/app/leakage', label: 'Leakage', icon: ShieldAlert, types: RESTAURANT_TYPES, permission: 'settings', feature: 'advanced_reports', more: true },
      { to: '/app/money', label: 'Money In and Out', icon: Receipt, types: ['MECHANIC'], anyPermission: ['payments', 'expenses'] },
      { to: '/app/expenses', label: 'Expenses', icon: Receipt, permission: 'expenses', feature: 'expenses', more: true },
      { to: '/app/estimates', label: 'Estimates', icon: FileText, permission: 'billing', feature: 'estimates', more: true },
      { to: '/app/other-income', label: 'Other income', icon: HandCoins, permission: 'expenses', feature: 'other_income', more: true },
      { to: '/app/cash-and-bank', label: 'Cash and bank', icon: Landmark, permission: 'reports', feature: 'money_accounts', more: true },
      { to: '/app/gst', label: 'GST filing', icon: Landmark, roles: ['OWNER', 'ADMIN'], more: true, gst: true },
      { to: '/app/ai', label: 'Flow AI', icon: Sparkles, permission: 'ai', feature: 'ai' }
    ]
  },
  {
    label: 'FlowBook',
    items: [
      { to: '/app/books', label: 'Books home', icon: BookOpen, books: true, end: true },
      { to: '/app/books/sales', label: 'Sales invoices', icon: FileText, books: true },
      { to: '/app/books/purchases', label: 'Purchase bills', icon: Receipt, books: true },
      { to: '/app/books/payments', label: 'Book payments', icon: Wallet, books: true },
      { to: '/app/books/reports', label: 'Book reports', icon: ChartColumn, books: true },
      { to: '/app/books/quotes', label: 'Quotes', icon: FileText, books: true, full: true, feature: 'flowbook_quotes_orders', more: true },
      { to: '/app/books/sales-orders', label: 'Sales orders', icon: ClipboardList, books: true, full: true, feature: 'flowbook_quotes_orders', more: true },
      { to: '/app/books/credit-notes', label: 'Credit notes', icon: Receipt, books: true, full: true, feature: 'flowbook_notes', more: true },
      { to: '/app/books/purchase-orders', label: 'Purchase orders', icon: ClipboardList, books: true, full: true, feature: 'flowbook_quotes_orders', more: true },
      { to: '/app/books/debit-notes', label: 'Debit notes', icon: Receipt, books: true, full: true, feature: 'flowbook_notes', more: true },
      { to: '/app/books/recurring', label: 'Recurring invoices', icon: CalendarClock, books: true, full: true, feature: 'flowbook_recurring', more: true },
      { to: '/app/books/projects', label: 'Projects', icon: LayoutGrid, books: true, full: true, build: true, feature: 'flowbook_projects', more: true },
      { to: '/app/books/bank', label: 'Bank', icon: Landmark, books: true, full: true, feature: 'flowbook_bank', more: true },
      { to: '/app/books/assets', label: 'Fixed assets', icon: Boxes, books: true, full: true, feature: 'flowbook_assets', more: true },
      { to: '/app/books/journals', label: 'Journals', icon: History, books: true, full: true, feature: 'flowbook_journals', more: true },
      { to: '/app/books/settings', label: 'Books settings', icon: Settings, books: true, roles: ['OWNER', 'ADMIN'], more: true }
    ]
  },
  {
    label: 'Team',
    items: [
      { to: '/app/outlets', label: 'Outlets', icon: Store, roles: ['OWNER', 'ADMIN'], more: true },
      { to: '/app/staff', label: 'Staff', icon: Users, roles: ['OWNER', 'ADMIN'] },
      { to: '/app/payroll', label: 'Payroll', icon: HandCoins, permission: 'payroll', feature: 'payroll' },
      { to: '/app/activity', label: 'Activity log', icon: History, roles: ['OWNER', 'ADMIN'], more: true }
    ]
  }
];

/* Pinned to the bottom of the sidebar. */
const SYSTEM_ITEMS = [
  { to: '/app/integrations', label: 'Integrations', icon: Plug, types: RESTAURANT_TYPES, permission: 'settings', more: true },
  { to: '/app/settlements', label: 'Settlements', icon: ArrowLeftRight, types: RESTAURANT_TYPES, permission: 'settings', feature: 'integrations', more: true },
  // personal account security (password, 2FA, sessions) — every role manages their own
  { to: '/app/support', label: 'Help and support', icon: LifeBuoy, more: true },
  { to: '/app/security', label: 'Security', icon: Shield, nested: true },
  // the business's own identity/GSTIN/logo can only be SAVED by the owner (see business.routes.js),
  // so showing it to anyone else is a form they can look at but never use
  { to: '/app/wholesale/settings', label: 'Wholesale settings', icon: SlidersHorizontal, types: WHOLESALE, permission: 'settings' },
  { to: '/app/salon/settings', label: 'Salon settings', icon: SlidersHorizontal, types: SALON, permission: 'settings' },
  { to: '/app/settings', label: 'Settings', icon: Settings, roles: ['OWNER'] }
];

const GARAGE_NAV = ['/app', '/app/parts/jobs', '/app/customers', '/app/parts/catalogue', '/app/parts/receive', '/app/money', '/app/billing', '/app/reports', '/app/messaging', '/app/parts/staff'];
const GARAGE_MORE = ['/app/parts/vehicles', '/app/expenses', '/app/other-income', '/app/returns'];   // under "More": still one click away, never in the way

const COLLAPSE_KEY = 'flowxp.nav.collapsed';
const readCollapsed = () => { try { return localStorage.getItem(COLLAPSE_KEY) === '1'; } catch { return false; } };

/* One sidebar link. Collapsed, it shows only the icon and names itself in a tooltip. */
const NavItem = ({ item, collapsed, onNavigate }) => {
  const { t } = useTranslation('nav');
  const label = t(`items.${navKey(item.label)}`);
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      end={item.end}
      onClick={onNavigate}
      title={collapsed ? label : undefined}
      className={({ isActive }) =>
        `nav-item group relative flex items-center gap-3 rounded-lg px-2.5 text-small transition-colors duration-(--duration-fast) ${
          isActive ? 'bg-brand-50 font-semibold text-brand-700' : 'text-ink-700 hover:bg-surface-2 hover:text-ink-900'
        } ${collapsed ? 'lg:justify-center lg:px-0' : ''}`
      }
    >
      {({ isActive }) => (
        <>
          {isActive && <span aria-hidden="true" className="absolute inset-y-1.5 left-0 w-[3px] rounded-full bg-brand-500" />}
          <Icon aria-hidden="true" className={`h-[18px] w-[18px] shrink-0 ${isActive ? 'text-brand-600' : 'text-ink-400 group-hover:text-ink-700'}`} />
          <span className={collapsed ? 'lg:sr-only' : ''}>{label}</span>
        </>
      )}
    </NavLink>
  );
};

/* The person's menu in the top bar: who is signed in, and the ways out. */
/** One tap between the light and the dark screen (this device only; the full choice, including "follow the system", is in Settings > Display). */
const ThemeToggle = () => {
  const { t } = useTranslation('nav');
  const read = () => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
  const [mode, setMode] = useState(read);
  useEffect(() => { const watch = new MutationObserver(() => setMode(read())); watch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); return () => watch.disconnect(); }, []);
  const dark = mode === 'dark';
  return (
    <button type="button" onClick={() => setDisplay({ theme: dark ? 'light' : 'dark' })} aria-label={dark ? t('shell.switchToLight') : t('shell.switchToDark')} title={dark ? t('shell.switchToLight') : t('shell.switchToDark')}
      className="rounded-lg p-2 text-ink-700 hover:bg-surface-2 pointer-coarse:p-3">
      {dark ? <Sun aria-hidden="true" className="h-5 w-5" /> : <Moon aria-hidden="true" className="h-5 w-5" />}
    </button>
  );
};

const ProfileMenu = ({ user, role, onSignOut }) => {
  const { t } = useTranslation('nav');
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);

  const item = 'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-small';
  return (
    <div className="relative" ref={box}>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-haspopup="menu"
              className="flex items-center gap-2 rounded-lg py-1 pl-1 pr-1.5 hover:bg-surface-2 pointer-coarse:min-h-11 pointer-coarse:min-w-11 md:pr-2">
        <Avatar name={user.name} size="sm" />
        <span className="hidden max-w-32 truncate text-small font-medium text-ink-900 md:inline">{user.name}</span>
        <ChevronDown aria-hidden="true" className="hidden h-4 w-4 text-ink-400 md:block" />
        <span className="sr-only md:hidden">{t('shell.yourAccount')}</span>
      </button>
      {open && (
        <div role="menu" className="fade-in absolute right-0 top-full z-50 mt-2 w-60 overflow-hidden rounded-(--radius-card) border border-line bg-surface shadow-lg">
          <div className="border-b border-line px-4 py-3">
            <p className="truncate text-small font-semibold text-ink-900">{user.name}</p>
            <p className="truncate text-caption text-ink-500">{user.email}</p>
            {role && <p className="mt-1 text-caption capitalize text-ink-500">{String(role).toLowerCase().replace('_', ' ')}</p>}
          </div>
          <div className="p-1.5">
            <Link role="menuitem" to="/app/security" onClick={() => setOpen(false)} className={`${item} text-ink-700 hover:bg-surface-2`}>
              <Shield aria-hidden="true" className="h-4 w-4 text-ink-400" />{t('items.security')}
            </Link>
            <Link role="menuitem" to="/app/settings" onClick={() => setOpen(false)} className={`${item} text-ink-700 hover:bg-surface-2`}>
              <Settings aria-hidden="true" className="h-4 w-4 text-ink-400" />{t('items.settings')}
            </Link>
            <button role="menuitem" type="button" onClick={onSignOut} className={`${item} text-danger hover:bg-danger/5`}>
              <LogOut aria-hidden="true" className="h-4 w-4" />{t('shell.signOut')}
            </button>
          </div>
          <div className="border-t border-line px-3 py-2.5"><LanguageSelect /></div>
        </div>
      )}
    </div>
  );
};

/* ── Trial / expiry banner ───────────────────────────────────────────────
   Shown from the start of the trial, not only at the end: a counter someone
   has watched tick down converts better than a wall that appears on day eight. */
const SubscriptionBanner = ({ subscription }) => {
  const { t } = useTranslation('nav');
  if (!subscription) return null;

  if (subscription.status === 'EXPIRED') {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-warning/30 bg-warning/10 px-5 py-2 text-small">
        <p className="text-ink-900">
          <strong className="font-semibold">{t('shell.trialEnded')}</strong>{' '}
          {t('shell.trialEndedBody')}
        </p>
        <Button to="/app/settings/subscription" size="sm">{t('shell.upgrade')}</Button>
      </div>
    );
  }

  if (subscription.status !== 'TRIAL') return null;

  const days = subscription.trial_days_remaining;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-brand-100 bg-brand-50 px-5 py-2 text-small">
      <p className="text-ink-700">
        <strong className="font-semibold text-ink-900">
          {t('shell.trialLeft', { count: days })}
        </strong>
        {' '}· {t('shell.noCard')}
      </p>
      <Button to="/app/settings/subscription" size="sm" variant="secondary">{t('shell.seePlans')}</Button>
    </div>
  );
};

const AppShell = () => {
  // this device's theme (lib/display.js); the system choice follows the operating system while the app is open
  useEffect(() => {
    applyTheme();
    const media = window.matchMedia?.('(prefers-color-scheme: dark)');
    media?.addEventListener?.('change', applyTheme);
    return () => { media?.removeEventListener?.('change', applyTheme); clearTheme(); };
  }, []);
  const { t } = useTranslation('nav');
  const trNav = (label) => t(`items.${navKey(label)}`);
  const { user, business, businesses, businessId, switchBusiness, signOut, loading, outlets, outletId, canViewAll, switchOutlet, can, hasFeature } = useAuth();
  const location = useLocation();
  const toast = useToast();
  useEffect(() => { setPrintErrorHandler((message) => toast.error(message)); return () => setPrintErrorHandler(null); }, [toast]);
  const booksMode = useMode();
  const [navOpen, setNavOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef(null);
  const [moreClosedAt, setMoreClosedAt] = useState(null);   // the page where the person folded More, so it stays folded there
  const [paletteOpen, setPaletteOpen] = useState(false);

  const toggleCollapsed = () => setCollapsed((v) => {
    try { localStorage.setItem(COLLAPSE_KEY, v ? '0' : '1'); } catch { /* private mode: it just will not be remembered */ }
    return !v;
  });

  /* Ctrl K / ⌘ K opens "Go to…" from anywhere; Escape closes the phone drawer. */
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPaletteOpen(true); }
      if (e.key === 'Escape') setNavOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => { setNavOpen(false); }, [location.pathname]);
  // keep the current page's link visible in a long sidebar (a page under "More" opens that list below the fold)
  useEffect(() => { document.querySelector('aside [aria-current="page"]')?.scrollIntoView({ block: 'nearest' }); }, [location.pathname, navOpen]);

  /* Wait for /auth/me before deciding. Without this, a page refresh bounces a
     signed-in user to /login for the half-second the request takes. */
  if (loading) {
    return (
      <div className="flex min-h-full flex-col items-center justify-center gap-2 bg-page">
        <Logo />
        <PageLoader label="Loading FlowXP…" compact />
      </div>
    );
  }

  if (!user) {
    // Remember where they were headed, so signing in returns them there.
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  /* Signed in with no business at all — only reachable if every business was
     deleted. Sending them to the wizard is the only useful thing to do. */
  if (!business) return <Navigate to="/app/onboarding" replace />;

  // a FlowBook-only business has no till: only FlowBook, its plan and its account pages are offered
  const bookOnly = business.business_type === 'FLOWBOOK';
  const BOOK_PAGES = ['/app/books', '/app/settings', '/app/security', '/app/onboarding'];
  const bookPage = (item) => !bookOnly || BOOK_PAGES.some((p) => item.to === p || item.to.startsWith(`${p}/`));
  if (bookOnly && !BOOK_PAGES.some((p) => location.pathname === p || location.pathname.startsWith(`${p}/`))) return <Navigate to="/app/books" replace />;
  // FlowBook is a separate product for now: only a business that signed up as FlowBook sees it
  const hasBooks = bookOnly && hasFeature('flowbook_app');
  const allowed = (item) => bookPage(item) && (!item.books || hasBooks) && (!item.full || booksMode === 'full' || (booksMode === 'builder' && item.build)) && (!item.types || item.types.includes(business.business_type))
    && (!item.distributor || business.distributor_enabled)
    && (!item.notTypes || !item.notTypes.includes(business.business_type))
    && (!item.roles || item.roles.includes(business.role)) && (!item.gst || Boolean(business.gst_enabled))
    && (!item.multiOutlet || outlets.length > 1)
    && (!item.permission || can(item.permission))
    && (!item.anyPermission || item.anyPermission.some(can))
    && (!item.feature || hasFeature(item.feature));
  // Access, not fit: a mismatched business type or outlet count means a page doesn't
  // apply here, not that this person may not open it, so only role/permission/plan block it.
  const accessible = (item) => (!item.books || hasBooks) && (!item.roles || item.roles.includes(business.role)) && (!item.gst || Boolean(business.gst_enabled))
    && (!item.permission || can(item.permission))
    && (!item.anyPermission || item.anyPermission.some(can))
    && (!item.feature || hasFeature(item.feature));
  /* Mechanic mode: a garage works from its job cards, so the group is called Workshop, job cards and the mechanics come first, and the warehouse tools (racks, trade accounts) move under "More". */
  const workshopFirst = (business.business_type === 'AUTO_PARTS' && business.workshop_mode !== false) || business.business_type === 'MECHANIC';
  const WORKSHOP_RANK = { '/app/parts/jobs': 0, '/app/parts/staff': 1, '/app/parts/vehicles': 2, '/app/parts/catalogue': 3 };
  const adapt = (group) => (!workshopFirst || group.label !== 'Spare parts' ? group : {
    ...group, label: 'Workshop',
    items: group.items.map((i) => (['/app/parts/warehouse', '/app/parts/trade'].includes(i.to) ? { ...i, more: true } : i)).sort((a, b) => (WORKSHOP_RANK[a.to] ?? 9) - (WORKSHOP_RANK[b.to] ?? 9))
  });
  /* A garage gets one short list, no headings: the home, job cards, customers, parts, money and staff. No stock, GST filing, loyalty, reviews or reports to wade through. */
  const garageItems = NAV_GROUPS.flatMap((g) => g.items);
  const groups = business.business_type === 'MECHANIC'
    ? [{ items: [...GARAGE_NAV.map((to) => { const i = garageItems.find((x) => x.to === to); return i && to === '/app/messaging' ? { ...i, more: false, feature: undefined } : i; }),   // Messaging stays visible without the plan: its page explains the extra plan
       ...GARAGE_MORE.map((to) => { const i = garageItems.find((x) => x.to === to); return i && { ...i, more: true, types: undefined, notTypes: undefined }; })].filter((i) => i && allowed(i)) }].filter((g) => g.items.length > 0)
    : NAV_GROUPS.map(adapt).map((group) => ({ ...group, items: group.items.filter(allowed) })).filter((group) => group.items.length > 0);
  const systemItems = SYSTEM_ITEMS.filter((i) => PLATFORMS_ON || !['/app/integrations', '/app/settlements'].includes(i.to)).filter(allowed);
  /* The sidebar shows the daily screens; the rest sit under "More" (still one click away, and always in Ctrl K). */
  const mainGroups = groups.map((g) => ({ ...g, items: g.items.filter((i) => !i.more && !i.nested) })).filter((g) => g.items.length > 0);
  // under "More" the items keep their sections (Stock, Customers, Business...) instead of one long list
  const moreGroups = [...groups.map((g) => ({ label: g.label || 'Overview', items: g.items.filter((i) => i.more && !i.nested) })), { label: 'System', items: systemItems.filter((i) => i.more) }].filter((g) => g.items.length > 0);
  const moreItems = moreGroups.flatMap((g) => g.items);
  const pinnedItems = systemItems.filter((i) => !i.more);
  const onMorePage = moreItems.some((i) => location.pathname === i.to || location.pathname.startsWith(`${i.to}/`));
  const showMore = moreOpen || (onMorePage && moreClosedAt !== location.pathname);

  /* The sidebar hides a link this role can't use, but a typed or bookmarked URL still
     reaches the route — this is the same policy, checked again for whichever nav entry
     owns that path (its own path, or the closest ancestor: /app/kitchen/board is covered
     by /app/kitchen), so a page nobody hid can't be walked into directly either. */
  const allItems = [...NAV_GROUPS.flatMap((g) => g.items), ...SYSTEM_ITEMS];
  const owner = allItems
    .filter((i) => location.pathname === i.to || location.pathname.startsWith(`${i.to}/`))
    .sort((a, b) => b.to.length - a.to.length)[0];
  const blocked = owner && !accessible(owner);
  /* Fit, checked the same way: a typed URL for a screen made for another kind of business (the retail stock
     center opened by a pharmacy) would load and then fail against an API that only serves that trade. Several
     nav entries can share a path (Inventory is listed per trade), so the screen fits if any of them does. */
  const fits = (item) => bookPage(item) && (!item.types || item.types.includes(business.business_type))
    && (!item.notTypes || !item.notTypes.includes(business.business_type))
    && (!item.distributor || business.distributor_enabled);
  const notHere = owner && !blocked && !allItems.filter((i) => i.to === owner.to).some(fits);
  const paletteItems = [
    ...groups.flatMap((g) => g.items.map((i) => ({ ...i, label: trNav(i.label), group: trNav(g.label || 'Overview') }))),
    ...systemItems.map((i) => ({ ...i, label: trNav(i.label), group: trNav('System') }))
  ];
  const closeNav = () => setNavOpen(false);
  /* Phone: the four screens used all day sit in a bar at the thumb, with Menu for the rest. Home, then billing, customers, products or stock. */
  const tabPool = mainGroups.flatMap((g) => g.items).filter((i, k, all) => all.findIndex((x) => x.to === i.to) === k);
  const tabs = [(i) => i.to === '/app', (i) => /billing|\/pos$|jobs/.test(i.to), (i) => /customers|clients/.test(i.to), (i) => /products|clothing|catalogue|inventory|services/.test(i.to)]
    .map((test) => tabPool.find(test)).filter(Boolean).filter((i, k, all) => all.indexOf(i) === k);
  const tabBar = tabs.length >= 2 && !/^\/app\/(billing|salon\/pos)/.test(location.pathname);

  return (
    <div className="console flex min-h-full flex-col bg-page">
      {PLATFORMS_ON && <IncomingDeliveryAlert />}
      <KitchenPrintWarning />
      <div className="print:hidden"><SubscriptionBanner subscription={business.subscription} /></div>
      <div className="print:hidden"><ConfirmContact /></div>
      <OfflineStatus />

      <div className="flex flex-1">
        {/* Phone: a drawer over the page with a backdrop. Desktop: a sticky
            column that can shrink to icons. print:hidden so printing a bill
            prints the bill, not the app around it. */}
        {navOpen && <div className="fixed inset-0 z-40 bg-ink-900/30 lg:hidden print:hidden" onClick={closeNav} aria-hidden="true" />}
        <aside
          aria-label={t('shell.mainNav')}
          className={`fixed inset-y-0 left-0 z-50 flex w-72 flex-col border-r border-line bg-surface transition-transform duration-(--duration-moderate) ease-(--ease-standard) lg:sticky lg:top-0 lg:z-auto lg:h-screen lg:translate-x-0 lg:transition-[width] ${navOpen ? 'translate-x-0' : '-translate-x-full'} ${collapsed ? 'lg:w-16' : 'lg:w-60'} print:hidden`}
        >
          <div className={`flex h-14 shrink-0 items-center justify-between border-b border-line px-4 ${collapsed ? 'lg:justify-center lg:px-0' : ''}`}>
            <Link to="/app" aria-label={t('shell.dashboardAria')} className={`flex min-h-11 items-center ${collapsed ? 'lg:hidden' : ''}`}><Logo /></Link>
            <button type="button" onClick={closeNav} aria-label={t('shell.closeMenu')} className="rounded-lg p-1.5 text-ink-500 hover:bg-surface-2 pointer-coarse:p-3 lg:hidden">
              <X className="h-5 w-5" />
            </button>
            <button type="button" onClick={toggleCollapsed} aria-label={collapsed ? t('shell.expandMenu') : t('shell.collapseMenu')} title={collapsed ? t('shell.expandMenu') : t('shell.collapseMenu')}
                    className="hidden rounded-lg p-1.5 text-ink-400 hover:bg-surface-2 hover:text-ink-700 lg:block">
              {collapsed ? <PanelLeftOpen className="h-[18px] w-[18px]" /> : <PanelLeftClose className="h-[18px] w-[18px]" />}
            </button>
          </div>

          <nav className="nav-scroll flex-1 overflow-y-auto px-2.5 py-2">
            {mainGroups.map((group) => (
              <div key={group.label || 'overview'} className={group.label ? 'nav-group' : ''}>
                {group.label && (
                  <p className={`nav-label px-2.5 text-caption font-medium text-ink-400 ${collapsed ? 'lg:sr-only' : ''}`}>{trNav(group.label)}</p>
                )}
                <div className="space-y-0.5">
                  {group.items.map((item) => <NavItem key={item.to} item={item} collapsed={collapsed} onNavigate={closeNav} />)}
                </div>
              </div>
            ))}
            {moreItems.length > 0 && (
              <div ref={moreRef} className="nav-group">
                <button type="button" onClick={() => { if (showMore) { setMoreOpen(false); setMoreClosedAt(location.pathname); } else { setMoreOpen(true); setMoreClosedAt(null); setTimeout(() => moreRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 30); } }} aria-expanded={showMore} aria-controls="nav-more"
                        title={collapsed ? trNav('More') : undefined}
                        className={`nav-item flex w-full items-center gap-3 rounded-lg px-2.5 text-small text-ink-700 transition-colors duration-(--duration-fast) hover:bg-surface-2 hover:text-ink-900 ${collapsed ? 'lg:justify-center lg:px-0' : ''}`}>
                  <Ellipsis aria-hidden="true" className="h-[18px] w-[18px] shrink-0 text-ink-400" />
                  <span className={`flex-1 text-left ${collapsed ? 'lg:sr-only' : ''}`}>{trNav('More')}</span>
                  {!collapsed && <ChevronDown aria-hidden="true" className={`h-4 w-4 text-ink-400 transition-transform duration-(--duration-fast) ${showMore ? 'rotate-180' : ''}`} />}
                </button>
                {showMore && (
                  <div id="nav-more" className="fade-in mt-1 border-t border-line pt-0.5">
                    {moreGroups.map((group) => (
                      <div key={group.label} className="nav-group">
                        <p className={`nav-label px-2.5 text-caption font-medium text-ink-400 ${collapsed ? 'lg:sr-only' : ''}`}>{trNav(group.label)}</p>
                        <div className="space-y-0.5">
                          {group.items.map((item) => <NavItem key={item.to} item={item} collapsed={collapsed} onNavigate={closeNav} />)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
            {/* A soft edge where the list runs under the pinned items, so a
                half-visible group label reads as "more below", not as a
                clipped layout. Sticky: once scrolled to the end it sits in
                the padding under the last link and covers nothing. */}
            <div aria-hidden="true" className="pointer-events-none sticky bottom-0 -mx-2.5 h-0"><div className="absolute inset-x-0 bottom-0 h-5 bg-linear-to-t from-surface to-transparent" /></div>
          </nav>

          <div className="shrink-0 space-y-0.5 border-t border-line px-2.5 py-2">
            {pinnedItems.map((item) => <NavItem key={item.to} item={item} collapsed={collapsed} onNavigate={closeNav} />)}
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex min-h-14 items-center gap-2 border-b border-line bg-surface/95 px-3 pt-[env(safe-area-inset-top)] backdrop-blur-sm sm:gap-3 sm:px-5 print:hidden">
            <button type="button" onClick={() => setNavOpen(true)} aria-label={t('shell.openMenu')} aria-expanded={navOpen}
                    className="rounded-lg p-2 text-ink-700 hover:bg-surface-2 pointer-coarse:p-3 lg:hidden">
              <Menu className="h-5 w-5" />
            </button>

            {/* Business and outlet: native selects, keyboard-friendly and native on a phone. */}
            {businesses.length > 1 ? (
              <label className="relative min-w-0">
                <span className="sr-only">{t('shell.business')}</span>
                <Store aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
                <select value={businessId ?? ''} onChange={(e) => switchBusiness(Number(e.target.value))}
                        className={`${PICKER} max-w-56 font-semibold text-ink-900`}>
                  {businesses.map((b) => <option key={b.business_id} value={b.business_id}>{b.name}</option>)}
                </select>
                <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
              </label>
            ) : (
              <p className="hidden min-w-0 items-center gap-2 sm:flex">
                <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-brand-50 text-[11px] font-bold text-brand-700">{initials(business.name)}</span>
                <span className="truncate text-small font-semibold text-ink-900">{business.name}</span>
              </p>
            )}

            {outlets.length > 1 && (
              canViewAll ? (
                <label className="relative min-w-0">
                  <span className="sr-only">{t('shell.outlet')}</span>
                  <MapPinned aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
                  <select value={outletId ?? ''} onChange={(e) => switchOutlet(e.target.value === 'all' ? 'all' : Number(e.target.value))}
                          className={`${PICKER} max-w-48 font-medium text-ink-700`}>
                    {outlets.map((o) => <option key={o.branch_id} value={o.branch_id}>{o.name}</option>)}
                    <option value="all">{t('shell.allOutlets')}</option>
                  </select>
                  <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
                </label>
              ) : (
                <span className="flex min-w-0 items-center gap-1.5 truncate rounded-lg bg-surface-2 px-3 py-1.5 text-small font-medium text-ink-700"><MapPinned aria-hidden="true" className="h-4 w-4 shrink-0 text-ink-400" />{outlets[0]?.name}</span>
              )
            )}

            <button type="button" onClick={() => setPaletteOpen(true)}
                    className="ml-auto flex h-9 items-center gap-2 rounded-lg border border-line bg-surface-2 px-3 text-small text-ink-500 hover:border-line-strong pointer-coarse:h-11 md:ml-4 md:w-64 lg:w-80">
              <Search aria-hidden="true" className="h-4 w-4" />
              <span className="hidden md:inline">{t('shell.goTo')}</span>
              <kbd className="ml-auto hidden rounded border border-line bg-surface px-1.5 text-[11px] text-ink-500 md:block">Ctrl K</kbd>
              <span className="sr-only md:hidden">{t('shell.goToScreen')}</span>
            </button>

            <div className="flex shrink-0 items-center gap-1 sm:gap-1.5 md:ml-auto">
              <InstallButton />
              <ThemeToggle />
              <NotificationBell />
              <ProfileMenu user={user} role={business.role} onSignOut={signOut} />
            </div>
          </header>

          {/* key remounts the boundary on navigation, so a crash on one screen
              does not follow you to the next. */}
          <main className={`flex-1 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6 lg:px-10 lg:py-8 ${tabBar ? 'pb-24 lg:pb-8' : ''}`}>
            <PinOffer />
            {blocked ? (
              <EmptyState
                icon={Lock}
                className="mx-auto mt-10 max-w-md"
                title={t('shell.noAccess')}
                body={t('shell.noAccessBody')}
                action={<Button to="/app" variant="secondary" size="sm">{t('shell.backToDashboard')}</Button>}
              />
            ) : notHere ? (
              <EmptyState
                icon={Compass}
                className="mx-auto mt-10 max-w-md"
                title={t('shell.otherKind')}
                body={t('shell.otherKindBody', { screen: trNav(owner.label), business: business.name })}
                action={<Button to="/app" variant="secondary" size="sm">{t('shell.backToDashboard')}</Button>}
              />
            ) : (
              <ErrorBoundary key={`${location.pathname}:${outletId ?? ''}`}><Outlet /></ErrorBoundary>
            )}
          </main>
        </div>
      </div>

      {tabBar && (
        <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-sm lg:hidden print:hidden">
          {tabs.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => `flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-medium ${isActive ? 'text-brand-600' : 'text-ink-500'}`}>
                <Icon aria-hidden="true" className="h-5 w-5" /><span className="max-w-full truncate">{trNav(item.label)}</span>
              </NavLink>
            );
          })}
          <button type="button" onClick={() => setNavOpen(true)} className="flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-medium text-ink-500">
            <Menu aria-hidden="true" className="h-5 w-5" /><span>{trNav('More')}</span>
          </button>
        </nav>
      )}
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} items={paletteItems} />
      <GuideHelper items={paletteItems} />
      <ScreenLockGate />
    </div>
  );
};

export default AppShell;
