import { ApiProperty } from '@nestjs/swagger';
import { ReservationStatus } from '../../../generated/prisma/enums.js';
import { PurchaseSlotDto } from './purchase.dto.js';

/** A situação da compra para a tela de espera: sem e-mail, telefone nem pagamento (RN06). */
export class PurchaseStatusDto {
  @ApiProperty({
    enum: ReservationStatus,
    enumName: 'ReservationStatus',
    example: ReservationStatus.PENDING,
  })
  status: ReservationStatus;

  @ApiProperty({
    example: 16000,
    description: 'Soma dos preços das reservas, em centavos (RN10)',
  })
  totalCents: number;

  @ApiProperty({ type: [PurchaseSlotDto] })
  slots: PurchaseSlotDto[];
}
