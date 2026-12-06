import { createHmac } from 'node:crypto';
import { WebhookSignatureValidator } from 'mercadopago';
import { isAuthenticWebhook, signWebhook } from './webhook-signature.js';

const NOW = new Date('2030-06-02T09:00:00.000Z');
const TS = NOW.getTime() / 1000;
const SECRET = 'segredo-de-teste';

// Como o Mercado Pago assina: o `data.id` alfanumérico (ORD…) entra em minúsculas no manifesto (#38).
function signedByMercadoPago(dataId: string): string {
  const manifest = `id:${dataId.toLowerCase()};request-id:req-1;ts:${TS};`;
  return `ts=${TS},v1=${createHmac('sha256', SECRET).update(manifest).digest('hex')}`;
}

describe('signWebhook', () => {
  it('monta um x-signature que o WebhookSignatureValidator do SDK aceita', () => {
    const xSignature = signWebhook({
      dataId: '123456',
      requestId: 'req-1',
      ts: TS,
      secret: SECRET,
    });

    expect(xSignature).toMatch(/^ts=\d+,v1=[0-9a-f]{64}$/);
    expect(() =>
      WebhookSignatureValidator.validate({
        xSignature,
        xRequestId: 'req-1',
        dataId: '123456',
        secret: SECRET,
        toleranceSeconds: 300,
        now: () => NOW.getTime(),
      }),
    ).not.toThrow();
  });

  it('assina o id alfanumérico em minúsculas, como o Mercado Pago', () => {
    expect(
      signWebhook({
        dataId: 'ORDTST01ABC',
        requestId: 'req-1',
        ts: TS,
        secret: SECRET,
      }),
    ).toBe(signedByMercadoPago('ORDTST01ABC'));
  });
});

describe('isAuthenticWebhook', () => {
  const signed = {
    xSignature: signWebhook({
      dataId: '123456',
      requestId: 'req-1',
      ts: TS,
      secret: SECRET,
    }),
    xRequestId: 'req-1',
    dataId: '123456',
    now: NOW,
  };

  it('aceita o aviso assinado com o segredo', () => {
    expect(isAuthenticWebhook({ ...signed, secret: SECRET })).toBe(true);
  });

  it('aceita o id da order que chega em maiúsculas e foi assinado em minúsculas', () => {
    expect(
      isAuthenticWebhook({
        xSignature: signedByMercadoPago('ORDTST01ABC'),
        xRequestId: 'req-1',
        dataId: 'ORDTST01ABC',
        secret: SECRET,
        now: NOW,
      }),
    ).toBe(true);
  });

  // HMAC com chave vazia é calculável por qualquer um: sem segredo, nada é autêntico.
  it.each([undefined, ''])('recusa tudo sem segredo (%j)', (secret) => {
    const xSignature = signWebhook({
      dataId: '123456',
      requestId: 'req-1',
      ts: TS,
      secret: '',
    });

    expect(isAuthenticWebhook({ ...signed, xSignature, secret })).toBe(false);
  });
});
