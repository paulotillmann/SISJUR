// Área de Clientes / Consultoria — Fase 2 (Engajamento e Busca):
// - Comentários isolados por turma (membro de Turma B NÃO vê nem responde comentário de Turma A → 404)
// - Moderação no SISJUS (responder como equipe + soft-delete + notificação in-app)
// - Notificações (visitar não marca como lida; ler-todas zera contador)
// - Avaliação 1–5 e Favoritos (toggle + aparece em busca?tipo=favoritos)
// - Atendimento interno (bloqueia curso não liberado; resposta gera notificação)
// - Busca global facetada + transcrições VTT com deep-link ?t= (sem acento e sem vazar curso bloqueado)
// - Delegação por Cargos (só ver → 403 ao responder/excluir/importar transcrição)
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
    return { status: res.status, corpo: await res.json().catch(() => null) };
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
    RITO_CHAVE_SEGREDOS: 'chave-de-teste-cons-fase2-0123456789',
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
const SO_VER = sessao();
const MEM_A = sessao();
const MEM_B = sessao();
const ctx = {};

test('setup: turmas A e B no mesmo curso, curso bloqueado e membros', async () => {
  assert.equal((await ADMIN('POST', '/api/auth/cadastro', {
    escritorio: 'Consultoria Fase 2', nome: 'Dona', email: 'dona@f2.test', senha: 'SenhaForte123',
  })).status, 201);

  const cargoVer = await ADMIN('POST', '/api/cargos', {
    nome: 'Consultoria Ver', papel_base: 'secretaria', permissoes: { modulos: { consultoria: ['ver'] }, especiais: [], alcance: 'meus' },
  });
  const eq = await ADMIN('POST', '/api/equipe', { nome: 'Leitor', email: 'ver@f2.test', papel: 'secretaria' });
  await ADMIN('POST', '/api/cargos/atribuir', { usuario_id: eq.corpo.usuario.id, cargo_id: cargoVer.corpo.cargo.id });
  assert.equal((await SO_VER('POST', '/api/auth/entrar', { email: 'ver@f2.test', senha: eq.corpo.senha_provisoria })).status, 200);

  const cat = await ADMIN('POST', '/api/consultoria/categorias', { nome: 'Trabalhista' });
  const c1 = await ADMIN('POST', '/api/consultoria/cursos', { categoria_id: cat.corpo.categoria.id, titulo: 'Auditoria Prática', publicado: true });
  const cBloq = await ADMIN('POST', '/api/consultoria/cursos', { categoria_id: cat.corpo.categoria.id, titulo: 'Curso Secreto Rescisão', publicado: true, exibir_se_bloqueado: true });
  ctx.curso1 = c1.corpo.curso;
  ctx.cursoBloq = cBloq.corpo.curso;

  const mo = await ADMIN('POST', '/api/consultoria/modulos', { curso_id: ctx.curso1.id, titulo: 'Módulo Principal' });
  const a1 = await ADMIN('POST', '/api/consultoria/aulas', {
    modulo_id: mo.corpo.modulo.id, titulo: 'Aula Rescisão', tipo: 'video', video_ref: 'https://youtu.be/dQw4w9WgXcQ', duracao_seg: 1200,
  });
  ctx.aula1 = a1.corpo.aula;

  const tA = await ADMIN('POST', '/api/consultoria/turmas', { nome: 'Turma A' });
  const tB = await ADMIN('POST', '/api/consultoria/turmas', { nome: 'Turma B' });
  ctx.turmaA = tA.corpo.turma.id;
  ctx.turmaB = tB.corpo.turma.id;
  await ADMIN('PUT', `/api/consultoria/turmas/${ctx.turmaA}/cursos`, { curso_ids: [ctx.curso1.id] });
  await ADMIN('PUT', `/api/consultoria/turmas/${ctx.turmaB}/cursos`, { curso_ids: [ctx.curso1.id] });

  const mA = await ADMIN('POST', '/api/consultoria/membros', { nome: 'Alice', email: 'alice@f2.test', turma_ids: [ctx.turmaA] });
  const mB = await ADMIN('POST', '/api/consultoria/membros', { nome: 'Bruno', email: 'bruno@f2.test', turma_ids: [ctx.turmaB] });
  ctx.membroA = mA.corpo.membro.id;
  ctx.membroB = mB.corpo.membro.id;

  assert.equal((await MEM_A('POST', '/api/membros/auth/entrar', { email: 'alice@f2.test', senha: mA.corpo.senha_provisoria })).status, 200);
  await MEM_A('POST', '/api/membros/eu/senha', { nova: 'SenhaAlice123' });
  assert.equal((await MEM_B('POST', '/api/membros/auth/entrar', { email: 'bruno@f2.test', senha: mB.corpo.senha_provisoria })).status, 200);
  await MEM_B('POST', '/api/membros/eu/senha', { nova: 'SenhaBruno123' });
});

test('comentários isolados por turma + moderação + notificações', async () => {
  // Alice comenta na Turma A
  const cA = await MEM_A('POST', `/api/membros/aulas/${ctx.aula1.id}/comentarios`, { texto: 'Dúvida exclusiva da Turma A' });
  assert.equal(cA.status, 201);
  assert.equal(cA.corpo.comentario.turma_id, ctx.turmaA);
  ctx.comAId = cA.corpo.comentario.id;

  // Bruno (Turma B) NÃO vê comentário da Alice e leva 404 ao tentar responder
  const listaB = await MEM_B('GET', `/api/membros/aulas/${ctx.aula1.id}/comentarios?aba=recentes`);
  assert.equal(listaB.status, 200);
  assert.equal(listaB.corpo.comentarios.length, 0);

  const invadir = await MEM_B('POST', `/api/membros/aulas/${ctx.aula1.id}/comentarios`, {
    parent_id: ctx.comAId, texto: 'Tentando responder outra turma',
  });
  assert.equal(invadir.status, 404);

  // Cargo só-ver lê comentários mas recebe 403 ao responder ou excluir
  assert.equal((await SO_VER('GET', '/api/consultoria/comentarios')).status, 200);
  assert.equal((await SO_VER('POST', `/api/consultoria/comentarios/${ctx.comAId}/responder`, { texto: 'Não pode' })).status, 403);
  assert.equal((await SO_VER('DELETE', `/api/consultoria/comentarios/${ctx.comAId}`)).status, 403);

  // Equipe responde Alice → Alice vê resposta + notificação não lida
  const respEq = await ADMIN('POST', `/api/consultoria/comentarios/${ctx.comAId}/responder`, { texto: 'Ótima dúvida, Alice!' });
  assert.equal(respEq.status, 201);

  const listaA = await MEM_A('GET', `/api/membros/aulas/${ctx.aula1.id}/comentarios?aba=meus`);
  assert.equal(listaA.corpo.comentarios.length, 1);
  assert.equal(listaA.corpo.comentarios[0].respostas.length, 1);
  assert.equal(listaA.corpo.comentarios[0].respostas[0].autor_tipo, 'equipe');

  // Visitar /notificacoes não marca como lida; ler-todas zera
  const n1 = await MEM_A('GET', '/api/membros/notificacoes');
  assert.equal(n1.status, 200);
  assert.ok(n1.corpo.nao_lidas >= 2); // matrícula + resposta comentário
  const n2 = await MEM_A('GET', '/api/membros/notificacoes');
  assert.equal(n2.corpo.nao_lidas, n1.corpo.nao_lidas);
  const ler = await MEM_A('POST', '/api/membros/notificacoes/ler-todas');
  assert.equal(ler.corpo.nao_lidas, 0);
});

test('avaliação 1–5, favoritos e atendimento interno', async () => {
  const av = await MEM_A('POST', `/api/membros/aulas/${ctx.aula1.id}/avaliacao`, { avaliacao: 5 });
  assert.equal(av.status, 200);
  assert.equal(av.corpo.avaliacao, 5);

  const favOn = await MEM_A('POST', `/api/membros/aulas/${ctx.aula1.id}/favorito`);
  assert.equal(favOn.corpo.favoritada, true);

  const det = await MEM_A('GET', `/api/membros/cursos/${ctx.curso1.slug}/aulas/${ctx.aula1.slug}`);
  assert.equal(det.corpo.progresso_aula.avaliacao, 5);
  assert.equal(det.corpo.favoritada, true);

  // Busca favoritos
  const bFav = await MEM_A('GET', '/api/membros/busca?tipo=favoritos');
  assert.equal(bFav.status, 200);
  assert.equal(bFav.corpo.contagens.favoritos, 1);

  // Atendimento recusa curso bloqueado (403)
  assert.equal((await MEM_A('POST', '/api/membros/atendimento', {
    curso_id: ctx.cursoBloq.id, mensagem: 'Quero acesso',
  })).status, 403);

  // Atendimento válido → equipe responde → membro vê resposta + notificação
  const at = await MEM_A('POST', '/api/membros/atendimento', {
    curso_id: ctx.curso1.id, mensagem: 'Preciso de ajuda no módulo 1.',
  });
  assert.equal(at.status, 201);
  assert.equal((await SO_VER('POST', `/api/consultoria/atendimentos/${at.corpo.atendimento.id}/responder`, { resposta: 'Nope' })).status, 403);

  const respAt = await ADMIN('POST', `/api/consultoria/atendimentos/${at.corpo.atendimento.id}/responder`, {
    resposta: 'Olá Alice, segue a orientação.',
  });
  assert.equal(respAt.status, 200);
  const hist = await MEM_A('GET', '/api/membros/atendimento');
  assert.equal(hist.corpo.atendimentos[0].status, 'respondida');
  assert.equal(hist.corpo.atendimentos[0].resposta, 'Olá Alice, segue a orientação.');
  assert.equal((await MEM_A('GET', '/api/membros/eu')).corpo.membro.notificacoes_nao_lidas, 1);
});

test('transcrição VTT e busca full-text sem acento com deep-link ?t= sem vazar curso bloqueado', async () => {
  const vtt = [
    'WEBVTT',
    '',
    '00:00:05.000 --> 00:00:12.000',
    'Bem-vindos ao treinamento de auditoria trabalhista.',
    '',
    '00:14:55.000 --> 00:15:08.000',
    'Aqui explicamos o cálculo de rescisão indireta na prática.',
  ].join('\n');

  assert.equal((await SO_VER('PUT', `/api/consultoria/aulas/${ctx.aula1.id}/transcricao`, { conteudo: vtt })).status, 403);
  const up = await ADMIN('PUT', `/api/consultoria/aulas/${ctx.aula1.id}/transcricao`, { conteudo: vtt });
  assert.equal(up.status, 200);
  assert.equal(up.corpo.total_segmentos, 2);

  // Busca sem acento "calculo indireta" → acha via transcrição em 14:55 (895s)
  const b1 = await MEM_A('GET', '/api/membros/busca?q=calculo+indireta');
  assert.equal(b1.status, 200);
  assert.equal(b1.corpo.contagens.aulas, 1);
  assert.equal(b1.corpo.itens[0].trechos[0].inicio_seg, 895);

  // Busca "rescisao" nunca pode vazar o curso bloqueado "Curso Secreto Rescisão"
  const b2 = await MEM_A('GET', '/api/membros/busca?q=rescisao');
  assert.equal(b2.status, 200);
  assert.equal(b2.corpo.contagens.cursos, 0);
  assert.equal(b2.corpo.contagens.aulas, 1);
});
