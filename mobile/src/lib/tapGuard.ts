/* A quick second tap must not open the same screen twice. Pure, so it can be tested. */
export const repeatGuard = (ms = 700, now: () => number = Date.now) => {
  let last = ''; let at = 0;
  /** true when this is the same thing again, too soon to be meant */
  return (key: string): boolean => {
    const t = now(); const again = key === last && t - at < ms;
    if (!again) { last = key; at = t; }
    return again;
  };
};
