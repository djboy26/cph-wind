import { useEffect, useState } from 'react';
export function useNarrow(px = 760) {
  const [n, set] = useState(() => innerWidth < px);
  useEffect(() => { const f = () => set(innerWidth < px); addEventListener('resize', f); return () => removeEventListener('resize', f); }, [px]);
  return n;
}
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** For the screenshot harness: says when the picture is complete. */
export const tell = (o: object) => { (window as unknown as { __five: object }).__five = { ...(window as unknown as { __five?: object }).__five, ...o }; };
