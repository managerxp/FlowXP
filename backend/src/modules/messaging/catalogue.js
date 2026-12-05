/*
 * What a business sees under Messaging: the WhatsApp messages FlowXP already sends for it, each with a sample of what the customer receives.
 * A business cannot create or change these: the wording is fixed and approved by WhatsApp, and only the values (names, amounts, dates) are filled in.
 *
 * LIVE is the list of templates that really exist in Meta. A template that is written in templates.js but not created in Meta yet is NOT shown, because
 * the business would be shown a message that cannot be sent. When a new template is created in Meta, add its kind here and give it an INFO entry.
 */
import { TEMPLATES, closingLine, kindsForType } from './templates.js';

export const LIVE = ['BILL', 'UPI_PAYMENT', 'LOYALTY_POINTS', 'LOYALTY_NEXT', 'GYM_EXPIRY', 'GYM_PAYMENT_DUE', 'JOB_RECEIVED', 'JOB_READY'];

const POWERED = 'Powered by FlowXP';
const BILLING = 'Billing powered by FlowXP';
const INFO = {
  BILL:            { title: 'Your bill', when: 'Sent when you share a bill on WhatsApp.', footer: BILLING, buttons: ['View Bill', 'Rate Us'] },
  UPI_PAYMENT:     { title: 'Pay by UPI', when: 'Sent instead of the bill when money is still due and you have saved your UPI ID.', footer: BILLING, buttons: ['Pay by UPI', 'Rate Us'] },
  LOYALTY_POINTS:  { title: 'Points earned', when: 'Sent after a bill that earns loyalty points.', footer: POWERED, buttons: [] },
  LOYALTY_NEXT:    { title: 'Next visit reward', when: 'An offer: sent only to customers who have not opted out.', footer: POWERED, buttons: [] },
  GYM_EXPIRY:      { title: 'Membership ending soon', when: 'Sent before a member’s plan ends.', footer: POWERED, buttons: [] },
  GYM_PAYMENT_DUE: { title: 'Payment reminder', when: 'Sent when a member’s payment is due.', footer: POWERED, buttons: [] },
  JOB_RECEIVED:    { title: 'Job card', when: 'Sent when a job card is opened, and again when the estimate is sent.', footer: POWERED, buttons: [] },
  JOB_READY:       { title: 'Vehicle ready', when: 'Sent when the vehicle is ready to collect.', footer: POWERED, buttons: [] }
};

/** Made-up customer and figures, so a business sees the shape of the message and never someone's real details. */
const SAMPLE = {
  name: 'Priya', total: '₹1,250.00', amount: '₹1,250.00', number: 'INV-0042', when: '5 Dec 2026, 6:30 pm', status: 'Paid in full', services: 'Your order',
  reward: 'coffee', earned: '12', balance: '86', plan: 'Monthly plan', date: '31 Dec 2026',
  job_no: 'JC-0021', vehicle: 'Honda City', reg: 'KA 01 AB 1234', odometer: '48,200 km', complaint: 'Brake noise'
};

/** The messages for one kind of business, in the order WhatsApp would show them. `body` keeps WhatsApp's own marks (*bold*, _italic_) for the screen to draw. */
export const catalogueFor = ({ businessType, businessName, shopFooter }) => {
  const values = { ...SAMPLE, business: businessName || 'Your shop', closing: closingLine(businessType, shopFooter) };
  return kindsForType(businessType).filter((k) => LIVE.includes(k)).map((kind) => {
    const t = TEMPLATES[kind];
    const info = INFO[kind];
    return { kind, title: info.title, when: info.when, promo: t.promo, footer: info.footer, buttons: info.buttons, body: (t.body || t.text)(values) };
  });
};
