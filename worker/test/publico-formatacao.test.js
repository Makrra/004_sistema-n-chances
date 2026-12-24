// Formatação da prova na página pública. As funções vivem no <script> inline de
// jogos-e-resultado.html; o teste carrega esse script real e devolve as duas,
// com o mínimo de DOM para o roteamento do fim do arquivo não quebrar.
import { describe, expect, it } from 'vitest';
import html from '../public/jogos-e-resultado.html?raw';

// Contrato com o HTML: o script testado é um <script> clássico, sem atributos,
// cuja primeira linha é o comentário `// @script-publico`.
const achado = html.match(/<script>\s*\/\/ @script-publico\b([\s\S]*?)<\/script>/);
if (!achado) {
  throw new Error('jogos-e-resultado.html: não achei o script testado. Ele precisa ser um '
    + '<script> sem atributos (sem type nem src) começando com o comentário "// @script-publico".');
}
const script = achado[1].slice(achado[1].indexOf('\n'));
const { fmtData, linhaAposta, blocoComprovantes } = new Function(
  'document', 'location', 'fetch', `${script}\nreturn { fmtData, linhaAposta, blocoComprovantes };`,
)(
  { addEventListener() {}, getElementById: () => ({}) },
  { pathname: '/jogos_e_resultado/' },
  () => new Promise(() => {}),
);

const semTags = s => s.replace(/<[^>]+>/g, '');
const linha = (numero, data, horario) => semTags(linhaAposta({
  comprovante_numero: numero, comprovante_data: data, comprovante_horario: horario,
}));

describe('página pública — fmtData', () => {
  it('formata AAAA-MM-DD, com ou sem horário junto', () => {
    expect(fmtData('2026-12-14')).toBe('14/12/2026');
    expect(fmtData('2026-12-14T19:32:00.000Z')).toBe('14/12/2026');
    expect(fmtData(null)).toBe('—');
  });

  it('devolve o texto cru quando não está no formato', () => {
    expect(fmtData('14-12-2026')).toBe('14-12-2026');
    expect(fmtData('14/12/2026')).toBe('14/12/2026');
    expect(fmtData('ontem')).toBe('ontem');
  });

  it('escapa o texto cru', () => {
    expect(fmtData('<img src=x>')).toBe('&lt;img src=x&gt;');
  });
});

describe('página pública — linha de aposta', () => {
  it('mantém o formato curto com os três campos', () => {
    expect(linha('111', '2026-12-14', '19:32')).toBe('Comprovante nº 111 · 14/12/2026 · 19:32');
  });

  it('identifica cada pedaço quando falta algum', () => {
    expect(linha('111', null, null)).toBe('Comprovante nº 111');
    expect(linha(null, '2026-12-14', null)).toBe('Realizado em 14/12/2026');
    expect(linha(null, null, '19:32')).toBe('Realizado às 19:32');
    expect(linha('111', '2026-12-14', null)).toBe('Comprovante nº 111 · Realizado em 14/12/2026');
    expect(linha('111', null, '19:32')).toBe('Comprovante nº 111 · Realizado às 19:32');
    expect(linha(null, '2026-12-14', '19:32')).toBe('Realizado em 14/12/2026 · às 19:32');
  });

  it('escapa os três campos', () => {
    const saida = linhaAposta({
      comprovante_numero: '<i>', comprovante_data: '<u>', comprovante_horario: '<s>',
    });
    expect(saida).not.toMatch(/<(i|u|s)>/);
    expect(semTags(saida)).toBe('Comprovante nº &lt;i&gt; · &lt;u&gt; · &lt;s&gt;');
  });
});

describe('página pública — bloco de comprovantes', () => {
  const aposta = (numero) => ({ comprovante_numero: numero, comprovante_data: '2026-12-14', comprovante_horario: '19:32' });
  const legado = { comprovante_numero: 'LEGADO-999', comprovante_data: '2026-11-01', comprovante_horario: '08:00' };

  it('com apostas, mostra só as apostas, na ordem recebida', () => {
    const texto = semTags(blocoComprovantes([aposta('111'), aposta('222')], null));
    expect(texto).toContain('Apostas registradas');
    expect(texto.indexOf('111')).toBeLessThan(texto.indexOf('222'));
  });

  it('sem apostas, mostra o comprovante legado', () => {
    const texto = semTags(blocoComprovantes([], legado));
    expect(texto).toBe('Comprovante nº LEGADO-999 · Realizado em 01/11/2026 · às 08:00');
    expect(texto).not.toContain('Apostas registradas');
  });

  it('com os dois, o legado não aparece', () => {
    const texto = semTags(blocoComprovantes([aposta('111')], legado));
    expect(texto).toContain('111');
    expect(texto).not.toContain('LEGADO-999');
    expect(texto).not.toContain('01/11/2026');
  });

  it('tolera resposta sem o campo apostas', () => {
    expect(semTags(blocoComprovantes(undefined, legado))).toContain('LEGADO-999');
    expect(blocoComprovantes(undefined, null)).toBe('');
  });

  it('sem nada a provar, não desenha bloco', () => {
    expect(blocoComprovantes([], { tipo: 'SIMPLES' })).toBe('');
  });

  it('escapa os campos do legado', () => {
    const saida = blocoComprovantes([], {
      comprovante_numero: '<i>', comprovante_data: '<u>', comprovante_horario: '<s>',
    });
    expect(saida).not.toMatch(/<(i|u|s)>/);
  });
});
