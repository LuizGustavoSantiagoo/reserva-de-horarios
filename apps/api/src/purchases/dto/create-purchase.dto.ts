import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsISO8601,
  IsUUID,
  ValidateBy,
  ValidateNested,
} from 'class-validator';

/** Um horário pedido: a quadra e o início, como a grade devolve. */
export class SlotRefDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('all', { message: 'Informe um id de quadra válido (UUID).' })
  courtId: string;

  @ApiProperty({
    format: 'date-time',
    example: '2026-11-22T11:00:00.000Z',
    description: 'Início do horário em ISO 8601, o mesmo que a grade devolve',
  })
  @IsISO8601(
    { strict: true },
    { message: 'Informe o início do horário em ISO 8601.' },
  )
  startsAt: string;
}

/** O mesmo horário escrito de dois jeitos (`Z` ou `-03:00`) conta como repetido. */
function slotKey(slot: Partial<SlotRefDto> | null): string {
  const instant = Date.parse(slot?.startsAt ?? '');
  return `${slot?.courtId}|${Number.isNaN(instant) ? slot?.startsAt : instant}`;
}

/**
 * Pedido de pré-reserva. Não há preço nem total: o valor vem da agenda (RN10), e
 * esses campos no corpo são recusados com 400 pelo ValidationPipe (campo não declarado).
 */
export class CreatePurchaseDto {
  @ApiProperty({ type: [SlotRefDto], minItems: 1 })
  @IsArray({ message: 'Informe a lista de horários.' })
  @ArrayMinSize(1, { message: 'Escolha pelo menos um horário.' })
  @ValidateBy({
    name: 'uniqueSlots',
    // Quem não é lista já recebe a mensagem do @IsArray.
    validator: {
      validate: (value: unknown) =>
        !Array.isArray(value) ||
        new Set(value.map(slotKey)).size === value.length,
      defaultMessage: () => 'Há horário repetido na lista.',
    },
  })
  @ValidateNested({ each: true })
  @Type(() => SlotRefDto)
  slots: SlotRefDto[];
}
