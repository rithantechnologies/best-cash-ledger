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
const setup=(quick:any[]=[])=>(()=>{
 const db:any={quickCashTransferDetail:{findMany:vi.fn(async()=>quick)},
  cashTransferDetail:{findMany:vi.fn(async()=>[])}};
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
