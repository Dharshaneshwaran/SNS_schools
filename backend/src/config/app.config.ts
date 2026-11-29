const DEV_ACCESS_SECRET = 'sns-erp-local-access-secret-change-me';
const DEV_REFRESH_SECRET = 'sns-erp-local-refresh-secret-change-me';

const isProduction = process.env.NODE_ENV === 'production';

/**
 * In production the JWT secrets must be supplied by the environment, be
 * reasonably long and differ from the development defaults. A missing or
 * weak secret lets anyone forge admin tokens, so the process refuses to
 * start instead of silently falling back.
 */
function requireSecret(name: string, devDefault: string): string {
  const value = process.env[name];
  if (!isProduction) return value || devDefault;

  if (!value) {
    throw new Error(`[config] ${name} must be set when NODE_ENV=production.`);
  }
  if (value === devDefault || value.length < 32) {
    throw new Error(
      `[config] ${name} is too weak for production (needs 32+ characters and must not be the development default).`,
    );
  }
  return value;
}

if (isProduction) {
  for (const name of ['DATABASE_URL', 'DIRECT_URL', 'FRONTEND_ORIGIN']) {
    if (!process.env[name]) {
      throw new Error(`[config] ${name} must be set when NODE_ENV=production.`);
    }
  }
}

const jwtSecret = requireSecret('JWT_SECRET', DEV_ACCESS_SECRET);
const refreshSecret = requireSecret('JWT_REFRESH_SECRET', DEV_REFRESH_SECRET);

if (isProduction && jwtSecret === refreshSecret) {
  throw new Error('[config] JWT_SECRET and JWT_REFRESH_SECRET must be different.');
}

export const appConfig = {
  isProduction,
  port: Number(process.env.PORT ?? 5000),
  frontendOrigin: process.env.FRONTEND_ORIGIN ?? 'http://localhost:3001',
  allowVercelPreviews: process.env.ALLOW_VERCEL_PREVIEWS === 'true',
  jwtSecret,
  refreshSecret,
  accessTokenTtlSeconds: Number(process.env.JWT_EXPIRES_IN ?? 60 * 60 * 8),
  refreshTokenTtlSeconds: Number(
    process.env.JWT_REFRESH_EXPIRES_IN ?? 60 * 60 * 24 * 14,
  ),
  // Used to build the link inside password-reset emails.
  publicWebUrl:
    process.env.PUBLIC_WEB_URL ??
    (process.env.FRONTEND_ORIGIN ?? 'http://localhost:3001').split(',')[0].trim(),
};
