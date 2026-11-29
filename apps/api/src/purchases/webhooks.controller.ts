import { Controller, Headers, HttpCode, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Public } from '../common/auth/public.decorator.js';
import { PaymentsService } from '../payments/payments.service.js';

/**
 * O aviso do Mercado Pago. Mora em purchases/ porque confirmar a compra é daqui e o
 * PurchasesModule já importa o PaymentsModule (evita o ciclo).
 * Sem DTO de corpo nem de query: a assinatura é conferida antes de tudo, e assinatura
 * errada responde 401, nunca 400 do ValidationPipe.
 */
@ApiTags('webhooks')
@Controller('webhooks')
export class WebhooksController {
  constructor(private readonly payments: PaymentsService) {}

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
      'Aviso autêntico recebido, com `data` nulo; de tipo diferente de `payment` (ex.: `merchant_order`), nada é feito',
  })
  @ApiResponse({
    status: 401,
    description:
      '"Aviso de pagamento sem assinatura válida." — `x-signature` ausente ou inválida, segredo errado, `ts` a mais de 5 minutos do relógio ou `data.id` diferente do assinado; o provedor não é consultado e nada muda',
  })
  @ApiResponse({
    status: 500,
    description: 'Erro interno, no formato único de erro',
  })
  receive(
    @Headers('x-signature') xSignature: string | undefined,
    @Headers('x-request-id') xRequestId: string | undefined,
    // `req.query['data.id']`: chave literal com ponto, como o Mercado Pago manda.
    @Query('data.id') dataId: string | undefined,
    @Query('type') type: string | undefined,
  ): null {
    this.payments.verifyWebhook({ xSignature, xRequestId, dataId });

    if (type !== 'payment') return null;

    // Tarefa 4 (#4): consultar o pagamento no provedor e confirmar a compra.
    return null;
  }
}
