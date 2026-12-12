/* Mobile numbers: one way to compare them, whatever way they were typed. */

/** A phone as its last 10 digits ("+91 98765-43210" -> "9876543210"), or null if it can't be a mobile number. */
export const normalisePhone = (value) => {
  const digits = String(value ?? '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : null;
};

const MOBILE_SQL = `RIGHT(regexp_replace(COALESCE(phone, ''), '\\D', '', 'g'), 10)`;

export const findCustomerByPhone = async (db, businessId, phone) => {
  const mobile = normalisePhone(phone);
  if (!mobile) return null;
  return (await db.query(
    `SELECT customer_id, name, phone FROM customers WHERE business_id = $1 AND status = 'ACTIVE' AND ${MOBILE_SQL} = $2 ORDER BY customer_id LIMIT 1`,
    [businessId, mobile]
  )).rows[0] || null;
};

/**
 * The number to send a message to. An Indian mobile stays its last 10 digits (the sender adds 91, as always); a number written with another
 * country's code ("+971 50 123 4567") stays whole, so it is not cut to ten digits and given an Indian code. Null when it cannot be a mobile number.
 */
export const phoneForSend = (value) => {
  const raw = String(value ?? '').trim();
  const digits = raw.replace(/\D/g, '');
  if (raw.startsWith('+') && !digits.startsWith('91') && digits.length >= 8 && digits.length <= 15) return `+${digits}`;
  return normalisePhone(value);
};

/** The same with its country code, ready for wa.me and the providers (digits only, no plus). */
export const phoneForLink = (value, countryCode = '91') => {
  const d = phoneForSend(value);
  return d ? (d.startsWith('+') ? d.slice(1) : d.length === 10 ? `${countryCode}${d}` : d) : null;
};
