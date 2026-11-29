import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsUUID, Matches, MaxLength } from 'class-validator';
import { normalizeEmail } from '../../common/normalize-email.js';

const MAX_EMAIL_LENGTH = 254;

/** Tira espaços, parênteses, hífens e um `+55` inicial: sobra o DDD + número. */
function normalizePhone({ value }: { value: unknown }): unknown {
  return typeof value === 'string'
    ? value.replace(/[\s()-]/g, '').replace(/^\+55/, '')
    : value;
}

/**
 * O `:id` de `POST /purchases/:id/checkout`. Validado por DTO (e não pelo
 * `ParseUUIDPipe`) para o 400 sair pelo ValidationPipe global com `fields.id`.
 */
export class PurchaseIdParamDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('all', { message: 'Informe um id de compra válido (UUID).' })
  id: string;
}

/**
 * Contato de quem paga. Não há valor: o total vem das reservas (RN10), e
 * `amount`/`totalCents` no corpo são recusados com 400 (campo não declarado).
 */
export class CheckoutDto {
  @ApiProperty({
    example: 'maria@exemplo.com',
    maxLength: MAX_EMAIL_LENGTH,
    description:
      'Vai como `payer.email` da cobrança. Gravado sem espaços nas pontas e em minúsculas.',
  })
  @Transform(normalizeEmail)
  @IsEmail({}, { message: 'Informe um e-mail válido.' })
  @MaxLength(MAX_EMAIL_LENGTH, {
    message: `O e-mail deve ter no máximo ${MAX_EMAIL_LENGTH} caracteres.`,
  })
  email: string;

  @ApiProperty({
    example: '+55 (11) 98888-7777',
    description:
      'DDD + número (10 ou 11 dígitos). Espaços, parênteses, hífens e um `+55` inicial são aceitos e descartados: só os dígitos são gravados.',
  })
  @Transform(normalizePhone)
  @Matches(/^\d{10,11}$/, {
    message: 'Informe o telefone com DDD (10 ou 11 dígitos).',
  })
  phone: string;
}
