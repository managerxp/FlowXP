/*
 * Is this a phone or a tablet? The web app installs on computers only: phones and tablets get the FlowXP app, so they are never
 * offered a browser install. An iPad calls itself a Mac, so a "Mac" with a touch screen is a tablet. A Windows laptop with a
 * touch screen is a computer.
 */
export const isHandheld = (nav = globalThis.navigator) => {
  const ua = nav?.userAgent || '';
  return /android|iphone|ipad|ipod|mobile|silk|kindle/i.test(ua) || (/macintosh/i.test(ua) && nav?.maxTouchPoints > 1);
};
