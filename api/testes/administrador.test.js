// Testes do papel administrador (Administrador do sistema):
//   - acesso completo a todos os módulos administrativos e jurídicos (igual ao dono)
//   - pode gerenciar outros administradores, mas NÃO desativar a própria conta
//   - a conta dono continua protegida contra edição/desativação
//   - não aceita cargo nem perda de permissões extras de faturamento
//   - pode aprovar as próprias horas e despesas lançadas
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
  });
  const db = await import('../src/db.js');
  fecharBanco = db.fecharBanco;
  db.abrirBanco();
  await db.ajustarConexoesDoBancoLocal();
  const { migrar } = await import('../src/migrar.js');
  await migrar(path.join(AQUI, '..', 'migracoes'));
  await db.conferirPapelDaAplicacao();
  const { criarServidor } = await import('../server.js');
  servidor = criarServidor().listen(0, '127.0.0.1');
  await new Promise((ok) => servidor.once('listening', ok));
  base = `http://127.0.0.1:${servidor.address().port}`;
});

after(async () => {
  servidor?.close();
  await fecharBanco?.();
  await socket?.stop();
  await pglite?.close();
});

test('administrador: acesso total, proteção do dono, autodesativação bloqueada e gestão de outros admins', async () => {
  const D = sessao();
  const cad = await D('POST', '/api/auth/cadastro', {
    escritorio: 'Banca Teste',
    nome: 'Dona Inicial',
    email: 'dona@teste.com',
    senha: 'Password123',
  });
  assert.equal(cad.status, 201);
  const donoId = cad.corpo.usuario.id;

  // dono cria dois administradores
  const rAdm1 = await D('POST', '/api/equipe', {
    nome: 'Admin Um',
    email: 'admin1@teste.com',
    papel: 'administrador',
  });
  assert.equal(rAdm1.status, 201);
  const adm1Id = rAdm1.corpo.usuario.id;

  const rAdm2 = await D('POST', '/api/equipe', {
    nome: 'Admin Dois',
    email: 'admin2@teste.com',
    papel: 'administrador',
  });
  assert.equal(rAdm2.status, 201);
  const adm2Id = rAdm2.corpo.usuario.id;

  const A1 = sessao();
  const login = await A1('POST', '/api/auth/entrar', {
    email: 'admin1@teste.com',
    senha: rAdm1.corpo.senha_provisoria,
  });
  assert.equal(login.status, 200);

  // /api/eu confirma permissões completas
  const eu = await A1('GET', '/api/eu');
  assert.equal(eu.status, 200);
  assert.equal(eu.corpo.usuario.papel, 'administrador');
  assert.equal(eu.corpo.usuario.papel_rotulo, 'Administrador do sistema');
  assert.equal(eu.corpo.permissoes.admin, true);
  assert.equal(eu.corpo.permissoes.juridico, true);
  assert.equal(eu.corpo.permissoes.advogado, true);
  assert.equal(eu.corpo.permissoes.processos, 'todos');
  assert.deepEqual(eu.corpo.permissoes.faturamento.sort(), ['aprovar_horas', 'aprovar_horas_todos', 'faturar', 'gerir_cobranca']);

  // módulos administrativos acessíveis
  assert.equal((await A1('PATCH', '/api/eu', { escritorio: 'Banca Renomeada' })).status, 200);
  assert.equal((await A1('PUT', '/api/ajustes', { uf: 'SP' })).status, 200);
  assert.equal((await A1('GET', '/api/auditoria')).status, 200);
  assert.equal((await A1('GET', '/api/integracoes')).status, 200);
  assert.equal((await A1('GET', '/api/webhooks')).status, 200);
  assert.equal((await A1('GET', '/api/cargos')).status, 200);
  assert.equal((await A1('PATCH', '/api/whatsapp/config', { pausa_horas: 2 })).status, 200);
  assert.equal((await A1('GET', '/api/whatsapp/ia/conta')).status, 200);
  assert.equal((await A1('GET', '/api/whatsapp/ia/conta-claude')).status, 200);
  assert.equal((await A1('GET', '/api/whatsapp/assistente')).corpo.podeEditar, true);
  assert.ok((await A1('GET', '/api/whatsapp/assistente')).corpo.equipe.some((p) => p.id === adm1Id));
  assert.equal((await A1('GET', '/api/whatsapp/respostas')).corpo.pode_editar_escritorio, true);
  assert.equal((await A1('GET', '/api/whatsapp/inbox')).corpo.eu.dono, true);
  assert.equal((await A1('GET', '/api/meta')).status, 200);
  assert.equal((await A1('GET', '/api/mni/acessos')).status, 200);
  assert.equal((await A1('GET', '/api/coletor/validacoes')).status, 200);
  assert.equal((await A1('GET', '/api/consultas?de=todos')).status, 200);

  // cobraça: admin aparece com todas as permissões e não pode perder permissões
  const cobEq = await A1('GET', '/api/equipe/faturamento');
  assert.equal(cobEq.status, 200);
  const admCob = cobEq.corpo.equipe.find((p) => p.id === adm1Id);
  assert.equal(admCob.permissoes_extras.length, 4);
  assert.equal((await A1('PATCH', `/api/equipe/${adm1Id}/faturamento`, { permissoes_extras: [] })).status, 400);

  // dono continua protegido contra alteração/desativação
  assert.equal((await A1('PATCH', `/api/equipe/${donoId}`, { ativo: false })).status, 400);
  assert.equal((await A1('PATCH', `/api/equipe/${donoId}`, { papel: 'advogado' })).status, 400);

  // admin não pode desativar a própria conta
  assert.equal((await A1('PATCH', `/api/equipe/${adm1Id}`, { ativo: false })).status, 400);

  // admin pode gerenciar outro admin
  assert.equal((await A1('PATCH', `/api/equipe/${adm2Id}`, { ativo: false })).status, 200);
  assert.equal((await A1('PATCH', `/api/equipe/${adm2Id}`, { ativo: true })).status, 200);

  // admin não recebe cargo restrito
  const cg = await A1('POST', '/api/cargos', { nome: 'Restrito', papel_base: 'secretaria' });
  assert.equal(cg.status, 201);
  assert.equal((await A1('POST', '/api/cargos/atribuir', { usuario_id: adm1Id, cargo_id: cg.corpo.cargo.id })).status, 400);

  // admin pode criar e aprovar as próprias horas e despesas
  const cli = await A1('POST', '/api/clientes', { nome: 'Cliente Alpha' });
  assert.equal(cli.status, 201);
  const caso = await A1('POST', '/api/casos', { cliente_id: cli.corpo.cliente.id, titulo: 'Caso Teste' });
  assert.equal(caso.status, 201);

  const ap = await A1('POST', '/api/apontamentos', {
    caso_id: caso.corpo.caso.id,
    data: '2026-12-18',
    minutos: 60,
    descricao: 'Análise inicial',
    cobranca: 'cobravel',
  });
  assert.equal(ap.status, 201);
  assert.equal((await A1('POST', `/api/apontamentos/${ap.corpo.apontamento.id}/aprovar`, {})).status, 200);

  const desp = await A1('POST', '/api/despesas', {
    caso_id: caso.corpo.caso.id,
    data: '2026-12-18',
    valor_centavos: 1500,
    descricao: 'Cópia reprográfica',
    tipo: 'reembolsavel',
  });
  assert.equal(desp.status, 201);
  assert.equal((await A1('POST', `/api/despesas/${desp.corpo.despesa.id}/aprovar`, {})).status, 200);

  // ---------- redefinição de senha via Equipe (POST /api/equipe/:id/senha) ----------
  // cria um token pessoal da dona para validar revogação
  const tokDona = await D('POST', '/api/tokens', { nome: 'Token Dona', escopo: 'leitura' });
  assert.equal(tokDona.status, 201);
  const bearerDona = tokDona.corpo.token;

  // advogado comum não pode redefinir senha
  const rAdv = await D('POST', '/api/equipe', { nome: 'Advogado Comum', email: 'adv@teste.com', papel: 'advogado' });
  assert.equal(rAdv.status, 201);
  const ADV = sessao();
  assert.equal((await ADV('POST', '/api/auth/entrar', { email: 'adv@teste.com', senha: rAdv.corpo.senha_provisoria })).status, 200);
  assert.equal((await ADV('POST', `/api/equipe/${donoId}/senha`, { nova: 'SenhaForte123' })).status, 403);

  // senha fraca é recusada
  assert.equal((await A1('POST', `/api/equipe/${donoId}/senha`, { nova: 'curta1' })).status, 400);
  assert.equal((await A1('POST', `/api/equipe/${donoId}/senha`, { nova: 'apenasletras' })).status, 400);

  // admin redefine a senha do dono sem informar a senha anterior
  const novaSenhaDono = 'NovaDona2026';
  const resetDono = await A1('POST', `/api/equipe/${donoId}/senha`, { nova: novaSenhaDono });
  assert.equal(resetDono.status, 200);
  assert.equal(resetDono.corpo.ok, true);

  // sessão anterior e token anterior do dono foram encerrados
  assert.equal((await D('GET', '/api/eu')).status, 401);
  const resTok = await fetch(`${base}/api/eu`, { headers: { Authorization: `Bearer ${bearerDona}` } });
  assert.equal(resTok.status, 401);

  // senha antiga não funciona; senha nova funciona
  assert.equal((await D('POST', '/api/auth/entrar', { email: 'dona@teste.com', senha: 'Password123' })).status, 401);
  assert.equal((await D('POST', '/api/auth/entrar', { email: 'dona@teste.com', senha: novaSenhaDono })).status, 200);

  // admin redefine a própria senha e continua logado
  const resetSelf = await A1('POST', `/api/equipe/${adm1Id}/senha`, { nova: 'AdminNovo2026' });
  assert.equal(resetSelf.status, 200);
  assert.equal((await A1('GET', '/api/eu')).status, 200);

  // auditoria registra equipe.alterar_senha sem vazar a senha
  const aud = await A1('GET', '/api/auditoria');
  assert.equal(aud.status, 200);
  const evs = aud.corpo.registros ?? aud.corpo.eventos ?? aud.corpo.auditoria ?? [];
  const evSenha = evs.find((e) => e.acao === 'equipe.alterar_senha' && String(e.entidade_id) === String(donoId));
  assert.ok(evSenha, 'auditoria deve registrar equipe.alterar_senha');
  assert.ok(!JSON.stringify(evSenha).includes(novaSenhaDono), 'auditoria nunca pode gravar a senha');

  // isolamento entre escritórios: admin de outro escritório recebe 404
  const O = sessao();
  assert.equal((await O('POST', '/api/auth/cadastro', {
    escritorio: 'Outro Escritorio',
    nome: 'Outro Dono',
    email: 'outro@teste.com',
    senha: 'Password123',
  })).status, 201);
  assert.equal((await O('POST', `/api/equipe/${donoId}/senha`, { nova: 'Tentativa123' })).status, 404);
});
