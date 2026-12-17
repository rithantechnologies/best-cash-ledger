import { validate } from 'class-validator';
import { CardBillingDto, validateCardBilling } from './card-billing.dto.js';
describe('card billing cycle',()=>{
  it('accepts a separate statement date and later due date with paise amounts',async()=>{
    const dto=Object.assign(new CardBillingDto(),{statementDay:20,paymentDueDay:10,statementDate:'2026-11-20',paymentDueDate:'2026-12-10',statementDueAmount:46704.40,minimumDueAmount:935,reminderDays:3});
    expect(await validate(dto)).toEqual([]);
    expect(()=>validateCardBilling(dto)).not.toThrow();
  });
  it('rejects invalid dates, day of month and reversed chronology',async()=>{
    expect((await validate(Object.assign(new CardBillingDto(),{statementDay:32,statementDate:'2026-02-30'}))).length).toBe(2);
    expect(()=>validateCardBilling({paymentDueDate:'2026-11-19'},{statementDate:'2026-11-20'})).toThrow();
    expect(()=>validateCardBilling({minimumDueAmount:1001},{statementDueAmount:1000})).toThrow();
    expect(()=>validateCardBilling({statementDay:20},{},false)).toThrow();
  });
});
