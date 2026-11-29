import { ApiPropertyOptional } from '@nestjs/swagger';
import { PurchaseStatusDto } from './purchase-status.dto.js';

/** A resposta do Conferir pagamento: a situação da compra e, se esta conferência a confirmou, o código. */
export class PurchaseCheckDto extends PurchaseStatusDto {
  @ApiPropertyOptional({
    example: 'ABCDE-FGHJK-LMNPQ-RSTUV-WXYZ2-34567',
    description:
      'Só quando esta conferência confirmou a compra. Não é mostrado de novo: a cópia guardada é apagada nesta resposta',
  })
  cancelCode?: string;
}
