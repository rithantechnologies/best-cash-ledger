import { AccountType, EntryType, TransactionType, CalculationType } from '@prisma/client';
import { TransactionsService } from './transactions.service.js';

const dto = { sourceAccountId: 'bank', destinationAccountId: 'card',
  transferAmount: 45769.40, chargeAmount: 0, referenceNumber: 'UTR', notes: 'repayment' };

function setup(destinationType = AccountType.OWNER_CREDIT_CARD as AccountType) {
  const bank = { id: 'bank', accountType: AccountType.BANK, ledgerAccount: { id: 'bank-ledger' } };
  const card = { id: 'card', accountType: destinationType, ledgerAccount: { id: 'card-ledger' } };
  const tx = {
    transaction: { create: vi.fn(async ({ data }) => ({ id: 'txn', ...data })) },
    creditCardPaymentDetail: { create: vi.fn() }, internalTransferDetail: { create: vi.fn() },
    transactionCharge: { create: vi.fn() },
    ledgerAccount: { findUnique: vi.fn(async ({ where }) => ({ id: where.ledgerCode })) },
    auditLog: { create: vi.fn() },
  };
  const prisma = { financialAccount: { findUnique: vi.fn(async () => ({ accountType: destinationType })) },
    $transaction: async (fn: (client: any) => any) => fn(tx) };
  const validation = { lockAccount: vi.fn(), ownerCreditCard: vi.fn(async () => card),
    liquidAsset: vi.fn(async (_tx, id) => id === 'bank' ? bank : card),
    balance: vi.fn(async () => 50000), ensureSufficientFunds: vi.fn() };
  const ledger = { post: vi.fn() };
  const charges = { resolve: vi.fn(async (): Promise<any> => null) };
  const service = new TransactionsService(prisma as any, ledger as any, validation as any,
    {} as any, {} as any, charges as any);
  const key = vi.fn(async () => 'unique-key');
  (service as any).idempotency = { key };
  return { service, tx, validation, ledger, charges, key };
}

describe('internal transfer to owner credit card', () => {
  it('posts the card repayment, not internal-transfer detail, with exact paise and audit', async () => {
    const { service, tx, ledger, validation, key } = setup();
    await service.createInternalTransfer(dto, 'user', 'client-key');
    expect(key).toHaveBeenCalledWith(TransactionType.OWNER_CC_PAYMENT, 'user', expect.anything(), 'client-key');
    expect(tx.transaction.create.mock.calls[0][0].data.transactionType).toBe(TransactionType.OWNER_CC_PAYMENT);
    expect(tx.creditCardPaymentDetail.create).toHaveBeenCalledWith({ data: expect.objectContaining({
      sourceAccountId: 'bank', creditCardAccountId: 'card', referenceNumber: 'UTR' }) });
    expect(tx.internalTransferDetail.create).not.toHaveBeenCalled();
    expect(ledger.post).toHaveBeenCalledWith(tx, 'txn', 'user', 'Owner credit card payment', [
      expect.objectContaining({ ledgerAccountId: 'card-ledger', entryType: EntryType.DEBIT, amount: 45769.40 }),
      expect.objectContaining({ ledgerAccountId: 'bank-ledger', entryType: EntryType.CREDIT, amount: 45769.40 }),
    ]);
    expect(validation.ensureSufficientFunds).toHaveBeenCalledWith(tx, expect.anything(), 45769.40);
    expect(tx.auditLog.create).toHaveBeenCalled();
  });
  it('records manual bank charges separately from card principal', async () => {
    const { service, tx, ledger } = setup();
    await service.createInternalTransfer({ ...dto, transferAmount: 100, chargeAmount: 5 }, 'user');
    expect(tx.transactionCharge.create).toHaveBeenCalledWith({ data: expect.objectContaining({
      chargeType: 'BANK', calculationType: CalculationType.FIXED }) });
    expect(ledger.post.mock.calls[0][4]).toEqual([
      expect.objectContaining({ ledgerAccountId: 'card-ledger', amount: 100, entryType: EntryType.DEBIT }),
      expect.objectContaining({ ledgerAccountId: 'SYS-BANK-CHARGE', amount: 5, entryType: EntryType.DEBIT }),
      expect.objectContaining({ ledgerAccountId: 'bank-ledger', amount: 105, entryType: EntryType.CREDIT }),
    ]);
  });
  it('rejects payment above outstanding without posting', async () => {
    const { service, tx, validation, ledger } = setup();
    validation.balance.mockResolvedValue(100);
    await expect(service.createInternalTransfer(dto, 'user')).rejects.toThrow('Payment exceeds');
    expect(tx.transaction.create).not.toHaveBeenCalled();
    expect(ledger.post).not.toHaveBeenCalled();
  });
  it('keeps normal asset transfers on the existing path', async () => {
    const { service, tx } = setup(AccountType.BANK);
    await service.createInternalTransfer(dto, 'user');
    expect(tx.transaction.create.mock.calls[0][0].data.transactionType).toBe(TransactionType.INTERNAL_TRANSFER);
    expect(tx.internalTransferDetail.create).toHaveBeenCalled();
    expect(tx.creditCardPaymentDetail.create).not.toHaveBeenCalled();
  });
});
