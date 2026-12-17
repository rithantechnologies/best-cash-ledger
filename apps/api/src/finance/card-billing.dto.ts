import { BadRequestException } from '@nestjs/common';
import { IsDateString, IsInt, IsNumber, IsOptional, Matches, Max, Min } from 'class-validator';

export class CardBillingDto {
  @IsOptional() @IsInt() @Min(1) @Max(31) statementDay?: number | null;
  @IsOptional() @IsInt() @Min(1) @Max(31) paymentDueDay?: number | null;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) @IsDateString({ strict: true }) statementDate?: string | null;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) @IsDateString({ strict: true }) paymentDueDate?: string | null;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(999999999999999) statementDueAmount?: number | null;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(999999999999999) minimumDueAmount?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(31) reminderDays?: number | null;
}

const fields = ['statementDay', 'paymentDueDay', 'statementDate', 'paymentDueDate',
  'statementDueAmount', 'minimumDueAmount', 'reminderDays'] as const;
type BillingValues = Partial<Record<typeof fields[number], unknown>>;
export function billingAudit(value: BillingValues) {
  return Object.fromEntries(fields.map(key => [key, value[key] == null ? null :
    key === 'statementDueAmount' || key === 'minimumDueAmount' ? String(value[key]) : value[key]])) as Record<string, string | number | null>;
}
export function validateCardBilling(input: CardBillingDto, existing: BillingValues = {}, eligible = true) {
  if (!fields.some(key => input[key] !== undefined)) return;
  if (!eligible) throw new BadRequestException('Billing cycle is only available for credit cards');
  const value = { ...existing, ...Object.fromEntries(fields.filter(key => input[key] !== undefined).map(key => [key, input[key]])) };
  if (value.statementDate && value.paymentDueDate && String(value.paymentDueDate) < String(value.statementDate))
    throw new BadRequestException('Payment due date cannot precede statement date');
  if (value.statementDueAmount != null && value.minimumDueAmount != null &&
      Number(value.minimumDueAmount) > Number(value.statementDueAmount))
    throw new BadRequestException('Minimum due cannot exceed statement due');
}
