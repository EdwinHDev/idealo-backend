import {
  CanActivate,
  ExecutionContext,
  Injectable,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserService } from '../../user/user.service';
import { Role } from '../../user/types';
import { PERMISSION_KEY } from '../decorators/permission.decorator';
import { Request } from 'express';

interface UserPayload {
  sub: string;
  role: Role;
}

interface RequestWithUser extends Request {
  user?: UserPayload;
}

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly userService: UserService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredPermission = this.reflector.getAllAndOverride<string>(
      PERMISSION_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredPermission) {
      return true;
    }

    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const userPayload = request.user;

    if (!userPayload) {
      throw new ForbiddenException('Usuario no autenticado en la petición.');
    }

    // El rol ADMIN de sistema tiene bypass total de permisos
    if (userPayload.role === Role.ADMIN) {
      return true;
    }

    // Buscamos al usuario en la BD para validar sus permisos activos en tiempo real
    const user = await this.userService.findOne(userPayload.sub);
    if (!user) {
      throw new ForbiddenException('Usuario no encontrado.');
    }

    if (!user.isActive) {
      throw new ForbiddenException('Tu cuenta de usuario está desactivada.');
    }

    const permissions = user.customRole?.permissions?.map((p) => p.id) ?? [];
    const hasPermission = permissions.includes(requiredPermission);

    if (!hasPermission) {
      throw new ForbiddenException(
        `No tienes el permiso necesario (${requiredPermission}) para realizar esta acción.`,
      );
    }

    return true;
  }
}
