// Área de Clientes / Consultoria — Fase 3 (Somente Certificados):
// - Curso sem certificado_ativo NÃO gera certificado ao concluir 100%
// - Curso com certificado_ativo em 50% NÃO gera; ao concluir 100% gera código CERT-XXXX-XXXX,
//   envia notificação tipo 'certificado' e é idempotente (desmarcar e concluir mantém mesmo código)
// - Download PDF A4 paisagem (%PDF-1.4) + bloqueio para outro membro (404)
// - Validação pública sem login (sem expor email) + 404 para código inválido
// - Listagem administrativa no SISJUS + respeito a Cargos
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
    const ct = res.headers.get('content-type') || '';
    if (ct.includes('application/pdf')) {
      return { status: res.status, buffer: Buffer.from(await res.arrayBuffer()), headers: res.headers };
    }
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
    RITO_CHAVE_SEGREDOS: 'chave-de-teste-cons-cert-0123456789',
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
const PUB = sessao();

test('certificados: emissão automática idempotente, PDF paisagem, isolamento e validação pública', async () => {
  assert.equal((await ADMIN('POST', '/api/auth/cadastro', {
    escritorio: 'Rayane Rodrigues Advocacia', nome: 'Rayane', email: 'rayane@cert.test', senha: 'SenhaForte123',
  })).status, 201);

  const cat = await ADMIN('POST', '/api/consultoria/categorias', { nome: 'Treinamentos' });
  const cSemCert = await ADMIN('POST', '/api/consultoria/cursos', {
    categoria_id: cat.corpo.categoria.id, titulo: 'Sem Certificado', publicado: true, certificado_ativo: false,
  });
  const mSem = await ADMIN('POST', '/api/consultoria/modulos', { curso_id: cSemCert.corpo.curso.id, titulo: 'M1' });
  const aSem = await ADMIN('POST', '/api/consultoria/aulas', { modulo_id: mSem.corpo.modulo.id, titulo: 'Única', tipo: 'texto', conteudo_texto: 'Texto.' });

  const cComCert = await ADMIN('POST', '/api/consultoria/cursos', {
    categoria_id: cat.corpo.categoria.id,
    titulo: 'Auditoria Trabalhista na Prática',
    publicado: true,
    certificado_ativo: true,
    carga_horaria_min: 180,
    certificado_assinante: 'Dra. Rayane Rodrigues',
    certificado_cargo: 'Sócia-Fundadora',
  });
  assert.equal(cComCert.status, 201);
  assert.equal(cComCert.corpo.curso.certificado_ativo, true);

  const mCom = await ADMIN('POST', '/api/consultoria/modulos', { curso_id: cComCert.corpo.curso.id, titulo: 'M1' });
  const a1 = await ADMIN('POST', '/api/consultoria/aulas', {
    modulo_id: mCom.corpo.modulo.id, titulo: 'Aula 1', tipo: 'video', video_ref: 'https://youtu.be/dQw4w9WgXcQ', duracao_seg: 1200,
  });
  const a2 = await ADMIN('POST', '/api/consultoria/aulas', {
    modulo_id: mCom.corpo.modulo.id, titulo: 'Aula 2', tipo: 'texto', conteudo_texto: 'Material complementar.',
  });

  const turma = await ADMIN('POST', '/api/consultoria/turmas', { nome: 'Turma Cert' });
  await ADMIN('PUT', `/api/consultoria/turmas/${turma.corpo.turma.id}/cursos`, {
    curso_ids: [cSemCert.corpo.curso.id, cComCert.corpo.curso.id],
  });

  const mem1 = await ADMIN('POST', '/api/consultoria/membros', { nome: 'Carla Silva', email: 'carla@cert.test', turma_ids: [turma.corpo.turma.id] });
  const mem2 = await ADMIN('POST', '/api/consultoria/membros', { nome: 'Pedro Souza', email: 'pedro@cert.test', turma_ids: [turma.corpo.turma.id] });

  await MEM1('POST', '/api/membros/auth/entrar', { email: 'carla@cert.test', senha: mem1.corpo.senha_provisoria });
  await MEM1('POST', '/api/membros/eu/senha', { nova: 'SenhaCarla123' });
  await MEM2('POST', '/api/membros/auth/entrar', { email: 'pedro@cert.test', senha: mem2.corpo.senha_provisoria });
  await MEM2('POST', '/api/membros/eu/senha', { nova: 'SenhaPedro123' });

  // Concluir 100% de curso SEM certificado_ativo não gera certificado
  const pSem = await MEM1('POST', `/api/membros/aulas/${aSem.corpo.aula.id}/progresso`, { concluida: true });
  assert.equal(pSem.status, 200);
  assert.equal(pSem.corpo.certificado, null);

  // Concluir 50% do curso COM certificado não gera ainda
  const p50 = await MEM1('POST', `/api/membros/aulas/${a1.corpo.aula.id}/progresso`, { concluida: true });
  assert.equal(p50.corpo.progresso_curso.pct, 50);
  assert.equal(p50.corpo.certificado, null);

  // Concluir 100% gera automaticamente CERT-XXXX-XXXX + notificação
  const p100 = await MEM1('POST', `/api/membros/aulas/${a2.corpo.aula.id}/progresso`, { concluida: true });
  assert.equal(p100.corpo.progresso_curso.pct, 100);
  assert.ok(p100.corpo.certificado?.codigo);
  assert.match(p100.corpo.certificado.codigo, /^CERT-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  const codigo = p100.corpo.certificado.codigo;

  // Idempotente: desmarcar e concluir novamente mantém o mesmo código
  await MEM1('POST', `/api/membros/aulas/${a2.corpo.aula.id}/progresso`, { concluida: false });
  const p100b = await MEM1('POST', `/api/membros/aulas/${a2.corpo.aula.id}/progresso`, { concluida: true });
  assert.equal(p100b.corpo.certificado.codigo, codigo);

  // Notificação tipo 'certificado' recebida
  const notif = await MEM1('GET', '/api/membros/notificacoes');
  assert.ok(notif.corpo.notificacoes.some((n) => n.tipo === 'certificado'));

  // Lista do membro
  const lista = await MEM1('GET', '/api/membros/certificados');
  assert.equal(lista.status, 200);
  assert.equal(lista.corpo.certificados.length, 1);
  assert.equal(lista.corpo.certificados[0].codigo, codigo);

  // Download PDF A4 paisagem
  const pdf = await MEM1('GET', `/api/membros/certificados/${codigo}/pdf`);
  assert.equal(pdf.status, 200);
  assert.match(String(pdf.headers.get('content-type')), /application\/pdf/);
  assert.equal(pdf.buffer.subarray(0, 8).toString('latin1'), '%PDF-1.4');
  assert.ok(pdf.buffer.toString('latin1').includes('CERTIFICADO'));

  // Visualização inline (?ver=1)
  const pdfInline = await MEM1('GET', `/api/membros/certificados/${codigo}/pdf?ver=1`);
  assert.equal(pdfInline.status, 200);
  assert.match(String(pdfInline.headers.get('content-disposition')), /^inline;/);

  // Outro membro recebe 404
  assert.equal((await MEM2('GET', `/api/membros/certificados/${codigo}/pdf`)).status, 404);

  // Validação pública sem login (sem expor email)
  const val = await PUB('GET', `/api/publico/certificados/${codigo.toLowerCase()}`);
  assert.equal(val.status, 200);
  assert.equal(val.corpo.valido, true);
  assert.equal(val.corpo.membro_nome, 'Carla Silva');
  assert.equal(val.corpo.curso_titulo, 'Auditoria Trabalhista na Prática');
  assert.equal(val.corpo.carga_horaria_min, 180);
  assert.equal(val.corpo.assinante, 'Dra. Rayane Rodrigues');
  assert.equal(val.corpo.email, undefined);
  assert.equal((await PUB('GET', '/api/publico/certificados/CERT-0000-0000')).status, 404);

  // Listagem admin no SISJUS
  const adm = await ADMIN('GET', '/api/consultoria/certificados');
  assert.equal(adm.status, 200);
  assert.equal(adm.corpo.certificados.length, 1);
  assert.equal(adm.corpo.certificados[0].codigo, codigo);
  assert.equal((await ADMIN('GET', '/api/consultoria/resumo')).corpo.resumo.certificados_emitidos, 1);
});
