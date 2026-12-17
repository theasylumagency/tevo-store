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
  issue:"შეკვეთის შესრულება შეფერხდა", cancelled:"შეკვეთა ან მისი ნაწილი გაუქმდა", refund:"თანხის დაბრუნება დადასტურდა",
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
// Keep the original required fields so previously saved copy still passes validation.
export const optionalSmsFields: Partial<Record<SmsKind,string[]>> = {
  cash:["due","next"], paid:["next"], ready:["warehouse"], date:["change"],
};
const messages: Record<SmsKind,string> = {
  paid:"№{number} მივიღეთ. {payment} {amount}. {next} {link}",
  cash:"№{number} მივიღეთ. {due} {next} {link}",
  transit:"№{number} — {part} გზაშია.{date} {link}",
  date:"№{number} — მიწოდების {change} დღეა {date}. {link}",
  ready:"№{number} {part} მზადაა გასატანად. {warehouse} მოსვლამდე შეგვითანხმეთ დრო. {link}",
  issue:"№{number} — {part} შეფერხდა. {issue} {link}",
  cancelled:"№{number} {part} გაუქმდა. {link}",
  refund:"№{number} — თანხის დაბრუნება დადასტურდა ({amount}). {link}",
  stock:"{product} ისევ მარაგშია. {link}",
  price:"{product} გაიაფდა. ახლა {price}. {link}",
  service:"№{number} · {product} · ტექნიკური მომსახურება — {date}. {link}",
  warranty:"№{number} · {product} · გარანტიის ბოლო დღეა {date}. {link}",
};
export function defaultSmsText(kind:SmsKind,storeId:string) {
  const brand=storeId==="agrotrade"?"აგროთრეიდი":storeId==="rodo"?"RODO":"მაღაზია";
  // SMSOffice already identifies the sender. Keep a typical RODO pickup receipt within 70 characters.
  if((storeId==="rodo" && kind==="cash") || kind==="stock" || kind==="price")return messages[kind];
  if(storeId==="agrotrade" && kind==="cash")return "აგროთრეიდი · №{number} მიღებულია. {due} {next} {link}";
  if(storeId==="agrotrade" && kind==="paid")return "აგროთრეიდი · №{number} მიღებულია. {payment} {amount}. {next} {link}";
  return brand+" · "+messages[kind];
}
export function validSmsTemplate(kind:SmsKind,template:string) {
  if(!template.trim() || template.length>320 || /\p{Cc}|https?:|www\.|[a-z0-9-]+\.[a-z]{2,}/iu.test(template))return false;
  const fields=smsPlaceholders[kind];
  const seen=new Set<string>();
  const rest=template.replace(/\{([a-z]+)\}/g,(token,field:string)=>{
    if(seen.has(field) || (!fields.includes(field) && !optionalSmsFields[kind]?.includes(field)))return token;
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
