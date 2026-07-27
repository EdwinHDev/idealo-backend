import { registerDecorator, ValidationOptions } from 'class-validator';

/**
 * Valida que el número de teléfono sea válido, soportando tanto números venezolanos
 * (locales de 10 dígitos o con código internacional 58 de 12 dígitos) como números extranjeros.
 *
 * Reglas de validación:
 * 1. El valor debe ser un número entero positivo.
 * 2. Si es venezolano:
 *    - Formato local (10 dígitos): ej. 4121234567. Debe iniciar con un prefijo válido:
 *      móviles (412, 414, 416, 422, 424, 426), fijos (2XX) o especiales (800, 900).
 *    - Formato internacional (12 dígitos): ej. 584121234567. Debe comenzar con 58 seguido de un prefijo válido.
 * 3. Si es extranjero:
 *    - Debe comenzar con un código de país distinto de 58.
 *    - La longitud total debe estar entre 8 y 15 dígitos (estándar internacional E.164).
 */
export function IsValidPhone(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isValidPhone',
      target: (object as { constructor: new (...args: unknown[]) => unknown })
        .constructor,
      propertyName,
      options: {
        message:
          'El número de teléfono no es válido. Debe ser un número venezolano válido (local de 10 dígitos o con código 58) o un número extranjero válido (entre 8 y 15 dígitos).',
        ...validationOptions,
      },
      validator: {
        validate(value: unknown): boolean {
          if (value === null || value === undefined) return true;

          const num = Number(value);
          if (!Number.isFinite(num) || !Number.isInteger(num) || num <= 0) {
            return false;
          }

          const str = num.toString();
          const length = str.length;

          // Prefijos venezolanos válidos (móviles y especiales)
          const veMobilePrefixes = new Set([
            '412',
            '414',
            '416',
            '422',
            '424',
            '426',
            '800',
            '900',
          ]);

          const isValidVePrefix = (prefix3: string): boolean => {
            if (veMobilePrefixes.has(prefix3)) return true;
            // Prefijo fijo (2XX)
            const firstDigit = prefix3[0];
            if (firstDigit === '2') return true;
            return false;
          };

          // 1. Caso Venezolano Local: 10 dígitos (ej: 4121234567)
          if (length === 10) {
            const prefix = str.substring(0, 3);
            return isValidVePrefix(prefix);
          }

          // 2. Caso Venezolano Internacional: 12 dígitos y empieza con 58 (ej: 584121234567)
          if (length === 12 && str.startsWith('58')) {
            const prefix = str.substring(2, 5);
            return isValidVePrefix(prefix);
          }

          // 3. Caso Extranjero: Longitud general E.164 (entre 8 y 15 dígitos)
          // No debe empezar con 58 si es extranjero (para evitar pasar un número VE mal estructurado)
          if (length >= 8 && length <= 15) {
            if (str.startsWith('58')) {
              // Si empieza con 58 pero no tiene 12 dígitos, o falló la validación VE previa, es inválido.
              return false;
            }
            return true;
          }

          return false;
        },
      },
    });
  };
}
