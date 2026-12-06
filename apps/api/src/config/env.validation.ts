export interface Env {
  DATABASE_URL: string;
  /** Origem do frontend que o navegador deixa ler as respostas da API (CORS). */
  CORS_ORIGIN: string;
  /** Segredo que assina e verifica o JWT do painel. */
  JWT_SECRET: string;
  /** Validade do JWT, em segundos. */
  JWT_EXPIRES_IN: number;
  /** Liga o cron que expira pré-reserva vencida. Só os e2e o desligam. */
  EXPIRACAO_CRON_ATIVO: boolean;
  /** Access Token do Mercado Pago. Ausente, a API usa o provedor local (RN20). */
  PAGAMENTO_ACCESS_TOKEN?: string;
  /** Segredo que assina os avisos do webhook. Obrigatória com PAGAMENTO_ACCESS_TOKEN (CA16). */
  PAGAMENTO_WEBHOOK_SECRET?: string;
  /** Só no sandbox: o Mercado Pago aprova sozinho o Pix (pagador APRO). Padrão false (Issue #35). */
  PAGAMENTO_APROVAR_TESTE: boolean;
}

// 8 horas: um turno de trabalho no painel.
const DEFAULT_JWT_EXPIRES_IN = 28800;

function requireVariable(
  config: Record<string, unknown>,
  name: keyof Env,
): string {
  const value = config[name];

  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`Variável de ambiente obrigatória ausente: ${name}`);
  }

  return value;
}

function readJwtExpiresIn(config: Record<string, unknown>): number {
  const value = config['JWT_EXPIRES_IN'];

  if (value === undefined) return DEFAULT_JWT_EXPIRES_IN;

  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value.trim())) {
    throw new Error(
      'Variável de ambiente inválida: JWT_EXPIRES_IN deve ser um número inteiro positivo de segundos',
    );
  }

  return Number(value);
}

// `true` ou `false`; ausente vale o padrão de cada variável.
function readBoolean(
  config: Record<string, unknown>,
  name: keyof Env,
  fallback: boolean,
): boolean {
  const value = config[name];

  if (value === undefined) return fallback;

  if (value !== 'true' && value !== 'false') {
    throw new Error(
      `Variável de ambiente inválida: ${name} deve ser true ou false`,
    );
  }

  return value === 'true';
}

// Opcional: vazia conta como ausente, para o `.env.example` poder trazer só o nome.
function readOptional(
  config: Record<string, unknown>,
  name: keyof Env,
): string | undefined {
  const value = config[name];
  return typeof value === 'string' && value.trim() !== '' ? value : undefined;
}

// Usada pelo ConfigModule no boot: variável obrigatória faltando derruba a API na subida.
export function validateEnv(config: Record<string, unknown>): Env {
  const accessToken = readOptional(config, 'PAGAMENTO_ACCESS_TOKEN');

  return {
    DATABASE_URL: requireVariable(config, 'DATABASE_URL'),
    CORS_ORIGIN: requireVariable(config, 'CORS_ORIGIN'),
    JWT_SECRET: requireVariable(config, 'JWT_SECRET'),
    JWT_EXPIRES_IN: readJwtExpiresIn(config),
    // Ausente = ligado: é o único caminho de expiração, e produção não precisa configurar nada.
    EXPIRACAO_CRON_ATIVO: readBoolean(config, 'EXPIRACAO_CRON_ATIVO', true),
    PAGAMENTO_ACCESS_TOKEN: accessToken,
    // Com o provedor real, sem segredo nenhum aviso seria autêntico: melhor não subir.
    PAGAMENTO_WEBHOOK_SECRET: accessToken
      ? requireVariable(config, 'PAGAMENTO_WEBHOOK_SECRET')
      : readOptional(config, 'PAGAMENTO_WEBHOOK_SECRET'),
    PAGAMENTO_APROVAR_TESTE: readBoolean(
      config,
      'PAGAMENTO_APROVAR_TESTE',
      false,
    ),
  };
}
