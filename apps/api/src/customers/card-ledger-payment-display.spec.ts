import { describe, expect, it } from 'vitest';
import { ledgerPaymentTitle, ledgerPaymentDestination, ledgerPaymentNote } from './card-ledger-payment-display.js';

describe('customer ledger payment display', () => {
  it('uses the actual funding or receiving account and hides redundant default notes', () => {
    expect(ledgerPaymentTitle('PAY_OUT', 'PAYSWITCH Wallet')).toBe('Pay Out · PAYSWITCH Wallet');
    expect(ledgerPaymentTitle('PAY_IN', 'Cash Drawer')).toBe('Pay In · Cash Drawer');
    expect(ledgerPaymentNote('Pay Out')).toBeNull();
    expect(ledgerPaymentNote('PAY_IN')).toBeNull();
    expect(ledgerPaymentNote('Partial transfer')).toBe('Note: Partial transfer');
  });

  it('masks bank account references, including historic numeric references and labels', () => {
    expect(ledgerPaymentDestination({ destinationType: 'CUSTOMER_BANK', destinationLabel: 'Bank', destinationReference: '123456789012' })).toBe('Paid to Bank · ••••9012');
    expect(ledgerPaymentDestination({ destinationLabel: 'Bank 123456789012', destinationReference: '123456789012' })).toBe('Paid to Bank ••••9012');
    expect(ledgerPaymentDestination({ destinationType: 'BENEFICIARY_ACCOUNT', destinationLabel: 'Bank ••••9012', destinationReference: '••••9012' })).toBe('Paid to Bank ••••9012');
  });

  it('keeps non-bank references and handles missing destinations', () => {
    expect(ledgerPaymentDestination({ destinationType: 'CUSTOMER_UPI', destinationLabel: 'UPI', destinationReference: 'example@upi' })).toBe('Paid to UPI · example@upi');
    expect(ledgerPaymentDestination({ destinationType: 'CASH', destinationLabel: 'Cash handover', destinationReference: 'Cash directly to customer' })).toBe('Paid to Cash handover · Cash directly to customer');
    expect(ledgerPaymentDestination({})).toBeNull();
  });
});
