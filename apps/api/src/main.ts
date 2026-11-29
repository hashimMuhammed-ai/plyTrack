import 'dotenv/config';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ExpressAdapter } from '@nestjs/platform-express';
import express, { Request, Response } from 'express';
import { AppModule } from './app/app.module';

const globalPrefix = 'api';

let cachedExpressApp: express.Express | null = null;
let initPromise: Promise<express.Express> | null = null;

async function createExpressApp(): Promise<express.Express> {
  const expressApp = express();
  const app = await NestFactory.create(
    AppModule,
    new ExpressAdapter(expressApp)
  );
  app.setGlobalPrefix(globalPrefix);
  app.enableCors();
  await app.init();
  return expressApp;
}

async function getServerlessApp(): Promise<express.Express> {
  if (cachedExpressApp) {
    return cachedExpressApp;
  }
  if (!initPromise) {
    initPromise = createExpressApp().then((expressApp) => {
      cachedExpressApp = expressApp;
      return expressApp;
    });
  }
  return initPromise;
}

export default async function handler(
  req: Request,
  res: Response
): Promise<void> {
  const expressApp = await getServerlessApp();
  expressApp(req, res);
}

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix(globalPrefix);
  app.enableCors();
  const port = process.env.PORT || 3000;
  await app.listen(port);
  // Set when Nx waits for this server to be ready
  if (process.env.NX_READY_SIGNAL_SOCKET) {
    try {
      // Function keeps TypeScript and bundlers from rewriting or bundling the import
      const load = new Function('s', 'return import(s)') as (s: string) => Promise<{ emitReadySignal(server: unknown): boolean }>;
      (await load('@nx/js/ready-signal')).emitReadySignal(app.getHttpServer());
    } catch {
      // @nx/js isn't installed
    }
  }
  Logger.log(`🚀 Application is running on: http://localhost:${port}/${globalPrefix}`);
}

if (!process.env.VERCEL) {
  bootstrap();
}
