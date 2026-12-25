/** Smallest-first queue of (cost, item) pairs on typed arrays; an item may be in it more than once. */
export class Heap {
  private k = new Float32Array(1024); private v = new Uint32Array(1024); size = 0;
  push(key: number, item: number) {
    if (this.size === this.k.length) { const k = new Float32Array(this.size * 2), v = new Uint32Array(this.size * 2); k.set(this.k); v.set(this.v); this.k = k; this.v = v; }
    const { k, v } = this; let i = this.size++;
    while (i) { const p = (i - 1) >> 1; if (k[p] <= key) break; k[i] = k[p]; v[i] = v[p]; i = p; }
    k[i] = key; v[i] = item;
  }
  /** Takes the first item out; its cost is then in `cost`. */
  cost = 0;
  pop(): number {
    const { k, v } = this, top = v[0]; this.cost = k[0]; const n = --this.size;
    if (n) { const key = k[n], item = v[n]; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && k[c + 1] < k[c]) c++; if (k[c] >= key) break; k[i] = k[c]; v[i] = v[c]; i = c; } k[i] = key; v[i] = item; }
    return top;
  }
}
