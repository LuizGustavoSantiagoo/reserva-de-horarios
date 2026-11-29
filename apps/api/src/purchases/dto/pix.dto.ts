import { ApiProperty } from '@nestjs/swagger';

/** O Pix da compra, para a tela mostrar o QR e o copia e cola. */
export class PixDto {
  @ApiProperty({ format: 'uuid' })
  purchaseId: string;

  @ApiProperty({
    example: 17500,
    description:
      'O valor cobrado: a soma dos preços das reservas, em centavos (RN10)',
  })
  totalCents: number;

  @ApiProperty({
    format: 'date-time',
    description:
      'Validade do Pix no sistema: 15 minutos depois de gerado (RN03)',
  })
  expiresAt: string;

  @ApiProperty({ description: 'Pix copia e cola' })
  pixQrCode: string;

  @ApiProperty({ description: 'Imagem PNG do QR Code, em base64' })
  pixQrCodeBase64: string;
}
