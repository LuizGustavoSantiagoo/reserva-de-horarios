/** O que a grade pública mostra de quem reservou (CA15): o e-mail até o @, sem o domínio. */
export function emailLocalPart(email: string): string {
  return email.split('@')[0];
}
