import {
  BadRequestException,
  Controller,
  Get,
  Query,
  Res,
  StreamableFile,
} from '@nestjs/common';
import {
  CategoryWiseReportResponse,
  DailyReportResponse,
  MonthlyReportResponse,
} from '@plywood/shared-types';
import { Response } from 'express';
import {
  CategoryWiseReportQuerySchema,
  DailyReportQuerySchema,
  MonthlyReportQuerySchema,
  PdfReportQuerySchema,
  ReportsService,
} from './reports.service';

@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('daily')
  async getDaily(
    @Query() rawQuery: Record<string, unknown>
  ): Promise<DailyReportResponse> {
    const parsed = DailyReportQuerySchema.safeParse(rawQuery);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Invalid daily report query'
      );
    }
    return this.reportsService.getDailyReport(parsed.data.date);
  }

  @Get('monthly')
  async getMonthly(
    @Query() rawQuery: Record<string, unknown>
  ): Promise<MonthlyReportResponse> {
    const parsed = MonthlyReportQuerySchema.safeParse(rawQuery);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Invalid monthly report query'
      );
    }
    return this.reportsService.getMonthlyReport(parsed.data.month);
  }

  @Get('category-wise')
  async getCategoryWise(
    @Query() rawQuery: Record<string, unknown>
  ): Promise<CategoryWiseReportResponse> {
    const parsed = CategoryWiseReportQuerySchema.safeParse(rawQuery);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Invalid category-wise report query'
      );
    }
    return this.reportsService.getCategoryWiseReport(
      parsed.data.from,
      parsed.data.to
    );
  }

  @Get('pdf')
  async getPdf(
    @Query() rawQuery: Record<string, unknown>,
    @Res({ passthrough: true }) res: Response
  ): Promise<StreamableFile> {
    const parsed = PdfReportQuerySchema.safeParse(rawQuery);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Invalid PDF report query'
      );
    }
    const { buffer, filename } = await this.reportsService.getPdfReport(
      parsed.data
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return new StreamableFile(buffer);
  }
}
