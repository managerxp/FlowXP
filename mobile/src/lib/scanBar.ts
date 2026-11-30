import { workshopOn } from './workshopExtras.ts';

/* Which shops get the big Scan button in the middle of the phone's bar: the ones that sell scanned goods on the standard till.
   (Salon, pharmacy and wholesale have their own tills; a restaurant works by the table; a garage by its job cards.) */
export const hasScanBar = (b: Parameters<typeof workshopOn>[0] & { business_type?: string | null } | null | undefined): boolean =>
  ['RETAIL', 'SUPERMARKET', 'CLOTHING'].includes(b?.business_type ?? '') || (b?.business_type === 'AUTO_PARTS' && !workshopOn(b));
