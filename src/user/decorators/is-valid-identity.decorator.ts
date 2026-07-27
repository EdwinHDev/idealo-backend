import {
  registerDecorator,
  ValidationArguments,
  ValidationOptions,
} from 'class-validator';
import { IdentityType } from '../types';

/**
 * Valida que el número de cédula sea válido según el tipo de identidad
 * venezolana (V) o extranjera (E), conforme al sistema del SAIME.
 *
 * Reglas:
 *  - Debe ser un número entero positivo.
 *  - V (venezolana): entre 1 y 99.999.999 (máximo 8 dígitos).
 *  - E (extranjero residente): entre 1 y 99.999.999 (máximo 8 dígitos).
 *
 * No existe dígito verificador público para cédulas venezolanas; la
 * validación se basa únicamente en rango y formato numérico.
 *
 * @param identityTypeProperty nombre de la propiedad del DTO que contiene el IdentityType
 * @param validationOptions opciones estándar de class-validator
 *
 * @example
 * class CreateUserDto {
 *   identityType: IdentityType;
 *
 *   @IsValidVenezuelanIdentity('identityType')
 *   identity: number;
 * }
 */
export function IsValidVenezuelanIdentity(
  identityTypeProperty: string,
  validationOptions?: ValidationOptions,
) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isValidVenezuelanIdentity',
      target: (object as { constructor: new (...args: unknown[]) => unknown })
        .constructor,
      propertyName,
      constraints: [identityTypeProperty],
      options: {
        message: () => {
          return `El número de cédula es inválido.`;
        },
        ...validationOptions,
      },
      validator: {
        validate(value: unknown, args: ValidationArguments): boolean {
          const key = args.constraints[0] as string;
          const obj = args.object as Record<string, unknown>;
          const identityType = obj[key] as IdentityType;

          // El valor debe ser un número entero positivo
          const num = Number(value);
          if (!Number.isFinite(num) || !Number.isInteger(num) || num < 1) {
            return false;
          }

          // Rango máximo según SAIME: 8 dígitos → 99.999.999
          const MAX_IDENTITY = 99_999_999;

          if (
            identityType === IdentityType.V ||
            identityType === IdentityType.E
          ) {
            return num <= MAX_IDENTITY;
          }

          // Si por alguna razón no hay tipo definido, rechazar
          return false;
        },
      },
    });
  };
}
