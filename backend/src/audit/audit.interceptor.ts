import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import type { Request } from 'express';
import { Observable, catchError, tap, throwError } from 'rxjs';
import type { AuthTokenPayload } from '../auth/auth.types';
import { clientIp } from '../common/utils/user-agent.util';
import { AuditService } from './audit.service';

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Paths that are either audited explicitly elsewhere (auth) or are too noisy
 * to be useful (chat messages, read receipts, push-token registration).
 */
const SKIP = [
  /^\/auth\/(login|refresh|forgot-password|reset-password|logout|change-password|sessions)/,
  /^\/messaging\/send/,
  /^\/notifications\/(read|read-all|token|register)/,
  /^\/notifications\/[^/]+\/read/,
];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Records every successful or failed write request made by a signed-in user.
 * Request bodies are intentionally NOT stored (they can contain passwords or
 * personal data); only method, route, target id and outcome are kept.
 */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(private readonly audit: AuditService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();

    const req = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthTokenPayload }>();
    if (!MUTATING.has(req.method)) return next.handle();

    const path = (req.originalUrl || req.url).split('?')[0];
    if (SKIP.some((re) => re.test(path))) return next.handle();

    const record = (status: 'success' | 'failure', httpStatus: number) => {
      const segments = path.split('/').filter(Boolean);
      const idSeg = [...segments].reverse().find((s) => UUID.test(s));
      const entity = segments.filter((s) => !UUID.test(s))[0] ?? '';
      void this.audit.log({
        userId: req.user?.sub ?? null,
        userName: req.user?.name ?? '',
        userRole: req.user?.role ?? '',
        action: `${entity || 'api'}.${req.method.toLowerCase()}`,
        entity,
        entityId: idSeg ?? '',
        status,
        details: { route: path, method: req.method, httpStatus },
        ip: clientIp(req),
        userAgent: String(req.headers['user-agent'] ?? ''),
      });
    };

    return next.handle().pipe(
      tap(() => record('success', context.switchToHttp().getResponse().statusCode)),
      catchError((err: { getStatus?: () => number }) => {
        // Failed *authentication* has no user and is noise; failed writes by users are kept.
        if (req.user) record('failure', err?.getStatus?.() ?? 500);
        return throwError(() => err);
      }),
    );
  }
}
