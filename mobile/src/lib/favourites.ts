/* The products this person has put a heart on, per business, kept on this phone. The till shows them under their own chip. */
import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { kvGet, kvSet } from './local.ts';

export function useFavourites(businessId: number | string | null | undefined): [number[], (productId: number) => void] {
  const [ids, setIds] = useState<number[]>([]);
  const key = `fav:${businessId}`;
  // read again each time the screen comes back: a heart tapped on a product page shows on the till
  useFocusEffect(useCallback(() => { void kvGet(key).then((v) => setIds(v ? (JSON.parse(v) as number[]) : [])).catch(() => {}); }, [key]));
  const toggle = (id: number) => { const next = ids.includes(id) ? ids.filter((x) => x !== id) : [id, ...ids]; setIds(next); void kvSet(key, JSON.stringify(next)).catch(() => {}); };
  return [ids, toggle];
}
