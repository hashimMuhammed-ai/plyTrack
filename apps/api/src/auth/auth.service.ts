import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { signJwt } from './jwt.util';
import { verifyPassword } from './password.util';

export interface LoginResult {
  accessToken: string;
  user: {
    id: string;
    email: string;
  };
}

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService) {}

  /** Authenticates the owner by email and password and issues a JWT. */
  async login(email: string, password: string): Promise<LoginResult> {
    const normalizedEmail = email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (!user || !verifyPassword(password, user.passwordHash)) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const secret = process.env['JWT_SECRET'];
    if (!secret) {
      throw new Error('JWT_SECRET environment variable is not set');
    }

    const accessToken = signJwt({ sub: user.id, email: user.email }, secret);
    return {
      accessToken,
      user: {
        id: user.id,
        email: user.email,
      },
    };
  }
}
