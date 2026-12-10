"use client";
import { useEffect, useId, useRef, useState } from "react";
import { abandonApplePayment, completeApplePayment, type CheckoutState } from "@/app/actions/checkout";
import type { WalletKind } from "@/lib/payments/types";
import { loadPaymentScript } from "./payment-scripts";
import styles from "./purchase.module.css";

type Config = {bank:"bog"|"tbc"; identifier:string; appleMerchantId?:string; sandbox?:boolean};
export type WalletSettings = Partial<Record<WalletKind,Config>>;
type AppleSheet = {
  begin():void; abort():void; completeMerchantValidation(session:object):void; completePayment(status:number):void;
  onvalidatemerchant:()=>void; oncancel:()=>void; onpaymentauthorized:(event:{payment:object})=>void;
};
type GoogleClient = {
  isReadyToPay(request:object):Promise<{result:boolean;paymentMethodPresent?:boolean}>;
  createButton(options:object):HTMLElement;
  loadPaymentData(request:object):Promise<{paymentMethodData:{tokenizationData:{token:string}}}>;
};
type Defer = {resolve:(data?:object)=>void;reject:()=>void};
type FlittButton = {on(name:string,cb:()=>void):FlittButton};
type SDKs = Window & {
  ApplePaySession?: {new(version:number,request:object):AppleSheet; supportsVersion(v:number):boolean;
    canMakePayments():boolean;
    applePayCapabilities?(id:string):Promise<{paymentCredentialStatus:string}>;
    canMakePaymentsWithActiveCard(id:string):Promise<boolean>; STATUS_SUCCESS:number; STATUS_FAILURE:number};
  google?: {payments:{api:{PaymentsClient:new(settings:object)=>GoogleClient}}};
  $checkout?: {get(name:string,config:object):FlittButton};
};
type Props = {settings:WalletSettings; total:number; name:string; disabled:boolean; validate:()=>boolean;
  pay:(kind:WalletKind,bank:string,token?:string)=>Promise<CheckoutState>; finish:(url:string)=>void;
  onBusy:(value:boolean)=>void};
const networks = ["VISA","MASTERCARD"];
const sdk = () => window as SDKs;

export function WalletButtons(props:Props) {
  return <div className={styles.express}><span className={styles.choiceTitle}>სწრაფი გადახდა</span>{(["applePay","googlePay"] as const).map(kind => {
    const config = props.settings[kind];
    return config ? <WalletButton key={kind + config.bank + config.identifier} {...props} kind={kind} config={config}/> : null;
  })}</div>;
}
function WalletButton(props:Props & {kind:WalletKind; config:Config}) {
  const {kind,config:{bank,identifier,appleMerchantId,sandbox},total,name} = props;
  const host = useRef<HTMLDivElement>(null);
  const callbacks = useRef(props);
  useEffect(() => {callbacks.current = props;});
  const id = "wallet-" + useId().replace(/[^a-zA-Z0-9-]/g,"");
  const [visible,setVisible] = useState(false);
  const [error,setError] = useState("");
  useEffect(() => {
    const node = host.current;
    if (!node || !window.isSecureContext || total <= 0) return;
    let disposed = false;
    let busy = false;
    let destination = "";
    const show = () => {if (!disposed) setVisible(true);};
    const begin = () => {
      if (disposed || busy || callbacks.current.disabled || !callbacks.current.validate()) return false;
      busy = true; setError(""); callbacks.current.onBusy(true); return true;
    };
    const release = () => {busy = false; if (!disposed) callbacks.current.onBusy(false);};
    const fail = () => {
      release();
      if (destination) callbacks.current.finish(destination);
      else if (!disposed) setError("გადახდა ვერ დასრულდა. შეგიძლიათ ხელახლა სცადოთ ან აირჩიოთ ბარათით გადახდა.");
    };
    const pay = async (token?:string) => {
      const response = await callbacks.current.pay(kind,bank,token);
      if (!response.ok || !response.redirectUrl) throw new Error("Checkout unavailable");
      destination = response.wallet?.local ?? response.redirectUrl;
      return response;
    };
    async function appleCapability() {
      if (!sdk().ApplePaySession) await loadPaymentScript("https://applepay.cdn-apple.com/jsapi/1.latest/apple-pay-sdk.js");
      const Apple = sdk().ApplePaySession;
      if (!Apple?.supportsVersion(3)) return null;
      const merchant = appleMerchantId ?? (bank === "bog" ? identifier : undefined);
      const ready = merchant
        ? Apple.applePayCapabilities
          ? (await Apple.applePayCapabilities(merchant)).paymentCredentialStatus === "paymentCredentialsAvailable"
          : await Apple.canMakePaymentsWithActiveCard(merchant)
        : Apple.canMakePayments();
      return ready ? Apple : null;
    }
    const card = {type:"CARD",parameters:{allowedAuthMethods:["PAN_ONLY","CRYPTOGRAM_3DS"],allowedCardNetworks:networks}};
    const base = {apiVersion:2,apiVersionMinor:0};
    async function googleCapability() {
      await loadPaymentScript("https://pay.google.com/gp/p/js/pay.js");
      const Google = sdk().google;
      if (!Google) return null;
      const client = new Google.payments.api.PaymentsClient({environment:sandbox ? "TEST" : "PRODUCTION"});
      const ready = await client.isReadyToPay({...base,existingPaymentMethodRequired:true,allowedPaymentMethods:[card]});
      return ready.result && ready.paymentMethodPresent !== false ? client : null;
    }
    async function mount() {
      if (bank === "tbc") {
        if (!(kind === "applePay" ? await appleCapability() : await googleCapability()) || disposed) return;
        await loadPaymentScript("https://cdn.jsdelivr.net/npm/@flittpayments/js-sdk@2.0.15/dist/umd/checkout.js",
          "sha384-PLGLOPVxrLpsrlt86ny86OX9r9UaiT/Dg7J7vRaPaNS4+bXwlcs9TkalI5Ew1tz7");
        if (disposed || !sdk().$checkout) return;
        const method = kind === "applePay" ? "apple" : "google";
        sdk().$checkout!.get("PaymentButton", {element:"#"+id, methods:[method], style:{mode:"pay",color:"black",height:44},
          data:{merchant_id:Number(identifier), amount:total, currency:"GEL", lang:"ka"},
          before:(d:Defer) => {if (begin()) d.resolve(); else d.reject();},
          after:(d:Defer) => {void pay().then(result => {
            if (!result.wallet?.checkoutToken) throw new Error("Missing checkout token");
            d.resolve({token:result.wallet.checkoutToken});
          }).catch(() => {d.reject(); fail();});}
        }).on("show:"+method,show).on("hide:"+method,() => {if (!disposed) setVisible(false);})
          .on("success",() => {if (destination) callbacks.current.finish(destination);}).on("error",() => {if (busy) fail();});
        return;
      }
      if (kind === "applePay") {
        const Apple = await appleCapability();
        if (!Apple || disposed) return;
        const button = document.createElement("button");
        button.type = "button"; button.className = styles.applePay; button.setAttribute("aria-label","Apple Pay");
        button.onclick = () => {
          if (!begin()) return;
          try {
            const sheet = new Apple(3,{countryCode:"GE",currencyCode:"GEL",supportedNetworks:["visa","masterCard"],
              merchantCapabilities:["supports3DS"],total:{label:name,amount:(total/100).toFixed(2)}});
            let prepared:CheckoutState["wallet"];
            let cancelled = false;
            const abandon = async () => {
              if (prepared) await abandonApplePayment(prepared.number,prepared.access,prepared.attempt).catch(() => {});
              if (destination) callbacks.current.finish(destination);
            };
            sheet.onvalidatemerchant = () => {void pay().then(result => {
              prepared = result.wallet;
              if (cancelled) {void abandon(); return;}
              if (!prepared?.session) throw new Error("Missing Apple session");
              sheet.completeMerchantValidation(prepared.session);
            }).catch(() => {sheet.abort(); fail();});};
            sheet.onpaymentauthorized = async event => {
              try {
                const ok = prepared && await completeApplePayment(prepared.number,prepared.access,prepared.attempt,JSON.stringify(event.payment));
                sheet.completePayment(ok ? Apple.STATUS_SUCCESS : Apple.STATUS_FAILURE);
                if (destination) callbacks.current.finish(destination); else fail();
              } catch {sheet.completePayment(Apple.STATUS_FAILURE); fail();}
            };
            sheet.oncancel = () => {cancelled = true; release(); void abandon();};
            sheet.begin();
          } catch {fail();}
        };
        node!.append(button); show(); return;
      }
      const client = await googleCapability();
      if (!client || disposed) return;
      const button = client.createButton({buttonType:"pay",buttonColor:"black",onClick:async () => {
        if (!begin()) return;
        try {
          const data = await client.loadPaymentData({...base,merchantInfo:{merchantId:identifier,merchantName:name},
            allowedPaymentMethods:[{...card,tokenizationSpecification:{type:"PAYMENT_GATEWAY",parameters:{gateway:"georgiancard",gatewayMerchantId:"BCR2DN4TXKPITITV"}}}],
            transactionInfo:{countryCode:"GE",currencyCode:"GEL",totalPriceStatus:"FINAL",totalPrice:(total/100).toFixed(2)}});
          const result = await pay(data.paymentMethodData.tokenizationData.token);
          callbacks.current.finish(result.redirectUrl!);
        } catch (cause) {
          if ((cause as {statusCode?:string})?.statusCode === "CANCELED") release(); else fail();
        }
      }});
      node!.append(button); show();
    }
    void mount().catch(() => {});
    return () => {disposed = true; node.replaceChildren();};
  },[bank,identifier,appleMerchantId,sandbox,id,kind,total,name]);
  return <div className={visible ? styles.wallet : undefined} hidden={!visible}>
    <div id={id} ref={host}/>{error && <p role="alert">{error}</p>}
  </div>;
}
