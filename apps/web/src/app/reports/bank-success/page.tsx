"use client";
import {useEffect,useMemo,useState} from "react";
import Link from "next/link";
import {AppShell} from "@/components/app-shell";
import {EmptyState,PageFrame,PageLoader,Surface} from "@/components/ui";
import {apiFetch} from "@/lib/api";
import {formatTransactionDateIst} from "@/lib/transaction-ist.mjs";

type Row={
 flow:"CASH_IN"|"CARD_TO_BANK";
 customerId:string|null;customer:string;mobile:string;beneficiary:string;bank:string;lastFour:string;ifsc:string;
 sourceAccountId:string;sourceAccount:string;provider:string;completed:number;
 lastSuccess:string;latestTransactionId:string;latestTransactionNumber:string;
};
type Report={totalCompleted:number;cashInCompleted:number;cardToBankCompleted:number;distinctBanks:number;groups:Row[];skippedIncomplete:number;note:string};
const flowName=(flow:Row["flow"])=>flow==="CARD_TO_BANK"?"Credit Card → Bank":"Cash In → Bank";
const istDay=(daysAgo=0)=>new Date(Date.now()+330*60_000-daysAgo*86400_000).toISOString().slice(0,10);
const csvCell=(value:string|number)=>{
 const raw=String(value??"");
 const safe=/^[\s\u0000-\u001f]*[=+@-]/.test(raw)?"'"+raw:raw;
 return '"'+safe.replaceAll('"','""')+'"';
};

export default function BankSuccessReportPage(){
 const [from,setFrom]=useState(""),[to,setTo]=useState("");
 const [mobile,setMobile]=useState("");
 const [search,setSearch]=useState(""),[provider,setProvider]=useState(""),[flow,setFlow]=useState<"ALL"|"CASH_IN"|"CARD_TO_BANK">("ALL");
 const [report,setReport]=useState<Report|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState("");
 const [loadedQuery,setLoadedQuery]=useState("");
 const queryKey=from+"|"+to+"|"+mobile;
 const validMobile=mobile.length===0||/^[6-9]\d{9}$/.test(mobile);
 useEffect(()=>{
  const number=new URLSearchParams(window.location.search).get("mobile")?.trim()||"";
  if(/^[6-9]\d{9}$/.test(number))setMobile(number);
 },[]);
 // Search automatically once the mobile number is complete. Never show
 // unfiltered all-customer data while a number is only partially entered.
 useEffect(()=>{
  const number=mobile.trim();
  const key=from+"|"+to+"|"+mobile;
  if(from&&to&&from>to){
   setError("From date must not be later than To date.");setLoading(false);setReport(null);return;
  }
  if(number&&!/^[6-9]\d{9}$/.test(number)){
   setError("");setReport(null);setLoadedQuery("");setLoading(false);return;
  }
  let active=true;
  const controller=new AbortController();
  const q=new URLSearchParams();
  if(from)q.set("from",from);if(to)q.set("to",to);if(number)q.set("mobile",number);
  setReport(null);setLoading(true);setError("");
  const timer=window.setTimeout(()=>{
   apiFetch<Report>("/reports/bank-success"+(q.size?"?"+q.toString():""),{signal:controller.signal})
    .then(data=>{if(active)setReport(data);})
    .catch(err=>{if(active){setReport(null);setError(err instanceof Error?err.message:"Could not load bank history");}})
    .finally(()=>{if(active){setLoadedQuery(key);setLoading(false);}});
  },number?300:0);
  return()=>{active=false;controller.abort();window.clearTimeout(timer);};
 },[from,to,mobile]);
 const providers=useMemo(()=>[...new Set((report?.groups||[]).map(row=>row.provider))].sort(),[report]);
 const rows=useMemo(()=>(report?.groups||[]).filter(row=>
  (flow==="ALL"||row.flow===flow)&&(!provider||row.provider===provider)&&
  (!search.trim()||[row.customer,row.mobile,row.beneficiary,row.bank,row.lastFour,row.ifsc,row.provider,row.sourceAccount]
   .some(x=>x.toLowerCase().includes(search.trim().toLowerCase())))),[report,provider,search,flow]);
 function exportCsv(){
  if(!report)return;
  const headings=["Transaction type","Customer","Mobile","Bank","Beneficiary","Account last 4","IFSC","Provider","Actual wallet/source",
   "Recorded completed transfers","Last completed IST","Latest transaction"];
  const records=rows.map(row=>[flowName(row.flow),row.customer,row.mobile,row.bank,row.beneficiary,row.lastFour,row.ifsc,
   row.provider,row.sourceAccount,row.completed,formatTransactionDateIst(row.lastSuccess),row.latestTransactionNumber]);
  const csv="\uFEFF"+[headings,...records].map(line=>line.map(csvCell).join(",")).join("\r\n");
  const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
  const link=document.createElement("a");
  link.href=url;link.download="bank-success-report.csv";document.body.appendChild(link);link.click();link.remove();
  window.setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 return <AppShell><PageFrame>
  <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
   <div><p className="text-xs text-[var(--text-muted)]"><Link href="/reports" className="text-[var(--accent)]">Reports</Link> / Bank Success</p>
    <h1 className="mt-1 text-2xl font-black">Bank Success Report</h1>
    <p className="mt-1 text-xs leading-5 text-[var(--text-muted)]">Recorded Cash In bank transfers and Credit Card → Bank payouts grouped by the actual paying wallet or bank.</p>
   </div>
   <div className="flex gap-2 print:hidden">
    <button type="button" disabled={loading||!report} onClick={()=>window.print()} className="rounded-lg border border-[var(--border)] px-4 py-2 text-xs font-bold">Print</button>
    <button type="button" disabled={loading||!report} onClick={exportCsv} className="app-primary-button px-4 py-2 text-xs font-bold">Export CSV</button>
   </div>
  </div>
  <Surface className="mb-4 p-4 print:hidden">
   <div className="mb-3 flex flex-wrap items-end gap-2">
    <label className="min-w-[180px] flex-1 text-xs font-bold">Customer mobile · automatic lookup
     <input type="tel" inputMode="numeric" maxLength={10} className="app-control mt-1 w-full" placeholder="10-digit mobile" value={mobile}
      onChange={e=>setMobile(e.target.value.replace(/\D/g,"").slice(0,10))}/></label>
    <button type="button" onClick={()=>{setMobile("");setSearch("");setProvider("");setFlow("ALL");}} className="min-h-10 rounded-lg border border-[var(--border)] px-3 text-xs font-bold">All customers</button>
    <span role="status" className="w-full text-xs font-semibold text-[var(--text-muted)]">{mobile.length===0?"Enter a mobile number to narrow the report.":mobile.length<10?"Enter all 10 digits to automatically load this customer's previous bank transfers.":!/^[6-9]\d{9}$/.test(mobile)?"Enter a valid 10-digit Indian mobile number.":loading?"Checking bank history…":"Bank history updated automatically."}</span>
   </div>
   <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Transaction type">
    {([["ALL","All bank payouts"],["CASH_IN","Cash In → Bank"],["CARD_TO_BANK","Credit Card → Bank"]] as const).map(([value,label])=>
      <button key={value} type="button" aria-pressed={flow===value} onClick={()=>setFlow(value)} className={"rounded-lg border px-3 py-2 text-xs font-bold "+(flow===value?"border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]":"border-[var(--border)]")}>{label}</button>)}
   </div>
   <div className="mb-3 flex flex-wrap gap-2">
    <button type="button" onClick={()=>{setFrom("");setTo("");}} className="rounded-lg border border-[var(--border)] px-3 py-2 text-xs font-bold">All history</button>
    <button type="button" onClick={()=>{setFrom(istDay(6));setTo(istDay());}} className="rounded-lg border border-[var(--border)] px-3 py-2 text-xs font-bold">Last 7 days</button>
    <button type="button" onClick={()=>{setFrom(istDay(29));setTo(istDay());}} className="rounded-lg border border-[var(--border)] px-3 py-2 text-xs font-bold">Last 30 days</button>
   </div>
   <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
    <label className="text-xs font-bold">Completed from (IST)<input className="app-control mt-1 w-full" type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label>
    <label className="text-xs font-bold">Completed to (IST)<input className="app-control mt-1 w-full" type="date" value={to} onChange={e=>setTo(e.target.value)}/></label>
    <label className="text-xs font-bold">Name, bank, last 4, IFSC<input className="app-control mt-1 w-full" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search matches"/></label>
    <label className="text-xs font-bold">Previously used provider<select className="app-control mt-1 w-full" value={provider} onChange={e=>setProvider(e.target.value)}>
     <option value="">All providers</option>{providers.map(name=><option key={name}>{name}</option>)}</select></label>
   </div>
  </Surface>
  {error?<p role="alert" className="mb-3 rounded-lg bg-rose-50 p-3 text-sm font-bold text-rose-700">{error}</p>:null}
  {!validMobile?<p className="rounded-xl border border-[var(--border)] p-4 text-xs text-[var(--text-muted)]">Enter the full 10-digit mobile number to see the matching bank history automatically.</p>:
   loading||loadedQuery!==queryKey?<PageLoader label="Loading bank transfer history…"/>:report?<>
   <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
    <Surface className="p-3"><p className="text-xs text-[var(--text-muted)]">Recorded completed</p><p className="mt-1 text-xl font-black">{flow==="ALL"?report.totalCompleted:flow==="CARD_TO_BANK"?report.cardToBankCompleted:report.cashInCompleted}</p><p className="text-[10px] text-[var(--text-muted)]">Cash In {report.cashInCompleted} · Card to Bank {report.cardToBankCompleted}</p></Surface>
    <Surface className="p-3"><p className="text-xs text-[var(--text-muted)]">Distinct bank accounts (all types)</p><p className="mt-1 text-xl font-black">{report.distinctBanks}</p></Surface>
    <Surface className="p-3"><p className="text-xs text-[var(--text-muted)]">Bank/provider matches</p><p className="mt-1 text-xl font-black">{rows.length}</p></Surface>
   </div>
   <p className="mb-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-900">{report.note}
    {report.skippedIncomplete>0?" "+report.skippedIncomplete+" historical source or destination details were insufficient for a reliable match.":""}
   </p>
   <Surface className="overflow-hidden">
    <h2 className="border-b border-[var(--border)] px-4 py-3 text-sm font-black">Bank beneficiary × payout type × previously used provider</h2>
    {rows.length?<div className="overflow-x-auto"><table className="w-full min-w-[870px] text-left text-xs">
     <thead className="bg-[var(--surface-soft)] uppercase text-[10px] text-[var(--text-muted)]"><tr>
      {["Type","Customer / mobile","Beneficiary bank","Account","Provider / wallet","Completed","Last completed (IST)","Source transaction"].map(v=><th key={v} className="px-3 py-3">{v}</th>)}
     </tr></thead><tbody>{rows.map((row,i)=><tr key={i} className="border-t border-[var(--border)]">
      <td className="px-3 py-3 font-bold">{flowName(row.flow)}</td>
      <td className="px-3 py-3"><strong>{row.customer||"Walk-in customer"}</strong><p>{row.mobile||"No linked mobile"}</p></td>
      <td className="px-3 py-3"><strong>{row.beneficiary}</strong><p>{row.bank||"Bank not recorded"}</p></td>
      <td className="whitespace-nowrap px-3 py-3 font-mono font-bold">•••• {row.lastFour}<p className="font-sans font-normal">{row.ifsc||"IFSC not recorded"}</p></td>
      <td className="px-3 py-3 font-bold">{row.provider}<p className="font-normal text-[var(--text-muted)]">{row.sourceAccount}</p></td>
      <td className="px-3 py-3 font-black">{row.completed}</td>
      <td className="whitespace-nowrap px-3 py-3">{formatTransactionDateIst(row.lastSuccess)}</td>
      <td className="px-3 py-3"><Link href={"/transactions/"+encodeURIComponent(row.latestTransactionId)} className="font-bold text-[var(--accent)]">{row.latestTransactionNumber}</Link></td>
     </tr>)}</tbody></table></div>:<div className="p-4"><EmptyState title="No matching completed bank transfers"/></div>}
   </Surface>
  </>:null}
 </PageFrame></AppShell>;
}