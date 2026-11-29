import { ApiProperty } from '@nestjs/swagger';
import { SlotRefDto } from './create-purchase.dto.js';

/** Horário pré-reservado, com o preço gravado na reserva. */
export class PurchaseSlotDto extends SlotRefDto {
  @ApiProperty({ example: 8000, description: 'Preço da agenda, em centavos' })
  priceCents: number;
}

/** A compra pré-reservada (`HELD`). */
export class PurchaseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({
    format: 'date-time',
    description: 'Fim da pré-reserva: 3 minutos depois de criada (RN16)',
  })
  holdExpiresAt: string;

  @ApiProperty({
    example: 17500,
    description: 'Soma dos preços das reservas, em centavos (RN10)',
  })
  totalCents: number;

  @ApiProperty({ type: [PurchaseSlotDto] })
  slots: PurchaseSlotDto[];

  @ApiProperty({
    type: [SlotRefDto],
    description: 'Horários pedidos que ficaram de fora por já estarem ocupados',
  })
  excluded: SlotRefDto[];
}
