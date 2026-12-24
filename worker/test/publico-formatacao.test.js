// Formatação da prova na página pública. As funções vivem no <script> inline de
// jogos-e-resultado.html; o teste carrega esse script real e devolve as duas,
// com o mínimo de DOM para o roteamento do fim do arquivo não quebrar.
import { describe, expect, it } from 'vitest';
import html from '../public/jogos-e-resultado.html?raw';

const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const { fmtData, linhaAposta } = new Function(
  'document', 'location', 'fetch', `${script}\nreturn { fmtData, linhaAposta };`,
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
