// Customer-facing ledger labels only; never change stored transaction types or references.
export function ledgerPaymentTitle(direction: 'PAY_IN' | 'PAY_OUT', accountName: string): string {
  return (direction === 'PAY_IN' ? 'Pay In' : 'Pay Out') + ' · ' + accountName;
}

export function ledgerPaymentNote(remarks?: string | null): string | null {
  const note = remarks?.trim();
  return note && !/^pay[ _-]?(in|out)$/i.test(note) ? 'Note: ' + note : null;
}

export function ledgerPaymentDestination(payment: {
  destinationType?: string | null;
  destinationLabel?: string | null;
  destinationReference?: string | null;
}): string | null {
  let label = payment.destinationLabel?.trim();
  const raw = payment.destinationReference?.trim();
  // CUSTOMER_BANK stores the actual account reference for authorized detail views.
  // Mask it in the ledger summary, including legacy rows with a bare numeric reference.
  const bank = payment.destinationType === 'CUSTOMER_BANK' ||
    (!payment.destinationType && !!raw && /^\d[\d -]{5,}\d$/.test(raw));
  const reference = bank && raw ? '••••' + raw.replace(/\s|-/g, '').slice(-4) : raw;
  if (bank && raw && reference && label) label = label.split(raw).join(reference);
  const destination = [label, reference && !label?.includes(reference) ? reference : null]
    .filter(Boolean).join(' · ');
  return destination ? 'Paid to ' + destination : null;
}
