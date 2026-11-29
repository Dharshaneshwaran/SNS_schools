import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import type { NextFunction, Request, Response } from 'express';
import { join } from 'path';
import { AppModule } from './app.module';
import { appConfig } from './config/app.config';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.useGlobalFilters(new AllExceptionsFilter());

  // Render (and most hosts) terminate TLS at a proxy. Trusting one hop makes
  // req.ip / req.protocol reflect the real client and the original scheme.
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Security headers (HSTS, nosniff, frameguard, referrer policy, ...).
  // `cross-origin` resource policy lets the separate frontend origin load /files/* images.
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      hsts: appConfig.isProduction
        ? { maxAge: 15552000, includeSubDomains: true }
        : false,
    }),
  );

  // In production every request must arrive over HTTPS (health checks excepted).
  if (appConfig.isProduction) {
    app.use((req: Request, res: Response, next: NextFunction) => {
      const proto = req.headers['x-forwarded-proto'];
      if (req.path === '/health' || proto === undefined || proto === 'https') return next();
      if (req.method === 'GET' || req.method === 'HEAD') {
        return res.redirect(308, `https://${req.headers.host}${req.originalUrl}`);
      }
      return res.status(426).json({ message: 'HTTPS is required.' });
    });
  }

  // Files written by UploadsController live under <cwd>/uploads and are
  // handed back as /files/<folder>/<name>. Without this mapping every
  // uploaded avatar, document and gallery image 404s.
  app.useStaticAssets(join(process.cwd(), 'uploads'), { prefix: '/files' });
  const allowedOrigins = appConfig.frontendOrigin
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.enableCors({
    origin: (origin, callback) => {
      // Allow requests with no origin (like mobile apps or curl requests)
      if (!origin) return callback(null, true);
      // Allow explicitly configured origins
      if (allowedOrigins.includes(origin)) return callback(null, true);
      // Vercel preview deployments are only allowed when explicitly enabled
      if (appConfig.allowVercelPreviews && origin.endsWith('.vercel.app')) {
        return callback(null, true);
      }
      // In development with nothing configured, stay permissive
      if (!appConfig.isProduction && !allowedOrigins.length) return callback(null, true);

      callback(new Error('Not allowed by CORS'));
    },
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    credentials: true,
  });

  await app.listen(appConfig.port);
}
void bootstrap();
