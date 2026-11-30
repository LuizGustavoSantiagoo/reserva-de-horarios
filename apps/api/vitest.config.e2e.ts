import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // Os e2e limpam e preenchem o mesmo banco: um arquivo por vez.
    fileParallelism: false,
    // O cron de expiração mexeria nas compras do banco compartilhado; os e2e chamam o expireDue() direto.
    // Segredo fictício: os e2e assinam os avisos do webhook com ele.
    env: {
      EXPIRACAO_CRON_ATIVO: 'false',
      PAGAMENTO_WEBHOOK_SECRET: 'segredo-de-teste-e2e',
    },
  },
});
