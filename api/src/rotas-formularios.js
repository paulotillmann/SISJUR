// Formulários e questionários configuráveis para envio via link ao cliente.
// - Modelos reutilizáveis (formularios_modelos): blocos de texto informativo e 4 tipos de campos
//   (aberto, marcação, seleção, verdadeiro/falso).
// - Envios únicos (formularios_envios): snapshot das perguntas, token aleatório (256 bits),
//   verificação pelos 3 primeiros dígitos do CPF/CNPJ na página pública (com trava anti-força-bruta),
//   aceite obrigatório LGPD, envio sempre pelo módulo interno de WhatsApp, PDF e salvamento no cofre.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { banco, comConta, linha, linhas, query } from './db.js';
import { booleano, falha, inteiro, opcao, texto } from './http.js';
import { excedeu, ipDe } from './auth.js';
import { registrarAuditoria } from './auditoria.js';
import * as wa from './whatsapp.js';
import { conversaDoCliente, responder } from './atendimento.js';
import { gerarPdfFormulario } from './pdf-formulario.js';

const PASTA_API = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TIPOS_ITEM = ['texto', 'aberto', 'marcacao', 'selecao', 'booleano'];
const MAX_ITENS = 100;
const MAX_OPCOES = 50;
const MAX_FALHAS_VERIFICACAO = 5;
const BLOQUEIO_MINUTOS = 15;

const pastaDocs = () => path.resolve(process.env.DOCS_PASTA || path.join(PASTA_API, '.documentos-privados'));
const hashToken = (token) => crypto.createHash('sha256').update(String(token || '')).digest('hex');
const gerarToken = () => crypto.randomBytes(32).toString('base64url');
const primeiroNome = (nome) => String(nome || '').trim().split(/\s+/)[0] || 'cliente';

function sanitizarNomeArquivo(nome) {
  return String(nome || 'formulario')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80) || 'formulario';
}

function prefixoDocumento(cpfCnpj, tipoPessoa) {
  if (!cpfCnpj) return null;
  const limpo = tipoPessoa === 'PJ'
    ? String(cpfCnpj).toUpperCase().replace(/[^A-Z0-9]/g, '')
    : String(cpfCnpj).replace(/\D/g, '');
  return limpo.length >= 3 ? limpo.slice(0, 3) : null;
}

function compararPrefixo(informado, esperado, tipoPessoa) {
  if (!esperado) return true;
  const raw = String(informado || '');
  const norm = tipoPessoa === 'PJ'
    ? raw.toUpperCase().replace(/[^A-Z0-9]/g, '')
    : raw.replace(/\D/g, '');
  if (norm.length !== 3) return false;
  return crypto.timingSafeEqual(Buffer.from(norm, 'utf8'), Buffer.from(esperado, 'utf8'));
}

function baseUrlPublica(req) {
  const env = String(process.env.RITO_URL_PUBLICA || '').trim().replace(/\/+$/, '');
  if (env) return env;
  const origem = String(req?.headers?.origin || '').trim().replace(/\/+$/, '');
  if (/^https?:\/\//i.test(origem)) return origem;
  const ref = String(req?.headers?.referer || '').trim();
  if (ref) {
    try { return new URL(ref).origin; } catch { /* ignora */ }
  }
  return null;
}

function linkPublico(token, req) {
  if (!token) return null;
  const caminho = `/#/formulario/${token}`;
  const base = baseUrlPublica(req);
  return base ? `${base}${caminho}` : caminho;
}

function mensagemWhatsappPadrao(clienteNome, titulo, link, escritorioNome) {
  const p = primeiroNome(clienteNome);
  return `Olá, ${p}! ${escritorioNome ? `Aqui é do escritório ${escritorioNome}.` : 'Tudo bem?'}\n\nEnviamos o formulário "${titulo}" para você preencher:\n${link}\n\nQualquer dúvida, estamos à disposição.`;
}

// ---------- validação dos itens do formulário ----------
function validarItens(bruto) {
  if (!Array.isArray(bruto)) falha(400, 'itens deve ser uma lista.');
  if (bruto.length > MAX_ITENS) falha(400, `O formulário aceita no máximo ${MAX_ITENS} itens.`);
  const idsUsados = new Set();
  const saida = [];

  for (let i = 0; i < bruto.length; i++) {
    const it = bruto[i];
    if (!it || typeof it !== 'object') falha(400, `Item ${i + 1} inválido.`);
    const tipo = opcao(it.tipo, TIPOS_ITEM, { campo: `tipo do item ${i + 1}`, obrigatorio: true });
    let id = texto(it.id, { campo: `id do item ${i + 1}`, max: 60 });
    if (!id || !/^[a-zA-Z0-9_-]+$/.test(id)) id = `q_${i + 1}_${crypto.randomBytes(3).toString('hex')}`;
    if (idsUsados.has(id)) id = `${id}_${i + 1}`;
    idsUsados.add(id);

    const titulo = texto(it.titulo, { campo: tipo === 'texto' ? `título do bloco ${i + 1}` : `pergunta ${i + 1}`, max: 300 });
    const descricao = texto(it.descricao, { campo: `texto de ajuda do item ${i + 1}`, max: 2000 });

    if (tipo === 'texto') {
      if (!titulo && !descricao) falha(400, `O bloco informativo ${i + 1} precisa de título ou texto.`);
      saida.push({ id, tipo, titulo: titulo || null, descricao: descricao || null, obrigatorio: false });
      continue;
    }

    if (!titulo) falha(400, `Informe o texto da pergunta ${i + 1}.`);
    const obrigatorio = booleano(it.obrigatorio, false);

    if (tipo === 'aberto') {
      saida.push({ id, tipo, titulo, descricao: descricao || null, obrigatorio, longo: booleano(it.longo, false) });
      continue;
    }

    if (tipo === 'booleano') {
      const estilo = opcao(it.estilo, ['verdadeiro_falso', 'sim_nao'], { campo: `estilo da pergunta ${i + 1}`, padrao: 'verdadeiro_falso' });
      saida.push({ id, tipo, titulo, descricao: descricao || null, obrigatorio, estilo });
      continue;
    }

    // marcacao | selecao
    if (!Array.isArray(it.opcoes)) falha(400, `A pergunta "${titulo}" precisa de uma lista de opções.`);
    const opcoesLimpa = [];
    const vistas = new Set();
    for (const op of it.opcoes) {
      const limpo = texto(op, { campo: 'opção', max: 200 });
      if (!limpo) continue;
      if (vistas.has(limpo.toLowerCase())) continue;
      vistas.add(limpo.toLowerCase());
      opcoesLimpa.push(limpo);
    }
    if (!opcoesLimpa.length) falha(400, `Adicione pelo menos uma opção na pergunta "${titulo}".`);
    if (opcoesLimpa.length > MAX_OPCOES) falha(400, `A pergunta "${titulo}" aceita no máximo ${MAX_OPCOES} opções.`);
    saida.push({ id, tipo, titulo, descricao: descricao || null, obrigatorio, opcoes: opcoesLimpa });
  }
  return saida;
}

function validarRespostas(itens, bruto) {
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) {
    falha(400, 'Envie as respostas em formato de objeto.');
  }
  const limpas = {};
  for (const item of itens) {
    if (item.tipo === 'texto') continue;
    const raw = bruto[item.id];

    if (item.tipo === 'aberto') {
      const v = raw === undefined || raw === null ? '' : String(raw).trim();
      if (v.length > 5000) falha(400, `A resposta de "${item.titulo}" passou do limite de 5.000 caracteres.`);
      if (item.obrigatorio && !v) falha(400, `Responda a pergunta obrigatória: "${item.titulo}".`);
      limpas[item.id] = v || null;
      continue;
    }

    if (item.tipo === 'booleano') {
      if (raw === undefined || raw === null || raw === '') {
        if (item.obrigatorio) falha(400, `Responda a pergunta obrigatória: "${item.titulo}".`);
        limpas[item.id] = null;
        continue;
      }
      if (typeof raw !== 'boolean') falha(400, `Resposta inválida em "${item.titulo}".`);
      limpas[item.id] = raw;
      continue;
    }

    if (item.tipo === 'selecao') {
      const v = raw === undefined || raw === null ? '' : String(raw).trim();
      if (!v) {
        if (item.obrigatorio) falha(400, `Selecione uma opção em: "${item.titulo}".`);
        limpas[item.id] = null;
        continue;
      }
      if (!item.opcoes.includes(v)) falha(400, `Opção inválida em "${item.titulo}".`);
      limpas[item.id] = v;
      continue;
    }

    if (item.tipo === 'marcacao') {
      if (raw === undefined || raw === null) {
        if (item.obrigatorio) falha(400, `Marque ao menos uma opção em: "${item.titulo}".`);
        limpas[item.id] = [];
        continue;
      }
      if (!Array.isArray(raw)) falha(400, `Resposta inválida em "${item.titulo}".`);
      const unicas = [...new Set(raw.map((x) => String(x).trim()).filter(Boolean))];
      for (const escolha of unicas) {
        if (!item.opcoes.includes(escolha)) falha(400, `Opção inválida em "${item.titulo}".`);
      }
      if (item.obrigatorio && !unicas.length) falha(400, `Marque ao menos uma opção em: "${item.titulo}".`);
      limpas[item.id] = unicas;
    }
  }
  return limpas;
}

function apresentarEnvio(row, req, { detalhado = false } = {}) {
  const expirado = row.situacao === 'pendente' && row.expira_em && new Date(row.expira_em).getTime() < Date.now();
  const base = {
    id: row.id,
    modelo_id: row.modelo_id,
    cliente_id: row.cliente_id,
    cliente_nome: row.cliente_nome,
    cliente_tipo_pessoa: row.cliente_tipo_pessoa,
    cliente_telefone: row.cliente_telefone,
    cliente_whatsapp_autorizado: !!row.cliente_whatsapp_autorizado,
    cliente_tem_documento: !!row.cliente_tem_documento,
    titulo: row.titulo,
    descricao: row.descricao,
    situacao: row.situacao,
    expirado: !!expirado,
    enviado_em: row.enviado_em,
    expira_em: row.expira_em,
    respondido_em: row.respondido_em,
    consentiu_em: row.consentiu_em,
    visto_em: row.visto_em,
    whatsapp_mensagem_id: row.whatsapp_mensagem_id,
    whatsapp_enviado_em: row.whatsapp_enviado_em,
    whatsapp_erro: row.whatsapp_erro,
    documento_arquivo_id: row.documento_arquivo_id,
    criado_por_nome: row.criado_por_nome || null,
    criado_em: row.criado_em,
    total_perguntas: Array.isArray(row.itens_snapshot) ? row.itens_snapshot.filter((i) => i.tipo !== 'texto').length : 0,
    link: row.situacao === 'pendente' && !expirado && row.token ? linkPublico(row.token, req) : null,
    caminho_publico: row.situacao === 'pendente' && !expirado && row.token ? `/#/formulario/${row.token}` : null,
  };
  if (detalhado) {
    base.itens_snapshot = row.itens_snapshot || [];
    base.respostas = row.respostas || null;
  }
  return base;
}

const SELECT_ENVIO = `
  SELECT e.*,
         c.nome AS cliente_nome,
         c.tipo_pessoa AS cliente_tipo_pessoa,
         c.telefone AS cliente_telefone,
         c.whatsapp_autorizado AS cliente_whatsapp_autorizado,
         (c.cpf_cnpj IS NOT NULL AND length(regexp_replace(c.cpf_cnpj, '[^A-Za-z0-9]', '', 'g')) >= 3) AS cliente_tem_documento,
         u.nome AS criado_por_nome
  FROM formularios_envios e
  JOIN clientes c ON c.id = e.cliente_id
  LEFT JOIN usuarios u ON u.id = e.criado_por
`;

async function enviarPeloWhatsappInterno({ u, envio, cliente, mensagemPersonalizada, req }) {
  if (!cliente.whatsapp_autorizado) {
    falha(409, 'O cliente não autorizou receber mensagens pelo WhatsApp. Você ainda pode usar "Copiar link".');
  }
  const jid = wa.jidDoTelefone(cliente.telefone);
  if (!jid) {
    falha(400, 'Telefone do cliente ausente ou inválido. Você ainda pode usar "Copiar link".');
  }
  const statusWa = await wa.status(u.conta_id);
  if (!statusWa.conectado) {
    falha(409, 'O WhatsApp interno do escritório não está conectado. Conecte em Configurações ou use "Copiar link".');
  }
  const conv = await conversaDoCliente(cliente);
  if (!conv) falha(400, 'Não foi possível localizar ou criar a conversa do cliente no WhatsApp.');

  const conta = await linha('SELECT nome FROM contas WHERE id = $1', [u.conta_id]);
  const url = linkPublico(envio.token, req) || `/#/formulario/${envio.token}`;
  let msgTexto = mensagemPersonalizada ? String(mensagemPersonalizada).trim() : '';
  if (!msgTexto) {
    msgTexto = mensagemWhatsappPadrao(cliente.nome, envio.titulo, url, conta?.nome);
  } else if (!msgTexto.includes(envio.token)) {
    msgTexto = `${msgTexto}\n\n${url}`;
  }
  if (msgTexto.length > 4000) falha(400, 'A mensagem do WhatsApp passou de 4.000 caracteres.');

  const msg = await responder(u.conta_id, conv, msgTexto, { autor: 'equipe', usuarioId: u.id });
  if (msg.erro) {
    await query(
      `UPDATE formularios_envios SET whatsapp_mensagem_id = $2, whatsapp_erro = $3, atualizado_em = now() WHERE id = $1`,
      [envio.id, msg.id, msg.erro],
    );
    return { enviado: false, erro: msg.erro, mensagem_id: msg.id, conversa_id: conv.id };
  }
  await query(
    `UPDATE formularios_envios SET whatsapp_mensagem_id = $2, whatsapp_enviado_em = now(), whatsapp_erro = NULL, atualizado_em = now() WHERE id = $1`,
    [envio.id, msg.id],
  );
  return { enviado: true, erro: null, mensagem_id: msg.id, conversa_id: conv.id };
}

// ---------- rotas autenticadas ----------
export async function rotasFormularios(req, caminho, corpo, u, params) {
  if (!caminho.startsWith('/api/formularios')) return null;
  const m = req.method;
  let r;

  // status do WhatsApp interno para a tela de envio
  if (caminho === '/api/formularios/whatsapp-status' && m === 'GET') {
    const st = await wa.status(u.conta_id);
    return [200, { conectado: !!st.conectado, numero: st.numero || null, nome: st.nome || null, erro: st.erro || null }];
  }

  // ---------- modelos ----------
  if (caminho === '/api/formularios/modelos' && m === 'GET') {
    const soAtivos = booleano(params.get('ativos'), false);
    const lista = await linhas(
      `SELECT m.id, m.titulo, m.descricao, m.itens, m.ativo, m.criado_em, m.atualizado_em,
              u.nome AS criado_por_nome,
              (SELECT count(*)::int FROM formularios_envios e WHERE e.modelo_id = m.id) AS total_envios,
              (SELECT count(*)::int FROM formularios_envios e WHERE e.modelo_id = m.id AND e.situacao = 'respondido') AS total_respondidos
       FROM formularios_modelos m
       LEFT JOIN usuarios u ON u.id = m.criado_por
       ${soAtivos ? 'WHERE m.ativo' : ''}
       ORDER BY m.ativo DESC, m.atualizado_em DESC, m.id DESC`,
    );
    return [200, { modelos: lista }];
  }

  if (caminho === '/api/formularios/modelos' && m === 'POST') {
    const titulo = texto(corpo.titulo, { campo: 'o título do formulário', max: 200, obrigatorio: true });
    const descricao = texto(corpo.descricao, { campo: 'a descrição', max: 4000 });
    const itens = validarItens(corpo.itens ?? []);
    if (!itens.some((i) => i.tipo !== 'texto')) falha(400, 'Adicione pelo menos uma pergunta ao formulário.');
    const ativo = booleano(corpo.ativo, true);
    const salvo = await linha(
      `INSERT INTO formularios_modelos (titulo, descricao, itens, ativo, criado_por, atualizado_por)
       VALUES ($1, $2, $3::jsonb, $4, $5, $5)
       RETURNING id, titulo, descricao, itens, ativo, criado_em, atualizado_em`,
      [titulo, descricao, JSON.stringify(itens), ativo, u.id],
    );
    await registrarAuditoria({
      usuario: u,
      acao: 'formulario.modelo_criar',
      entidade: 'formulario_modelo',
      entidadeId: salvo.id,
      depois: { modelo_id: salvo.id, total_itens: itens.length },
      req,
    });
    return [201, { modelo: salvo }];
  }

  if ((r = caminho.match(/^\/api\/formularios\/modelos\/(\d+)$/)) && m === 'GET') {
    const id = Number(r[1]);
    const modelo = await linha(
      `SELECT m.*, u.nome AS criado_por_nome
       FROM formularios_modelos m LEFT JOIN usuarios u ON u.id = m.criado_por
       WHERE m.id = $1`,
      [id],
    );
    if (!modelo) falha(404, 'Modelo de formulário não encontrado.');
    return [200, { modelo }];
  }

  if ((r = caminho.match(/^\/api\/formularios\/modelos\/(\d+)$/)) && m === 'PATCH') {
    const id = Number(r[1]);
    const atual = await linha('SELECT * FROM formularios_modelos WHERE id = $1', [id]);
    if (!atual) falha(404, 'Modelo de formulário não encontrado.');
    const titulo = corpo.titulo !== undefined
      ? texto(corpo.titulo, { campo: 'o título do formulário', max: 200, obrigatorio: true })
      : atual.titulo;
    const descricao = corpo.descricao !== undefined
      ? texto(corpo.descricao, { campo: 'a descrição', max: 4000 })
      : atual.descricao;
    const itens = corpo.itens !== undefined ? validarItens(corpo.itens) : atual.itens;
    if (!itens.some((i) => i.tipo !== 'texto')) falha(400, 'Adicione pelo menos uma pergunta ao formulário.');
    const ativo = corpo.ativo !== undefined ? booleano(corpo.ativo, atual.ativo) : atual.ativo;
    const salvo = await linha(
      `UPDATE formularios_modelos
       SET titulo = $2, descricao = $3, itens = $4::jsonb, ativo = $5, atualizado_por = $6, atualizado_em = now()
       WHERE id = $1
       RETURNING id, titulo, descricao, itens, ativo, criado_em, atualizado_em`,
      [id, titulo, descricao, JSON.stringify(itens), ativo, u.id],
    );
    await registrarAuditoria({
      usuario: u,
      acao: 'formulario.modelo_editar',
      entidade: 'formulario_modelo',
      entidadeId: id,
      depois: { modelo_id: id, ativo, total_itens: itens.length },
      req,
    });
    return [200, { modelo: salvo }];
  }

  if ((r = caminho.match(/^\/api\/formularios\/modelos\/(\d+)$/)) && m === 'DELETE') {
    const id = Number(r[1]);
    const rem = await linha('DELETE FROM formularios_modelos WHERE id = $1 RETURNING id', [id]);
    if (!rem) falha(404, 'Modelo de formulário não encontrado.');
    await registrarAuditoria({
      usuario: u,
      acao: 'formulario.modelo_excluir',
      entidade: 'formulario_modelo',
      entidadeId: id,
      req,
    });
    return [200, { ok: true, id }];
  }

  if ((r = caminho.match(/^\/api\/formularios\/modelos\/(\d+)\/duplicar$/)) && m === 'POST') {
    const id = Number(r[1]);
    const orig = await linha('SELECT titulo, descricao, itens FROM formularios_modelos WHERE id = $1', [id]);
    if (!orig) falha(404, 'Modelo de formulário não encontrado.');
    const novoTitulo = `${orig.titulo} (cópia)`.slice(0, 200);
    const salvo = await linha(
      `INSERT INTO formularios_modelos (titulo, descricao, itens, ativo, criado_por, atualizado_por)
       VALUES ($1, $2, $3::jsonb, true, $4, $4)
       RETURNING id, titulo, descricao, itens, ativo, criado_em, atualizado_em`,
      [novoTitulo, orig.descricao, JSON.stringify(orig.itens || []), u.id],
    );
    await registrarAuditoria({
      usuario: u,
      acao: 'formulario.modelo_duplicar',
      entidade: 'formulario_modelo',
      entidadeId: salvo.id,
      depois: { modelo_origem_id: id, modelo_id: salvo.id },
      req,
    });
    return [201, { modelo: salvo }];
  }

  // ---------- envios ----------
  if (caminho === '/api/formularios/envios' && m === 'GET') {
    const vals = [];
    const where = [];
    const clienteId = inteiro(params.get('cliente'), { campo: 'cliente' });
    if (clienteId) { vals.push(clienteId); where.push(`e.cliente_id = $${vals.length}`); }
    const modeloId = inteiro(params.get('modelo'), { campo: 'modelo' });
    if (modeloId) { vals.push(modeloId); where.push(`e.modelo_id = $${vals.length}`); }
    const sit = opcao(params.get('situacao'), ['pendente', 'respondido', 'cancelado', 'expirado'], { campo: 'situação' });
    if (sit === 'expirado') {
      where.push(`e.situacao = 'pendente' AND e.expira_em IS NOT NULL AND e.expira_em < now()`);
    } else if (sit === 'pendente') {
      where.push(`e.situacao = 'pendente' AND (e.expira_em IS NULL OR e.expira_em >= now())`);
    } else if (sit) {
      vals.push(sit);
      where.push(`e.situacao = $${vals.length}`);
    }
    const limite = inteiro(params.get('limite'), { campo: 'limite', min: 1, max: 500 }) || 200;
    const rows = await linhas(
      `${SELECT_ENVIO}
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY e.criado_em DESC, e.id DESC
       LIMIT ${limite}`,
      vals,
    );
    return [200, { envios: rows.map((row) => apresentarEnvio(row, req)) }];
  }

  if (caminho === '/api/formularios/envios' && m === 'POST') {
    const modeloId = inteiro(corpo.modelo_id, { campo: 'o formulário', obrigatorio: true });
    const clienteId = inteiro(corpo.cliente_id, { campo: 'o cliente', obrigatorio: true });
    const validadeDias = corpo.validade_dias === undefined || corpo.validade_dias === null || corpo.validade_dias === ''
      ? null
      : inteiro(corpo.validade_dias, { campo: 'validade em dias', min: 1, max: 365 });
    const enviarWhatsapp = booleano(corpo.enviar_whatsapp, false);
    const msgPersonalizada = texto(corpo.mensagem_whatsapp, { campo: 'a mensagem', max: 3500 });

    const modelo = await linha('SELECT * FROM formularios_modelos WHERE id = $1', [modeloId]);
    if (!modelo) falha(404, 'Modelo de formulário não encontrado.');
    if (!modelo.ativo) falha(409, 'Este modelo está desativado. Reative-o antes de enviar.');

    const cliente = await linha('SELECT id, nome, tipo_pessoa, cpf_cnpj, telefone, whatsapp_autorizado, ativo FROM clientes WHERE id = $1', [clienteId]);
    if (!cliente) falha(404, 'Cliente não encontrado.');
    if (!cliente.ativo) falha(409, 'Este cliente está inativo. Reative o cadastro para enviar formulários.');

    const token = gerarToken();
    const tokenHash = hashToken(token);
    const expiraEm = validadeDias ? new Date(Date.now() + validadeDias * 86400000).toISOString() : null;

    const criado = await linha(
      `INSERT INTO formularios_envios
         (modelo_id, cliente_id, token, token_hash, titulo, descricao, itens_snapshot, expira_em, criado_por)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9)
       RETURNING id, token, titulo`,
      [modelo.id, cliente.id, token, tokenHash, modelo.titulo, modelo.descricao, JSON.stringify(modelo.itens || []), expiraEm, u.id],
    );

    let whatsapp = null;
    if (enviarWhatsapp) {
      try {
        whatsapp = await enviarPeloWhatsappInterno({ u, envio: criado, cliente, mensagemPersonalizada: msgPersonalizada, req });
      } catch (e) {
        const erroMsg = e.message || 'Falha ao enviar pelo WhatsApp interno.';
        await query('UPDATE formularios_envios SET whatsapp_erro = $2, atualizado_em = now() WHERE id = $1', [criado.id, erroMsg]);
        whatsapp = { enviado: false, erro: erroMsg };
      }
    }

    await registrarAuditoria({
      usuario: u,
      acao: 'formulario.envio_criar',
      entidade: 'formulario_envio',
      entidadeId: criado.id,
      depois: { envio_id: criado.id, modelo_id: modelo.id, cliente_id: cliente.id, whatsapp_enviado: !!whatsapp?.enviado },
      req,
    });

    const completo = await linha(`${SELECT_ENVIO} WHERE e.id = $1`, [criado.id]);
    return [201, { envio: apresentarEnvio(completo, req, { detalhado: true }), whatsapp }];
  }

  if ((r = caminho.match(/^\/api\/formularios\/envios\/(\d+)$/)) && m === 'GET') {
    const id = Number(r[1]);
    const row = await linha(`${SELECT_ENVIO} WHERE e.id = $1`, [id]);
    if (!row) falha(404, 'Envio de formulário não encontrado.');
    return [200, { envio: apresentarEnvio(row, req, { detalhado: true }) }];
  }

  if ((r = caminho.match(/^\/api\/formularios\/envios\/(\d+)\/enviar-whatsapp$/)) && m === 'POST') {
    const id = Number(r[1]);
    const row = await linha(`${SELECT_ENVIO} WHERE e.id = $1`, [id]);
    if (!row) falha(404, 'Envio de formulário não encontrado.');
    if (row.situacao !== 'pendente' || !row.token) falha(409, 'Este formulário não está mais pendente de preenchimento.');
    if (row.expira_em && new Date(row.expira_em).getTime() < Date.now()) falha(409, 'Este link já expirou. Gere um novo envio.');
    const cliente = await linha('SELECT id, nome, telefone, whatsapp_autorizado FROM clientes WHERE id = $1', [row.cliente_id]);
    const msgPersonalizada = texto(corpo?.mensagem_whatsapp, { campo: 'a mensagem', max: 3500 });
    const whatsapp = await enviarPeloWhatsappInterno({ u, envio: row, cliente, mensagemPersonalizada: msgPersonalizada, req });
    await registrarAuditoria({
      usuario: u,
      acao: 'formulario.enviar_whatsapp',
      entidade: 'formulario_envio',
      entidadeId: id,
      depois: { envio_id: id, cliente_id: row.cliente_id, enviado: whatsapp.enviado, erro: !!whatsapp.erro },
      req,
    });
    if (!whatsapp.enviado) falha(409, whatsapp.erro, { whatsapp });
    const atualizado = await linha(`${SELECT_ENVIO} WHERE e.id = $1`, [id]);
    return [200, { envio: apresentarEnvio(atualizado, req), whatsapp }];
  }

  if ((r = caminho.match(/^\/api\/formularios\/envios\/(\d+)\/cancelar$/)) && m === 'POST') {
    const id = Number(r[1]);
    const row = await linha('SELECT id, situacao FROM formularios_envios WHERE id = $1', [id]);
    if (!row) falha(404, 'Envio de formulário não encontrado.');
    if (row.situacao !== 'pendente') falha(409, 'Só é possível cancelar formulários pendentes.');
    await query(
      `UPDATE formularios_envios SET situacao = 'cancelado', token = NULL, token_hash = NULL, atualizado_em = now() WHERE id = $1`,
      [id],
    );
    await registrarAuditoria({
      usuario: u,
      acao: 'formulario.envio_cancelar',
      entidade: 'formulario_envio',
      entidadeId: id,
      req,
    });
    const atualizado = await linha(`${SELECT_ENVIO} WHERE e.id = $1`, [id]);
    return [200, { envio: apresentarEnvio(atualizado, req) }];
  }

  if ((r = caminho.match(/^\/api\/formularios\/envios\/(\d+)\/visto$/)) && m === 'POST') {
    const id = Number(r[1]);
    const upd = await linha('UPDATE formularios_envios SET visto_em = COALESCE(visto_em, now()), atualizado_em = now() WHERE id = $1 RETURNING id, visto_em', [id]);
    if (!upd) falha(404, 'Envio de formulário não encontrado.');
    return [200, { ok: true, id: upd.id, visto_em: upd.visto_em, saiu_do_radar: true }];
  }

  if ((r = caminho.match(/^\/api\/formularios\/envios\/(\d+)\/pdf$/)) && m === 'GET') {
    const id = Number(r[1]);
    const row = await linha(`${SELECT_ENVIO} WHERE e.id = $1`, [id]);
    if (!row) falha(404, 'Envio de formulário não encontrado.');
    const conta = await linha('SELECT nome FROM contas WHERE id = $1', [u.conta_id]);
    const pdf = gerarPdfFormulario({
      escritorio: conta?.nome || 'Escritório',
      envio: row,
      cliente: { nome: row.cliente_nome },
    });
    const filename = `formulario-${sanitizarNomeArquivo(row.titulo)}-${row.id}.pdf`;
    await registrarAuditoria({
      usuario: u,
      acao: 'formulario.pdf_baixar',
      entidade: 'formulario_envio',
      entidadeId: id,
      depois: { envio_id: id, cliente_id: row.cliente_id },
      req,
    });
    return [200, { __binario: pdf, contentType: 'application/pdf', filename }];
  }

  if ((r = caminho.match(/^\/api\/formularios\/envios\/(\d+)\/salvar-documento$/)) && m === 'POST') {
    const id = Number(r[1]);
    const row = await linha(`${SELECT_ENVIO} WHERE e.id = $1`, [id]);
    if (!row) falha(404, 'Envio de formulário não encontrado.');
    if (row.situacao !== 'respondido') falha(409, 'Salve em Documentos depois que o cliente responder ao formulário.');
    if (row.documento_arquivo_id) {
      const ja = await linha(
        `SELECT id, cliente_id, titulo, nome_arquivo, mime, tamanho_bytes, sha256, criado_em
         FROM documentos_arquivos WHERE id = $1`,
        [row.documento_arquivo_id],
      );
      if (ja) return [200, { documento: ja, ja_existia: true }];
    }

    const conta = await linha('SELECT nome FROM contas WHERE id = $1', [u.conta_id]);
    const pdf = gerarPdfFormulario({
      escritorio: conta?.nome || 'Escritório',
      envio: row,
      cliente: { nome: row.cliente_nome },
    });
    const sha256 = crypto.createHash('sha256').update(pdf).digest('hex');
    const filename = `formulario-${sanitizarNomeArquivo(row.titulo)}-${row.id}.pdf`;
    const tituloDoc = `Formulário: ${row.titulo}`.slice(0, 200);

    const dirConta = path.join(pastaDocs(), `conta-${u.conta_id}`);
    await fs.mkdir(dirConta, { recursive: true });
    const nomeFisico = `${crypto.randomUUID()}.bin`;
    const caminhoRel = path.join(`conta-${u.conta_id}`, nomeFisico);
    await fs.writeFile(path.join(pastaDocs(), caminhoRel), pdf, { mode: 0o600 });

    const doc = await linha(
      `INSERT INTO documentos_arquivos
         (cliente_id, processo_id, titulo, nome_arquivo, mime, tamanho_bytes, sha256, caminho_disco, assinado, observacoes, criado_por)
       VALUES ($1, NULL, $2, $3, 'application/pdf', $4, $5, $6, true, $7, $8)
       RETURNING id, cliente_id, processo_id, titulo, nome_arquivo, mime, tamanho_bytes, sha256, assinado, observacoes, criado_em`,
      [
        row.cliente_id,
        tituloDoc,
        filename,
        pdf.length,
        sha256,
        caminhoRel,
        `Respostas enviadas pelo cliente em ${row.respondido_em ? new Date(row.respondido_em).toLocaleDateString('pt-BR') : 'data não informada'}.`,
        u.id,
      ],
    );
    await query(
      `UPDATE formularios_envios SET documento_arquivo_id = $2, atualizado_em = now() WHERE id = $1`,
      [id, doc.id],
    );
    await registrarAuditoria({
      usuario: u,
      acao: 'formulario.salvar_documento',
      entidade: 'formulario_envio',
      entidadeId: id,
      depois: { envio_id: id, cliente_id: row.cliente_id, documento_id: doc.id },
      req,
    });
    return [201, { documento: doc, ja_existia: false }];
  }

  return null;
}

// ---------- rotas públicas (sem login, via token único) ----------
async function localizarPublico(token) {
  if (!token || token.length < 32 || token.length > 200 || !/^[A-Za-z0-9_-]+$/.test(token)) {
    falha(404, 'Link de formulário inválido ou indisponível.');
  }
  const h = hashToken(token);
  const res = await banco().query('SELECT id, conta_id FROM resolver_formulario_publico($1)', [h]);
  const achado = res.rows[0];
  if (!achado) falha(404, 'Este link de formulário não existe mais ou já foi utilizado.');
  return achado;
}

function conferirBloqueio(envio) {
  if (envio.verificacao_bloqueada_ate && new Date(envio.verificacao_bloqueada_ate).getTime() > Date.now()) {
    const mins = Math.max(1, Math.ceil((new Date(envio.verificacao_bloqueada_ate).getTime() - Date.now()) / 60000));
    falha(429, `Muitas tentativas incorretas. Aguarde ${mins} minuto${mins > 1 ? 's' : ''} para tentar novamente.`);
  }
}

async function registrarFalhaVerificacao(envioId, falhasAtuais) {
  const proxima = falhasAtuais + 1;
  if (proxima >= MAX_FALHAS_VERIFICACAO) {
    const bloqueio = new Date(Date.now() + BLOQUEIO_MINUTOS * 60000).toISOString();
    await query(
      `UPDATE formularios_envios SET verificacao_falhas = $2, verificacao_bloqueada_ate = $3, atualizado_em = now() WHERE id = $1`,
      [envioId, proxima, bloqueio],
    );
    falha(429, `Muitas tentativas incorretas. O acesso foi bloqueado temporariamente por ${BLOQUEIO_MINUTOS} minutos.`);
  }
  await query(
    `UPDATE formularios_envios SET verificacao_falhas = $2, atualizado_em = now() WHERE id = $1`,
    [envioId, proxima],
  );
  const restantes = MAX_FALHAS_VERIFICACAO - proxima;
  falha(403, `Dígitos incorretos. Você tem mais ${restantes} tentativa${restantes > 1 ? 's' : ''}.`);
}

export async function rotaFormulariosPublica(req, caminho, corpo) {
  const m = req.method;
  const r = caminho.match(/^\/api\/publico\/formularios\/([A-Za-z0-9_-]+)(?:\/(verificar|responder))?$/);
  if (!r) return null;
  const [, token, acao] = r;
  const ip = ipDe(req);

  if (!acao && m === 'GET') {
    if (excedeu(`form-pub-get:${ip}`, 60, 1)) falha(429, 'Muitas requisições. Tente novamente em instantes.');
    const { id, conta_id } = await localizarPublico(token);
    return comConta(conta_id, async () => {
      const envio = await linha(
        `SELECT e.id, e.titulo, e.descricao, e.itens_snapshot, e.situacao, e.expira_em, e.respondido_em,
                e.verificacao_bloqueada_ate,
                c.nome AS cliente_nome, c.cpf_cnpj, c.tipo_pessoa,
                ct.nome AS escritorio_nome
         FROM formularios_envios e
         JOIN clientes c ON c.id = e.cliente_id
         JOIN contas ct ON ct.id = e.conta_id
         WHERE e.id = $1`,
        [id],
      );
      if (!envio) falha(404, 'Formulário não encontrado.');
      const base = {
        escritorio: envio.escritorio_nome,
        primeiro_nome: primeiroNome(envio.cliente_nome),
        titulo: envio.titulo,
        expira_em: envio.expira_em,
      };
      if (envio.situacao === 'respondido') return [200, { ...base, estado: 'respondido', respondido_em: envio.respondido_em }];
      if (envio.situacao === 'cancelado') return [200, { ...base, estado: 'cancelado' }];
      if (envio.expira_em && new Date(envio.expira_em).getTime() < Date.now()) return [200, { ...base, estado: 'expirado' }];

      const prefixo = prefixoDocumento(envio.cpf_cnpj, envio.tipo_pessoa);
      if (prefixo) {
        conferirBloqueio(envio);
        return [200, {
          ...base,
          estado: 'verificacao',
          exige_documento: true,
          tipo_documento: envio.tipo_pessoa === 'PJ' ? 'CNPJ' : 'CPF',
        }];
      }
      return [200, {
        ...base,
        estado: 'aberto',
        exige_documento: false,
        descricao: envio.descricao,
        itens: envio.itens_snapshot || [],
      }];
    });
  }

  if (acao === 'verificar' && m === 'POST') {
    if (excedeu(`form-pub-ver:${ip}`, 20, 1)) falha(429, 'Muitas tentativas. Aguarde um minuto.');
    const { id, conta_id } = await localizarPublico(token);
    return comConta(conta_id, async () => {
      const envio = await linha(
        `SELECT e.id, e.titulo, e.descricao, e.itens_snapshot, e.situacao, e.expira_em,
                e.verificacao_falhas, e.verificacao_bloqueada_ate,
                c.nome AS cliente_nome, c.cpf_cnpj, c.tipo_pessoa,
                ct.nome AS escritorio_nome
         FROM formularios_envios e
         JOIN clientes c ON c.id = e.cliente_id
         JOIN contas ct ON ct.id = e.conta_id
         WHERE e.id = $1`,
        [id],
      );
      if (!envio || envio.situacao !== 'pendente') falha(404, 'Este formulário não está mais disponível.');
      if (envio.expira_em && new Date(envio.expira_em).getTime() < Date.now()) falha(410, 'Este link de formulário expirou.');
      conferirBloqueio(envio);

      const prefixo = prefixoDocumento(envio.cpf_cnpj, envio.tipo_pessoa);
      if (prefixo && !compararPrefixo(corpo?.prefixo, prefixo, envio.tipo_pessoa)) {
        await registrarFalhaVerificacao(envio.id, envio.verificacao_falhas || 0);
      }
      if (envio.verificacao_falhas > 0 || envio.verificacao_bloqueada_ate) {
        await query('UPDATE formularios_envios SET verificacao_falhas = 0, verificacao_bloqueada_ate = NULL WHERE id = $1', [envio.id]);
      }
      return [200, {
        estado: 'aberto',
        exige_documento: !!prefixo,
        escritorio: envio.escritorio_nome,
        primeiro_nome: primeiroNome(envio.cliente_nome),
        titulo: envio.titulo,
        descricao: envio.descricao,
        itens: envio.itens_snapshot || [],
        expira_em: envio.expira_em,
      }];
    });
  }

  if (acao === 'responder' && m === 'POST') {
    if (excedeu(`form-pub-resp:${ip}`, 20, 1)) falha(429, 'Muitas tentativas. Aguarde um minuto.');
    const { id, conta_id } = await localizarPublico(token);
    return comConta(conta_id, async () => {
      const envio = await linha(
        `SELECT e.id, e.titulo, e.itens_snapshot, e.situacao, e.expira_em,
                e.verificacao_falhas, e.verificacao_bloqueada_ate,
                c.cpf_cnpj, c.tipo_pessoa
         FROM formularios_envios e
         JOIN clientes c ON c.id = e.cliente_id
         WHERE e.id = $1`,
        [id],
      );
      if (!envio) falha(404, 'Formulário não encontrado.');
      if (envio.situacao === 'respondido') falha(409, 'Este formulário já foi respondido.');
      if (envio.situacao === 'cancelado') falha(410, 'Este formulário foi cancelado pelo escritório.');
      if (envio.expira_em && new Date(envio.expira_em).getTime() < Date.now()) falha(410, 'Este link de formulário expirou.');
      conferirBloqueio(envio);

      const prefixo = prefixoDocumento(envio.cpf_cnpj, envio.tipo_pessoa);
      if (prefixo && !compararPrefixo(corpo?.prefixo, prefixo, envio.tipo_pessoa)) {
        await registrarFalhaVerificacao(envio.id, envio.verificacao_falhas || 0);
      }

      if (corpo?.consentimento !== true) {
        falha(400, 'Confirme a declaração de ciência e privacidade (LGPD) antes de enviar.');
      }

      const respostasLimpas = validarRespostas(envio.itens_snapshot || [], corpo?.respostas);
      const upd = await linha(
        `UPDATE formularios_envios
         SET respostas = $2::jsonb,
             situacao = 'respondido',
             respondido_em = now(),
             consentiu_em = now(),
             token = NULL,
             token_hash = NULL,
             verificacao_falhas = 0,
             verificacao_bloqueada_ate = NULL,
             atualizado_em = now()
         WHERE id = $1 AND situacao = 'pendente'
         RETURNING id, respondido_em`,
        [envio.id, JSON.stringify(respostasLimpas)],
      );
      if (!upd) falha(409, 'Este formulário já foi respondido ou não está mais disponível.');
      return [200, {
        ok: true,
        respondido_em: upd.respondido_em,
        mensagem: 'Suas respostas foram enviadas com sucesso. Obrigado!',
      }];
    });
  }

  return null;
}

// ---------- helpers para LGPD ----------
export async function exportarFormulariosCliente(clienteId) {
  return linhas(
    `SELECT id, titulo, descricao, situacao, itens_snapshot, respostas,
            enviado_em, expira_em, respondido_em, consentiu_em, documento_arquivo_id
     FROM formularios_envios
     WHERE cliente_id = $1
     ORDER BY criado_em`,
    [clienteId],
  );
}

export async function anonimizarFormulariosCliente(clienteId) {
  const upd = await query(
    `UPDATE formularios_envios
     SET titulo = '[anonimizado LGPD]',
         descricao = NULL,
         itens_snapshot = '[]'::jsonb,
         respostas = NULL,
         token = NULL,
         token_hash = NULL,
         whatsapp_erro = NULL,
         atualizado_em = now(),
         situacao = CASE WHEN situacao = 'pendente' THEN 'cancelado' ELSE situacao END
     WHERE cliente_id = $1`,
    [clienteId],
  );
  return upd.rowCount || 0;
}
