/* A figure that rolls to its new value in 400 ms, then reads as plain text. Keeps the text around the number (₹, units) and its decimals; reduced motion shows the value at once. */
import { useEffect, useRef, useState } from 'react';

const NUM = /\d[\d,]*(\.\d+)?/;

export default function RollingNumber({ value }) {
  const text = String(value ?? '');
  const m = typeof value === 'string' || typeof value === 'number' ? text.match(NUM) : null;
  const target = m ? Number(m[0].replace(/,/g, '')) : 0;
  const [shown, setShown] = useState(m ? 0 : target);
  const from = useRef(0);
  useEffect(() => {
    if (!m) return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setShown(target); from.current = target; return undefined; }
    const start = from.current; const t0 = performance.now(); let raf;
    const step = (now) => {
      const p = Math.min(1, (now - t0) / 400);
      const v = start + (target - start) * (1 - (1 - p) ** 3);
      from.current = v; setShown(v);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!m) return text;
  const dec = (m[1] || '').length - 1;
  const d = Math.max(0, dec);
  const num = shown.toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d });
  return <span aria-label={text}>{text.replace(NUM, num)}</span>;
}
