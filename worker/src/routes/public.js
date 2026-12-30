// Endpoints públicos (sem Cloudflare Access — ver seção 10 do documento:
// a política de bypass para /api/public/* e /c/* precisa ser criada à parte
// no Zero Trust Dashboard, isso aqui só cuida do código).
//
// Regra de ouro destas rotas: NUNCA retornar telefone, nome ou qualquer dado
// de participação/pagamento. Só o conteúdo do concurso (ver seção 9.2/10).
//
// ÚNICA EXCEÇÃO: /api/public/meus-boloes/:token, em routes/meus-boloes.js, que
// devolve os dados de UMA pessoa a quem apresenta o token secreto dela. Ela vive
// em arquivo próprio justamente para esta regra continuar valendo, sem ressalva,
// para tudo que está neste arquivo.
import { ApiError } from '../lib/errors.js';
import { json } from '../lib/http.js';
import { serializeAposta, serializeEstrategia, serializeJogo, serializeResultado, serializePublicoResumo } from '../lib/serializers.js';

// GET /api/public/boloes — home pública (UC11): lista os bolões relevantes,
// do sorteio mais próximo pro mais antigo. Critério da seção 9.1: ABERTO,
// FECHADO ou SORTEADO, sem paginação na v1. Um bolão some da lista 3 dias
// depois da data do sorteio (o link direto /jogos_e_resultado/:codigo
// continua funcionando normalmente — só a home é filtrada).
export async function listPublico(env) {
  const { results } = await env.DB.prepare(`
    SELECT * FROM boloes
    WHERE status IN ('ABERTO','FECHADO','SORTEADO') AND codigo IS NOT NULL
      AND date(data_sorteio, '+3 days') >= date('now')
    ORDER BY data_sorteio DESC
  `).all();
  return json({ boloes: results.map(serializePublicoResumo) });
}

// GET /api/public/boloes/:codigo — detalhe do bolão (UC08-UC10): estratégia,
// jogos (com acertos já calculados, se houver resultado), resultado
// detalhado do sorteio e os comprovantes das apostas registradas.
export async function detailPublico(env, codigo) {
  const bolao = await env.DB.prepare(`SELECT * FROM boloes WHERE codigo=?`).bind(codigo).first();
  if (!bolao) throw new ApiError(404, 'Bolão não encontrado.');

  const [estrategiaRow, jogosRes, resultadoRow, apostasRes] = await Promise.all([
    env.DB.prepare(`SELECT * FROM bolao_estrategias WHERE bolao_id=?`).bind(bolao.id).first(),
    env.DB.prepare(`SELECT * FROM jogos WHERE bolao_id=? ORDER BY ordem`).bind(bolao.id).all(),
    env.DB.prepare(`SELECT * FROM resultados_sorteio WHERE bolao_id=?`).bind(bolao.id).first(),
    // Colunas nomeadas de propósito: conjunto_id não sai do banco nesta rota.
    //
    // Só as apostas que têm algo a provar. Todo conjunto aplicado vira aposta
    // (ver `aplicarConjuntos`), inclusive sem comprovante nenhum — essa linha
    // existe para o organizador poder corrigir o comprovante depois, e não tem
    // nada a exibir aqui. Sem este filtro a página mostraria item em branco sob
    // "Apostas registradas", e um bolão só com apostas sem comprovante ainda
    // esconderia o comprovante legado da estratégia.
    env.DB.prepare(`
      SELECT ordem, comprovante_numero, comprovante_data, comprovante_horario
      FROM bolao_apostas
      WHERE bolao_id=?
        AND (comprovante_numero IS NOT NULL
          OR comprovante_data IS NOT NULL
          OR comprovante_horario IS NOT NULL)
      ORDER BY ordem
    `).bind(bolao.id).all(),
  ]);

  const resultado = serializeResultado(resultadoRow);
  const dezenasSorteadas = resultado?.dezenas_sorteadas || null;
  const jogos = jogosRes.results.map(r => serializeJogo(r, dezenasSorteadas));
  // Mais acertos primeiro (seção 9.2), mas só depois de ter resultado —
  // sem resultado, mantém a ordem de cadastro (ordem crescente).
  if (dezenasSorteadas) jogos.sort((a, b) => b.acertos - a.acertos);

  return json({
    bolao: serializePublicoResumo(bolao),
    estrategia: serializeEstrategia(estrategiaRow),
    jogos,
    resultado,
    apostas: apostasRes.results.map(serializeAposta),
  });
}
