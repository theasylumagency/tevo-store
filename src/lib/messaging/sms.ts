import "server-only";
import { translit } from "@/lib/translit";
export interface SendResult { ok:boolean; provider:string; ref?:string|null; error?:string; retryable?:boolean }
interface Options { optional?: boolean; reference?: string }
export interface SmsSender { id:string; send(to:string,text:string,options?:Options):Promise<SendResult> }
export function prepareSmsText(text:string) {
  return process.env.SMS_ALPHABET==="latin" ? translit(text) : text;
}
const consoleSms:SmsSender={
  id:"console",
  async send() {
    // Never write a private order or subscription URL, OTP or customer number to logs.
    return {ok:true,provider:"console",ref:null};
  },
};
const endpoint="https://smsoffice.ge/api/v2/send/";
function smsOffice(key:string,sender:string):SmsSender {
  return {id:"smsoffice",async send(to,text,options) {
    const destination=to.replace(/^\+/,"");
    const deny=(error:string):SendResult=>({ok:false,provider:"smsoffice",retryable:false,error});
    if(!/^9955\d{8}$/.test(destination)||!text.trim()||text.length>1000)return deny("Invalid SMS destination or length");
    const allow=process.env.SMS_ALLOWED_NUMBERS?.trim();
    if(allow && !allow.split(",").map(v=>v.trim().replace(/^\+/,"")).includes(destination))return deny("Recipient outside SMS test list");
    const url=process.env.SMSOFFICE_URL || endpoint;
    if(url!==endpoint && !(key==="mock" && /^http:\/\/(localhost|127\.0\.0\.1):\d+\//.test(url)))return deny("Invalid SMS gateway");
    const body=new URLSearchParams({key,destination,sender,content:text});
    if(!options?.optional)body.set("urgent","true");
    if(options?.reference)body.set("reference",options.reference.slice(0,20));
    try{
      const res=await fetch(url,{method:"POST",body,redirect:"error",signal:AbortSignal.timeout(15000),
        headers:{"content-type":"application/x-www-form-urlencoded"}});
      const data=await res.json().catch(()=>null) as {Success?:boolean;ErrorCode?:number;Output?:unknown}|null;
      if(res.ok && data?.Success===true && (data.ErrorCode==null || data.ErrorCode===0))
        return {ok:true,provider:"smsoffice",ref:options?.reference??(typeof data.Output==="number"?String(data.Output):null)};
      const code=typeof data?.ErrorCode==="number"?data.ErrorCode:null;
      // Only retry a definite temporary rejection. An ambiguous timeout may already have cost an SMS.
      return {ok:false,provider:"smsoffice",error:"HTTP "+res.status+" code="+(code??"unknown"),
        retryable:data?.Success===false && code===-100};
    }catch{return deny("SMSOffice delivery status unknown, verify before resending");}
  }};
}
export function getSmsSender():SmsSender|null {
  const kind=process.env.SMS_PROVIDER;
  if(kind==="console")return consoleSms;
  if(kind!=="smsoffice")return null;
  const key=process.env.SMSOFFICE_API_KEY?.trim(),sender=process.env.SMS_SENDER?.trim();
  return key && sender && /^[a-zA-Z0-9. -]{1,11}$/.test(sender) ? smsOffice(key,sender) : null;
}
