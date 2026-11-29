import { Body, Controller, Post } from '@nestjs/common';
import {
  ApiExtraModels,
  ApiOperation,
  ApiResponse,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger';
import { Public } from '../common/auth/public.decorator.js';
import { CreatePurchaseDto } from './dto/create-purchase.dto.js';
import { PurchaseDto } from './dto/purchase.dto.js';
import { PurchasesService } from './purchases.service.js';

@ApiTags('purchases')
@ApiExtraModels(PurchaseDto)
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
}
