import { randomBytes, scryptSync } from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import { DEFAULT_CATEGORIES } from '../../../libs/shared-types/src/lib/enums';

dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derivedKey = scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derivedKey}`;
}

async function main(): Promise<void> {
  const connectionString = process.env['DATABASE_URL'];
  if (!connectionString) {
    throw new Error('DATABASE_URL environment variable is not set');
  }

  const ownerEmail = process.env['OWNER_EMAIL']?.trim().toLowerCase();
  const ownerPassword = process.env['OWNER_PASSWORD'];
  if (!ownerEmail || !ownerPassword) {
    throw new Error(
      'OWNER_EMAIL and OWNER_PASSWORD environment variables must be set'
    );
  }

  const adapter = new PrismaPg({ connectionString });
  const prisma = new PrismaClient({ adapter });

  try {
    const passwordHash = hashPassword(ownerPassword);

    await prisma.user.upsert({
      where: { email: ownerEmail },
      update: { passwordHash },
      create: {
        email: ownerEmail,
        passwordHash,
      },
    });

    for (const name of DEFAULT_CATEGORIES) {
      await prisma.category.upsert({
        where: { name },
        update: {},
        create: {
          name,
          isActive: true,
        },
      });
    }

    const categoryCount = await prisma.category.count();
    console.log(
      `Seeded owner (${ownerEmail}) and ${categoryCount} categories.`
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error('Seed failed:', error);
  process.exit(1);
});
