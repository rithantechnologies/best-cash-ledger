"use client";

import { SearchableSelect } from "@/components/searchable-select";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { QuickCashRushEntryV2 } from "@/components/quick-cash-rush-entry-v2";
import { CashHistoryChart, CashMovementChart } from "@/components/cash-desk/cash-desk-charts";
import { FundsAllocationDonut } from "@/components/dashboard/dashboard-charts";
import { EmptyState, PageLoader, Surface } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { formatTransactionTimeIst, formatTransactionTimeIstShort, formatTransactionDayIst, transactionInputIstToIso } from "@/lib/transaction-ist.mjs";
import { useRememberedValues } from "@/lib/remembered-values";

type Account={id:string;accountName:string;accountType:string;providerId?:string|null;isActive?:boolean;currentBalance?:string|number};
type PayoutChargeRule={minAmount:string;maxAmount:string|null;calculationType:"PERCENTAGE"|"FIXED";value:string};
type Provider={id:string;name:string;payoutChargeRules:PayoutChargeRule[];microAtmProviderCommissionRules?:PayoutChargeRule[]};
type Count={countType:string;denomination:string;quantity:number;totalAmount:string};
type Movement={
  id:string;activityId?:string;transactionId?:string;direction:"IN"|"OUT";amount:number;runningBalance:number;
  grossAmount:number;netAmount:number;commissionAmount:number;
  description:string|null;transactionNumber:string;transactionType:string;transactionAt:string;
};
type Activity={
  id:string;transactionId:string;transactionNumber:string;serviceType:string;transactionAt:string;
  particular:string;transactionAmount:number;netAmount:number;cashIn:number;cashOut:number;
  commissionAmount:number;customerCommissionAmount?:number;providerCommissionAmount?:number;serviceIncomeAmount?:number;incomeAmount?:number;providerFeeAmount?:number;payoutChargeAmount?:number;profitAmount?:number;
  quickCashDirection?:"IN"|"OUT"|null;quickCashPurpose?:string|null;
  commissionMode?:"CASH"|"UPI"|"SPLIT"|null;commissionCashAmount?:number;commissionDigitalAmount?:number;commissionAccountType?:string|null;commissionAccountName?:string|null;
  servicePaymentMode?:"CASH"|"UPI"|null;servicePaymentAccountType?:string|null;servicePaymentAccountName?:string|null;
  transactionStatus?:string;runningBalance:number;movementCount:number;
};
type ServiceSummary={
  id:string;transactionAmount:number;cashIn:number;cashOut:number;commissionAmount:number;serviceIncomeAmount?:number;incomeAmount?:number;count:number;
};
type UserRef={id:string;fullName:string}|null;
type Operator={id:string;fullName:string;role:{name:string}};
type Session={
  id:string;cashAccountId:string;businessDate:string;openedAt:string;openingTotal:string;
  expectedClosingTotal:string|null;liveExpectedClosingTotal?:number;liveCashIn?:number;liveCashOut?:number;
  actualClosingTotal:string|null;differenceAmount:string|null;adjustmentTransactionId?:string|null;status:string;closingNotes:string|null;
  cashAccount:{accountName:string};denominationCounts:Count[];movements?:Movement[];activities?:Activity[];
  serviceSummary?:ServiceSummary[];commissionEarned?:number;serviceIncomeEarned?:number;totalIncomeEarned?:number;
  incomeCashReceived?:number;incomeDigitalReceived?:number;incomeUnallocated?:number;transactionCount?:number;
  openedBy?:UserRef;closedBy?:UserRef;closedAt?:string|null;
};

type QuickCashDirection="IN"|"OUT";
type QuickCashOutType="UPI_QR"|"AEPS"|"MICRO_ATM";
type QuickCashFieldErrors={amount?:string;commission?:string;cashReceived?:string;serviceName?:string;transferType?:string;servicePaymentAccount?:string;servicePartnerName?:string;servicePartnerCharge?:string;servicePartnerPaymentAccount?:string;aadhaarLastFour?:string;customerBank?:string;cardLastFour?:string};
type ServiceConfig={id:string;name:string;defaultAmount:string|number|null;allowPartnerFulfillment:boolean;partnerOnly:boolean;partnerNames:string[];defaultPartnerName:string|null;defaultPartnerCharge:string|number|null;isActive:boolean};
type CashInTransferTypeConfig={id:string;name:string;transferMode:"UPI"|"BANK";defaultCommissionRate:string|number;isActive:boolean};
type QuickSavedDestination={key:string;mode:"BANK"|"UPI";source:"SAVED"|"RECENT";title:string;subtitle:string;accountHolder?:string;accountNumber?:string;ifsc?:string;upi?:string;isLastUsed?:boolean};
type QuickAepsAccount={id:string;bankName:string;holderName:string;prNumberLastFour?:string|null;aadhaarLastFour?:string|null};
type QuickServiceReference={id?:string;key?:string;serviceName:string;referenceNumber:string;nickname?:string|null;ownerName?:string|null;providerName?:string|null};
type BankSuccessRow={flow:"CASH_IN"|"CARD_TO_BANK";customerId:string|null;customer:string;mobile:string;beneficiary:string;bank:string;
 lastFour:string;ifsc:string;sourceAccountId:string;sourceAccount:string;provider:string;
 completed:number;lastSuccess:string;latestTransactionNumber:string;latestTransactionId:string};
type BankSuccessHistory={groups:BankSuccessRow[];totalCompleted:number;skippedIncomplete:number;note:string};
type QuickCustomerProfile={cards?:{id:string;bankName:string;lastFourDigits:string;nickname:string|null}[];customer:{id:string;fullName:string;mobile:string|null;ebNumber?:string|null};savedDestinations:QuickSavedDestination[];recentDestinations:QuickSavedDestination[];aepsAccounts:QuickAepsAccount[];serviceProfiles?:(QuickServiceReference&{id:string})[];recentServiceReferences?:QuickServiceReference[]};
type CustomerSuggestion={id:string;customerCode:string;fullName:string;mobile:string|null;ebNumber?:string|null;ebNumbers?:{id:string;number:string;label:string|null;ownerName?:string|null}[]};
type BankBeneficiary={accountHolder:string;accountNumber:string;ifsc:string};
type CompleteSourceAllocation={sourceAccountId:string;amount:string;referenceNumber:string;payoutChargeAmount:string};
const emptyBankBeneficiary=():BankBeneficiary=>({accountHolder:"",accountNumber:"",ifsc:""});
function parseBankBeneficiary(value?:string|null):BankBeneficiary{
  if(!value)return emptyBankBeneficiary();
  try{
    const parsed=JSON.parse(value) as Partial<BankBeneficiary>;
    if(parsed&&typeof parsed==="object"){
      return {
        accountHolder:typeof parsed.accountHolder==="string"?parsed.accountHolder:"",
        accountNumber:typeof parsed.accountNumber==="string"?parsed.accountNumber:"",
        ifsc:typeof parsed.ifsc==="string"?parsed.ifsc:"",
      };
    }
  }catch{}
  return {accountHolder:"",accountNumber:value,ifsc:""};
}
function serializeBankBeneficiary(accountHolder:string,accountNumber:string,ifsc:string){
  const value={accountHolder:accountHolder.trim(),accountNumber:accountNumber.trim(),ifsc:ifsc.trim().toUpperCase()};
  return Object.values(value).some(Boolean)?JSON.stringify(value):"";
}
type QuickCashPending={
  id:string;direction:QuickCashDirection;serviceName?:string|null;customerName:string|null;mobileNumber:string|null;
  amount:string|number;cashReceivedAmount?:string|number|null;customerChangeAmount?:string|number|null;commissionAmount:string|number;commissionCashAmount?:string|number|null;commissionMode?:"CASH"|"UPI"|"SPLIT";
  cashOutType?:QuickCashOutType;aadhaarLastFour?:string|null;customerBankName?:string|null;cardLastFour?:string|null;
  beneficiaryMode?:"UPI"|"BANK"|null;beneficiaryDetails?:string|null;
  createdAt:string;
  transaction:{id:string;transactionNumber:string;transactionAt:string;status:string;notes:string|null};
};
type Range="today"|"7d"|"30d";
type LedgerView="CASHBOOK"|"DETAILED";
type DirectionFilter="ALL"|"IN"|"OUT"|"COMMISSION"|"REVERSAL"|"ADJUSTMENT";
type TxColumn="TIME"|"PARTICULAR"|"SERVICE"|"TXN_AMOUNT"|"CASH_IN"|"CASH_OUT"|"CUSTOMER_FEE"|"PROVIDER_FEE"|"PROFIT"|"DRAWER";
const txColumnDefs:Array<{id:TxColumn;label:string;width:string}>=[
  {id:"TIME",label:"Time",width:"72px"},
  {id:"PARTICULAR",label:"Particular",width:"minmax(200px,1.5fr)"},
  {id:"SERVICE",label:"Service",width:"140px"},
  {id:"TXN_AMOUNT",label:"Txn amount",width:"110px"},
  {id:"CASH_IN",label:"Cash in",width:"105px"},
  {id:"CASH_OUT",label:"Cash out",width:"105px"},
  {id:"CUSTOMER_FEE",label:"Income",width:"115px"},
  {id:"PROVIDER_FEE",label:"Provider fee",width:"115px"},
  {id:"PROFIT",label:"Profit",width:"105px"},
  {id:"DRAWER",label:"Drawer",width:"115px"},
];
const defaultTxColumns:TxColumn[]=txColumnDefs.map((column)=>column.id);

const denominations=[500,200,100,50,20,10,5,2,1];
const money=(value:number|string)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:0}).format(Number(value||0));
const cashMoney=(value:number|string)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",minimumFractionDigits:2,maximumFractionDigits:2}).format(Number(value||0));
const configuredPayoutCharge=(providers:Provider[],account:Account|undefined,amount:number)=>{
  if(!account||account.accountType!=="PROVIDER_WALLET"||!account.providerId||amount<=0)return 0;
  const rules=providers.find((provider)=>provider.id===account.providerId)?.payoutChargeRules??[];
  const rule=rules.find((item)=>amount+0.001>=Number(item.minAmount)&&(item.maxAmount===null||amount<=Number(item.maxAmount)+0.001));
  if(!rule)return 0;
  const value=Number(rule.value||0);
  return Math.round((rule.calculationType==="PERCENTAGE"?amount*value/100:value)*100)/100;
};
const configuredMicroAtmProviderCommission=(providers:Provider[],account:Account|undefined,amount:number)=>{
  if(!account||!account.providerId||amount<=0)return {amount:0,hasRule:false};
  const rules=providers.find((provider)=>provider.id===account.providerId)?.microAtmProviderCommissionRules??[];
  const rule=rules.find((item)=>amount+0.001>=Number(item.minAmount)&&(item.maxAmount===null||amount<=Number(item.maxAmount)+0.001));
  if(!rule)return {amount:0,hasRule:false};
  const value=Number(rule.value||0);
  return {amount:Math.round((rule.calculationType==="PERCENTAGE"?amount*value/100:value)*100)/100,hasRule:true};
};
const words=(value:string)=>value.replaceAll("_"," ").toLowerCase().replace(/\b\w/g,(letter)=>letter.toUpperCase());
const commissionCashPart=(total:number,mode?:string|null,cash?:number|string|null)=>{
  if(cash!==null&&cash!==undefined)return Number(cash||0);
  return mode==="CASH"?Number(total||0):0;
};
const commissionDigitalPart=(total:number,mode?:string|null,cash?:number|string|null)=>
  Math.max(0,Number(total||0)-commissionCashPart(total,mode,cash));
const commissionDigitalLabel=(accountType?:string|null)=>{
  if(accountType==="BANK")return "Bank";
  if(accountType==="UPI")return "UPI";
  if(accountType==="PROVIDER_WALLET")return "Wallet";
  return "Bank/UPI";
};
const mirrorsCompletionCommissionAccount=(item?:QuickCashPending|null,beneficiaryMode?:"UPI"|"BANK")=>Boolean(
  item&&commissionDigitalPart(Number(item.commissionAmount||0),item.commissionMode,item.commissionCashAmount)>0&&(
    (item.direction==="OUT"&&(item.cashOutType??"UPI_QR")==="UPI_QR")||
    (item.direction==="IN"&&(beneficiaryMode??item.beneficiaryMode??"UPI")==="UPI")
  ),
);
const commissionBreakdownLabel=(total:number,mode?:string|null,cash?:number|string|null)=>{
  const cashAmount=commissionCashPart(total,mode,cash);
  const digitalAmount=commissionDigitalPart(total,mode,cash);
  if(cashAmount>0&&digitalAmount>0)return money(cashAmount)+" Cash + "+money(digitalAmount)+" Bank/UPI";
  if(cashAmount>0)return "Cash";
  if(digitalAmount>0)return "Bank/UPI";
  return "";
};
const cashOutTypeLabel=(value?:QuickCashOutType|null)=>value==="AEPS"?"AEPS":value==="MICRO_ATM"?"Micro ATM":"UPI / QR";
const commissionReceiptLabel=(activity:Activity)=>{
  const total=Number(activity.commissionAmount||0);
  if(!total)return "";
  const cash=commissionCashPart(total,activity.commissionMode,activity.commissionCashAmount);
  const digital=commissionDigitalPart(total,activity.commissionMode,activity.commissionCashAmount);
  if(cash>0&&digital>0)return money(cash)+" Cash · "+money(digital)+" "+commissionDigitalLabel(activity.commissionAccountType);
  if(cash>0)return "Cash";
  return commissionDigitalLabel(activity.commissionAccountType);
};
const isCashInTransferService=(value:string)=>value==="GPAY_TRANSFER"||value==="BANK_TRANSFER"||value.startsWith("CASH_IN_TRANSFER::");
const friendlyService=(value:string)=>{
  if(value.startsWith("CASH_IN_TRANSFER::"))return value.slice("CASH_IN_TRANSFER::".length);
  if(value.startsWith("SERVICE_INCOME::"))return value.slice("SERVICE_INCOME::".length);
  const labels:Record<string,string>={
    CARD_SWIPE:"Card Swipe",
    CASH_TRANSFER:"Cash Transfer / UPI",
    GPAY_TRANSFER:"GPay / UPI Transfer",
    BANK_TRANSFER:"Bank Transfer",
    SERVICE_INCOME:"Service Income",
    AEPS_WITHDRAWAL:"Aadhaar / AePS",
    MICRO_ATM:"Micro ATM",
    ATM_WITHDRAWAL:"ATM Cash Added",
    CUSTOMER_PAYOUT:"Customer Payout",
    CUSTOMER_RECEIPT:"Customer Receipt",
    BUSINESS_EXPENSE:"Expense",
    PERSONAL_EXPENSE:"Expense",
    INTERNAL_TRANSFER:"Internal Transfer",
    OWNER_CC_PAYMENT:"Credit Card Payment",
    CASH_ADJUSTMENT:"Cash Adjustment",
    REVERSAL:"Reversal",
  };
  return labels[value]??words(value);
};

function CountGrid({
  qty,setQty,compact=false,
}:{
  qty:Record<number,string>;
  setQty:(updater:(current:Record<number,string>)=>Record<number,string>)=>void;
  compact?:boolean;
}){
  function step(note:number,delta:number){
    setQty((current)=>({...current,[note]:String(Math.max(0,Number(current[note]||0)+delta))}));
  }
  return <div className={compact?"grid gap-2":"grid gap-2 xl:grid-cols-2"}>
    {denominations.map((note)=><div key={note} className="cash-count-row grid grid-cols-[56px_minmax(0,1fr)_88px] items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5">
      <strong className="money text-sm">₹{note}</strong>
      <div className="cash-count-control grid min-w-0 grid-cols-[40px_minmax(48px,1fr)_40px] items-center overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface-soft)]">
        <button type="button" aria-label={"Decrease ₹"+note+" note quantity"} onClick={()=>step(note,-1)} className="h-11 text-lg font-bold text-[var(--text-muted)]">−</button>
        <input
          aria-label={"Quantity of ₹"+note+" notes"}
          className="cash-count-input h-11 w-full min-w-0 border-x border-[var(--border)] bg-[var(--surface)] px-1 text-center text-lg font-extrabold text-[var(--text)] outline-none"
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          value={qty[note]||""}
          placeholder="Qty"
          onFocus={(event)=>event.currentTarget.select()}
          onChange={(event)=>{
            const value=event.target.value.replace(/\D/g,"");
            setQty((current)=>({...current,[note]:value}));
          }}
        />
        <button type="button" aria-label={"Increase ₹"+note+" note quantity"} onClick={()=>step(note,1)} className="h-11 text-lg font-bold text-[var(--text-muted)]">+</button>
      </div>
      <span className="cash-count-total money text-right text-[13px] font-bold text-[var(--text-muted)]">{money(note*Number(qty[note]||0))}</span>
    </div>)}
  </div>;
}

function CountBreakdown({counts,type}:{counts:Count[];type:"OPENING"|"CLOSING"}){
  const rows=counts.filter((count)=>count.countType===type&&count.quantity>0).sort((a,b)=>Number(b.denomination)-Number(a.denomination));
  if(!rows.length)return <p className="text-sm text-[var(--text-muted)]">No denomination details recorded.</p>;
  return <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
    {rows.map((count)=><div key={type+"-"+count.denomination} className="rounded-xl bg-[var(--surface-soft)] px-3 py-2">
      <p className="text-sm font-bold">₹{Number(count.denomination)} × {count.quantity}</p>
      <p className="money mt-0.5 text-[13px] text-[var(--text-muted)]">{money(count.totalAmount)}</p>
    </div>)}
  </div>;
}

function MetricCard({
  label,value,detail,tone="default",
}:{
  label:string;value:string;detail?:string;tone?:"default"|"in"|"out"|"accent"|"good"|"bad";
}){
  const toneClass={
    default:"text-[var(--text)]",
    in:"text-[var(--money-in)]",
    out:"text-[var(--money-out)]",
    accent:"text-[var(--accent)]",
    good:"text-[var(--money-in)]",
    bad:"text-[var(--money-out)]",
  }[tone];
  return <div data-tone={tone} className={"cash-desk-metric-card min-w-0 bg-[var(--surface)] p-4 "+(tone==="accent"?"bg-[color-mix(in_srgb,var(--accent-soft)_62%,var(--surface))]":"")}>
    <p className="text-xs font-extrabold uppercase tracking-[.09em] text-[var(--text-muted)]">{label}</p>
    <p className={"money mt-1.5 truncate text-[clamp(1.05rem,5vw,1.45rem)] font-black tracking-[-.04em] "+toneClass}>{value}</p>
    {detail?<p className="mt-1 truncate text-xs font-semibold text-[var(--text-muted)]">{detail}</p>:null}
  </div>;
}

export type CustomerCashModalRequest={
  customerId:string;
  action:"IN"|"OUT"|"RUSH";
  cashOutType?:"UPI_QR"|"AEPS"|"MICRO_ATM";
  entry?:"EB_BILL"|"SERVICE";
};
export default function CashCounterWorkspace({
  modalOnly=false,modalRequest,onModalFinished,
}:{
  modalOnly?:boolean;modalRequest?:CustomerCashModalRequest;
  onModalFinished?:(outcome:"saved"|"cancelled")=>void;
}){
  const router=useRouter();
  const [accounts,setAccounts]=useState<Account[]>([]);
  const [operators,setOperators]=useState<Operator[]>([]);
  const [today,setToday]=useState<Session|null>(null);
  const [history,setHistory]=useState<Session[]>([]);
  const [cashAccountId,setCashAccountId]=useState("");
  const [responsibleUserId,setResponsibleUserId]=useState("");
  const [sourceCashAccountId,setSourceCashAccountId]=useState("");
  const [handoverTarget,setHandoverTarget]=useState("");
  const [qty,setQty]=useState<Record<number,string>>({});
  const [remarks,setRemarks]=useState("");
  const [closing,setClosing]=useState(false);
  const [pendingCloseConfirm,setPendingCloseConfirm]=useState(false);
  const [roundingApproved,setRoundingApproved]=useState(false);
  const [error,setError]=useState("");
  const [cashActionNotice,setCashActionNotice]=useState("");
  // Reuse one key for one quick-cash draft. The API rejects duplicate keys
  // with the original transaction number instead of posting a second movement.
  const quickCashRequestKeyRef=useRef<string|null>(null);
  const [saving,setSaving]=useState(false);
  const [loading,setLoading]=useState(true);
  const [range,setRange]=useState<Range>("today");
  const [ledgerView,setLedgerView]=useState<LedgerView>(()=>{
    if(typeof window==="undefined")return "CASHBOOK";
    return localStorage.getItem("cashledger_daily_cash_view")==="DETAILED"?"DETAILED":"CASHBOOK";
  });
  const [cashBookMobileDirection,setCashBookMobileDirection]=useState<QuickCashDirection>("IN");
  const [cashBookPageSize,setCashBookPageSize]=useState<30|50>(30);
  const [cashBookPages,setCashBookPages]=useState<Record<QuickCashDirection,number>>({IN:1,OUT:1});
  const transactionPageSize=30;
  const [transactionPage,setTransactionPage]=useState(1);
  const [direction,setDirection]=useState<DirectionFilter>("ALL");
  const [serviceFilter,setServiceFilter]=useState<string|null>(null);
  const [txColumns,setTxColumns]=useState<TxColumn[]>(()=>{
    if(typeof window==="undefined")return defaultTxColumns;
    try{
      const saved=JSON.parse(localStorage.getItem("cashledger_daily_cash_columns")||"[]") as TxColumn[];
      return saved.length?saved.filter((id)=>defaultTxColumns.includes(id)):defaultTxColumns;
    }catch{return defaultTxColumns;}
  });
  const [selectedActivityId,setSelectedActivityId]=useState<string|null>(null);
  const [selectedHistoryId,setSelectedHistoryId]=useState<string|null>(null);
  const [quickDirection,setQuickDirection]=useState<QuickCashDirection|null>(null);
  const [rushProfileCustomerId,setRushProfileCustomerId]=useState("");
  const rushHadSavesRef=useRef(false);
  const returnCustomerProfileRef=useRef("");
  const pendingEbQuickLaunchRef=useRef(false);
  const [quickCashOutType,setQuickCashOutType]=useState<QuickCashOutType>("UPI_QR");
  const [quickSuccessful,setQuickSuccessful]=useState(true);
  const [quickAmount,setQuickAmount]=useState("");
  const [quickPurpose,setQuickPurpose]=useState<"TRANSFER"|"SERVICE">("TRANSFER");
  const [quickServiceName,setQuickServiceName]=useState("");
  const [quickServiceProfileId,setQuickServiceProfileId]=useState("");
  const [quickServiceReference,setQuickServiceReference]=useState("");
  const [quickServiceReferenceLabel,setQuickServiceReferenceLabel]=useState("");
  const [quickServiceProviderName,setQuickServiceProviderName]=useState("");
  const [quickCommission,setQuickCommission]=useState("");
  const [quickCommissionOverridden,setQuickCommissionOverridden]=useState(false);
  const [quickCommissionMode,setQuickCommissionMode]=useState<"CASH"|"UPI"|"SPLIT">("CASH");
  const [quickCommissionCash,setQuickCommissionCash]=useState("");
  const [quickCashReceived,setQuickCashReceived]=useState("");
  const [quickCashReceivedOverridden,setQuickCashReceivedOverridden]=useState(false);
  const [quickTransferTypeId,setQuickTransferTypeId]=useState("");
  const [quickBeneficiaryMode,setQuickBeneficiaryMode]=useState<"UPI"|"BANK">("UPI");
  const [quickBeneficiaryUpi,setQuickBeneficiaryUpi]=useState("");
  const [quickBankAccountHolder,setQuickBankAccountHolder]=useState("");
  const [quickBankAccountNumber,setQuickBankAccountNumber]=useState("");
  const [quickBankIfsc,setQuickBankIfsc]=useState("");
  const [quickServicePaymentMode,setQuickServicePaymentMode]=useState<"CASH"|"UPI">("CASH");
  const [quickServicePaymentAccountId,setQuickServicePaymentAccountId]=useState("");
  const [quickServiceFulfillmentMode,setQuickServiceFulfillmentMode]=useState<"INTERNAL"|"PARTNER">("INTERNAL");
  const [quickServicePartnerName,setQuickServicePartnerName]=useState("");
  const [quickServicePartnerCharge,setQuickServicePartnerCharge]=useState("");
  const [quickServicePartnerPaymentTiming,setQuickServicePartnerPaymentTiming]=useState<"PAID_NOW"|"PAY_LATER">("PAID_NOW");
  const [quickServicePartnerPaymentAccountId,setQuickServicePartnerPaymentAccountId]=useState("");
  const [quickCustomerId,setQuickCustomerId]=useState("");
  const [quickProfile,setQuickProfile]=useState<QuickCustomerProfile|null>(null);
  const [quickProfileLoading,setQuickProfileLoading]=useState(false);
  const [quickDestinationKey,setQuickDestinationKey]=useState("");
  const [quickAepsAccountId,setQuickAepsAccountId]=useState("");
  const [quickCustomerLookup,setQuickCustomerLookup]=useState("");
  const [quickCustomerSuggestions,setQuickCustomerSuggestions]=useState<CustomerSuggestion[]>([]);
  const [quickEbConnections,setQuickEbConnections]=useState<{id:string;number:string;label:string|null;ownerName?:string|null}[]>([]);
  const quickSelectedCustomerRef=useRef("");
  const [quickCustomerSearchLoading,setQuickCustomerSearchLoading]=useState(false);
  const [quickBankHistory,setQuickBankHistory]=useState<BankSuccessHistory|null>(null);
  const [quickBankHistoryLoading,setQuickBankHistoryLoading]=useState(false);
  const [quickBankHistoryError,setQuickBankHistoryError]=useState("");
  // Register a reusable customer without leaving an unsaved Cash In draft.
  // The optional mobile is not replaced with a fabricated placeholder.
  const [quickRegisterOpen,setQuickRegisterOpen]=useState(false);
  const [quickRegisterName,setQuickRegisterName]=useState("");
  const [quickRegisterMobile,setQuickRegisterMobile]=useState("");
  const [quickRegisterSaving,setQuickRegisterSaving]=useState(false);
  const [quickRegisterError,setQuickRegisterError]=useState("");

  const [quickCustomerName,setQuickCustomerName]=useState("");
  const [quickMobile,setQuickMobile]=useState("");
  const [quickAadhaarLastFour,setQuickAadhaarLastFour]=useState("");
  const [quickCustomerBank,setQuickCustomerBank]=useState("");
  const [quickCardLastFour,setQuickCardLastFour]=useState("");
  const [quickRemarks,setQuickRemarks]=useState("");
  const [quickTransactionAt,setQuickTransactionAt]=useState("");
  const [serviceCatalog,setServiceCatalog]=useState<ServiceConfig[]>([]);
  const [cashInTransferTypes,setCashInTransferTypes]=useState<CashInTransferTypeConfig[]>([]);
  const [providers,setProviders]=useState<Provider[]>([]);
  const [quickFieldErrors,setQuickFieldErrors]=useState<QuickCashFieldErrors>({});
  const [quickError,setQuickError]=useState("");
  const [quickSaving,setQuickSaving]=useState(false);
  const {values:rememberedCustomerNames,remember:rememberCustomerName}=useRememberedValues("cashledger_recent_customer_names",8);
  const quickAmountRef=useRef<HTMLInputElement>(null);
  const quickCommissionRef=useRef<HTMLInputElement>(null);
  const quickCashReceivedRef=useRef<HTMLInputElement>(null);
  const quickServiceRef=useRef<HTMLInputElement>(null);
  const [portalReady,setPortalReady]=useState(false);
  const [pendingQuickCash,setPendingQuickCash]=useState<QuickCashPending[]>([]);
  const pendingPageSize=30;
  const [pendingPage,setPendingPage]=useState(1);
  const [pendingListOpen,setPendingListOpen]=useState(false);
  const [completedQuickCashIds,setCompletedQuickCashIds]=useState<string[]>([]);
  const [completePendingId,setCompletePendingId]=useState<string|null>(null);
  const [completeSourceAccountId,setCompleteSourceAccountId]=useState("");
  const [completeSourceAllocations,setCompleteSourceAllocations]=useState<CompleteSourceAllocation[]>([]);
  const [completePayoutChargeOverride,setCompletePayoutChargeOverride]=useState("");
  const [completeProviderCommissionOverride,setCompleteProviderCommissionOverride]=useState("");
  const [completeCommissionAccountId,setCompleteCommissionAccountId]=useState("");
  const [completeCommissionAccountOverridden,setCompleteCommissionAccountOverridden]=useState(false);
  const [completeBeneficiaryMode,setCompleteBeneficiaryMode]=useState<"UPI"|"BANK">("UPI");
  const [completeBeneficiaryUpi,setCompleteBeneficiaryUpi]=useState("");
  const [completeBankAccountHolder,setCompleteBankAccountHolder]=useState("");
  const [completeBankAccountNumber,setCompleteBankAccountNumber]=useState("");
  const [completeBankIfsc,setCompleteBankIfsc]=useState("");
  const [completeCustomerName,setCompleteCustomerName]=useState("");
  const [completeMobile,setCompleteMobile]=useState("");
  const [completeReference,setCompleteReference]=useState("");
  const [completeNotes,setCompleteNotes]=useState("");
  const [completeError,setCompleteError]=useState("");
  const [currentUser]=useState<{id?:string;userId?:string;role?:string}>(()=>{if(typeof window==="undefined")return {};try{return JSON.parse(localStorage.getItem("cashledger_user")||"{}");}catch{return {};}});
  const role=currentUser.role??"";
  const pendingPageCount=Math.max(1,Math.ceil(pendingQuickCash.length/pendingPageSize));
  const currentPendingPage=Math.min(pendingPage,pendingPageCount);
  const pagedPendingQuickCash=useMemo(()=>{
    const start=(currentPendingPage-1)*pendingPageSize;
    return pendingQuickCash.slice(start,start+pendingPageSize);
  },[pendingQuickCash,currentPendingPage]);
  const pendingRange=pendingQuickCash.length
    ?{start:(currentPendingPage-1)*pendingPageSize+1,end:Math.min(currentPendingPage*pendingPageSize,pendingQuickCash.length)}
    :{start:0,end:0};
  const goToPendingPage=(page:number)=>setPendingPage(Math.max(1,Math.min(page,pendingPageCount)));
  const showPendingList=()=>{setPendingListOpen(true);setPendingPage(1);requestAnimationFrame(()=>document.getElementById("pending-cash")?.scrollIntoView({behavior:"smooth",block:"start"}));};
  const completingQuickCash=useMemo(()=>pendingQuickCash.find((item)=>item.id===completePendingId)??null,[pendingQuickCash,completePendingId]);
  const selectedQuickTransferType=useMemo(()=>cashInTransferTypes.find((item)=>item.id===quickTransferTypeId)??null,[cashInTransferTypes,quickTransferTypeId]);
  const quickIsEbBill=quickDirection==="IN"&&quickPurpose==="TRANSFER"&&selectedQuickTransferType?.name.trim().toLowerCase()==="eb bill";
  const quickMatchingServiceReferences=useMemo(()=>[...(quickProfile?.serviceProfiles||[]),...(quickProfile?.recentServiceReferences||[])]
    .filter(item=>item.serviceName.trim().toLowerCase()===quickServiceName.trim().toLowerCase()),[quickProfile,quickServiceName]);
  const completingIsEbBill=completingQuickCash?.direction==="IN"&&completingQuickCash.serviceName?.trim().toLowerCase()==="eb bill";
  const quickCommissionValue=Number(quickCommission||0);
  const quickCommissionCashValue=quickCommissionMode==="CASH"?quickCommissionValue:quickCommissionMode==="SPLIT"?Number(quickCommissionCash||0):0;
  const quickCashAmountDue=quickDirection==="IN"&&quickPurpose==="TRANSFER"?Math.round((Number(quickAmount||0)+quickCommissionCashValue)*100)/100:0;
  const quickCashReceivedValue=Number(quickCashReceived||0);
  const quickCustomerChange=Math.max(0,Math.round((quickCashReceivedValue-quickCashAmountDue)*100)/100);
  const quickCashShort=Math.max(0,Math.round((quickCashAmountDue-quickCashReceivedValue)*100)/100);
  const completionAccounts=useMemo(()=>accounts.filter((account)=>account.isActive!==false&&["BANK","UPI","PROVIDER_WALLET"].includes(account.accountType)),[accounts]);
  const completionWalletAccounts=useMemo(()=>completionAccounts.filter((account)=>account.accountType==="PROVIDER_WALLET"),[completionAccounts]);
  const paySwitchCompletionAccountId=useMemo(()=>completionWalletAccounts.find((account)=>account.accountName.toUpperCase().includes("PAYSWITCH"))?.id??"",[completionWalletAccounts]);
  const digiSevaCompletionAccountId=useMemo(()=>completionAccounts.find((account)=>account.accountName.toUpperCase().includes("DIGISEVA"))?.id??"",[completionAccounts]);
  const bankTransferSplitCompletion=Boolean(completingQuickCash?.direction==="IN"&&completeBeneficiaryMode==="BANK");
  const completionSourceAccounts=completionAccounts;
  const completeAllocatedAmount=useMemo(()=>completeSourceAllocations.reduce((sum,row)=>sum+Number(row.amount||0),0),[completeSourceAllocations]);
  const completeAllocationRemaining=Number(completingQuickCash?.amount||0)-completeAllocatedAmount;
  const completeAllocationValid=!bankTransferSplitCompletion||(
    completeSourceAllocations.length>0&&
    completeSourceAllocations.every((row)=>Boolean(row.sourceAccountId)&&Number(row.amount)>0)&&
    Math.abs(completeAllocationRemaining)<0.005
  );
  const completePayoutChargeBreakdown=useMemo(()=>{
    if(completingQuickCash?.direction!=="IN")return [] as Array<{accountName:string;amount:number}>;
    if(bankTransferSplitCompletion){
      return completeSourceAllocations.map((row)=>{
        const account=completionAccounts.find((item)=>item.id===row.sourceAccountId);
        return {accountName:account?.accountName??"Wallet",amount:row.payoutChargeAmount.trim()!==""?Number(row.payoutChargeAmount):configuredPayoutCharge(providers,account,Number(row.amount||0))};
      }).filter((row)=>row.amount>0);
    }
    const account=completionAccounts.find((item)=>item.id===completeSourceAccountId);
    const amount=completePayoutChargeOverride.trim()!==""?Number(completePayoutChargeOverride):configuredPayoutCharge(providers,account,Number(completingQuickCash?.amount||0));
    return amount>0?[{accountName:account?.accountName??"Wallet",amount}]:[];
  },[bankTransferSplitCompletion,completeSourceAccountId,completeSourceAllocations,completePayoutChargeOverride,completingQuickCash?.amount,completingQuickCash?.direction,completionAccounts,providers]);
  const completePayoutChargeTotal=completePayoutChargeBreakdown.reduce((sum,row)=>sum+row.amount,0);
  const completeCustomerCommission=Number(completingQuickCash?.commissionAmount||0);
  const completeNetEarningAfterPayout=Math.round((completeCustomerCommission-completePayoutChargeTotal)*100)/100;
  const completeSelectedSourceAccount=completionAccounts.find((account)=>account.id===completeSourceAccountId);
  const isCompletingMicroAtm=completingQuickCash?.direction==="OUT"&&completingQuickCash.cashOutType==="MICRO_ATM";
  const configuredMicroAtmCommission=configuredMicroAtmProviderCommission(providers,completeSelectedSourceAccount,Number(completingQuickCash?.amount||0));
  const completeProviderCommission=isCompletingMicroAtm
    ?completeProviderCommissionOverride.trim()!==""?Number(completeProviderCommissionOverride):configuredMicroAtmCommission.amount
    :0;
  const completeSelectedSourceBalance=Number(completeSelectedSourceAccount?.currentBalance??0);
  const completeAfterPayoutBalance=completeSelectedSourceAccount&&completingQuickCash?.direction==="IN"&&!bankTransferSplitCompletion
    ?Math.round((completeSelectedSourceBalance-Number(completingQuickCash?.amount||0)-completePayoutChargeTotal)*100)/100
    :null;
  const roinetCompletionAccountId=useMemo(()=>{
    const roinetAccounts=completionAccounts.filter((account)=>account.accountName.toUpperCase().includes("ROINET"));
    if(roinetAccounts.length<=1)return roinetAccounts[0]?.id??"";
    const me=currentUser.id??currentUser.userId??"";
    const operatorName=operators.find((operator)=>operator.id===me)?.fullName.toUpperCase()??"";
    const operatorParts=operatorName.split(/\s+/).filter((part)=>part.length>=3);
    return roinetAccounts.find((account)=>operatorParts.some((part)=>account.accountName.toUpperCase().includes(part)))?.id??roinetAccounts[0]?.id??"";
  },[completionAccounts,currentUser.id,currentUser.userId,operators]);

  const load=async(preferredCashAccountId?:string)=>{
    const [accountRows,balanceRows,historyRows,operatorRows,serviceRows,transferTypeRows,providerRows]=await Promise.all([
      apiFetch<Account[]>("/accounts"),
      apiFetch<Account[]>("/dashboard/accounts"),
      apiFetch<Session[]>("/cash-counter/history"),
      apiFetch<Operator[]>("/cash-counter/operators"),
      apiFetch<ServiceConfig[]>("/settings/services"),
      apiFetch<CashInTransferTypeConfig[]>("/settings/cash-in-transfer-types"),
      apiFetch<Provider[]>("/providers"),
    ]);
    const balanceMap=new Map(balanceRows.map((account)=>[account.id,account]));
    const mergedAccounts=accountRows.map((account)=>({
      ...account,
      currentBalance:balanceMap.get(account.id)?.currentBalance??account.currentBalance??0,
    }));
    const cashRows=mergedAccounts.filter((account)=>account.accountType==="CASH"&&account.isActive!==false);
    // Pending-clearing links target the drawer attached to the original entry.
    const linkedDrawer=typeof window!=="undefined"&&!modalOnly
      ?new URLSearchParams(window.location.search).get("cashAccountId"):"";
    const requestedDrawer=linkedDrawer&&cashRows.some(account=>account.id===linkedDrawer)?linkedDrawer:"";
    let targetId=preferredCashAccountId||requestedDrawer||cashAccountId||cashRows[0]?.id||"";
    let session=targetId
      ?await apiFetch<Session|null>("/cash-counter/current?cashAccountId="+encodeURIComponent(targetId))
      :null;
    if(modalOnly&&(!session||session.status!=="OPEN")&&!preferredCashAccountId){
      for(const candidate of cashRows){
        if(candidate.id===targetId)continue;
        try{
          const alternative=await apiFetch<Session|null>("/cash-counter/current?cashAccountId="+encodeURIComponent(candidate.id));
          if(alternative?.status==="OPEN"){targetId=candidate.id;session=alternative;break;}
        }catch{/* The selected user might not have access to a different cash drawer. */}
      }
    }
    const pending=targetId
      ?await apiFetch<QuickCashPending[]>("/transactions/quick-cash/pending?cashAccountId="+encodeURIComponent(targetId))
      :[];
    setAccounts(mergedAccounts);setToday(session);setHistory(historyRows);setOperators(operatorRows);setPendingQuickCash(pending);setServiceCatalog(serviceRows);setCashInTransferTypes(transferTypeRows);setProviders(providerRows);
    if(targetId)setCashAccountId(targetId);
    const me=currentUser.id??currentUser.userId??"";
    if(!responsibleUserId)setResponsibleUserId(me||operatorRows[0]?.id||"");
  };

  useEffect(()=>{load().catch(()=>setError("Failed to load cash desk")).finally(()=>setLoading(false));},[]);
  useEffect(()=>{
    if(modalOnly||loading||typeof window==="undefined")return;
    const url=new URL(window.location.href);
    const requested=url.searchParams.get("completePending");
    if(!requested)return;
    // Consume the one-time intent before opening the modal so a later session
    // refresh cannot reopen it or complete a different transaction.
    url.searchParams.delete("completePending");
    url.searchParams.delete("cashAccountId");
    window.history.replaceState({},"",url.pathname+url.search+url.hash);
    const item=pendingQuickCash.find(pending=>pending.id===requested);
    if(item){
      openPendingCompletion(item);
    }else{
      setError("Pending clearing is unavailable for this transaction. It may already be completed or your account may not have access. Review pending entries in the correct cash drawer.");
      setPendingListOpen(true);
    }
  },[loading,modalOnly,pendingQuickCash]);
  useEffect(()=>{setPortalReady(true);},[]);
  useEffect(()=>{
    const openQuickCash=(event:Event)=>{
      const requested=(event as CustomEvent<QuickCashDirection>).detail;
      if(modalOnly||requested!=="IN"&&requested!=="OUT")return;
      if(!today||today.status==="CLOSED"){
        setError("Open or reopen the cash session to record "+(requested==="IN"?"Cash In":"Cash Out"));
        window.scrollTo({top:0,behavior:"smooth"});
        return;
      }
      setError("");setQuickError("");setQuickFieldErrors({});setQuickDirection(requested);
    };
    window.addEventListener("cashledger:open-quick-cash",openQuickCash);
    return()=>window.removeEventListener("cashledger:open-quick-cash",openQuickCash);
  },[today?.id,today?.status]);
  useEffect(()=>{
    if(selectedQuickTransferType)setQuickBeneficiaryMode(selectedQuickTransferType.transferMode);
  },[selectedQuickTransferType]);
  useEffect(()=>{
    if(!pendingEbQuickLaunchRef.current||!cashInTransferTypes.length)return;
    const ebType=cashInTransferTypes.find(item=>item.isActive&&item.name.trim().toLowerCase()==="eb bill");
    if(ebType){setQuickTransferTypeId(ebType.id);setQuickBeneficiaryMode("UPI");}
    pendingEbQuickLaunchRef.current=false;
  },[cashInTransferTypes]);
  useEffect(()=>{
    if(quickDirection!=="IN"||quickPurpose!=="TRANSFER"||!selectedQuickTransferType||quickCommissionOverridden)return;
    const amount=Number(quickAmount);
    if(!quickAmount.trim()||!Number.isFinite(amount)||amount<=0){setQuickCommission("");return;}
    const rate=Number(selectedQuickTransferType.defaultCommissionRate||0);
    const calculated=amount<=500?10:Math.round((amount*rate/100)*100)/100;
    setQuickCommission(String(calculated));
  },[quickDirection,quickPurpose,quickAmount,selectedQuickTransferType,quickCommissionOverridden]);
  useEffect(()=>{
    if(quickDirection!=="IN"||quickPurpose!=="TRANSFER"||quickCashReceivedOverridden)return;
    setQuickCashReceived(quickCashAmountDue>0?String(quickCashAmountDue):"");
  },[quickDirection,quickPurpose,quickCashAmountDue,quickCashReceivedOverridden]);
  useEffect(()=>{
    if(typeof window!=="undefined")localStorage.setItem("cashledger_daily_cash_columns",JSON.stringify(txColumns));
  },[txColumns]);
  useEffect(()=>{
    if(!portalReady||(!quickDirection&&!completePendingId&&!pendingCloseConfirm))return;
    const previous=document.body.style.overflow;
    document.body.style.overflow="hidden";
    return()=>{document.body.style.overflow=previous;};
  },[portalReady,quickDirection,completePendingId,pendingCloseConfirm]);
  useEffect(()=>{
    if(!quickDirection)return;
    const handleEscape=(event:KeyboardEvent)=>{
      if(event.key==="Escape"&&!quickSaving&&!quickRegisterSaving){event.preventDefault();closeQuickCash();}
    };
    window.addEventListener("keydown",handleEscape);
    return()=>window.removeEventListener("keydown",handleEscape);
  },[quickDirection,quickSaving,quickRegisterSaving,modalOnly,onModalFinished]);
  useEffect(()=>{
    if(quickCustomerId||!quickDirection||quickDirection==="IN"&&quickPurpose==="SERVICE"&&!quickIsEbBill){
      setQuickCustomerSuggestions([]);setQuickCustomerSearchLoading(false);return;
    }
    const query=quickCustomerLookup.trim();
    if(query.length<2){
      setQuickCustomerSuggestions([]);setQuickCustomerSearchLoading(false);return;
    }
    let cancelled=false;
    setQuickCustomerSearchLoading(true);
    const timer=window.setTimeout(()=>{
      apiFetch<CustomerSuggestion[]>("/search/customers?q="+encodeURIComponent(query))
        .then((rows)=>{if(!cancelled)setQuickCustomerSuggestions(rows);})
        .catch(()=>{if(!cancelled)setQuickCustomerSuggestions([]);})
        .finally(()=>{if(!cancelled)setQuickCustomerSearchLoading(false);});
    },180);
    return()=>{cancelled=true;window.clearTimeout(timer);};
  },[quickDirection,quickPurpose,quickCashOutType,quickIsEbBill,quickCustomerLookup,quickCustomerId]);
  // Mobile/selected-customer lookup is read-only: the actual previous wallet
  // source is displayed, never automatically selected or charged.
  useEffect(()=>{
    if(quickDirection!=="IN"||quickPurpose!=="TRANSFER"||quickBeneficiaryMode!=="BANK"){
      setQuickBankHistory(null);setQuickBankHistoryError("");setQuickBankHistoryLoading(false);return;
    }
    const enteredMobile=/^[6-9]\d{9}$/.test(quickMobile.trim())?quickMobile.trim():
      /^[6-9]\d{9}$/.test(quickCustomerLookup.trim())?quickCustomerLookup.trim():"";
    const query=enteredMobile?"mobile="+encodeURIComponent(enteredMobile):
      quickCustomerId?"customerId="+encodeURIComponent(quickCustomerId):"";
    if(!query){setQuickBankHistory(null);setQuickBankHistoryError("");setQuickBankHistoryLoading(false);return;}
    let active=true;
    const controller=new AbortController();
    setQuickBankHistory(null);setQuickBankHistoryLoading(true);setQuickBankHistoryError("");
    const timer=window.setTimeout(()=>{
      apiFetch<BankSuccessHistory>("/reports/bank-success?"+query,{signal:controller.signal})
        .then(rows=>{if(active)setQuickBankHistory(rows);})
        .catch(error=>{if(active)setQuickBankHistoryError(error instanceof Error?error.message:"Bank history unavailable");})
        .finally(()=>{if(active)setQuickBankHistoryLoading(false);});
    },220);
    return()=>{active=false;controller.abort();window.clearTimeout(timer);};
  },[quickDirection,quickPurpose,quickBeneficiaryMode,quickCustomerId,quickMobile,quickCustomerLookup]);
  useEffect(()=>{
    if(!today||today.status==="CLOSED"||typeof window==="undefined")return;
    const deepLink=new URLSearchParams(window.location.search);
    const requested=deepLink.get("quick");
    const rushRequested=deepLink.get("rush");
    const originCustomer=deepLink.get("origin")==="customer"?deepLink.get("customerId")||"":"";
    if(/^[0-9a-z-]{10,100}$/i.test(originCustomer))returnCustomerProfileRef.current=originCustomer;
    if(rushRequested==="1"){
      setRushProfileCustomerId(new URLSearchParams(window.location.search).get("customerId")||"");
      const url=new URL(window.location.href);url.searchParams.delete("rush");url.searchParams.delete("customerId");url.searchParams.delete("origin");
      window.history.replaceState({}, "",url.pathname+url.search+url.hash);
    }
    if(requested==="IN"||requested==="OUT"){
      setError("");setQuickError("");setQuickFieldErrors({});
      setQuickDirection(requested);
      const requestedOutType=deepLink.get("cashOutType");
      if(requested==="OUT"&&(requestedOutType==="AEPS"||requestedOutType==="MICRO_ATM"||requestedOutType==="UPI_QR")){
        setQuickCashOutType(requestedOutType);
        if(requestedOutType==="MICRO_ATM"){setQuickCommissionMode("UPI");setQuickCommissionCash("");}
      }
      const entry=new URLSearchParams(window.location.search).get("entry");
      if(entry==="EB_BILL"){
        pendingEbQuickLaunchRef.current=true;
        const ebType=cashInTransferTypes.find(item=>item.isActive&&item.name.trim().toLowerCase()==="eb bill");
        if(ebType){setQuickTransferTypeId(ebType.id);setQuickBeneficiaryMode("UPI");}
      }
      const presetCustomerId=new URLSearchParams(window.location.search).get("customerId");
      if(presetCustomerId){
        setQuickProfileLoading(true);
        quickSelectedCustomerRef.current=presetCustomerId;
        apiFetch<QuickCustomerProfile>("/customers/"+encodeURIComponent(presetCustomerId)+"/quick-entry-profile").then(profile=>{
          if(quickSelectedCustomerRef.current!==presetCustomerId)return;
          setQuickCustomerId(profile.customer.id);setQuickCustomerName(profile.customer.fullName);
          setQuickMobile(profile.customer.mobile||"");setQuickCustomerLookup(profile.customer.fullName+(profile.customer.mobile?" · "+profile.customer.mobile:""));
          setQuickProfile(profile);
          const eb=profile.serviceProfiles?.filter(item=>item.serviceName.trim().toLowerCase()==="eb bill").map(item=>({id:item.id,number:item.referenceNumber,label:item.nickname||null,ownerName:item.ownerName}))||[];setQuickEbConnections(eb);
          const wantedMode=cashInTransferTypes.find(item=>item.id===quickTransferTypeId)?.transferMode||"UPI";
          const candidates=[...(profile.savedDestinations||[]),...(profile.recentDestinations||[])].filter(item=>item.mode===wantedMode);
          if(entry==="EB_BILL"){if(eb.length===1)setQuickBeneficiaryUpi(eb[0].number);else if(!eb.length&&profile.customer.ebNumber)setQuickBeneficiaryUpi(profile.customer.ebNumber);}
          else if(candidates.length===1)applyQuickDestination(candidates[0]);
          if(requestedOutType==="MICRO_ATM"&&profile.cards?.length===1){
            setQuickCardLastFour(profile.cards[0].lastFourDigits);setQuickCustomerBank(profile.cards[0].bankName);
          }else if(requestedOutType==="AEPS"&&profile.aepsAccounts?.length===1){
            applySavedAepsAccount(profile.aepsAccounts[0]);
          }
        }).catch(()=>{}).finally(()=>{if(quickSelectedCustomerRef.current===presetCustomerId)setQuickProfileLoading(false);});
      }
      const url=new URL(window.location.href);
      url.searchParams.delete("quick");url.searchParams.delete("customerId");url.searchParams.delete("entry");url.searchParams.delete("origin");url.searchParams.delete("cashOutType");
      window.history.replaceState({}, "", url.pathname+url.search+url.hash);
    }
  },[today?.id,today?.status]);
  useEffect(()=>{
    if(!modalOnly||!modalRequest||loading||!today||today.status!=="OPEN")return;
    const request=modalRequest;
    if(request.action==="RUSH"){setRushProfileCustomerId(request.customerId);return;}
    setQuickDirection(request.action);
    setQuickError("");setQuickFieldErrors({});
    const kind=request.action==="OUT"?(request.cashOutType||"UPI_QR"):"UPI_QR";
    setQuickCashOutType(kind);
    if(kind==="MICRO_ATM"){setQuickCommissionMode("UPI");setQuickCommissionCash("");}
    if(request.entry==="SERVICE")setQuickPurpose("SERVICE");
    if(request.entry==="EB_BILL"){
      const eb=cashInTransferTypes.find(item=>item.isActive&&item.name.trim().toLowerCase()==="eb bill");
      if(eb){setQuickTransferTypeId(eb.id);setQuickBeneficiaryMode("UPI");}
      else setQuickError("EB Bill service is unavailable. Ask an administrator to configure it.");
    }
    const customerId=request.customerId;
    if(!customerId)return;
    quickSelectedCustomerRef.current=customerId;setQuickProfileLoading(true);
    let cancelled=false;
    apiFetch<QuickCustomerProfile>("/customers/"+encodeURIComponent(customerId)+"/quick-entry-profile")
      .then(profile=>{
        if(cancelled||quickSelectedCustomerRef.current!==customerId)return;
        setQuickCustomerId(customerId);setQuickCustomerName(profile.customer.fullName);
        setQuickMobile(profile.customer.mobile||"");
        setQuickCustomerLookup(profile.customer.fullName+(profile.customer.mobile?" · "+profile.customer.mobile:""));
        setQuickProfile(profile);
        const ebProfiles=profile.serviceProfiles?.filter(item=>item.serviceName.trim().toLowerCase()==="eb bill").map(item=>({id:item.id,number:item.referenceNumber,label:item.nickname||null,ownerName:item.ownerName}))||[];
        setQuickEbConnections(ebProfiles);
        if(request.entry==="EB_BILL"){
          if(ebProfiles.length===1)setQuickBeneficiaryUpi(ebProfiles[0].number);
          else if(ebProfiles.length===0&&profile.customer.ebNumber)setQuickBeneficiaryUpi(profile.customer.ebNumber);
          return;
        }
        if(request.entry==="SERVICE"){
          const saved=[...(profile.serviceProfiles||[]),...(profile.recentServiceReferences||[])]
            .filter(item=>item.serviceName.trim().toLowerCase()!=="eb bill");
          if(saved.length===1){
            const config=serviceCatalog.find(item=>item.isActive!==false&&item.name.trim().toLowerCase()===saved[0].serviceName.trim().toLowerCase());
            if(config)selectQuickService(config);
            else setQuickServiceName(saved[0].serviceName);
            chooseQuickServiceReference(saved[0]);
          }
          return;
        }
        if(request.action==="IN"){
          const activeType=cashInTransferTypes.find(item=>item.id===quickTransferTypeId)||cashInTransferTypes.find(item=>item.isActive);
          const mode=activeType?.transferMode||"UPI";
          const matches=[...(profile.savedDestinations||[]),...(profile.recentDestinations||[])].filter(item=>item.mode===mode);
          if(matches.length===1)applyQuickDestination(matches[0]);
        }else if(kind==="AEPS"&&profile.aepsAccounts?.length===1){
          applySavedAepsAccount(profile.aepsAccounts[0]);
        }else if(kind==="MICRO_ATM"&&profile.cards?.length===1){
          setQuickCardLastFour(profile.cards[0].lastFourDigits);setQuickCustomerBank(profile.cards[0].bankName);
        }
      })
      .catch(err=>{if(!cancelled)setQuickError(err instanceof Error?err.message:"Could not load saved customer details");})
      .finally(()=>{if(!cancelled)setQuickProfileLoading(false);});
    return()=>{cancelled=true;quickSelectedCustomerRef.current="";};
  // Initial request remains immutable during a popup session. The live Cash Counter uses its own entry effect.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[modalOnly,modalRequest?.customerId,modalRequest?.action,modalRequest?.cashOutType,modalRequest?.entry,loading,today?.id]);
  const countedTotal=useMemo(()=>denominations.reduce((sum,note)=>sum+note*Number(qty[note]||0),0),[qty]);
  const expected=Number(today?.liveExpectedClosingTotal??today?.expectedClosingTotal??today?.openingTotal??0);
  const cashIn=Number(today?.liveCashIn??0),cashOut=Number(today?.liveCashOut??0);
  const commissionIncome=Number(today?.commissionEarned??0);
  const serviceIncome=Number(today?.serviceIncomeEarned??0);
  const totalIncome=Number(today?.totalIncomeEarned??commissionIncome+serviceIncome);
  const incomeCash=Number(today?.incomeCashReceived??0);
  const incomeDigital=Number(today?.incomeDigitalReceived??0);
  const canConfigure=role==="OWNER"||role==="ADMIN";
  const previewDifference=Math.round((countedTotal-expected)*100)/100;
  const cashMismatch=Math.abs(previewDifference)>=0.01;
  const canApproveCashRounding=canConfigure && cashMismatch &&
    Number.isInteger(countedTotal) && countedTotal===Math.round(expected) &&
    Math.abs(previewDifference)<=0.50;
  const canSubmitClose=!cashMismatch||(canApproveCashRounding&&roundingApproved);
  useEffect(()=>{setRoundingApproved(false);},[qty,expected]);
  const closedDifference=Number(today?.differenceAmount??0);
  const isClosed=today?.status==="CLOSED";
  const cashAccounts=accounts.filter((account)=>account.accountType==="CASH"&&account.isActive!==false);
  const cashDrawer=cashAccounts.find((account)=>account.id===cashAccountId)??cashAccounts[0];
  const anyCashDrawer=accounts.find((account)=>account.accountType==="CASH");
  const otherCashAccounts=cashAccounts.filter((account)=>account.id!==cashAccountId);

  const closedHistory=useMemo(()=>history.filter((session)=>session.status==="CLOSED"),[history]);
  const previousHistory=useMemo(()=>closedHistory.filter((session)=>session.id!==today?.id),[closedHistory,today?.id]);
  const historyRows=useMemo(()=>{
    const limit=range==="7d"?7:30;
    return closedHistory.slice(0,limit).reverse();
  },[closedHistory,range]);

  const serviceGroups=useMemo(()=>{
    const palette=["#55a4f4","#6366d9","#12a47b","#f0ad4e","#d84b5f","#8b5cf6","#14b8a6","#f97316"];
    const rows=(today?.serviceSummary??[])
      .filter((row)=>row.id!=="REVERSAL")
      .map((row)=>({...row,label:friendlyService(row.id),value:row.cashIn+row.cashOut}))
      .filter((row)=>row.value>0);
    const total=Math.max(1,rows.reduce((sum,row)=>sum+row.value,0));
    return rows.map((row,index)=>({
      ...row,
      color:palette[index%palette.length],
      percentage:(row.value/total)*100,
    }));
  },[today?.serviceSummary]);
  const serviceMovementTotal=useMemo(()=>serviceGroups.reduce((sum,row)=>sum+row.value,0),[serviceGroups]);

  useEffect(()=>{
    if(typeof window!=="undefined")localStorage.setItem("cashledger_daily_cash_view",ledgerView);
  },[ledgerView]);

  const cashBookRows=useMemo(()=>{
    const activities=[...(today?.activities??[])]
      .filter((activity)=>activity.serviceType!=="REVERSAL"&&activity.transactionStatus!=="REVERSED")
      .reverse();
    const rowsFor=(target:QuickCashDirection)=>activities
      .filter((activity)=>activity.quickCashDirection
        ?activity.quickCashDirection===target
        :target==="IN"?activity.cashIn>0:activity.cashOut>0)
      .map((activity)=>({
        activity,
        // Quick transfer rows show the principal in Amount; commission stays
        // in the Income column. cashIn/cashOut still drive the real drawer
        // balance and therefore include any cash-paid commission.
        amount:activity.quickCashPurpose==="TRANSFER"
          ?activity.transactionAmount
          :(target==="IN"?activity.cashIn:activity.cashOut),
      }))
      .filter((row)=>row.amount>0);
    return {IN:rowsFor("IN"),OUT:rowsFor("OUT")};
  },[today?.activities]);
  const cashBookTotals=useMemo(()=>{
    const summarize=(rows:typeof cashBookRows.IN)=>({
      amount:rows.reduce((sum,row)=>sum+row.amount,0),
      commission:rows.reduce((sum,row)=>sum+Number(row.activity.commissionAmount||0),0),
      serviceIncome:rows.reduce((sum,row)=>sum+Number(row.activity.serviceIncomeAmount||0),0),
      income:rows.reduce((sum,row)=>sum+Number(row.activity.incomeAmount??row.activity.commissionAmount??0),0),
      commissionCash:rows.reduce((sum,row)=>sum+commissionCashPart(Number(row.activity.commissionAmount||0),row.activity.commissionMode,row.activity.commissionCashAmount),0),
      commissionDigital:rows.reduce((sum,row)=>sum+commissionDigitalPart(Number(row.activity.commissionAmount||0),row.activity.commissionMode,row.activity.commissionCashAmount),0),
    });
    return {IN:summarize(cashBookRows.IN),OUT:summarize(cashBookRows.OUT)};
  },[cashBookRows]);

  const cashBookPageCounts=useMemo(()=>({
    IN:Math.max(1,Math.ceil(cashBookRows.IN.length/cashBookPageSize)),
    OUT:Math.max(1,Math.ceil(cashBookRows.OUT.length/cashBookPageSize)),
  }),[cashBookRows,cashBookPageSize]);
  useEffect(()=>{
    setCashBookPages((current)=>({
      IN:Math.min(current.IN,cashBookPageCounts.IN),
      OUT:Math.min(current.OUT,cashBookPageCounts.OUT),
    }));
  },[cashBookPageCounts.IN,cashBookPageCounts.OUT]);
  const cashBookPageFor=(side:QuickCashDirection)=>Math.min(cashBookPages[side],cashBookPageCounts[side]);
  const cashBookRowsFor=(side:QuickCashDirection)=>{
    const page=cashBookPageFor(side);
    const start=(page-1)*cashBookPageSize;
    return cashBookRows[side].slice(start,start+cashBookPageSize);
  };
  const cashBookRangeFor=(side:QuickCashDirection)=>{
    const total=cashBookRows[side].length;
    if(!total)return {start:0,end:0,total};
    const page=cashBookPageFor(side);
    const start=(page-1)*cashBookPageSize+1;
    return {start,end:Math.min(start+cashBookPageSize-1,total),total};
  };
  const setCashBookPage=(side:QuickCashDirection,page:number)=>{
    setCashBookPages((current)=>({...current,[side]:Math.max(1,Math.min(page,cashBookPageCounts[side]))}));
  };
  const changeCashBookPageSize=(size:30|50)=>{
    setCashBookPageSize(size);
    setCashBookPages({IN:1,OUT:1});
  };

  const visibleActivities=useMemo(()=>{
    return [...(today?.activities??[])].filter((activity)=>{
      const directionMatch=direction==="ALL"||
        (direction==="ADJUSTMENT"?activity.serviceType==="CASH_ADJUSTMENT":
          direction==="REVERSAL"?activity.serviceType==="REVERSAL":
          direction==="COMMISSION"?Number(activity.incomeAmount??activity.commissionAmount??0)>0:
          direction==="IN"?(activity.quickCashDirection?activity.quickCashDirection==="IN":activity.cashIn>0):
          (activity.quickCashDirection?activity.quickCashDirection==="OUT":activity.cashOut>0));
      const serviceMatch=!serviceFilter||activity.serviceType===serviceFilter;
      return directionMatch&&serviceMatch;
    }).reverse();
  },[today?.activities,direction,serviceFilter]);
  const transactionPageCount=Math.max(1,Math.ceil(visibleActivities.length/transactionPageSize));
  const currentTransactionPage=Math.min(transactionPage,transactionPageCount);
  const pagedVisibleActivities=useMemo(()=>{
    const start=(currentTransactionPage-1)*transactionPageSize;
    return visibleActivities.slice(start,start+transactionPageSize);
  },[visibleActivities,currentTransactionPage,transactionPageSize]);
  const transactionRange=visibleActivities.length
    ?{start:(currentTransactionPage-1)*transactionPageSize+1,end:Math.min(currentTransactionPage*transactionPageSize,visibleActivities.length)}
    :{start:0,end:0};
  const goToTransactionPage=(page:number)=>setTransactionPage(Math.max(1,Math.min(page,transactionPageCount)));

  const transactionServices=useMemo(()=>{
    return Array.from(new Set((today?.activities??[]).map((activity)=>activity.serviceType))).sort((a,b)=>friendlyService(a).localeCompare(friendlyService(b)));
  },[today?.activities]);
  const displayedTxColumns=useMemo<TxColumn[]>(()=>direction==="COMMISSION"?["TIME","PARTICULAR","SERVICE","CUSTOMER_FEE"]:txColumns,[direction,txColumns]);
  const txGridTemplate=useMemo(()=>txColumnDefs.filter((column)=>displayedTxColumns.includes(column.id)).map((column)=>column.width).join(" "),[displayedTxColumns]);
  const txTableMinWidth=useMemo(()=>{
    const minimums:Record<TxColumn,number>={
      TIME:72,PARTICULAR:240,SERVICE:140,TXN_AMOUNT:110,CASH_IN:105,CASH_OUT:105,
      CUSTOMER_FEE:115,PROVIDER_FEE:115,PROFIT:105,DRAWER:115,
    };
    const visible=displayedTxColumns.reduce((sum,column)=>sum+minimums[column],0);
    const gaps=Math.max(0,displayedTxColumns.length-1)*16;
    return Math.max(direction==="COMMISSION"?640:760,visible+gaps+40);
  },[displayedTxColumns,direction]);
  const quickServiceOptions=useMemo(()=>serviceCatalog.filter((item)=>item.isActive!==false).slice(0,5),[serviceCatalog]);
  const selectedQuickService=useMemo(()=>serviceCatalog.find((item)=>item.isActive!==false&&item.name.toLowerCase()===quickServiceName.trim().toLowerCase())??null,[serviceCatalog,quickServiceName]);
  const quickServicePartnerCost=quickServiceFulfillmentMode==="PARTNER"?Number(quickServicePartnerCharge||0):0;
  const quickServiceEarning=Number(quickAmount||0)-quickServicePartnerCost;
  const quickServicePartnerPaymentAccounts=useMemo(()=>accounts.filter((account)=>account.isActive!==false&&(account.id===today?.cashAccountId||["BANK","UPI","PROVIDER_WALLET"].includes(account.accountType))),[accounts,today?.cashAccountId]);
  function chooseQuickServiceReference(item:QuickServiceReference){
    setQuickServiceProfileId(item.id||"");
    setQuickServiceReference(item.referenceNumber);
    setQuickServiceReferenceLabel(item.nickname||"");
    setQuickServiceProviderName(item.providerName||"");
  }
  function applySavedAepsAccount(account:QuickAepsAccount){
    setQuickAepsAccountId(account.id);
    setQuickCustomerBank(account.bankName);
    setQuickAadhaarLastFour(/^\d{4}$/.test(account.aadhaarLastFour||"")?account.aadhaarLastFour!:"");
  }
  function selectQuickService(item:ServiceConfig){
    setQuickServiceName(item.name);
    setQuickServiceProfileId("");setQuickServiceReference("");setQuickServiceReferenceLabel("");setQuickServiceProviderName("");
    const references=[...(quickProfile?.serviceProfiles||[]),...(quickProfile?.recentServiceReferences||[])]
      .filter(profile=>profile.serviceName.trim().toLowerCase()===item.name.trim().toLowerCase());
    if(references.length===1)chooseQuickServiceReference(references[0]);
    if(item.defaultAmount!==null&&Number(item.defaultAmount)>0)setQuickAmount(String(Number(item.defaultAmount)));
    setQuickServiceFulfillmentMode(item.partnerOnly?"PARTNER":"INTERNAL");
    setQuickServicePartnerName(item.defaultPartnerName||item.partnerNames?.[0]||"");
    setQuickServicePartnerCharge(item.defaultPartnerCharge!==null&&item.defaultPartnerCharge!==undefined?String(Number(item.defaultPartnerCharge)):"");
    setQuickServicePartnerPaymentTiming("PAID_NOW");
    setQuickServicePartnerPaymentAccountId(today?.cashAccountId||"");
    clearQuickFieldError("serviceName");
    clearQuickFieldError("amount");
    clearQuickFieldError("servicePartnerName");
    clearQuickFieldError("servicePartnerCharge");
    clearQuickFieldError("servicePartnerPaymentAccount");
    setQuickError("");
  }
  function toggleTxColumn(id:TxColumn){
    setTxColumns((current)=>current.includes(id)?(current.length===1?current:current.filter((column)=>column!==id)):[...current,id]);
  }
  function keepQuickFieldVisible(element:HTMLElement){
    window.setTimeout(()=>element.scrollIntoView({behavior:"smooth",block:"center"}),120);
  }

  function denominationPayload(){return denominations.map((denomination)=>({denomination,quantity:Number(qty[denomination]||0)}));}

  async function openCounter(event:FormEvent){
    event.preventDefault();setSaving(true);setError("");
    try{
      let targetId=cashAccountId;
      if(!targetId){
        if(anyCashDrawer){
          if(anyCashDrawer.isActive===false){
            if(!canConfigure)throw new Error("Owner/Admin must reactivate the shop cash drawer.");
            await apiFetch("/accounts/"+anyCashDrawer.id+"/active",{method:"PATCH",body:JSON.stringify({isActive:true})});
          }
          targetId=anyCashDrawer.id;
        }else{
          if(!canConfigure)throw new Error("Owner/Admin must set up the shop cash drawer.");
          const created=await apiFetch<Account>("/accounts",{method:"POST",body:JSON.stringify({
            accountName:"Shop Cash Drawer",accountType:"CASH",accountNature:"ASSET",usageType:"BUSINESS",openingBalance:countedTotal,
          })});
          targetId=created.id;
        }
      }
      await apiFetch("/cash-counter/open",{method:"POST",body:JSON.stringify({cashAccountId:targetId,responsibleUserId:canConfigure?(responsibleUserId||undefined):undefined,sourceCashAccountId:sourceCashAccountId||undefined,denominations:denominationPayload()})});
      setCashAccountId(targetId);setQty({});setSourceCashAccountId("");setRange("today");await load(targetId);
    }catch(err){setError(err instanceof Error?err.message:"Failed to start today's cash desk");}
    finally{setSaving(false);}
  }

  async function performCloseCounter(){
    if(!today||today.status!=="OPEN")return;
    setSaving(true);setError("");
    try{
      const handoverToUserId=handoverTarget.startsWith("user:")?handoverTarget.slice(5):undefined;
      const handoverToCashAccountId=handoverTarget.startsWith("account:")?handoverTarget.slice(8):undefined;
      await apiFetch("/cash-counter/"+today.id+"/close",{method:"POST",body:JSON.stringify({
        denominations:denominationPayload(),
        notes:remarks.trim()||undefined,
        approveCashRounding:cashMismatch && canApproveCashRounding && roundingApproved,
        handoverToUserId,
        handoverToCashAccountId,
      })});
      setPendingCloseConfirm(false);setRoundingApproved(false);setQty({});setRemarks("");setHandoverTarget("");setClosing(false);setRange("today");await load(cashAccountId);
    }catch(err){setError(err instanceof Error?err.message:"Failed to close today's cash desk");}
    finally{setSaving(false);}
  }
  function closeCounter(event:FormEvent){
    event.preventDefault();if(!today||today.status!=="OPEN")return;
    if(!canSubmitClose){
      setError("Cash count differs from the ledger. Review missing transactions or ask the owner to approve a small denomination-rounding adjustment.");return;
    }
    if(pendingQuickCash.length){setPendingCloseConfirm(true);return;}
    void performCloseCounter();
  }

  function resetQuickCash(){
    quickCashRequestKeyRef.current=null;
    quickSelectedCustomerRef.current="";setQuickProfile(null);setQuickProfileLoading(false);setQuickDestinationKey("");setQuickAepsAccountId("");setQuickDirection(null);setQuickCashOutType("UPI_QR");setQuickSuccessful(true);setQuickAmount("");setQuickPurpose("TRANSFER");setQuickServiceName("");setQuickServiceProfileId("");setQuickServiceReference("");setQuickServiceReferenceLabel("");setQuickServiceProviderName("");setQuickCommission("");setQuickCommissionOverridden(false);setQuickCommissionMode("CASH");setQuickCommissionCash("");setQuickCashReceived("");setQuickCashReceivedOverridden(false);setQuickTransferTypeId("");setQuickBeneficiaryMode("UPI");setQuickBeneficiaryUpi("");setQuickBankAccountHolder("");setQuickBankAccountNumber("");setQuickBankIfsc("");setQuickServicePaymentMode("CASH");setQuickServicePaymentAccountId("");setQuickServiceFulfillmentMode("INTERNAL");setQuickServicePartnerName("");setQuickServicePartnerCharge("");setQuickServicePartnerPaymentTiming("PAID_NOW");setQuickServicePartnerPaymentAccountId("");setQuickCustomerId("");setQuickCustomerLookup("");setQuickCustomerSuggestions([]);setQuickEbConnections([]);setQuickCustomerSearchLoading(false);setQuickRegisterOpen(false);setQuickRegisterName("");setQuickRegisterMobile("");setQuickRegisterError("");setQuickCustomerName("");setQuickMobile("");setQuickAadhaarLastFour("");setQuickCustomerBank("");setQuickCardLastFour("");setQuickRemarks("");setQuickTransactionAt("");setQuickFieldErrors({});setQuickError("");
  }
  function closeQuickCash(){
    const customerId=returnCustomerProfileRef.current;
    returnCustomerProfileRef.current="";
    resetQuickCash();
    if(modalOnly){onModalFinished?.("cancelled");return;}
    if(customerId)router.replace("/customers/"+encodeURIComponent(customerId));
  }
  function applyQuickDestination(destination:QuickSavedDestination){
    setQuickDestinationKey(destination.source==="SAVED"?destination.key:"");
    if(destination.mode==="BANK"){
      setQuickBeneficiaryMode("BANK");setQuickBankAccountHolder(destination.accountHolder||"");
      setQuickBankAccountNumber(destination.accountNumber||"");setQuickBankIfsc(destination.ifsc||"");
      setQuickBeneficiaryUpi("");
    }else{
      setQuickBeneficiaryMode("UPI");setQuickBeneficiaryUpi(destination.upi||"");
      setQuickBankAccountHolder("");setQuickBankAccountNumber("");setQuickBankIfsc("");
    }
  }
  function loadQuickCustomerProfile(customerId:string,mode:"BANK"|"UPI",skipDestination=false){
    setQuickProfile(null);setQuickProfileLoading(true);setQuickDestinationKey("");setQuickAepsAccountId("");
    apiFetch<QuickCustomerProfile>("/customers/"+encodeURIComponent(customerId)+"/quick-entry-profile")
      .then(profile=>{
        if(quickSelectedCustomerRef.current!==customerId)return;
        setQuickProfile(profile);
        const candidates=[...(profile.savedDestinations||[]),...(profile.recentDestinations||[])].filter(item=>item.mode===mode);
        if(!skipDestination&&quickDirection==="IN"&&candidates.length===1)applyQuickDestination(candidates[0]);
        const eb=profile.serviceProfiles?.filter(item=>item.serviceName.trim().toLowerCase()==="eb bill").map(item=>({id:item.id,number:item.referenceNumber,label:item.nickname||null,ownerName:item.ownerName}))||[];
        setQuickEbConnections(eb);
        const aeps=profile.aepsAccounts||[];
        if(quickDirection==="OUT"&&quickCashOutType==="AEPS"&&aeps.length===1){
          applySavedAepsAccount(aeps[0]);
        }else if(quickDirection==="OUT"&&quickCashOutType==="MICRO_ATM"&&profile.cards?.length===1){
          setQuickCardLastFour(profile.cards[0].lastFourDigits);setQuickCustomerBank(profile.cards[0].bankName);
        }
      })
      .catch(()=>{if(quickSelectedCustomerRef.current===customerId)setQuickProfile(null);})
      .finally(()=>{if(quickSelectedCustomerRef.current===customerId)setQuickProfileLoading(false);});
  }
  function beginQuickRegistration(){
    const term=quickCustomerLookup.trim();
    const digits=term.replace(/\D/g,"");
    const looksLikePhone=/^\d{6,10}$/.test(term);
    setQuickRegisterName((quickCustomerName.trim()||(looksLikePhone?"":term)).toUpperCase());
    setQuickRegisterMobile((quickMobile|| (looksLikePhone?digits:"")).replace(/\D/g,"").slice(0,10));
    setQuickRegisterError("");
    setQuickRegisterOpen(true);
  }

  async function saveQuickRegistration(){
    if(quickRegisterSaving)return;
    const fullName=quickRegisterName.trim().toUpperCase();
    const mobile=quickRegisterMobile.replace(/\D/g,"");
    if(fullName.length<2){setQuickRegisterError("Enter the customer's name (at least 2 characters).");return;}
    if(mobile&&!/^[6-9]\d{9}$/.test(mobile)){
      setQuickRegisterError("Mobile is optional. If entered, use a valid 10-digit Indian number.");
      return;
    }
    setQuickRegisterSaving(true);setQuickRegisterError("");
    try{
      const types=await apiFetch<Array<{id:string;isActive:boolean;legacyType:string|null}>>("/settings/customer-types?includeInactive=true");
      const type=types.find(item=>item.isActive&&item.legacyType==="REGULAR")||types.find(item=>item.isActive);
      if(!type)throw new Error("No active customer type. Configure a customer type in Settings.");
      const saved=await apiFetch<{id:string;fullName:string;mobile:string|null;customerCode:string}>("/customers",{
        method:"POST",body:JSON.stringify({customerTypeId:type.id,fullName,mobile:mobile||undefined}),
      });
      setQuickRegisterOpen(false);setQuickRegisterError("");
      selectQuickCustomer(saved);
    }catch(error){
      setQuickRegisterError(error instanceof Error?error.message:"Could not register customer.");
    }finally{setQuickRegisterSaving(false);}
  }

  function clearQuickCustomer(){
    setQuickRegisterOpen(false);setQuickRegisterError("");
    quickSelectedCustomerRef.current="";setQuickCustomerId("");setQuickCustomerLookup("");
    setQuickCustomerSuggestions([]);setQuickCustomerName("");setQuickMobile("");
    setQuickProfile(null);setQuickProfileLoading(false);setQuickDestinationKey("");setQuickAepsAccountId("");
    setQuickBankAccountHolder("");setQuickBankAccountNumber("");setQuickBankIfsc("");
    setQuickBeneficiaryUpi("");setQuickCustomerBank("");setQuickAadhaarLastFour("");setQuickCardLastFour("");
    setQuickEbConnections([]);
    setQuickServiceProfileId("");setQuickServiceReference("");setQuickServiceReferenceLabel("");setQuickServiceProviderName("");
  }
  function selectQuickCustomer(customer:CustomerSuggestion){
    rememberCustomerName(customer.fullName);
    const searchTerm=quickCustomerLookup.trim();
    quickSelectedCustomerRef.current=customer.id;
    setQuickRegisterOpen(false);setQuickRegisterError("");
    setQuickCustomerId(customer.id);
    setQuickCustomerLookup(customer.fullName+(customer.mobile?" · "+customer.mobile:""));
    setQuickCustomerName(customer.fullName);
    setQuickMobile(customer.mobile||"");
    loadQuickCustomerProfile(customer.id,quickBeneficiaryMode,quickIsEbBill);
    if(quickIsEbBill){
      const numbers=customer.ebNumbers||[];
      const exactEb=numbers.find(item=>item.number===searchTerm);
      setQuickEbConnections(numbers);
      setQuickBeneficiaryUpi(exactEb?.number||(numbers.length===1?numbers[0].number:""));
      // Search results can be served by an older API: hydrate the saved EB accounts from the full customer profile.
      apiFetch<{customer:{ebNumber?:string|null};serviceProfiles:{id:string;serviceName:string;referenceNumber:string;nickname?:string|null;ownerName?:string|null}[]}>("/customers/"+customer.id+"/quick-entry-profile")
        .then(profile=>{
          if(quickSelectedCustomerRef.current!==customer.id)return;
          const found=profile.serviceProfiles.filter(item=>item.serviceName.trim().toLowerCase()==="eb bill").map(item=>({id:item.id,number:item.referenceNumber,label:item.nickname||null,ownerName:item.ownerName}));
          setQuickEbConnections(found.length?found:numbers);
          const selected=found.find(item=>item.number===searchTerm)||(found.length===1?found[0]:null);
          setQuickBeneficiaryUpi(current=>{
            if(current&&found.some(item=>item.number===current))return current;
            if(selected)return selected.number;
            if(found.length>1)return "";
            return current||profile.customer.ebNumber||"";
          });
        }).catch(()=>{});
    }
    setQuickCustomerSuggestions([]);
    setQuickError("");
  }

  function clearQuickFieldError(field:keyof QuickCashFieldErrors){
    setQuickFieldErrors((current)=>{
      if(!current[field])return current;
      const next={...current};delete next[field];return next;
    });
  }

  async function saveQuickCash(event:FormEvent){
    event.preventDefault();
    if(!quickDirection||!today||isClosed||quickSaving)return;
    const amount=Number(quickAmount),commissionAmount=Number(quickCommission||0),commissionCashAmount=quickCommissionMode==="SPLIT"?Number(quickCommissionCash||0):(quickCommissionMode==="CASH"?commissionAmount:0);
    const purpose=quickDirection==="IN"?quickPurpose:"TRANSFER";
    const cashAmountDue=quickDirection==="IN"&&purpose==="TRANSFER"?Math.round(((Number.isFinite(amount)?amount:0)+(Number.isFinite(commissionCashAmount)?commissionCashAmount:0))*100)/100:0;
    const cashReceivedAmount=quickDirection==="IN"&&purpose==="TRANSFER"?(quickCashReceived.trim()?Number(quickCashReceived):cashAmountDue):0;
    const validation:QuickCashFieldErrors={};
    if(!quickAmount.trim()||!Number.isFinite(amount)||amount<=0)validation.amount="Amount must be greater than 0.";
    if(purpose==="TRANSFER"&&(!Number.isFinite(commissionAmount)||commissionAmount<0))validation.commission="Commission cannot be negative.";
    if(purpose==="TRANSFER"&&!(quickDirection==="OUT"&&quickCashOutType==="MICRO_ATM")&&quickCommissionMode==="SPLIT"&&(!Number.isFinite(commissionCashAmount)||commissionCashAmount<=0||commissionCashAmount>=commissionAmount))validation.commission="For split commission, enter a cash part greater than 0 and less than the total commission.";
    if(quickDirection==="OUT"&&quickCashOutType==="AEPS"&&!/^\d{4}$/.test(quickAadhaarLastFour))validation.aadhaarLastFour="Enter the last 4 Aadhaar digits.";
    if(quickDirection==="OUT"&&quickCashOutType==="MICRO_ATM"&&!/^\d{4}$/.test(quickCardLastFour))validation.cardLastFour="Enter the last 4 card digits.";
    if(quickDirection==="IN"&&purpose==="TRANSFER"&&!selectedQuickTransferType)validation.transferType="Choose a Cash In transfer type.";
    if(quickDirection==="IN"&&purpose==="TRANSFER"&&(!Number.isFinite(cashReceivedAmount)||cashReceivedAmount<cashAmountDue))validation.cashReceived="Customer must give at least "+money(cashAmountDue)+".";
    if(purpose==="SERVICE"&&!quickServiceName.trim())validation.serviceName="Service name is required.";
    if(purpose==="SERVICE"&&quickServicePaymentMode==="UPI"&&!quickServicePaymentAccountId)validation.servicePaymentAccount="Choose the receiving bank / UPI account.";
    if(purpose==="SERVICE"&&selectedQuickService?.partnerOnly&&quickServiceFulfillmentMode!=="PARTNER"){
      validation.servicePartnerName="This service must be done by a partner.";
    }
    if(purpose==="SERVICE"&&selectedQuickService&&!selectedQuickService.allowPartnerFulfillment&&quickServiceFulfillmentMode==="PARTNER"){
      validation.servicePartnerName="Partner fulfilment is disabled for this service.";
    }
    if(purpose==="SERVICE"&&quickServiceFulfillmentMode==="PARTNER"){
      const partnerCharge=Number(quickServicePartnerCharge);
      if(!quickServicePartnerName.trim())validation.servicePartnerName="Enter the partner / company name.";
      if(!quickServicePartnerCharge.trim()||!Number.isFinite(partnerCharge)||partnerCharge<=0)validation.servicePartnerCharge="Partner charge must be greater than 0.";
      if(quickServicePartnerPaymentTiming==="PAID_NOW"&&!quickServicePartnerPaymentAccountId)validation.servicePartnerPaymentAccount="Choose where the partner was paid from.";
    }
    if(Object.keys(validation).length){
      setQuickFieldErrors(validation);setQuickError("");
      requestAnimationFrame(()=>{
        if(validation.amount)quickAmountRef.current?.focus();
        else if(validation.commission)quickCommissionRef.current?.focus();
        else if(validation.cashReceived)quickCashReceivedRef.current?.focus();
        else if(validation.serviceName)quickServiceRef.current?.focus();
      });
      return;
    }
    setQuickSaving(true);setQuickFieldErrors({});setQuickError("");setError("");
    const requestKey=quickCashRequestKeyRef.current||(typeof crypto!=="undefined"&&"randomUUID" in crypto?crypto.randomUUID():"");
    if(requestKey)quickCashRequestKeyRef.current=requestKey;
    try{
      const beneficiaryDetails=!quickIsEbBill&&quickBeneficiaryMode==="BANK"
        ?serializeBankBeneficiary(quickBankAccountHolder,quickBankAccountNumber,quickBankIfsc)
        :quickBeneficiaryUpi.trim();
      await apiFetch("/transactions/quick-cash",{method:"POST",
        headers:requestKey?{"idempotency-key":requestKey}:undefined,
        body:JSON.stringify({
        direction:quickDirection,
        cashAccountId:today.cashAccountId,
        amount,
        cashReceivedAmount:quickDirection==="IN"&&purpose==="TRANSFER"?cashReceivedAmount:undefined,
        purpose,
        serviceName:purpose==="SERVICE"?quickServiceName.trim():(quickDirection==="IN"&&purpose==="TRANSFER"?selectedQuickTransferType?.name:undefined),
        serviceProfileId:purpose==="SERVICE"&&quickServiceProfileId?quickServiceProfileId:undefined,
        serviceReferenceNumber:purpose==="SERVICE"?quickServiceReference.trim()||undefined:undefined,
        serviceReferenceLabel:purpose==="SERVICE"?quickServiceReferenceLabel.trim()||undefined:undefined,
        serviceProviderName:purpose==="SERVICE"?quickServiceProviderName.trim()||undefined:undefined,
        cashOutType:quickDirection==="OUT"?quickCashOutType:undefined,
        successful:quickDirection==="OUT"&&quickCashOutType!=="UPI_QR"?quickSuccessful:undefined,
        customerId:quickCustomerId||undefined,
        customerAepsAccountId:quickDirection==="OUT"&&quickCashOutType==="AEPS"?quickAepsAccountId||undefined:undefined,
        ...(quickDirection==="IN"&&purpose==="TRANSFER"&&!quickIsEbBill&&quickDestinationKey.startsWith("saved:")?(()=>{
          const parts=quickDestinationKey.split(":");return parts[1]==="bank"?{customerBankAccountId:parts[2]}:parts[1]==="upi"?{customerUpiAccountId:parts[2]}:parts[1]==="beneficiary"?{beneficiaryAccountId:parts[2]}:{};
        })():{}),
        aadhaarLastFour:quickDirection==="OUT"&&quickCashOutType==="AEPS"?quickAadhaarLastFour:undefined,
        customerBankName:quickDirection==="OUT"&&(quickCashOutType==="MICRO_ATM"||quickCashOutType==="AEPS")?quickCustomerBank.trim()||undefined:undefined,
        cardLastFour:quickDirection==="OUT"&&quickCashOutType==="MICRO_ATM"?quickCardLastFour:undefined,
        commissionAmount:purpose==="TRANSFER"?(quickDirection==="OUT"&&quickCashOutType!=="UPI_QR"&&!quickSuccessful?0:commissionAmount):0,
        commissionCashAmount:purpose==="TRANSFER"&&commissionAmount>0&&!(quickDirection==="OUT"&&quickCashOutType!=="UPI_QR"&&!quickSuccessful)?(quickDirection==="OUT"&&quickCashOutType==="MICRO_ATM"?0:commissionCashAmount):undefined,
        commissionMode:purpose==="TRANSFER"&&commissionAmount>0&&!(quickDirection==="OUT"&&quickCashOutType!=="UPI_QR"&&!quickSuccessful)?(quickDirection==="OUT"&&quickCashOutType==="MICRO_ATM"?"UPI":quickCommissionMode):undefined,
        beneficiaryMode:purpose==="TRANSFER"&&quickDirection==="IN"?(quickIsEbBill?"UPI":quickBeneficiaryMode):undefined,
        beneficiaryDetails:purpose==="TRANSFER"&&quickDirection==="IN"?beneficiaryDetails||undefined:undefined,
        servicePaymentMode:purpose==="SERVICE"?quickServicePaymentMode:undefined,
        servicePaymentAccountId:purpose==="SERVICE"&&quickServicePaymentMode==="UPI"?quickServicePaymentAccountId||undefined:undefined,
        serviceFulfillmentMode:purpose==="SERVICE"?quickServiceFulfillmentMode:undefined,
        servicePartnerName:purpose==="SERVICE"&&quickServiceFulfillmentMode==="PARTNER"?quickServicePartnerName.trim()||undefined:undefined,
        servicePartnerCharge:purpose==="SERVICE"&&quickServiceFulfillmentMode==="PARTNER"?Number(quickServicePartnerCharge||0):undefined,
        servicePartnerPaymentTiming:purpose==="SERVICE"&&quickServiceFulfillmentMode==="PARTNER"?quickServicePartnerPaymentTiming:undefined,
        servicePartnerPaymentAccountId:purpose==="SERVICE"&&quickServiceFulfillmentMode==="PARTNER"&&quickServicePartnerPaymentTiming==="PAID_NOW"?quickServicePartnerPaymentAccountId||undefined:undefined,
        customerName:quickCustomerName.trim()||undefined,
        mobileNumber:quickMobile.trim()||undefined,
        remarks:quickRemarks.trim()||undefined,
        transactionAt:quickDirection==="OUT"&&quickTransactionAt?transactionInputIstToIso(quickTransactionAt):undefined,
      })});
      rememberCustomerName(quickCustomerName);
      const returnId=returnCustomerProfileRef.current;
      returnCustomerProfileRef.current="";
      resetQuickCash();
      setCashActionNotice("Cash entry saved. Review Pending if transfer, provider or settlement details still need completion.");
      if(modalOnly){onModalFinished?.("saved");}
      else if(returnId)router.replace("/customers/"+encodeURIComponent(returnId)+"?saved=quick");
      else {
        // Refresh is not a second financial write. A refresh failure must
        // NEVER be displayed as "Failed to save cash entry".
        try{await load(today.cashAccountId);}
        catch{setCashActionNotice("Cash entry SAVED, but ledger refresh failed. Reopen Daily Cash to verify; do not save again.");}
      }
    }catch(err){
      const message=err instanceof Error?err.message:"Failed to save cash entry";
      if(message.startsWith("Duplicate request detected: ")){
        // A previous attempt succeeded but its response may have been lost.
        resetQuickCash();
        setCashActionNotice("Already saved as "+message.slice("Duplicate request detected: ".length)+". No second cash entry was posted. Reopen Daily Cash to verify.");
        if(modalOnly)onModalFinished?.("saved");
        else void load(today.cashAccountId).catch(()=>{});
      }else{setQuickError(message);}
    }
    finally{setQuickSaving(false);}
  }

  async function completeQuickCash(event:FormEvent){
    event.preventDefault();
    if(!completePendingId)return;
    if(bankTransferSplitCompletion){
      if(!completeSourceAllocations.length){setCompleteError("Add at least one transfer source account.");return;}
      if(completeSourceAllocations.some((row)=>!row.sourceAccountId||!Number.isFinite(Number(row.amount))||Number(row.amount)<=0)){setCompleteError("Choose a bank or wallet and enter an amount greater than zero for every source.");return;}
      if(Math.abs(completeAllocationRemaining)>=0.005){setCompleteError("Source allocations must equal "+money(Number(completingQuickCash?.amount||0))+".");return;}
      if(completeSourceAllocations.some((row)=>row.payoutChargeAmount.trim()!==""&&(!Number.isFinite(Number(row.payoutChargeAmount))||Number(row.payoutChargeAmount)<0))){setCompleteError("Enter a valid non-negative provider charge.");return;}
    }else if(!completeSourceAccountId){setCompleteError(completingQuickCash?.direction==="OUT"?(completingQuickCash.cashOutType==="AEPS"||completingQuickCash.cashOutType==="MICRO_ATM"?"Select the provider / settlement account.":"Select the bank / UPI account that received the customer payment."):"Select the bank / UPI / wallet account sending the beneficiary transfer.");return;}
    if(completePayoutChargeOverride.trim()!==""&&(!Number.isFinite(Number(completePayoutChargeOverride))||Number(completePayoutChargeOverride)<0)){setCompleteError("Enter a valid non-negative provider charge.");return;}
    if(isCompletingMicroAtm&&(!Number.isFinite(completeProviderCommission)||completeProviderCommission<0)){setCompleteError("Enter a valid provider commission of zero or more.");return;}
    if(commissionDigitalPart(Number(completingQuickCash?.commissionAmount||0),completingQuickCash?.commissionMode,completingQuickCash?.commissionCashAmount)>0&&!completeCommissionAccountId){setCompleteError("Select the account that received the bank / UPI commission.");return;}
    setQuickSaving(true);setCompleteError("");setError("");
    try{
      const beneficiaryDetails=completeBeneficiaryMode==="BANK"
        ?serializeBankBeneficiary(completeBankAccountHolder,completeBankAccountNumber,completeBankIfsc)
        :completeBeneficiaryUpi.trim();
      await apiFetch("/transactions/quick-cash/"+completePendingId+"/complete",{method:"POST",body:JSON.stringify({
        sourceAccountId:bankTransferSplitCompletion?undefined:completeSourceAccountId,
        sourceAllocations:bankTransferSplitCompletion?completeSourceAllocations.map((row)=>({sourceAccountId:row.sourceAccountId,amount:Number(row.amount),referenceNumber:row.referenceNumber.trim()||undefined,payoutChargeAmount:row.payoutChargeAmount.trim()!==""?Number(row.payoutChargeAmount):undefined})):undefined,
        payoutChargeAmount:completingQuickCash?.direction==="IN"&&!bankTransferSplitCompletion&&completePayoutChargeOverride.trim()!==""?Number(completePayoutChargeOverride):undefined,
        providerCommissionAmount:isCompletingMicroAtm&&completeProviderCommissionOverride.trim()!==""?Number(completeProviderCommissionOverride):undefined,
        commissionAccountId:commissionDigitalPart(Number(completingQuickCash?.commissionAmount||0),completingQuickCash?.commissionMode,completingQuickCash?.commissionCashAmount)>0?completeCommissionAccountId||undefined:undefined,
        beneficiaryMode:completingQuickCash?.direction==="IN"&&beneficiaryDetails?completeBeneficiaryMode:undefined,
        beneficiaryDetails:completingQuickCash?.direction==="IN"?beneficiaryDetails||undefined:undefined,
        customerName:completeCustomerName.trim()||undefined,
        mobileNumber:completeMobile.trim()||undefined,
        referenceNumber:completeReference.trim()||undefined,
        notes:completeNotes.trim()||undefined,
      })});
      rememberCustomerName(completeCustomerName);
      setCompletedQuickCashIds((current)=>current.includes(completePendingId)?current:[...current,completePendingId]);
      setCompletePendingId(null);setCompleteSourceAccountId("");setCompleteSourceAllocations([]);setCompletePayoutChargeOverride("");setCompleteProviderCommissionOverride("");setCompleteCommissionAccountId("");setCompleteCommissionAccountOverridden(false);setCompleteBeneficiaryMode("UPI");setCompleteBeneficiaryUpi("");setCompleteBankAccountHolder("");setCompleteBankAccountNumber("");setCompleteBankIfsc("");setCompleteCustomerName("");setCompleteMobile("");setCompleteReference("");setCompleteNotes("");setCompleteError("");
      setCashActionNotice("Pending transaction completed and recorded in the original entry. No second cash movement was created.");
      try{await load(cashAccountId);}
      catch{setCashActionNotice("Pending completion SAVED, but the ledger refresh failed. Reopen Daily Cash to verify; do not submit again.");}
    }catch(err){setCompleteError(err instanceof Error?err.message:"Failed to complete pending cash entry");}
    finally{setQuickSaving(false);}
  }

  function openPendingCompletion(item:QuickCashPending){
    const mode=item.beneficiaryMode==="BANK"?"BANK":"UPI";
    const bank=mode==="BANK"?parseBankBeneficiary(item.beneficiaryDetails):emptyBankBeneficiary();
    const defaultSourceAccountId=item.direction==="IN"
      ?mode==="UPI"?paySwitchCompletionAccountId:""
      :item.cashOutType==="MICRO_ATM"?roinetCompletionAccountId
        :item.cashOutType==="AEPS"?digiSevaCompletionAccountId:"";
    const defaultAllocations=item.direction==="IN"&&mode==="BANK"
      ? [{sourceAccountId:paySwitchCompletionAccountId,amount:String(Number(item.amount||0)),referenceNumber:"",payoutChargeAmount:""}]
      :[];
    const defaultCommissionAccountId=mirrorsCompletionCommissionAccount(item,mode)
      ?defaultSourceAccountId
      :item.direction==="IN"&&mode==="BANK"&&defaultAllocations.length===1
        ?defaultAllocations[0].sourceAccountId
        :"";
    setCompletePendingId(item.id);setCompleteSourceAccountId(defaultSourceAccountId);setCompleteSourceAllocations(defaultAllocations);setCompletePayoutChargeOverride("");setCompleteProviderCommissionOverride("");setCompleteCommissionAccountId(defaultCommissionAccountId);setCompleteCommissionAccountOverridden(false);
    setCompleteBeneficiaryMode(mode);
    setCompleteBeneficiaryUpi(mode==="UPI"?(item.beneficiaryDetails||""):"");
    setCompleteBankAccountHolder(bank.accountHolder);setCompleteBankAccountNumber(bank.accountNumber);setCompleteBankIfsc(bank.ifsc);
    setCompleteCustomerName(item.customerName||"");setCompleteMobile(item.mobileNumber||"");setCompleteReference("");setCompleteNotes("");setCompleteError("");
  }

  async function openPendingCompletionById(transactionId:string){
    let item=pendingQuickCash.find((pending)=>pending.id===transactionId);
    if(!item){
      try{
        const refreshed=await apiFetch<QuickCashPending[]>("/transactions/quick-cash/pending?cashAccountId="+encodeURIComponent(cashAccountId));
        setPendingQuickCash(refreshed);
        item=refreshed.find((pending)=>pending.id===transactionId);
      }catch(err){
        setError(err instanceof Error?err.message:"Could not load pending cash entry");
        return;
      }
    }
    if(!item){setCompletedQuickCashIds((current)=>current.includes(transactionId)?current:[...current,transactionId]);return;}
    openPendingCompletion(item);
  }

  function selectMovement(movement:{id:string;activityId?:string}){
    const activityId=movement.activityId??movement.id;
    setSelectedActivityId(activityId);
    requestAnimationFrame(()=>document.getElementById("cash-activity-"+activityId)?.scrollIntoView({behavior:"smooth",block:"nearest"}));
  }

  async function selectCashAccount(id:string){
    setCashAccountId(id);setQty({});setClosing(false);setSourceCashAccountId("");setHandoverTarget("");setError("");
    try{await load(id);}catch{setError("Failed to load selected cash drawer");}
  }

  const quickCashDialog = portalReady&&quickDirection?createPortal(<div className="fixed inset-0 z-[100] grid place-items-center bg-black/45 p-3 sm:p-5" role="dialog" aria-modal="true" aria-label={quickDirection==="IN"?"Quick cash in":"Quick cash out"}>
      <form onSubmit={saveQuickCash} className="cash-quick-sheet flex max-h-[calc(100dvh-1.5rem)] w-full flex-col overflow-hidden rounded-[24px] bg-[var(--surface)] shadow-2xl sm:max-h-[86dvh] sm:max-w-[520px] sm:rounded-[26px]">
        <div className="flex items-center justify-between px-5 pb-1.5 pt-4">
          <div className="flex items-center gap-3">
            <span className={"grid h-10 w-10 place-items-center rounded-full text-xl font-black "+(quickDirection==="IN"?"bg-emerald-100 text-emerald-700":"bg-rose-100 text-rose-700")}>{quickDirection==="IN"?"↓":"↑"}</span>
            <div>
              <h3 className="text-[22px] font-black tracking-[-.04em]">{quickDirection==="IN"?"Cash In":"Cash Out"}</h3>
              <p className="text-[12px] font-bold text-[var(--text-muted)]">{quickDirection==="IN"&&quickPurpose==="SERVICE"?"Service income · completes now":quickDirection==="OUT"?(quickCashOutType==="AEPS"?"Aadhaar-linked withdrawal · settlement details later":quickCashOutType==="MICRO_ATM"?"Micro ATM withdrawal · settlement details later":"UPI / QR received · cash paid to customer"):"Transfer · complete source later"}</p>
            </div>
          </div>
          <button type="button" disabled={quickSaving||quickRegisterSaving} onClick={closeQuickCash} className="grid h-10 w-10 place-items-center rounded-full bg-[var(--surface-soft)] text-xl font-bold text-[var(--text-muted)]" aria-label="Close">×</button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {quickDirection==="IN"?<div className="mx-5 mt-2 grid grid-cols-2 rounded-[14px] bg-[var(--surface-soft)] p-1">
          <button type="button" onClick={()=>{setQuickPurpose("TRANSFER");setQuickCommissionOverridden(false);setQuickCashReceivedOverridden(false);setQuickError("");clearQuickFieldError("serviceName");}} className={"min-h-9 rounded-[10px] text-[13px] font-black transition "+(quickPurpose==="TRANSFER"?"bg-[var(--surface)] text-[var(--text)] shadow-[0_2px_8px_rgba(15,23,42,.08)]":"text-[var(--text-muted)]")}>Transfer</button>
          <button type="button" onClick={()=>{setQuickPurpose("SERVICE");setQuickCommission("");setQuickCommissionOverridden(false);setQuickCashReceived("");setQuickCashReceivedOverridden(false);setQuickError("");clearQuickFieldError("commission");clearQuickFieldError("cashReceived");}} className={"min-h-9 rounded-[10px] text-[13px] font-black transition "+(quickPurpose==="SERVICE"?"bg-[var(--surface)] text-[var(--text)] shadow-[0_2px_8px_rgba(15,23,42,.08)]":"text-[var(--text-muted)]")}>Service</button>
        </div>:<div className="mx-5 mt-2 grid grid-cols-3 rounded-[14px] bg-[var(--surface-soft)] p-1">
          {(["UPI_QR","AEPS","MICRO_ATM"] as QuickCashOutType[]).map((kind)=><button key={kind} type="button" onClick={()=>{setQuickCashOutType(kind);setQuickSuccessful(true);
            if(kind==="MICRO_ATM"){
              setQuickCommissionMode("UPI");setQuickCommissionCash("");
              if(quickProfile?.cards?.length===1){setQuickCardLastFour(quickProfile.cards[0].lastFourDigits);setQuickCustomerBank(quickProfile.cards[0].bankName);}
              else {setQuickCardLastFour("");setQuickCustomerBank("");}
            }else if(kind==="AEPS"){
              setQuickCommissionMode("CASH");setQuickCommissionCash("");
              if(quickProfile?.aepsAccounts?.length===1)applySavedAepsAccount(quickProfile.aepsAccounts[0]);
              else {setQuickAepsAccountId("");setQuickCustomerBank("");setQuickAadhaarLastFour("");}
            }setQuickError("");setQuickFieldErrors({});}} className={"min-h-10 rounded-[10px] px-2 text-[12px] font-black transition "+(quickCashOutType===kind?"bg-[var(--surface)] text-[var(--text)] shadow-[0_2px_8px_rgba(15,23,42,.08)]":"text-[var(--text-muted)] hover:bg-[var(--surface)] hover:text-[var(--text)]")}>{cashOutTypeLabel(kind)}</button>)}
        </div>}

        <div className="px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4">
          <label className="block">
            <span className="block text-center text-[10px] font-black uppercase tracking-[.16em] text-[var(--text-muted)]">Amount <span className="text-rose-500">*</span></span>
            <div className="mt-1 flex items-center justify-center gap-2 border-b border-[var(--border)] pb-2">
              <span className="quick-cash-amount-currency font-black leading-none text-[var(--text)]">₹</span>
              <input ref={quickAmountRef} autoFocus inputMode="decimal" aria-invalid={Boolean(quickFieldErrors.amount)} aria-describedby={quickFieldErrors.amount?"quick-amount-error":undefined} className="quick-cash-amount-input min-w-0 max-w-[280px] flex-1 appearance-none bg-transparent p-0 text-center tabular-nums text-[var(--text)] placeholder:text-[color-mix(in_srgb,var(--text-muted)_20%,transparent)]" placeholder="0" value={quickAmount} onChange={(event)=>{setQuickAmount(event.target.value.replace(/[^0-9.]/g,""));clearQuickFieldError("amount");setQuickError("");}}/>
            </div>
            {quickFieldErrors.amount?<p id="quick-amount-error" className="mt-2 text-center text-[12px] font-bold text-rose-600">{quickFieldErrors.amount}</p>:null}
          </label>

          {quickPurpose==="TRANSFER"&&quickDirection==="IN"?<div className="mt-3 rounded-[17px] bg-[var(--surface-soft)] p-3">
            <div className="flex items-center justify-between gap-3 px-1"><span className="text-[10px] font-black uppercase tracking-[.1em] text-[var(--text-muted)]">Transfer mode <span className="text-rose-500">*</span></span>{selectedQuickTransferType?<span className="rounded-full bg-blue-50 px-2 py-1 text-[10px] font-black text-blue-700">{Number(quickAmount||0)>0&&Number(quickAmount||0)<=500?"₹10 fee":Number(selectedQuickTransferType.defaultCommissionRate||0)+"% fee"}</span>:null}</div>
            {cashInTransferTypes.length?<div className={"mt-2 grid gap-1 rounded-[12px] bg-[var(--surface)] p-1 "+(cashInTransferTypes.length===2?"grid-cols-2":"grid-cols-1 sm:grid-cols-2")}>
              {cashInTransferTypes.map((item)=><button key={item.id} type="button" onClick={()=>{setQuickBeneficiaryUpi("");if(item.name.trim().toLowerCase()==="eb bill"){const eb=quickProfile?.serviceProfiles?.filter(profile=>profile.serviceName.trim().toLowerCase()==="eb bill").map(profile=>({id:profile.id,number:profile.referenceNumber,label:profile.nickname||null,ownerName:profile.ownerName}))||[];setQuickEbConnections(eb);if(eb.length===1)setQuickBeneficiaryUpi(eb[0].number);else if(!eb.length&&quickProfile?.customer.ebNumber)setQuickBeneficiaryUpi(quickProfile.customer.ebNumber);}setQuickDestinationKey("");setQuickBankAccountHolder("");setQuickBankAccountNumber("");setQuickBankIfsc("");if(item.name.trim().toLowerCase()!=="eb bill"){const choices=[...(quickProfile?.savedDestinations||[]),...(quickProfile?.recentDestinations||[])].filter(x=>x.mode===item.transferMode);if(choices.length===1)applyQuickDestination(choices[0]);}setQuickTransferTypeId(item.id);setQuickBeneficiaryMode(item.name.trim().toLowerCase()==="eb bill"?"UPI":item.transferMode);setQuickCommissionOverridden(false);clearQuickFieldError("transferType");setQuickError("");}} className={"min-h-10 rounded-[9px] px-2 text-[12px] font-black transition "+(quickTransferTypeId===item.id?"bg-blue-50 text-blue-700 shadow-sm":"text-[var(--text-muted)] hover:bg-[var(--surface-soft)]")}>{item.name}</button>)}
            </div>:<p className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-bold text-amber-800">No Cash In transfer types are active. Configure them in Settings.</p>}
            {quickFieldErrors.transferType?<p className="mt-1.5 px-1 text-[12px] font-bold text-rose-600">{quickFieldErrors.transferType}</p>:null}

          </div>:null}

          {quickPurpose==="TRANSFER"?<div className="mt-3 rounded-[17px] bg-[var(--surface-soft)] p-3">
            <div className="flex items-center justify-between gap-4 px-1">
              <p className="text-[10px] font-black uppercase tracking-[.1em] text-[var(--text-muted)]">{quickDirection==="IN"?"Fee":"Commission"} <span className="normal-case font-semibold">(₹0 allowed)</span></p>
              <div className="flex min-w-[150px] items-center justify-end gap-1.5">
                <span className="text-xl font-black">₹</span>
                <input ref={quickCommissionRef} disabled={quickDirection==="OUT"&&quickCashOutType!=="UPI_QR"&&!quickSuccessful} inputMode="decimal" aria-invalid={Boolean(quickFieldErrors.commission)} aria-describedby={quickFieldErrors.commission?"quick-commission-error":undefined} className="quick-cash-commission-input w-[150px] appearance-none bg-transparent p-0 text-right tabular-nums text-[var(--text)] disabled:opacity-40" placeholder="0" value={quickCommission} onChange={(event)=>{setQuickCommission(event.target.value.replace(/[^0-9.]/g,""));if(quickDirection==="IN")setQuickCommissionOverridden(true);clearQuickFieldError("commission");setQuickError("");}}/>
              </div>
            </div>
            {quickFieldErrors.commission?<p id="quick-commission-error" className="px-1 pt-1 text-[12px] font-bold text-rose-600">{quickFieldErrors.commission}</p>:null}
            {Number(quickCommission||0)>0?(quickDirection==="OUT"&&quickCashOutType==="MICRO_ATM"
              ?<p className="mt-2.5 rounded-xl bg-[var(--surface)] px-3 py-2 text-[11px] font-semibold text-[var(--text-muted)]">Enter the commission amount now. Provider / settlement account can be completed later from Pending.</p>
              :<><><p className="mt-2.5 px-1 text-[10px] font-black uppercase tracking-[.08em] text-[var(--text-muted)]">{quickDirection==="IN"?"Fee paid by":"Commission payment mode"}</p><fieldset className="mt-1.5 grid grid-cols-3 rounded-[12px] bg-[var(--surface)] p-1" aria-label={quickDirection==="IN"?"Fee payment mode":"Commission payment mode"}>
                <label className={"relative flex min-h-9 cursor-pointer items-center justify-center rounded-[9px] text-[11px] font-black transition "+(quickCommissionMode==="CASH"?"bg-emerald-50 text-emerald-700 shadow-sm":"text-[var(--text-muted)]")}><input type="radio" name="commissionMode" value="CASH" checked={quickCommissionMode==="CASH"} onChange={()=>{setQuickCommissionMode("CASH");setQuickCommissionCash("");}} className="absolute h-px w-px opacity-0"/><span>Cash</span></label>
                <label className={"relative flex min-h-9 cursor-pointer items-center justify-center rounded-[9px] text-[11px] font-black transition "+(quickCommissionMode==="UPI"?"bg-blue-50 text-blue-700 shadow-sm":"text-[var(--text-muted)]")}><input type="radio" name="commissionMode" value="UPI" checked={quickCommissionMode==="UPI"} onChange={()=>{setQuickCommissionMode("UPI");setQuickCommissionCash("");}} className="absolute h-px w-px opacity-0"/><span>Bank / UPI</span></label>
                <label className={"relative flex min-h-9 cursor-pointer items-center justify-center rounded-[9px] text-[11px] font-black transition "+(quickCommissionMode==="SPLIT"?"bg-violet-50 text-violet-700 shadow-sm":"text-[var(--text-muted)]")}><input type="radio" name="commissionMode" value="SPLIT" checked={quickCommissionMode==="SPLIT"} onChange={()=>setQuickCommissionMode("SPLIT")} className="absolute h-px w-px opacity-0"/><span>{quickDirection==="IN"?"Both":"Split"}</span></label>
              </fieldset></>{quickCommissionMode==="SPLIT"?<div className="mt-2.5 grid grid-cols-2 gap-2"><label className="rounded-xl bg-[var(--surface)] px-3 py-2 ring-1 ring-inset ring-[var(--border)]"><span className="block text-[9px] font-black uppercase tracking-wide text-[var(--text-muted)]">{quickDirection==="IN"?"Cash amount":"Cash part"}</span><div className="mt-1 flex items-center gap-1"><span className="font-black">₹</span><input inputMode="decimal" className="min-w-0 flex-1 bg-transparent p-0 text-[16px] font-black outline-none" value={quickCommissionCash} onChange={(event)=>{setQuickCommissionCash(event.target.value.replace(/[^0-9.]/g,""));clearQuickFieldError("commission");}} placeholder="0"/></div></label><div className="rounded-xl bg-blue-50 px-3 py-2 ring-1 ring-inset ring-blue-100"><span className="block text-[9px] font-black uppercase tracking-wide text-blue-700">Bank / UPI</span><strong className="money mt-1 block text-[16px] font-black text-blue-700">{money(Math.max(0,Number(quickCommission||0)-Number(quickCommissionCash||0)))}</strong></div></div>:null}</>)
              :<p className="mt-2.5 px-1 text-[11px] font-semibold text-[var(--text-muted)]">No fee</p>}
          </div>:<div className="mt-3 rounded-[17px] bg-[var(--surface-soft)] px-4 py-3">
            <label className="block">
              <span className="text-[10px] font-black uppercase tracking-[.1em] text-[var(--text-muted)]">Service <span className="text-rose-500">*</span></span>
              <input name="cashledger_type_or_choose_a_service" autoComplete="on" ref={quickServiceRef} list="quick-service-options" aria-invalid={Boolean(quickFieldErrors.serviceName)} aria-describedby={quickFieldErrors.serviceName?"quick-service-error":undefined} className="mt-1 w-full appearance-none bg-transparent p-0 text-[20px] font-black tracking-[-.02em] text-[var(--text)] placeholder:font-semibold placeholder:text-[var(--text-muted)]" placeholder="Type or choose a service" value={quickServiceName} onFocus={(event)=>keepQuickFieldVisible(event.currentTarget)} onChange={(event)=>{const value=event.target.value;const match=serviceCatalog.find((item)=>item.isActive!==false&&item.name.toLowerCase()===value.trim().toLowerCase());if(match)selectQuickService(match);else{setQuickServiceName(value);setQuickServiceProfileId("");setQuickServiceReference("");setQuickServiceReferenceLabel("");setQuickServiceProviderName("");setQuickServiceFulfillmentMode("INTERNAL");setQuickServicePartnerName("");setQuickServicePartnerCharge("");setQuickServicePartnerPaymentAccountId(today?.cashAccountId||"");clearQuickFieldError("serviceName");setQuickError("");}}}/>
              <datalist id="quick-service-options">{serviceCatalog.filter((item)=>item.isActive!==false).map((item)=><option key={item.id} value={item.name}/>)}</datalist>
              {quickFieldErrors.serviceName?<p id="quick-service-error" className="mt-1.5 text-[12px] font-bold text-rose-600">{quickFieldErrors.serviceName}</p>:null}
            </label>
            {[...(quickProfile?.serviceProfiles||[]),...(quickProfile?.recentServiceReferences||[])]
              .some(profile=>profile.serviceName.trim().toLowerCase()!=="eb bill")?<div className="mt-3">
              <p className="text-[10px] font-black uppercase text-[var(--text-muted)]">This customer's saved services and recent references</p>
              <div className="mt-1.5 flex flex-wrap gap-2">{[...(quickProfile?.serviceProfiles||[]),...(quickProfile?.recentServiceReferences||[])]
                .filter(profile=>profile.serviceName.trim().toLowerCase()!=="eb bill").map(profile=><button key={profile.id||profile.key||profile.referenceNumber} type="button" onClick={()=>{
                const service=serviceCatalog.find(item=>item.isActive!==false&&item.name.trim().toLowerCase()===profile.serviceName.trim().toLowerCase());
                if(service)selectQuickService(service);
                else setQuickServiceName(profile.serviceName);
                chooseQuickServiceReference(profile);
              }} className={"rounded-lg border px-3 py-2 text-left text-xs font-bold "+(quickServiceProfileId===profile.id?"border-emerald-400 bg-emerald-50 text-emerald-800":"border-[var(--border)] bg-[var(--surface)]")}>{profile.serviceName} · {profile.nickname||profile.ownerName||profile.referenceNumber}</button>)}</div>
            </div>:null}
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {quickServiceOptions.map((item)=><button key={item.id} type="button" onClick={()=>{selectQuickService(item);quickServiceRef.current?.focus();}} className={"min-h-8 rounded-full border px-3 text-[12px] font-black transition active:scale-[.98] "+(quickServiceName.toLowerCase()===item.name.toLowerCase()?"border-emerald-300 bg-emerald-50 text-emerald-700":"border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)]")}>{item.name}{item.defaultAmount!==null&&Number(item.defaultAmount)>0?" · ₹"+Number(item.defaultAmount).toLocaleString("en-IN"):""}</button>)}
            </div>
            {quickMatchingServiceReferences.length?<div className="mt-3">
              <p className="text-[10px] font-black uppercase text-[var(--text-muted)]">Saved / previously used {quickServiceName} references</p>
              <div className="mt-1.5 flex flex-wrap gap-2">{quickMatchingServiceReferences.map(item=><button type="button" key={item.id||item.key||item.referenceNumber} onClick={()=>chooseQuickServiceReference(item)} className={"rounded-xl border px-3 py-2 text-left text-xs font-bold "+(quickServiceReference===item.referenceNumber?"border-emerald-400 bg-emerald-50 text-emerald-800":"border-[var(--border)] bg-[var(--surface)]")}>{item.nickname||item.ownerName||item.serviceName} · {item.referenceNumber}</button>)}</div>
            </div>:null}
            {quickServiceName.trim()?<label className="mt-3 block text-[10px] font-black text-[var(--text-muted)]">Service reference / application number (optional)
              <input className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-bold" value={quickServiceReference} onChange={event=>{setQuickServiceReference(event.target.value);setQuickServiceProfileId("");}} placeholder="Select saved reference or enter a new one"/>
            </label>:null}
            <fieldset className="mt-3 grid grid-cols-2 rounded-[12px] bg-[var(--surface)] p-1" aria-label="Service payment mode">
              <label className={"relative flex min-h-9 cursor-pointer items-center justify-center rounded-[9px] text-[12px] font-black transition "+(quickServicePaymentMode==="CASH"?"bg-emerald-50 text-emerald-700 shadow-sm":"text-[var(--text-muted)]")}><input type="radio" name="servicePaymentMode" value="CASH" checked={quickServicePaymentMode==="CASH"} onChange={()=>{setQuickServicePaymentMode("CASH");setQuickServicePaymentAccountId("");clearQuickFieldError("servicePaymentAccount");}} className="absolute h-px w-px opacity-0"/><span>Cash</span></label>
              <label className={"relative flex min-h-9 cursor-pointer items-center justify-center rounded-[9px] text-[12px] font-black transition "+(quickServicePaymentMode==="UPI"?"bg-blue-50 text-blue-700 shadow-sm":"text-[var(--text-muted)]")}><input type="radio" name="servicePaymentMode" value="UPI" checked={quickServicePaymentMode==="UPI"} onChange={()=>setQuickServicePaymentMode("UPI")} className="absolute h-px w-px opacity-0"/><span>Bank / UPI</span></label>
            </fieldset>
            {quickServicePaymentMode==="UPI"?<div className="mt-2">
              <SearchableSelect mobileSheet aria-label="Service payment received in" searchPlaceholder="Search bank / UPI account" className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-[14px] font-black text-[var(--text)]" value={quickServicePaymentAccountId} onChange={(event)=>{setQuickServicePaymentAccountId(event.target.value);clearQuickFieldError("servicePaymentAccount");setQuickError("");}}>
                <option value="">Received in…</option>
                {accounts.filter((account)=>account.isActive!==false&&["BANK","UPI"].includes(account.accountType)).map((account)=><option key={account.id} value={account.id}>{account.accountName} · {money(account.currentBalance??0)}</option>)}
              </SearchableSelect>
              {quickFieldErrors.servicePaymentAccount?<p className="mt-1.5 text-[12px] font-bold text-rose-600">{quickFieldErrors.servicePaymentAccount}</p>:null}
            </div>:null}

            {(!selectedQuickService||selectedQuickService.allowPartnerFulfillment)?<div className="mt-3 rounded-[15px] border border-[var(--border)] bg-[var(--surface)] p-3">
              <div className="flex items-center justify-between gap-3">
                <div><p className="text-[10px] font-black uppercase tracking-[.08em] text-[var(--text-muted)]">Fulfilled by</p></div>
                {selectedQuickService?.allowPartnerFulfillment&&selectedQuickService.defaultPartnerCharge!==null?<span className="rounded-full bg-violet-50 px-2 py-1 text-[10px] font-black text-violet-700">Default {money(Number(selectedQuickService.defaultPartnerCharge||0))}</span>:null}
              </div>
              <fieldset className="mt-2 grid grid-cols-2 rounded-[11px] bg-[var(--surface-soft)] p-1" aria-label="Service fulfillment">
                <label className={"relative flex min-h-9 cursor-pointer items-center justify-center rounded-[8px] text-[12px] font-black transition "+(quickServiceFulfillmentMode==="INTERNAL"?"bg-emerald-50 text-emerald-700 shadow-sm":"text-[var(--text-muted)]")}><input type="radio" name="serviceFulfillment" value="INTERNAL" checked={quickServiceFulfillmentMode==="INTERNAL"} disabled={Boolean(selectedQuickService?.partnerOnly)} onChange={()=>{setQuickServiceFulfillmentMode("INTERNAL");clearQuickFieldError("servicePartnerName");clearQuickFieldError("servicePartnerCharge");clearQuickFieldError("servicePartnerPaymentAccount");}} className="absolute h-px w-px opacity-0"/><span>{selectedQuickService?.partnerOnly?"Partner required":"✓ Done by us"}</span></label>
                <label className={"relative flex min-h-9 cursor-pointer items-center justify-center rounded-[8px] text-[12px] font-black transition "+(quickServiceFulfillmentMode==="PARTNER"?"bg-violet-50 text-violet-700 shadow-sm":"text-[var(--text-muted)]")}><input type="radio" name="serviceFulfillment" value="PARTNER" checked={quickServiceFulfillmentMode==="PARTNER"} onChange={()=>{setQuickServiceFulfillmentMode("PARTNER");if(!quickServicePartnerName)setQuickServicePartnerName(selectedQuickService?.defaultPartnerName||selectedQuickService?.partnerNames?.[0]||"");if(!quickServicePartnerCharge&&selectedQuickService?.defaultPartnerCharge!==null&&selectedQuickService?.defaultPartnerCharge!==undefined)setQuickServicePartnerCharge(String(Number(selectedQuickService.defaultPartnerCharge)));setQuickServicePartnerPaymentAccountId((current)=>current||today?.cashAccountId||"");}} className="absolute h-px w-px opacity-0"/><span>Partner</span></label>
              </fieldset>

              {quickServiceFulfillmentMode==="PARTNER"?<div className="mt-3 space-y-2.5">
                <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_132px]">
                  <label className="rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] px-3 py-2"><span className="block text-[9px] font-black uppercase tracking-[.08em] text-[var(--text-muted)]">Partner / company <span className="text-rose-500">*</span></span><input name="cashledger_friend_company" list="quick-service-partner-options" autoComplete="on" className="mt-1 w-full bg-transparent p-0 text-[15px] font-black outline-none" value={quickServicePartnerName} onChange={(event)=>{setQuickServicePartnerName(event.target.value);clearQuickFieldError("servicePartnerName");setQuickError("");}} placeholder="Choose / type partner"/><datalist id="quick-service-partner-options">{[...new Set([...(selectedQuickService?.partnerNames||[]),selectedQuickService?.defaultPartnerName||""].filter(Boolean))].map(name=><option key={name} value={name}/>)}</datalist></label>
                  <label className="rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] px-3 py-2"><span className="block text-[9px] font-black uppercase tracking-[.08em] text-[var(--text-muted)]">Partner charge <span className="text-rose-500">*</span></span><div className="mt-1 flex items-center gap-1"><span className="font-black">₹</span><input inputMode="decimal" className="min-w-0 flex-1 bg-transparent p-0 text-right text-[16px] font-black outline-none" value={quickServicePartnerCharge} onChange={(event)=>{setQuickServicePartnerCharge(event.target.value.replace(/[^0-9.]/g,""));clearQuickFieldError("servicePartnerCharge");setQuickError("");}} placeholder="0"/></div></label>
                </div>
                {quickFieldErrors.servicePartnerName?<p className="text-[11px] font-bold text-rose-600">{quickFieldErrors.servicePartnerName}</p>:null}
                {quickFieldErrors.servicePartnerCharge?<p className="text-[11px] font-bold text-rose-600">{quickFieldErrors.servicePartnerCharge}</p>:null}

                <div className="grid grid-cols-[1fr_auto_1fr_auto_1fr] items-center gap-2 rounded-xl bg-[var(--surface-soft)] px-3 py-2.5 text-center">
                  <div><span className="block text-[9px] font-black uppercase text-[var(--text-muted)]">Customer</span><strong className="money mt-0.5 block text-sm">{money(Number(quickAmount||0))}</strong></div><span className="text-[var(--text-muted)]">→</span>
                  <div><span className="block text-[9px] font-black uppercase text-[var(--text-muted)]">Partner</span><strong className="money mt-0.5 block text-sm text-violet-700">{money(quickServicePartnerCost)}</strong></div><span className="text-[var(--text-muted)]">→</span>
                  <div><span className="block text-[9px] font-black uppercase text-[var(--text-muted)]">Our earning</span><strong className={"money mt-0.5 block text-sm "+(quickServiceEarning<0?"text-rose-600":"text-emerald-700")}>{money(quickServiceEarning)}</strong></div>
                </div>

                <fieldset className="grid grid-cols-2 rounded-[11px] bg-[var(--surface-soft)] p-1" aria-label="Partner payment timing">
                  <label className={"relative flex min-h-9 cursor-pointer items-center justify-center rounded-[8px] text-[11px] font-black "+(quickServicePartnerPaymentTiming==="PAID_NOW"?"bg-blue-50 text-blue-700 shadow-sm":"text-[var(--text-muted)]")}><input type="radio" name="partnerPaymentTiming" checked={quickServicePartnerPaymentTiming==="PAID_NOW"} onChange={()=>{setQuickServicePartnerPaymentTiming("PAID_NOW");setQuickServicePartnerPaymentAccountId((current)=>current||today?.cashAccountId||"");}} className="absolute h-px w-px opacity-0"/><span>Paid now</span></label>
                  <label className={"relative flex min-h-9 cursor-pointer items-center justify-center rounded-[8px] text-[11px] font-black "+(quickServicePartnerPaymentTiming==="PAY_LATER"?"bg-amber-50 text-amber-700 shadow-sm":"text-[var(--text-muted)]")}><input type="radio" name="partnerPaymentTiming" checked={quickServicePartnerPaymentTiming==="PAY_LATER"} onChange={()=>{setQuickServicePartnerPaymentTiming("PAY_LATER");clearQuickFieldError("servicePartnerPaymentAccount");}} className="absolute h-px w-px opacity-0"/><span>Pay later</span></label>
                </fieldset>
                {quickServicePartnerPaymentTiming==="PAID_NOW"?<div>
                  <SearchableSelect mobileSheet aria-label="Partner paid from" searchPlaceholder="Search cash / bank / wallet" className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] px-3 text-[13px] font-black" value={quickServicePartnerPaymentAccountId} onChange={(event)=>{setQuickServicePartnerPaymentAccountId(event.target.value);clearQuickFieldError("servicePartnerPaymentAccount");setQuickError("");}}>
                    <option value="">Paid from…</option>
                    {quickServicePartnerPaymentAccounts.map((account)=><option key={account.id} value={account.id}>{account.accountName} · {money(account.currentBalance??0)}</option>)}
                  </SearchableSelect>
                  {quickFieldErrors.servicePartnerPaymentAccount?<p className="mt-1.5 text-[11px] font-bold text-rose-600">{quickFieldErrors.servicePartnerPaymentAccount}</p>:null}
                </div>:<p className="rounded-xl bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-800">No cash leaves now. {money(quickServicePartnerCost)} is recorded as partner payable.</p>}
              </div>:null}
            </div>:selectedQuickService?<div className="mt-3 rounded-xl bg-[var(--surface)] px-3 py-2 text-[11px] font-semibold text-[var(--text-muted)]">This service is configured as done by us. Enable partner fulfilment in Settings when needed.</div>:null}
          </div>}

          {quickDirection==="IN"&&quickPurpose==="TRANSFER"?<div className="mt-3 overflow-hidden rounded-[17px] border border-emerald-200 bg-emerald-50/60">
            <div className="space-y-2 px-4 py-3">
              <div className="flex items-center justify-between gap-4 text-[13px] font-bold text-[var(--text-muted)]"><span>Transfer amount</span><strong className="money text-[15px] text-[var(--text)]">{money(Number(quickAmount||0))}</strong></div>
              <div className="flex items-center justify-between gap-4 text-[13px] font-bold text-[var(--text-muted)]"><span>+ Fee</span><strong className="money text-[15px] text-[var(--text)]">{money(quickCommissionCashValue)}</strong></div>
              <div className="flex items-center justify-between gap-4 border-t border-emerald-200 pt-2.5"><span className="text-[13px] font-black uppercase tracking-[.04em] text-emerald-800">Total</span><strong className="money text-[22px] font-black text-emerald-700">{money(quickCashAmountDue)}</strong></div>
            </div>
            <label className="block border-t border-emerald-200 bg-[var(--surface)] px-4 py-3">
              <span className="block text-[10px] font-black uppercase tracking-[.08em] text-[var(--text-muted)]">Cash given by customer <span className="text-rose-500">*</span></span>
              <div className="mt-1 flex items-center gap-1"><span className="text-xl font-black">₹</span><input ref={quickCashReceivedRef} inputMode="decimal" aria-invalid={Boolean(quickFieldErrors.cashReceived)} className="min-w-0 flex-1 bg-transparent p-0 text-[22px] font-black outline-none" value={quickCashReceived} onChange={(event)=>{setQuickCashReceived(event.target.value.replace(/[^0-9.]/g,""));setQuickCashReceivedOverridden(true);clearQuickFieldError("cashReceived");setQuickError("");}} placeholder="0"/></div>
            </label>
            {quickFieldErrors.cashReceived?<p className="bg-rose-50 px-4 py-2 text-[12px] font-bold text-rose-600">{quickFieldErrors.cashReceived}</p>:null}
            <div className={"flex items-center justify-between gap-4 border-t px-4 py-3 "+(quickCashShort>0?"border-rose-200 bg-rose-50 text-rose-700":"border-emerald-200 bg-emerald-100/70 text-emerald-800")}>
              <span className="text-[13px] font-black uppercase tracking-[.05em]">{quickCashShort>0?"Ask for more":"Give back"}</span>
              <strong className="money text-[24px] font-black">{money(quickCashShort>0?quickCashShort:quickCustomerChange)}</strong>
            </div>
          </div>:null}

          {!quickCustomerId&&(quickDirection==="IN"&&quickPurpose==="TRANSFER"&&!quickIsEbBill||quickDirection==="OUT"&&quickCashOutType==="UPI_QR")?<div className="relative mt-3 rounded-[17px] bg-[var(--surface-soft)] p-3">
            <label className="block text-[10px] font-black uppercase tracking-wide text-[var(--text-muted)]">Find saved customer · mobile, name, card last 4</label>
            <input name="cashledger_quick_customer_lookup" data-no-suggestions="true" inputMode="search" autoComplete="off" value={quickCustomerLookup} onChange={event=>{clearQuickCustomer();setQuickCustomerLookup(event.target.value);}} className="mt-1.5 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm font-semibold" placeholder="Phone, name or saved detail"/>
            <div className="mt-2 flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold text-[var(--text-muted)]">New customer? Save for future Cash In visits.</p>
              <button type="button" onClick={()=>quickRegisterOpen?setQuickRegisterOpen(false):beginQuickRegistration()} className="shrink-0 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] font-black text-emerald-800">{quickRegisterOpen?"Cancel registration":"+ Register here"}</button>
            </div>
            {quickRegisterOpen?<div className="mt-3 space-y-2 rounded-xl border border-emerald-200 bg-[var(--surface)] p-3" aria-label="Register customer in Cash In">
              <p className="text-xs font-black text-emerald-800">Register customer · Cash In</p>
              <label className="block text-[11px] font-bold">Customer name <span className="text-rose-600">*</span>
                <input autoComplete="off" maxLength={150} className="mt-1 min-h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-soft)] px-3 text-sm font-bold" value={quickRegisterName} onChange={e=>{setQuickRegisterName(e.target.value.toUpperCase());setQuickRegisterError("");}} placeholder="Customer name"/>
              </label>
              <label className="block text-[11px] font-bold">Mobile number <span className="font-normal text-[var(--text-muted)]">(optional)</span>
                <input type="tel" inputMode="numeric" autoComplete="off" maxLength={10} className="mt-1 min-h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-soft)] px-3 text-sm font-bold" value={quickRegisterMobile} onChange={e=>{setQuickRegisterMobile(e.target.value.replace(/\D/g,"").slice(0,10));setQuickRegisterError("");}} placeholder="10-digit mobile, if available"/>
              </label>
              <p className="text-[10px] text-[var(--text-muted)]">Existing customers should be selected above to avoid duplicates. Saving here creates a customer profile only; your Cash In draft stays open.</p>
              {quickRegisterError?<p role="alert" className="rounded-lg bg-rose-50 p-2 text-xs font-bold text-rose-700">{quickRegisterError}</p>:null}
              <button type="button" disabled={quickRegisterSaving||quickRegisterName.trim().length<2} onClick={()=>void saveQuickRegistration()} className="min-h-10 w-full rounded-lg bg-emerald-600 px-3 text-xs font-black text-white disabled:opacity-40">{quickRegisterSaving?"Registering…":"Save customer & select"}</button>
            </div>:null}
            {!quickRegisterOpen&&!quickCustomerId&&quickCustomerLookup.trim().length>=2?<div className="absolute inset-x-3 top-full z-40 max-h-56 overflow-auto rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1 shadow-xl">{quickCustomerSearchLoading?<p className="p-2 text-xs">Searching…</p>:quickCustomerSuggestions.length?quickCustomerSuggestions.map(customer=><button key={customer.id} type="button" onClick={()=>selectQuickCustomer(customer)} className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left hover:bg-[var(--surface-soft)]"><span><strong className="block text-sm">{customer.fullName}</strong><span className="text-xs text-[var(--text-muted)]">{customer.mobile||customer.customerCode}</span></span><span className="text-xs font-black text-[var(--accent)]">Select</span></button>):<p className="p-2 text-xs text-[var(--text-muted)]">No match. You can still enter a walk-in transaction.</p>}</div>:null}
          </div>:null}
          {quickDirection==="OUT"&&quickCashOutType!=="UPI_QR"?<div className="mt-3 rounded-[17px] bg-[var(--surface-soft)] p-3">
            <div className="grid grid-cols-2 rounded-xl bg-[var(--surface)] p-1">
              <button type="button" onClick={()=>{setQuickSuccessful(true);setQuickError("");}} className={"min-h-9 rounded-lg text-[12px] font-black "+(quickSuccessful?"bg-emerald-50 text-emerald-700 shadow-sm":"text-[var(--text-muted)]")}>Successful</button>
              <button type="button" onClick={()=>{setQuickSuccessful(false);setQuickCommission("");setQuickCommissionCash("");setQuickError("");clearQuickFieldError("commission");}} className={"min-h-9 rounded-lg text-[12px] font-black "+(!quickSuccessful?"bg-rose-50 text-rose-700 shadow-sm":"text-[var(--text-muted)]")}>Failed attempt</button>
            </div>
            <p className="mt-2 px-1 text-[10px] font-semibold text-[var(--text-muted)]">{quickSuccessful?"Cash is paid now; provider settlement stays Pending until completed later.":"Failed attempt records the attempt only. No cash or commission is posted."}</p>
            {!quickCustomerId?<div className="relative mt-3">
              <span className="text-[10px] font-black uppercase tracking-[.1em] text-[var(--text-muted)]">Existing customer <span className="normal-case font-semibold">(optional)</span></span>
              <input inputMode="search" name="cashledger_daily_cash_customer_search" data-no-suggestions="true" autoComplete="on" list="cashledger-daily-cash-remembered-names" className="mt-1.5 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-[14px] font-bold outline-none" placeholder="Search name or mobile" value={quickCustomerLookup} onChange={(event)=>{clearQuickCustomer();setQuickCustomerLookup(event.target.value);}}/>
              {!quickCustomerId&&quickCustomerLookup.trim().length>=2?<div className="absolute inset-x-0 top-[calc(100%+.35rem)] z-30 max-h-52 overflow-auto rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1 shadow-xl">
                {quickCustomerSearchLoading?<p className="px-3 py-2 text-xs font-semibold text-[var(--text-muted)]">Searching…</p>:quickCustomerSuggestions.length?quickCustomerSuggestions.map((customer)=><button key={customer.id} type="button" onClick={()=>selectQuickCustomer(customer)} className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left hover:bg-[var(--surface-soft)]"><span className="min-w-0"><strong className="block truncate text-sm">{customer.fullName}</strong><span className="block truncate text-[11px] text-[var(--text-muted)]">{customer.mobile||"No mobile"} · {customer.customerCode}</span></span><span className="shrink-0 text-xs font-black text-[var(--accent)]">Use</span></button>):<p className="px-3 py-2 text-xs font-semibold text-[var(--text-muted)]">No matching customer. You can continue without selecting one.</p>}
              </div>:null}
            </div>:null}
            {quickCashOutType==="MICRO_ATM"&&quickProfile?.cards?.length?<div className="mb-2 rounded-xl bg-[var(--surface-soft)] p-3">
            <p className="mb-2 text-[10px] font-black uppercase text-[var(--text-muted)]">Saved debit cards · choose for Micro ATM</p>
            <div className="flex flex-wrap gap-2">{quickProfile.cards.map(card=><button key={card.id} type="button" onClick={()=>{setQuickCardLastFour(card.lastFourDigits);setQuickCustomerBank(card.bankName);}} className={"rounded-xl border px-3 py-2 text-left text-xs font-bold "+(quickCardLastFour===card.lastFourDigits&&quickCustomerBank===card.bankName?"border-indigo-400 bg-indigo-50 text-indigo-800":"border-[var(--border)] bg-[var(--surface)]")}>{card.bankName} · •••• {card.lastFourDigits}{card.nickname?" · "+card.nickname:""}</button>)}</div>
            <p className="mt-1.5 text-[10px] text-[var(--text-muted)]">Confirm the card before paying out cash.</p>
          </div>:null}
          {quickCashOutType==="AEPS"?<div className="mt-3">
              {quickProfile?.aepsAccounts?.length?<div className="mb-2"><p className="mb-1.5 text-[10px] font-black uppercase text-[var(--text-muted)]">Saved AEPS account</p><div className="flex flex-wrap gap-2">{quickProfile.aepsAccounts.map(account=><button key={account.id} type="button" onClick={()=>applySavedAepsAccount(account)} className={"rounded-lg border px-3 py-2 text-left text-xs font-bold "+(quickAepsAccountId===account.id?"border-indigo-400 bg-indigo-50 text-indigo-800":"border-[var(--border)] bg-[var(--surface)]")}>{account.bankName} · {account.holderName} · PR ••••{account.prNumberLastFour||"—"}{account.aadhaarLastFour?" · Aadhaar ending "+account.aadhaarLastFour:""}</button>)}</div><p className="mt-1 text-[10px] text-[var(--text-muted)]">Previously entered Aadhaar ending digits are reused only for this AEPS account. Confirm with the customer; PR Number is different.</p></div>:null}
              <label className="mb-2 block rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2">
                <span className="block text-[9px] font-black uppercase tracking-[.08em] text-[var(--text-muted)]">Customer bank</span>
                <input name="cashledger_aeps_bank" autoComplete="off" className="mt-1 w-full bg-transparent p-0 text-[15px] font-bold outline-none" value={quickCustomerBank} onChange={event=>{setQuickCustomerBank(event.target.value);setQuickAepsAccountId("");setQuickAadhaarLastFour("");}} placeholder="Select saved account or enter bank"/>
              </label>
              <label className="block rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2"><span className="block text-[9px] font-black uppercase tracking-[.08em] text-[var(--text-muted)]">Aadhaar last 4 <span className="text-rose-500">*</span></span><input name="cashledger_aadhaar_last_four" inputMode="numeric" autoComplete="on" maxLength={4} className="mt-1 w-full bg-transparent p-0 text-[17px] font-black tracking-[.12em] outline-none" value={quickAadhaarLastFour} onChange={(event)=>{setQuickAadhaarLastFour(event.target.value.replace(/\D/g,"").slice(0,4));clearQuickFieldError("aadhaarLastFour");}} placeholder="1234"/>{quickFieldErrors.aadhaarLastFour?<span className="mt-1 block text-[10px] font-bold text-rose-600">{quickFieldErrors.aadhaarLastFour}</span>:null}</label>
            </div>:<div className="mt-3 grid gap-2 sm:grid-cols-2">
              <label className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2"><span className="block text-[9px] font-black uppercase tracking-[.08em] text-[var(--text-muted)]">Card last 4 <span className="text-rose-500">*</span></span><input name="cashledger_card_last_four" inputMode="numeric" autoComplete="on" maxLength={4} className="mt-1 w-full bg-transparent p-0 text-[17px] font-black tracking-[.12em] outline-none" value={quickCardLastFour} onChange={(event)=>{setQuickCardLastFour(event.target.value.replace(/\D/g,"").slice(0,4));clearQuickFieldError("cardLastFour");}} placeholder="1234"/>{quickFieldErrors.cardLastFour?<span className="mt-1 block text-[10px] font-bold text-rose-600">{quickFieldErrors.cardLastFour}</span>:null}</label>
              <label className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2"><span className="block text-[9px] font-black uppercase tracking-[.08em] text-[var(--text-muted)]">Customer bank <span className="normal-case font-semibold">(optional)</span></span><input name="cashledger_bank_name" autoComplete="on" className="mt-1 w-full bg-transparent p-0 text-[15px] font-bold outline-none" value={quickCustomerBank} onChange={(event)=>{setQuickCustomerBank(event.target.value);setQuickAepsAccountId("");}} placeholder="Bank name"/></label>
            </div>}
          </div>:null}

          {quickPurpose==="TRANSFER"&&quickDirection==="IN"&&selectedQuickTransferType?<div className="mt-3 rounded-[17px] bg-[var(--surface-soft)] p-3">
            <div className="flex items-center justify-between gap-3 px-1"><span className="text-[10px] font-black uppercase tracking-[.1em] text-[var(--text-muted)]">{quickIsEbBill?"Electricity bill details":"Beneficiary details"}</span><span className="text-[10px] font-bold text-[var(--text-muted)]">{quickIsEbBill?"EB consumer number":quickBeneficiaryMode==="UPI"?"UPI / GPay":"Bank transfer"}</span></div>
            {quickIsEbBill&&!quickCustomerId?<div className="relative mt-2"><label className="block text-[10px] font-black text-[var(--text-muted)]">Find existing customer · name, mobile or EB number</label><input type="search" data-no-suggestions="true" autoComplete="off" value={quickCustomerLookup} onChange={(event)=>{clearQuickCustomer();setQuickCustomerLookup(event.target.value);}} placeholder="Search customer or EB number" className="mt-1 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-[14px] font-bold outline-none"/>
              {!quickCustomerId&&quickCustomerLookup.trim().length>=2?<div className="absolute inset-x-0 top-[calc(100%+.35rem)] z-30 max-h-52 overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1 shadow-xl">{quickCustomerSearchLoading?<p className="px-3 py-2 text-xs text-[var(--text-muted)]">Searching…</p>:quickCustomerSuggestions.length?quickCustomerSuggestions.map((customer)=><button key={customer.id} type="button" onClick={()=>selectQuickCustomer(customer)} className="block w-full rounded-lg px-3 py-2 text-left hover:bg-[var(--surface-soft)]"><strong className="block text-sm">{customer.fullName}</strong><span className="block text-[11px] text-[var(--text-muted)]">{customer.mobile||"No mobile"}{customer.ebNumbers?.length?" · "+customer.ebNumbers.map(item=>(item.ownerName||item.label||"EB")+" "+item.number).join(" · "):customer.ebNumber?" · EB "+customer.ebNumber:" · No saved EB number"}</span></button>):<p className="px-3 py-2 text-xs text-[var(--text-muted)]">No saved customer found. Enter the EB number below.</p>}</div>:null}
              </div>:null}
            {!quickIsEbBill&&quickCustomerId&&quickProfile&&[...(quickProfile.savedDestinations||[]),...(quickProfile.recentDestinations||[])].some(item=>item.mode===quickBeneficiaryMode)?<div className="mt-2"><p className="text-[10px] font-black uppercase text-[var(--text-muted)]">Saved / recent {quickBeneficiaryMode==="BANK"?"bank":"UPI"} destinations · choose recipient</p><div className="mt-1.5 flex flex-wrap gap-1.5">{[...(quickProfile.savedDestinations||[]),...(quickProfile.recentDestinations||[])].filter(item=>item.mode===quickBeneficiaryMode).map(item=><button type="button" key={item.key} onClick={()=>applyQuickDestination(item)} className={"rounded-lg border px-3 py-2 text-left text-xs font-bold "+(quickDestinationKey===item.key?"border-emerald-400 bg-emerald-50 text-emerald-800":"border-[var(--border)] bg-[var(--surface)]")}>{item.title} · {item.subtitle}{item.isLastUsed?" · Last used":""}</button>)}</div></div>:null}
            {quickIsEbBill&&quickCustomerId&&quickEbConnections.length>1&&!quickBeneficiaryUpi?<p className="mt-2 text-xs font-semibold text-amber-700">Multiple saved EB connections. Choose the correct consumer below.</p>:null}
            {quickIsEbBill&&quickCustomerId&&quickEbConnections.length?<div className="mt-2 flex flex-wrap gap-2">{quickEbConnections.map(item=><button key={item.id} type="button" onClick={()=>setQuickBeneficiaryUpi(item.number)} className={"max-w-full rounded-lg border px-3 py-2 text-left text-xs font-bold "+(quickBeneficiaryUpi===item.number?"border-indigo-400 bg-indigo-50 text-indigo-800":"border-[var(--border)] bg-[var(--surface)] text-[var(--text)]")}>{item.ownerName||item.label||"EB account"} · {item.number}</button>)}</div>:null}
            {quickIsEbBill||quickBeneficiaryMode==="UPI"
              ?<label className="mt-2 block">{quickIsEbBill?<span className="mb-1 block text-[10px] font-black text-[var(--text-muted)]">EB consumer number</span>:null}<input className="w-full appearance-none rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-[15px] font-bold text-[var(--text)] outline-none" value={quickBeneficiaryUpi} onFocus={(event)=>keepQuickFieldVisible(event.currentTarget)} onChange={(event)=>{setQuickDestinationKey("");setQuickBeneficiaryUpi(event.target.value)}} placeholder={quickIsEbBill?"EB / service connection number":"UPI ID / mobile"}/></label>
              :<div className="mt-2 grid gap-2 sm:grid-cols-3">
                <label className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2"><span className="block text-[9px] font-black uppercase tracking-[.08em] text-[var(--text-muted)]">Account holder</span><input name="cashledger_name" autoComplete="on" className="mt-1 w-full bg-transparent p-0 text-[14px] font-bold text-[var(--text)] outline-none" value={quickBankAccountHolder} onFocus={(event)=>keepQuickFieldVisible(event.currentTarget)} onChange={(event)=>{setQuickDestinationKey("");setQuickBankAccountHolder(event.target.value)}} placeholder="Name"/></label>
                <label className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2"><span className="block text-[9px] font-black uppercase tracking-[.08em] text-[var(--text-muted)]">Account number</span><input autoComplete="on" name="cashledger_bank_account_number" inputMode="numeric" className="mt-1 w-full bg-transparent p-0 text-[14px] font-bold text-[var(--text)] outline-none" value={quickBankAccountNumber} onFocus={(event)=>keepQuickFieldVisible(event.currentTarget)} onChange={(event)=>{setQuickDestinationKey("");setQuickBankAccountNumber(event.target.value.replace(/\s/g,""))}} placeholder="Account no."/></label>
                <label className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2"><span className="block text-[9px] font-black uppercase tracking-[.08em] text-[var(--text-muted)]">IFSC</span><input name="cashledger_i_f_s_c_code" autoComplete="on" autoCapitalize="characters" className="mt-1 w-full bg-transparent p-0 text-[14px] font-bold uppercase text-[var(--text)] outline-none" value={quickBankIfsc} onFocus={(event)=>keepQuickFieldVisible(event.currentTarget)} onChange={(event)=>{setQuickDestinationKey("");setQuickBankIfsc(event.target.value.toUpperCase().replace(/\s/g,""))}} placeholder="IFSC code"/></label>
              </div>}
            {quickIsEbBill&&quickEbConnections.some(item=>item.number===quickBeneficiaryUpi&&item.ownerName)?<p className="mt-1.5 px-1 text-xs font-semibold text-[var(--text-muted)]">Consumer name: <span className="select-all font-black text-[var(--text)]">{quickEbConnections.find(item=>item.number===quickBeneficiaryUpi)?.ownerName}</span></p>:null}
          </div>:null}

          <div className="mt-3 overflow-hidden rounded-[17px] bg-[var(--surface-soft)] px-4">
            {quickCustomerId?<div className="flex min-h-[58px] items-center justify-between gap-3 py-2">
              <div className="min-w-0"><p className="text-[9px] font-black uppercase tracking-wide text-[var(--text-muted)]">Selected customer</p><p className="truncate text-[14px] font-black">{quickCustomerName||quickProfile?.customer.fullName}{quickMobile?" · "+quickMobile:""}</p></div>
              <button type="button" onClick={clearQuickCustomer} className="shrink-0 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-[11px] font-bold text-[var(--accent)]">Change</button>
            </div>:<>
            <label className="flex min-h-[52px] items-center gap-3 border-b border-[var(--border)]"><span className="w-[76px] shrink-0 text-[10px] font-black uppercase tracking-[.09em] text-[var(--text-muted)]">Customer</span><input name="cashledger_daily_cash_customer_name" autoComplete="section-dailycashcustomer name" list="cashledger-daily-cash-remembered-names" className="min-w-0 flex-1 appearance-none bg-transparent p-0 text-right text-[18px] font-black tracking-[-.015em] text-[var(--text)] placeholder:font-semibold placeholder:text-[var(--text-muted)]" placeholder="Name" value={quickCustomerName} onFocus={(event)=>keepQuickFieldVisible(event.currentTarget)} onChange={(event)=>{setQuickCustomerName(event.target.value.toUpperCase());setQuickError("");}}/></label>
            <label className="flex min-h-[52px] items-center gap-3 border-b border-[var(--border)]"><span className="w-[76px] shrink-0 text-[10px] font-black uppercase tracking-[.09em] text-[var(--text-muted)]">Mobile</span><input type="tel" inputMode="tel" name="cashledger_customer_mobile" autoComplete="section-dailycashcustomer tel" className="min-w-0 flex-1 appearance-none bg-transparent p-0 text-right text-[18px] font-black tracking-[-.015em] text-[var(--text)] placeholder:font-semibold placeholder:text-[var(--text-muted)]" placeholder="Mobile number" value={quickMobile} onFocus={(event)=>keepQuickFieldVisible(event.currentTarget)} onChange={(event)=>{setQuickMobile(event.target.value.replace(/\D/g,"").slice(0,10));setQuickError("");}}/></label>
            </>}
            {quickDirection==="IN"&&quickPurpose==="TRANSFER"&&!quickIsEbBill&&quickBeneficiaryMode==="BANK"&&(quickBankHistoryLoading||quickBankHistory||quickBankHistoryError)?<div className="mt-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-xs">Bank Success · previously completed</strong>
                <Link href={"/reports/bank-success"+(/^[6-9]\d{9}$/.test(quickMobile)?"?mobile="+encodeURIComponent(quickMobile):"")} className="text-[11px] font-bold text-[var(--accent)]">Full bank report →</Link></div>
              {quickBankHistoryLoading?<p className="mt-2 text-xs text-[var(--text-muted)]">Checking this mobile/customer's bank transfer history…</p>:
                quickBankHistoryError?<p role="alert" className="mt-2 text-xs text-rose-700">Could not verify previous bank history: {quickBankHistoryError}</p>:
                quickBankHistory?.groups.length?<div className="mt-2 space-y-1.5">{quickBankHistory.groups.slice(0,6).map((row,index)=>
                  <div key={row.sourceAccountId+row.lastFour+index} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--surface-soft)] px-3 py-2 text-[11px]">
                    <span><strong>{row.beneficiary}</strong> · {row.bank||"Bank"} ••••{row.lastFour}<span className="block text-[var(--text-muted)]">Last completed · {new Date(row.lastSuccess).toLocaleDateString("en-IN",{timeZone:"Asia/Kolkata"})}</span></span>
                    <span className="font-black text-[var(--accent)]">{row.flow==="CARD_TO_BANK"?"Card → Bank · ":"Cash In · "}{row.sourceAccount} · {row.completed} completed</span>
                  </div>)}</div>:<p className="mt-2 text-xs text-[var(--text-muted)]">No traceable completed bank transfer through a recorded source for this customer/mobile.</p>}
              <p className="mt-2 text-[10px] leading-4 text-amber-800">Past completion is not proof that the beneficiary is still registered with the provider. Confirm on its platform before paying out. No money moves from this lookup.</p>
            </div>:null}
            <details className="border-t border-[var(--border)] py-2">
              <summary className="min-h-9 cursor-pointer select-none py-2 text-[11px] font-bold text-[var(--accent)]">More details · note &amp; date/time (optional)</summary>
            {quickDirection==="OUT"?<label className="flex min-h-[58px] items-center gap-3 border-b border-[var(--border)] py-2.5">
              <span className="w-[76px] shrink-0 text-[10px] font-black uppercase tracking-[.09em] text-[var(--text-muted)]">Date & time (IST)</span>
              <div className="min-w-0 flex-1 text-right"><input type="datetime-local" className="min-h-10 max-w-full bg-transparent p-0 text-right text-[14px] font-bold text-[var(--text)] outline-none" value={quickTransactionAt} onChange={(event)=>setQuickTransactionAt(event.target.value)}/><p className="mt-0.5 text-[9px] font-semibold text-[var(--text-muted)]">Optional · 24-hour IST clock; blank uses current IST time</p></div>
            </label>:null}
            <label className="flex min-h-[58px] items-start gap-3 py-3">
              <span className="w-[76px] shrink-0 pt-1 text-[10px] font-black uppercase tracking-[.09em] text-[var(--text-muted)]">Note</span>
              <textarea name="cashledger_add_note" autoComplete="on" rows={2} className="min-h-[42px] min-w-0 flex-1 resize-none appearance-none bg-transparent p-0 text-right text-[17px] font-extrabold leading-5 text-[var(--text)] placeholder:font-semibold placeholder:text-[var(--text-muted)]" placeholder="Add note" value={quickRemarks} onFocus={(event)=>keepQuickFieldVisible(event.currentTarget)} onChange={(event)=>{setQuickRemarks(event.target.value);setQuickError("");}}/>
            </label>
            </details>
          </div>
          <datalist id="cashledger-daily-cash-remembered-names">{rememberedCustomerNames.map(name=><option key={name} value={name}/>)}</datalist>

          {quickError?<div role="alert" className="mt-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-700">{quickError}<p className="mt-1 text-xs font-semibold">If the network stopped responding after Save, check the transaction ledger before trying again. A retry of this draft uses the same request key.</p></div>:null}
        </div>
        </div>
        <footer className="shrink-0 border-t border-[var(--border)] bg-[var(--surface)] px-5 py-3 pb-[max(.75rem,env(safe-area-inset-bottom))]">
          <div className="flex gap-2">
            <button type="button" disabled={quickSaving||quickRegisterSaving} onClick={closeQuickCash} className="min-h-[52px] shrink-0 rounded-[16px] border border-[var(--border)] bg-[var(--surface-soft)] px-4 text-sm font-black text-[var(--text)] disabled:opacity-50">Cancel</button>
            <button disabled={quickSaving||quickRegisterSaving||quickRegisterOpen} className={"min-h-[52px] min-w-0 flex-1 rounded-[16px] px-5 text-base font-black text-white shadow-[0_10px_22px_rgba(15,23,42,.12)] transition active:scale-[.99] disabled:opacity-50 "+(quickDirection==="IN"?"bg-emerald-600":"bg-rose-600")}>{quickSaving?"Saving…":quickPurpose==="SERVICE"?"Record service":quickDirection==="OUT"&&quickCashOutType!=="UPI_QR"&&!quickSuccessful?"Record failed attempt":quickDirection==="OUT"?"Save cash out":"Save transfer"}</button>
          </div>
        </footer>
      </form>
    </div>,document.body):null;
  if(modalOnly){
    if(loading)return <div role="status" aria-live="polite" className="fixed inset-0 z-[120] grid place-items-center bg-black/40 p-4"><div className="rounded-2xl bg-[var(--surface)] p-5 text-sm font-bold">Loading quick entry…</div></div>;
    if(!today||today.status!=="OPEN")return <div role="dialog" aria-modal="true" aria-label="Cash drawer unavailable" className="fixed inset-0 z-[120] grid place-items-center bg-black/45 p-4">
      <div className="w-full max-w-md rounded-2xl bg-[var(--surface)] p-5 shadow-2xl">
        <h3 className="text-lg font-black">Open cash session required</h3>
        <p className="mt-2 text-sm text-[var(--text-muted)]">A cash drawer must be open before this transaction can be saved. Choose a drawer or open today's cash desk.</p>
        {accounts.filter(account=>account.accountType==="CASH"&&account.isActive!==false).length>1?<SearchableSelect className="app-control mt-3" value={cashAccountId} onChange={event=>void selectCashAccount(event.target.value)}>
          {accounts.filter(account=>account.accountType==="CASH"&&account.isActive!==false).map(account=><option key={account.id} value={account.id}>{account.accountName}</option>)}
        </SearchableSelect>:null}
        <div className="mt-4 flex gap-2"><button type="button" className="app-secondary-button min-h-11 flex-1" onClick={()=>onModalFinished?.("cancelled")}>Cancel</button>
          <button type="button" className="app-primary-button min-h-11 flex-1" onClick={()=>{onModalFinished?.("cancelled");router.push("/cash-counter");}}>Open Daily Cash</button></div>
      </div>
    </div>;
    if(modalRequest?.action==="RUSH"){
      return <QuickCashRushEntryV2 cashAccountId={today.cashAccountId} profileCustomerId={modalRequest.customerId}
        onClose={()=>onModalFinished?.(rushHadSavesRef.current?"saved":"cancelled")} onSaved={()=>{rushHadSavesRef.current=true;return load(today.cashAccountId);}}
        pendingTransactionIds={pendingQuickCash.map(item=>item.id)} completedTransactionIds={completedQuickCashIds}
        onCompleteTransaction={openPendingCompletionById} onShowPending={showPendingList}/>;
    }
    return <>{quickCashDialog}</>;
  }
  if(loading)return <AppShell><PageLoader label="Loading daily cash desk…"/></AppShell>;

  return <AppShell headerAction={today&&pendingQuickCash.length>0&&!completePendingId&&!closing?<button
    type="button"
    aria-expanded={pendingListOpen}
    aria-label={pendingListOpen?"Hide pending transactions":"Complete pending transactions, "+pendingQuickCash.length+" remaining"}
    onClick={()=>{if(pendingListOpen){setPendingListOpen(false);}else{showPendingList();}}}
    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-amber-400 px-2.5 text-[12px] font-black text-amber-950 shadow-sm ring-1 ring-amber-500/30 transition active:scale-[.98]"
  >
    <span className="hidden min-[390px]:inline">{pendingListOpen?"Hide pending":"Complete pending"}</span>
    <span className="min-[390px]:hidden">{pendingListOpen?"Hide":"Pending"}</span>
    <span className="inline-flex min-h-6 min-w-6 items-center justify-center rounded-full bg-amber-950 px-1.5 text-xs text-white">{pendingQuickCash.length}</span>
  </button>:undefined}><div className="cash-desk-page page-enter mx-auto max-w-[1600px] space-y-3 sm:space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
      <div className="min-w-0"><p className="text-[10px] font-extrabold uppercase tracking-[.12em] text-[var(--accent)]">Operations</p>
        <h1 className="text-[18px] font-black tracking-[-.035em] text-[var(--text)] sm:text-[21px]">Daily Cash</h1>
        <p className="mt-0.5 text-[11px] font-semibold text-[var(--text-muted)]">Drawer, quick entries, pending completion, cash handover · all times IST</p></div>
      <Link href="/cash-counter/guide" className="inline-flex min-h-10 items-center rounded-xl border border-[var(--accent)] px-3 py-2 text-[12px] font-extrabold text-[var(--accent)] hover:bg-[var(--accent-soft)]">Staff walkthrough →</Link>
    </div>
    {cashActionNotice?<div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-800">{cashActionNotice}</div>:null}
    {error?<div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">{error}</div>:null}

    {cashAccounts.length?<Surface className="overflow-hidden">
      <div className="flex items-center gap-2 px-3 py-2 sm:hidden">
        <span className={"inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-black "+(isClosed?"bg-emerald-50 text-emerald-700":"bg-violet-50 text-violet-700")}><span className={"h-1.5 w-1.5 rounded-full "+(isClosed?"bg-emerald-500":"bg-violet-500")}/>{isClosed?"Closed":"Live"}</span>
        <div className="min-w-0 flex-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div className="flex w-max gap-1.5">
            {cashAccounts.map((account)=><button key={account.id} type="button" onClick={()=>selectCashAccount(account.id)} className={"min-h-8 rounded-lg px-2.5 text-[12px] font-black transition "+(cashAccountId===account.id?"bg-[var(--accent)] text-white":"bg-[var(--surface-soft)] text-[var(--text)]")}>{account.accountName}</button>)}
          </div>
        </div>
        {canConfigure?<button type="button" onClick={()=>router.push("/accounts")} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[var(--surface-soft)] text-sm font-black text-[var(--accent)]" aria-label="Manage drawers" title="Manage drawers">⚙</button>:null}
      </div>

      <div className="hidden items-center gap-2 px-3 py-2.5 sm:flex">
        <span className="px-1 text-[11px] font-black uppercase tracking-[.09em] text-[var(--text-muted)]">Drawer</span>
        <div className="flex min-w-0 flex-1 flex-wrap gap-1.5">
          {cashAccounts.map((account)=><button key={account.id} type="button" onClick={()=>selectCashAccount(account.id)} className={"min-h-9 rounded-xl px-3 text-sm font-black transition "+(cashAccountId===account.id?"bg-[var(--accent)] text-white shadow-sm":"bg-[var(--surface-soft)] text-[var(--text)] hover:bg-[var(--border)]")}>{account.accountName}</button>)}
        </div>
        {today?<span className={"inline-flex min-h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-black "+(isClosed?"bg-emerald-50 text-emerald-700":"bg-violet-50 text-violet-700")}><span className={"h-1.5 w-1.5 rounded-full "+(isClosed?"bg-emerald-500":"bg-violet-500")}/>{isClosed?"Closed":"Live"}</span>:null}
        {today&&!isClosed?<button type="button" onClick={()=>document.getElementById("cash-close-panel")?.scrollIntoView({behavior:"smooth",block:"start"})} className="min-h-9 rounded-xl bg-[var(--surface-soft)] px-3 text-xs font-black text-[var(--text)] transition hover:bg-[var(--border)]">Close cash</button>:null}
        {canConfigure?<button type="button" onClick={()=>router.push("/accounts")} className="min-h-9 rounded-xl px-2.5 text-xs font-black text-[var(--accent)]">Manage</button>:null}
      </div>
    </Surface>:null}

    {!today?<Surface className="counter-surface mx-auto max-w-5xl overflow-hidden">
      <form onSubmit={openCounter} className="grid lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="p-4 sm:p-5 lg:p-6">
          <div className="mb-4">
            <h3 className="text-lg font-black tracking-[-.025em]">Opening cash</h3>
            <p className="mt-1 text-sm text-[var(--text-muted)]">Count the notes in the drawer.</p>
          </div>
          {!cashDrawer?<div className="mb-4 rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] px-3 py-2.5">
            <p className="text-sm font-bold">{anyCashDrawer?"Cash drawer inactive":"First setup"}</p>
            <p className="mt-0.5 text-[13px] text-[var(--text-muted)]">{canConfigure?(anyCashDrawer?"It will be reactivated when you start.":"The cash drawer will be created automatically."):"Owner/Admin setup required."}</p>
          </div>:null}
          <CountGrid qty={qty} setQty={setQty}/>
        </div>
        <aside className="border-t border-[var(--border)] bg-[color-mix(in_srgb,var(--accent-soft)_36%,var(--surface))] p-4 sm:p-5 lg:border-l lg:border-t-0 lg:p-6">
          <p className="text-xs font-extrabold uppercase tracking-[.12em] text-[var(--text-muted)]">Opening total</p>
          <strong className="money mt-2 block text-[2.25rem] font-black leading-none tracking-[-.055em] text-[var(--accent)] sm:text-[2.6rem]">{cashMoney(countedTotal)}</strong>
          <p className="mt-2 text-sm font-semibold text-[var(--text-muted)]">{cashDrawer?.accountName??"Cash drawer"} · new session</p>
          {canConfigure&&operators.length?<label className="mt-4 block"><span className="mb-1.5 block text-xs font-extrabold uppercase tracking-[.06em] text-[var(--text-muted)]">Responsible</span><SearchableSelect className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm font-bold" value={responsibleUserId} onChange={(event)=>setResponsibleUserId(event.target.value)}>{operators.map((operator)=><option key={operator.id} value={operator.id}>{operator.fullName} · {words(operator.role.name)}</option>)}</SearchableSelect></label>:null}
          {otherCashAccounts.length?<label className="mt-3 block"><span className="mb-1.5 block text-xs font-extrabold uppercase tracking-[.06em] text-[var(--text-muted)]">Opening source</span><SearchableSelect className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm font-bold" value={sourceCashAccountId} onChange={(event)=>setSourceCashAccountId(event.target.value)}><option value="">Counted cash already in drawer</option>{otherCashAccounts.map((account)=><option key={account.id} value={account.id}>Issue from {account.accountName}</option>)}</SearchableSelect><p className="mt-1.5 text-xs text-[var(--text-muted)]">If a reserve is selected, this opening amount is transferred from that reserve.</p></label>:null}
          <button disabled={saving||(!cashDrawer&&!canConfigure)} className="app-primary-button mt-5 min-h-12 w-full px-4 text-sm font-black disabled:opacity-40">{saving?"Starting…":"Start session"}</button>
        </aside>
      </form>
    </Surface>:null}

    {today?<>
      <Surface className="cash-desk-hero overflow-hidden">
        <div className="flex flex-col gap-2.5 border-b border-white/10 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="min-w-0"><p className="truncate text-sm font-bold">{today.cashAccount.accountName}{today.openedBy?.fullName?" · "+today.openedBy.fullName:""}</p><p className="mt-0.5 text-[11px] font-semibold text-[#a9bfd5]">{formatTransactionDayIst(today.businessDate)} · {formatTransactionTimeIst(today.openedAt)}</p></div>
          {!isClosed?<div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={()=>window.dispatchEvent(new CustomEvent("cashledger:open-quick-cash",{detail:"IN"}))} className="min-h-10 rounded-xl bg-emerald-500 px-3.5 text-xs font-black text-white shadow-sm sm:px-4">↓ Cash In</button>
            <button type="button" onClick={()=>window.dispatchEvent(new CustomEvent("cashledger:open-quick-cash",{detail:"OUT"}))} className="min-h-10 rounded-xl bg-rose-500 px-3.5 text-xs font-black text-white shadow-sm sm:px-4">↑ Cash Out</button>
            <QuickCashRushEntryV2 cashAccountId={today.cashAccountId} profileCustomerId={rushProfileCustomerId}
              onClose={()=>{const customerId=returnCustomerProfileRef.current;returnCustomerProfileRef.current="";if(customerId)router.replace("/customers/"+encodeURIComponent(customerId));}}
              onSaved={()=>load(today.cashAccountId)} pendingTransactionIds={pendingQuickCash.map((item)=>item.id)} completedTransactionIds={completedQuickCashIds} onCompleteTransaction={openPendingCompletionById} onShowPending={showPendingList}/>

          </div>:null}
        </div>
        <div className="cash-desk-now p-4 sm:p-5">
          <span className="text-xs font-black uppercase tracking-[.12em] text-[#a9bfd5]">{isClosed?"Closed cash":"Cash in hand"}</span>
          <strong className="money cash-desk-now-money mt-2 block">{money(isClosed?today.actualClosingTotal||expected:expected)}</strong>
          <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] font-semibold text-[#9fb5cc] sm:text-[13px]">
            <span>Opening <strong className="money text-white">{money(today.openingTotal)}</strong></span><span>·</span>
            <span className="text-[var(--money-in)]">In <strong className="money">{money(cashIn)}</strong></span><span>·</span>
            <span className="text-[var(--money-out)]">Out <strong className="money">{money(cashOut)}</strong></span><span>·</span>
            <span className="text-[#bed6ff]">Income <strong className="money">{money(totalIncome)}</strong></span>
          </div>
        </div>
      </Surface>

{ledgerView==="CASHBOOK"?<>
      <Surface className="overflow-hidden">
        <div className="border-b border-[var(--border)] px-4 py-3.5 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-extrabold">Cash book</h3>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <label className="flex min-h-9 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-bold text-[var(--text-muted)]">
                <span className="hidden sm:inline">Rows</span>
                <select aria-label="Cash book rows per page" className="bg-transparent font-black text-[var(--text)] outline-none" value={cashBookPageSize} onChange={(event)=>changeCashBookPageSize(Number(event.target.value) as 30|50)}>
                  <option value={30}>30</option>
                  <option value={50}>50</option>
                </select>
                <span>/ page</span>
              </label>
              <div className="grid grid-cols-2 rounded-xl bg-[var(--surface-soft)] p-1">
                <button type="button" className="min-h-8 rounded-lg bg-[var(--surface)] px-3 text-xs font-black text-[var(--text)] shadow-sm">Cash Book</button>
                <button type="button" onClick={()=>setLedgerView("DETAILED")} className="min-h-8 rounded-lg px-3 text-xs font-black text-[var(--text-muted)]">Detailed</button>
              </div>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-2 rounded-xl bg-[var(--surface-soft)] p-1 lg:hidden">
            <button type="button" onClick={()=>setCashBookMobileDirection("IN")} className={"min-h-9 rounded-lg text-sm font-black "+(cashBookMobileDirection==="IN"?"bg-[var(--surface)] text-[var(--money-in)] shadow-sm":"text-[var(--text-muted)]")}>Cash In</button>
            <button type="button" onClick={()=>setCashBookMobileDirection("OUT")} className={"min-h-9 rounded-lg text-sm font-black "+(cashBookMobileDirection==="OUT"?"bg-[var(--surface)] text-[var(--money-out)] shadow-sm":"text-[var(--text-muted)]")}>Cash Out</button>
          </div>
        </div>

        <div className="hidden lg:grid lg:grid-cols-2 lg:divide-x lg:divide-[var(--border)]">
          {(["IN","OUT"] as QuickCashDirection[]).map((side)=>{
            const rows=cashBookRows[side],pageRows=cashBookRowsFor(side),totals=cashBookTotals[side],page=cashBookPageFor(side),pageCount=cashBookPageCounts[side],range=cashBookRangeFor(side);
            return <div key={side} className="min-w-0">
              <div className={"flex items-center justify-between border-b border-[var(--border)] px-4 py-3 "+(side==="IN"?"bg-emerald-50/55":"bg-rose-50/55")}>
                <div><p className={"text-sm font-black "+(side==="IN"?"text-emerald-700":"text-rose-700")}>{side==="IN"?"Cash In":"Cash Out"}</p><p className="mt-0.5 text-xs font-semibold text-[var(--text-muted)]">{rows.length} entr{rows.length===1?"y":"ies"}</p></div>
                <div className="text-right"><strong className="money block text-base font-black">{money(totals.amount)}</strong><span className="text-xs font-bold text-[var(--accent)]">Income {money(totals.income)}</span>{totals.income>0?<span className="mt-0.5 block text-[9px] font-black uppercase tracking-wide text-[var(--text-muted)]">{totals.commission>0?"Commission "+money(totals.commission):""}{totals.commission>0&&totals.serviceIncome>0?" · ":""}{totals.serviceIncome>0?"Service "+money(totals.serviceIncome):""}</span>:null}</div>
              </div>
              <div className="grid grid-cols-[72px_minmax(0,1fr)_100px_86px] gap-3 border-b border-[var(--border)] bg-[var(--surface-soft)] px-4 py-2 text-[10px] font-black uppercase tracking-[.06em] text-[var(--text-muted)]">
                <span>Time</span><span>Service / Particular</span><span className="text-right">Amount</span><span className="text-right">Income</span>
              </div>
              {rows.length?<div className="divide-y divide-[var(--border)]">{pageRows.map(({activity,amount})=><button key={activity.id} type="button" onClick={()=>router.push("/transactions/"+activity.transactionId)} className="grid w-full grid-cols-[72px_minmax(0,1fr)_100px_86px] items-center gap-3 px-4 py-3 text-left transition hover:bg-[var(--surface-soft)]">
                <span className="text-xs font-semibold text-[var(--text-muted)]">{formatTransactionTimeIstShort(activity.transactionAt)}</span>
                <span className="min-w-0"><strong className="block truncate text-[14px]">{isCashInTransferService(activity.serviceType)?friendlyService(activity.serviceType):activity.particular}</strong>{isCashInTransferService(activity.serviceType)?<span className="mt-0.5 block truncate text-[10px] font-semibold text-[var(--text-muted)]">{activity.particular}</span>:null}</span>
                <strong className={"money text-right text-sm "+(side==="IN"?"text-[var(--money-in)]":"text-[var(--money-out)]")}>{money(amount)}</strong>
                <span className="text-right">{Number(activity.incomeAmount??activity.commissionAmount??0)>0?<><strong className="money block text-sm text-[var(--accent)]">{money(Number(activity.incomeAmount??activity.commissionAmount??0))}</strong><span className="mt-0.5 block text-[9px] font-black uppercase tracking-wide text-[var(--text-muted)]">{Number(activity.serviceIncomeAmount||0)>0?"Service":commissionReceiptLabel(activity)||"Commission"}</span></>:<strong className="money text-sm text-[var(--accent)]">—</strong>}</span>
              </button>)}</div>:<div className="px-4 py-8 text-center text-sm font-semibold text-[var(--text-muted)]">No {side==="IN"?"Cash In":"Cash Out"} entries</div>}
              {rows.length?<div className="flex items-center justify-between gap-3 border-t border-[var(--border)] px-4 py-2.5 text-xs font-semibold text-[var(--text-muted)]">
                <span>Showing {range.start}–{range.end} of {range.total}</span>
                <div className="flex items-center gap-1.5">
                  <button type="button" disabled={page<=1} onClick={()=>setCashBookPage(side,page-1)} className="min-h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 font-black text-[var(--text)] disabled:opacity-35">Previous</button>
                  <span className="min-w-[72px] text-center font-black text-[var(--text)]">Page {page} / {pageCount}</span>
                  <button type="button" disabled={page>=pageCount} onClick={()=>setCashBookPage(side,page+1)} className="min-h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 font-black text-[var(--text)] disabled:opacity-35">Next</button>
                </div>
              </div>:null}
              <div className="grid grid-cols-[72px_minmax(0,1fr)_100px_86px] gap-3 border-t border-[var(--border)] bg-[var(--surface-soft)] px-4 py-3 text-sm">
                <span/><strong>Day total</strong><strong className="money text-right">{money(totals.amount)}</strong><strong className="money text-right text-[var(--accent)]">{money(totals.income)}</strong>
              </div>
            </div>;
          })}
        </div>

        <div className="lg:hidden">
          {(()=>{
            const side=cashBookMobileDirection,rows=cashBookRows[side],pageRows=cashBookRowsFor(side),totals=cashBookTotals[side],page=cashBookPageFor(side),pageCount=cashBookPageCounts[side],range=cashBookRangeFor(side);
            return <>
              <div className="grid grid-cols-[58px_minmax(0,1fr)_82px_68px] gap-2 border-b border-[var(--border)] bg-[var(--surface-soft)] px-3 py-2 text-[9px] font-black uppercase tracking-[.05em] text-[var(--text-muted)]">
                <span>Time</span><span>Service / Particular</span><span className="text-right">Amount</span><span className="text-right">Income</span>
              </div>
              {rows.length?<div className="divide-y divide-[var(--border)]">{pageRows.map(({activity,amount})=><button key={activity.id} type="button" onClick={()=>router.push("/transactions/"+activity.transactionId)} className="grid w-full grid-cols-[58px_minmax(0,1fr)_82px_68px] items-center gap-2 px-3 py-3 text-left">
                <span className="text-[11px] font-semibold text-[var(--text-muted)]">{formatTransactionTimeIstShort(activity.transactionAt)}</span>
                <span className="min-w-0"><strong className="block truncate text-[13px]">{isCashInTransferService(activity.serviceType)?friendlyService(activity.serviceType):activity.particular}</strong>{isCashInTransferService(activity.serviceType)?<span className="mt-0.5 block truncate text-[9px] font-semibold text-[var(--text-muted)]">{activity.particular}</span>:null}</span>
                <strong className={"money text-right text-[13px] "+(side==="IN"?"text-[var(--money-in)]":"text-[var(--money-out)]")}>{money(amount)}</strong>
                <span className="text-right">{Number(activity.incomeAmount??activity.commissionAmount??0)>0?<><strong className="money block text-[13px] text-[var(--accent)]">{money(Number(activity.incomeAmount??activity.commissionAmount??0))}</strong><span className="mt-0.5 block text-[8px] font-black uppercase text-[var(--text-muted)]">{Number(activity.serviceIncomeAmount||0)>0?"Service":commissionReceiptLabel(activity)||"Commission"}</span></>:<strong className="money text-[13px] text-[var(--accent)]">—</strong>}</span>
              </button>)}</div>:<div className="px-4 py-8 text-center text-sm font-semibold text-[var(--text-muted)]">No {side==="IN"?"Cash In":"Cash Out"} entries</div>}
              {rows.length?<div className="border-t border-[var(--border)] px-3 py-2.5">
                <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[var(--text-muted)]"><span>Showing {range.start}–{range.end} of {range.total}</span><span className="font-black text-[var(--text)]">Page {page} / {pageCount}</span></div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button type="button" disabled={page<=1} onClick={()=>setCashBookPage(side,page-1)} className="min-h-9 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-xs font-black disabled:opacity-35">Previous</button>
                  <button type="button" disabled={page>=pageCount} onClick={()=>setCashBookPage(side,page+1)} className="min-h-9 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-xs font-black disabled:opacity-35">Next</button>
                </div>
              </div>:null}
              <div className="grid grid-cols-[58px_minmax(0,1fr)_82px_68px] gap-2 border-t border-[var(--border)] bg-[var(--surface-soft)] px-3 py-3 text-[13px]">
                <span/><strong>Day total</strong><strong className="money text-right">{money(totals.amount)}</strong><strong className="money text-right text-[var(--accent)]">{money(totals.income)}</strong>
              </div>
            </>;
          })()}
        </div>
      </Surface>
      </>:<>
      <Surface className="overflow-hidden">
        <div className="border-b border-[var(--border)] px-4 py-3.5 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><h3 className="text-sm font-extrabold">Transactions</h3><p className="mt-0.5 text-[13px] text-[var(--text-muted)]">{visibleActivities.length?`Showing ${transactionRange.start}–${transactionRange.end} of ${visibleActivities.length}`:"0 transactions"}</p></div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex min-h-9 items-center rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-black text-[var(--text-muted)]">30 / page</span>
              <div className="mr-1 grid grid-cols-2 rounded-xl bg-[var(--surface-soft)] p-1">
                <button type="button" onClick={()=>setLedgerView("CASHBOOK")} className="min-h-8 rounded-lg px-3 text-xs font-black text-[var(--text-muted)]">Cash Book</button>
                <button type="button" className="min-h-8 rounded-lg bg-[var(--surface)] px-3 text-xs font-black text-[var(--text)] shadow-sm">Detailed</button>
              </div>
              {([["ALL","All"],["IN","Cash In"],["OUT","Cash Out"],["COMMISSION","Income"],["REVERSAL","Reversal"],["ADJUSTMENT","Adjust"]] as Array<[DirectionFilter,string]>).map(([id,label])=><button key={id} type="button" onClick={()=>{setDirection(id);setTransactionPage(1);}} className={"min-h-9 rounded-xl border px-3 text-sm font-extrabold "+(direction===id?"border-[var(--accent)] bg-[var(--accent)] text-white":"border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)]")}>{label}</button>)}
              <SearchableSelect className="min-h-9 min-w-[150px] rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 text-sm font-bold text-[var(--text)]" value={serviceFilter??""} onChange={(event)=>{setServiceFilter(event.target.value||null);setTransactionPage(1);}}>
                <option value="">All services</option>
                {transactionServices.map((service)=><option key={service} value={service}>{friendlyService(service)}</option>)}
              </SearchableSelect>
              {direction==="COMMISSION"
                ?<span className="inline-flex min-h-9 items-center rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] px-3 text-sm font-extrabold text-[var(--accent)]">Income only</span>
                :<details className="relative">
                  <summary className="flex min-h-9 cursor-pointer list-none items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm font-extrabold text-[var(--text-muted)] [&::-webkit-details-marker]:hidden">
                    Columns <span className="rounded-md bg-[var(--surface-soft)] px-1.5 py-0.5 text-[11px]">{txColumns.length}</span>
                  </summary>
                  <div className="absolute right-0 z-30 mt-2 w-56 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-2 shadow-2xl">
                    <div className="flex items-center justify-between px-2 py-1.5"><span className="text-xs font-black uppercase tracking-[.08em] text-[var(--text-muted)]">Show columns</span><button type="button" onClick={()=>setTxColumns(defaultTxColumns)} className="text-xs font-bold text-[var(--accent)]">Reset</button></div>
                    {txColumnDefs.map((column)=><label key={column.id} className="flex cursor-pointer items-center gap-2 rounded-xl px-2 py-2 text-sm font-bold hover:bg-[var(--surface-soft)]">
                      <input type="checkbox" checked={txColumns.includes(column.id)} onChange={()=>toggleTxColumn(column.id)} className="h-4 w-4 accent-[var(--accent)]"/>
                      <span>{column.label}</span>
                    </label>)}
                  </div>
                </details>}
            </div>
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[var(--text-muted)]">
            <div>{(direction!=="ALL"||serviceFilter)?<><span>Filtered view</span><button type="button" onClick={()=>{setDirection("ALL");setServiceFilter(null);setTransactionPage(1);}} className="ml-2 font-black text-[var(--accent)]">Clear filters</button></>:<span>30 transactions per page</span>}</div>
            {visibleActivities.length>transactionPageSize?<div className="flex items-center gap-1.5"><button type="button" disabled={currentTransactionPage<=1} onClick={()=>goToTransactionPage(currentTransactionPage-1)} className="min-h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 font-black text-[var(--text)] disabled:opacity-35">Previous</button><span className="min-w-[76px] text-center font-black text-[var(--text)]">Page {currentTransactionPage} / {transactionPageCount}</span><button type="button" disabled={currentTransactionPage>=transactionPageCount} onClick={()=>goToTransactionPage(currentTransactionPage+1)} className="min-h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 font-black text-[var(--text)] disabled:opacity-35">Next</button></div>:null}
          </div>
        </div>
        {visibleActivities.length?<div className="overflow-x-auto overscroll-x-contain [scrollbar-gutter:stable]">
          <div className="cash-ledger-header hidden gap-4 border-b border-[var(--border)] bg-[var(--surface-soft)] px-5 py-3 text-xs font-extrabold uppercase tracking-[.05em] text-[var(--text-muted)] xl:grid" style={{gridTemplateColumns:txGridTemplate,minWidth:txTableMinWidth}}>
            {displayedTxColumns.includes("TIME")?<span>Time</span>:null}
            {displayedTxColumns.includes("PARTICULAR")?<span>Particular</span>:null}
            {displayedTxColumns.includes("SERVICE")?<span>Service</span>:null}
            {displayedTxColumns.includes("TXN_AMOUNT")?<span className="text-right">Txn amount</span>:null}
            {displayedTxColumns.includes("CASH_IN")?<span className="text-right">Cash in</span>:null}
            {displayedTxColumns.includes("CASH_OUT")?<span className="text-right">Cash out</span>:null}
            {displayedTxColumns.includes("CUSTOMER_FEE")?<span className="text-right">Income</span>:null}
            {displayedTxColumns.includes("PROVIDER_FEE")?<span className="text-right">Provider fee</span>:null}
            {displayedTxColumns.includes("PROFIT")?<span className="text-right">Profit</span>:null}
            {displayedTxColumns.includes("DRAWER")?<span className="text-right">Drawer</span>:null}
          </div>
          <div className="divide-y divide-[var(--border)]">
          {pagedVisibleActivities.map((activity)=>{
            const selected=activity.id===selectedActivityId;
            return <button id={"cash-activity-"+activity.id} key={activity.id} type="button" onClick={()=>{setSelectedActivityId(activity.id);router.push("/transactions/"+activity.transactionId);}} className={"cash-activity-row w-full px-4 py-4 text-left transition sm:px-5 "+(selected?"bg-[var(--accent-soft)]":"hover:bg-[var(--surface-soft)]")}>
              <div className="hidden items-center gap-4 xl:grid" style={{gridTemplateColumns:txGridTemplate,minWidth:txTableMinWidth-40}}>
                {displayedTxColumns.includes("TIME")?<span className="text-[13px] font-semibold text-[var(--text-muted)]">{formatTransactionTimeIstShort(activity.transactionAt)}</span>:null}
                {displayedTxColumns.includes("PARTICULAR")?<div className="min-w-0"><p className="truncate text-[15px] font-bold">{activity.particular}</p><p className="mt-0.5 truncate text-xs text-[var(--text-muted)]">{activity.transactionNumber}</p></div>:null}
                {displayedTxColumns.includes("SERVICE")?<span className="truncate text-[13px] font-semibold text-[var(--text-muted)]">{friendlyService(activity.serviceType)}</span>:null}
                {displayedTxColumns.includes("TXN_AMOUNT")?<strong className="money text-right text-sm">{money(activity.transactionAmount)}</strong>:null}
                {displayedTxColumns.includes("CASH_IN")?<strong className="money text-right text-sm text-[var(--money-in)]">{activity.cashIn?money(activity.cashIn):"—"}</strong>:null}
                {displayedTxColumns.includes("CASH_OUT")?<strong className="money text-right text-sm text-[var(--money-out)]">{activity.cashOut?money(activity.cashOut):"—"}</strong>:null}
                {displayedTxColumns.includes("CUSTOMER_FEE")?<strong className="money text-right text-sm text-[var(--accent)]">{Number(activity.incomeAmount??activity.commissionAmount??0)>0?money(Number(activity.incomeAmount??activity.commissionAmount??0)):"—"}</strong>:null}
                {displayedTxColumns.includes("PROVIDER_FEE")?<strong className="money text-right text-sm text-[var(--money-out)]">{activity.providerFeeAmount?"−"+money(activity.providerFeeAmount):"—"}</strong>:null}
                {displayedTxColumns.includes("PROFIT")?<strong className={"money text-right text-sm "+((activity.profitAmount??0)>=0?"text-[var(--money-in)]":"text-[var(--money-out)]")}>{activity.profitAmount!==undefined?money(activity.profitAmount):"—"}</strong>:null}
                {displayedTxColumns.includes("DRAWER")?<strong className="money text-right text-sm">{money(activity.runningBalance)}</strong>:null}
              </div>
              {direction==="COMMISSION"
                ?<div className="grid grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-3 xl:hidden">
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--accent-soft)] text-sm font-black text-[var(--accent)]">₹</span>
                  <div className="min-w-0">
                    <p className="truncate text-[15px] font-bold">{activity.particular}</p>
                    <p className="mt-0.5 truncate text-[13px] text-[var(--text-muted)]">{friendlyService(activity.serviceType)} · {formatTransactionTimeIstShort(activity.transactionAt)}</p>
                    <p className="mt-1 truncate text-xs text-[var(--text-muted)]">{activity.transactionNumber}</p>
                  </div>
                  <div className="text-right"><strong className="money block text-[17px] font-black text-[var(--accent)]">{money(Number(activity.incomeAmount??activity.commissionAmount??0))}</strong><span className="mt-0.5 block text-xs font-semibold text-[var(--text-muted)]">{Number(activity.serviceIncomeAmount||0)>0?"Service income":"Commission income"}</span></div>
                </div>
                :<div className="grid grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-3 xl:hidden">
                  <span className={"grid h-10 w-10 place-items-center rounded-xl text-sm font-black "+(!activity.cashIn&&!activity.cashOut&&activity.commissionAmount?"bg-[var(--accent-soft)] text-[var(--accent)]":activity.cashIn>=activity.cashOut?"bg-emerald-50 text-emerald-700":"bg-rose-50 text-rose-600")}>{!activity.cashIn&&!activity.cashOut&&activity.commissionAmount?"₹":activity.cashIn>=activity.cashOut?"↓":"↑"}</span>
                  <div className="min-w-0">
                    <p className="truncate text-[15px] font-bold">{activity.particular}</p>
                    <p className="mt-0.5 truncate text-[13px] text-[var(--text-muted)]">{friendlyService(activity.serviceType)} · {formatTransactionTimeIstShort(activity.transactionAt)}</p>
                    <p className="mt-1 text-xs text-[var(--text-muted)]">Txn {money(activity.transactionAmount)}{Number(activity.incomeAmount??activity.commissionAmount??0)>0?" · Income "+money(Number(activity.incomeAmount??activity.commissionAmount??0)):""}{Number(activity.providerCommissionAmount||0)>0?" · Provider earned +"+cashMoney(activity.providerCommissionAmount||0):""}{activity.providerFeeAmount?" · Provider −"+money(activity.providerFeeAmount):""}{activity.payoutChargeAmount?" · Payout cost −"+money(activity.payoutChargeAmount):""}{activity.profitAmount!==undefined?" · Net earning "+money(activity.profitAmount):""}</p>
                  </div>
                  <div className="text-right">
                    {activity.cashIn?<strong className="money block text-[15px] text-[var(--money-in)]">+{money(activity.cashIn)}</strong>:null}
                    {activity.cashOut?<strong className="money block text-[15px] text-[var(--money-out)]">−{money(activity.cashOut)}</strong>:null}
                    <span className="money mt-0.5 block text-xs font-semibold text-[var(--text-muted)]">Drawer {money(activity.runningBalance)}</span>
                  </div>
                </div>}
            </button>;
          })}
          </div>
          <div className="flex flex-col gap-2 border-t border-[var(--border)] px-4 py-3 text-xs font-semibold text-[var(--text-muted)] sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <span>Showing {transactionRange.start}–{transactionRange.end} of {visibleActivities.length}</span>
            <div className="flex items-center gap-1.5">
              <button type="button" disabled={currentTransactionPage<=1} onClick={()=>goToTransactionPage(currentTransactionPage-1)} className="min-h-9 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 font-black text-[var(--text)] disabled:opacity-35">Previous</button>
              <span className="min-w-[82px] text-center font-black text-[var(--text)]">Page {currentTransactionPage} / {transactionPageCount}</span>
              <button type="button" disabled={currentTransactionPage>=transactionPageCount} onClick={()=>goToTransactionPage(currentTransactionPage+1)} className="min-h-9 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 font-black text-[var(--text)] disabled:opacity-35">Next</button>
            </div>
          </div>
        </div>:<div className="p-5 sm:p-7"><EmptyState title="No transactions yet" description="Cash movements and income earned during this session will appear here."/></div>}
      </Surface>
      </>}

      {pendingQuickCash.length&&pendingListOpen?<Surface className="scroll-mt-24 overflow-hidden">
        <div id="pending-cash" className="scroll-mt-36 lg:scroll-mt-24 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2"><h3 className="text-sm font-extrabold">Pending completion</h3><span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-black text-amber-800">{pendingQuickCash.length}</span></div>
          <button type="button" aria-label="Close pending list" onClick={()=>setPendingListOpen(false)} className="ml-auto min-h-9 rounded-lg border border-[var(--border)] px-3 text-xs font-bold text-[var(--text-muted)]">Close ×</button>
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-muted)]"><span>Showing {pendingRange.start}–{pendingRange.end} of {pendingQuickCash.length}</span>{pendingQuickCash.length>pendingPageSize?<><button type="button" disabled={currentPendingPage<=1} onClick={()=>goToPendingPage(currentPendingPage-1)} className="min-h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 font-black text-[var(--text)] disabled:opacity-35">Previous</button><span className="min-w-[76px] text-center font-black text-[var(--text)]">Page {currentPendingPage} / {pendingPageCount}</span><button type="button" disabled={currentPendingPage>=pendingPageCount} onClick={()=>goToPendingPage(currentPendingPage+1)} className="min-h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 font-black text-[var(--text)] disabled:opacity-35">Next</button></>:null}</div>
        </div>
        <div className="divide-y divide-[var(--border)] lg:hidden">
          {pagedPendingQuickCash.map((item)=><div key={item.id} className="px-4 py-3.5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <span className={"inline-flex rounded-full px-2.5 py-1 text-[10px] font-black "+(item.direction==="IN"?"bg-emerald-50 text-emerald-700":"bg-rose-50 text-rose-700")}>{item.direction==="IN"?"Cash In":cashOutTypeLabel(item.cashOutType)}</span>
                <p className="mt-1.5 truncate text-sm font-extrabold">{item.customerName||item.mobileNumber||"Walk-in customer"}</p>
                <p className="mt-0.5 truncate text-[11px] font-semibold text-[var(--text-muted)]">{item.transaction.transactionNumber} · {formatTransactionTimeIstShort(item.transaction.transactionAt)}</p>
                {item.customerBankName?<p className="mt-0.5 truncate text-[11px] text-[var(--text-muted)]">{item.customerBankName}</p>:null}
              </div>
              <div className="shrink-0 text-right">
                <strong className="money block text-base font-black">{money(item.amount)}</strong>
                <span className="mt-1 block text-[11px] font-bold text-[var(--text-muted)]">{Number(item.commissionAmount)>0?"Fee "+money(item.commissionAmount):"No fee"}</span>
              </div>
            </div>
            <button type="button" onClick={()=>openPendingCompletion(item)} className="mt-3 min-h-11 w-full rounded-xl border border-amber-300 bg-amber-50 px-4 text-sm font-black text-amber-900 transition active:scale-[.99]">Complete transaction →</button>
          </div>)}
        </div>
        <div className="hidden overflow-x-auto lg:block">
          <div className="min-w-[760px]">
            <div className="grid grid-cols-[100px_minmax(210px,1fr)_110px_150px_90px_100px] items-center gap-3 border-b border-[var(--border)] bg-[var(--surface-soft)] px-4 py-2 text-[9px] font-black uppercase tracking-[.06em] text-[var(--text-muted)]"><span>Type</span><span>Customer / Ref</span><span className="text-right">Amount</span><span className="text-right">Fee / Income</span><span className="text-right">Time</span><span className="text-right">Action</span></div>
            <div className="divide-y divide-[var(--border)]">{pagedPendingQuickCash.map((item)=><div key={item.id} className="grid min-h-[54px] grid-cols-[100px_minmax(210px,1fr)_110px_150px_90px_100px] items-center gap-3 px-4 py-2">
              <span><span className={"inline-flex rounded-full px-2.5 py-1 text-[10px] font-black "+(item.direction==="IN"?"bg-emerald-50 text-emerald-700":"bg-rose-50 text-rose-700")}>{item.direction==="IN"?"Cash In":cashOutTypeLabel(item.cashOutType)}</span></span>
              <span className="min-w-0"><strong className="block truncate text-[13px]">{item.customerName||item.mobileNumber||"Walk-in customer"}</strong><span className="mt-0.5 block truncate text-[10px] font-semibold text-[var(--text-muted)]">{item.transaction.transactionNumber}{item.customerBankName?" · "+item.customerBankName:""}</span></span>
              <strong className="money text-right text-[13px]">{money(item.amount)}</strong>
              <span className="text-right">{Number(item.commissionAmount)>0?<><strong className="money block text-[12px] text-[var(--accent)]">{money(item.commissionAmount)}</strong><span className="mt-0.5 block text-[9px] font-bold text-[var(--text-muted)]">{item.cashOutType==="MICRO_ATM"?"Settle later":commissionBreakdownLabel(Number(item.commissionAmount),item.commissionMode,item.commissionCashAmount)}</span></>:<span className="text-xs text-[var(--text-muted)]">—</span>}</span>
              <span className="text-right text-[11px] font-semibold text-[var(--text-muted)]">{formatTransactionTimeIstShort(item.transaction.transactionAt)}</span>
              <button type="button" onClick={()=>openPendingCompletion(item)} className="min-h-8 rounded-lg border border-amber-300 bg-amber-50 px-2.5 text-[11px] font-black text-amber-800">Complete</button>
            </div>)}</div>
          </div>
        </div>
        {pendingQuickCash.length>pendingPageSize?<div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] px-4 py-3 text-xs font-semibold text-[var(--text-muted)] sm:px-5"><span>Showing {pendingRange.start}–{pendingRange.end} of {pendingQuickCash.length}</span><div className="flex items-center gap-1.5"><button type="button" disabled={currentPendingPage<=1} onClick={()=>goToPendingPage(currentPendingPage-1)} className="min-h-9 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 font-black text-[var(--text)] disabled:opacity-35">Previous</button><span className="min-w-[82px] text-center font-black text-[var(--text)]">Page {currentPendingPage} / {pendingPageCount}</span><button type="button" disabled={currentPendingPage>=pendingPageCount} onClick={()=>goToPendingPage(currentPendingPage+1)} className="min-h-9 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 font-black text-[var(--text)] disabled:opacity-35">Next</button></div></div>:null}
      </Surface>:null}

      <div className="grid gap-3 lg:grid-cols-2">
      <Surface className="overflow-hidden">
        <div className="border-b border-[var(--border)] px-4 py-3.5 sm:px-5">
          <h3 className="text-sm font-extrabold">Income breakdown</h3>
        </div>
        <div className="grid grid-cols-2 gap-px bg-[var(--border)]">
          <MetricCard label="Commission" value={money(commissionIncome)} tone="accent"/>
          <MetricCard label="Services" value={money(serviceIncome)} tone="in"/>
          <MetricCard label="Received in cash" value={money(incomeCash)} tone="in"/>
          <MetricCard label="Bank / UPI" value={money(incomeDigital)} tone="accent"/>
        </div>
      </Surface>

      <Surface className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-3.5 sm:px-5">
          <div>
            <h3 className="text-sm font-extrabold">Balance</h3>
            <p className="mt-0.5 text-[13px] text-[var(--text-muted)]">{range==="today"?"Through the day":"Expected vs counted"}</p>
          </div>
          <div className="flex rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] p-1">
            {([["today","Today"],["7d","7D"],["30d","30D"]] as Array<[Range,string]>).map(([id,label])=><button key={id} type="button" onClick={()=>{setRange(id);setSelectedHistoryId(null);}} className={"min-h-8 rounded-lg px-3 text-[13px] font-extrabold "+(range===id?"bg-[var(--accent)] text-white shadow-sm":"text-[var(--text-muted)]")}>{label}</button>)}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          {range==="today"?<CashMovementChart opening={Number(today.openingTotal)} movements={today.movements??[]} selectedId={selectedActivityId} onSelect={selectMovement}/>:<CashHistoryChart rows={historyRows} selectedId={selectedHistoryId} onSelect={(row)=>setSelectedHistoryId(row.id)}/>}
        </div>
      </Surface>

      {serviceGroups.length?<Surface className="cash-service-mix overflow-hidden lg:col-span-2">
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-4 sm:px-5">
          <div><h3 className="text-sm font-extrabold">Cash mix</h3><p className="mt-0.5 text-[13px] text-[var(--text-muted)]">Where today&apos;s physical cash moved</p></div>
          {serviceFilter?<button type="button" onClick={()=>setServiceFilter(null)} className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-sm font-bold text-[var(--accent)]">Clear</button>:null}
        </div>
        <div className="grid lg:grid-cols-[330px_minmax(0,1fr)]">
          <div className="cash-service-donut border-b border-[var(--border)] p-5 sm:p-6 lg:border-b-0 lg:border-r">
            <FundsAllocationDonut
              items={serviceGroups}
              total={serviceMovementTotal}
              selectedId={serviceFilter}
              centerLabel="Cash moved"
              centerHint="Tap a slice"
              ariaLabel="Today cash movement by service"
              className="cash-service-donut-frame"
              onSelect={(item)=>setServiceFilter((current)=>current===item.id?null:item.id)}
            />
          </div>
          <div className="divide-y divide-[var(--border)]">
            {serviceGroups.map((row)=><button key={row.id} type="button" onClick={()=>setServiceFilter((current)=>current===row.id?null:row.id)} className={"cash-service-row grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-4 py-3.5 text-left transition sm:px-5 "+(serviceFilter===row.id?"bg-[var(--accent-soft)]":"hover:bg-[var(--surface-soft)]")}>
              <div className="min-w-0">
                <div className="flex items-center gap-2.5"><i className="h-2.5 w-2.5 shrink-0 rounded-full" style={{background:row.color}}/><strong className="truncate text-[15px] font-extrabold">{row.label}</strong></div>
                <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 pl-5 text-[13px] font-semibold text-[var(--text-muted)]">
                  <span>{row.count} txn{row.count===1?"":"s"}</span>
                  <span className="text-[var(--money-in)]">In {money(row.cashIn)}</span>
                  <span className="text-[var(--money-out)]">Out {money(row.cashOut)}</span>
                  {Number(row.commissionAmount)>0?<span className="text-[var(--accent)]">Commission income {money(row.commissionAmount)}</span>:null}
                  {Number(row.serviceIncomeAmount||0)>0?<span className="text-[var(--money-in)]">Service income {money(row.serviceIncomeAmount||0)}</span>:null}
                </div>
              </div>
              <div className="shrink-0 text-right"><strong className="money block text-base font-black">{money(row.value)}</strong><span className="mt-0.5 block text-xs font-bold text-[var(--text-muted)]">{row.percentage.toFixed(0)}%</span></div>
            </button>)}
          </div>
        </div>
      </Surface>:null}
      </div>

      <div id="cash-close-panel" className="scroll-mt-20">
        <Surface className="counter-surface overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-4 sm:px-5">
            <div><h3 className="text-sm font-extrabold">{isClosed?"Session closed":"Close / hand over"}</h3><p className="mt-0.5 text-[13px] text-[var(--text-muted)]">{isClosed?"Final cash reconciliation":"Count the drawer when this cash session ends"}</p></div>
            {!isClosed?<span className="rounded-full bg-[var(--accent-soft)] px-3 py-1.5 text-sm font-extrabold text-[var(--accent)]">{cashMoney(expected)} expected</span>:null}
          </div>

          {isClosed?<div className="grid gap-0 lg:grid-cols-[360px_minmax(0,1fr)]">
            <div className="border-b border-[var(--border)] p-4 sm:p-5 lg:border-b-0 lg:border-r">
              <div className={"rounded-2xl border p-5 "+(Math.abs(closedDifference)>.005?"border-amber-200 bg-amber-50":"border-emerald-200 bg-emerald-50")}>
                <p className={"text-sm font-black "+(Math.abs(closedDifference)>.005?"text-amber-800":"text-emerald-700")}>{Math.abs(closedDifference)>.005?(today.adjustmentTransactionId?"✓ ROUNDING RECONCILED":"LEGACY VARIANCE"):"✓ CASH MATCHED"}</p>
                <div className="mt-4 space-y-2.5 text-sm">
                  <div className="flex justify-between gap-3"><span>Opening</span><strong className="money">{money(today.openingTotal)}</strong></div>
                  <div className="flex justify-between gap-3 text-[var(--money-in)]"><span>Cash in</span><strong className="money">+{money(cashIn)}</strong></div>
                  <div className="flex justify-between gap-3 text-[var(--money-out)]"><span>Cash out</span><strong className="money">−{money(cashOut)}</strong></div>
                  <div className="flex justify-between gap-3 border-t border-current/10 pt-2.5"><span>Expected</span><strong className="money">{cashMoney(expected)}</strong></div>
                  <div className="flex justify-between gap-3"><span>Counted</span><strong className="money">{cashMoney(today.actualClosingTotal||0)}</strong></div>
                  <div className="flex justify-between gap-3 text-base"><span className="font-bold">Difference</span><strong className="money">{cashMoney(closedDifference)}</strong></div>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-[var(--text-muted)]">
                {today.closedBy?.fullName?<span>Closed by <strong className="text-[var(--text)]">{today.closedBy.fullName}</strong></span>:null}
                {today.closedAt?<span>{formatTransactionTimeIst(today.closedAt)}</span>:null}
              </div>
            </div>
            <div className="grid gap-5 p-4 sm:p-5 md:grid-cols-2">
              <div><p className="mb-3 text-sm font-extrabold">Opening denominations</p><CountBreakdown counts={today.denominationCounts} type="OPENING"/></div>
              <div><p className="mb-3 text-sm font-extrabold">Closing denominations</p><CountBreakdown counts={today.denominationCounts} type="CLOSING"/></div>
            </div>
          </div>:!closing?<div className="grid gap-0 lg:grid-cols-[300px_minmax(0,1fr)_240px]">
            <div className="border-b border-[var(--border)] p-4 sm:p-5 lg:border-b-0 lg:border-r">
              <p className="text-xs font-black uppercase tracking-[.1em] text-[var(--text-muted)]">Expected cash</p>
              <strong className="money mt-2 block text-[2.2rem] font-black tracking-[-.05em] text-[var(--accent)]">{cashMoney(expected)}</strong>
              <div className="mt-3 flex flex-wrap gap-x-2 gap-y-1 text-[13px] font-semibold text-[var(--text-muted)]">
                <span>{money(today.openingTotal)}</span><span>+</span><span className="text-[var(--money-in)]">{money(cashIn)}</span><span>−</span><span className="text-[var(--money-out)]">{money(cashOut)}</span>
              </div>
            </div>
            <div className="border-b border-[var(--border)] p-4 sm:p-5 lg:border-b-0 lg:border-r">
              <p className="mb-3 text-sm font-extrabold">Opening denominations</p>
              <CountBreakdown counts={today.denominationCounts} type="OPENING"/>
            </div>
            <div className="flex flex-col justify-center p-4 sm:p-5">
              <button type="button" onClick={()=>{setClosing(true);setQty({});setError("");}} className="app-primary-button min-h-12 w-full px-4 text-sm font-black">Count & close</button>
              <p className="mt-2 text-center text-xs text-[var(--text-muted)]">A session can close and reopen multiple times in the same day.</p>
            </div>
          </div>:<form id="cash-close-form" onSubmit={closeCounter} className="grid gap-0 lg:grid-cols-[minmax(0,1.25fr)_360px]">
            <div className="border-b border-[var(--border)] p-4 sm:p-5 lg:border-b-0 lg:border-r">
              <div className="mb-4 flex items-center justify-between gap-3">
                <div><p className="text-sm font-extrabold">Closing count</p><p className="mt-0.5 text-xs text-[var(--text-muted)]">Count every note. It must match.</p></div>
                <button type="button" onClick={()=>{setClosing(false);setQty({});setRemarks("");setError("");}} className="text-sm font-bold text-[var(--text-muted)]">Cancel</button>
              </div>
              <CountGrid qty={qty} setQty={setQty}/>
            </div>
            <div className="p-4 sm:p-5">
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl bg-[var(--surface-soft)] p-3"><p className="text-xs font-bold uppercase text-[var(--text-muted)]">Expected</p><p className="money mt-1 text-sm font-black">{cashMoney(expected)}</p></div>
                <div className="rounded-xl bg-[var(--surface-soft)] p-3"><p className="text-xs font-bold uppercase text-[var(--text-muted)]">Counted</p><p className="money mt-1 text-sm font-black">{cashMoney(countedTotal)}</p></div>
                <div className={"rounded-xl p-3 "+(cashMismatch?"bg-rose-50":"bg-emerald-50")}><p className={"text-xs font-bold uppercase "+(cashMismatch?"text-rose-600":"text-emerald-700")}>Difference</p><p className={"money mt-1 text-sm font-black "+(cashMismatch?"text-rose-700":"text-emerald-700")}>{cashMoney(previewDifference)}</p></div>
              </div>
              {pendingQuickCash.length?<div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3">
                <div className="flex items-center justify-between gap-3"><div><p className="text-sm font-black text-amber-900">{pendingQuickCash.length} transaction{pendingQuickCash.length===1?"":"s"} still need completion</p><p className="mt-0.5 text-[12px] font-semibold text-amber-800">You can close anyway, but these transactions will remain pending.</p></div><button type="button" onClick={showPendingList} className="min-h-9 shrink-0 rounded-lg bg-amber-500 px-3 text-[10px] font-black text-white">Review</button></div>
              </div>:null}
              {cashMismatch?(canSubmitClose?
                <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-black text-emerald-700">✓ Owner-approved rounding is ready to record at closing.</div>:
                <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3">
                  <p className="text-sm font-black text-rose-700">NOT READY TO CLOSE</p>
                  <p className="mt-1 text-[13px] font-semibold text-rose-700">{previewDifference>0?"Over":"Short"} by {cashMoney(Math.abs(previewDifference))}. Check the ledger before closing.</p>
                </div>):<div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-black text-emerald-700">✓ Cash matches. Ready to close.</div>}
              {cashMismatch && Math.abs(previewDifference)<=0.50 && countedTotal===Math.round(expected) ? (
                <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-[12px] text-amber-950">
                  <p className="font-black">Fractional cash balance: {cashMoney(expected)}</p>
                  <p className="mt-1 font-medium">Physical notes count to whole rupees. An approved rounding adjustment of {cashMoney(Math.abs(previewDifference))} will be posted as a separate, balanced cash over/short entry. The original payout stays unchanged.</p>
                  {canApproveCashRounding ? <label className="mt-2 flex cursor-pointer items-start gap-2 font-bold"><input type="checkbox" checked={roundingApproved} onChange={event=>setRoundingApproved(event.target.checked)} className="mt-1 size-4 shrink-0" />I approve this recorded cash denomination adjustment.</label> :
                    <p className="mt-2 font-bold">Owner or admin approval is required. Staff cannot write off the difference.</p>}
                </div>
              ) : null}
              <label className="mt-3 block"><span className="mb-1.5 block text-sm font-semibold">After closing</span><SearchableSelect className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm font-bold" value={handoverTarget} onChange={(event)=>setHandoverTarget(event.target.value)}><option value="">Close session only</option><optgroup label="Hand over same drawer">{operators.filter((operator)=>operator.id!==today.openedBy?.id).map((operator)=><option key={operator.id} value={"user:"+operator.id}>To {operator.fullName}</option>)}</optgroup>{otherCashAccounts.length?<optgroup label="Move all cash to">{otherCashAccounts.map((account)=><option key={account.id} value={"account:"+account.id}>{account.accountName}</option>)}</optgroup>:null}</SearchableSelect><p className="mt-1.5 text-xs text-[var(--text-muted)]">Person handover keeps cash in this drawer. Reserve/drawer handover moves the cash internally.</p></label>
              <label className="mt-3 block"><span className="mb-1.5 block text-sm font-semibold">Note <span className="font-normal text-[var(--text-muted)]">(optional)</span></span><textarea name="cashledger_closing_handover_note" autoComplete="on" className="min-h-20 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-base sm:text-sm" placeholder="Closing / handover note" value={remarks} onChange={(event)=>setRemarks(event.target.value)}/></label>
              <button disabled={saving||!canSubmitClose} className="mt-4 min-h-12 w-full rounded-xl bg-[var(--text)] px-4 text-sm font-bold text-[var(--surface)] disabled:opacity-35">{saving?"Closing…":!canSubmitClose?"Match cash to close":cashMismatch?"Approve rounding & close":handoverTarget?"Close & hand over":"Close session"}</button>
            </div>
          </form>}
        </Surface>
      </div>
    </>:null}

    {today&&!isClosed&&closing?<div className="fixed inset-x-3 bottom-[calc(4.85rem+env(safe-area-inset-bottom))] z-[44] flex items-center gap-2 rounded-2xl border border-[var(--border)] bg-[color-mix(in_srgb,var(--surface)_97%,transparent)] p-2.5 shadow-[0_14px_34px_rgba(15,23,42,.20)] backdrop-blur-xl lg:hidden">
      <div className="grid min-w-0 flex-1 grid-cols-3 gap-1.5 text-center"><div><span className="block text-[8px] font-black uppercase text-[var(--text-muted)]">Expected</span><strong className="money mt-0.5 block truncate text-[11px]">{cashMoney(expected)}</strong></div><div><span className="block text-[8px] font-black uppercase text-[var(--text-muted)]">Counted</span><strong className="money mt-0.5 block truncate text-[11px]">{cashMoney(countedTotal)}</strong></div><div><span className={"block text-[8px] font-black uppercase "+(cashMismatch?"text-rose-600":"text-emerald-700")}>Diff</span><strong className={"money mt-0.5 block truncate text-[11px] "+(cashMismatch?"text-rose-700":"text-emerald-700")}>{cashMoney(previewDifference)}</strong></div></div>
      <button form="cash-close-form" type="submit" disabled={saving||!canSubmitClose} className="min-h-11 shrink-0 rounded-xl bg-[var(--text)] px-4 text-xs font-black text-[var(--surface)] disabled:opacity-35">{saving?"Closing…":!canSubmitClose?"Match cash":cashMismatch?"Round & close":"Close"}</button>
    </div>:null}

    {portalReady&&pendingCloseConfirm?createPortal(<div className="fixed inset-0 z-[120] grid place-items-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="pending-close-title">
      <div className="w-full max-w-[440px] overflow-hidden rounded-[24px] border border-amber-200 bg-[var(--surface)] shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-[var(--border)] px-5 py-4">
          <div><span className="inline-flex rounded-full bg-amber-100 px-2.5 py-1 text-[10px] font-black uppercase tracking-[.08em] text-amber-800">Pending work</span><h3 id="pending-close-title" className="mt-2 text-xl font-black tracking-[-.03em]">{pendingQuickCash.length} transaction{pendingQuickCash.length===1?"":"s"} still need completion</h3></div>
          <button type="button" onClick={()=>setPendingCloseConfirm(false)} className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[var(--surface-soft)] text-lg font-black text-[var(--text-muted)]" aria-label="Cancel close">×</button>
        </div>
        <div className="px-5 py-4">
          <p className="text-sm font-semibold leading-6 text-[var(--text-muted)]">You can close this cash session, but these transactions will stay pending until their wallet, bank, beneficiary, or settlement details are completed.</p>
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[12px] font-bold text-amber-900">Recommended: review pending work before closing whenever possible.</div>
        </div>
        <div className="grid gap-2 border-t border-[var(--border)] bg-[var(--surface-soft)] p-4 sm:grid-cols-2">
          <button type="button" onClick={()=>{setPendingCloseConfirm(false);showPendingList();}} className="min-h-11 rounded-xl bg-amber-500 px-4 text-sm font-black text-white">Review pending</button>
          <button type="button" disabled={saving} onClick={()=>{setPendingCloseConfirm(false);void performCloseCounter();}} className="min-h-11 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 text-sm font-black text-[var(--text)] disabled:opacity-40">{saving?"Closing…":"Close anyway"}</button>
        </div>
      </div>
    </div>,document.body):null}

    {quickCashDialog}

    {portalReady&&completePendingId?createPortal(<div className="fixed inset-0 z-[100] grid place-items-center bg-black/50 p-3 sm:p-5" role="dialog" aria-modal="true">
      <form onSubmit={completeQuickCash} className="flex max-h-[calc(100dvh-1.5rem)] w-full flex-col overflow-hidden rounded-[24px] bg-[var(--surface)] shadow-2xl sm:max-h-[86dvh] sm:max-w-3xl sm:rounded-[24px]">
        <header className="flex shrink-0 items-start justify-between gap-4 border-b border-[var(--border)] px-4 py-3.5 sm:px-5 sm:py-4">
          <div className="min-w-0">
            <p className="text-[9px] font-black uppercase tracking-[.13em] text-amber-700">Pending cash · complete</p>
            <h3 className="mt-0.5 text-[21px] font-black tracking-[-.035em] sm:text-[24px]">{completingQuickCash?.direction==="OUT"&&completingQuickCash.cashOutType&&completingQuickCash.cashOutType!=="UPI_QR"?"Complete "+cashOutTypeLabel(completingQuickCash.cashOutType):"Complete transaction"}</h3>
            {completingQuickCash?<div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px] font-bold">
              {completingQuickCash.direction==="OUT"?<span className="rounded-full bg-rose-50 px-2.5 py-1 text-rose-700">{cashOutTypeLabel(completingQuickCash.cashOutType)}</span>:null}
              <span className="rounded-full bg-[var(--surface-soft)] px-2.5 py-1">Amount {money(completingQuickCash.amount)}</span>
              <span className="rounded-full bg-[var(--surface-soft)] px-2.5 py-1">{Number(completingQuickCash.commissionAmount)>0?(completingQuickCash.cashOutType==="MICRO_ATM"?"Commission "+money(completingQuickCash.commissionAmount)+" · settlement pending":"Commission "+money(completingQuickCash.commissionAmount)+" · "+commissionBreakdownLabel(Number(completingQuickCash.commissionAmount),completingQuickCash.commissionMode,completingQuickCash.commissionCashAmount)):"No commission"}</span>
              {completingQuickCash.cashOutType==="AEPS"&&completingQuickCash.aadhaarLastFour?<span className="rounded-full bg-[var(--surface-soft)] px-2.5 py-1">Aadhaar ••••{completingQuickCash.aadhaarLastFour}{completingQuickCash.customerBankName?" · "+completingQuickCash.customerBankName:""}</span>:null}
              {completingQuickCash.cashOutType==="MICRO_ATM"&&completingQuickCash.cardLastFour?<span className="rounded-full bg-[var(--surface-soft)] px-2.5 py-1">Card ••••{completingQuickCash.cardLastFour}{completingQuickCash.customerBankName?" · "+completingQuickCash.customerBankName:""}</span>:null}
            </div>:null}
          </div>
          <button type="button" onClick={()=>{setCompletePendingId(null);setCompleteError("");}} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[var(--surface-soft)] text-xl font-bold text-[var(--text-muted)] transition hover:bg-[var(--border)] active:scale-95" aria-label="Close">×</button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3 sm:px-5 sm:py-4">
          {completeError?<div role="alert" className="mb-4 rounded-[16px] border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-extrabold leading-5 text-rose-700">
            <span className="mr-2">!</span>{completeError}
          </div>:null}

          <div className="space-y-3">
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-soft)] p-3.5 transition focus-within:border-[var(--accent)] focus-within:ring-2 focus-within:ring-[var(--accent-soft)]">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[11px] font-black text-[var(--text)]">{bankTransferSplitCompletion?"Transferred from accounts":completingQuickCash?.direction==="OUT"?(completingQuickCash.cashOutType==="AEPS"||completingQuickCash.cashOutType==="MICRO_ATM"?"Settlement received in":"UPI / bank received in"):"Money transferred from"} <span className="text-rose-500">*</span></span>
                {bankTransferSplitCompletion?<strong className="money shrink-0 text-xs font-black">{money(completeAllocatedAmount)} / {money(Number(completingQuickCash?.amount||0))}</strong>:null}
              </div>
              {bankTransferSplitCompletion?<div className="mt-3 space-y-2">
                {completeSourceAllocations.map((row,index)=><div key={index} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
                  <div className="grid gap-2 sm:grid-cols-[minmax(0,1.1fr)_95px_105px_minmax(0,.8fr)_auto] sm:items-end">
                    <div>
                      <span className="mb-1 block text-[9px] font-black uppercase tracking-[.08em] text-[var(--text-muted)]">Source account</span>
                      <SearchableSelect mobileSheet aria-label={"Transfer source "+(index+1)} searchPlaceholder="Search bank or wallet" className="min-h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-sm font-black text-[var(--text)] outline-none" value={row.sourceAccountId} onChange={(event)=>{const value=event.target.value;setCompleteSourceAllocations((current)=>current.map((item,rowIndex)=>rowIndex===index?{...item,sourceAccountId:value}:item));if(completeSourceAllocations.length===1&&!completeCommissionAccountOverridden)setCompleteCommissionAccountId(value);setCompleteError("");}}>
                        <option value="">Select bank / wallet</option>
                        <optgroup label="Wallets">
                          {completionWalletAccounts.map((account)=><option key={account.id} value={account.id}>{account.accountName} · {money(account.currentBalance??0)}</option>)}
                        </optgroup>
                        <optgroup label="Bank / UPI accounts">
                          {completionAccounts.filter((account)=>account.accountType==="BANK"||account.accountType==="UPI").map((account)=><option key={account.id} value={account.id}>{account.accountName} · {money(account.currentBalance??0)}</option>)}
                        </optgroup>
                      </SearchableSelect>
                    </div>
                    <label>
                      <span className="mb-1 block text-[9px] font-black uppercase tracking-[.08em] text-[var(--text-muted)]">Amount</span>
                      <input inputMode="decimal" className="min-h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-right text-sm font-black outline-none" value={row.amount} onChange={(event)=>{const value=event.target.value.replace(/[^0-9.]/g,"");setCompleteSourceAllocations((current)=>current.map((item,rowIndex)=>rowIndex===index?{...item,amount:value}:item));setCompleteError("");}} placeholder="0"/>
                    </label>
                    <label>
                      <span className="mb-1 block text-[9px] font-black uppercase tracking-[.08em] text-[var(--text-muted)]">Provider charge</span>
                      <input aria-label={"Provider charge for transfer "+(index+1)} inputMode="decimal" className="min-h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-right text-sm font-black outline-none" value={row.payoutChargeAmount} onChange={(event)=>{const value=event.target.value.replace(/[^0-9.]/g,"");setCompleteSourceAllocations((current)=>current.map((item,rowIndex)=>rowIndex===index?{...item,payoutChargeAmount:value}:item));setCompleteError("");}} placeholder={String(configuredPayoutCharge(providers,completionAccounts.find((account)=>account.id===row.sourceAccountId),Number(row.amount||0)))} />
                      <span className="mt-1 block text-[9px] text-[var(--text-muted)]">{row.payoutChargeAmount.trim()===""?"Auto from provider settings":"Manual override"}</span>
                    </label>
                    <label>
                      <span className="mb-1 block text-[9px] font-black uppercase tracking-[.08em] text-[var(--text-muted)]">Reference / UTR <span className="normal-case font-semibold">(optional)</span></span>
                      <input className="min-h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-sm font-bold outline-none" value={row.referenceNumber} onChange={(event)=>setCompleteSourceAllocations((current)=>current.map((item,rowIndex)=>rowIndex===index?{...item,referenceNumber:event.target.value}:item))} placeholder="UTR"/>
                    </label>
                    <button type="button" disabled={completeSourceAllocations.length===1} onClick={()=>setCompleteSourceAllocations((current)=>{const next=current.filter((_,rowIndex)=>rowIndex!==index);if(next.length===1&&!completeCommissionAccountOverridden)setCompleteCommissionAccountId(next[0].sourceAccountId);return next;})} className="min-h-11 rounded-lg px-3 text-xs font-black text-rose-600 disabled:opacity-30">Remove</button>
                  </div>
                </div>)}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button type="button" onClick={()=>{setCompleteSourceAllocations((current)=>[...current,{sourceAccountId:"",amount:completeAllocationRemaining>0?String(Math.round(completeAllocationRemaining*100)/100):"",referenceNumber:"",payoutChargeAmount:""}]);if(!completeCommissionAccountOverridden)setCompleteCommissionAccountId("");}} className="min-h-10 rounded-xl border border-dashed border-[var(--accent)] px-3 text-xs font-black text-[var(--accent)]">+ Add another account</button>
                  <div className="text-right text-xs font-bold"><span className="text-[var(--text-muted)]">Allocated {money(completeAllocatedAmount)}</span><span className={"ml-2 "+(Math.abs(completeAllocationRemaining)<0.005?"text-emerald-700":"text-amber-700")}>{Math.abs(completeAllocationRemaining)<0.005?"Fully allocated":(completeAllocationRemaining>0?money(completeAllocationRemaining)+" remaining":money(Math.abs(completeAllocationRemaining))+" over")}</span></div>
                </div>
              </div>:<>
                <SearchableSelect mobileSheet aria-label={completingQuickCash?.direction==="OUT"?(completingQuickCash.cashOutType==="AEPS"||completingQuickCash.cashOutType==="MICRO_ATM"?"Settlement received in":"UPI or bank received in"):"Money transferred from"} searchPlaceholder="Search bank / UPI / wallet" className="mt-3 min-h-12 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-[16px] font-black text-[var(--text)] outline-none" value={completeSourceAccountId} onChange={(event)=>{const value=event.target.value;setCompleteSourceAccountId(value);if(mirrorsCompletionCommissionAccount(completingQuickCash,completeBeneficiaryMode)&&!completeCommissionAccountOverridden)setCompleteCommissionAccountId(value);setCompleteError("");}}>
                  <option value="">Select Bank / UPI / Wallet</option>
                  {completionSourceAccounts.map((account)=><option key={account.id} value={account.id}>{account.accountName} · {money(account.currentBalance??0)}</option>)}
                </SearchableSelect>
                {isCompletingMicroAtm?<div className="mt-3 rounded-xl border border-sky-200 bg-sky-50/50 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs font-black text-sky-900">Provider commission earned</span><strong className="money text-sm font-black text-emerald-700">+{cashMoney(completeProviderCommission)}</strong></div>
                  <p className="mt-1 text-[11px] text-sky-800">Separate from customer fee and ₹{Number(completingQuickCash?.amount||0).toLocaleString("en-IN")} withdrawal principal. Credited to the selected settlement account.</p>
                  <label className="mt-2 block max-w-[250px]"><span className="text-[10px] font-bold uppercase text-sky-900">Provider commission override (₹)</span>
                    <input aria-label="Micro ATM provider commission override" inputMode="decimal" className="mt-1 min-h-11 w-full rounded-lg border border-sky-200 bg-[var(--surface)] px-3 text-sm font-black outline-none" value={completeProviderCommissionOverride} onChange={event=>{setCompleteProviderCommissionOverride(event.target.value.replace(/[^0-9.]/g,""));setCompleteError("");}} placeholder={configuredMicroAtmCommission.hasRule?String(configuredMicroAtmCommission.amount):"0.00"}/>
                  </label>
                  <span className="mt-1 block text-[10px] text-sky-800">{completeProviderCommissionOverride.trim()!==""?"Manual override · clear to use provider rules":configuredMicroAtmCommission.hasRule?"Auto from configured provider slabs":"No verified provider slab configured · enter confirmed commission manually or leave zero"}</span>
                </div>:null}
                {completingQuickCash?.direction==="IN"?<label className="mt-3 block max-w-[250px]">
                  <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-[var(--text-muted)]">Provider charge (₹)</span>
                  <input aria-label="Provider charge for single payout" inputMode="decimal" className="min-h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-sm font-black outline-none" value={completePayoutChargeOverride} onChange={(event)=>{setCompletePayoutChargeOverride(event.target.value.replace(/[^0-9.]/g,""));setCompleteError("");}} placeholder={String(configuredPayoutCharge(providers,completeSelectedSourceAccount,Number(completingQuickCash?.amount||0)))} />
                  <span className="mt-1 block text-[10px] text-[var(--text-muted)]">{completePayoutChargeOverride.trim()===""?"Default from provider settings · enter to override":"Manual override · clear to use default"}</span>
                </label>:null}
                {completeSourceAccountId?<div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-1 text-[11px] font-semibold text-[var(--text-muted)]">
                  <span>Balance <strong className="money ml-1 text-[var(--text)]">{money(completeSelectedSourceBalance)}</strong></span>
                  {completeAfterPayoutBalance!==null?<span>After payout <strong className={"money ml-1 "+(completeAfterPayoutBalance>=0?"text-[var(--text)]":"text-rose-600")}>{money(completeAfterPayoutBalance)}</strong></span>:null}
                </div>:null}
              </>}
            </div>

            {isCompletingMicroAtm?<div className="grid grid-cols-3 overflow-hidden rounded-2xl border border-sky-200 bg-sky-50/40 text-center">
              <div className="px-2 py-2.5"><span className="block text-[9px] font-bold uppercase text-sky-800">Customer fee</span><strong className="money block text-sm font-black">{money(completeCustomerCommission)}</strong></div>
              <div className="border-x border-sky-200 px-2 py-2.5"><span className="block text-[9px] font-bold uppercase text-sky-800">Provider income</span><strong className="money block text-sm font-black text-emerald-700">+{cashMoney(completeProviderCommission)}</strong></div>
              <div className="px-2 py-2.5"><span className="block text-[9px] font-bold uppercase text-sky-800">Total income</span><strong className="money block text-sm font-black">{cashMoney(completeCustomerCommission+completeProviderCommission)}</strong></div>
            </div>:null}
            {completingQuickCash?.direction==="IN"?<div className="grid grid-cols-3 overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface-soft)] text-center">
              <div className="px-2 py-2.5"><span className="block text-[9px] font-bold uppercase tracking-wide text-[var(--text-muted)]">Provider charge</span><strong className="money mt-0.5 block text-sm font-black text-rose-600">−{money(completePayoutChargeTotal)}</strong></div>
              <div className="border-x border-[var(--border)] px-2 py-2.5"><span className="block text-[9px] font-bold uppercase tracking-wide text-[var(--text-muted)]">Commission</span><strong className="money mt-0.5 block text-sm font-black text-[var(--money-in)]">+{money(completeCustomerCommission)}</strong></div>
              <div className="px-2 py-2.5"><span className="block text-[9px] font-bold uppercase tracking-wide text-[var(--text-muted)]">Net</span><strong className={"money mt-0.5 block text-sm font-black "+(completeNetEarningAfterPayout>=0?"text-[var(--money-in)]":"text-[var(--money-out)]")}>{money(completeNetEarningAfterPayout)}</strong></div>
            </div>:null}

            {commissionDigitalPart(Number(completingQuickCash?.commissionAmount||0),completingQuickCash?.commissionMode,completingQuickCash?.commissionCashAmount)>0?<label className="block rounded-2xl border border-blue-200 bg-blue-50/45 p-3.5 transition focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-100">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <span className="block text-[10px] font-black uppercase tracking-[.11em] text-blue-700">Commission received in <span className="text-rose-500">*</span></span>
                </div>
                {completeCommissionAccountId?<strong className="money shrink-0 text-sm font-black">{money(accounts.find((account)=>account.id===completeCommissionAccountId)?.currentBalance??0)}</strong>:null}
              </div>
              <SearchableSelect mobileSheet aria-label="Commission received in" searchPlaceholder="Search bank / UPI account" className="mt-3 min-h-12 w-full rounded-xl border border-blue-200 bg-[var(--surface)] px-3 text-[16px] font-black text-[var(--text)] outline-none" value={completeCommissionAccountId} onChange={(event)=>{const value=event.target.value;const linkedSource=bankTransferSplitCompletion&&completeSourceAllocations.length===1?completeSourceAllocations[0].sourceAccountId:completeSourceAccountId;setCompleteCommissionAccountId(value);setCompleteCommissionAccountOverridden(Boolean(value&&value!==linkedSource));setCompleteError("");}}>
                <option value="">Select Bank / UPI account</option>
                {accounts.filter((account)=>account.isActive!==false&&["BANK","UPI","PROVIDER_WALLET"].includes(account.accountType)).map((account)=><option key={account.id} value={account.id}>{account.accountName} · {money(account.currentBalance??0)}</option>)}
              </SearchableSelect>
              {completeCommissionAccountId?<p className="mt-1.5 px-1 text-right text-[11px] font-semibold text-[var(--text-muted)]">Balance <strong className="money ml-1 text-[var(--text)]">{money(accounts.find((account)=>account.id===completeCommissionAccountId)?.currentBalance??0)}</strong></p>:null}
            </label>:null}
          </div>

          {completingQuickCash?.direction==="IN"?<div className="mt-3 border-t border-[var(--border)] pt-3">
            <div className="flex items-center justify-between gap-3">
              <span className="text-[11px] font-black text-[var(--text)]">{completingIsEbBill?"EB bill connection":"Beneficiary"}</span>
              <div className="grid grid-cols-2 rounded-[10px] bg-[var(--surface)] p-1 text-[11px] font-black"><button type="button" onClick={()=>{setCompleteBeneficiaryMode("UPI");setCompleteSourceAllocations([]);if(completingQuickCash?.direction==="IN"){setCompleteSourceAccountId(paySwitchCompletionAccountId);if(!completeCommissionAccountOverridden)setCompleteCommissionAccountId(mirrorsCompletionCommissionAccount(completingQuickCash,"UPI")?paySwitchCompletionAccountId:"");}setCompleteError("");}} className={"rounded-[8px] px-3 py-1.5 "+(completeBeneficiaryMode==="UPI"?"bg-blue-50 text-blue-700":"text-[var(--text-muted)]")}>UPI</button><button type="button" onClick={()=>{setCompleteBeneficiaryMode("BANK");if(completingQuickCash?.direction==="IN"){setCompleteSourceAccountId("");setCompleteSourceAllocations([{sourceAccountId:paySwitchCompletionAccountId,amount:String(Number(completingQuickCash?.amount||0)),referenceNumber:"",payoutChargeAmount:""}]);if(!completeCommissionAccountOverridden)setCompleteCommissionAccountId(paySwitchCompletionAccountId);}setCompleteError("");}} className={"rounded-[8px] px-3 py-1.5 "+(completeBeneficiaryMode==="BANK"?"bg-blue-50 text-blue-700":"text-[var(--text-muted)]")}>Bank</button></div>
            </div>
            {completeBeneficiaryMode==="UPI"
              ?<input className="mt-2 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-[15px] font-bold text-[var(--text)] outline-none" value={completeBeneficiaryUpi} onChange={(event)=>setCompleteBeneficiaryUpi(event.target.value)} placeholder={completingIsEbBill?"EB consumer number":"UPI ID / mobile"}/>
              :<div className="mt-3 grid gap-2 sm:grid-cols-3">
                <label className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2"><span className="block text-[9px] font-black uppercase tracking-[.08em] text-[var(--text-muted)]">Account holder</span><input name="cashledger_name" autoComplete="on" className="mt-1 w-full bg-transparent p-0 text-[15px] font-extrabold text-[var(--text)] outline-none" value={completeBankAccountHolder} onChange={(event)=>setCompleteBankAccountHolder(event.target.value)} placeholder="Name"/></label>
                <label className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2"><span className="block text-[9px] font-black uppercase tracking-[.08em] text-[var(--text-muted)]">Account number</span><input autoComplete="on" name="cashledger_bank_account_number" inputMode="numeric" className="mt-1 w-full bg-transparent p-0 text-[15px] font-extrabold text-[var(--text)] outline-none" value={completeBankAccountNumber} onChange={(event)=>setCompleteBankAccountNumber(event.target.value.replace(/\s/g,""))} placeholder="Account no."/></label>
                <label className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2"><span className="block text-[9px] font-black uppercase tracking-[.08em] text-[var(--text-muted)]">IFSC</span><input name="cashledger_i_f_s_c_code" autoComplete="on" autoCapitalize="characters" className="mt-1 w-full bg-transparent p-0 text-[15px] font-extrabold uppercase text-[var(--text)] outline-none" value={completeBankIfsc} onChange={(event)=>setCompleteBankIfsc(event.target.value.toUpperCase().replace(/\s/g,""))} placeholder="IFSC code"/></label>
              </div>}
          </div>:null}

          <div className="mt-3 grid gap-x-3 gap-y-2 border-t border-[var(--border)] pt-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-[9px] font-black uppercase tracking-[.08em] text-[var(--text-muted)]">Customer</span>
              <input name="cashledger_complete_customer_name" autoComplete="section-completecashcustomer name" list="cashledger-daily-cash-complete-remembered-names" className="min-h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-[14px] font-bold text-[var(--text)] outline-none" value={completeCustomerName} onChange={(event)=>setCompleteCustomerName(event.target.value.toUpperCase())}/>
            </label>
            <label className="block">
              <span className="mb-1 block text-[9px] font-black uppercase tracking-[.08em] text-[var(--text-muted)]">Mobile</span>
              <input type="tel" inputMode="tel" name="cashledger_customer_mobile" autoComplete="section-completecashcustomer tel" className="min-h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-[14px] font-bold text-[var(--text)] outline-none" value={completeMobile} onChange={(event)=>setCompleteMobile(event.target.value)}/>
            </label>
            <label className="block">
              <span className="mb-1 block text-[9px] font-black uppercase tracking-[.08em] text-[var(--text-muted)]">{completingQuickCash?.cashOutType==="AEPS"||completingQuickCash?.cashOutType==="MICRO_ATM"?"Provider reference / RRN":"Reference / UTR"}</span>
              <input className="min-h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-[14px] font-bold text-[var(--text)] outline-none" value={completeReference} onChange={(event)=>setCompleteReference(event.target.value)}/>
            </label>
            <label className="block">
              <span className="mb-1 block text-[9px] font-black uppercase tracking-[.08em] text-[var(--text-muted)]">Remarks</span>
              <input name="cashledger_complete_notes" autoComplete="on" className="min-h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-[14px] font-bold text-[var(--text)] outline-none" value={completeNotes} onChange={(event)=>setCompleteNotes(event.target.value)}/>
            </label>
          </div>
          <datalist id="cashledger-daily-cash-complete-remembered-names">{rememberedCustomerNames.map(name=><option key={name} value={name}/>)}</datalist>
        </div>

        <footer className="shrink-0 border-t border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 sm:flex sm:items-center sm:justify-end sm:gap-2.5 sm:px-5">
          <button type="button" onClick={()=>{setCompletePendingId(null);setCompleteError("");}} className="hidden min-h-11 rounded-xl px-4 text-sm font-black text-[var(--text-muted)] sm:inline-flex sm:items-center">Cancel</button>
          <button disabled={quickSaving||!completeAllocationValid||(!bankTransferSplitCompletion&&!completeSourceAccountId)||(commissionDigitalPart(Number(completingQuickCash?.commissionAmount||0),completingQuickCash?.commissionMode,completingQuickCash?.commissionCashAmount)>0&&!completeCommissionAccountId)} className="min-h-[48px] w-full rounded-[14px] bg-[var(--accent)] px-6 text-[15px] font-black text-white shadow-lg shadow-blue-600/15 transition active:scale-[.99] disabled:opacity-40 sm:w-auto sm:min-w-[190px]">{quickSaving?"Completing…":"Complete transaction"}</button>
        </footer>
      </form>
    </div>,document.body):null}

    {previousHistory.length?<details className="cash-history-collapsible app-surface overflow-hidden border border-[var(--border)] bg-[var(--surface)]">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
        <div><h3 className="text-sm font-extrabold">Previous sessions</h3><p className="mt-0.5 text-[13px] text-[var(--text-muted)]">{previousHistory.length} closed</p></div>
        <span className="cash-history-chevron text-lg text-[var(--text-muted)]">›</span>
      </summary>
      <div className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
        {previousHistory.slice(0,14).map((session)=>{
          const variance=Number(session.differenceAmount||0);
          return <details key={session.id} className="group">
            <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3.5 sm:px-5">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold">{session.cashAccount.accountName} · {formatTransactionDayIst(session.businessDate)}</p>
                <p className="mt-0.5 truncate text-sm text-[var(--text-muted)]">{session.openedBy?.fullName?"Responsible: "+session.openedBy.fullName+" · ":""}{formatTransactionTimeIst(session.openedAt)}{session.closedAt?" → "+formatTransactionTimeIst(session.closedAt):""}</p>
              </div>
              <div className="text-right">
                <p className="money text-sm font-black">{cashMoney(session.actualClosingTotal||0)}</p>
                <p className={"text-[13px] font-semibold "+(Math.abs(variance)>.005?"text-[var(--money-out)]":"text-[var(--money-in)]")}>{Math.abs(variance)>.005?(session.adjustmentTransactionId?"Audited rounding ":"Legacy variance ")+cashMoney(variance):"Matched"}</p>
              </div>
              <span className="text-lg text-[var(--text-muted)]">›</span>
            </summary>
            <div className="border-t border-[var(--border)] bg-[var(--surface-soft)] px-4 py-4 sm:px-5">
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl bg-[var(--surface)] p-3"><p className="text-xs font-bold uppercase text-[var(--text-muted)]">Opening</p><p className="money mt-1 text-sm font-black">{money(session.openingTotal)}</p></div>
                <div className="rounded-xl bg-[var(--surface)] p-3"><p className="text-xs font-bold uppercase text-[var(--text-muted)]">Expected</p><p className="money mt-1 text-sm font-black">{cashMoney(session.expectedClosingTotal||0)}</p></div>
                <div className="rounded-xl bg-[var(--surface)] p-3"><p className="text-xs font-bold uppercase text-[var(--text-muted)]">Counted</p><p className="money mt-1 text-sm font-black">{cashMoney(session.actualClosingTotal||0)}</p></div>
              </div>
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                <div><p className="mb-2 text-sm font-bold">Opening denominations</p><CountBreakdown counts={session.denominationCounts} type="OPENING"/></div>
                <div><p className="mb-2 text-sm font-bold">Closing denominations</p><CountBreakdown counts={session.denominationCounts} type="CLOSING"/></div>
              </div>
              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-[var(--text-muted)]">
                {session.closedBy?.fullName?<span>Closed by <strong className="text-[var(--text)]">{session.closedBy.fullName}</strong></span>:null}
                {session.closedAt?<span>{formatTransactionTimeIst(session.closedAt)}</span>:null}
                {session.closingNotes?<span>Note: {session.closingNotes}</span>:null}
              </div>
            </div>
          </details>;
        })}
      </div>
    </details>:null}
  </div></AppShell>;
}
