import { emailLocalPart } from './email-local-part.js';

describe('emailLocalPart', () => {
  it('fica só com o que vem antes do @', () => {
    expect(emailLocalPart('joao.silva@x.com')).toBe('joao.silva');
  });
});
