// Client-safe definitions shared with the settings form. Never accept a URL from a template.
export const smsKinds = ["paid","cash","transit","date","ready","issue","cancelled","refund","stock","price","service","warranty"] as const;
export type SmsKind = typeof smsKinds[number];
export type SmsPreferences = {
  enabled?: boolean;
  activeSince?: Date;
  disabled?: SmsKind[];
  templates?: Partial<Record<SmsKind,string>>;
};
export const smsLabels: Record<SmsKind,string> = {
  paid:"გადახდა ან განვადება დადასტურდა", cash:"შეკვეთა მიღებულია ადგილზე გადახდით",
  transit:"გზავნილი გზაშია", date:"მიწოდების დღე დაზუსტდა ან შეიცვალა", ready:"მზადაა გასატანად",
  issue:"მიწოდება შეფერხდა", cancelled:"შეკვეთა ან მისი ნაწილი გაუქმდა", refund:"თანხის დაბრუნება დადასტურდა",
  stock:"პროდუქტი ისევ მარაგშია", price:"პროდუქტი გაიაფდა", service:"ტექნიკური მომსახურების შეხსენება", warranty:"გარანტიის ვადის შეხსენება",
};
const orderFields = ["number","link"];
export const smsPlaceholders: Record<SmsKind,string[]> = {
  paid:[...orderFields,"payment","amount"], cash:orderFields, transit:[...orderFields,"part","date"],
  date:[...orderFields,"date"], ready:[...orderFields,"part"], issue:[...orderFields,"part","issue"],
  cancelled:[...orderFields,"part"], refund:[...orderFields,"amount"],
  stock:["product","link"], price:["product","price","link"],
  service:[...orderFields,"product","date"], warranty:[...orderFields,"product","date"],
};
const messages: Record<SmsKind,string> = {
  paid:"№{number} მივიღეთ. {payment} {amount}. {link}",
  cash:"№{number} მივიღეთ. გადახდა ადგილზე. {link}",
  transit:"№{number} — {part} გზაშია.{date} {link}",
  date:"№{number} — მიწოდების დღეა {date}. {link}",
  ready:"№{number} — {part} მზადაა გასატანად. {link}",
  issue:"№{number} — {part}. მიწოდება შეფერხდა. {issue} {link}",
  cancelled:"№{number} — {part} გაუქმდა. {link}",
  refund:"№{number} — თანხის დაბრუნება დადასტურდა ({amount}). {link}",
  stock:"{product} ისევ მარაგშია. {link}",
  price:"{product} გაიაფდა. ახალი ფასი {price}. {link}",
  service:"{product} — ტექნიკური მომსახურების თარიღია {date}. №{number} {link}",
  warranty:"{product} — გარანტიის ვადა იწურება {date}. №{number} {link}",
};
export function defaultSmsText(kind:SmsKind,storeId:string) {
  const brand=storeId==="agrotrade"?"აგროთრეიდი":storeId==="rodo"?"RODO":"მაღაზია";
  const body=storeId==="agrotrade" && (kind==="paid" || kind==="cash")
    ? messages[kind].replace("№{number} მივიღეთ", "თქვენი შეკვეთა №{number} მიღებულია") : messages[kind];
  return brand+" · "+body;
}
export function validSmsTemplate(kind:SmsKind,template:string) {
  if(!template.trim() || template.length>320 || /\p{Cc}|https?:|www\.|[a-z0-9-]+\.[a-z]{2,}/iu.test(template))return false;
  const fields=smsPlaceholders[kind];
  const seen=new Set<string>();
  const rest=template.replace(/\{([a-z]+)\}/g,(token,field:string)=>{
    if(!fields.includes(field)||seen.has(field))return token;
    seen.add(field);return "";
  });
  return !/[{}]/.test(rest) && fields.every(f=>seen.has(f));
}
export function renderSms(kind:SmsKind,storeId:string,prefs:SmsPreferences,values:Record<string,string>) {
  const custom=prefs.templates?.[kind];
  const template=custom && validSmsTemplate(kind,custom) ? custom : defaultSmsText(kind,storeId);
  return template.replace(/\{([a-z]+)\}/g,(_,field:string)=>values[field]??"").replace(/\s+/g," ").trim();
}
export function isSmsEnabled(kind:SmsKind,prefs:SmsPreferences,createdAt?:Date) {
  return prefs.enabled===true && !prefs.disabled?.includes(kind) &&
    (!createdAt || (!!prefs.activeSince && createdAt.getTime()>=prefs.activeSince.getTime()));
}
type OrderFacts = {status:string;paymentMethod:string;paymentStatus:string;deliveryMethod:string};
export function orderSmsKind(event:string,o:OrderFacts):SmsKind|null {
  if(event==="payment_succeeded" && o.paymentStatus==="paid" && o.paymentMethod!=="cash" && o.status!=="cancelled")return "paid";
  if(event==="order_created" && o.status==="new" && o.paymentMethod==="cash")return "cash";
  if(event!=="status_changed" || !(o.paymentMethod==="cash" || ["paid","refunded"].includes(o.paymentStatus)))return null;
  if(o.status==="cancelled")return "cancelled";
  if(o.status==="shipped" && o.deliveryMethod==="delivery")return "transit";
  if(o.status==="ready_for_pickup" && o.deliveryMethod==="pickup")return "ready";
  return null;
}
