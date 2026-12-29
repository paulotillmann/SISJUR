// Área de Clientes / Consultoria (MVP Fase 1):
// - Isolamento total entre rito_sessao (escritório) e membro_sessao (/clientes)
// - Delegação por Cargos (módulo `consultoria`: sem acesso / só ver / completo)
// - Fluxo senha provisória → primeiro login → trocar_senha obrigatório → troca revoga outra sessão
// - Validação PandaVideo (aceita URL https pandavideo / ID; rejeita outros hosts e HTML/iframe)
// - Vitrine `todos` vs `disponiveis`, curso bloqueado (403 { bloqueado: true }), regra aula única
// - Anexos: bloqueado (403) sem matrícula; download seguro com Content-Disposition: attachment
// - Progresso: marcar aula concluída atualiza % do curso e hero "continuar assistindo"
// - Revogação imediata de matrícula e desativação derrubando membro_sessao
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
let pglite, socket, servidor, base, fecharBanco, docsTmp;

function sessao() {
  let cookie = null;
  return async (metodo, caminho, corpo) => {
    const res = await fetch(`${base}${caminho}`, {
      method: metodo,
      headers: {
        ...(corpo !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
    });
    const sc = res.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    const ct = res.headers.get('content-type') || '';
    if (ct.includes('application/pdf')) {
      return { status: res.status, buffer: Buffer.from(await res.arrayBuffer()), headers: res.headers };
    }
    return { status: res.status, corpo: await res.json().catch(() => null), headers: res.headers };
  };
}

before(async () => {
  docsTmp = await fs.mkdtemp(path.join(os.tmpdir(), 'sisjur-cons-docs-'));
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
    DOCS_PASTA: docsTmp,
    RITO_CHAVE_SEGREDOS: 'chave-de-teste-consultoria-0123456789',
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
  await fs.rm(docsTmp, { recursive: true, force: true }).catch(() => {});
});

const ADMIN = sessao();
const VER = sessao();
const FULL = sessao();
const SEM = sessao();
const MEM1 = sessao();
const MEM2 = sessao();
const ctx = {};

test('setup escritório, cargos delegáveis e validação PandaVideo', async () => {
  const cad = await ADMIN('POST', '/api/auth/cadastro', {
    escritorio: 'Rayane Rodrigues Advocacia',
    nome: 'Rayane Dona',
    email: 'rayane@cons.test',
    senha: 'SenhaForte123',
  });
  assert.equal(cad.status, 201);

  // Criar 3 cargos: sem consultoria, só ver, completo
  const cSem = await ADMIN('POST', '/api/cargos', {
    nome: 'Sem Consultoria', papel_base: 'secretaria', permissoes: { modulos: { radar: ['ver'] }, especiais: [], alcance: 'meus' },
  });
  const cVer = await ADMIN('POST', '/api/cargos', {
    nome: 'Consulta Leitura', papel_base: 'secretaria', permissoes: { modulos: { consultoria: ['ver'] }, especiais: [], alcance: 'meus' },
  });
  const cFull = await ADMIN('POST', '/api/cargos', {
    nome: 'Gestor Consultoria', papel_base: 'secretaria', permissoes: { modulos: { consultoria: ['ver', 'criar', 'editar', 'apagar'] }, especiais: [], alcance: 'meus' },
  });
  assert.equal(cSem.status, 201);
  assert.equal(cVer.status, 201);
  assert.equal(cFull.status, 201);

  for (const [s, nome, cargoId] of [[SEM, 'sem', cSem.corpo.cargo.id], [VER, 'ver', cVer.corpo.cargo.id], [FULL, 'full', cFull.corpo.cargo.id]]) {
    const eq = await ADMIN('POST', '/api/equipe', { nome: `User ${nome}`, email: `${nome}@cons.test`, papel: 'secretaria' });
    assert.equal(eq.status, 201);
    assert.equal((await ADMIN('POST', '/api/cargos/atribuir', { usuario_id: eq.corpo.usuario.id, cargo_id: cargoId })).status, 200);
    assert.equal((await s('POST', '/api/auth/entrar', { email: `${nome}@cons.test`, senha: eq.corpo.senha_provisoria })).status, 200);
  }

  // Permissões de cargo em /api/consultoria/*
  assert.equal((await SEM('GET', '/api/consultoria/resumo')).status, 403);
  assert.equal((await VER('GET', '/api/consultoria/resumo')).status, 200);
  assert.equal((await VER('POST', '/api/consultoria/categorias', { nome: 'Bloqueada' })).status, 403);
  assert.equal((await FULL('POST', '/api/consultoria/categorias', { nome: 'Advogados' })).status, 201);

  // Pegar categoria criada
  const cats = await FULL('GET', '/api/consultoria/categorias');
  assert.equal(cats.status, 200);
  ctx.catId = cats.corpo.categorias[0].id;

  // Criar curso 1 (2 aulas: vídeo PandaVideo + texto) com thumbnail
  const png1x1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const c1 = await FULL('POST', '/api/consultoria/cursos', {
    categoria_id: ctx.catId, titulo: 'Auditoria Trabalhista', descricao: 'Guia prático', publicado: true, exibir_se_bloqueado: true, thumbnail_base64: png1x1,
  });
  assert.equal(c1.status, 201);
  ctx.curso1 = c1.corpo.curso;

  const m1 = await FULL('POST', '/api/consultoria/modulos', { curso_id: ctx.curso1.id, titulo: 'Módulo 1' });
  assert.equal(m1.status, 201);
  ctx.mod1Id = m1.corpo.modulo.id;

  // Rejeitar vídeo fora do PandaVideo/YouTube e HTML cru
  const badUrl = await FULL('POST', '/api/consultoria/aulas', {
    modulo_id: ctx.mod1Id, titulo: 'Inválida', tipo: 'video', video_ref: 'https://vimeo.com/12345678',
  });
  assert.equal(badUrl.status, 400);
  const badHtml = await FULL('POST', '/api/consultoria/aulas', {
    modulo_id: ctx.mod1Id, titulo: 'HTML', tipo: 'video', video_ref: '<iframe src="https://x.com"></iframe>',
  });
  assert.equal(badHtml.status, 400);

  // Aula 1 vídeo PandaVideo válido
  const a1 = await FULL('POST', '/api/consultoria/aulas', {
    modulo_id: ctx.mod1Id,
    titulo: 'Aula 1 Introdução',
    tipo: 'video',
    video_ref: 'https://player-vz-d9f323d3-67f.tv.pandavideo.com.br/embed/?v=12345678-aaaa-bbbb-cccc-123456789012',
    duracao_seg: 600,
  });
  assert.equal(a1.status, 201, JSON.stringify(a1.corpo));
  ctx.aula1 = a1.corpo.aula;

  // Aula 2 texto + anexo PDF
  const a2 = await FULL('POST', '/api/consultoria/aulas', {
    modulo_id: ctx.mod1Id, titulo: 'Contrato de Honorários', tipo: 'texto', conteudo_texto: 'Modelo base.\nSegunda linha.',
  });
  assert.equal(a2.status, 201);
  ctx.aula2 = a2.corpo.aula;

  const pdfBytes = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');
  const ax = await FULL('POST', `/api/consultoria/aulas/${ctx.aula2.id}/anexos`, {
    nome_arquivo: 'modelo-contrato.pdf',
    conteudo_base64: pdfBytes.toString('base64'),
  });
  assert.equal(ax.status, 201);
  ctx.anexoId = ax.corpo.anexo.id;
  ctx.pdfBytes = pdfBytes;

  // Curso 2 (aula única → redirect_aula_slug)
  const c2 = await FULL('POST', '/api/consultoria/cursos', {
    categoria_id: ctx.catId, titulo: 'Workshop Contrato', publicado: true, exibir_se_bloqueado: true,
  });
  assert.equal(c2.status, 201);
  ctx.curso2 = c2.corpo.curso;
  const m2 = await FULL('POST', '/api/consultoria/modulos', { curso_id: ctx.curso2.id, titulo: 'Único' });
  const aUnica = await FULL('POST', '/api/consultoria/aulas', {
    modulo_id: m2.corpo.modulo.id, titulo: 'Workshop Completo', tipo: 'video', video_ref: 'abcd1234-5678-90ef-1234-abcdefabcdef', duracao_seg: 1200,
  });
  assert.equal(aUnica.status, 201);
  ctx.aulaUnica = aUnica.corpo.aula;

  // Curso 4 (aula YouTube — valida youtu.be, watch?v=, shorts e embed nocookie)
  const cYt = await FULL('POST', '/api/consultoria/cursos', {
    categoria_id: ctx.catId, titulo: 'Treinamento YouTube', publicado: true, exibir_se_bloqueado: true,
  });
  assert.equal(cYt.status, 201);
  ctx.cursoYt = cYt.corpo.curso;
  const mYt = await FULL('POST', '/api/consultoria/modulos', { curso_id: ctx.cursoYt.id, titulo: 'Vídeos YT' });
  const aYt = await FULL('POST', '/api/consultoria/aulas', {
    modulo_id: mYt.corpo.modulo.id,
    titulo: 'Aula YouTube',
    tipo: 'video',
    video_ref: 'https://youtu.be/dQw4w9WgXcQ',
    duracao_seg: 212,
  });
  assert.equal(aYt.status, 201, JSON.stringify(aYt.corpo));
  assert.equal(aYt.corpo.aula.video_provedor, 'youtube');
  assert.equal(aYt.corpo.aula.video_ref, 'dQw4w9WgXcQ');
  ctx.aulaYt = aYt.corpo.aula;

  const aYtEdit = await FULL('PATCH', `/api/consultoria/aulas/${ctx.aulaYt.id}`, {
    video_ref: 'https://www.youtube.com/watch?v=9bZkp7q19f0&feature=share',
  });
  assert.equal(aYtEdit.status, 200);
  assert.equal(aYtEdit.corpo.aula.video_provedor, 'youtube');
  assert.equal(aYtEdit.corpo.aula.video_ref, '9bZkp7q19f0');

  const aYtShorts = await FULL('POST', '/api/consultoria/aulas', {
    modulo_id: mYt.corpo.modulo.id,
    titulo: 'Dica Rápida',
    tipo: 'video',
    video_ref: 'https://www.youtube.com/shorts/aqz-KE-bpKQ',
    duracao_seg: 60,
  });
  assert.equal(aYtShorts.status, 201);
  assert.equal(aYtShorts.corpo.aula.video_provedor, 'youtube');
  assert.equal(aYtShorts.corpo.aula.video_ref, 'aqz-KE-bpKQ');

  // Curso 3 (bloqueado para o membro)
  const c3 = await FULL('POST', '/api/consultoria/cursos', {
    categoria_id: ctx.catId, titulo: 'Mentoria Exclusiva', publicado: true, exibir_se_bloqueado: true,
  });
  assert.equal(c3.status, 201);
  ctx.curso3 = c3.corpo.curso;

  // Turma liberando cursos 1, 2 e YouTube (deixa curso 3 bloqueado)
  const turma = await FULL('POST', '/api/consultoria/turmas', { nome: 'Turma Clientes 2026' });
  assert.equal(turma.status, 201);
  ctx.turmaId = turma.corpo.turma.id;
  assert.equal((await FULL('PUT', `/api/consultoria/turmas/${ctx.turmaId}/cursos`, { curso_ids: [ctx.curso1.id, ctx.curso2.id, ctx.cursoYt.id] })).status, 200);
});

test('membro: senha provisória, troca obrigatória, isolamento de cookies e sessões', async () => {
  const criado = await FULL('POST', '/api/consultoria/membros', {
    nome: 'Maria Cliente', email: 'maria@cliente.test', telefone: '11999990000', turma_ids: [ctx.turmaId],
  });
  assert.equal(criado.status, 201, JSON.stringify(criado.corpo));
  ctx.membroId = criado.corpo.membro.id;
  ctx.senhaProv = criado.corpo.senha_provisoria;
  assert.equal(criado.corpo.membro.trocar_senha, true);

  // Sessão do escritório NÃO acessa /api/membros/*
  assert.equal((await ADMIN('GET', '/api/membros/eu')).status, 401);
  assert.equal((await ADMIN('GET', '/api/membros/vitrine')).status, 401);

  // Login do membro em duas sessões independentes (MEM1 e MEM2)
  const l1 = await MEM1('POST', '/api/membros/auth/entrar', { email: 'maria@cliente.test', senha: ctx.senhaProv });
  assert.equal(l1.status, 200);
  assert.equal(l1.corpo.membro.trocar_senha, true);
  assert.ok(String(l1.headers.get('set-cookie')).includes('membro_sessao='));
  const l2 = await MEM2('POST', '/api/membros/auth/entrar', { email: 'maria@cliente.test', senha: ctx.senhaProv });
  assert.equal(l2.status, 200);

  // Sessão de membro NÃO acessa nenhuma rota do escritório
  assert.equal((await MEM1('GET', '/api/eu')).status, 401);
  assert.equal((await MEM1('GET', '/api/clientes')).status, 401);
  assert.equal((await MEM1('GET', '/api/processos')).status, 401);
  assert.equal((await MEM1('GET', '/api/consultoria/membros')).status, 401);

  // Troca de senha no primeiro acesso derruba MEM2
  const troca = await MEM1('POST', '/api/membros/eu/senha', { nova: 'NovaSenha123' });
  assert.equal(troca.status, 200);
  assert.equal((await MEM1('GET', '/api/membros/eu')).corpo.membro.trocar_senha, false);
  assert.equal((await MEM2('GET', '/api/membros/eu')).status, 401);

  // Atualizar perfil (sem tocar no escritório)
  const patch = await MEM1('PATCH', '/api/membros/eu', { bio: 'Diretora de RH', fuso_horario: 'America/Sao_Paulo' });
  assert.equal(patch.status, 200);
  assert.equal(patch.corpo.membro.bio, 'Diretora de RH');
});

test('vitrine, bloqueio silencioso (403), aula única, anexo seguro e progresso', async () => {
  // Vitrine todos mostra 4 cursos (1 bloqueado); disponiveis mostra 3
  const vt = await MEM1('GET', '/api/membros/vitrine?filtro=todos');
  assert.equal(vt.status, 200);
  assert.equal(vt.corpo.categorias[0].cursos.length, 4);
  const bloqueadoCard = vt.corpo.categorias[0].cursos.find((c) => c.id === ctx.curso3.id);
  assert.equal(bloqueadoCard.bloqueado, true);

  const vd = await MEM1('GET', '/api/membros/vitrine?filtro=disponiveis');
  assert.equal(vd.status, 200);
  assert.equal(vd.corpo.categorias[0].cursos.length, 3);

  // Curso bloqueado responde 403 { bloqueado: true }
  const cBloq = await MEM1('GET', `/api/membros/cursos/${ctx.curso3.slug}`);
  assert.equal(cBloq.status, 403);
  assert.equal(cBloq.corpo.bloqueado, true);

  // Curso aula única devolve redirect_aula_slug
  const cUnico = await MEM1('GET', `/api/membros/cursos/${ctx.curso2.slug}`);
  assert.equal(cUnico.status, 200);
  assert.equal(cUnico.corpo.redirect_aula_slug, ctx.aulaUnica.slug);

  // Aula 1 vídeo PandaVideo
  const a1 = await MEM1('GET', `/api/membros/cursos/${ctx.curso1.slug}/aulas/${ctx.aula1.slug}`);
  assert.equal(a1.status, 200);
  assert.equal(a1.corpo.aula.video_provedor, 'pandavideo');
  assert.match(a1.corpo.aula.embed_url, /^https:\/\/player-vz-d9f323d3-67f\.tv\.pandavideo\.com\.br\/embed\/\?v=12345678-aaaa-bbbb-cccc-123456789012/);
  assert.equal(a1.corpo.playlist.length, 2);
  assert.equal(a1.corpo.proxima.slug, ctx.aula2.slug);

  // Aula YouTube gera embed youtube-nocookie com start= quando ?t= informado
  const aYtResp = await MEM1('GET', `/api/membros/cursos/${ctx.cursoYt.slug}/aulas/${ctx.aulaYt.slug}?t=95`);
  assert.equal(aYtResp.status, 200);
  assert.equal(aYtResp.corpo.aula.video_provedor, 'youtube');
  assert.match(aYtResp.corpo.aula.embed_url, /^https:\/\/www\.youtube-nocookie\.com\/embed\/9bZkp7q19f0\?/);
  assert.match(aYtResp.corpo.aula.embed_url, /start=95/);

  // Salvar posição parcial (aparece em "continuar assistindo")
  const pPos = await MEM1('POST', `/api/membros/aulas/${ctx.aula1.id}/progresso`, { posicao_seg: 185, concluida: false });
  assert.equal(pPos.status, 200);
  const vtCont = await MEM1('GET', '/api/membros/vitrine');
  assert.equal(vtCont.corpo.continuar.aula_slug, ctx.aula1.slug);
  assert.equal(vtCont.corpo.continuar.posicao_seg, 185);
  assert.equal(vtCont.corpo.continuar.thumbnail_url, `/api/membros/cursos/${ctx.curso1.id}/thumbnail`);
  const thResp = await MEM1('GET', vtCont.corpo.continuar.thumbnail_url);
  assert.equal(thResp.status, 200);
  assert.equal(thResp.headers.get('content-type'), 'image/png');
  assert.match(thResp.headers.get('content-disposition') || '', /^inline;/);

  // Concluir aula 1 → 50%; concluir aula 2 → 100%
  const p1 = await MEM1('POST', `/api/membros/aulas/${ctx.aula1.id}/progresso`, { concluida: true });
  assert.equal(p1.status, 200);
  assert.equal(p1.corpo.progresso_curso.pct, 50);

  const p2 = await MEM1('POST', `/api/membros/aulas/${ctx.aula2.id}/progresso`, { concluida: true });
  assert.equal(p2.status, 200);
  assert.equal(p2.corpo.progresso_curso.pct, 100);

  // Download seguro do anexo PDF
  const dl = await MEM1('GET', `/api/membros/anexos/${ctx.anexoId}/download`);
  assert.equal(dl.status, 200);
  assert.match(String(dl.headers.get('content-disposition')), /^attachment; filename="modelo-contrato\.pdf"/);
  assert.deepEqual(dl.buffer, ctx.pdfBytes);
});

test('revogação imediata de matrícula e desativação de membro', async () => {
  // Revogar matrícula da turma → curso e anexo retornam 403 imediatamente
  assert.equal((await FULL('DELETE', `/api/consultoria/turmas/${ctx.turmaId}/matriculas/${ctx.membroId}`, {})).status, 200);
  assert.equal((await MEM1('GET', `/api/membros/cursos/${ctx.curso1.slug}`)).status, 403);
  assert.equal((await MEM1('GET', `/api/membros/anexos/${ctx.anexoId}/download`)).status, 403);

  // Desativar membro → sessão MEM1 é derrubada imediatamente (401)
  assert.equal((await FULL('PATCH', `/api/consultoria/membros/${ctx.membroId}`, { ativo: false })).status, 200);
  assert.equal((await MEM1('GET', '/api/membros/eu')).status, 401);
});
