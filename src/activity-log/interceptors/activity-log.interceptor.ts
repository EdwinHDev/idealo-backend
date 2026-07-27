import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { ActivityLogService } from '../activity-log.service';
import { Request } from 'express';
import { Role } from '../../user/types';

interface UserPayload {
  sub?: string;
  id?: string;
  role: Role;
  firstName: string;
  lastName: string;
}

interface RequestWithUser extends Request {
  user?: UserPayload;
  body: unknown;
  params: Record<string, string>;
}

@Injectable()
export class ActivityLogInterceptor implements NestInterceptor {
  constructor(private readonly activityLogService: ActivityLogService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const { method, url, body, params, user } = request;

    // Solo auditamos mutaciones de escritura HTTP: POST, PATCH, PUT, DELETE
    const isMutation = ['POST', 'PATCH', 'PUT', 'DELETE'].includes(method);

    // Solo auditamos si existe un usuario autenticado en la petición
    if (!isMutation || !user) {
      return next.handle();
    }

    // Omitimos la restauración de base de datos para evitar errores de clave foránea al vaciar los usuarios
    if (url.includes('/database/restore') || url.includes('/restore')) {
      return next.handle();
    }

    return next.handle().pipe(
      tap((response: any) => {
        try {
          // Extraemos los segmentos del path
          const pathSegments = url.split('?')[0].split('/').filter(Boolean);

          // Omitimos el prefijo global 'api/v1' si está presente
          let moduleIndex = 0;
          if (pathSegments[0] === 'api') {
            moduleIndex++;
            if (pathSegments[1] === 'v1') {
              moduleIndex++;
            }
          }
          const moduleName = pathSegments[moduleIndex] || 'unknown';

          // Mapeamos el método HTTP a una acción lógica
          let action = 'UNKNOWN';
          if (method === 'POST') action = 'CREATE';
          if (method === 'PATCH' || method === 'PUT') action = 'UPDATE';
          if (method === 'DELETE') action = 'DELETE';

          // Evitamos registrar las consultas a la bitácora misma
          if (moduleName === 'activity-logs') {
            return;
          }

          // Helper para extraer ID de forma segura sin acceder a 'any'
          const getObjectId = (obj: unknown): string | null => {
            if (obj && typeof obj === 'object' && 'id' in obj) {
              const id = obj.id;
              return typeof id === 'string' || typeof id === 'number'
                ? String(id)
                : null;
            }
            return null;
          };

          // Extraemos el ID del recurso afectado
          const resourceId =
            getObjectId(params) ||
            getObjectId(response) ||
            getObjectId(body) ||
            null;

          // Creamos el objeto de detalles sanitizado
          const details = {
            url,
            body: this.sanitizeBody(body) as Record<string, any> | null,
            responseId: getObjectId(response),
          };

          // Guardamos de forma asíncrona no bloqueante
          this.activityLogService
            .log(
              user.sub || user.id || 'unknown',
              action,
              moduleName,
              resourceId,
              details,
            )
            .catch((error) => {
              console.error(
                'Error al registrar ActivityLog en el interceptor:',
                error,
              );
            });
        } catch (error) {
          console.error(
            'Error al registrar ActivityLog en el interceptor:',
            error,
          );
        }
      }),
    );
  }

  private sanitizeBody(body: unknown): unknown {
    if (!body) return null;
    if (typeof body !== 'object') return body;

    const sanitized = { ...(body as Record<string, unknown>) };
    const sensitiveFields = ['password', 'token', 'secret', 'refreshToken'];

    for (const field of sensitiveFields) {
      if (field in sanitized) {
        sanitized[field] = '[REDACTED]';
      }
    }

    return sanitized;
  }
}
