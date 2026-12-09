"use client";
import {useEffect,useState} from "react";
type Contact={name:string;phone:string;address:string;region:string;city:string;expires:string};
export default function DriverContactPage() {
  const [contact,setContact]=useState<Contact|null>(null);
  const [loading,setLoading]=useState(true);
  useEffect(()=>{
    const token=location.hash.slice(1);
    let active=true;
    async function refresh(){
      try{
        const res=await fetch("/api/driver-contact",{method:"POST",body:token,cache:"no-store",redirect:"error"});
        if(!res.ok) throw new Error();
        const data:Contact=await res.json();
        if(active) setContact(new Date(data.expires).getTime()>Date.now()?data:null);
      }catch{if(active)setContact(null);}finally{if(active)setLoading(false);}
    }
    void refresh();const timer=window.setInterval(refresh,8000);
    return ()=>{active=false;clearInterval(timer);};
  },[]);
  useEffect(()=>{
    if(!contact)return;
    const timer=window.setTimeout(()=>setContact(null),Math.max(0,Date.parse(contact.expires)-Date.now()));
    return ()=>window.clearTimeout(timer);
  },[contact]);
  const address=contact && [contact.region,contact.city,contact.address].filter(Boolean).join(", ");
  return <main className="mx-auto max-w-lg space-y-4 p-6"><h1>მიმღების საკონტაქტო ინფორმაცია</h1>{contact ? <>
    <p>{contact.name}</p><a href={"tel:"+contact.phone}>დაურეკე · {contact.phone}</a><p>{address}</p>
    <a rel="noreferrer" href={"https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(address!)}>ნავიგაცია</a>
  </> : <p role="status">{loading?"იტვირთება…":"წვდომის ვადა დასრულდა. დაუბრუნდით მძღოლის გზავნილებს."}</p>}</main>;
}
