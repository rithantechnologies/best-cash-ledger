import { describe, expect, it, vi } from 'vitest';
import { CustomersService } from './customers.service.js';

describe('Pay Out source suggestions from Pay In', () => {
  it('returns only completed Pay In sources in newest-first order with card and transaction provenance', async () => {
    const account = { accountName: 'Example Wallet', accountType: 'PROVIDER_WALLET' };
    const row = (id: string, direction: string, status: string, when: string, card: string | null) => ({
      id,
      direction,
      financialAccountId: 'wallet-id',
      financialAccount: account,
      customerCardId: card,
      createdAt: new Date(when),
      transactionId: id,
      transaction: {
        transactionNumber: id.toUpperCase(),
        transactionAt: new Date(when),
        status,
      },
      allocations: [],
    });
    const entries = [
      row('old', 'PAY_IN', 'COMPLETED', '2026-10-11T10:00:00.000Z', null),
      row('reversed', 'PAY_IN', 'REVERSED', '2026-10-15T10:00:00.000Z', null),
      row('out', 'PAY_OUT', 'COMPLETED', '2026-10-14T10:00:00.000Z', null),
      row('latest', 'PAY_IN', 'COMPLETED', '2026-10-13T10:00:00.000Z', 'card-1'),
    ];
    const prisma = {
      customer: { findUnique: vi.fn().mockResolvedValue({id:'customer-1',fullName:'Test Customer',mobile:'9999999999',cards:[]}) },
      cardSwipeDetail: { findMany: vi.fn().mockResolvedValue([]) },
      cardDueClearingDetail: { findMany: vi.fn().mockResolvedValue([]) },
      customerLedgerEntryDetail: { findMany: vi.fn().mockResolvedValue(entries) },
    };
    const service = new CustomersService(prisma as never,null as never,null as never,null as never,null as never);
    const result = await service.getCardLedger('customer-1');
    expect(result.payInSources.map((item) => item.transactionId)).toEqual(['latest','old']);
    expect(result.payInSources[0]).toMatchObject({
      financialAccountId: 'wallet-id',
      customerCardId: 'card-1',
      transactionAt: '2026-10-13T10:00:00.000Z',
      accountName: 'Example Wallet',
    });
  });
  it('includes prior real customer payout funding accounts, never infers source from the swipe settlement', async () => {
    const when = new Date('2026-10-17T08:00:00.000Z');
    const sourceAccount = { id: 'payswitch-1', accountName: 'PaySwitch Wallet', accountType: 'PROVIDER_WALLET' };
    const payment = {
      id: 'pay-1', amount: 4000,
      sourceAccountId: sourceAccount.id, sourceAccount, paymentDate: when,
      transactionId: 'payout-tx-1',
      transaction: { transactionNumber: 'PAYOUT-1' },
      destinationType: 'CUSTOMER_BANK', destinationLabel: 'Customer bank', destinationReference: '123456789012', referenceNumber: null,
    };
    const swipe = {
      id: 'swipe-1', providerId: 'provider-1', gatewayId: 'gateway-1',
      customerCardId: 'card-1',
      customerCard: { bankName: 'Example Bank', lastFourDigits: '1234' },
      swipeAmount: 4100, commissionAmount: 100, customerPayableAmount: 4000,
      transaction: {
        id: 'swipe-tx-1', transactionNumber: 'SWIPE-1',
        transactionAt: new Date('2026-10-16T08:00:00.000Z'),
        referenceNumber: null,
        payable: {
          id: 'payable-1', remainingAmount: 0, originalAmount: 4000,
          dueAt: when, payments: [payment],
        },
      },
    };
    const manual = (id: string, direction: string, status: string, accountName: string) => ({
      id, direction, amount: 50, receivableAmount: 50, advanceAppliedAmount: 0,
      financialAccountId: 'account-' + id,
      financialAccount: { accountName, accountType: 'BANK' },
      customerCardId: null, customerCard: null, remarks: 'test',
      transactionId: 'tx-' + id, createdAt: when,
      transaction: { transactionNumber: 'TX-' + id, transactionAt: when, status, referenceNumber: null },
      allocations: [], payoutDestination: null,
    });
    const prisma = {
      customer: { findUnique: vi.fn().mockResolvedValue({
        id:'customer-1',fullName:'Test Customer',mobile:'9999999999',cards:[],
      }) },
      cardSwipeDetail: { findMany: vi.fn().mockResolvedValue([swipe]) },
      cardDueClearingDetail: { findMany: vi.fn().mockResolvedValue([]) },
      customerLedgerEntryDetail: { findMany: vi.fn().mockResolvedValue([
        manual('old-out','PAY_OUT','COMPLETED','Example Bank'),
        manual('reversed','PAY_OUT','REVERSED','Not available'),
      ]) },
      provider: { findMany: vi.fn().mockResolvedValue([]) },
      providerGateway: { findMany: vi.fn().mockResolvedValue([]) },
      financialAccount: { findMany: vi.fn().mockResolvedValue([]) },
    };
    const service = new CustomersService(prisma as never,null as never,null as never,null as never,null as never);
    const result = await service.getCardLedger('customer-1');
    expect(result.payInSources).toHaveLength(0);
    expect(result.period.rows.find(row => row.transactionId === 'payout-tx-1')).toMatchObject({
      kind: 'CUSTOMER_PAYOUT', remarks: 'Pay Out · PaySwitch Wallet', debit: 4000,
      detail: 'Example Bank •••• 1234 · Paid to Customer bank · ••••9012 · Matched SWIPE-1',
    });
    expect(result.period.rows.find(row => row.transactionId === 'tx-old-out')).toMatchObject({
      kind: 'PAY_OUT', remarks: 'Pay Out · Example Bank', debit: 50,
      detail: expect.stringContaining('Note: test'),
    });

    expect(result.swipeSummary).toEqual({
      grossSwipe: 4100, customerCharges: 100,
      netSwipePayable: 4000, swipeCount: 1,
    });
    expect(result.openPayOutItems).toHaveLength(0); // This swipe was already fully paid.
    expect(result.payOutSources.map(item => item.transactionId)).toContain('payout-tx-1');
    expect(result.payOutSources.map(item => item.transactionId)).toContain('tx-old-out');
    expect(result.payOutSources.map(item => item.transactionId)).not.toContain('swipe-tx-1');
    expect(result.payOutSources.map(item => item.transactionId)).not.toContain('tx-reversed');
    expect(result.payOutSources.find(item => item.transactionId === 'payout-tx-1'))
      .toMatchObject({
        sourceKind: 'CUSTOMER_PAYOUT',
        financialAccountId: 'payswitch-1',
        customerCardId: 'card-1',
        accountName: 'PaySwitch Wallet',
        transactionNumber: 'PAYOUT-1',
      });
    const swipeDay = await service.getCardLedger('customer-1', undefined, '2026-10-16', '2026-10-16');
    expect(swipeDay.period.swipeSummary).toEqual({
      grossSwipe: 4100, customerCharges: 100, netSwipePayable: 4000, swipeCount: 1,
    });
    expect(swipeDay.period.rows.map(row => row.kind)).toEqual(['CARD_SWIPE']);
    expect(swipeDay.period.totals).toMatchObject({
      credit: 4000, debit: 0, openingBalance: 0, balance: 4000,
    });
    const payoutDay = await service.getCardLedger('customer-1', undefined, '2026-10-17', '2026-10-17');
    expect(payoutDay.period.swipeSummary.swipeCount).toBe(0);
    expect(payoutDay.period.totals.openingBalance).toBe(4000);
    // Date filters cannot change current payout obligations or funding suggestions.
    expect(payoutDay.payOutSources).toEqual(result.payOutSources);
  });

  it('returns original swipe provider, gateway, charges and card for a pending payout', async () => {
    const swipe = {
      id: 'swipe-unpaid', providerId: 'phonepe-provider', gatewayId: 'rupay-gateway',
      customerCardId: 'card-1', customerCard: { bankName: 'HDFC', lastFourDigits: '1234' },
      swipeAmount: 30000, commissionAmount: 900, customerPayableAmount: 29100,
      transaction: {
        id: 'swipe-unpaid-tx', transactionNumber: 'CCS-PHONEPE',
        transactionAt: new Date('2026-10-19T08:00:00.000Z'), referenceNumber: null,
        payable: {
          id: 'payable-unpaid', remainingAmount: 29100, originalAmount: 29100,
          dueAt: new Date('2026-10-20T08:00:00.000Z'), payments: [],
        },
      },
    };
    const prisma = {
      customer: { findUnique: vi.fn().mockResolvedValue({id:'customer-1',fullName:'Example Customer',mobile:null,cards:[]}) },
      cardSwipeDetail: { findMany: vi.fn().mockResolvedValue([swipe]) },
      cardDueClearingDetail: { findMany: vi.fn().mockResolvedValue([]) },
      customerLedgerEntryDetail: { findMany: vi.fn().mockResolvedValue([]) },
      provider: { findMany: vi.fn().mockResolvedValue([{id:'phonepe-provider',name:'PHONEPE'}]) },
      providerGateway: { findMany: vi.fn().mockResolvedValue([{id:'rupay-gateway',gatewayName:'HDFC RUPAY'}]) },
      financialAccount: { findMany: vi.fn().mockResolvedValue([
        {id:'phonepe-wallet', accountName:'PhonePe Wallet', providerId:'phonepe-provider'},
        {id:'other-wallet', accountName:'Other Provider Wallet', providerId:'another-provider'},
      ]) },
    };
    const service = new CustomersService(prisma as never,null as never,null as never,null as never,null as never);
    const result = await service.getCardLedger('customer-1');
    expect(result.openPayOutItems).toHaveLength(1);
    expect(result.openPayOutItems[0]).toMatchObject({
      targetId:'payable-unpaid', sourceKind:'CARD_SWIPE', cardId:'card-1',
      providerName:'PHONEPE', gatewayName:'HDFC RUPAY',
      providerWalletAccountId:'phonepe-wallet',
      swipeAmount:30000, customerCharge:900, originalAmount:29100,
      remainingAmount:29100, transactionId:'swipe-unpaid-tx',
    });
    expect(result.payOutSources).toHaveLength(0); // Provider suggestion is not a prior payout.
    // No account associated to PhonePe? Do not pick a different provider wallet.
    prisma.financialAccount.findMany.mockResolvedValueOnce([
      {id:'wrong-wallet', accountName:'Unrelated Provider Wallet', providerId:'other-provider'},
    ]);
    const unmatched = await service.getCardLedger('customer-1');
    expect(unmatched.openPayOutItems[0].providerWalletAccountId).toBeNull();
    // Legacy wallet setup: allow one uniquely named PhonePe wallet without providerId.
    prisma.financialAccount.findMany.mockResolvedValueOnce([
      {id:'legacy-phonepe', accountName:'PhonePe Wallet', providerId:null},
      {id:'wrong-wallet', accountName:'Other Wallet', providerId:'other-provider'},
    ]);
    const legacy = await service.getCardLedger('customer-1');
    expect(legacy.openPayOutItems[0].providerWalletAccountId).toBe('legacy-phonepe');
    // Ambiguous provider wallet configuration requires explicit selection.
    prisma.financialAccount.findMany.mockResolvedValueOnce([
      {id:'phonepe-1', accountName:'PhonePe Wallet 1', providerId:'phonepe-provider'},
      {id:'phonepe-2', accountName:'PhonePe Wallet 2', providerId:'phonepe-provider'},
    ]);
    const ambiguous = await service.getCardLedger('customer-1');
    expect(ambiguous.openPayOutItems[0].providerWalletAccountId).toBeNull();
  });

});
