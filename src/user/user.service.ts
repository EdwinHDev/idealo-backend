import { BadRequestException, Injectable } from '@nestjs/common';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { Repository } from 'typeorm';
import { User } from './entities/user.entity';
import { InjectRepository } from '@nestjs/typeorm';
import { IdentityType, Role } from './types';

@Injectable()
export class UserService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
  ) {}

  async create(createUserDto: CreateUserDto) {
    const [userIdentity, userPhone] = [
      await this.userRepository.findOne({
        where: {
          identity: createUserDto.identity,
        },
      }),
      createUserDto.phone
        ? await this.userRepository.findOne({
            where: {
              phone: createUserDto.phone,
            },
          })
        : null,
    ];

    if (userIdentity) {
      throw new BadRequestException(
        'Ya existe un usuario con el mismo número de cédula',
      );
    }

    if (userPhone) {
      throw new BadRequestException(
        'Ya existe un usuario con el mismo número de teléfono',
      );
    }

    try {
      const user = this.userRepository.create(createUserDto);
      return await this.userRepository.save(user);
    } catch (error) {
      console.log(error);
      throw new BadRequestException('Error al crear el usuario');
    }
  }

  async existAdmin() {
    return await this.userRepository.count({ where: { role: Role.ADMIN } });
  }

  async findAll() {
    return await this.userRepository.find({
      relations: { customRole: { permissions: true } },
      order: { createdAt: 'DESC' },
    });
  }

  async findOne(id: string) {
    const user = await this.userRepository.findOne({
      where: { id },
      relations: {
        customRole: {
          permissions: true,
        },
      },
    });
    if (!user) {
      throw new BadRequestException('Usuario no encontrado');
    }
    return user;
  }

  async findByIdentity(identityType: IdentityType, identity: number) {
    return await this.userRepository.findOne({
      where: { identityType, identity },
    });
  }

  async updateRefreshToken(userId: string, hashedRefreshToken: string | null) {
    await this.userRepository.update(userId, { hashedRefreshToken });
  }

  async update(
    id: string,
    updateUserDto: UpdateUserDto,
    requesterRole?: Role,
  ) {
    let payload = updateUserDto;
    if (requesterRole && requesterRole !== Role.ADMIN) {
      payload = {};
      if (updateUserDto.avatar !== undefined) {
        payload.avatar = updateUserDto.avatar;
      }
      if (updateUserDto.password !== undefined) {
        payload.password = updateUserDto.password;
      }
    }

    const user = await this.userRepository.preload({
      id,
      ...payload,
    });
    if (!user) {
      throw new BadRequestException('Usuario no encontrado');
    }
    return await this.userRepository.save(user);
  }

  async remove(id: string) {
    const user = await this.userRepository.findOne({ where: { id } });
    if (!user) {
      throw new BadRequestException('Usuario no encontrado');
    }
    try {
      return await this.userRepository.delete(id);
    } catch (error: any) {
      if (error?.code === '23503') {
        throw new BadRequestException(
          'No se puede eliminar este usuario porque posee registros vinculados en el sistema (pedidos, inventario, etc.). Te sugerimos desactivarlo.',
        );
      }
      throw error;
    }
  }
}
