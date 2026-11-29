import { BadRequestException, Injectable } from '@nestjs/common';
import { TransactionStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';

type BankDetails = { holder: string; account: string; ifsc: string; bank: string };
type ReportRow = {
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

    const groups = new Map<string,ReportRow>();
    const uniqueTransactions = new Set<string>();
    const uniqueBeneficiaries = new Set<string>();
    let skippedIncomplete = 0;
    const put = (bank: BankDetails | null, source: {id:string;accountName:string;provider:{name:string}|null}|null,
      tx:{id:string;transactionNumber:string;transactionAt:Date;customerId:string|null;customer:{fullName:string;mobile:string|null}|null},
      at:Date, mobileValue?:string|null) => {
      if (!bank || !source) { skippedIncomplete++; return; }
      const fingerprint = (tx.customerId || mobileValue || 'unknown')+'|'+bank.account+'|'+bank.ifsc;
      const key=fingerprint+'|'+source.id;
      const existing=groups.get(key);
      uniqueTransactions.add(tx.id);uniqueBeneficiaries.add(fingerprint);
      if (existing) {
        // The same provider may be present in more than one split row.
        if (!seen.has(key+'|'+tx.id)) existing.completed++;
        if (at.getTime()>existing.lastSuccess.getTime()) {
          existing.lastSuccess=at;existing.latestTransactionId=tx.id;existing.latestTransactionNumber=tx.transactionNumber;
        }
      } else {
        groups.set(key,{
          customerId:tx.customerId,customer:tx.customer?.fullName||'',mobile:tx.customer?.mobile||mobileValue||'',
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
    return {
      totalCompleted:uniqueTransactions.size,distinctBanks:uniqueBeneficiaries.size,
      groups:[...groups.values()].sort((a,b)=>b.lastSuccess.getTime()-a.lastSuccess.getTime()),
      skippedIncomplete,
      note:'Recorded completed bank payouts only. Check the beneficiary is still registered with the provider before paying out. Saving a beneficiary alone is not a success. No ledger or wallet balance changes are made by this report.',
    };
  }
}
