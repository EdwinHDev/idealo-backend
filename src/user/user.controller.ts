import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  ParseUUIDPipe,
  UnauthorizedException,
} from '@nestjs/common';
import { UserService } from './user.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { Auth } from '../auth/decorators/auth.decorator';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { Role } from './types';

@Controller('users')
export class UserController {
  constructor(private readonly userService: UserService) { }

  @Auth(Role.ADMIN)
  @Post()
  create(@Body() createUserDto: CreateUserDto) {
    return this.userService.create(createUserDto);
  }

  @Auth(Role.ADMIN)
  @Get()
  findAll() {
    return this.userService.findAll();
  }

  @Auth()
  @Get(':id')
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @GetUser('sub') requesterId: string,
    @GetUser('role') requesterRole: Role,
  ) {
    if (requesterRole !== Role.ADMIN && requesterId !== id) {
      throw new UnauthorizedException(
        'No tienes permisos para ver este usuario.',
      );
    }
    return this.userService.findOne(id);
  }

  @Auth()
  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateUserDto: UpdateUserDto,
    @GetUser('sub') requesterId: string,
    @GetUser('role') requesterRole: Role,
  ) {
    if (requesterRole !== Role.ADMIN && requesterId !== id) {
      throw new UnauthorizedException(
        'No tienes permisos para modificar este usuario.',
      );
    }
    return this.userService.update(id, updateUserDto, requesterRole);
  }

  @Auth(Role.ADMIN)
  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.userService.remove(id);
  }
}
