import type {
  PaymentGateway,
  PixCharge,
  PixChargeInput,
} from './payment-gateway.js';

// PNG 1x1 transparente: o <img> da tela abre sem rede.
const FAKE_QR_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

/** Provedor local (RN20): entra quando não há PAGAMENTO_ACCESS_TOKEN. Não usa rede. */
export class FakePaymentGateway implements PaymentGateway {
  readonly provider = 'fake';

  // Mesma chave, mesma cobrança: imita a idempotência do gateway de verdade.
  createPixCharge(input: PixChargeInput): Promise<PixCharge> {
    return Promise.resolve({
      providerChargeId: `fake-${input.idempotencyKey}`,
      pixQrCode: `00020126-pix-fake-${input.externalReference}`,
      pixQrCodeBase64: FAKE_QR_PNG_BASE64,
    });
  }
}
