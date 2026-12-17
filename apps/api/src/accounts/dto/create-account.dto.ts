import { CardBillingDto } from '../../finance/card-billing.dto.js';
import { AccountNature, AccountType, UsageType } from '@prisma/client';
import { IsEnum, IsNumber, IsOptional, IsString, Matches, Min } from 'class-validator';

export class CreateAccountDto extends CardBillingDto {
  @IsString() accountName!: string;
  @IsEnum(AccountType) accountType!: AccountType;
  @IsEnum(AccountNature) accountNature!: AccountNature;
  @IsEnum(UsageType) usageType!: UsageType;

  @IsOptional() @IsString() providerId?: string;
  @IsOptional() @IsString() bankName?: string;
  @IsOptional() @IsString() accountReference?: string;
  @IsOptional() @IsString() @Matches(/^\d{4}$/) lastFourDigits?: string;
  @IsOptional() @IsNumber() @Min(0) creditLimit?: number;
  @IsOptional() @IsNumber() @Min(0) openingBalance?: number;
}
