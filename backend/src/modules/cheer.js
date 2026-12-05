/*
 * A little fun in the End of Day flow: a reminder that does not read like a tax notice, and a cheer when the business hits a good moment. Both are
 * switched off together by the owner's "Playful tone" setting (End of Day settings), and the cheers can also be turned off like any alert (category "cheer").
 * Money, trial and payment messages are never touched: they stay plain.
 */
import { notify } from './notifications.js';
import { loadSettings, tradingNow, windowOf } from './dayEnd.js';

export const STREAKS = [3, 7, 14, 30, 60, 100];
export const BILL_MILESTONES = [100, 500, 1000, 5000, 10000];
const MIN_DAYS_FOR_RECORD = 5;   // a "record" in the first days of trading means nothing

const PLAIN = { title: 'The day is not closed yet', body: (o) => `${o}: count the cash and close the day.` };
const FUN = [
  { title: 'The till wants a word', body: (o) => `${o}: count the cash and close the day. Then go home.` },
  { title: 'Closing time, boss', body: (o) => `${o}: the drawer is waiting to be counted.` },
  { title: 'The cash is waiting for you', body: (o) => `${o}: count it, close the day, sleep well tonight.` },
  { title: 'One last thing', body: (o) => `${o}: count the cash, close the day, then put your feet up.` },
  { title: 'Almost done for the day', body: (o) => `${o}: a quick count and the day is closed.` }
];

const hashOf = (text) => [...String(text)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

/** The reminder for one outlet. The same outlet gets the same line all day (so a repeat does not look different), a new line tomorrow. */
export const reminderLine = ({ outlet, date, playful }) => {
  const pick = playful ? FUN[hashOf(`${outlet}|${date}`) % FUN.length] : PLAIN;
  return { title: pick.title, body: pick.body(outlet) };
};

/** How many trading days in a row have a closing, counting back from the newest. `dates` are YYYY-MM-DD, any order, duplicates allowed. */
export const streakOf = (dates) => {
  const days = [...new Set(dates)].sort().reverse();
  if (!days.length) return 0;
  let run = 1;
  for (let i = 1; i < days.length; i++) {
    const gap = Math.round((Date.parse(days[i - 1]) - Date.parse(days[i])) / 86400000);
    if (gap !== 1) break;
    run++;
  }
  return run;
};

const rupees = (paise) => `₹${Math.round(Number(paise) / 100).toLocaleString('en-IN')}`;

/** What is worth cheering after this closing. Pure: `before` is what the outlet had before it. Returns a list of { key, title, body }. */
export const cheersFor = ({ outlet, closing, before }) => {
  const out = [];
  const net = Number(closing.net_sales_paise);
  if (net > 0 && before.closes >= MIN_DAYS_FOR_RECORD && net > Number(before.best_paise)) {
    out.push({ key: 'record', title: 'A record day!', body: `${outlet}: ${rupees(net)}, your best day so far. Take a bow.` });
  }
  if (STREAKS.includes(before.streak_with_this)) {
    out.push({ key: `streak:${before.streak_with_this}`, title: `${before.streak_with_this} days closed in a row`, body: `${outlet}: your books are happy. Keep it going.` });
  }
  const crossed = BILL_MILESTONES.filter((m) => Number(before.bills_total) < m && Number(before.bills_total) + Number(closing.bills) >= m).pop();
  if (crossed) out.push({ key: `bills:${crossed}`, title: `${crossed.toLocaleString('en-IN')} bills and counting`, body: `${outlet} has now rung up ${crossed.toLocaleString('en-IN')} bills. Not bad at all.` });
  return out;
};

/** After a closing is saved: cheer, if the owner wants it. Never throws (a cheer is never worth failing a closing). */
export const celebrate = async (db, businessId, branchId, closing) => {
  try {
    const settings = await loadSettings(db, businessId);
    if (!settings.playful) return 0;
    const tz = `COALESCE((SELECT timezone FROM businesses WHERE business_id = $1), 'Asia/Kolkata')`;
    const prior = (await db.query(
      `SELECT COUNT(*)::int AS closes, COALESCE(MAX(net_sales_paise), 0) AS best_paise, COALESCE(SUM(bills), 0)::int AS bills_total
         FROM day_closes WHERE business_id = $1 AND branch_id = $2 AND close_id < $3`, [businessId, branchId, closing.close_id])).rows[0];
    const days = (await db.query(
      `SELECT DISTINCT to_char(closed_at AT TIME ZONE ${tz}, 'YYYY-MM-DD') AS d FROM day_closes WHERE business_id = $1 AND branch_id = $2 ORDER BY d DESC LIMIT 120`, [businessId, branchId])).rows.map((r) => r.d);
    const outlet = (await db.query(`SELECT name FROM branches WHERE branch_id = $1`, [branchId])).rows[0]?.name || 'Your shop';
    const date = days[0];
    // the streak only counts once a day: a second closing on the same day does not repeat it
    const firstToday = (await db.query(
      `SELECT COUNT(*)::int AS n FROM day_closes WHERE business_id = $1 AND branch_id = $2 AND close_id < $3 AND to_char(closed_at AT TIME ZONE ${tz}, 'YYYY-MM-DD') = $4`, [businessId, branchId, closing.close_id, date])).rows[0].n === 0;
    const streak = firstToday ? streakOf(days) : 0;
    let told = 0;
    for (const c of cheersFor({ outlet, closing, before: { ...prior, streak_with_this: streak } })) {
      told += await notify(businessId, { category: 'cheer', type: `cheer_${c.key.split(':')[0]}`, severity: 'positive', title: c.title, body: c.body, branchId, route: '/day-close', dedupeKey: `cheer:${branchId}:${c.key}:${date}` }, db);
    }
    return told;
  } catch (e) { console.error('[cheer]', e.message); return 0; }
};

const OPENERS = [
  'the day is open for business. Here is to a good one.',
  'the first bill of the day is in. Off we go.',
  'the till has rung. A good start.'
];

/** After a bill is saved: the first sale of a trading day gets one friendly pop-up. Never throws, never waits for the bill. Cheap: stops at the first no. */
export const firstSaleCheer = async (db, businessId, branchId) => {
  try {
    const settings = await loadSettings(db, businessId);
    if (!settings.playful) return 0;
    const now = await tradingNow(db, businessId, settings.day_ends_at);
    const w = await windowOf(db, businessId, now.date, settings.day_ends_at);
    const n = (await db.query(`SELECT COUNT(*)::int AS n FROM invoices WHERE business_id = $1 AND branch_id = $2 AND status = 'ISSUED' AND created_at > $3::timestamptz`, [businessId, branchId, w.since])).rows[0].n;
    if (n !== 1) return 0;   // only the very first one; the dedupe key below also stops a second try
    const outlet = (await db.query(`SELECT name FROM branches WHERE branch_id = $1`, [branchId])).rows[0]?.name || 'Your shop';
    return await notify(businessId, { category: 'cheer', type: 'cheer_first', severity: 'positive', title: 'First sale of the day!', body: `${outlet}: ${OPENERS[hashOf(`${outlet}|${now.date}`) % OPENERS.length]}`, branchId, dedupeKey: `cheer:${branchId}:first:${now.date}` }, db);
  } catch (e) { console.error('[cheer]', e.message); return 0; }
};
