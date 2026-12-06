import {
  Body,
  Controller,
  Headers,
  HttpCode,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Public } from '../common/auth/public.decorator.js';
import { PurchasesService } from './purchases.service.js';

/**
 * O aviso do Mercado Pago. Mora em purchases/ porque confirmar a compra é daqui e o
 * PurchasesModule já importa o PaymentsModule (evita o ciclo).
 * Sem DTO de corpo nem de query: a assinatura é conferida antes de tudo, e assinatura
 * errada responde 401, nunca 400 do ValidationPipe. A sequência toda é do service.
 */
@ApiTags('webhooks')
@Controller('webhooks')
export class WebhooksController {
  constructor(private readonly purchases: PurchasesService) {}

  @Public()
  @Post('mercadopago')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Aviso de pagamento do Mercado Pago (rota pública), conferido pela assinatura `x-signature`',
  })
  @ApiResponse({
    status: 200,
    description:
      'Aviso autêntico recebido, com `data` nulo. Se a consulta ao provedor diz pagamento aprovado da compra, ela é confirmada; qualquer outra resposta, cobrança desconhecida ou tipo diferente de `order` (ex.: `payment`, `merchant_order`) não muda a compra',
  })
  @ApiResponse({
    status: 401,
    description:
      '"Aviso de pagamento sem assinatura válida." — `x-signature` ausente ou inválida, segredo errado, `ts` a mais de 5 minutos do relógio ou `data.id` diferente do assinado; o provedor não é consultado e nada muda',
  })
  @ApiResponse({
    status: 502,
    description:
      'O provedor falhou ao ser consultado: nada muda nem é registrado, e o Mercado Pago reenvia o aviso depois',
  })
  @ApiResponse({
    status: 500,
    description: 'Erro interno, no formato único de erro',
  })
  async receive(
    @Headers('x-signature') xSignature: string | undefined,
    @Headers('x-request-id') xRequestId: string | undefined,
    // `req.query['data.id']`: chave literal com ponto, como o Mercado Pago manda.
    @Query('data.id') dataId: string | undefined,
    @Query('type') type: string | undefined,
    // Objeto livre, sem classe: o ValidationPipe global não o valida (nunca 400).
    @Body() body: Record<string, unknown>,
  ): Promise<null> {
    await this.purchases.processPaymentNotice({
      xSignature,
      xRequestId,
      dataId,
      type,
      body,
    });
    return null;
  }
}
