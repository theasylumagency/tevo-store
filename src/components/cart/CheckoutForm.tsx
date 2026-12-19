"use client";

import Image from "next/image";
import { WalletButtons, type WalletSettings } from "./WalletButtons";
import { loadPaymentScript } from "./payment-scripts";
import type { LoanTerms, WalletKind } from "@/lib/payments/types";
import Link from "next/link";
import { useDecisionSignals } from "@/components/analytics/DecisionSignals";
import { reportDecisionEvent } from "@/lib/analytics/client";
import { useActionState, useEffect, useRef, useState } from "react";
import { placeOrderAction, editFailedCheckoutAction, type CheckoutState } from "@/app/actions/checkout";
import type { DeliveryMethod, PaymentMethod } from "@/config/store";
import { deliveryOptions } from "@/lib/delivery/pickup";
import { t, type MessageKey } from "@/i18n";
import { formatTetri } from "@/lib/money";
import ui from "@/components/storefront/foundation.module.css";
import { deliveryCharge } from "@/lib/delivery/tariff";
import { DestinationPicker, useDestination } from "./DestinationPicker";
import { readDraft, saveDraft } from "./checkout-draft";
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
  bankSandbox?: boolean;
  installments: {id:string; bank:string}[];
  loanClientId?:string;
  wallets:WalletSettings;
  storeName:string;
  termsVersion: string;
}

export function CheckoutForm(props:Props) {
  const cart = useCart();
  return cart.ready ? <CheckoutFields {...props}/> : <PurchaseLoading checkout/>;
}

function CheckoutFields({ paymentMethods, deliveryMethods, regions, testMode, bankSandbox, installments, wallets, storeName, loanClientId, termsVersion }: Props) {
  const cart = useCart();
  const [v] = useState(() => readDraft(cart.draftKey,cart.checkoutId));
  const formRef = useRef<HTMLFormElement>(null);
  const walletDraft = useRef<FormData | null>(null);
  const [walletBusy,setWalletBusy] = useState(false);
  const [paymentMessage,setPaymentMessage] = useState("");
  async function submit(data: FormData) {
    try {
      const id = await cart.claimCheckout(String(data.get("items")));
      data.set("checkoutId",id);
      if (formRef.current) saveDraft(cart.draftKey,id,formRef.current);
      const result = await placeOrderAction({},data);
      if (!result.ok) cart.refreshCheckout();
      return result;
    } catch {
      cart.refreshCheckout();
      return {formError:"checkout.error.generic" as const};
    }
  }
  const [state, action, pending] = useActionState<CheckoutState, FormData>((_previous,data) => submit(data), {});
  const { quote:rawQuote, notes, loading, failed, retry, canCheckout, pricePending, stockPending } = useQuote(state.quote);
  const [preferredDelivery, setDelivery] = useState<DeliveryMethod>(deliveryMethods.find(m => m === v.deliveryMethod) ?? deliveryMethods[0]);
  const [pickupId, setPickupId] = useState(v.pickupId ?? "");
  const options = deliveryOptions(deliveryMethods, rawQuote, preferredDelivery, pickupId);
  const delivery = options.selected;
  const tariff = rawQuote?.tariff;
  const zonal = Boolean(tariff?.zonal);
  const directory = useDestination(zonal && delivery === "delivery" ? tariff?.revision : undefined,cart);
  const needsDestination = delivery === "delivery" && zonal && !directory.selected;
  const quote = rawQuote && tariff?.zonal
    ? {...rawQuote, deliveryFee:deliveryCharge(tariff,rawQuote.subtotal,delivery,directory.selected?.zone)}
    : rawQuote;
  const initialInstallment = installments.find(i => i.id === v.paymentChoice);
  const [payment, setPayment] = useState<PaymentMethod>((initialInstallment ? "installment" : paymentMethods.find(m => m === v.paymentChoice)) ?? paymentMethods[0]);
  const [installment,setInstallment] = useState(initialInstallment?.id ?? installments[0]?.id ?? "");
  const [loan,setLoan] = useState<(LoanTerms & {total:number}) | null>(() =>
    initialInstallment?.id === "bog" && v.loanType && Number(v.loanMonth) > 0 && Number(v.sheetTotal) > 0
      ? {month:Number(v.loanMonth),type:v.loanType,total:Number(v.sheetTotal)} : null);
  const paymentChoices = paymentMethods.flatMap<{method:PaymentMethod;provider:Props["installments"][number]|null}>(method => method === "installment"
    ? installments.map(provider => ({method,provider})) : [{method,provider:null}]);
  const [addressDraft, setAddressDraft] = useState({ region: v.region ?? "", city: v.city ?? "", address: v.address ?? "" });

  useEffect(() => {
    if (state.ok && state.redirectUrl) window.location.assign(state.redirectUrl);
  }, [state.ok,state.redirectUrl]);
  useEffect(() => {
    // A restored bank-back page may still hold a completed React action in memory.
    const restore = (e:PageTransitionEvent) => { if (e.persisted) window.location.reload(); };
    window.addEventListener("pageshow",restore);
    return () => window.removeEventListener("pageshow",restore);
  }, []);

  useEffect(() => {
    if (state.fieldErrors) formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    else if (state.formError) formRef.current?.querySelector<HTMLElement>("#checkout-error")?.focus();
  }, [state]);

  const deliveryPending = delivery === "delivery" && quote?.deliveryFee === null && !needsDestination;
  useDecisionSignals(cart.ready && cart.items.length > 0 ? [
    "checkout_view",
    ...(deliveryPending ? ["checkout_delivery_unknown" as const] : []),
    ...(!delivery || !payment ? ["checkout_method_unavailable" as const] : []),
    ...(state.fieldErrors ? ["checkout_validation_error" as const] : []),
    ...(state.formError ? ["checkout_server_error" as const] : []),
  ] : []);

  if (!cart.ready) return <PurchaseLoading checkout />;
  if (!cart.items.length && !cart.checkoutId && !state.ok) {
    return <div className={styles.cartBody}>
      {notes.map((note) => <p key={note} className={ui.notice}>{t(note)}</p>)}
      <EmptyCart />
    </div>;
  }

  const err = (k: string) => state.fieldErrors?.[k];
  const field = styles.field;
  const prior = cart.recovery;
  const reviewing = Boolean(cart.checkoutId && (!prior || prior.state !== "missing"));
  const blocked = reviewing || walletBusy || pending || Boolean(state.ok) || !canCheckout || !delivery || deliveryPending || options.needsPoint || needsDestination;
  const fieldsDisabled = reviewing || walletBusy || pending || Boolean(state.ok);
  const total = (quote?.subtotal ?? 0) + (delivery === "delivery" ? quote?.deliveryFee ?? 0 : 0);
  const needsLoan = payment === "installment" && installment === "bog";
  function validateWallet() {
    if (blocked || !formRef.current?.reportValidity()) return false;
    walletDraft.current = new FormData(formRef.current);
    return true;
  }
  async function payWallet(kind:WalletKind, bank:string, token?:string) {
    const data = walletDraft.current;
    if (!data) return {formError:"checkout.error.required" as const};
    data.set("paymentMethod","card"); data.delete("bankProvider"); data.delete("loanMonth"); data.delete("loanType");
    data.set("walletKind",kind); data.set("walletBank",bank); data.set("sheetTotal",String(total));
    if (token) data.set("googleToken",token);
    const result = await submit(data);
    if (!result.ok) {
      setPaymentMessage(t(result.formError ?? "checkout.error.required"));
      if ("quote" in result && result.quote) retry();
    }
    return result;
  }
  async function chooseLoan() {
    if (blocked || !loanClientId) return;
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
      onChange={e => saveDraft(cart.draftKey,cart.checkoutId,e.currentTarget)}
      onSubmit={(event) => {
        if (blocked || !payment) { event.preventDefault(); return; }
        if (needsLoan && (!loan || loan.total !== total)) {event.preventDefault(); void chooseLoan(); return;}
        saveDraft(cart.draftKey,cart.checkoutId,event.currentTarget);
        void reportDecisionEvent("checkout_submit");
      }}
      // A resolved Action also resets native radios after validation errors. Keep the draft and
      // checked controls aligned with React state.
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
      <input type="hidden" name="prices" value={JSON.stringify(Object.fromEntries((quote?.lines ?? []).map(l => [l.productId, l.unitPrice])))} />
      <input type="hidden" name="items" value={JSON.stringify(cart.items.map((i) => ({ productId: i.productId, qty: i.qty })))} />
      <div className={styles.formSections}>
        {reviewing && !pending && !walletBusy && !state.ok && <div className={ui.notice} role="status">
          <p>{prior?.state === "failed" ? "წინა გადახდა ვერ შესრულდა. თქვენი კალათა და შევსებული მონაცემები შენახულია."
            : "წინა გადახდის საბოლოო პასუხს ვამოწმებთ. თქვენი კალათა და შევსებული მონაცემები შენახულია."}</p>
          {prior?.url && <Link className={ui.primaryAction} href={prior.url}>გადახდის სტატუსის ნახვა</Link>}
          {prior?.state === "failed" && <button type="button" className={ui.quietAction} onClick={async () => {
            await editFailedCheckoutAction(cart.checkoutId!); cart.refreshCheckout();
          }}>შეკვეთის შეცვლა</button>}
        </div>}
        {state.formError && <p id="checkout-error" role="alert" tabIndex={-1} className={`${ui.notice} ${styles.warning}`}>{t(state.formError)}</p>}
        {state.fieldErrors && <p role="alert" className={`${ui.notice} ${styles.warning}`}>გთხოვთ, შეამოწმოთ მონიშნული ველები. შეყვანილი ინფორმაცია შენარჩუნებულია.</p>}
        {notes.map((n) => <p key={n} className={ui.notice}>{t(n)}</p>)}
        {((quote && !delivery) || !payment) && <p className={ui.notice}>შეკვეთის გაფორმება დროებით მიუწვდომელია. <Link href="/info/contact" className="underline underline-offset-4">დაგვიკავშირდით</Link>.</p>}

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
              {options.methods.map((method) => (
                <label key={method} className={`${styles.choice} ${delivery === method ? styles.choiceSelected : ""}`}>
                  <input type="radio" name="deliveryMethod" value={method} checked={delivery === method} onChange={() => setDelivery(method)}
                    aria-invalid={Boolean(err("deliveryMethod"))} aria-describedby={err("deliveryMethod") ? "checkout-delivery-error" : undefined} />
                  <span><span className={styles.choiceTitle}>{t(`checkout.delivery.${method}` as MessageKey)}</span>
                    <span className={styles.choiceHint}>{t(`checkout.delivery.${method}.hint` as MessageKey)}</span></span>
                </label>
              ))}
              <FieldError id="checkout-delivery-error" msg={err("deliveryMethod")} />
            </div>
            {quote && options.pickupUnavailable && <p role="status" className={styles.fieldHint}>
              თვითგატანა დროებით მიუწვდომელია.
              {delivery === "delivery" && !deliveryPending && " შეკვეთის მისაღებად მიუთითეთ მიწოდების მისამართი."}
              {!delivery && <> <button type="button" className="underline" onClick={retry}>ხელახლა შემოწმება</button></>}
            </p>}
            {/* Keep the user's address mounted; disable it while hidden so pickup never submits an address. */}
            {delivery === "pickup" && options.points.length > 0 && <label className={styles.label}>გატანის ადგილი
              <select className={field} name="pickupId" value={options.pointId} required onChange={event=>setPickupId(event.target.value)}>
                <option value="" disabled>აირჩიეთ გატანის ადგილი</option>
                {options.points.map(p=><option key={p.id} value={p.id}>{[p.name,p.address,p.hours].filter(Boolean).join(" · ")}</option>)}
              </select>
              {pickupId && options.needsPoint && <span role="status" className={styles.fieldHint}>წინა გატანის ადგილი აღარ არის ხელმისაწვდომი. აირჩიეთ სხვა ადგილი.</span>}
            </label>}
            <fieldset className={styles.addressFields} hidden={delivery !== "delivery"} disabled={delivery !== "delivery" || fieldsDisabled}>
              <legend className="sr-only">მიწოდების მისამართი</legend>
              {zonal ? <div className={styles.fullWidth}>
                <DestinationPicker directory={directory} fee={pricePending ? null : quote?.deliveryFee} recheck={retry}
                  error={err("destinationId") || err("region") || err("city") || err("postalCode") ? "გთხოვთ, ხელახლა აირჩიოთ დასახლება." : undefined}/>
              </div> : loading ? <p className={styles.loadingNote} role="status">მიწოდების პირობები იტვირთება…</p> : <>
              <label className={styles.label}><span className={styles.labelText}>{t("checkout.region")}</span>
                <select name="region" value={addressDraft.region} onChange={(event) => setAddressDraft({ ...addressDraft, region: event.target.value })} autoComplete="address-level1" required aria-invalid={Boolean(err("region"))} aria-describedby={err("region") ? "checkout-region-error" : undefined} className={field}>
                  <option value="">აირჩიეთ რეგიონი</option>
                  {regions.map((region) => <option key={region} value={region}>{region}</option>)}
                </select><FieldError id="checkout-region-error" msg={err("region")} /></label>
              <label className={styles.label}><span className={styles.labelText}>{t("checkout.city")}</span>
                <input name="city" value={addressDraft.city} onChange={(event) => setAddressDraft({ ...addressDraft, city: event.target.value })} maxLength={120} autoComplete="address-level2" required aria-invalid={Boolean(err("city"))} aria-describedby={err("city") ? "checkout-city-error" : undefined} className={field} /><FieldError id="checkout-city-error" msg={err("city")} /></label>
              </>}
              <label className={`${styles.label} ${styles.fullWidth}`}><span className={styles.labelText}>{zonal ? "ქუჩა, ნომერი ან მისამართის სხვა დეტალები" : t("checkout.address")}</span>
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
                  <span className={styles.choiceHint}>{provider?.id === "installment-simulation" ? "განვადების სიმულაცია · განაცხადი ბანკში არ იგზავნება"
                    : bankSandbox && method !== "cash" ? "სატესტო რეჟიმი · გამოიყენეთ მხოლოდ სატესტო მონაცემები"
                    : t(`checkout.payment.${method}.hint` as MessageKey)}</span></span>
              </label>;
            })}
            {needsLoan && <button type="button" disabled={blocked} onClick={chooseLoan} className={ui.quietAction}>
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
        {quote && delivery && !pricePending && <Totals quote={quote} delivery={delivery} />}
        {pricePending && <p className={`${ui.notice} ${styles.warning}`}>პროდუქტის ფასი დასაზუსტებელია. შეკვეთის გასაგრძელებლად გადახედეთ კალათას.</p>}
        {stockPending && <p className={`${ui.notice} ${styles.warning}`}>მარაგის დაზუსტებამდე შეკვეთა ვერ გაფორმდება. <Link href="/request" className="underline underline-offset-4">მოთხოვნის გაგზავნა</Link>.</p>}
        {needsDestination && quote?.deliveryFee !== null && <p className={styles.summaryHint}>
          შეკვეთის გასაფორმებლად აირჩიეთ დასახლება მიწოდების მისამართში.
        </p>}
        {deliveryPending && <p className={`${ui.notice} ${styles.warning}`} data-testid="delivery-confirmation-required">მიწოდების ტარიფი დროებით მიუწვდომელია. <button type="button" onClick={retry}>ხელახლა შემოწმება</button></p>}
        <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm underline">
          <Link href="/info/delivery" target="_blank">{t("legal.delivery")}</Link>
          <Link href="/info/returns" target="_blank">დაბრუნების პირობები</Link>
          <Link href="/info/warranty" target="_blank">{t("legal.warranty")}</Link>
        </div>
        <label className={styles.terms}>
          <input type="checkbox" name="terms" defaultChecked={v.termsVersion === termsVersion && v.terms === "on"} data-testid="terms"
                 disabled={fieldsDisabled} required aria-invalid={Boolean(err("terms"))} aria-describedby={err("terms") ? "checkout-terms-error" : undefined} />
          <span className={styles.termsCopy}>{t("checkout.terms.agree")}{" "}
            <Link href="/info/terms" target="_blank">{t("checkout.terms.link")}<span className="sr-only"> — ახალ ჩანართში</span></Link>
            <span className={styles.privacy}>{t("checkout.terms.privacy")}{" "}
              <Link href="/info/privacy" target="_blank">{t("checkout.terms.privacy_link")}<span className="sr-only"> — ახალ ჩანართში</span></Link></span>
          </span>
        </label>
        <FieldError id="checkout-terms-error" msg={err("terms")} />
        {bankSandbox && (payment !== "cash" || wallets.applePay || wallets.googlePay) &&
          <p role="status" className={`${ui.notice} ${styles.warning}`}>
            {payment === "installment" && installment === "installment-simulation"
              ? "განვადება სიმულირებულია. განაცხადი ბანკში არ იგზავნება."
              : "ონლაინ გადახდა სატესტოა. არ შეიყვანოთ რეალური საბანკო ან ბარათის მონაცემები."}
          </p>}
        {paymentMessage && <p role="alert">{paymentMessage}</p>}
        <WalletButtons key={total} settings={wallets} total={needsDestination || deliveryPending ? 0 : total} name={storeName} disabled={blocked || !quote}
          validate={validateWallet} pay={payWallet} onBusy={setWalletBusy}
          finish={url => window.location.assign(url)}/>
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
