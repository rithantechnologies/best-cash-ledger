import { Controller, Get, Param, Query, Req, Res, UseGuards } from '@nestjs/common';
import { RoleName, TransactionType } from '@prisma/client';
import type { Response } from 'express';
import { ExcelExportService } from './excel-export.service.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { Roles } from '../auth/roles.decorator.js';
import { RolesGuard } from '../auth/roles.guard.js';
import { ReportsService } from './reports.service.js';
import { CardSwipeReportService } from './card-swipe-report.service.js';
import { BankSuccessReportService } from './bank-success-report.service.js';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService, private readonly excelExport: ExcelExportService, private readonly cardSwipeReport: CardSwipeReportService, private readonly bankSuccess: BankSuccessReportService) {}

  @Get('export/excel')
  @Roles(RoleName.OWNER, RoleName.ADMIN)
  downloadExcel(@Res() response: Response, @Req() req: any, @Query('from') from: string, @Query('to') to: string, @Query('scope') scope?: string) {
    return this.excelExport.write(response, from, to, scope ?? 'all', req.user.userId);
  }

  @Get('card-success')
  cardSuccess(@Query('from') from?: string, @Query('to') to?: string) {
    return this.cardSwipeReport.successHistory(from, to);
  }

  @Get('bank-success')
  bankSuccessHistory(
    @Query('from') from?: string, @Query('to') to?: string,
    @Query('customerId') customerId?: string, @Query('mobile') mobile?: string,
  ) {
    return this.bankSuccess.history(from,to,customerId,mobile);
  }

  @Get('card-swipes')
  cardSwipes(@Query('from') from: string, @Query('to') to: string, @Query('customerId') customerId?: string, @Query('providerId') providerId?: string, @Query('cardId') cardId?: string) {
    return this.cardSwipeReport.get(from, to, customerId, providerId, cardId);
  }

  @Get('transactions')
  transactions(
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('customerId') customerId?: string,
    @Query('type') type?: TransactionType,
    @Query('status') status?: string,
    @Query('moneyStatus') moneyStatus?: string,
    @Query('reference') reference?: string,
    @Query('providerId') providerId?: string,
    @Query('gatewayId') gatewayId?: string,
    @Query('accountId') accountId?: string,
    @Query('staffId') staffId?: string,
  ) {
    return this.reports.transactions({
      from, to, customerId, type, status, moneyStatus, reference, providerId, gatewayId, accountId, staffId,
    });
  }

  @Get('accounts/:id')
  account(@Req() req: any, @Param('id') id: string, @Query('from') from?: string, @Query('to') to?: string) {
    return this.reports.accountLedger(id, from, to, req.user.role);
  }

  @Get('customers/:id')
  customer(@Param('id') id: string) {
    return this.reports.customerLedger(id);
  }

  @Get('commissions')
  commissions(@Query('from') from?: string, @Query('to') to?: string) {
    return this.reports.commission(from, to);
  }

  @Get('provider-charges')
  charges(@Query('from') from?: string, @Query('to') to?: string) {
    return this.reports.providerCharges(from, to);
  }

  @Get('payables')
  payables() {
    return this.reports.payables();
  }

  @Get('receivables')
  receivables() {
    return this.reports.receivables();
  }

  @Get('provider-settlements')
  providerSettlements() {
    return this.reports.providerSettlements();
  }

  @Get('end-of-day')
  @Roles(RoleName.OWNER, RoleName.ADMIN)
  endOfDay() {
    return this.reports.endOfDay();
  }

  @Get('operators')
  operators() {
    return this.reports.operators();
  }

  @Get('daily-summary')
  daily(@Query('date') date?: string) {
    return this.reports.dailySummary(date);
  }
}
