import {describe,it,expect,vi} from 'vitest';
import {BadRequestException} from '@nestjs/common';
import {TransactionStatus} from '@prisma/client';
import {BankSuccessReportService} from './bank-success-report.service.js';

const source=(id:string,name:string)=>({id,accountName:name,provider:{name}});
const txn=(id:string)=>({id,transactionNumber:'CLK-'+id,transactionAt:new Date('2026-11-25T11:00:00Z'),
  customerId:'11111111-1111-4111-8111-111111111111',customer:{fullName:'TEST CUSTOMER',mobile:'9000000000'}});
const bank=(suffix:string)=>JSON.stringify({accountHolder:'TEST BENEFICIARY',accountNumber:'ACCT'+suffix,ifsc:'SBIN0000001'});
const cash=(id:string,suffix:string,allocations:any[])=>({
  id,completedAt:new Date('2026-11-25T12:00:00Z'),beneficiaryDetails:bank(suffix),
  mobileNumber:'9000000000',customerBankAccount:null,beneficiaryAccount:null,
  sourceAllocations:allocations,sourceAccount:null,transaction:txn(id),
});
const setup=(quick:any[]=[],payments:any[]=[],manual:any[]=[],banks:any[]=[])=>(()=>{
 const db:any={quickCashTransferDetail:{findMany:vi.fn(async()=>quick)},
  cashTransferDetail:{findMany:vi.fn(async()=>[])},
  payablePayment:{findMany:vi.fn(async()=>payments)},
  customerLedgerEntryDetail:{findMany:vi.fn(async()=>manual)},
  customerBankAccount:{findMany:vi.fn(async()=>banks)}};
 return {db,service:new BankSuccessReportService(db)};
})();

describe('Bank Success Report: confirmed historical rows, no financial writes',()=>{
 it('groups a beneficiary by the actual source wallet, including split payouts',async()=>{
  const rows=[
    cash('one','1234',[{sourceAccount:source('wallet-1','24PAY')},{sourceAccount:source('wallet-2','DIGISEVA')}]),
    cash('two','1234',[{sourceAccount:source('wallet-1','24PAY')}]),
  ];
  const {db,service}=setup(rows);
  const result=await service.history(undefined,undefined,'11111111-1111-4111-8111-111111111111');
  expect(result.totalCompleted).toBe(2);
  expect(result.distinctBanks).toBe(1);
  expect(result.groups).toHaveLength(2);
  expect(result.groups.find(x=>x.sourceAccount==='24PAY')?.completed).toBe(2);
  expect(result.groups.find(x=>x.sourceAccount==='DIGISEVA')?.completed).toBe(1);
  expect(result.groups.every(x=>x.lastFour==='1234')).toBe(true);
  expect(JSON.stringify(result)).not.toContain('ACCT1234');
  const where=db.quickCashTransferDetail.findMany.mock.calls[0][0].where;
  expect(where.completedAt.not).toBe(null);
  expect(where.transaction.status).toBe(TransactionStatus.COMPLETED);
 });
 it('does not merge different accounts with matching last-four digits',async()=>{
  const a=cash('one','1234',[{sourceAccount:source('wallet-1','24PAY')}]);
  const b=cash('two','1234',[{sourceAccount:source('wallet-1','24PAY')},{sourceAccount:source('wallet-1','24PAY')}]);
  b.beneficiaryDetails=JSON.stringify({accountHolder:'OTHER',accountNumber:'DIFFERENT1234',ifsc:'SBIN0000001'});
  const invalid=cash('three','4567',[{sourceAccount:source('wallet-2','DIGISEVA')}]);
  invalid.beneficiaryDetails='';
  const result=await setup([a,b,invalid]).service.history();
  expect(result.distinctBanks).toBe(2);
  expect(result.totalCompleted).toBe(2);
  expect(result.groups).toHaveLength(2);
  expect(result.skippedIncomplete).toBe(1);
 });
 it('filters on IST completion timestamps and exact mobile',async()=>{
  const {db,service}=setup();
  await service.history('2026-11-25','2026-11-26',undefined,'9000000000');
  const where=db.quickCashTransferDetail.findMany.mock.calls[0][0].where;
  expect(where.completedAt.gte.toISOString()).toBe('2026-11-24T18:30:00.000Z');
  expect(where.completedAt.lte.toISOString()).toBe('2026-11-26T18:29:59.999Z');
  expect(where.OR).toHaveLength(2);
  await expect(service.history('2026-02-30')).rejects.toBeInstanceOf(BadRequestException);
  await expect(service.history('2026-11-26','2026-11-25')).rejects.toBeInstanceOf(BadRequestException);
  await expect(service.history(undefined,undefined,undefined,'123')).rejects.toBeInstanceOf(BadRequestException);
  await expect(service.history(undefined,undefined,'nope')).rejects.toBeInstanceOf(BadRequestException);
 });
});


describe('Card Swipe → bank payout history',()=>{
 const cardBank={accountHolderName:'CARD PAYOUT CUSTOMER',bankName:'State Bank of India',
   accountReference:'123456789012',ifsc:'SBIN0001234'};
 const bankDest={id:'bank-abc',customerId:'11111111-1111-4111-8111-111111111111',...cardBank};
 const paid=(id:string,bank=true)=>({
   destinationDetails:bank?{...cardBank}:null,
   paymentDate:new Date('2026-11-25T14:00:00Z'),
   sourceAccount:source('wallet-1','24PAY'),transaction:txn(id),
 });
 const manual=(id:string,bankId='bank-abc')=>({
   payoutDestination:{type:'BANK',destinationId:bankId},
   financialAccount:source('wallet-2','DIGISEVA'),transaction:txn(id),
 });
 it('includes only completed Card Swipe-linked bank payout types',async()=>{
  const {db,service}=setup([], [paid('card-payment')],[manual('card-manual')],[bankDest]);
  const report=await service.history(undefined,undefined,txn('one').customerId!);
  expect(report.totalCompleted).toBe(2);
  expect(report.cardToBankCompleted).toBe(2);
  expect(report.cashInCompleted).toBe(0);
  expect(report.groups).toHaveLength(2);
  expect(report.groups.every(x=>x.flow==='CARD_TO_BANK')).toBe(true);
  expect(report.groups.map(x=>x.sourceAccount).sort()).toEqual(['24PAY','DIGISEVA']);
  expect(report.groups.map(x=>x.lastFour)).toEqual(['9012','9012']);
  expect(JSON.stringify(report)).not.toContain(cardBank.accountReference);
  const payWhere=db.payablePayment.findMany.mock.calls[0][0].where;
  expect(payWhere.status).toBe('COMPLETED');
  expect(payWhere.destinationType).toBe('CUSTOMER_BANK');
  expect(payWhere.payable.sourceTransaction.transactionType).toBe('CARD_SWIPE');
  expect(payWhere.transaction.status).toBe('COMPLETED');
  const manualWhere=db.customerLedgerEntryDetail.findMany.mock.calls[0][0].where;
  expect(manualWhere.direction).toBe('PAY_OUT');
  expect(manualWhere.allocations.some.payable.sourceTransaction.transactionType).toBe('CARD_SWIPE');
  expect(manualWhere.transaction.status).toBe('COMPLETED');
 });
 it('keeps Cash In and Card Swipe payout categories separate for the same account/wallet',async()=>{
  const a=cash('cash-in','9012',[{sourceAccount:source('wallet-1','24PAY')}]);
  a.beneficiaryDetails=JSON.stringify({accountHolder:cardBank.accountHolderName,
    accountNumber:cardBank.accountReference,ifsc:cardBank.ifsc,bankName:cardBank.bankName});
  const report=await setup([a],[paid('card-payment')]).service.history();
  expect(report.totalCompleted).toBe(2);
  expect(report.cashInCompleted).toBe(1);
  expect(report.cardToBankCompleted).toBe(1);
  expect(report.groups).toHaveLength(2);
  expect(new Set(report.groups.map(x=>x.flow)).size).toBe(2);
 });
 it('excludes invalid destination and cross-customer bank reference',async()=>{
  const foreign={...bankDest,customerId:'22222222-2222-4222-8222-222222222222'};
  const report=await setup([],[paid('missing',false)],[manual('bad','bank-abc')],[foreign]).service.history();
  expect(report.totalCompleted).toBe(0);
  expect(report.skippedIncomplete).toBe(2);
 });
 it('applies exact IST range and mobile filters to card payouts',async()=>{
  const {db,service}=setup();
  await service.history('2026-11-25','2026-11-26',undefined,'9000000000');
  const paymentWhere=db.payablePayment.findMany.mock.calls[0][0].where;
  expect(paymentWhere.transaction.customer.mobile).toBe('9000000000');
  expect(paymentWhere.paymentDate.gte.toISOString()).toBe('2026-11-24T18:30:00.000Z');
  expect(paymentWhere.paymentDate.lte.toISOString()).toBe('2026-11-26T18:29:59.999Z');
  const manualWhere=db.customerLedgerEntryDetail.findMany.mock.calls[0][0].where.transaction;
  expect(manualWhere.customer.mobile).toBe('9000000000');
  expect(manualWhere.transactionAt.gte.toISOString()).toBe('2026-11-24T18:30:00.000Z');
  expect(manualWhere.transactionAt.lte.toISOString()).toBe('2026-11-26T18:29:59.999Z');
 });
});
