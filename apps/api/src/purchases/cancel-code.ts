import { createHash, randomBytes } from 'node:crypto';

// 32 símbolos sem 0/O e 1/I, que se confundem ao copiar à mão.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * O código de cancelamento (RN07): 30 caracteres (150 bits) em 6 grupos de 5.
 * Cada byte vira um símbolo por `% 32`, sem viés porque 256 é múltiplo de 32.
 */
export function generateCancelCode(): string {
  const chars = Array.from(randomBytes(30), (byte) => ALPHABET[byte % 32]);
  return chars.join('').replace(/(.{5})(?!$)/g, '$1-');
}

/** O que o banco guarda (`cancelCodeHash`): SHA-256 hex do código sem hífens e em maiúsculas. */
export function hashCancelCode(code: string): string {
  return createHash('sha256')
    .update(code.replaceAll('-', '').toUpperCase())
    .digest('hex');
}
