import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import { z } from 'zod';
import { AuthService, LoginResult } from './auth.service';
import { Public } from './public.decorator';

const LoginBodySchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(200),
});

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(@Body() body: unknown): Promise<LoginResult> {
    const parsed = LoginBodySchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException('Valid email and password are required');
    }
    return this.authService.login(parsed.data.email, parsed.data.password);
  }
}
