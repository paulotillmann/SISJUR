// Área de Clientes / Consultoria — Fase 4 (Expansão) + Fase 3 (Perfil completo com feed, sem XP/ranking):
// - Drip content: aula/módulo com liberar_em_dias > 0 bloqueia com 403 { bloqueado_drip: true } e libera_em
// - Anotações pessoais: CRUD privado e isolado entre membros
// - Quizzes: admin cria quiz + perguntas; membro NÃO recebe correta_indice antes de responder; correção server-side + notificação
// - Comunidades: global e isolada por turma; curtidas/respostas; moderação admin (fixar, responder, excluir)
// - Perfil completo com feed: atualiza campos extras e retorna estatísticas + feed cronológico (sem XP/ranking)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
let pglite, socket, servidor, base, fecharBanco;

function sessao() {
  let cookie = null;
  return async (metodo, caminho, corpo) => {
    const ehEscrita = !['GET', 'HEAD', 'OPTIONS'].includes(metodo);
    const res = await fetch(`${base}${caminho}`, {
      method: metodo,
      headers: {
        ...(ehEscrita ? { 'Content-Type': 'application/json' } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: ehEscrita ? JSON.stringify(corpo ?? {}) : undefined,
    });
    const sc = res.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    return { status: res.status, corpo: await res.json().catch(() => null), headers: res.headers };
  };
}

before(async () => {
  pglite = new PGlite();
  await pglite.exec('CREATE ROLE rito_app NOLOGIN');
  socket = new PGLiteSocketServer({ db: pglite, port: 0, host: '127.0.0.1' });
  await socket.start();
  const porta = socket.server?.address?.().port ?? Number(socket.getServerConn().split(':').pop());
  Object.assign(process.env, {
    CADASTRO_ABERTO: '1',
    DATABASE_URL: `postgres://postgres@127.0.0.1:${porta}/postgres?sslmode=disable`,
    DB_PAPEL: 'rito_app',
    PG_MAX_CONEXOES: '1',
    MONITOR: '0',
    WHATSAPP_PROVEDOR: 'simulador',
    IA_PROVEDOR: 'nenhum',
    RITO_URL_PUBLICA: 'https://sisjur.test',
    RITO_CHAVE_SEGREDOS: 'chave-de-teste-cons-fase4-0123456789',
  });
  delete process.env.DATAJUD_API_KEY;
  delete process.env.CONSULTORIA_CONTA_ID;
  const db = await import('../src/db.js');
  fecharBanco = db.fecharBanco;
  db.abrirBanco();
  const { migrar } = await import('../src/migrar.js');
  await migrar(path.join(AQUI, '..', 'migracoes'));
  const { criarServidor } = await import('../server.js');
  servidor = criarServidor();
  await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${servidor.address().port}`;
});

after(async () => {
  await new Promise((ok) => servidor?.close(ok));
  await fecharBanco?.();
  await socket?.stop();
  await pglite?.close();
});

const ADMIN = sessao();
const MEM1 = sessao();
const MEM2 = sessao();

test('Fase 4 + Perfil: drip, anotações, quizzes, comunidades e perfil com feed', async () => {
  assert.equal((await ADMIN('POST', '/api/auth/cadastro', {
    escritorio: 'Rayane Rodrigues', nome: 'Rayane', email: 'rayane@f4.test', senha: 'SenhaForte123',
  })).status, 201);

  const cat = await ADMIN('POST', '/api/consultoria/categorias', { nome: 'Compliance' });
  const curso = await ADMIN('POST', '/api/consultoria/cursos', {
    categoria_id: cat.corpo.categoria.id, titulo: 'Curso Fase 4', publicado: true,
  });
  const cursoId = curso.corpo.curso.id;
  const cursoSlug = curso.corpo.curso.slug;

  const mod1 = await ADMIN('POST', '/api/consultoria/modulos', { curso_id: cursoId, titulo: 'Módulo 1', liberar_em_dias: 0 });
  const mod2 = await ADMIN('POST', '/api/consultoria/modulos', { curso_id: cursoId, titulo: 'Módulo 2 Drip', liberar_em_dias: 7 });

  const aula1 = await ADMIN('POST', '/api/consultoria/aulas', {
    modulo_id: mod1.corpo.modulo.id, titulo: 'Aula Liberada', tipo: 'texto', conteudo_texto: 'Conteúdo inicial', publicada: true,
  });
  const aula2 = await ADMIN('POST', '/api/consultoria/aulas', {
    modulo_id: mod2.corpo.modulo.id, titulo: 'Aula Futura', tipo: 'texto', conteudo_texto: 'Só em 7 dias', publicada: true,
  });

  const t1 = await ADMIN('POST', '/api/consultoria/turmas', { nome: 'Turma A' });
  const t2 = await ADMIN('POST', '/api/consultoria/turmas', { nome: 'Turma B' });
  await ADMIN('PUT', `/api/consultoria/turmas/${t1.corpo.turma.id}/cursos`, { curso_ids: [cursoId] });

  const m1 = await ADMIN('POST', '/api/consultoria/membros', { nome: 'Alice', email: 'alice@f4.test', turma_ids: [t1.corpo.turma.id] });
  const m2 = await ADMIN('POST', '/api/consultoria/membros', { nome: 'Bob', email: 'bob@f4.test', turma_ids: [t2.corpo.turma.id] });

  // Login e troca obrigatória de senha
  await MEM1('POST', '/api/membros/auth/entrar', { email: 'alice@f4.test', senha: m1.corpo.senha_provisoria });
  await MEM1('POST', '/api/membros/eu/senha', { nova: 'AliceNova123' });
  await MEM2('POST', '/api/membros/auth/entrar', { email: 'bob@f4.test', senha: m2.corpo.senha_provisoria });
  await MEM2('POST', '/api/membros/eu/senha', { nova: 'BobNova123' });

  // 1) Drip content
  const cursoDet = await MEM1('GET', `/api/membros/cursos/${cursoSlug}`);
  assert.equal(cursoDet.status, 200);
  const a1Det = cursoDet.corpo.modulos[0].aulas[0];
  const a2Det = cursoDet.corpo.modulos[1].aulas[0];
  assert.equal(a1Det.bloqueada_drip, false);
  assert.equal(a2Det.bloqueada_drip, true);
  assert.ok(a2Det.libera_em);

  const bloqDrip = await MEM1('GET', `/api/membros/cursos/${cursoSlug}/aulas/${aula2.corpo.aula.slug}`);
  assert.equal(bloqDrip.status, 403);
  assert.equal(bloqDrip.corpo.bloqueado_drip, true);

  // 2) Anotações pessoais (isolamento)
  const nota = await MEM1('POST', `/api/membros/aulas/${aula1.corpo.aula.id}/anotacoes`, {
    texto: 'Ponto importante', timestamp_seg: 95,
  });
  assert.equal(nota.status, 201);
  const listaM1 = await MEM1('GET', '/api/membros/anotacoes');
  assert.equal(listaM1.corpo.anotacoes.length, 1);
  const listaM2 = await MEM2('GET', '/api/membros/anotacoes');
  assert.equal(listaM2.corpo.anotacoes.length, 0);
  assert.equal((await MEM2('DELETE', `/api/membros/anotacoes/${nota.corpo.anotacao.id}`)).status, 404);

  // 3) Quizzes
  const qRes = await ADMIN('POST', '/api/consultoria/quizzes', {
    curso_id: cursoId, titulo: 'Avaliação Inicial', nota_minima: 50,
  });
  const quizId = qRes.corpo.quiz.id;
  const p1 = await ADMIN('POST', `/api/consultoria/quizzes/${quizId}/perguntas`, {
    enunciado: 'Quanto é 2+2?', opcoes: ['3', '4', '5'], correta_indice: 1, explicacao: 'Soma básica.',
  });
  const quizGet = await MEM1('GET', `/api/membros/quizzes/${quizId}`);
  assert.equal(quizGet.status, 200);
  assert.equal(quizGet.corpo.perguntas[0].correta_indice, undefined);

  const env = await MEM1('POST', `/api/membros/quizzes/${quizId}/responder`, {
    respostas: { [String(p1.corpo.pergunta.id)]: 1 },
  });
  assert.equal(env.status, 201);
  assert.equal(env.corpo.tentativa.aprovado, true);
  assert.equal(env.corpo.tentativa.nota_pct, 100);
  assert.equal(env.corpo.detalhamento[0].explicacao, 'Soma básica.');

  const tentAdmin = await ADMIN('GET', `/api/consultoria/quizzes/${quizId}/tentativas`);
  assert.equal(tentAdmin.status, 200);
  assert.equal(tentAdmin.corpo.tentativas.length, 1);
  assert.equal(tentAdmin.corpo.tentativas[0].membro_email, 'alice@f4.test');
  assert.equal(tentAdmin.corpo.tentativas[0].respostas[String(p1.corpo.pergunta.id)], 1);

  // 4) Comunidades (global e isolada por turma)
  const cmGlobal = await ADMIN('POST', '/api/consultoria/comunidades', { nome: 'Geral' });
  const cmTurmaA = await ADMIN('POST', '/api/consultoria/comunidades', { nome: 'Só Turma A', turma_id: t1.corpo.turma.id });

  const cms1 = await MEM1('GET', '/api/membros/comunidades');
  const cms2 = await MEM2('GET', '/api/membros/comunidades');
  assert.equal(cms1.corpo.comunidades.length, 2);
  assert.equal(cms2.corpo.comunidades.length, 1);

  assert.equal((await MEM2('GET', `/api/membros/comunidades/${cmTurmaA.corpo.comunidade.slug}/posts`)).status, 403);

  const post = await MEM1('POST', `/api/membros/comunidades/${cmGlobal.corpo.comunidade.slug}/posts`, {
    titulo: 'Olá pessoal', texto: 'Primeiro post!',
  });
  assert.equal(post.status, 201);
  const curtida = await MEM2('POST', `/api/membros/comunidades/posts/${post.corpo.post.id}/curtir`);
  assert.equal(curtida.corpo.curtidas, 1);
  assert.equal((await ADMIN('POST', `/api/consultoria/comunidades/posts/${post.corpo.post.id}/fixar`)).corpo.post.fixado, true);

  // 5) Concluir aula + Perfil completo com feed + XP e Ranking por turma
  await MEM1('POST', `/api/membros/aulas/${aula1.corpo.aula.id}/progresso`, { concluida: true });
  // Idempotência: desmarcar e concluir novamente NÃO dobra XP
  await MEM1('POST', `/api/membros/aulas/${aula1.corpo.aula.id}/progresso`, { concluida: false });
  await MEM1('POST', `/api/membros/aulas/${aula1.corpo.aula.id}/progresso`, { concluida: true });

  await MEM1('PATCH', '/api/membros/eu', { cargo_profissao: 'Advogada', cidade: 'Araguari', estado: 'MG' });
  const perfil = await MEM1('GET', '/api/membros/perfil');
  assert.equal(perfil.status, 200);
  assert.equal(perfil.corpo.perfil.cargo_profissao, 'Advogada');
  assert.equal(perfil.corpo.stats.aulas_concluidas, 1);
  assert.equal(perfil.corpo.stats.quizzes_aprovados, 1);
  assert.equal(perfil.corpo.stats.posts_comunidade, 1);
  assert.equal(perfil.corpo.stats.anotacoes, 1);
  // 10 (aula) + 50 (quiz) + 10 (post) = 70 XP
  assert.equal(perfil.corpo.stats.xp_total, 70);
  assert.equal(perfil.corpo.stats.nivel, 1);
  assert.ok(perfil.corpo.feed.length >= 3);

  // Ranking por turma: Alice está na Turma A, Bob está na Turma B (não pode ver Turma A)
  const rank1 = await MEM1('GET', `/api/membros/ranking?turma=${t1.corpo.turma.id}`);
  assert.equal(rank1.status, 200);
  assert.equal(rank1.corpo.meu.xp_total, 70);
  assert.equal(rank1.corpo.ranking.length, 1);
  assert.equal(rank1.corpo.ranking[0].email, undefined);
  assert.equal((await MEM2('GET', `/api/membros/ranking?turma=${t1.corpo.turma.id}`)).status, 403);

  const rankAdmin = await ADMIN('GET', '/api/consultoria/ranking');
  assert.equal(rankAdmin.status, 200);
  assert.equal(rankAdmin.corpo.ranking[0].xp_total, 70);
});
