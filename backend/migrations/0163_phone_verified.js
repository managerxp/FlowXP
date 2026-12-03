/*
 * Trial signup confirms the mobile number with a WhatsApp code (FlowXP's own number, the flow_otp template); the email is
 * confirmed later from inside the account. users.phone_verified_at is when the number was confirmed (NULL = not yet).
 * Only an addition: no existing row changes.
 */
export const up = async (client) => {
  await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS phone_verified_at TIMESTAMPTZ`);
};
