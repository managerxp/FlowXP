/*
 * Per-page title, description, canonical address and social preview tags for the public site. index.html carries
 * the home page's tags for the first paint and for crawlers that don't run scripts; this keeps them right as a
 * visitor moves between pages. Descriptions are written for what an owner would search for (billing software,
 * restaurant POS, GST billing, pharmacy billing...), in a sentence a person would also want to read.
 */
import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { ALIASES, READY } from './industries/data.js';
import { FAQ } from './content.js';

const ORIGIN = 'https://flowxp.in';
const BRAND = 'FlowXP';

/* Page titles and search phrases per industry. */
const INDUSTRY_TITLE = {
  restaurant: 'Restaurant billing software', cafe: 'Café and bakery billing software', 'cloud-kitchen': 'Cloud kitchen software', retail: 'Retail and supermarket billing software', wholesale: 'Wholesale and distribution software', salon: 'Salon billing software', pharmacy: 'Pharmacy billing software', gym: 'Gym management software', gaming: 'Gaming lounge software', 'auto-parts': 'Auto spare parts shop software', clothing: 'Clothing and fashion shop billing software', mechanic: 'Garage and mechanic job card software'
};
const INDUSTRY_SEARCH = {
  restaurant: 'Restaurant billing software with POS, table QR ordering, kitchen display, recipes and GST.',
  cafe: 'Café and bakery billing software with a fast counter, size, milk and sugar options, a barista screen, recipes, a visit card and GST.',
  'cloud-kitchen': 'Cloud kitchen software for delivery orders, several brands, recipes, payouts and GST.',
  retail: 'Retail and supermarket billing software with barcode scanning, expiry tracking, stock counts, offers, returns and GST.',
  wholesale: 'Wholesale and distribution software with credit limits, batches, purchase orders, field sales, beats, schemes, vans and GST.',
  salon: 'Salon billing software with appointments, staff commission, memberships and product stock.',
  pharmacy: 'Pharmacy billing software with batch and expiry tracking, purchase entry and GST.',
  gym: 'Gym management software with memberships, QR check-in at the front desk and on the phone, attendance, classes, trainers, reward points and GST billing.',
  gaming: 'Gaming lounge software for PS5 and pool lounges: a timer on every station, rates by players and peak hours, food and drink on the same bill, wallets, bookings and GST.',
  mechanic: 'Garage software for bike, scooter and car mechanics: job cards from arrival to delivery, pick the vehicle from a list of Indian bikes and cars, labour and spare parts, WhatsApp updates, money in and out, GST bills and reports.',
  clothing: 'Clothing shop billing software with every size and colour as its own SKU, barcode and stock, barcode billing at the till, a stock grid by size and colour, CSV import, returns and GST.',
  'auto-parts': 'Auto spare parts shop and garage software: OEM and part number search, vehicle fitment you control, racks and bins, job cards for servicing with labour and parts on one GST invoice, WhatsApp updates to the owner, mechanic payroll and trade credit for garages.'
};

const PAGES = {
  '/': ['AI billing, inventory and GST software for Indian businesses', 'FlowXP is billing and POS software for shops, restaurants, salons, gyms, gaming lounges, pharmacies and wholesalers. Billing, stock and GST in one place, with a daily note on what is selling and what needs you.'],
  '/features': ['Billing, inventory, GST and reports in one place', 'GST billing, payments, stock, purchases, customers, reports and roles in one system. See every FlowXP feature with real screens.'],
  '/industries': ['Billing software for your kind of business', 'FlowXP for restaurants, cafés, cloud kitchens, supermarkets and shops, wholesalers and distributors, salons, gyms, gaming lounges, auto spare parts shops and pharmacies, each with the tools that trade needs.'],
  '/ai': ['Flow AI, the AI manager in your billing software', 'Ask your business a question in plain words. Flow AI answers from your own sales, stock and payments, and says when a figure is an estimate.'],
  '/guide': ['Setup guide and import from Tally, Vyapar, Busy', 'First-day setup in nine steps, and how to bring your items and stock into FlowXP from Tally, Vyapar, Busy, Marg, Zoho or a spreadsheet.'],
  '/install-android': ['Install the FlowXP app on Android', 'Download the FlowXP Android app from this page and install it in a minute: what to tap, what Android may ask, and how updates work until the app is in the Play Store.'],
  '/tools': ['Free GST calculator, HSN codes and shop tools', 'Free tools for shops: GST calculator with CGST, SGST and IGST, HSN code guide, GSTIN checker and margin calculator. No sign-up.'],
  '/tools/gst-calculator': ['GST calculator: add or remove GST', 'Add GST to a price or take it out of one, with the CGST, SGST or IGST split. Free, no sign-up.'],
  '/tools/hsn-codes': ['HSN codes for common shop items', 'The 4-digit HSN heading for everyday grocery, medical, electronics, hardware, clothing and vehicle items, with SAC codes for services.'],
  '/tools/gstin-checker': ['GSTIN checker: pattern and check digit', 'Catch a wrongly typed GST number: check its pattern and last character and see the state and PAN inside it.'],
  '/tools/margin-calculator': ['Margin and markup calculator', 'Work out profit, margin and markup on an item, or the selling price for the margin you want.'],
  '/pricing': ['Pricing and plans', 'FlowXP plans for single shops and multi-branch businesses. Every plan starts with a 7-day free trial, no card needed.'],
  '/about': ['About FlowXP and ManagerXP', 'FlowXP is made by ManagerXP, building billing and business software for Indian shops, restaurants and distributors.'],
  '/contact': ['Contact sales and support', 'Talk to the FlowXP team about sales, setup or support.'],
  '/delete-account': ['Delete your account', 'How to delete your FlowXP account, and what happens to your information.'],
  '/privacy': ['Privacy policy', 'How FlowXP collects, uses and protects your data.'],
  '/terms': ['Terms of service', 'The terms for using FlowXP.'],
  '/cookies': ['Cookie policy', 'FlowXP uses no advertising or tracking cookies. What it keeps in your browser, and why.']
};

const pageFor = (pathname) => {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (PAGES[path]) return { path, title: PAGES[path][0], description: PAGES[path][1] };
  const slug = path.match(/^\/industries\/([^/]+)$/)?.[1];
  const industry = slug && READY.find((i) => i.slug === (ALIASES[slug] || slug));
  if (industry) {
    return {
      path: `/industries/${industry.slug}`,
      title: INDUSTRY_TITLE[industry.slug] || `${industry.label} software`,
      description: `${INDUSTRY_SEARCH[industry.slug] || industry.blurb} Real screens, everything included, and what is not built yet.`
    };
  }
  return { path, notFound: true, title: 'Page not found', description: 'This page does not exist on FlowXP.' };
};

const setMeta = (attr, key, content) => {
  let el = document.head.querySelector(`meta[${attr}="${key}"]`);
  if (!el) { el = document.createElement('meta'); el.setAttribute(attr, key); document.head.appendChild(el); }
  el.setAttribute('content', content);
};

const setCanonical = (href) => {
  let el = document.head.querySelector('link[rel="canonical"]');
  if (!el) { el = document.createElement('link'); el.setAttribute('rel', 'canonical'); document.head.appendChild(el); }
  el.setAttribute('href', href);
};

/* Structured data that must match the page: the visible questions on the home page, and where a page sits in the site. */
const setJsonLd = (data) => {
  let el = document.head.querySelector('script[data-seo-ld]');
  if (!data) { el?.remove(); return; }
  if (!el) { el = document.createElement('script'); el.type = 'application/ld+json'; el.setAttribute('data-seo-ld', ''); document.head.appendChild(el); }
  el.textContent = JSON.stringify(data);
};
const jsonLdFor = (page, title, url) => {
  if (page.notFound) return null;
  if (page.path === '/') return { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: FAQ.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) };
  const parts = page.path.split('/').filter(Boolean);
  const crumbs = [['Home', `${ORIGIN}/`], ...parts.map((_, i) => [i === parts.length - 1 ? title.replace(` | ${BRAND}`, '') : parts[i][0].toUpperCase() + parts[i].slice(1).replace(/-/g, ' '), `${ORIGIN}/${parts.slice(0, i + 1).join('/')}`])];
  return { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: crumbs.map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })) };
};

export const useSeo = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    const page = pageFor(pathname);
    // A 404 keeps its title and says noindex, so search engines drop the address instead of indexing it.
    const title = page.path === '/' ? `${BRAND} | ${page.title}` : `${page.title} | ${BRAND}`;
    const url = `${ORIGIN}${page.path === '/' ? '/' : page.path}`;
    document.title = title;
    setMeta('name', 'description', page.description);
    if (page.notFound) document.head.querySelector('link[rel="canonical"]')?.remove();
    else setCanonical(url);
    setMeta('property', 'og:title', title);
    setMeta('property', 'og:description', page.description);
    setMeta('property', 'og:url', url);
    setMeta('name', 'twitter:title', title);
    setMeta('name', 'twitter:description', page.description);
    setMeta('name', 'robots', page.notFound ? 'noindex, follow' : 'index, follow');
    setMeta('property', 'og:image', `${ORIGIN}/og-image.jpg`);
    setMeta('name', 'twitter:image', `${ORIGIN}/og-image.jpg`);
    setJsonLd(jsonLdFor(page, title, url));
  }, [pathname]);
};
