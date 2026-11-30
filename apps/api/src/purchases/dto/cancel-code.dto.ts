import { ApiProperty } from '@nestjs/swagger';

/** O código de cancelamento (RN07), entregue uma única vez. */
export class CancelCodeDto {
  @ApiProperty({
    example: 'ABCDE-FGHJK-LMNPQ-RSTUV-WXYZ2-34567',
    description:
      '30 caracteres em 6 grupos de 5. Não é mostrado de novo: a cópia guardada é apagada nesta resposta',
  })
  cancelCode: string;
}
