/*
 * Today in India (YYYY-MM-DD), for the places that have no business at hand or cannot wait for the database.
 * On its own file so that code with no database of its own (loyaltyEngine) can use it without opening one.
 */
export const indiaDate = (at = new Date()) => at.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
