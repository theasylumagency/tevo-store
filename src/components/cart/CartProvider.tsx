"use client";

import { createContext, useCallback, useContext, useMemo, useSyncExternalStore, useEffect, useState } from "react";

import { resumeCheckoutAction } from "@/app/actions/checkout";
import type { CheckoutRecovery } from "@/lib/orders/checkout-recovery";
import { releaseDraft } from "./checkout-draft";

/** Display snapshot only. Prices are always re-quoted on the server before an order is created. */
export interface CartItem {
  productId: string;
  slug: string;
  name: string;
  price: number | null;   // GEL, for display
  image: string | null;
  qty: number;
}

export type CartDestination = {id:string;code:string};

interface CartApi {
  destination?: CartDestination;
  setDestination: (choice:CartDestination) => void;
  items: CartItem[];
  ready: boolean;
  count: number;
  add: (item: Omit<CartItem, "qty">, qty?: number) => void;
  setQty: (productId: string, qty: number) => void;
  remove: (productId: string) => void;
  draftKey: string;
  checkoutId: string | null;
  recovery: CheckoutRecovery | null;
  claimCheckout: (submitted: string) => Promise<string>;
  refreshCheckout: () => void;
  replace: (items: CartItem[], fromQuote?: boolean) => void;
}

interface Basket {
  items: CartItem[];
  checkoutId:string | null;
  // Quantities still in the cart from the submitted basket, excluding later additions.
  submitted?: Record<string,number>;
}
const Ctx = createContext<CartApi | null>(null);
const EMPTY: Basket = {items:[],checkoutId:null};
const listeners = new Set<() => void>();
const cache = new Map<string,{raw:string | null; basket:Basket}>();

function read(key:string): Basket {
  let raw: string | null;
  try { raw = localStorage.getItem(key); } catch { return cache.get(key)?.basket ?? EMPTY; }
  const hit = cache.get(key);
  if (hit?.raw === raw) return hit.basket;
  let basket = EMPTY;
  try {
    const value = JSON.parse(raw ?? "null");
    if (Array.isArray(value)) basket = {items:value,checkoutId:null}; // Existing carts.
    else if (Array.isArray(value?.items)) basket = {items:value.items,checkoutId:value.checkoutId ?? null,submitted:value.submitted};
  } catch { /* invalid local copy */ }
  cache.set(key,{raw,basket});
  return basket;
}

// Serialize short read/modify/write operations across tabs. Keep the receipt and item changes in one write.
async function update(key:string, edit:(current:Basket) => Basket, durable = false) {
  const commit = () => {
    const current = read(key);
    const basket = edit(current);
    if (basket !== current) {
      const raw = JSON.stringify(basket);
      try { localStorage.setItem(key,raw); }
      catch (error) { if (durable) throw error; }
      cache.set(key,{raw,basket});
      listeners.forEach(cb => cb());
    }
    return basket;
  };
  return navigator.locks ? navigator.locks.request(key,commit) : commit();
}

function capSubmitted(b:Basket, productId:string, qty:number) {
  if (!b.submitted || !Object.hasOwn(b.submitted,productId)) return b.submitted;
  return {...b.submitted,[productId]:Math.max(0,Math.min(qty,b.submitted[productId]))};
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => { listeners.delete(cb); window.removeEventListener("storage", cb); };
}
const noop = () => () => {};

export function CartProvider({ storeId, children }: { storeId: string; children: React.ReactNode }) {
  const key = `cart:${storeId}`, draftKey = `checkout-draft:${storeId}`;
  const {items, checkoutId} = useSyncExternalStore(subscribe, () => read(key), () => EMPTY);
  const ready = useSyncExternalStore(noop, () => true, () => false);
  // Cart and checkout can remain mounted in separate React Activities. Share the
  // current choice without putting it in the cross-tab localStorage basket.
  const [destination,setDestination] = useState<CartDestination>();
  const [checked,setChecked] = useState<{id:string; result:CheckoutRecovery} | null>(null);
  const [revision,setRevision] = useState(0);
  const refreshCheckout = useCallback(() => setRevision(n => n+1), []);
  const claimCheckout = useCallback(async (submitted:string) => {
    const basket = await update(key, current => {
      if (current.checkoutId && !(checked?.id === current.checkoutId && checked.result.state === "missing")) return current;
      if ((checkoutId && checkoutId !== current.checkoutId) || submitted !== JSON.stringify(current.items.map(({productId,qty}) => ({productId,qty})))) {
        throw new Error("Checkout cart changed");
      }
      return {...current,checkoutId:current.checkoutId ?? crypto.randomUUID(),submitted:Object.fromEntries(current.items.map(i => [i.productId,i.qty]))};
    }, true);
    return basket.checkoutId!;
  }, [key,checkoutId,checked]);

  useEffect(() => {
    // Migrate an in-flight receipt created by an older checkout in this tab.
    let id: string | null;
    try { id = sessionStorage.getItem("checkout-attempt"); } catch { return; }
    if (!id) return;
    void update(key,b => b.checkoutId ? b : {...b,checkoutId:id}, true)
      .then(() => sessionStorage.removeItem("checkout-attempt")).catch(() => {});
  }, [key]);

  useEffect(() => {
    if (!checkoutId) return;
    const id = checkoutId;
    let stopped = false, checking = false;
    let timer: ReturnType<typeof setTimeout>;
    async function check() {
      clearTimeout(timer);
      if (checking || stopped || document.hidden) return;
      checking = true;
      try {
        const result = await resumeCheckoutAction(id);
        if (stopped) return;
        if (result.state === "settled" || result.state === "declined") {
          const purchased = new Map(result.state === "settled" ? result.items.map(i => [i.productId,i.qty] as const) : []);
          await update(key,b => b.checkoutId !== id ? b : {checkoutId:null,
            items:b.items.map(i => ({...i,qty:i.qty - Math.min(purchased.get(i.productId) ?? 0, b.submitted?.[i.productId] ?? Infinity)})).filter(i => i.qty > 0)}, true);
          releaseDraft(draftKey,id,result.state === "settled");
          if (result.state === "settled") setDestination({id:"",code:""});
        } else setChecked({id,result});
      } catch {
        if (!stopped) setChecked({id,result:{state:"pending"}});
      } finally {
        checking = false;
        if (!stopped) timer = setTimeout(check,12000);
      }
    }
    void check();
    window.addEventListener("pageshow",check);
    window.addEventListener("focus",check);
    document.addEventListener("visibilitychange",check);
    return () => {
      stopped = true; clearTimeout(timer);
      window.removeEventListener("pageshow",check);
      window.removeEventListener("focus",check);
      document.removeEventListener("visibilitychange",check);
    };
  }, [key,draftKey,checkoutId,revision]);

  const api = useMemo<CartApi>(() => ({
    items, ready, checkoutId, draftKey, claimCheckout, refreshCheckout, destination, setDestination,
    recovery:checked && checked.id === checkoutId ? checked.result : null,
    count:items.reduce((s,i) => s+i.qty,0),
    add:(item,qty=1) => void update(key,b => ({...b,items:b.items.some(i => i.productId===item.productId)
      ? b.items.map(i => i.productId===item.productId ? {...i,...item,qty:i.qty+qty} : i) : [...b.items,{...item,qty}]})),
    setQty:(id,qty) => void update(key,b => ({...b,submitted:capSubmitted(b,id,qty),items:qty<=0 ? b.items.filter(i=>i.productId!==id)
      : b.items.map(i=>i.productId===id ? {...i,qty} : i)})),
    remove:id => void update(key,b => ({...b,submitted:capSubmitted(b,id,0),items:b.items.filter(i=>i.productId!==id)})),
    // A quote can arrive after another tab has changed the cart or reserved the last unit.
    replace:async (next,fromQuote=false) => {
      const snapshot = read(key);
      if (snapshot.items !== items) return;
      if (fromQuote && snapshot.checkoutId) {
        // A form validation error may leave a key with no order. An actual hold may itself reduce available stock.
        if (checked?.id !== snapshot.checkoutId || checked.result.state !== "missing") return;
        const receipt = await resumeCheckoutAction(snapshot.checkoutId).catch(() => null);
        if (receipt?.state !== "missing") return;
      }
      await update(key,b => b === snapshot ? {...b,items:next} : b);
    },
  }), [key,items,ready,checkoutId,draftKey,checked,claimCheckout,refreshCheckout,destination]);

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useCart() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useCart outside CartProvider");
  return c;
}
