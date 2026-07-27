import { applyDecorators, SetMetadata, UseGuards } from '@nestjs/common';
import { Role } from '../../user/types';
import { AuthGuard } from '../guards/auth.guard';
import { RolesGuard } from '../guards/roles.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { PERMISSION_KEY } from './permission.decorator';

export function AuthPermission(permission: string, ...roles: Role[]) {
  return applyDecorators(
    SetMetadata('roles', roles),
    SetMetadata(PERMISSION_KEY, permission),
    UseGuards(AuthGuard, RolesGuard, PermissionsGuard),
  );
}
