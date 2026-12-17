"use client";

export type CardBilling = {
  statementDay?: number|null; paymentDueDay?: number|null;
  statementDate?: string|null; paymentDueDate?: string|null;
  statementDueAmount?: string|number|null; minimumDueAmount?: string|number|null;
  reminderDays?: number|null;
};
const numericFields = ["statementDay","paymentDueDay","statementDueAmount","minimumDueAmount","reminderDays"] as const;
export function billingPayload(form: HTMLFormElement) {
  const data = new FormData(form);
  if (!data.has("statementDay")) return {};
  return {
    ...Object.fromEntries(numericFields.map(k=>[k,data.get(k)===""?null:Number(data.get(k))])),
    statementDate: data.get("statementDate") || null,
    paymentDueDate: data.get("paymentDueDate") || null,
  };
}
export function CardBillingFields({value={}}:{value?:CardBilling}) {
  const field = (name:keyof CardBilling,label:string,type:"number"|"date",min?:number,max?:number,step?:string) =>
    <label key={name} className="block"><span className="mb-1 block text-xs font-semibold">{label}</span>
      <input name={name} className="app-control" type={type} min={min} max={max} step={step}
        defaultValue={value[name]??(name==="reminderDays"?3:"")} /></label>;
  return <details className="col-span-full rounded-xl border border-[var(--border)] p-3" open={Boolean(value.statementDay||value.paymentDueDate)}>
    <summary className="cursor-pointer text-sm font-bold">Card billing cycle (optional)</summary>
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
      {field("statementDay","Monthly statement day","number",1,31,"1")}
      {field("paymentDueDay","Monthly due day","number",1,31,"1")}
      {field("statementDate","Statement generation date","date")}
      {field("paymentDueDate","Payment due date","date")}
      {field("statementDueAmount","Statement amount still due (₹)","number",0,undefined,"0.01")}
      {field("minimumDueAmount","Minimum amount due (₹)","number",0,undefined,"0.01")}
      {field("reminderDays","Remind before due (days)","number",0,31,"1")}
    </div>
    <p className="mt-2 text-xs text-[var(--text-muted)]">Enter dates and amounts from the bank statement. Update the remaining statement amount after payments. These details do not change ledger balances.</p>
  </details>;
}
export function billingSummary(v:CardBilling) {
  const parts:string[]=[];
  if(v.statementDay)parts.push("Statement day "+v.statementDay);
  if(v.paymentDueDay)parts.push("Due day "+v.paymentDueDay);
  if(v.statementDate)parts.push("Statement "+v.statementDate.split("-").reverse().join("/"));
  if(v.paymentDueDate){
    const today = new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
    const days=Math.round((Date.parse(v.paymentDueDate+"T00:00:00Z")-Date.parse(today+"T00:00:00Z"))/86400000);
    const remaining=v.statementDueAmount==null?null:Number(v.statementDueAmount);
    const alert=remaining===0?" · marked paid":days<0?" · overdue — verify":days===0?" · due today":days<=(v.reminderDays??3)?" · due in "+days+"d":"";
    parts.push("Due "+v.paymentDueDate.split("-").reverse().join("/")+alert);
  }
  const money=(amount:string|number)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR"}).format(Number(amount));
  if(v.statementDueAmount!=null)parts.push("Statement due "+money(v.statementDueAmount));
  if(v.minimumDueAmount!=null)parts.push("Minimum "+money(v.minimumDueAmount));
  return parts.join(" · ");
}
