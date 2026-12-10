"use client";

import Image from "next/image";
import { WalletButtons, type WalletSettings } from "./WalletButtons";
import { loadPaymentScript } from "./payment-scripts";
import type { LoanTerms, WalletKind } from "@/lib/payments/types";
import Link from "next/link";
import { useDecisionSignals } from "@/components/analytics/DecisionSignals";
import { reportDecisionEvent } from "@/lib/analytics/client";
import { useActionState, useEffect, useRef, useState } from "react";
import { placeOrderAction, resumeCheckoutAction, type CheckoutState } from "@/app/actions/checkout";
import type { DeliveryMethod, PaymentMethod } from "@/config/store";
import { t, type MessageKey } from "@/i18n";
import { formatTetri } from "@/lib/money";
import ui from "@/components/storefront/foundation.module.css";
import { useCart } from "./CartProvider";
import { CartThumbnail, QuoteFeedback, Totals, useQuote } from "./CartView";
import { cartCopy } from "./cartCopy";
import { EmptyCart, PurchaseLoading } from "./PurchaseStates";
import styles from "./purchase.module.css";

interface Props {
  paymentMethods: PaymentMethod[];
  deliveryMethods: DeliveryMethod[];
  regions: readonly string[];
  testMode: boolean;
  installments: {id:string; bank:string}[];
  loanClientId?:string;
  wallets:WalletSettings;
  storeName:string;
  termsVersion: string;
}

export function CheckoutForm({ paymentMethods, deliveryMethods, regions, testMode, installments, wallets, storeName, loanClientId, termsVersion }: Props) {
  const cart = useCart();
  const [state, action, pending] = useActionState<CheckoutState, FormData>(placeOrderAction, {});
  const { quote, notes, loading, failed, retry, canCheckout, pricePending, stockPending } = useQuote(state.quote);
  const formRef = useRef<HTMLFormElement>(null);
  const attemptRef = useRef<HTMLInputElement>(null);
  const walletDraft = useRef<FormData | null>(null);
  const [recovering, setRecovering] = useState(false);
  const clearCart = cart.clear;
  useEffect(() => {
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    async function check() {
      let id: string | null;
      try { id = sessionStorage.getItem("checkout-attempt"); } catch { return; }
      if (!id) return;
      try {
        const result = await resumeCheckoutAction(id);
        if (disposed) return;
        if (result.url) {
          sessionStorage.removeItem("checkout-attempt");
          clearCart();
          window.location.assign(result.url);
          return;
        }
        if (result.state === "declined") {
          sessionStorage.removeItem("checkout-attempt");
          if (attemptRef.current) attemptRef.current.value = "";
        }
        setRecovering(result.state === "pending");
        if (result.state === "pending") timer = setTimeout(check, 6000);
      } catch {
        if (!disposed) timer = setTimeout(check, 10000);
      }
    }
    void check();
    return () => { disposed = true; clearTimeout(timer); };
  }, [clearCart, state]);
  const v = state.values ?? {};
  const [delivery, setDelivery] = useState<DeliveryMethod>((v.deliveryMethod as DeliveryMethod) || deliveryMethods[0]);
  const [payment, setPayment] = useState<PaymentMethod>((v.paymentMethod as PaymentMethod) || paymentMethods[0]);
  const [installment,setInstallment] = useState(installments[0]?.id ?? "");
  const [loan,setLoan] = useState<(LoanTerms & {total:number}) | null>(null);
  const [walletBusy,setWalletBusy] = useState(false);
  const [paymentMessage,setPaymentMessage] = useState("");
  const paymentChoices = paymentMethods.flatMap<{method:PaymentMethod;provider:Props["installments"][number]|null}>(method => method === "installment"
    ? installments.map(provider => ({method,provider})) : [{method,provider:null}]);
  const [addressDraft, setAddressDraft] = useState({ region: v.region ?? "", city: v.city ?? "", address: v.address ?? "" });

  useEffect(() => {
    if (state.ok && state.redirectUrl) {
      try { sessionStorage.removeItem("checkout-attempt"); } catch { /* storage unavailable */ }
      cart.clear();
      window.location.assign(state.redirectUrl);   // may be the bank's domain
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.ok, state.redirectUrl]);

  useEffect(() => {
    if (state.resetAttempt) {
      try { sessionStorage.removeItem("checkout-attempt"); } catch { /* storage unavailable */ }
      if (attemptRef.current) attemptRef.current.value = "";
    }
    if (state.fieldErrors) formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    else if (state.formError) formRef.current?.querySelector<HTMLElement>("#checkout-error")?.focus();
  }, [state]);

  const deliveryPending = delivery === "delivery" && quote?.deliveryFee === null;
  useDecisionSignals(cart.ready && cart.items.length > 0 ? [
    "checkout_view",
    ...(deliveryPending ? ["checkout_delivery_unknown" as const] : []),
    ...(!delivery || !payment ? ["checkout_method_unavailable" as const] : []),
    ...(state.fieldErrors ? ["checkout_validation_error" as const] : []),
    ...(state.formError ? ["checkout_server_error" as const] : []),
  ] : []);

  if (!cart.ready) return <PurchaseLoading checkout />;
  if (recovering) return <p role="status" className={ui.notice}>{t("checkout.error.reservation_pending")}</p>;
  if (!cart.items.length && !state.ok) {
    return <div className={styles.cartBody}>
      {notes.map((note) => <p key={note} className={ui.notice}>{t(note)}</p>)}
      <EmptyCart />
    </div>;
  }

  const err = (k: string) => state.fieldErrors?.[k];
  const field = styles.field;
  const blocked = walletBusy || pending || Boolean(state.ok) || !canCheckout || !delivery || deliveryPending || (delivery==="pickup" && Boolean(quote?.tariff) && !quote?.tariff?.pickupPoints?.length);
  const fieldsDisabled = walletBusy || pending || Boolean(state.ok);
  const total = (quote?.subtotal ?? 0) + (delivery === "delivery" ? quote?.deliveryFee ?? 0 : 0);
  const needsLoan = payment === "installment" && installment === "bog";
  function ensureId() {
    if (attemptRef.current && !attemptRef.current.value) {
      let id = crypto.randomUUID() as string;
      try { id = sessionStorage.getItem("checkout-attempt") || id; sessionStorage.setItem("checkout-attempt",id); } catch { /* in-memory retry */ }
      attemptRef.current.value = id;
    }
  }
  function validateWallet() {
    if (!formRef.current?.reportValidity()) return false;
    ensureId();
    walletDraft.current = new FormData(formRef.current);
    return true;
  }
  async function payWallet(kind:WalletKind, bank:string, token?:string) {
    const data = walletDraft.current;
    if (!data) return {formError:"checkout.error.required" as const};
    data.set("paymentMethod","card"); data.delete("bankProvider"); data.delete("loanMonth"); data.delete("loanType");
    data.set("walletKind",kind); data.set("walletBank",bank); data.set("sheetTotal",String(total));
    if (token) data.set("googleToken",token);
    const result = await placeOrderAction({},data);
    if (!result.ok) {
      setPaymentMessage(t(result.formError ?? "checkout.error.required"));
      if (result.resetAttempt && attemptRef.current) {
        attemptRef.current.value = ""; try {sessionStorage.removeItem("checkout-attempt");} catch { /* unavailable */ }
      }
    }
    return result;
  }
  async function chooseLoan() {
    if (!loanClientId) return;
    try {
      await loadPaymentScript("https://webstatic.bog.ge/bog-sdk/bog-sdk.js?version=2&client_id=" + encodeURIComponent(loanClientId));
      const bank = window as Window & {BOG?:{Calculator:{open:(args:object)=>void}}};
      if (!bank.BOG) throw new Error("Calculator unavailable");
      bank.BOG.Calculator.open({amount:total/100,bnpl:false,onRequest:(selected:{month:number;discount_code:string},_next:unknown,close:()=>void) => {
        setLoan({type:selected.discount_code,month:selected.month,total}); close(); return false;
      }});
    } catch {setPaymentMessage("განვადების პირობები დროებით მიუწვდომელია.");}
  }

  return (
    <form ref={formRef} action={action}
      onSubmit={(event) => {
        if (blocked || !payment) { event.preventDefault(); return; }
        if (needsLoan && (!loan || loan.total !== total)) {event.preventDefault(); void chooseLoan(); return;}
        ensureId();
        void reportDecisionEvent("checkout_submit");
      }}
      // A resolved Action also resets native radios after validation errors. Keep the draft and
      // checked controls aligned with React state; successful checkout clears the cart and redirects.
      onReset={(event) => event.preventDefault()}
      className={styles.checkoutGrid} noValidate aria-busy={pending}>
      <input type="hidden" name="paymentMethod" value={payment ?? ""} />
      {payment === "installment" && <input type="hidden" name="bankProvider" value={installment}/>}
      {needsLoan && loan?.total === total && <>
        <input type="hidden" name="loanMonth" value={loan.month}/><input type="hidden" name="loanType" value={loan.type}/>
        <input type="hidden" name="sheetTotal" value={total}/>
      </>}
      <input type="hidden" name="deliveryFee" value={delivery === "pickup" ? 0 : quote?.deliveryFee ?? -1}/>
      <input type="hidden" name="tariffRevision" value={quote?.tariff?.revision ?? -1}/>
      <input type="hidden" name="termsVersion" value={termsVersion} />
      <input type="hidden" name="checkoutId" ref={attemptRef} />
      <input type="hidden" name="prices" value={JSON.stringify(Object.fromEntries((quote?.lines ?? []).map(l => [l.productId, l.unitPrice])))} />
      <input type="hidden" name="items" value={JSON.stringify(cart.items.map((i) => ({ productId: i.productId, qty: i.qty })))} />
      <div className={styles.formSections}>
        {state.formError && <p id="checkout-error" role="alert" tabIndex={-1} className={`${ui.notice} ${styles.warning}`}>{t(state.formError)}</p>}
        {state.fieldErrors && <p role="alert" className={`${ui.notice} ${styles.warning}`}>გთხოვთ, შეამოწმოთ მონიშნული ველები. შეყვანილი ინფორმაცია შენარჩუნებულია.</p>}
        {notes.map((n) => <p key={n} className={ui.notice}>{t(n)}</p>)}
        {(!delivery || !payment) && <p className={ui.notice}>შეკვეთის გაფორმება დროებით მიუწვდომელია. <Link href="/info/contact" className="underline underline-offset-4">დაგვიკავშირდით</Link>.</p>}

        <fieldset className={styles.formSection} disabled={fieldsDisabled}>
          <legend className={styles.sectionLegend}>{t("checkout.contact")}</legend>
          <div className={styles.contactFields}>
            <label className={`${styles.label} ${styles.fullWidth}`}><span className={styles.labelText}>{t("checkout.name")}</span>
              <input name="name" defaultValue={v.name} maxLength={120} autoComplete="name" required aria-invalid={Boolean(err("name"))} aria-describedby={err("name") ? "checkout-name-error" : undefined} className={field} /><FieldError id="checkout-name-error" msg={err("name")} /></label>
            <label className={styles.label}><span className={styles.labelText}>{t("checkout.phone")}</span>
              <input name="phone" defaultValue={v.phone} type="tel" inputMode="tel" autoComplete="tel" placeholder="5XX XX XX XX" required aria-invalid={Boolean(err("phone"))} aria-describedby={`checkout-phone-hint${err("phone") ? " checkout-phone-error" : ""}`} className={field} />
              <span id="checkout-phone-hint" className={styles.fieldHint}>{t("checkout.phone.hint")}</span><FieldError id="checkout-phone-error" msg={err("phone")} /></label>
            <label className={styles.label}><span className={styles.labelText}>{t("checkout.email")}</span>
              <input name="email" defaultValue={v.email} type="email" maxLength={200} autoComplete="email" aria-invalid={Boolean(err("email"))} aria-describedby={err("email") ? "checkout-email-error" : undefined} className={field} /><FieldError id="checkout-email-error" msg={err("email")} /></label>
          </div>
        </fieldset>

        <fieldset className={styles.formSection} disabled={fieldsDisabled}>
          <legend className={styles.sectionLegend}>{t("checkout.delivery")}</legend>
          <div className={styles.sectionContent}>
            <div className={styles.choices}>
              {deliveryMethods.map((method) => (
                <label key={method} className={`${styles.choice} ${delivery === method ? styles.choiceSelected : ""}`}>
                  <input type="radio" name="deliveryMethod" value={method} checked={delivery === method} onChange={() => setDelivery(method)}
                    aria-invalid={Boolean(err("deliveryMethod"))} aria-describedby={err("deliveryMethod") ? "checkout-delivery-error" : undefined} />
                  <span><span className={styles.choiceTitle}>{t(`checkout.delivery.${method}` as MessageKey)}</span>
                    <span className={styles.choiceHint}>{t(`checkout.delivery.${method}.hint` as MessageKey)}</span></span>
                </label>
              ))}
              <FieldError id="checkout-delivery-error" msg={err("deliveryMethod")} />
            </div>
            {/* Keep the user's address mounted; disable it while hidden so pickup never submits an address. */}
            {delivery==="pickup" && quote?.tariff && <label>გატანის ადგილი<select name="pickupId" required>
              {!quote.tariff.pickupPoints?.length && <option value="">თვითგატანა დროებით მიუწვდომელია</option>}
              {quote.tariff.pickupPoints?.map(p=><option key={p.id} value={p.id}>{p.name} · {p.address} · {p.hours}</option>)}</select></label>}
            <fieldset className={styles.addressFields} hidden={delivery !== "delivery"} disabled={delivery !== "delivery" || fieldsDisabled}>
              <legend className="sr-only">მიწოდების მისამართი</legend>
              <label className={styles.label}><span className={styles.labelText}>{t("checkout.region")}</span>
                <select name="region" value={addressDraft.region} onChange={(event) => setAddressDraft({ ...addressDraft, region: event.target.value })} autoComplete="address-level1" required aria-invalid={Boolean(err("region"))} aria-describedby={err("region") ? "checkout-region-error" : undefined} className={field}>
                  <option value="">აირჩიეთ რეგიონი</option>
                  {regions.map((region) => <option key={region} value={region}>{region}</option>)}
                </select><FieldError id="checkout-region-error" msg={err("region")} /></label>
              <label className={styles.label}><span className={styles.labelText}>{t("checkout.city")}</span>
                <input name="city" value={addressDraft.city} onChange={(event) => setAddressDraft({ ...addressDraft, city: event.target.value })} maxLength={120} autoComplete="address-level2" required aria-invalid={Boolean(err("city"))} aria-describedby={err("city") ? "checkout-city-error" : undefined} className={field} /><FieldError id="checkout-city-error" msg={err("city")} /></label>
              <label className={`${styles.label} ${styles.fullWidth}`}><span className={styles.labelText}>{t("checkout.address")}</span>
                <input name="address" value={addressDraft.address} onChange={(event) => setAddressDraft({ ...addressDraft, address: event.target.value })} maxLength={300} autoComplete="street-address" required aria-invalid={Boolean(err("address"))} aria-describedby={err("address") ? "checkout-address-error" : undefined} className={field} /><FieldError id="checkout-address-error" msg={err("address")} /></label>
            </fieldset>
            <label className={styles.label}><span className={styles.labelText}>{t("checkout.comment")}</span>
              <textarea name="comment" defaultValue={v.comment} maxLength={1000} rows={3} className={field} /></label>
          </div>
        </fieldset>

        <fieldset className={styles.formSection} disabled={fieldsDisabled}>
          <legend className={styles.sectionLegend}>{t("checkout.payment")}</legend>
          <div className={styles.choices}>
            {paymentChoices.map(({method,provider}) => {
              const active = payment === method && (!provider || installment === provider.id);
              const title = provider && provider.bank !== "mock"
                ? provider.bank === "bog" ? "საქართველოს ბანკის განვადება" : "თიბისის განვადება"
                : t(`checkout.payment.${method}` as MessageKey);
              return <label key={provider?.id ?? method} className={`${styles.choice} ${active ? styles.choiceSelected : ""}`}>
                <input type="radio" name="paymentChoice" value={provider?.id ?? method} checked={active}
                  onChange={() => {setPayment(method); if (provider) setInstallment(provider.id);}}
                  aria-invalid={Boolean(err("paymentMethod"))} aria-describedby={err("paymentMethod") ? "checkout-payment-error" : undefined}/>
                <span><span className={styles.choiceTitle}>{title}
                  {method === "card" && <span className={styles.cardNetworks}>
                    <Image src="/payments/visa.svg" alt="Visa" width={32} height={20}/><Image src="/payments/mastercard.svg" alt="Mastercard" width={32} height={20}/>
                  </span>}</span>
                  <span className={styles.choiceHint}>{t(`checkout.payment.${method}.hint` as MessageKey)}</span></span>
              </label>;
            })}
            {needsLoan && <button type="button" onClick={chooseLoan} className={ui.quietAction}>
              {loan?.total === total ? `განვადება · ${loan.month} თვე — შეცვლა` : "განვადების პირობების არჩევა"}
            </button>}
            <FieldError id="checkout-payment-error" msg={err("paymentMethod")} />
            {testMode && payment !== "cash" && <p className={ui.notice}>{t("checkout.test_mode")}</p>}
          </div>
        </fieldset>
      </div>

      <aside className={styles.summary} aria-labelledby="checkout-summary-heading">
        <div className={styles.summaryHeading}>
          <h2 id="checkout-summary-heading" className={styles.summaryTitle}>თქვენი შეკვეთა</h2>
          <span className={styles.summaryCount}>{cart.count} ერთეული</span>
        </div>
        <QuoteFeedback loading={loading} failed={failed} retry={retry} />
        <ul className={styles.summaryItems}>
          {(quote?.lines ?? []).map((l) => (
            <li key={l.productId} className={styles.summaryItem}>
              <CartThumbnail image={l.image} sizes="48px" />
              <div className={styles.summaryItemName}>
                <span>{l.name}</span>
                <div className={styles.summaryItemMeta}><span>{l.qty} ერთეული</span><strong>{formatTetri(l.lineTotal)}</strong></div>
              </div>
            </li>
          ))}
        </ul>
        <Link href="/cart" className={ui.quietAction}>{cartCopy.reviewCart}</Link>
        {quote && !pricePending && <Totals quote={quote} delivery={delivery} />}
        {pricePending && <p className={`${ui.notice} ${styles.warning}`}>პროდუქტის ფასი დასაზუსტებელია. შეკვეთის გასაგრძელებლად გადახედეთ კალათას.</p>}
        {stockPending && <p className={`${ui.notice} ${styles.warning}`}>მარაგის დაზუსტებამდე შეკვეთა ვერ გაფორმდება. <Link href="/request" className="underline underline-offset-4">მოთხოვნის გაგზავნა</Link>.</p>}
        {deliveryPending && <p className={`${ui.notice} ${styles.warning}`} data-testid="delivery-confirmation-required">მიწოდების ტარიფი დროებით მიუწვდომელია. <button type="button" onClick={retry}>ხელახლა შემოწმება</button></p>}
        <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm underline">
          <Link href="/info/delivery" target="_blank">{t("legal.delivery")}</Link>
          <Link href="/info/returns" target="_blank">დაბრუნების პირობები</Link>
          <Link href="/info/warranty" target="_blank">{t("legal.warranty")}</Link>
        </div>
        <label className={styles.terms}>
          <input type="checkbox" name="terms" defaultChecked={v.terms === "on"} data-testid="terms"
                 disabled={fieldsDisabled} required aria-invalid={Boolean(err("terms"))} aria-describedby={err("terms") ? "checkout-terms-error" : undefined} />
          <span className={styles.termsCopy}>{t("checkout.terms.agree")}{" "}
            <Link href="/info/terms" target="_blank">{t("checkout.terms.link")}<span className="sr-only"> — ახალ ჩანართში</span></Link>
            <span className={styles.privacy}>{t("checkout.terms.privacy")}{" "}
              <Link href="/info/privacy" target="_blank">{t("checkout.terms.privacy_link")}<span className="sr-only"> — ახალ ჩანართში</span></Link></span>
          </span>
        </label>
        <FieldError id="checkout-terms-error" msg={err("terms")} />
        {paymentMessage && <p role="alert">{paymentMessage}</p>}
        <WalletButtons key={total} settings={wallets} total={total} name={storeName} disabled={blocked || !quote}
          validate={validateWallet} pay={payWallet} onBusy={setWalletBusy}
          finish={url => {try {sessionStorage.removeItem("checkout-attempt");} catch { /* unavailable */ } cart.clear(); window.location.assign(url);}}/>
        <button type="submit" disabled={blocked || !payment} data-testid="place-order"
                className={`${ui.primaryAction} ${styles.summaryAction}`}>
          {pending ? cartCopy.pending : state.ok ? cartCopy.redirecting : payment === "cash" ? t("checkout.submit") : t("checkout.submit.pay")}
        </button>
        {(pending || state.ok) && <p role="status" className={styles.submitNotice}>{state.ok ? cartCopy.redirecting : cartCopy.pending}</p>}
      </aside>
    </form>
  );
}

function FieldError({ id, msg }: { id: string; msg?: MessageKey }) {
  return msg ? <span id={id} className={styles.fieldError}>{t(msg)}</span> : null;
}
