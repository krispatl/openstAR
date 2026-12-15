export type Listener<T> = (payload: T) => void;

/** Minimal typed event emitter. */
export class Emitter<Events extends { [K in keyof Events]: unknown }> {
  private map = new Map<keyof Events, Set<Listener<any>>>();

  on<K extends keyof Events>(type: K, fn: Listener<Events[K]>): () => void {
    let set = this.map.get(type);
    if (!set) this.map.set(type, (set = new Set()));
    set.add(fn);
    return () => this.off(type, fn);
  }

  once<K extends keyof Events>(type: K, fn: Listener<Events[K]>): () => void {
    const off = this.on(type, (p) => {
      off();
      fn(p);
    });
    return off;
  }

  off<K extends keyof Events>(type: K, fn: Listener<Events[K]>): void {
    this.map.get(type)?.delete(fn);
  }

  emit<K extends keyof Events>(type: K, payload: Events[K]): void {
    const set = this.map.get(type);
    if (!set) return;
    for (const fn of [...set]) {
      try {
        fn(payload);
      } catch (e) {
        console.error(`[tether] listener for "${String(type)}" threw`, e);
      }
    }
  }

  /** resolves on the next emission of `type` */
  next<K extends keyof Events>(type: K): Promise<Events[K]> {
    return new Promise((res) => this.once(type, res));
  }

  clear(): void {
    this.map.clear();
  }
}
