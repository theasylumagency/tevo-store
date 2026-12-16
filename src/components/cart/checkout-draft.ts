/** Keep only editable checkout fields in the current tab. Wallet tokens never enter this draft. */
const fields = ["name","phone","email","comment","deliveryMethod","region","city","destinationId","postalCode","address","pickupId","paymentChoice","loanMonth","loanType","sheetTotal","terms","termsVersion"] as const;
export type CheckoutDraft = Partial<Record<typeof fields[number],string>>;

export function readDraft(key:string, attempt:string | null): CheckoutDraft {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) || "null");
    if (!saved || (saved.attempt && saved.attempt !== attempt)) return {};
    return Object.fromEntries(fields.filter(k => typeof saved.fields?.[k] === "string").map(k => [k,saved.fields[k]]));
  } catch { return {}; }
}

// A choice can be made in the cart, before the checkout form exists.
export function saveDestination(key:string, attempt:string | null, destinationId:string, postalCode:string) {
  const fields = {...readDraft(key,attempt), destinationId, postalCode};
  try { sessionStorage.setItem(key,JSON.stringify({attempt,fields})); } catch { /* private storage */ }
}

export function saveDraft(key:string, attempt:string | null, form:HTMLFormElement) {
  const previous = readDraft(key,attempt);
  const values = Object.fromEntries(fields.map(name => {
    const control = form.elements.namedItem(name) as HTMLInputElement | RadioNodeList | null;
    // Re-quoting temporarily unmounts dependent controls. Keep the confirmed choice.
    if (!control && (name === "destinationId" || name === "postalCode" || name === "region" || name === "city")) {
      return [name, previous[name] ?? ""];
    }
    const value = name === "terms" ? ((control as HTMLInputElement)?.checked ? "on" : "") : control?.value ?? "";
    return [name,value];
  }));
  try { sessionStorage.setItem(key,JSON.stringify({attempt,fields:values})); } catch { /* private storage */ }
}

export function releaseDraft(key:string, id:string, settled:boolean) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) || "null");
    if (saved?.attempt !== id) return;
    if (settled) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key,JSON.stringify({...saved,attempt:null}));
  } catch { /* private storage */ }
}
