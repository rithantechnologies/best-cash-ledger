import { CardBillingDto } from '../../finance/card-billing.dto.js';
import { IsOptional, IsString, Length, MaxLength } from 'class-validator';
export class UpdateCardDto extends CardBillingDto {
  @IsOptional() @IsString() @MaxLength(100) bankName?: string;
  @IsOptional() @IsString() cardType?: string;
  @IsOptional() @IsString() cardNetworkId?: string;
  @IsOptional() @IsString() @Length(4,4) lastFourDigits?: string;
  @IsOptional() @IsString() nickname?: string;
}
