import { createHash } from 'node:crypto';
import { generateCancelCode, hashCancelCode } from './cancel-code.js';

describe('código de cancelamento (RN07)', () => {
  it('tem 6 grupos de 5 do alfabeto de 32 símbolos, sem 0/O e 1/I', () => {
    const codes = Array.from({ length: 200 }, () => generateCancelCode());

    for (const code of codes) {
      expect(code).toMatch(/^[A-HJ-NP-Z2-9]{5}(-[A-HJ-NP-Z2-9]{5}){5}$/);
    }
    // 200 códigos de 150 bits: repetir seria sinal de fonte não aleatória.
    expect(new Set(codes).size).toBe(200);
  });

  it('usa os 32 símbolos do alfabeto', () => {
    const seen = new Set(
      Array.from({ length: 100 }, () => generateCancelCode())
        .join('')
        .replaceAll('-', ''),
    );

    expect(seen.size).toBe(32);
  });

  it('o hash é o SHA-256 hex do código sem hífens e em maiúsculas', () => {
    const expected = createHash('sha256')
      .update('ABCDEFGHJKLMNPQRSTUVWXYZ234567')
      .digest('hex');

    expect(hashCancelCode('ABCDE-FGHJK-LMNPQ-RSTUV-WXYZ2-34567')).toBe(
      expected,
    );
    expect(hashCancelCode('abcde-fghjk-lmnpq-rstuv-wxyz2-34567')).toBe(
      expected,
    );
    expect(hashCancelCode('ABCDEFGHJKLMNPQRSTUVWXYZ234567')).toBe(expected);
  });
});
