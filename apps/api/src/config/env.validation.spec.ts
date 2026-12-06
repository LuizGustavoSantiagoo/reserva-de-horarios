import { validateEnv } from './env.validation.js';

const DATABASE_URL = 'postgresql://user:pass@localhost:5432/db';
const CORS_ORIGIN = 'http://localhost:5173';
const JWT_SECRET = 'segredo-de-teste';

describe('validateEnv', () => {
  it('rejeita a falta de DATABASE_URL', () => {
    expect(() => validateEnv({ CORS_ORIGIN, JWT_SECRET })).toThrow(
      /DATABASE_URL/,
    );
  });

  it('rejeita DATABASE_URL vazia', () => {
    expect(() =>
      validateEnv({ DATABASE_URL: '  ', CORS_ORIGIN, JWT_SECRET }),
    ).toThrow(/DATABASE_URL/);
  });

  it('rejeita a falta de CORS_ORIGIN', () => {
    expect(() => validateEnv({ DATABASE_URL, JWT_SECRET })).toThrow(
      /CORS_ORIGIN/,
    );
  });

  it('rejeita CORS_ORIGIN vazia', () => {
    expect(() =>
      validateEnv({ DATABASE_URL, CORS_ORIGIN: '  ', JWT_SECRET }),
    ).toThrow(/CORS_ORIGIN/);
  });

  it('rejeita a falta de JWT_SECRET', () => {
    expect(() => validateEnv({ DATABASE_URL, CORS_ORIGIN })).toThrow(
      /JWT_SECRET/,
    );
  });

  it('rejeita JWT_SECRET vazia', () => {
    expect(() =>
      validateEnv({ DATABASE_URL, CORS_ORIGIN, JWT_SECRET: '  ' }),
    ).toThrow(/JWT_SECRET/);
  });

  it('usa 28800 segundos (8 h) quando JWT_EXPIRES_IN não vem', () => {
    expect(
      validateEnv({ DATABASE_URL, CORS_ORIGIN, JWT_SECRET }).JWT_EXPIRES_IN,
    ).toBe(28800);
  });

  it('lê JWT_EXPIRES_IN como número de segundos', () => {
    expect(
      validateEnv({
        DATABASE_URL,
        CORS_ORIGIN,
        JWT_SECRET,
        JWT_EXPIRES_IN: '3600',
      }).JWT_EXPIRES_IN,
    ).toBe(3600);
  });

  it.each(['abc', '1.5', '8h', '0', '-60', ''])(
    'rejeita JWT_EXPIRES_IN que não é inteiro positivo (%j)',
    (JWT_EXPIRES_IN) => {
      expect(() =>
        validateEnv({ DATABASE_URL, CORS_ORIGIN, JWT_SECRET, JWT_EXPIRES_IN }),
      ).toThrow(/JWT_EXPIRES_IN/);
    },
  );

  it('liga o cron de expiração quando EXPIRACAO_CRON_ATIVO não vem', () => {
    expect(
      validateEnv({ DATABASE_URL, CORS_ORIGIN, JWT_SECRET })
        .EXPIRACAO_CRON_ATIVO,
    ).toBe(true);
  });

  it.each([
    ['true', true],
    ['false', false],
  ])('lê EXPIRACAO_CRON_ATIVO=%j como %j', (EXPIRACAO_CRON_ATIVO, expected) => {
    expect(
      validateEnv({
        DATABASE_URL,
        CORS_ORIGIN,
        JWT_SECRET,
        EXPIRACAO_CRON_ATIVO,
      }).EXPIRACAO_CRON_ATIVO,
    ).toBe(expected);
  });

  it.each(['0', 'no', 'False', 'desligado', ''])(
    'rejeita EXPIRACAO_CRON_ATIVO que não é true nem false (%j)',
    (EXPIRACAO_CRON_ATIVO) => {
      expect(() =>
        validateEnv({
          DATABASE_URL,
          CORS_ORIGIN,
          JWT_SECRET,
          EXPIRACAO_CRON_ATIVO,
        }),
      ).toThrow(/EXPIRACAO_CRON_ATIVO/);
    },
  );

  it('aceita PAGAMENTO_ACCESS_TOKEN ausente ou vazia, e aí o provedor é o local', () => {
    expect(
      validateEnv({ DATABASE_URL, CORS_ORIGIN, JWT_SECRET })
        .PAGAMENTO_ACCESS_TOKEN,
    ).toBeUndefined();
    expect(
      validateEnv({
        DATABASE_URL,
        CORS_ORIGIN,
        JWT_SECRET,
        PAGAMENTO_ACCESS_TOKEN: '  ',
      }).PAGAMENTO_ACCESS_TOKEN,
    ).toBeUndefined();
  });

  it('lê PAGAMENTO_ACCESS_TOKEN quando vem', () => {
    expect(
      validateEnv({
        DATABASE_URL,
        CORS_ORIGIN,
        JWT_SECRET,
        PAGAMENTO_ACCESS_TOKEN: 'TEST-token',
        PAGAMENTO_WEBHOOK_SECRET: 'segredo-do-webhook',
      }).PAGAMENTO_ACCESS_TOKEN,
    ).toBe('TEST-token');
  });

  it.each([undefined, '', '  '])(
    'rejeita PAGAMENTO_ACCESS_TOKEN sem PAGAMENTO_WEBHOOK_SECRET (%j) (CA16)',
    (PAGAMENTO_WEBHOOK_SECRET) => {
      expect(() =>
        validateEnv({
          DATABASE_URL,
          CORS_ORIGIN,
          JWT_SECRET,
          PAGAMENTO_ACCESS_TOKEN: 'TEST-token',
          PAGAMENTO_WEBHOOK_SECRET,
        }),
      ).toThrow(/PAGAMENTO_WEBHOOK_SECRET/);
    },
  );

  it('aceita PAGAMENTO_ACCESS_TOKEN com PAGAMENTO_WEBHOOK_SECRET', () => {
    expect(
      validateEnv({
        DATABASE_URL,
        CORS_ORIGIN,
        JWT_SECRET,
        PAGAMENTO_ACCESS_TOKEN: 'TEST-token',
        PAGAMENTO_WEBHOOK_SECRET: 'segredo-do-webhook',
      }).PAGAMENTO_WEBHOOK_SECRET,
    ).toBe('segredo-do-webhook');
  });

  it('aceita a falta dos dois, e aí não há segredo do webhook', () => {
    expect(
      validateEnv({ DATABASE_URL, CORS_ORIGIN, JWT_SECRET })
        .PAGAMENTO_WEBHOOK_SECRET,
    ).toBeUndefined();
  });

  it('lê PAGAMENTO_WEBHOOK_SECRET sem PAGAMENTO_ACCESS_TOKEN (provedor local)', () => {
    expect(
      validateEnv({
        DATABASE_URL,
        CORS_ORIGIN,
        JWT_SECRET,
        PAGAMENTO_WEBHOOK_SECRET: 'segredo-do-webhook',
      }).PAGAMENTO_WEBHOOK_SECRET,
    ).toBe('segredo-do-webhook');
  });

  it('deixa a aprovação de teste desligada quando PAGAMENTO_APROVAR_TESTE não vem (Issue #35)', () => {
    expect(
      validateEnv({ DATABASE_URL, CORS_ORIGIN, JWT_SECRET })
        .PAGAMENTO_APROVAR_TESTE,
    ).toBe(false);
  });

  it.each([
    ['true', true],
    ['false', false],
  ])(
    'lê PAGAMENTO_APROVAR_TESTE=%j como %j',
    (PAGAMENTO_APROVAR_TESTE, expected) => {
      expect(
        validateEnv({
          DATABASE_URL,
          CORS_ORIGIN,
          JWT_SECRET,
          PAGAMENTO_APROVAR_TESTE,
        }).PAGAMENTO_APROVAR_TESTE,
      ).toBe(expected);
    },
  );

  it.each(['1', 'sim', 'True', ''])(
    'rejeita PAGAMENTO_APROVAR_TESTE que não é true nem false (%j)',
    (PAGAMENTO_APROVAR_TESTE) => {
      expect(() =>
        validateEnv({
          DATABASE_URL,
          CORS_ORIGIN,
          JWT_SECRET,
          PAGAMENTO_APROVAR_TESTE,
        }),
      ).toThrow(/PAGAMENTO_APROVAR_TESTE/);
    },
  );

  it('aceita a configuração com as variáveis obrigatórias definidas', () => {
    expect(validateEnv({ DATABASE_URL, CORS_ORIGIN, JWT_SECRET })).toEqual({
      DATABASE_URL,
      CORS_ORIGIN,
      JWT_SECRET,
      JWT_EXPIRES_IN: 28800,
      EXPIRACAO_CRON_ATIVO: true,
      PAGAMENTO_APROVAR_TESTE: false,
    });
  });
});
