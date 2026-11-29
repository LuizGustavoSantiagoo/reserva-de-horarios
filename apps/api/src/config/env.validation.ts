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

// Ausente = ligado: é o único caminho de expiração, e produção não precisa configurar nada.
function readExpiracaoCronAtivo(config: Record<string, unknown>): boolean {
  const value = config['EXPIRACAO_CRON_ATIVO'];

  if (value === undefined) return true;

  if (value !== 'true' && value !== 'false') {
    throw new Error(
      'Variável de ambiente inválida: EXPIRACAO_CRON_ATIVO deve ser true ou false',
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
    EXPIRACAO_CRON_ATIVO: readExpiracaoCronAtivo(config),
    PAGAMENTO_ACCESS_TOKEN: accessToken,
    // Com o provedor real, sem segredo nenhum aviso seria autêntico: melhor não subir.
    PAGAMENTO_WEBHOOK_SECRET: accessToken
      ? requireVariable(config, 'PAGAMENTO_WEBHOOK_SECRET')
      : readOptional(config, 'PAGAMENTO_WEBHOOK_SECRET'),
  };
}
