import { Injectable, UnauthorizedException } from '@nestjs/common';
import { UserService } from '../user/user.service';
import { JwtService } from '@nestjs/jwt';
import { IdentityType, Role } from '../user/types';
import { User } from '../user/entities/user.entity';
import { envs } from '../config';
import * as bcrypt from 'bcrypt';

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UserService,
    private readonly jwtService: JwtService,
  ) {}

  async signIn(
    identityType: IdentityType,
    identity: number,
    pass: string,
    origin: 'WEB' | 'APP' = 'WEB',
  ): Promise<{ access_token: string; refresh_token: string }> {
    const user = await this.usersService.findByIdentity(identityType, identity);
    if (!user) {
      throw new UnauthorizedException('Credenciales incorrectas');
    }

    if (!user.isActive) {
      throw new UnauthorizedException(
        'El acceso de este usuario ha sido suspendido',
      );
    }

    const isMatch = await bcrypt.compare(pass, user.password);
    if (!isMatch) {
      throw new UnauthorizedException('Credenciales incorrectas');
    }

    if (origin === 'APP' && user.role !== Role.SELLER) {
      throw new UnauthorizedException(
        'Tu usuario no cuenta con el rol de Vendedor (SELLER) necesario para ingresar a la aplicación móvil.',
      );
    }

    const tokens = await this.generateTokens(user);
    await this.updateUserRefreshToken(user.id, tokens.refresh_token);

    return tokens;
  }

  async refreshTokens(
    refreshToken: string,
  ): Promise<{ access_token: string; refresh_token: string }> {
    try {
      const payload = await this.jwtService.verifyAsync<{ sub: string }>(
        refreshToken,
        {
          secret: envs.jwtRefreshSecret,
        },
      );

      const user = await this.usersService.findOne(payload.sub);
      if (!user || !user.hashedRefreshToken || !user.isActive) {
        throw new UnauthorizedException('Acceso denegado');
      }

      const isMatch = await bcrypt.compare(
        refreshToken,
        user.hashedRefreshToken,
      );
      if (!isMatch) {
        throw new UnauthorizedException('Acceso denegado');
      }

      const tokens = await this.generateTokens(user);
      await this.updateUserRefreshToken(user.id, tokens.refresh_token);

      return tokens;
    } catch {
      throw new UnauthorizedException('Token de refresco inválido o expirado');
    }
  }

  async logout(userId: string): Promise<void> {
    await this.updateUserRefreshToken(userId, null);
  }

  async getProfile(userId: string) {
    const user = await this.usersService.findOne(userId);
    const profile = { ...user } as Partial<User>;
    delete profile.password;
    delete profile.hashedRefreshToken;
    return profile;
  }

  private async generateTokens(user: User) {
    const payload = {
      sub: user.id,
      role: user.role,
      firstName: user.firstName,
      lastName: user.lastName,
    };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(payload, {
        secret: envs.jwtSecret,
        expiresIn: '15m',
      }),
      this.jwtService.signAsync(payload, {
        secret: envs.jwtRefreshSecret,
        expiresIn: '7d',
      }),
    ]);

    return {
      access_token: accessToken,
      refresh_token: refreshToken,
    };
  }

  private async updateUserRefreshToken(
    userId: string,
    refreshToken: string | null,
  ) {
    if (refreshToken) {
      const hashed = await bcrypt.hash(refreshToken, 10);
      await this.usersService.updateRefreshToken(userId, hashed);
    } else {
      await this.usersService.updateRefreshToken(userId, null);
    }
  }
}
