/*
 * What the phone app shows to buy: the plans and add-ons with the price for the channel Super Admin chose
 * (platform setting 'phone_pricing': show_prices on/off, show_as 'MOBILE' = phone only or 'BUNDLE' = website plus phone).
 * Off by default: a price with a Buy button that does nothing yet is worse than no price.
 */
import pool from '../config/database.js';
import { getPlatformSetting } from './platformSettings.js';

export const PHONE_PRICING_DEFAULT = { show_prices: false, show_as: 'MOBILE' };

export const phonePricing = async () => {
  const saved = (await getPlatformSetting('phone_pricing'))?.value || {};
  return { show_prices: saved.show_prices === true, show_as: saved.show_as === 'BUNDLE' ? 'BUNDLE' : 'MOBILE' };
};

/** The shown price of an item on a channel; 0 or missing = not set. */
const priceOn = (row, channel) => Number(channel === 'BUNDLE' ? row.price_bundle_yearly_paise : row.price_mobile_yearly_paise) || 0;
const productOn = (row, channel) => (channel === 'BUNDLE' ? row.play_product_bundle : row.play_product_mobile) || null;

export const phoneOffer = async ({ businessId, businessType, planCode }) => {
  const { show_prices: show, show_as: channel } = await phonePricing();
  if (!show) return { show: false };
  const plans = (await pool.query(
    `SELECT plan_code, name, description, features, price_bundle_yearly_paise, price_mobile_yearly_paise, play_product_bundle, play_product_mobile
     FROM plans WHERE is_active AND is_public AND plan_code <> 'TRIAL' ORDER BY sort_order`)).rows;
  const addons = (await pool.query(
    `SELECT a.addon_key, a.name, a.description, a.price_bundle_yearly_paise, a.price_mobile_yearly_paise, a.play_product_bundle, a.play_product_mobile,
            COALESCE((SELECT o.enabled FROM business_feature_overrides o WHERE o.business_id = $1 AND o.feature_key = a.addon_key
                      AND (o.expires_at IS NULL OR o.expires_at > CURRENT_TIMESTAMP) LIMIT 1), FALSE) AS owned
     FROM addons a WHERE a.is_active AND (a.business_types IS NULL OR $2 = ANY(a.business_types)) ORDER BY a.sort_order`, [businessId, businessType])).rows;
  const shape = (row) => ({ price_yearly_paise: priceOn(row, channel), on_request: priceOn(row, channel) === 0, play_product_id: productOn(row, channel) });
  return {
    show: true, channel,
    plans: plans.map((p) => ({ plan_code: p.plan_code, name: p.name, description: p.description, features: p.features, current: p.plan_code === planCode, ...shape(p) })),
    addons: addons.map((a) => ({ addon_key: a.addon_key, name: a.name, description: a.description, owned: a.owned, ...shape(a) }))
  };
};
