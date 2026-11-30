import { BadRequestException, Injectable } from '@nestjs/common';
import { PaymentStatus, TransactionStatus, TransactionType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';

type BankDetails = { holder: string; account: string; ifsc: string; bank: string };
type BankFlow = 'CASH_IN' | 'CARD_TO_BANK';
type ReportRow = {
  flow: BankFlow;
  customerId: string | null; customer: string; mobile: string;
  beneficiary: string; bank: string; lastFour: string; ifsc: string;
  sourceAccountId: string; sourceAccount: string; provider: string;
  completed: number; lastSuccess: Date; latestTransactionId: string; latestTransactionNumber: string;
};

function normaliseBank(value?: string | null): BankDetails | null {
  if (!value) return null;
  let parsed: unknown;
  try { parsed = JSON.parse(value); } catch { return null; }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const b = parsed as Record<string, unknown>;
  const text = (v: unknown) => typeof v === 'string' ? v.trim() : '';
  const account = text(b.accountNumber).replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z0-9]{4,40}$/.test(account)) return null;
  return { holder: text(b.accountHolder), account, ifsc: text(b.ifsc).toUpperCase(), bank: text(b.bankName) };
}
function linkedBank(record: {
  bankName?: string | null; accountReference?: string | null; ifsc?: string | null;
  accountHolderName?: string | null;
} | null | undefined, name?: string | null): BankDetails | null {
  if (!record?.accountReference) return null;
  const account = record.accountReference.replace(/\s+/g,'').trim().toUpperCase();
  if (!/^[A-Z0-9]{4,40}$/.test(account)) return null;
  return { holder: record.accountHolderName || name || '', account, bank: record.bankName || '', ifsc: (record.ifsc || '').trim().toUpperCase() };
}
function validateDate(value?: string) {
  if (!value) return;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(new Date(value + 'T00:00:00Z').getTime()) || new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) !== value)
    throw new BadRequestException('Invalid Bank Success report date');
}

// Read-only history of *recorded completed* beneficiary bank payouts.
// Not evidence of external beneficiary registration, provider uptime or actual settlement.
@Injectable()
export class BankSuccessReportService {
  constructor(private readonly prisma: PrismaService) {}

  async history(from?: string, to?: string, customerId?: string, mobile?: string) {
    validateDate(from); validateDate(to);
    if (from && to && from > to) throw new BadRequestException('From date must be before To date');
    if (customerId && !/^[\da-f-]{36}$/i.test(customerId)) throw new BadRequestException('Invalid customer');
    const mobileDigits = mobile?.replace(/\s/g, '') || undefined;
    if (mobileDigits && !/^[6-9]\d{9}$/.test(mobileDigits)) throw new BadRequestException('Enter an exact 10-digit mobile number');
    const after = from ? new Date(from+'T00:00:00+05:30') : undefined;
    const before = to ? new Date(to+'T23:59:59.999+05:30') : undefined;
    const quick = await this.prisma.quickCashTransferDetail.findMany({
      where: {
        direction: 'IN', purpose: 'TRANSFER', beneficiaryMode: 'BANK',
        completedAt: { not: null, ...(after ? { gte: after } : {}), ...(before ? { lte: before } : {}) },
        ...(mobileDigits ? { OR: [
          { mobileNumber: mobileDigits }, { transaction: { customer: { mobile: mobileDigits } } },
        ] } : {}),
        transaction: { status: TransactionStatus.COMPLETED, ...(customerId ? { customerId } : {}) },
      },
      select: {
        beneficiaryDetails: true, completedAt: true, mobileNumber: true,
        customerBankAccount: { select: { accountHolderName:true,bankName:true,accountReference:true,ifsc:true } },
        beneficiaryAccount: { select: { bankName:true,accountReference:true,ifsc:true,beneficiary:{select:{beneficiaryName:true}} } },
        sourceAllocations: { select: { sourceAccount: { select: { id:true,accountName:true,provider:{select:{name:true}} } } } },
        sourceAccount: { select: { id:true,accountName:true,provider:{select:{name:true}} } },
        transaction: { select: { id:true,transactionNumber:true,transactionAt:true,customerId:true,customer:{select:{fullName:true,mobile:true}} } },
      },
      orderBy: [{ completedAt:'desc' },{ id:'desc' }], take:10001,
    });
    if (quick.length > 10000) throw new BadRequestException('Too many transfers. Select a shorter date range.');

    const detailed = await this.prisma.cashTransferDetail.findMany({
      where: {
        transaction: {
          status:TransactionStatus.COMPLETED, ...(customerId ? { customerId } : {}),
          ...(mobileDigits ? {customer:{mobile:mobileDigits}} : {}),
          ...(after || before ? { transactionAt: { ...(after?{gte:after}:{}),...(before?{lte:before}:{}) } } : {}),
        },
      },
      select: {
        sourceAccount:{select:{id:true,accountName:true,provider:{select:{name:true}}}},
        customerBankAccount:{select:{accountHolderName:true,bankName:true,accountReference:true,ifsc:true}},
        beneficiary:{select:{beneficiaryName:true}},
        beneficiaryAccount:{select:{accountType:true,bankName:true,accountReference:true,ifsc:true}},
        transaction:{select:{id:true,transactionNumber:true,transactionAt:true,customerId:true,customer:{select:{fullName:true,mobile:true}}}},
      },
      orderBy:[{ transaction:{transactionAt:'desc'} },{ id:'desc'}], take:10001,
    });
    if (detailed.length > 10000) throw new BadRequestException('Too many transfers. Select a shorter date range.');

    // Card Swipe bank payouts are posted through two independent flows:
    // payable payments and customer-ledger Pay Out allocations.
    // Both are *actual* completed money movements, not merely card swipes.
    const cardPayments = await this.prisma.payablePayment.findMany({
      where: {
        status: PaymentStatus.COMPLETED, destinationType: 'CUSTOMER_BANK',
        ...(after || before ? { paymentDate: { ...(after ? {gte:after} : {}), ...(before ? {lte:before} : {}) } } : {}),
        payable: { sourceTransaction: { transactionType: TransactionType.CARD_SWIPE } },
        transaction: {
          status: TransactionStatus.COMPLETED,
          ...(customerId ? { customerId } : {}),
          ...(mobileDigits ? { customer: { mobile: mobileDigits } } : {}),
        },
      },
      select: {
        destinationDetails: true, paymentDate: true,
        sourceAccount: { select: { id:true,accountName:true,provider:{select:{name:true}} } },
        transaction: { select: { id:true,transactionNumber:true,transactionAt:true,customerId:true,customer:{select:{fullName:true,mobile:true}} } },
      },
      orderBy:[{ paymentDate:'desc' },{ id:'desc' }], take:10001,
    });
    if(cardPayments.length>10000)throw new BadRequestException('Too many card payouts. Select a shorter date range.');

    const manualPayouts = await this.prisma.customerLedgerEntryDetail.findMany({
      where: {
        direction: 'PAY_OUT',
        allocations: { some: { payable: { sourceTransaction: { transactionType: TransactionType.CARD_SWIPE } } } },
        transaction: {
          status: TransactionStatus.COMPLETED,
          ...(customerId ? { customerId } : {}),
          ...(mobileDigits ? { customer: { mobile: mobileDigits } } : {}),
          ...(after || before ? { transactionAt: { ...(after ? {gte:after} : {}), ...(before ? {lte:before} : {}) } } : {}),
        },
      },
      select: {
        payoutDestination: true,
        financialAccount: { select: { id:true,accountName:true,provider:{select:{name:true}} } },
        transaction: { select: { id:true,transactionNumber:true,transactionAt:true,customerId:true,customer:{select:{fullName:true,mobile:true}} } },
      },
      orderBy:[{transaction:{transactionAt:'desc'}},{id:'desc'}],take:10001,
    });
    if(manualPayouts.length>10000)throw new BadRequestException('Too many card payouts. Select a shorter date range.');

    const bankIds=new Set<string>();
    for(const entry of manualPayouts){
      const destination=entry.payoutDestination;
      if(destination && typeof destination==='object' && !Array.isArray(destination)
        && 'type' in destination && destination.type==='BANK'
        && 'destinationId' in destination && typeof destination.destinationId==='string'){
        bankIds.add(destination.destinationId);
      }
    }
    const savedBanks = bankIds.size ? await this.prisma.customerBankAccount.findMany({
      where:{id:{in:[...bankIds]}},
      select:{id:true,customerId:true,accountHolderName:true,bankName:true,accountReference:true,ifsc:true},
    }) : [];
    const banksById=new Map(savedBanks.map(bank=>[bank.id,bank]));

    const groups = new Map<string,ReportRow>();
    const uniqueByFlow:Record<BankFlow,Set<string>>={CASH_IN:new Set(),CARD_TO_BANK:new Set()};
    const uniqueTransactions = new Set<string>();
    const uniqueBeneficiaries = new Set<string>();
    let skippedIncomplete = 0;
    const put = (bank: BankDetails | null, source: {id:string;accountName:string;provider:{name:string}|null}|null,
      tx:{id:string;transactionNumber:string;transactionAt:Date;customerId:string|null;customer:{fullName:string;mobile:string|null}|null},
      at:Date, mobileValue?:string|null, flow:BankFlow='CASH_IN') => {
      if (!bank || !source) { skippedIncomplete++; return; }
      const fingerprint = (tx.customerId || mobileValue || 'unknown')+'|'+bank.account+'|'+bank.ifsc;
      const key=flow+'|'+fingerprint+'|'+source.id;
      const existing=groups.get(key);
      uniqueTransactions.add(tx.id);uniqueByFlow[flow].add(tx.id);uniqueBeneficiaries.add(fingerprint);
      if (existing) {
        // The same provider may be present in more than one split row.
        if (!seen.has(key+'|'+tx.id)) existing.completed++;
        if (at.getTime()>existing.lastSuccess.getTime()) {
          existing.lastSuccess=at;existing.latestTransactionId=tx.id;existing.latestTransactionNumber=tx.transactionNumber;
        }
      } else {
        groups.set(key,{
          flow,customerId:tx.customerId,customer:tx.customer?.fullName||'',mobile:tx.customer?.mobile||mobileValue||'',
          beneficiary:bank.holder||'Bank beneficiary',bank:bank.bank||'',lastFour:bank.account.slice(-4),ifsc:bank.ifsc,
          sourceAccountId:source.id,sourceAccount:source.accountName,
          provider:source.provider?.name||source.accountName,
          completed:1,lastSuccess:at,latestTransactionId:tx.id,latestTransactionNumber:tx.transactionNumber,
        });
      }
      seen.add(key+'|'+tx.id);
    };
    const seen=new Set<string>();
    for (const x of quick) {
      const linked = linkedBank(x.customerBankAccount) ||
        linkedBank(x.beneficiaryAccount,x.beneficiaryAccount?.beneficiary?.beneficiaryName);
      const parsed = normaliseBank(x.beneficiaryDetails);
      const bank = linked || parsed;
      const sources = x.sourceAllocations.length
        ? x.sourceAllocations.map(a=>a.sourceAccount)
        : x.sourceAccount ? [x.sourceAccount] : [];
      if (!sources.length) {skippedIncomplete++;continue;}
      for (const source of sources) put(bank,source,x.transaction,x.completedAt!,x.mobileNumber);
    }
    for (const x of detailed) {
      if (x.beneficiaryAccount && x.beneficiaryAccount.accountType!=='BANK') continue;
      const bank=linkedBank(x.beneficiaryAccount,x.beneficiary?.beneficiaryName)||linkedBank(x.customerBankAccount);
      put(bank,x.sourceAccount,x.transaction,x.transaction.transactionAt);
    }
    for(const payment of cardPayments){
      const d=payment.destinationDetails;
      const bank=d && typeof d==='object' && !Array.isArray(d) ? linkedBank(d as Record<string,unknown>) : null;
      put(bank,payment.sourceAccount,payment.transaction,payment.paymentDate,undefined,'CARD_TO_BANK');
    }
    for(const entry of manualPayouts){
      const d=entry.payoutDestination;
      if(!d || typeof d!=='object' || Array.isArray(d) || !('type' in d) || d.type!=='BANK')continue;
      const bankId='destinationId' in d && typeof d.destinationId==='string'?d.destinationId:'';
      const saved=banksById.get(bankId);
      // Never use a bank registered to another customer, even if its ID appears
      // in a malformed or older ledger destination snapshot.
      const bank=saved && saved.customerId===entry.transaction.customerId ? linkedBank(saved) : null;
      put(bank,entry.financialAccount,entry.transaction,entry.transaction.transactionAt,undefined,'CARD_TO_BANK');
    }
    return {
      totalCompleted:uniqueTransactions.size,distinctBanks:uniqueBeneficiaries.size,
      cashInCompleted:uniqueByFlow.CASH_IN.size,cardToBankCompleted:uniqueByFlow.CARD_TO_BANK.size,
      groups:[...groups.values()].sort((a,b)=>b.lastSuccess.getTime()-a.lastSuccess.getTime()),
      skippedIncomplete,
      note:'Recorded completed Cash In bank transfers and Card Swipe payouts to bank accounts only. Check beneficiary registration and payout evidence with the provider. A saved beneficiary or a card swipe alone is not a successful bank transfer. This report never changes money or ledgers.',
    };
  }
}
