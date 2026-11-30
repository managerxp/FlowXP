/*
 * A new product may start with the pack photo from Open Food Facts (CC BY-SA: the screens that show it name them). The address is kept as
 * it is, so only that project's own picture servers are accepted; anything else a client sends is refused.
 */
const ALLOWED = /^https:\/\/images\.open(food|beauty|products|petfood)facts\.org\/images\/products\/[A-Za-z0-9_\-/]+(\.[A-Za-z0-9_-]+)*\.jpg$/;

export const isOpenFoodPhoto = (url) => typeof url === 'string' && url.length <= 300 && ALLOWED.test(url) && !url.includes('..');
