import { TransactionStatus } from '@prisma/client';
import { TransactionsService } from './transactions.service.js';

const oldDate = new Date('2026-12-17T02:57:44.287Z');
const newDate = new Date('2026-12-16T04:57:00Z');
function setup(independentlyEdited = false) {
  const swipe = { id: 'swipe', transactionNumber: 'CCS-1', transactionAt: oldDate,
    status: TransactionStatus.COMPLETED, cardSwipe: {id:'card', dueAt:oldDate},
    providerSettlementSource: { id:'settlement', dueAt:oldDate }, journal:{id:'swipe-journal',postingDate:oldDate} };
  const tx = {
    transaction: { update: vi.fn(async () => swipe) },
    ledgerJournal: { update:vi.fn() },
    cardSwipeDetail:{update:vi.fn()},
    providerSettlement:{update:vi.fn()},
    providerSettlementReceipt:{findMany:vi.fn(async () => [{
      id:'receipt', transactionId:'receipt-txn', receivedAt:oldDate,
      transaction:{transactionAt:oldDate,journal:{id:'receipt-journal',postingDate:oldDate}}
    }]),update:vi.fn()},
    auditLog:{findFirst:vi.fn(async () => independentlyEdited?{id:'audit'}:null),create:vi.fn()},
  };
  const prisma = {transaction:{findUnique:vi.fn(async()=>swipe)},$transaction:async(fn:any)=>fn(tx)};
  const service = new TransactionsService(prisma as any, {} as any, {} as any, {} as any, {} as any, {} as any);
  return {service,tx};
}
describe('swipe correction and automatic settlement',()=>{
  it('moves the auto receipt, posting date, and audit atomically',async()=>{
    const {service,tx}=setup();
    await service.updateDateTime('swipe',{transactionAt:newDate.toISOString(),reason:'Correct business date'},'owner');
    expect(tx.providerSettlementReceipt.findMany).toHaveBeenCalledWith(expect.objectContaining({where:{
      settlementId:'settlement',status:'COMPLETED',transaction:{
        status:'COMPLETED',idempotencyKey:{startsWith:'AUTOSETTLE:settlement'}
      }}}));
    expect(tx.transaction.update).toHaveBeenCalledWith({where:{id:'receipt-txn'},data:{transactionAt:newDate,updatedById:'owner'}});
    expect(tx.providerSettlementReceipt.update).toHaveBeenCalledWith({where:{id:'receipt'},data:{receivedAt:newDate}});
    expect(tx.ledgerJournal.update).toHaveBeenCalledWith({where:{id:'receipt-journal'},data:{postingDate:newDate}});
    expect(tx.auditLog.create).toHaveBeenCalledWith({data:expect.objectContaining({action:'SYNC_SWIPE_SETTLEMENT_DATE',entityId:'receipt-txn'})});
  });
  it('preserves an independently corrected receipt',async()=>{
    const {service,tx}=setup(true);
    await service.updateDateTime('swipe',{transactionAt:newDate.toISOString(),reason:'Correct business date'},'owner');
    expect(tx.providerSettlementReceipt.update).not.toHaveBeenCalled();
    expect(tx.transaction.update).toHaveBeenCalledTimes(1);
  });
});
