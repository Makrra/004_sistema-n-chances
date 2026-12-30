// Token do link pessoal (usuarios.token_acesso). É uma CREDENCIAL: quem o tem vê
// os bolões e o saldo da pessoa. 24 bytes aleatórios = 192 bits, em hexadecimal
// minúsculo (48 caracteres) — o mesmo formato que a migração 0016 gera com
// lower(hex(randomblob(24))). Sempre do gerador criptográfico, nunca Math.random.
export const FORMATO_TOKEN = /^[0-9a-f]{48}$/;

export function novoTokenAcesso() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}
