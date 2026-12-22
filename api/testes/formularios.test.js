// Formulários e questionários para envio via link ao cliente:
// - CRUD de modelos com blocos informativos e os 4 tipos de campos
// - Isolamento entre escritórios (RLS fail-closed)
// - Snapshot das perguntas no envio (editar modelo não altera envio existente)
// - Verificação pelos 3 primeiros dígitos do CPF/CNPJ + trava contra força bruta
// - Acesso direto quando o cliente não tem CPF/CNPJ
// - Aceite obrigatório LGPD, validação das respostas e envio único
// - Integração com Radar/Notificações (visto_em)
// - PDF gerado no servidor (%PDF-1.4) e salvamento em Documentos (sem duplicar)
// - Envio pelo módulo interno de WhatsApp (bloqueia sem autorização; envia com simulador conectado)
// - Cancelamento e expiração de links
// - Exportação e anonimização LGPD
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

async function pub(metodo, caminho, corpo) {
  const res = await fetch(`${base}${caminho}`, {
    method: metodo,
    headers: corpo !== undefined ? { 'Content-Type': 'application/json' } : {},
    body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
  });
  return { status: res.status, corpo: await res.json().catch(() => null), headers: res.headers };
}

before(async () => {
  docsTmp = await fs.mkdtemp(path.join(os.tmpdir(), 'sisjur-form-docs-'));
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
    WA_SIMULADOR_MS: '0',
    IA_PROVEDOR: 'nenhum',
    DOCS_PASTA: docsTmp,
    RITO_URL_PUBLICA: 'https://app.sisjur.test',
    RITO_CHAVE_SEGREDOS: 'chave-de-teste-formularios-0123456789',
  });
  delete process.env.DATAJUD_API_KEY;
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
  await new Promise((ok) => setTimeout(ok, 200));
  await new Promise((ok) => servidor?.close(ok));
  await fecharBanco?.();
  await socket?.stop();
  await pglite?.close();
  if (docsTmp) await fs.rm(docsTmp, { recursive: true, force: true }).catch(() => {});
});

const A = sessao();
const B = sessao();

// CPF válido de teste: 52998224725 (prefixo: 529)
const CPF_VALIDO = '52998224725';

test('formularios: ciclo completo, verificação CPF, trava, snapshot, WhatsApp interno, PDF, Documentos, Radar e LGPD', async () => {
  assert.equal((await A('POST', '/api/auth/cadastro', { escritorio: 'Escritório Alfa', nome: 'Ana', email: 'ana@form.test', senha: 'SenhaForte123' })).status, 201);
  assert.equal((await B('POST', '/api/auth/cadastro', { escritorio: 'Escritório Beta', nome: 'Beto', email: 'beto@form.test', senha: 'SenhaForte123' })).status, 201);

  // Clientes: um com CPF e WhatsApp autorizado; outro sem CPF e sem WhatsApp autorizado
  const cli1Res = await A('POST', '/api/clientes', {
    nome: 'Maria Silva', tipo_pessoa: 'PF', cpf_cnpj: CPF_VALIDO, telefone: '11999990001', whatsapp_autorizado: true,
  });
  assert.equal(cli1Res.status, 201, JSON.stringify(cli1Res.corpo));
  const cli1 = cli1Res.corpo.cliente;

  const cli2Res = await A('POST', '/api/clientes', {
    nome: 'João Souza', tipo_pessoa: 'PF', telefone: '11999990002', whatsapp_autorizado: false,
  });
  assert.equal(cli2Res.status, 201);
  const cli2 = cli2Res.corpo.cliente;

  // Lista de clientes deve informar whatsapp_autorizado para o seletor do modal de envio
  const listaCli = await A('GET', '/api/clientes');
  assert.equal(listaCli.status, 200);
  assert.equal(listaCli.corpo.clientes.find((c) => c.id === cli1.id)?.whatsapp_autorizado, true);
  assert.equal(listaCli.corpo.clientes.find((c) => c.id === cli2.id)?.whatsapp_autorizado, false);

  // Validação: modelo sem perguntas é recusado
  assert.equal((await A('POST', '/api/formularios/modelos', {
    titulo: 'Só texto',
    itens: [{ tipo: 'texto', titulo: 'Aviso', descricao: 'Sem perguntas' }],
  })).status, 400);

  // Cria modelo com bloco informativo + 4 tipos de campos
  const itensModelo = [
    { id: 'info1', tipo: 'texto', titulo: 'Orientações iniciais', descricao: 'Preencha com atenção.' },
    { id: 'q_aberta', tipo: 'aberto', titulo: 'Descreva o ocorrido', descricao: 'Resuma os fatos.', obrigatorio: true, longo: true },
    { id: 'q_marc', tipo: 'marcacao', titulo: 'Quais documentos possui?', obrigatorio: true, opcoes: ['RG', 'CPF', 'Contrato'] },
    { id: 'q_sel', tipo: 'selecao', titulo: 'Melhor turno para contato', obrigatorio: true, opcoes: ['Manhã', 'Tarde'] },
    { id: 'q_bool', tipo: 'booleano', titulo: 'Possui testemunhas?', obrigatorio: true, estilo: 'sim_nao' },
  ];
  const mRes = await A('POST', '/api/formularios/modelos', {
    titulo: 'Questionário Inicial',
    descricao: 'Ficha de levantamento do caso.',
    itens: itensModelo,
  });
  assert.equal(mRes.status, 201, JSON.stringify(mRes.corpo));
  const modelo = mRes.corpo.modelo;
  assert.equal(modelo.itens.length, 5);

  // Isolamento RLS: escritório B não enxerga nem edita o modelo do escritório A
  assert.equal((await B('GET', '/api/formularios/modelos')).corpo.modelos.length, 0);
  assert.equal((await B('GET', `/api/formularios/modelos/${modelo.id}`)).status, 404);
  assert.equal((await B('PATCH', `/api/formularios/modelos/${modelo.id}`, { titulo: 'Hack' })).status, 404);

  // Duplicar modelo
  const dupRes = await A('POST', `/api/formularios/modelos/${modelo.id}/duplicar`, {});
  assert.equal(dupRes.status, 201);
  assert.match(dupRes.corpo.modelo.titulo, /cópia/);
  assert.equal((await A('DELETE', `/api/formularios/modelos/${dupRes.corpo.modelo.id}`, {})).status, 200);

  // Conecta simulador do WhatsApp interno para escritório A
  const waMod = await import('../src/whatsapp.js');
  const contaA = (await A('GET', '/api/eu')).corpo.conta.id;
  await waMod.conectarSimulador(contaA);
  const stWa = await A('GET', '/api/formularios/whatsapp-status');
  assert.equal(stWa.status, 200);
  assert.equal(stWa.corpo.conectado, true);

  // Envio para cliente 1 com WhatsApp interno ligado
  const envio1Res = await A('POST', '/api/formularios/envios', {
    modelo_id: modelo.id,
    cliente_id: cli1.id,
    validade_dias: 10,
    enviar_whatsapp: true,
  });
  assert.equal(envio1Res.status, 201, JSON.stringify(envio1Res.corpo));
  const envio1 = envio1Res.corpo.envio;
  assert.equal(envio1Res.corpo.whatsapp.enviado, true);
  assert.match(envio1.link, /^https:\/\/app\.sisjur\.test\/#\/formulario\//);
  const token1 = envio1.caminho_publico.split('/').pop();

  // Isolamento RLS em envios
  assert.equal((await B('GET', `/api/formularios/envios/${envio1.id}`)).status, 404);
  assert.equal((await B('GET', `/api/formularios/envios/${envio1.id}/pdf`)).status, 404);

  // Snapshot: editar o modelo depois NÃO altera o envio já criado
  assert.equal((await A('PATCH', `/api/formularios/modelos/${modelo.id}`, { titulo: 'Questionário Renomeado' })).status, 200);
  const envio1Det = await A('GET', `/api/formularios/envios/${envio1.id}`);
  assert.equal(envio1Det.corpo.envio.titulo, 'Questionário Inicial');

  // Envio para cliente 2 (sem CPF, sem autorização WhatsApp): bloqueia envio automático mas cria link
  const envio2Res = await A('POST', '/api/formularios/envios', {
    modelo_id: modelo.id,
    cliente_id: cli2.id,
    enviar_whatsapp: true,
  });
  assert.equal(envio2Res.status, 201);
  assert.equal(envio2Res.corpo.whatsapp.enviado, false);
  assert.match(envio2Res.corpo.whatsapp.erro, /não autorizou/);
  const envio2 = envio2Res.corpo.envio;
  const token2 = envio2.caminho_publico.split('/').pop();

  // Reenviar WhatsApp diretamente sem autorização deve retornar 409
  assert.equal((await A('POST', `/api/formularios/envios/${envio2.id}/enviar-whatsapp`, {})).status, 409);

  // Página pública de cliente 1 (COM CPF): não vaza perguntas antes de verificar
  const pubGet1 = await pub('GET', `/api/publico/formularios/${token1}`);
  assert.equal(pubGet1.status, 200);
  assert.equal(pubGet1.corpo.estado, 'verificacao');
  assert.equal(pubGet1.corpo.escritorio, 'Escritório Alfa');
  assert.equal(pubGet1.corpo.primeiro_nome, 'Maria');
  assert.equal(pubGet1.corpo.itens, undefined);

  // Prefixo errado retorna 403
  assert.equal((await pub('POST', `/api/publico/formularios/${token1}/verificar`, { prefixo: '000' })).status, 403);
  // Tentar responder direto sem prefixo válido também falha
  assert.equal((await pub('POST', `/api/publico/formularios/${token1}/responder`, {
    prefixo: '000', consentimento: true, respostas: {},
  })).status, 403);

  // Prefixo correto (529) desbloqueia perguntas
  const verOk = await pub('POST', `/api/publico/formularios/${token1}/verificar`, { prefixo: '529' });
  assert.equal(verOk.status, 200);
  assert.equal(verOk.corpo.estado, 'aberto');
  assert.equal(verOk.corpo.itens.length, 5);

  // Sem consentimento LGPD recusa
  assert.equal((await pub('POST', `/api/publico/formularios/${token1}/responder`, {
    prefixo: '529',
    consentimento: false,
    respostas: { q_aberta: 'Fui demitida sem aviso.', q_marc: ['RG', 'Contrato'], q_sel: 'Manhã', q_bool: true },
  })).status, 400);

  // Opção inválida em marcação recusa
  assert.equal((await pub('POST', `/api/publico/formularios/${token1}/responder`, {
    prefixo: '529',
    consentimento: true,
    respostas: { q_aberta: 'Fui demitida sem aviso.', q_marc: ['Inexistente'], q_sel: 'Manhã', q_bool: true },
  })).status, 400);

  // Submissão válida
  const respOk = await pub('POST', `/api/publico/formularios/${token1}/responder`, {
    prefixo: '529',
    consentimento: true,
    respostas: { q_aberta: 'Fui demitida sem aviso prévio em março.', q_marc: ['RG', 'Contrato'], q_sel: 'Manhã', q_bool: true },
  });
  assert.equal(respOk.status, 200, JSON.stringify(respOk.corpo));

  // Envio único: token foi limpo e não abre mais
  assert.equal((await pub('GET', `/api/publico/formularios/${token1}`)).status, 404);
  assert.equal((await pub('POST', `/api/publico/formularios/${token1}/responder`, {
    prefixo: '529', consentimento: true, respostas: {},
  })).status, 404);

  // Aparece no Radar e nas Notificações como 'formulario'
  const radarRes = await A('GET', '/api/radar?de=todos&dias=7');
  assert.equal(radarRes.status, 200);
  const itemRadar = radarRes.corpo.itens.find((i) => i.id === `formulario:${envio1.id}`);
  assert.ok(itemRadar, 'Formulário respondido deve aparecer no Radar');
  assert.equal(itemRadar.tipo, 'formulario');

  // Marcar como visto remove do Radar
  assert.equal((await A('POST', `/api/formularios/envios/${envio1.id}/visto`, {})).status, 200);
  const radarDepois = await A('GET', '/api/radar?de=todos&dias=7');
  assert.equal(radarDepois.corpo.itens.find((i) => i.id === `formulario:${envio1.id}`), undefined);

  // Download de PDF gerado no servidor
  const pdfRes = await A('GET', `/api/formularios/envios/${envio1.id}/pdf`);
  assert.equal(pdfRes.status, 200);
  assert.equal(pdfRes.buffer.subarray(0, 5).toString('ascii'), '%PDF-');
  assert.ok(pdfRes.buffer.length > 500);

  // Salvar em Documentos do cliente (sem duplicar na segunda chamada)
  const doc1 = await A('POST', `/api/formularios/envios/${envio1.id}/salvar-documento`, {});
  assert.equal(doc1.status, 201, JSON.stringify(doc1.corpo));
  assert.equal(doc1.corpo.ja_existia, false);
  const doc2 = await A('POST', `/api/formularios/envios/${envio1.id}/salvar-documento`, {});
  assert.equal(doc2.status, 200);
  assert.equal(doc2.corpo.ja_existia, true);
  assert.equal(doc2.corpo.documento.id, doc1.corpo.documento.id);

  // Página pública de cliente 2 (SEM CPF): abre direto
  const pubGet2 = await pub('GET', `/api/publico/formularios/${token2}`);
  assert.equal(pubGet2.status, 200);
  assert.equal(pubGet2.corpo.estado, 'aberto');
  assert.equal(pubGet2.corpo.exige_documento, false);

  // Cancelar envio pendente invalida o link imediatamente
  assert.equal((await A('POST', `/api/formularios/envios/${envio2.id}/cancelar`, {})).status, 200);
  assert.equal((await pub('GET', `/api/publico/formularios/${token2}`)).status, 404);

  // Trava anti-força-bruta após 5 tentativas incorretas
  const envio3Res = await A('POST', '/api/formularios/envios', { modelo_id: modelo.id, cliente_id: cli1.id });
  const token3 = envio3Res.corpo.envio.caminho_publico.split('/').pop();
  for (let i = 0; i < 4; i++) {
    assert.equal((await pub('POST', `/api/publico/formularios/${token3}/verificar`, { prefixo: '999' })).status, 403);
  }
  assert.equal((await pub('POST', `/api/publico/formularios/${token3}/verificar`, { prefixo: '999' })).status, 429);
  assert.equal((await pub('POST', `/api/publico/formularios/${token3}/verificar`, { prefixo: '529' })).status, 429);

  // LGPD: exportação inclui formulários; anonimização limpa respostas e títulos
  const exp = await A('GET', `/api/clientes/${cli1.id}/exportar`);
  assert.equal(exp.status, 200);
  assert.equal(exp.corpo.formularios.length, 2);

  const anon = await A('POST', `/api/clientes/${cli1.id}/anonimizar`, { confirmar: true });
  assert.equal(anon.status, 200);
  assert.equal(anon.corpo.anonimizados.formularios, 2);

  const aposAnon = await A('GET', `/api/formularios/envios/${envio1.id}`);
  assert.equal(aposAnon.corpo.envio.titulo, '[anonimizado LGPD]');
  assert.equal(aposAnon.corpo.envio.respostas, null);
});
