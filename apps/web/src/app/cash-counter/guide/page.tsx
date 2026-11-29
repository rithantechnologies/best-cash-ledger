"use client";

import { useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/app-shell";

type Step = {
  id: string; title: string; kind: string; description: string;
  verify: string; warning: string; href: string; action: string;
};

const steps: Step[] = [
  {
    id:"drawer", title:"Choose the correct drawer", kind:"Start of shift",
    description:"Sign in with your own staff account. Open Daily Cash and select your assigned cash drawer. Do not operate the Main Cash Reserve as staff.",
    verify:"Confirm the drawer name and responsible operator match the real counter.",
    warning:"Do not use another staff member's drawer or login.",
    href:"/cash-counter", action:"Open Daily Cash",
  },
  {
    id:"open", title:"Count the opening cash", kind:"Start of shift",
    description:"Count the actual notes by denomination and start the session. If cash is issued from the owner reserve, the owner must use the correct open source drawer; a counted opening amount is not itself a new sale.",
    verify:"Match the opening count with physical notes and the correct source, if any.",
    warning:"Do not record owner-to-staff transfers twice.",
    href:"/cash-counter", action:"Open session",
  },
  {
    id:"cash-in", title:"Customer brings cash — Cash In", kind:"Every transaction",
    description:"Choose Cash In → Transfer. Enter the transfer principal and actual customer commission; select how the commission was received. Customer name/mobile may be added. Save the entry and give the correct cash change.",
    verify:"Confirm actual physical cash received and any commission cash/digital split.",
    warning:"The transfer principal is not business income. Do not claim the beneficiary was paid before the wallet transfer is confirmed.",
    href:"/cash-counter", action:"Cash In",
  },
  {
    id:"cash-out", title:"Customer receives cash — Cash Out", kind:"Every transaction",
    description:"Choose Cash Out and select UPI/QR, AEPS or Micro ATM. Enter the cash paid, transaction success/failure, and commission. Record only the physical cash handed to the customer.",
    verify:"Match customer receipt, provider result and exact cash paid.",
    warning:"Do not pay cash for a failed provider transaction. Provider settlement must be verified.",
    href:"/cash-counter", action:"Cash Out",
  },
  {
    id:"service", title:"Service sales and partner costs", kind:"Every transaction",
    description:"Use Service for printing, Xerox, Aadhaar-related services and similar work. Record the full customer charge. Choose Done by us or Partner, then Paid now or Pay later if an external partner performed it.",
    verify:"Check gross service revenue, partner charge, receiving channel and any partner payable.",
    warning:"Service revenue is different from transfer principal. Only cash receipts affect physical cash.",
    href:"/cash-counter", action:"Record a service",
  },
  {
    id:"rush", title:"Busy-period bulk entry", kind:"During rush hours",
    description:"Use the spreadsheet-style Rush Entry when many customers arrive. Enter each row once with minimum details, save, then return to the normal transaction/pending list to finish details later.",
    verify:"Check the count of saved rows and confirm none were duplicated.",
    warning:"Do not re-enter a transaction just because its details remain Pending.",
    href:"/cash-counter", action:"Open bulk entry",
  },
  {
    id:"pending", title:"Complete every pending transfer", kind:"Before closing",
    description:"In Pending, open the saved transaction. Select the actual wallet/bank/provider that handled the payout or settlement. For split bank transfers, source allocations must total the beneficiary payout. Record actual provider charges and UTR/reference.",
    verify:"Check the source balances, beneficiary, payout total, charges and original transaction date.",
    warning:"Completing a saved entry records missing details; it must not create a second cash receipt or payout.",
    href:"/cash-counter", action:"Review Pending",
  },
  {
    id:"handover", title:"Count, reconcile and hand over", kind:"End of shift",
    description:"Count closing notes by denomination. Compare with Cash in Hand, review Pending and identify discrepancies. Close session, or choose a person/drawer handover as appropriate. Another session may be opened later.",
    verify:"Confirm cash count, closing variance, pending list and handover recipient.",
    warning:"Staff cannot approve cash discrepancies. Ask owner/admin to resolve or approve eligible minor rounding.",
    href:"/cash-counter", action:"Close cash",
  },
  {
    id:"cards", title:"Saved customers, cards and follow-ups", kind:"Other modules",
    description:"Practice searching customers by name/mobile/card, adding cards, selecting correct payout bank, reviewing failed card retry follow-ups and checking payout status. Do not repeat a saved card swipe merely to close a follow-up.",
    verify:"Confirm the selected card, customer, recipient and linked transaction history.",
    warning:"Follow-up notes alone never create card swipes, credits or refunds.",
    href:"/follow-ups", action:"Open Follow-ups",
  },
  {
    id:"reports", title:"Expenses, account ledgers and reports", kind:"Other modules",
    description:"Save expenses under their real category, account and original business date. Check the latest entry in Transactions, review wallet/account ledger movements and inspect the daily report with explicit IST times.",
    verify:"Check category, reference, paying account and whether the expense is Pending.",
    warning:"Do not mark an expense paid unless money was actually paid from the chosen account.",
    href:"/expenses", action:"Open Expenses",
  },
];

export default function DailyCashGuidePage() {
  const [confirmed,setConfirmed]=useState<Record<string,boolean>>({});
  const completed=steps.filter(step=>confirmed[step.id]).length;

  return <AppShell>
    <main className="mx-auto max-w-6xl space-y-5 pb-12">
      <div className="rounded-[24px] border border-[var(--border)] bg-[var(--surface)] px-5 py-6 shadow-sm sm:px-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <p className="text-[11px] font-extrabold uppercase tracking-[.15em] text-[var(--accent)]">Cash Ledger · Staff training</p>
            <h1 className="mt-2 text-2xl font-black tracking-[-.04em] text-[var(--text)] sm:text-3xl">Daily Cash & operations walkthrough</h1>
            <p className="mt-2 text-sm leading-6 text-[var(--text-muted)]">
              Practice these steps on a real authorized shift with the owner or senior cashier. The boxes below are a temporary on-screen training aid, not an audited approval or financial transaction.
            </p>
          </div>
          <div className="flex gap-2">
            <Link href="/cash-counter" className="inline-flex min-h-10 items-center rounded-xl border border-[var(--border)] px-4 text-xs font-bold text-[var(--text)]">Back to Daily Cash</Link>
            <button type="button" onClick={()=>window.print()} className="app-primary-button min-h-10 px-4 text-xs font-bold">Print guide</button>
          </div>
        </div>
        <div className="mt-5 flex items-center gap-4">
          <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-[var(--accent-soft)]">
            <div className="h-full rounded-full bg-[var(--accent)] transition-all" style={{width:(completed/steps.length*100)+"%"}}/>
          </div>
          <span role="status" className="shrink-0 text-xs font-extrabold text-[var(--accent)]">{completed} / {steps.length} reviewed</span>
        </div>
      </div>
      <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-semibold leading-6 text-amber-900">
        <strong>Financial safety:</strong> This page never saves transactions or cash balances. Do not create fake swipes or cash receipts on production for training. Use a real authorized transaction and compare it with the customer receipt, provider statement and physical cash.
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {steps.map((step,index)=><section key={step.id} className="rounded-[20px] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm sm:p-5">
          <div className="flex items-start gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[var(--accent-soft)] text-sm font-black text-[var(--accent)]">{String(index+1).padStart(2,"0")}</span>
            <div className="min-w-0 flex-1"><span className="text-[10px] font-extrabold uppercase tracking-[.12em] text-[var(--accent)]">{step.kind}</span>
              <h2 className="mt-0.5 text-base font-black tracking-[-.02em]">{step.title}</h2></div>
          </div>
          <p className="mt-3 text-[13px] leading-6 text-[var(--text-muted)]">{step.description}</p>
          <div className="mt-3 rounded-xl bg-[var(--surface-soft)] p-3 text-xs leading-5">
            <p><strong className="text-[var(--text)]">Verify:</strong> {step.verify}</p>
            <p className="mt-2"><strong className="text-[var(--money-out)]">Avoid:</strong> {step.warning}</p>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <label className="flex min-h-10 cursor-pointer items-center gap-2 text-xs font-bold">
              <input type="checkbox" checked={Boolean(confirmed[step.id])} onChange={e=>setConfirmed(current=>({...current,[step.id]:e.target.checked}))}
                className="h-4 w-4 accent-[var(--accent)]"/>
              Reviewed with trainer
            </label>
            <Link href={step.href} className="inline-flex min-h-10 items-center rounded-xl border border-[var(--border)] px-3 text-xs font-extrabold text-[var(--accent)] hover:bg-[var(--accent-soft)]">{step.action} →</Link>
          </div>
        </section>)}
      </div>
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 text-xs leading-6 text-[var(--text-muted)]">
        <strong className="text-[var(--text)]">Owner handover:</strong> Confirm that the assigned staff member can perform the whole shift, including cash counting, posting and completion. This checklist does not replace an owner-signed training record or live reconciliation. Staff initials: __________  Trainer: __________  Date: __________
      </div>
    </main>
  </AppShell>;
}
