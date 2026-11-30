import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiExtraModels,
  ApiOperation,
  ApiResponse,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger';
import { SkipThrottle, ThrottlerGuard } from '@nestjs/throttler';
import type { Response } from 'express';
import { Public } from '../common/auth/public.decorator.js';
import { CancelCodeDto } from './dto/cancel-code.dto.js';
import { CheckoutDto, PurchaseIdParamDto } from './dto/checkout.dto.js';
import { CreatePurchaseDto } from './dto/create-purchase.dto.js';
import { PixDto } from './dto/pix.dto.js';
import { PurchaseDto } from './dto/purchase.dto.js';
import { PurchaseCheckDto } from './dto/purchase-check.dto.js';
import { PurchaseStatusDto } from './dto/purchase-status.dto.js';
import { PurchasesService } from './purchases.service.js';

@ApiTags('purchases')
@ApiExtraModels(
  PurchaseDto,
  PixDto,
  PurchaseStatusDto,
  CancelCodeDto,
  PurchaseCheckDto,
)
@Controller('purchases')
export class PurchasesController {
  constructor(private readonly purchases: PurchasesService) {}

  @Public()
  @Post()
  @ApiOperation({
    summary:
      'Pré-reserva horários por 3 minutos (rota pública); o valor vem da agenda, nunca do corpo',
  })
  @ApiResponse({
    status: 201,
    description:
      'A compra `HELD` com os horários, os preços da agenda, o total e o prazo, dentro do envelope `data`',
    schema: {
      type: 'object',
      properties: { data: { $ref: getSchemaPath(PurchaseDto) } },
    },
  })
  @ApiResponse({
    status: 400,
    description:
      'Sem `slots`, lista vazia, horário repetido, `courtId` que não é UUID, `startsAt` que não é ISO 8601 ou campo não declarado (ex.: `totalCents`), com cada campo que falhou em `fields`',
  })
  @ApiResponse({
    status: 404,
    description:
      '"quadra não encontrada" — um dos horários aponta para quadra inexistente; nenhuma compra é gravada',
  })
  @ApiResponse({
    status: 409,
    description:
      '"O horário <data e hora> da quadra <nome> não pode ser reservado." — horário bloqueado, já iniciado, de quadra inativa ou fora da agenda; recusa o pedido inteiro, nem os outros horários são gravados. Ou "Alguém está reservando estes horários agora. Eles podem voltar em instantes." — todos os horários pedidos estão ocupados',
  })
  @ApiResponse({
    status: 500,
    description: 'Erro interno, no formato único de erro',
  })
  create(@Body() body: CreatePurchaseDto): Promise<PurchaseDto> {
    return this.purchases.create(body.slots);
  }

  @Public()
  @Post(':id/checkout')
  @ApiOperation({
    summary:
      'Gera o Pix da compra pré-reservada (rota pública); o valor é o total gravado, nunca o do corpo',
  })
  @ApiResponse({
    status: 201,
    description:
      'O Pix (copia e cola e QR em base64), o total e a validade de 15 minutos, dentro do envelope `data`; a compra e as reservas passam a `PENDING`',
    schema: {
      type: 'object',
      properties: { data: { $ref: getSchemaPath(PixDto) } },
    },
  })
  @ApiResponse({
    status: 200,
    description:
      'Reenvio de compra que já está `PENDING`: o mesmo Pix já gerado, sem nova cobrança no gateway e sem mudar nada (o e-mail e o telefone do corpo são ignorados)',
    schema: {
      type: 'object',
      properties: { data: { $ref: getSchemaPath(PixDto) } },
    },
  })
  @ApiResponse({
    status: 400,
    description:
      '`id` que não é UUID, e-mail ou telefone em branco ou inválido, ou campo não declarado (ex.: `amount`, `totalCents`), com cada campo que falhou em `fields`; nada é gravado e o gateway não é chamado',
  })
  @ApiResponse({
    status: 404,
    description: '"compra não encontrada"; o gateway não é chamado',
  })
  @ApiResponse({
    status: 409,
    description:
      '"O prazo da pré-reserva acabou. Escolha os horários de novo." — os 3 minutos venceram (mesmo antes de o cron marcar a expiração), a compra está `EXPIRED` ou `CANCELLED`, ou venceu enquanto o gateway gerava o Pix; a compra não passa a `PENDING`',
  })
  @ApiResponse({
    status: 502,
    description:
      '"Não foi possível gerar o Pix agora. Tente de novo." — o gateway falhou ou não respondeu; a compra continua `HELD` e a nova tentativa reaproveita a mesma chave de idempotência e o contato da primeira',
  })
  @ApiResponse({
    status: 500,
    description: 'Erro interno, no formato único de erro',
  })
  async checkout(
    @Param() params: PurchaseIdParamDto,
    @Body() body: CheckoutDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<PixDto> {
    const { pix, created } = await this.purchases.checkout(params.id, body);
    // 201 quando o Pix nasce agora; 200 no reenvio (CA11). O envelope segue com o interceptor.
    res.status(created ? HttpStatus.CREATED : HttpStatus.OK);
    return pix;
  }

  @Public()
  @Get(':id')
  @ApiOperation({
    summary:
      'Situação da compra para a tela de espera (rota pública); só lê, não muda nada',
  })
  @ApiResponse({
    status: 200,
    description:
      'O status, o total e os horários da compra, dentro do envelope `data`; sem e-mail, telefone nem dados do pagamento (RN06)',
    schema: {
      type: 'object',
      properties: { data: { $ref: getSchemaPath(PurchaseStatusDto) } },
    },
  })
  @ApiResponse({
    status: 400,
    description: '`id` que não é UUID, apontado em `fields`',
  })
  @ApiResponse({ status: 404, description: '"compra não encontrada"' })
  @ApiResponse({
    status: 500,
    description: 'Erro interno, no formato único de erro',
  })
  getStatus(@Param() params: PurchaseIdParamDto): Promise<PurchaseStatusDto> {
    return this.purchases.getStatus(params.id);
  }

  @Public()
  @Post(':id/cancel-code')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary:
      'Entrega o código de cancelamento da compra confirmada uma única vez (rota pública)',
  })
  @ApiResponse({
    status: 200,
    description:
      'O código, dentro do envelope `data`, com `Cache-Control: no-store`; a cópia guardada é apagada na mesma operação, e entre pedidos simultâneos só um recebe o código',
    schema: {
      type: 'object',
      properties: { data: { $ref: getSchemaPath(CancelCodeDto) } },
    },
  })
  @ApiResponse({
    status: 400,
    description: '`id` que não é UUID, apontado em `fields`',
  })
  @ApiResponse({ status: 404, description: '"compra não encontrada"' })
  @ApiResponse({
    status: 409,
    description:
      '"Esta compra ainda não foi confirmada." — a compra não está `CONFIRMED`',
  })
  @ApiResponse({
    status: 410,
    description:
      '"O código de cancelamento já foi entregue." — a cópia já foi apagada por uma entrega anterior',
  })
  @ApiResponse({
    status: 500,
    description: 'Erro interno, no formato único de erro',
  })
  deliverCancelCode(
    @Param() params: PurchaseIdParamDto,
  ): Promise<CancelCodeDto> {
    return this.purchases.deliverCancelCode(params.id);
  }

  @Public()
  @UseGuards(ThrottlerGuard)
  @SkipThrottle({ login: true })
  @Post(':id/confirm')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary:
      'Conferir pagamento (rota pública): a API consulta o provedor pela cobrança gravada; nada que o cliente envie afirma pagamento (RN02)',
  })
  @ApiResponse({
    status: 200,
    description:
      'A situação da compra, dentro do envelope `data`, com `Cache-Control: no-store`. Se esta conferência confirmou a compra, vem `CONFIRMED` com o `cancelCode`, e a cópia guardada é apagada; se o provedor ainda não identificou o pagamento, vem `PENDING` sem código; compra já `CONFIRMED` (ex.: pelo aviso) vem sem código e sem consultar o provedor, e o código sai pelo `cancel-code`',
    schema: {
      type: 'object',
      properties: { data: { $ref: getSchemaPath(PurchaseCheckDto) } },
    },
  })
  @ApiResponse({
    status: 400,
    description: '`id` que não é UUID, apontado em `fields`',
  })
  @ApiResponse({ status: 404, description: '"compra não encontrada"' })
  @ApiResponse({
    status: 409,
    description:
      '"Esta compra não está aguardando pagamento." — a compra está `HELD`, `EXPIRED` ou `CANCELLED`; o provedor não é consultado',
  })
  @ApiResponse({
    status: 502,
    description:
      '"Não foi possível conferir o pagamento agora. Tente de novo." — o provedor falhou ou não respondeu; nada muda',
  })
  @ApiResponse({
    status: 429,
    description:
      '"Muitas tentativas. Aguarde um minuto e tente de novo." — a 6ª conferência da mesma origem em 1 minuto; o provedor não é consultado',
  })
  @ApiResponse({
    status: 500,
    description: 'Erro interno, no formato único de erro',
  })
  confirmByCheck(
    @Param() params: PurchaseIdParamDto,
  ): Promise<PurchaseCheckDto> {
    return this.purchases.confirmByCheck(params.id);
  }
}
