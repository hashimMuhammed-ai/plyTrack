import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ConfirmEntryRequestSchema,
  ParsedEntry,
  ParseEntryRequestSchema,
  Transaction,
} from '@plywood/shared-types';
import { EntriesService } from './entries.service';
import { ParseRateLimitGuard } from './parse-rate-limit.guard';

@Controller('entries')
export class EntriesController {
  constructor(private readonly entriesService: EntriesService) {}

  @Post('parse')
  @UseGuards(ParseRateLimitGuard)
  @HttpCode(HttpStatus.OK)
  async parse(@Body() body: unknown): Promise<ParsedEntry> {
    const parsed = ParseEntryRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Invalid parse request payload'
      );
    }

    return this.entriesService.parse(parsed.data.text);
  }

  @Post('confirm')
  async confirm(@Body() body: unknown): Promise<Transaction> {
    const parsed = ConfirmEntryRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Invalid confirm request payload'
      );
    }

    return this.entriesService.confirm(parsed.data);
  }
}
