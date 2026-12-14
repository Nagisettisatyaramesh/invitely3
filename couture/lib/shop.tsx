"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { call } from "./client";
import type { Customer, Product } from "./types";

type Line = { id: number; qty: number };
type Panel = "bag" | "search" | "menu" | null;
type Note = { text: string; action?: { label: string; run: () => void }; key: number };

type Shop = {
  ready: boolean;
  bag: Line[]; count: number; add: (p: Product, qty?: number, quiet?: boolean) => boolean; addAll: (ps: Product[]) => number; setQty: (id: number, qty: number) => void; remove: (id: number) => void; clear: () => void;
  wish: number[]; toggleWish: (p: Pick<Product, "id" | "name">) => void;
  recent: number[]; seen: (id: number) => void;
  user: Customer | null; setUser: (c: Customer | null) => void; signOut: () => Promise<void>; refreshUser: () => Promise<Customer | null>;
  panel: Panel; open: (p: Panel) => void; quick: Product | null; setQuick: (p: Product | null) => void;
  note: Note | null; say: (text: string, action?: Note["action"]) => void;
};
const Ctx = createContext<Shop | null>(null);
export const useShop = () => {
  const s = useContext(Ctx);
  if (!s) throw new Error("useShop must be used inside ShopProvider");
  return s;
};

const load = <T,>(k: string, d: T): T => {
  try {
    return (JSON.parse(localStorage.getItem("vvc_" + k) ?? "null") as T) ?? d;
  } catch {
    return d;
  }
};
const save = (k: string, v: unknown) => {
  try {
    localStorage.setItem("vvc_" + k, JSON.stringify(v));
  } catch {
    /* private browsing: the bag simply lasts for this visit */
  }
};

export function ShopProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [bag, setBag] = useState<Line[]>([]);
  const [wish, setWish] = useState<number[]>([]);
  const [recent, setRecent] = useState<number[]>([]);
  const [user, setUserState] = useState<Customer | null>(null);
  const [panel, open] = useState<Panel>(null);
  const [quick, setQuick] = useState<Product | null>(null);
  const [note, setNote] = useState<Note | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const signedIn = useRef(false);
  const wishRef = useRef<number[]>([]);

  const say = useCallback((text: string, action?: Note["action"]) => {
    setNote({ text, action, key: Date.now() });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setNote(null), 4600);
  }, []);

  const putWish = useCallback((ids: number[], push = true) => {
    wishRef.current = ids;
    setWish(ids);
    save("wish", ids);
    if (push && signedIn.current) call("PUT", "/shop/wishlist", { ids }).catch(() => {});
  }, []);

  /** Signing in merges the guest wishlist with the one saved in the account. */
  const setUser = useCallback(
    (c: Customer | null) => {
      setUserState(c);
      const was = signedIn.current;
      signedIn.current = Boolean(c);
      if (c && !was)
        call<number[]>("GET", "/shop/wishlist")
          .then((ids) => {
            const all = [...new Set([...wishRef.current, ...ids])];
            putWish(all, all.length !== ids.length);
          })
          .catch(() => {});
    },
    [putWish]
  );
  const refreshUser = useCallback(async () => {
    const c = (await call<{ customer: Customer | null }>("GET", "/shop/session").catch(() => ({ customer: null }))).customer;
    setUser(c);
    return c;
  }, [setUser]);

  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect -- saved state only exists in the browser */
    setBag(load<Line[]>("bag", []).filter((l) => l && l.id > 0 && l.qty > 0));
    wishRef.current = load<number[]>("wish", []);
    setWish(wishRef.current);
    setRecent(load<number[]>("recent", []));
    setReady(true);
    /* eslint-enable react-hooks/set-state-in-effect */
    refreshUser();
    const sync = (e: StorageEvent) => {
      if (e.key === "vvc_bag") setBag(load<Line[]>("bag", []));
      if (e.key === "vvc_wish") setWish((wishRef.current = load<number[]>("wish", [])));
    };
    addEventListener("storage", sync);
    return () => removeEventListener("storage", sync);
  }, [refreshUser]);

  const putBag = useCallback((b: Line[]) => {
    setBag(b);
    save("bag", b);
  }, []);

  const seen = useCallback((id: number) => {
    const r = [id, ...load<number[]>("recent", []).filter((x) => x !== id)].slice(0, 9);
    save("recent", r);
    setRecent(r);
  }, []);

  const value = useMemo<Shop>(
    () => ({
      ready, bag, wish, recent, user, panel, open, quick, setQuick, note, say, setUser, refreshUser,
      count: bag.reduce((s, l) => s + l.qty, 0),
      add: (p, qty = 1, quiet) => {
        const had = bag.find((l) => l.id === p.id)?.qty ?? 0, next = Math.min(p.stock, had + qty);
        if (next <= had) {
          if (quiet && had) return true; // buying now with every piece already in the bag
          say(p.stock < 1 ? "This saree is sold out." : `All ${p.stock} available ${p.stock === 1 ? "piece is" : "pieces are"} already in your bag.`);
          return false;
        }
        putBag(had ? bag.map((l) => (l.id === p.id ? { ...l, qty: next } : l)) : [...bag, { id: p.id, qty: next }]);
        setQuick(null);
        if (!quiet) open("bag");
        return true;
      },
      /** Several sarees in one go. Returns how many could really be added. */
      addAll: (ps) => {
        const next = bag.map((l) => ({ ...l }));
        let n = 0;
        for (const p of ps) {
          const l = next.find((x) => x.id === p.id);
          if ((l?.qty ?? 0) >= p.stock) continue;
          if (l) l.qty++;
          else next.push({ id: p.id, qty: 1 });
          n++;
        }
        if (n) {
          putBag(next);
          open("bag");
        }
        return n;
      },
      setQty: (id, qty) => putBag(bag.map((l) => (l.id === id ? { ...l, qty: Math.max(1, qty) } : l))),
      remove: (id) => putBag(bag.filter((l) => l.id !== id)),
      clear: () => putBag([]),
      toggleWish: (p) => {
        const on = !wish.includes(p.id);
        putWish(on ? [...wish, p.id] : wish.filter((x) => x !== p.id));
        say(on ? `${p.name} is saved to your wishlist.` : `${p.name} is no longer in your wishlist.`);
      },
      seen,
      signOut: async () => {
        await call("POST", "/auth/logout", {}).catch(() => {});
        setUser(null);
        putWish([], false);
      }
    }),
    [ready, bag, wish, recent, user, panel, quick, note, say, setUser, refreshUser, putBag, putWish, seen]
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Live details for saved ids. Undefined while loading, so callers can show a skeleton instead of a wrong "empty". */
export function useLines(ids: number[]) {
  const key = ids.join(",");
  const [got, set] = useState<{ key: string; items: Product[] }>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    if (!key) return;
    let live = true;
    call<Product[]>("GET", `/shop/lines?ids=${key}`).then(
      (items) => live && (set({ key, items }), setError(undefined)),
      (e: Error) => live && setError(e.message)
    );
    return () => {
      live = false;
    };
  }, [key]);
  // keep showing the previous details while a changed list loads
  const items = !key ? [] : got && (got.key === key || ids.every((id) => got.items.some((p) => p.id === id))) ? got.items : undefined;
  return { items, error };
}
