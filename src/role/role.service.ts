import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { CustomRole } from './entities/custom-role.entity';
import { Permission } from './entities/permission.entity';
import { CreateRoleDto } from './dto/create-role.dto';
import { UpdateRoleDto } from './dto/update-role.dto';

@Injectable()
export class RoleService {
  constructor(
    @InjectRepository(CustomRole)
    private readonly roleRepository: Repository<CustomRole>,

    @InjectRepository(Permission)
    private readonly permissionRepository: Repository<Permission>,
  ) {}

  async findAll(): Promise<CustomRole[]> {
    return await this.roleRepository.find({
      relations: { permissions: true },
      order: { isSystem: 'DESC', name: 'ASC' },
    });
  }

  async findOne(id: string): Promise<CustomRole> {
    const role = await this.roleRepository.findOne({
      where: { id },
      relations: { permissions: true },
    });
    if (!role) {
      throw new NotFoundException(`El rol con ID ${id} no existe.`);
    }
    return role;
  }

  async findAllPermissions(): Promise<Permission[]> {
    return await this.permissionRepository.find({
      order: { module: 'ASC', name: 'ASC' },
    });
  }

  async create(createRoleDto: CreateRoleDto): Promise<CustomRole> {
    const existing = await this.roleRepository.findOneBy({
      name: createRoleDto.name.trim(),
    });
    if (existing) {
      throw new BadRequestException('Ya existe un rol con este nombre.');
    }

    let permissions: Permission[] = [];
    if (createRoleDto.permissions && createRoleDto.permissions.length > 0) {
      permissions = await this.permissionRepository.findBy({
        id: In(createRoleDto.permissions),
      });

      if (permissions.length !== createRoleDto.permissions.length) {
        throw new BadRequestException(
          'Uno o más permisos especificados no existen.',
        );
      }
    }

    const role = this.roleRepository.create({
      name: createRoleDto.name.trim(),
      description: createRoleDto.description.trim(),
      isSystem: false,
      permissions,
    });

    return await this.roleRepository.save(role);
  }

  async update(id: string, updateRoleDto: UpdateRoleDto): Promise<CustomRole> {
    const role = await this.findOne(id);

    if (updateRoleDto.name && updateRoleDto.name.trim() !== role.name) {
      if (role.isSystem) {
        throw new BadRequestException(
          'El nombre de un rol de sistema no se puede modificar.',
        );
      }
      const existing = await this.roleRepository.findOneBy({
        name: updateRoleDto.name.trim(),
      });
      if (existing) {
        throw new BadRequestException('Ya existe otro rol con este nombre.');
      }
      role.name = updateRoleDto.name.trim();
    }

    if (updateRoleDto.description) {
      role.description = updateRoleDto.description.trim();
    }

    if (updateRoleDto.permissions !== undefined) {
      let permissions: Permission[] = [];
      if (updateRoleDto.permissions.length > 0) {
        permissions = await this.permissionRepository.findBy({
          id: In(updateRoleDto.permissions),
        });
        if (permissions.length !== updateRoleDto.permissions.length) {
          throw new BadRequestException(
            'Uno o más permisos especificados no existen.',
          );
        }
      }
      role.permissions = permissions;
    }

    return await this.roleRepository.save(role);
  }

  async remove(id: string): Promise<{ message: string }> {
    const role = await this.findOne(id);

    if (role.isSystem) {
      throw new BadRequestException('No se pueden eliminar roles de sistema.');
    }

    await this.roleRepository.remove(role);
    return { message: 'Rol eliminado correctamente.' };
  }
}
