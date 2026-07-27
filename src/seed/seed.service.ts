import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CreateAdminUserDto } from '../user/dto/create-admin-user.dto';
import { IdentityType, Role } from '../user/types';
import { UserService } from '../user/user.service';
import { Permission } from '../role/entities/permission.entity';
import { CustomRole } from '../role/entities/custom-role.entity';
import { User } from '../user/entities/user.entity';

@Injectable()
export class SeedService {
  constructor(
    private readonly userService: UserService,
    @InjectRepository(Permission)
    private readonly permissionRepository: Repository<Permission>,
    @InjectRepository(CustomRole)
    private readonly roleRepository: Repository<CustomRole>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
  ) {}

  async createAdminUser() {
    // 1. Seed Permissions
    const permissionsData = [
      {
        id: 'users:read',
        name: 'Ver usuarios',
        description: 'Permite listar y consultar el detalle de usuarios',
        module: 'Usuarios',
      },
      {
        id: 'users:create',
        name: 'Crear usuarios',
        description: 'Permite agregar nuevos usuarios al sistema',
        module: 'Usuarios',
      },
      {
        id: 'users:write',
        name: 'Editar usuarios',
        description: 'Permite modificar datos de usuarios existentes',
        module: 'Usuarios',
      },
      {
        id: 'users:delete',
        name: 'Eliminar usuarios',
        description: 'Permite remover usuarios del sistema',
        module: 'Usuarios',
      },

      {
        id: 'categories:read',
        name: 'Ver categorías',
        description: 'Permite listar y ver fichas de categorías',
        module: 'Categorías',
      },
      {
        id: 'categories:create',
        name: 'Crear categorías',
        description: 'Permite registrar nuevas categorías',
        module: 'Categorías',
      },
      {
        id: 'categories:write',
        name: 'Editar categorías',
        description:
          'Permite modificar nombres, descripciones y fotos de categorías',
        module: 'Categorías',
      },
      {
        id: 'categories:delete',
        name: 'Eliminar categorías',
        description: 'Permite remover categorías inactivas',
        module: 'Categorías',
      },

      {
        id: 'articles:read',
        name: 'Ver artículos',
        description: 'Permite ver catálogo de artículos e insumos',
        module: 'Artículos',
      },
      {
        id: 'articles:create',
        name: 'Crear artículos',
        description: 'Permite registrar nuevos artículos e inventario inicial',
        module: 'Artículos',
      },
      {
        id: 'articles:write',
        name: 'Editar artículos',
        description:
          'Permite modificar precios, descripciones y datos técnicos de artículos',
        module: 'Artículos',
      },
      {
        id: 'articles:delete',
        name: 'Eliminar artículos',
        description: 'Permite remover artículos del catálogo',
        module: 'Artículos',
      },

      {
        id: 'raw_materials:read',
        name: 'Ver materia prima',
        description:
          'Permite consultar el catálogo y existencias de materias primas',
        module: 'Materia Prima',
      },
      {
        id: 'raw_materials:create',
        name: 'Crear materia prima',
        description: 'Permite agregar nuevos insumos o materias primas',
        module: 'Materia Prima',
      },
      {
        id: 'raw_materials:write',
        name: 'Editar materia prima',
        description:
          'Permite modificar nombres, especificaciones y stock de materias primas',
        module: 'Materia Prima',
      },
      {
        id: 'raw_materials:delete',
        name: 'Eliminar materia prima',
        description: 'Permite eliminar materias primas del catálogo',
        module: 'Materia Prima',
      },

      {
        id: 'orders:read',
        name: 'Ver pedidos',
        description: 'Permite listar pedidos e imprimir notas de venta',
        module: 'Pedidos',
      },
      {
        id: 'orders:create',
        name: 'Crear pedidos',
        description: 'Permite registrar nuevos pedidos de clientes',
        module: 'Pedidos',
      },
      {
        id: 'orders:write',
        name: 'Editar pedidos',
        description: 'Permite modificar estados de pedidos y montos',
        module: 'Pedidos',
      },
      {
        id: 'orders:delete',
        name: 'Anular pedidos',
        description: 'Permite cancelar o anular pedidos vigentes',
        module: 'Pedidos',
      },
      {
        id: 'customers:read',
        name: 'Ver clientes',
        description: 'Permite buscar, listar y consultar clientes',
        module: 'Clientes',
      },
      {
        id: 'customers:create',
        name: 'Crear clientes',
        description: 'Permite registrar nuevos clientes',
        module: 'Clientes',
      },
      {
        id: 'customers:write',
        name: 'Editar clientes',
        description: 'Permite modificar datos de clientes',
        module: 'Clientes',
      },
      {
        id: 'customers:delete',
        name: 'Eliminar clientes',
        description: 'Permite remover clientes del registro',
        module: 'Clientes',
      },

      {
        id: 'inventory:read',
        name: 'Ver inventario',
        description: 'Permite consultar existencias, almacenes y kardex',
        module: 'Inventario',
      },
      {
        id: 'inventory:write',
        name: 'Ajustar inventario',
        description: 'Permite realizar entradas/salidas manuales de stock',
        module: 'Inventario',
      },

      {
        id: 'consumo:read',
        name: 'Ver consumo interno',
        description:
          'Permite consultar el historial de consumos internos y mermas',
        module: 'Consumo Interno',
      },
      {
        id: 'consumo:create',
        name: 'Registrar consumo interno',
        description:
          'Permite dar de baja productos o materias primas por mermas, calidad o uso interno',
        module: 'Consumo Interno',
      },

      {
        id: 'settings:read',
        name: 'Ver configuración',
        description: 'Permite consultar parámetros del sistema',
        module: 'Configuración',
      },
      {
        id: 'settings:write',
        name: 'Modificar configuración',
        description: 'Permite editar datos de empresa e integraciones',
        module: 'Configuración',
      },
    ];

    const seededPermissions: Permission[] = [];
    for (const p of permissionsData) {
      let permission = await this.permissionRepository.findOneBy({ id: p.id });
      if (!permission) {
        permission = this.permissionRepository.create(p);
      } else {
        permission.name = p.name;
        permission.description = p.description;
        permission.module = p.module;
      }
      seededPermissions.push(await this.permissionRepository.save(permission));
    }

    // 2. Seed "Administrador" custom role
    let adminRole = await this.roleRepository.findOne({
      where: { name: 'Administrador' },
      relations: { permissions: true },
    });

    if (!adminRole) {
      adminRole = this.roleRepository.create({
        name: 'Administrador',
        description:
          'Acceso total e ilimitado a todos los módulos y configuraciones del sistema.',
        isSystem: true,
        permissions: seededPermissions,
      });
      adminRole = await this.roleRepository.save(adminRole);
    } else {
      adminRole.permissions = seededPermissions;
      adminRole.isSystem = true;
      adminRole = await this.roleRepository.save(adminRole);
    }

    // 3. Seed other roles for better UX (if not exists)
    const extraRoles = [
      {
        name: 'Editor de Catálogo',
        description:
          'Responsable de la carga de artículos y categorías de catálogo. Sin acceso a pedidos.',
        isSystem: false,
        permissionIds: [
          'categories:read',
          'categories:create',
          'categories:write',
          'categories:delete',
          'articles:read',
          'articles:create',
          'articles:write',
          'articles:delete',
          'raw_materials:read',
          'raw_materials:create',
          'raw_materials:write',
          'raw_materials:delete',
        ],
      },
      {
        name: 'Vendedor / Operario',
        description:
          'Atención al cliente, emisión de pedidos de venta y consulta de stock.',
        isSystem: false,
        permissionIds: [
          'categories:read',
          'articles:read',
          'raw_materials:read',
          'orders:read',
          'orders:create',
          'orders:write',
          'inventory:read',
          'consumo:read',
          'customers:read',
          'customers:create',
          'customers:write',
        ],
      },
      {
        name: 'Encargado de Inventario',
        description:
          'Control de stock, movimientos de almacén y ajustes manuales.',
        isSystem: false,
        permissionIds: [
          'articles:read',
          'raw_materials:read',
          'raw_materials:create',
          'raw_materials:write',
          'raw_materials:delete',
          'inventory:read',
          'inventory:write',
          'consumo:read',
          'consumo:create',
        ],
      },
    ];

    for (const r of extraRoles) {
      let roleObj = await this.roleRepository.findOne({
        where: { name: r.name },
        relations: { permissions: true },
      });
      const rolePermissions = seededPermissions.filter((p) =>
        r.permissionIds.includes(p.id),
      );
      if (!roleObj) {
        roleObj = this.roleRepository.create({
          name: r.name,
          description: r.description,
          isSystem: r.isSystem,
          permissions: rolePermissions,
        });
      } else {
        roleObj.permissions = rolePermissions;
        roleObj.description = r.description;
      }
      await this.roleRepository.save(roleObj);
    }

    // 4. Seed Admin User
    const adminExist = await this.userService.existAdmin();
    if (adminExist) {
      // Update existing admin's roleId to the Administrador custom role
      const adminUsers = await this.userRepository.find({
        where: { role: Role.ADMIN },
      });
      for (const u of adminUsers) {
        if (!u.roleId) {
          u.roleId = adminRole.id;
          await this.userRepository.save(u);
        }
      }
      return {
        message:
          'El usuario admin ya existía, pero se ha sincronizado su rol y permisos de sistema.',
      };
    }

    const user: CreateAdminUserDto = {
      firstName: 'Administrador',
      lastName: 'Idealo',
      identity: 21235064,
      identityType: IdentityType.V,
      password: '123456789*',
      role: Role.ADMIN,
      roleId: adminRole.id,
    };

    try {
      await this.userService.create(user);
      return { message: 'Usuario admin y roles creados exitosamente' };
    } catch (error) {
      console.log(error);
      throw new BadRequestException('Error al crear el usuario admin');
    }
  }
}
