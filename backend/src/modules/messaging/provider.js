/*
 * The one place FlowXP talks to a messaging provider. Plain fetch, no SDK.
 *
 *   log            sends nothing; the message is recorded as SKIPPED (development, or "not set up yet")
 *   whatsapp_cloud Meta WhatsApp Cloud API. Business-initiated WhatsApp must use approved templates,
 *                  so it sends the template named in templates.js with the message's parameters.
 *   twilio         Twilio Messages API: SMS, or WhatsApp when the channel asks for it.
 *
 * Everything else depends only on deliver()'s shape, so setProvider() swaps in a test double.
 */
import config from '../../config/env.js';
import { getPlatformSetting } from '../platformSettings.js';

const TIMEOUT_MS = 20000;

export class MessageError extends Error {
  constructor(message) { super(message); this.name = 'MessageError'; }
}

/* The admin's Settings → Messaging screen wins when it has been filled in; otherwise
   the .env values, so an install with nothing saved there behaves exactly as before.
   Resolved fresh per call (not cached) — messages go out one at a time, not in a hot loop. */
const resolveConfig = async () => {
  const saved = await getPlatformSetting('messaging').catch(() => null);
  const db = saved?.value;
  return {
    provider: db?.provider || config.messaging.provider,
    whatsappToken: db?.whatsappToken || config.messaging.whatsappToken,
    whatsappPhoneId: db?.whatsappPhoneId || config.messaging.whatsappPhoneId,
    whatsappLanguage: db?.whatsappLanguage || config.messaging.whatsappLanguage,
    whatsappVerifyToken: db?.whatsappVerifyToken || config.messaging.whatsappVerifyToken,
    whatsappAppSecret: db?.whatsappAppSecret || config.messaging.whatsappAppSecret,
    twilioSid: db?.twilioSid || config.messaging.twilioSid,
    twilioToken: db?.twilioToken || config.messaging.twilioToken,
    twilioFrom: db?.twilioFrom || config.messaging.twilioFrom,
    twilioWhatsappFrom: db?.twilioWhatsappFrom || config.messaging.twilioWhatsappFrom,
    countryCode: db?.countryCode || config.messaging.countryCode
  };
};

/** What Meta's callbacks are checked against: the text typed into Meta's webhook screen, and the app secret that signs every callback. */
export const webhookSecrets = async () => { const c = await resolveConfig(); return { verifyToken: c.whatsappVerifyToken, appSecret: c.whatsappAppSecret }; };

/** A mobile to E.164 without the plus. A number written with its own country code ("+971 50 123 4567") is used as it is; a bare 10-digit number gets the platform default (India, 91). */
export const toE164 = (phone, countryCode = config.messaging.countryCode) => {
  const raw = String(phone ?? '').trim();
  const digits = raw.replace(/\D/g, '');
  if (raw.startsWith('+')) return digits;
  return digits.length === 10 ? `${countryCode}${digits}` : digits;
};

const post = async (url, { headers, body }) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, { method: 'POST', headers, body, signal: controller.signal });
    const data = await response.json().catch(() => ({}));
    return { ok: response.ok, status: response.status, data };
  } catch (error) {
    throw new MessageError(error.name === 'AbortError' ? 'The messaging service took too long to answer' : 'Could not reach the messaging service');
  } finally {
    clearTimeout(timer);
  }
};

/* A PDF for the template's document header: uploaded to WhatsApp first, then referenced by the id it returns. */
const uploadDocument = async ({ buffer, filename }, cfg) => {
  const form = new FormData();
  form.append('messaging_product', 'whatsapp');
  form.append('type', 'application/pdf');
  form.append('file', new Blob([buffer], { type: 'application/pdf' }), filename);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const r = await fetch(`https://graph.facebook.com/${config.messaging.whatsappApiVersion}/${cfg.whatsappPhoneId}/media`, { method: 'POST', headers: { authorization: `Bearer ${cfg.whatsappToken}` }, body: form, signal: controller.signal });
    const data = await r.json().catch(() => ({}));
    if (!r.ok || !data.id) throw new MessageError(data?.error?.message || 'WhatsApp refused the PDF');
    return data.id;
  } catch (error) {
    if (error instanceof MessageError) throw error;
    throw new MessageError(error.name === 'AbortError' ? 'The messaging service took too long to answer' : 'Could not reach the messaging service');
  } finally { clearTimeout(timer); }
};

const whatsappCloud = async ({ channel, to, template, document }, cfg) => {
  if (channel !== 'WHATSAPP') return { status: 'SKIPPED', note: 'SMS is not available with this provider' };
  const mediaId = document ? await uploadDocument(document, cfg) : null;
  const { ok, data } = await post(`https://graph.facebook.com/${config.messaging.whatsappApiVersion}/${cfg.whatsappPhoneId}/messages`, {
    headers: { 'content-type': 'application/json', authorization: `Bearer ${cfg.whatsappToken}` },
    body: JSON.stringify({
      messaging_product: 'whatsapp', to: toE164(to, cfg.countryCode), type: 'template',
      template: {
        name: template.name, language: { code: template.lang || cfg.whatsappLanguage },
        components: [
          ...(template.header ? [{ type: 'header', parameters: [{ type: 'text', text: String(template.header) }] }] : []),
          ...(mediaId ? [{ type: 'header', parameters: [{ type: 'document', document: { id: mediaId, filename: document.filename } }] }] : []),
          { type: 'body', parameters: template.params.map((text, i) => ({ type: 'text', ...(template.paramNames ? { parameter_name: template.paramNames[i] } : {}), text: String(text) })) },
          // a "View Bill" style button whose address ends in a variable: the value is what goes after the fixed part of the address
          ...(template.buttons || []).map((text, i) => ({ type: 'button', sub_type: 'url', index: String(i), parameters: [{ type: 'text', text: String(text) }] }))
        ]
      }
    })
  });
  if (!ok) throw new MessageError(data?.error?.message || 'WhatsApp refused the message');
  return { status: 'SENT', providerId: data?.messages?.[0]?.id ?? null };
};

const twilio = async ({ channel, to, text }, cfg) => {
  const { twilioSid, twilioToken, twilioFrom, twilioWhatsappFrom } = cfg;
  const wa = channel === 'WHATSAPP';
  if (wa && !twilioWhatsappFrom) return { status: 'SKIPPED', note: 'No Twilio WhatsApp sender is set up' };
  const form = new URLSearchParams({
    To: `${wa ? 'whatsapp:' : ''}+${toE164(to, cfg.countryCode)}`,
    From: wa ? `whatsapp:${twilioWhatsappFrom}` : twilioFrom,
    Body: text
  });
  const { ok, data } = await post(`https://api.twilio.com/2010-04-01/Accounts/${twilioSid}/Messages.json`, {
    headers: { 'content-type': 'application/x-www-form-urlencoded', authorization: `Basic ${Buffer.from(`${twilioSid}:${twilioToken}`).toString('base64')}` },
    body: form.toString()
  });
  if (!ok) throw new MessageError(data?.message || 'Twilio refused the message');
  return { status: 'SENT', providerId: data?.sid ?? null };
};

const DRIVERS = {
  log: async () => ({ status: 'SKIPPED', note: 'No messaging provider is set up, so nothing was sent' }),
  whatsapp_cloud: whatsappCloud,
  twilio
};

let override = null;
/** Tests: replace the provider with `(message) => ({ status, providerId })`; null restores the real one. */
export const setProvider = (fn) => { override = fn; };

export const providerName = async () => (override ? 'test' : (await resolveConfig()).provider);
/** FlowXP's own WhatsApp number (the .env or Settings > Messaging), for FlowBook to send from; null unless the provider is the WhatsApp Cloud API. */
export const platformWhatsapp = async () => {
  const cfg = await resolveConfig();
  return cfg.provider === 'whatsapp_cloud' && cfg.whatsappToken && cfg.whatsappPhoneId ? { phoneNumberId: cfg.whatsappPhoneId, token: cfg.whatsappToken } : null;
};
/** True when messages really go somewhere. */
export const isConnected = async () => Boolean(override) || (await resolveConfig()).provider !== 'log';
/** Which channels the provider can carry. */
export const channelsAvailable = async () => {
  if (override) return ['WHATSAPP', 'SMS'];
  const cfg = await resolveConfig();
  if (cfg.provider === 'whatsapp_cloud') return ['WHATSAPP'];
  if (cfg.provider === 'twilio') return cfg.twilioWhatsappFrom ? ['SMS', 'WHATSAPP'] : ['SMS'];
  return [];
};

/**
 * @param message { channel, to, kind, text, template: { name, params } }
 * @returns { status: 'SENT'|'SKIPPED', providerId?, note? }; throws MessageError when the provider refuses
 */
export const deliver = async (message) => {
  if (override) return override(message);
  const cfg = await resolveConfig();
  return (DRIVERS[cfg.provider] ?? DRIVERS.log)(message, cfg);
};
