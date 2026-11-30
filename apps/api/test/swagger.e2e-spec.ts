import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { setupSwagger } from '../src/common/swagger.js';

interface Operation {
  security?: Record<string, string[]>[];
  responses?: Record<string, unknown>;
}

interface OpenApiDocument {
  security?: unknown;
  paths: Record<string, Record<string, Operation>>;
  components?: {
    securitySchemes?: Record<string, unknown>;
    schemas?: Record<string, { properties?: Record<string, unknown> }>;
  };
}

// O main.ts monta o Swagger com o mesmo setupSwagger que este teste chama.
describe('/docs-json (e2e)', () => {
  let app: INestApplication<App>;
  let document: OpenApiDocument;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    setupSwagger(app);
    await app.init();

    // O documento do Swagger é público: abre sem token.
    const response = await request(app.getHttpServer())
      .get('/docs-json')
      .expect(200);
    document = response.body as OpenApiDocument;
  });

  afterAll(async () => {
    await app?.close();
  });

  it('declara o esquema de segurança Bearer (JWT)', () => {
    expect(document.components?.securitySchemes).toEqual({
      bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    });
    // Sem segurança global: só as rotas que pedem o Bearer o exigem.
    expect(document.security).toBeUndefined();
  });

  it('GET /users/me exige o Bearer', () => {
    expect(document.paths['/users/me']?.get?.security).toEqual([
      { bearer: [] },
    ]);
  });

  it('POST /users exige o Bearer e documenta 201, 400, 401, 403 e 409', () => {
    const operation = document.paths['/users']?.post;

    expect(operation?.security).toEqual([{ bearer: [] }]);
    expect(Object.keys(operation?.responses ?? {})).toEqual(
      expect.arrayContaining(['201', '400', '401', '403', '409']),
    );
  });

  it('GET /users exige o Bearer e documenta 200, 401 e 403', () => {
    const operation = document.paths['/users']?.get;

    expect(operation?.security).toEqual([{ bearer: [] }]);
    expect(Object.keys(operation?.responses ?? {})).toEqual(
      expect.arrayContaining(['200', '401', '403']),
    );
  });

  it('GET /users/{id} exige o Bearer e documenta 200, 400, 401, 403 e 404', () => {
    const operation = document.paths['/users/{id}']?.get;

    expect(operation?.security).toEqual([{ bearer: [] }]);
    expect(Object.keys(operation?.responses ?? {})).toEqual(
      expect.arrayContaining(['200', '400', '401', '403', '404']),
    );
  });

  it('GET /arena exige o Bearer e documenta 200, 401 e 404', () => {
    const operation = document.paths['/arena']?.get;

    expect(operation?.security).toEqual([{ bearer: [] }]);
    expect(Object.keys(operation?.responses ?? {})).toEqual(
      expect.arrayContaining(['200', '401', '404']),
    );
    expect(JSON.stringify(operation?.responses?.['200'])).toContain(
      '#/components/schemas/ArenaDto',
    );
    expect(
      Object.keys(document.components?.schemas?.ArenaDto?.properties ?? {}),
    ).toEqual(['id', 'name', 'address', 'courts']);
    expect(
      Object.keys(
        document.components?.schemas?.ArenaCourtDto?.properties ?? {},
      ),
    ).toEqual(['id', 'name', 'isActive']);
  });

  it('POST /courts exige o Bearer, documenta 201, 400, 401, 403 e 409 e os DTOs de entrada e saída', () => {
    const operation = document.paths['/courts']?.post as Operation & {
      requestBody?: unknown;
    };

    expect(operation?.security).toEqual([{ bearer: [] }]);
    expect(Object.keys(operation?.responses ?? {})).toEqual(
      expect.arrayContaining(['201', '400', '401', '403', '409']),
    );
    expect(JSON.stringify(operation?.requestBody)).toContain(
      '#/components/schemas/CourtNameDto',
    );
    expect(JSON.stringify(operation?.responses?.['201'])).toContain(
      '#/components/schemas/CreatedCourtDto',
    );
    expect(
      Object.keys(document.components?.schemas?.CourtNameDto?.properties ?? {}),
    ).toEqual(['name']);
    expect(
      Object.keys(
        document.components?.schemas?.CreatedCourtDto?.properties ?? {},
      ).sort(),
    ).toEqual(['arenaId', 'id', 'isActive', 'name']);
  });

  it('PATCH /courts/{id} exige o Bearer, documenta 200, 400, 401, 403, 404 e 409 e os DTOs de entrada e saída', () => {
    const operation = document.paths['/courts/{id}']?.patch as Operation & {
      requestBody?: unknown;
    };

    expect(operation?.security).toEqual([{ bearer: [] }]);
    expect(operation?.parameters).toEqual([
      expect.objectContaining({
        name: 'id',
        in: 'path',
        required: true,
        schema: expect.objectContaining({ format: 'uuid' }),
      }),
    ]);
    expect(Object.keys(operation?.responses ?? {})).toEqual(
      expect.arrayContaining(['200', '400', '401', '403', '404', '409']),
    );
    expect(JSON.stringify(operation?.requestBody)).toContain(
      '#/components/schemas/CourtNameDto',
    );
    expect(JSON.stringify(operation?.responses?.['200'])).toContain(
      '#/components/schemas/AdminCourtDto',
    );
    expect(
      Object.keys(
        document.components?.schemas?.AdminCourtDto?.properties ?? {},
      ).sort(),
    ).toEqual(['id', 'isActive', 'name']);
  });

  it('POST /purchases é pública e documenta 201, 400, 404 e 409', () => {
    const operation = document.paths['/purchases']?.post;

    expect(operation?.security).toBeUndefined();
    expect(Object.keys(operation?.responses ?? {})).toEqual(
      expect.arrayContaining(['201', '400', '404', '409']),
    );
  });

  it('POST /purchases/{id}/checkout é pública, documenta 200, 201, 400, 404, 409 e 502 e os DTOs de entrada e saída', () => {
    const operation = document.paths['/purchases/{id}/checkout']
      ?.post as Operation & { requestBody?: unknown };

    expect(operation?.security).toBeUndefined();
    expect(Object.keys(operation?.responses ?? {})).toEqual(
      expect.arrayContaining(['200', '201', '400', '404', '409', '502']),
    );
    expect(JSON.stringify(operation?.requestBody)).toContain(
      '#/components/schemas/CheckoutDto',
    );
    for (const status of ['200', '201']) {
      expect(JSON.stringify(operation?.responses?.[status])).toContain(
        '#/components/schemas/PixDto',
      );
    }
    expect(JSON.stringify(operation?.responses?.['409'])).toContain(
      'O prazo da pré-reserva acabou. Escolha os horários de novo.',
    );
    expect(
      Object.keys(document.components?.schemas?.CheckoutDto?.properties ?? {}),
    ).toEqual(['email', 'phone']);
    expect(
      Object.keys(document.components?.schemas?.PixDto?.properties ?? {}),
    ).toEqual([
      'purchaseId',
      'totalCents',
      'expiresAt',
      'pixQrCode',
      'pixQrCodeBase64',
    ]);
  });

  it('GET /purchases/{id} é pública, documenta 200, 400 e 404 e o DTO de saída', () => {
    const operation = document.paths['/purchases/{id}']?.get;

    expect(operation?.security).toBeUndefined();
    expect(Object.keys(operation?.responses ?? {})).toEqual(
      expect.arrayContaining(['200', '400', '404']),
    );
    expect(JSON.stringify(operation?.responses?.['200'])).toContain(
      '#/components/schemas/PurchaseStatusDto',
    );
    expect(
      Object.keys(
        document.components?.schemas?.PurchaseStatusDto?.properties ?? {},
      ),
    ).toEqual(['status', 'totalCents', 'slots']);
  });

  it('POST /purchases/{id}/cancel-code é pública, documenta 200, 400, 404, 409 e 410 e o DTO de saída', () => {
    const operation = document.paths['/purchases/{id}/cancel-code']?.post;

    expect(operation?.security).toBeUndefined();
    expect(Object.keys(operation?.responses ?? {})).toEqual(
      expect.arrayContaining(['200', '400', '404', '409', '410']),
    );
    expect(JSON.stringify(operation?.responses?.['200'])).toContain(
      '#/components/schemas/CancelCodeDto',
    );
    expect(JSON.stringify(operation?.responses?.['409'])).toContain(
      'Esta compra ainda não foi confirmada.',
    );
    expect(JSON.stringify(operation?.responses?.['410'])).toContain(
      'O código de cancelamento já foi entregue.',
    );
    expect(
      Object.keys(
        document.components?.schemas?.CancelCodeDto?.properties ?? {},
      ),
    ).toEqual(['cancelCode']);
  });

  it('POST /purchases/{id}/confirm é pública, documenta 200, 400, 404, 409, 429 e 502 e o DTO de saída', () => {
    const operation = document.paths['/purchases/{id}/confirm']?.post;

    expect(operation?.security).toBeUndefined();
    expect(Object.keys(operation?.responses ?? {})).toEqual(
      expect.arrayContaining(['200', '400', '404', '409', '429', '502']),
    );
    expect(JSON.stringify(operation?.responses?.['429'])).toContain(
      'Muitas tentativas. Aguarde um minuto e tente de novo.',
    );
    expect(JSON.stringify(operation?.responses?.['200'])).toContain(
      '#/components/schemas/PurchaseCheckDto',
    );
    expect(JSON.stringify(operation?.responses?.['409'])).toContain(
      'Esta compra não está aguardando pagamento.',
    );
    expect(JSON.stringify(operation?.responses?.['502'])).toContain(
      'Não foi possível conferir o pagamento agora. Tente de novo.',
    );
    expect(
      Object.keys(
        document.components?.schemas?.PurchaseCheckDto?.properties ?? {},
      ),
    ).toEqual(['status', 'totalCents', 'slots', 'cancelCode']);
  });

  it('POST /webhooks/mercadopago é pública e documenta 200 e 401', () => {
    const operation = document.paths['/webhooks/mercadopago']?.post;

    expect(operation?.security).toBeUndefined();
    expect(Object.keys(operation?.responses ?? {})).toEqual(
      expect.arrayContaining(['200', '401']),
    );
    expect(JSON.stringify(operation?.responses?.['401'])).toContain(
      'Aviso de pagamento sem assinatura válida.',
    );
  });

  it.each([
    { rota: 'GET /', path: '/', method: 'get' },
    { rota: 'GET /courts', path: '/courts', method: 'get' },
    {
      rota: 'GET /courts/{courtId}/slots',
      path: '/courts/{courtId}/slots',
      method: 'get',
    },
    { rota: 'POST /auth/login', path: '/auth/login', method: 'post' },
  ])('$rota não exige segurança nenhuma', ({ path, method }) => {
    const operation = document.paths[path]?.[method];

    expect(operation).toBeDefined();
    expect(operation?.security).toBeUndefined();
  });
});
