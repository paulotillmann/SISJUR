// Gestão administrativa da Área de Clientes / Consultoria dentro do SISJUS (/api/consultoria/*).
// Acesso exige login do escritório (`rito_sessao`) + permissão delegável via módulo `consultoria` em cargos.js.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { linha, linhas, query, transacao } from './db.js';
import { hashSenha, senhaProvisoria, validarSenha } from './auth.js';
import { registrarAuditoria } from './auditoria.js';
import { pastaConsultoria } from './consultoria-membros.js';
import { normalizarVideo, slugify } from './consultoria-video.js';
import { parsearTranscricao } from './consultoria-transcricao.js';
import { booleano, data, falha, inteiro, opcao, texto } from './http.js';

const LIMITE_ANEXO_BYTES = 15 * 1024 * 1024; // 15 MB
const LIMITE_THUMB_BYTES = 4 * 1024 * 1024; // 4 MB

const limparEmail = (e) => String(e || '').trim().toLowerCase();
function validarEmail(v) {
  const e = limparEmail(v);
  if (!e || e.length > 200 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) falha(400, 'E-mail inválido.');
  return e;
}

function sanitizarNome(nome) {
  return String(nome || 'arquivo')
    .replace(/[/\\?%*:|"<>]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140) || 'arquivo';
}

function detectarMimeAnexo(buf, nomeArquivo) {
  const ext = path.extname(nomeArquivo).toLowerCase();
  if (buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-' && ext === '.pdf') {
    return { mime: 'application/pdf', ext: 'pdf' };
  }
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 && ext === '.png') {
    return { mime: 'image/png', ext: 'png' };
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff && (ext === '.jpg' || ext === '.jpeg')) {
    return { mime: 'image/jpeg', ext: ext.slice(1) };
  }
  if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP' && ext === '.webp') {
    return { mime: 'image/webp', ext: 'webp' };
  }
  if (buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04) {
    if (ext === '.docx') return { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', ext: 'docx' };
    if (ext === '.xlsx') return { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', ext: 'xlsx' };
    if (ext === '.pptx') return { mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', ext: 'pptx' };
    if (ext === '.zip') return { mime: 'application/zip', ext: 'zip' };
  }
  if (ext === '.txt' && !buf.includes(0)) {
    return { mime: 'text/plain; charset=utf-8', ext: 'txt' };
  }
  return null;
}

function detectarMimeImagem(buf) {
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return { mime: 'image/png', ext: 'png' };
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return { mime: 'image/webp', ext: 'webp' };
  return null;
}

function extrairBase64(valor) {
  if (typeof valor !== 'string') return '';
  return valor.replace(/^data:[^;]+;base64,/, '').trim();
}

async function salvarArquivoDisco(contaId, buf, subpasta = '') {
  const dir = path.join(pastaConsultoria(), `conta-${contaId}`, subpasta);
  await fs.mkdir(dir, { recursive: true });
  const nomeFisico = `${crypto.randomUUID()}.bin`;
  const caminhoRel = path.join(`conta-${contaId}`, subpasta, nomeFisico);
  await fs.writeFile(path.join(pastaConsultoria(), caminhoRel), buf, { mode: 0o600 });
  return caminhoRel;
}

async function removerArquivoDisco(caminhoRel) {
  if (!caminhoRel) return;
  const raiz = pastaConsultoria();
  const absoluto = path.resolve(raiz, caminhoRel);
  if (!absoluto.startsWith(raiz + path.sep)) return;
  await fs.unlink(absoluto).catch(() => {});
}

async function slugUnico(tabela, baseSlug, escopoCol = null, escopoVal = null, ignorarId = null) {
  const base = slugify(baseSlug);
  let tentativa = base;
  let n = 2;
  while (true) {
    const conds = ['slug = $1'];
    const vals = [tentativa];
    if (escopoCol) { vals.push(escopoVal); conds.push(`${escopoCol} = $${vals.length}`); }
    if (ignorarId) { vals.push(ignorarId); conds.push(`id <> $${vals.length}`); }
    const existe = await linha(`SELECT 1 FROM ${tabela} WHERE ${conds.join(' AND ')}`, vals);
    if (!existe) return tentativa;
    tentativa = `${base}-${n++}`;
    if (n > 200) return `${base}-${crypto.randomBytes(3).toString('hex')}`;
  }
}

export async function rotasConsultoriaAdmin(req, caminho, corpo, u, params) {
  if (!caminho.startsWith('/api/consultoria')) return null;
  const m = req.method;
  let r;

  // ---------- Resumo ----------
  if (caminho === '/api/consultoria/resumo' && m === 'GET') {
    const resumo = await linha(
      `SELECT
         (SELECT COUNT(*)::int FROM membros) AS membros_total,
         (SELECT COUNT(*)::int FROM membros WHERE ativo = true) AS membros_ativos,
         (SELECT COUNT(*)::int FROM cons_turmas WHERE ativa = true) AS turmas_ativas,
         (SELECT COUNT(*)::int FROM cons_matriculas mat
            JOIN cons_turmas t ON t.id = mat.turma_id AND t.ativa = true
            JOIN membros me ON me.id = mat.membro_id AND me.ativo = true
           WHERE mat.status = 'ativa' AND (mat.expira_em IS NULL OR mat.expira_em > now())) AS matriculas_ativas,
         (SELECT COUNT(*)::int FROM cons_cursos) AS cursos_total,
         (SELECT COUNT(*)::int FROM cons_cursos WHERE publicado = true) AS cursos_publicados,
         (SELECT COUNT(*)::int FROM cons_aulas WHERE publicada = true) AS aulas_total,
         (SELECT COUNT(*)::int FROM cons_comentarios WHERE excluido_em IS NULL) AS comentarios_total,
         (SELECT COUNT(*)::int FROM cons_atendimentos WHERE status = 'aberta') AS atendimentos_abertos,
         (SELECT COUNT(*)::int FROM cons_certificados) AS certificados_emitidos`,
    );
    return [200, { resumo }];
  }

  // ---------- Membros ----------
  if (caminho === '/api/consultoria/membros' && m === 'GET') {
    const q = String(params.get('q') || '').trim().toLowerCase();
    const ativoParam = params.get('ativo');
    const turmaId = inteiro(params.get('turma'), { campo: 'turma' });
    const conds = [];
    const vals = [];

    if (q) {
      vals.push(`%${q}%`);
      conds.push(`(lower(me.nome) LIKE $${vals.length} OR lower(me.email) LIKE $${vals.length})`);
    }
    if (ativoParam === 'true' || ativoParam === 'false') {
      vals.push(ativoParam === 'true');
      conds.push(`me.ativo = $${vals.length}`);
    }
    if (turmaId) {
      vals.push(turmaId);
      conds.push(`EXISTS (SELECT 1 FROM cons_matriculas mat WHERE mat.membro_id = me.id AND mat.turma_id = $${vals.length} AND mat.status = 'ativa')`);
    }

    const membros = await linhas(
      `SELECT me.id, me.nome, me.email, me.telefone, me.ativo, me.trocar_senha, me.ultimo_acesso, me.criado_em,
              COALESCE((SELECT json_agg(json_build_object('id', t.id, 'nome', t.nome, 'expira_em', mat.expira_em) ORDER BY t.nome)
                        FROM cons_matriculas mat
                        JOIN cons_turmas t ON t.id = mat.turma_id
                        WHERE mat.membro_id = me.id AND mat.status = 'ativa'), '[]'::json) AS turmas
       FROM membros me
       ${conds.length ? `WHERE ${conds.join(' AND ')}` : ''}
       ORDER BY me.ativo DESC, me.nome ASC`,
      vals,
    );
    return [200, { membros }];
  }

  if ((r = caminho.match(/^\/api\/consultoria\/membros\/(\d+)$/)) && m === 'GET') {
    const id = Number(r[1]);
    const membro = await linha(
      `SELECT id, nome, email, telefone, bio, foto, fuso_horario, ativo, trocar_senha, ultimo_acesso, criado_em
       FROM membros WHERE id = $1`,
      [id],
    );
    if (!membro) falha(404, 'Membro não encontrado.');

    const matriculas = await linhas(
      `SELECT mat.id, mat.turma_id, t.nome AS turma_nome, t.ativa AS turma_ativa, mat.status, mat.liberado_em, mat.expira_em
       FROM cons_matriculas mat
       JOIN cons_turmas t ON t.id = mat.turma_id
       WHERE mat.membro_id = $1
       ORDER BY t.nome ASC`,
      [id],
    );

    const progresso = await linhas(
      `SELECT DISTINCT c.id AS curso_id, c.titulo, c.slug,
              (SELECT COUNT(*)::int FROM cons_aulas a WHERE a.curso_id = c.id AND a.publicada = true) AS total_aulas,
              (SELECT COUNT(*)::int FROM cons_progressos p
                 JOIN cons_aulas a ON a.id = p.aula_id AND a.publicada = true
                WHERE p.membro_id = $1 AND p.curso_id = c.id AND p.concluida = true) AS aulas_concluidas
       FROM cons_matriculas mat
       JOIN cons_turmas t ON t.id = mat.turma_id AND t.ativa = true
       JOIN cons_turma_cursos tc ON tc.turma_id = t.id
       JOIN cons_cursos c ON c.id = tc.curso_id
       WHERE mat.membro_id = $1 AND mat.status = 'ativa'
       ORDER BY c.titulo ASC`,
      [id],
    );

    return [200, {
      membro,
      matriculas,
      progresso: progresso.map((p) => ({
        ...p,
        pct: p.total_aulas > 0 ? Math.round((p.aulas_concluidas / p.total_aulas) * 100) : 0,
      })),
    }];
  }

  if (caminho === '/api/consultoria/membros' && m === 'POST') {
    const nome = texto(corpo.nome, { campo: 'o nome', max: 120, obrigatorio: true });
    const email = validarEmail(corpo.email);
    const telefone = texto(corpo.telefone, { campo: 'o telefone', max: 30 }) || null;
    if (await linha('SELECT 1 FROM membros WHERE lower(email) = $1', [email])) {
      falha(409, 'Já existe um membro com este e-mail.');
    }
    const turmaIds = Array.isArray(corpo.turma_ids)
      ? [...new Set(corpo.turma_ids.map((x) => inteiro(x, { campo: 'turma', obrigatorio: true })))]
      : [];
    if (turmaIds.length) {
      const ok = await linhas('SELECT id FROM cons_turmas WHERE id = ANY($1::int[])', [turmaIds]);
      if (ok.length !== turmaIds.length) falha(400, 'Alguma turma informada não existe.');
    }

    const provisoria = senhaProvisoria();
    const hash = await hashSenha(provisoria);
    const novo = await transacao(async () => {
      const me = await linha(
        `INSERT INTO membros (nome, email, senha_hash, telefone, ativo, trocar_senha, criado_por)
         VALUES ($1, $2, $3, $4, true, true, $5)
         RETURNING id, nome, email, telefone, ativo, trocar_senha, criado_em`,
        [nome, email, hash, telefone, u.id],
      );
      if (turmaIds.length) {
        await query(
          `INSERT INTO cons_matriculas (turma_id, membro_id, status, concedido_por)
           SELECT unnest($1::int[]), $2, 'ativa', $3
           ON CONFLICT (conta_id, turma_id, membro_id) DO UPDATE SET status = 'ativa', atualizado_em = now(), concedido_por = EXCLUDED.concedido_por`,
          [turmaIds, me.id, u.id],
        );
        await query(
          `INSERT INTO cons_notificacoes (membro_id, tipo, titulo, mensagem, destino_url)
           VALUES ($1, 'matricula', 'Bem-vindo à Área de Clientes', 'Seus primeiros conteúdos já estão liberados.', '/clientes')`,
          [me.id],
        );
      }
      return me;
    });

    await registrarAuditoria({
      usuario: u,
      acao: 'cons_membro.criar',
      entidade: 'membro',
      entidadeId: novo.id,
      depois: { membro_id: novo.id, turmas: turmaIds.length },
      req,
    });
    return [201, { membro: novo, senha_provisoria: provisoria }];
  }

  if ((r = caminho.match(/^\/api\/consultoria\/membros\/(\d+)$/)) && m === 'PATCH') {
    const id = Number(r[1]);
    const atual = await linha('SELECT id, nome, email, telefone, bio, ativo FROM membros WHERE id = $1', [id]);
    if (!atual) falha(404, 'Membro não encontrado.');

    const nome = corpo.nome === undefined ? atual.nome : texto(corpo.nome, { campo: 'o nome', max: 120, obrigatorio: true });
    const email = corpo.email === undefined ? atual.email : validarEmail(corpo.email);
    const telefone = corpo.telefone === undefined ? atual.telefone : (texto(corpo.telefone, { campo: 'o telefone', max: 30 }) || null);
    const bio = corpo.bio === undefined ? atual.bio : (texto(corpo.bio, { campo: 'a biografia', max: 1000 }) || null);
    if (corpo.ativo !== undefined && typeof corpo.ativo !== 'boolean') falha(400, 'ativo: true ou false.');
    const ativo = corpo.ativo === undefined ? atual.ativo : corpo.ativo;

    if (email !== limparEmail(atual.email) && await linha('SELECT 1 FROM membros WHERE lower(email) = $1 AND id <> $2', [email, id])) {
      falha(409, 'Já existe um membro com este e-mail.');
    }

    const atualizado = await linha(
      `UPDATE membros SET nome = $2, email = $3, telefone = $4, bio = $5, ativo = $6, atualizado_em = now()
       WHERE id = $1
       RETURNING id, nome, email, telefone, bio, ativo, trocar_senha, ultimo_acesso`,
      [id, nome, email, telefone, bio, ativo],
    );
    if (!ativo) {
      await query('DELETE FROM membro_sessoes WHERE membro_id = $1', [id]);
    }
    await registrarAuditoria({
      usuario: u,
      acao: !ativo && atual.ativo ? 'cons_membro.desativar' : 'cons_membro.editar',
      entidade: 'membro',
      entidadeId: id,
      depois: { membro_id: id, ativo },
      req,
    });
    return [200, { membro: atualizado }];
  }

  if ((r = caminho.match(/^\/api\/consultoria\/membros\/(\d+)\/senha$/)) && m === 'POST') {
    const id = Number(r[1]);
    const existe = await linha('SELECT id FROM membros WHERE id = $1', [id]);
    if (!existe) falha(404, 'Membro não encontrado.');

    const nova = corpo.nova !== undefined && corpo.nova !== ''
      ? validarSenha(corpo.nova)
      : senhaProvisoria();

    await query(
      'UPDATE membros SET senha_hash = $2, trocar_senha = true, atualizado_em = now() WHERE id = $1',
      [id, await hashSenha(nova)],
    );
    await query('DELETE FROM membro_sessoes WHERE membro_id = $1', [id]);
    await registrarAuditoria({
      usuario: u,
      acao: 'cons_membro.senha',
      entidade: 'membro',
      entidadeId: id,
      depois: { membro_id: id },
      req,
    });
    return [200, { ok: true, senha_provisoria: nova }];
  }

  // ---------- Turmas e Matrículas ----------
  if (caminho === '/api/consultoria/turmas' && m === 'GET') {
    const turmas = await linhas(
      `SELECT t.id, t.nome, t.descricao, t.ativa, t.criado_em,
              (SELECT COUNT(*)::int FROM cons_turma_cursos tc WHERE tc.turma_id = t.id) AS total_cursos,
              (SELECT COUNT(*)::int FROM cons_matriculas mat WHERE mat.turma_id = t.id AND mat.status = 'ativa'
                 AND (mat.expira_em IS NULL OR mat.expira_em > now())) AS total_membros,
              COALESCE((SELECT json_agg(tc.curso_id ORDER BY tc.curso_id) FROM cons_turma_cursos tc WHERE tc.turma_id = t.id), '[]'::json) AS curso_ids
       FROM cons_turmas t
       ORDER BY t.ativa DESC, t.nome ASC`,
    );
    return [200, { turmas }];
  }

  if (caminho === '/api/consultoria/turmas' && m === 'POST') {
    const nome = texto(corpo.nome, { campo: 'o nome da turma', max: 120, obrigatorio: true });
    const descricao = texto(corpo.descricao, { campo: 'a descrição', max: 500 }) || null;
    const ativa = corpo.ativa === undefined ? true : booleano(corpo.ativa, true);
    const turma = await linha(
      'INSERT INTO cons_turmas (nome, descricao, ativa) VALUES ($1, $2, $3) RETURNING *',
      [nome, descricao, ativa],
    ).catch((e) => { if (e.code === '23505') falha(409, 'Já existe uma turma com esse nome.'); throw e; });

    await registrarAuditoria({ usuario: u, acao: 'cons_turma.criar', entidade: 'cons_turma', entidadeId: turma.id, depois: { turma_id: turma.id }, req });
    return [201, { turma: { ...turma, total_cursos: 0, total_membros: 0, curso_ids: [] } }];
  }

  if ((r = caminho.match(/^\/api\/consultoria\/turmas\/(\d+)$/)) && m === 'PATCH') {
    const id = Number(r[1]);
    const atual = await linha('SELECT * FROM cons_turmas WHERE id = $1', [id]);
    if (!atual) falha(404, 'Turma não encontrada.');
    const nome = corpo.nome === undefined ? atual.nome : texto(corpo.nome, { campo: 'o nome da turma', max: 120, obrigatorio: true });
    const descricao = corpo.descricao === undefined ? atual.descricao : (texto(corpo.descricao, { campo: 'a descrição', max: 500 }) || null);
    const ativa = corpo.ativa === undefined ? atual.ativa : booleano(corpo.ativa, atual.ativa);

    const turma = await linha(
      'UPDATE cons_turmas SET nome = $2, descricao = $3, ativa = $4 WHERE id = $1 RETURNING *',
      [id, nome, descricao, ativa],
    ).catch((e) => { if (e.code === '23505') falha(409, 'Já existe uma turma com esse nome.'); throw e; });

    await registrarAuditoria({ usuario: u, acao: 'cons_turma.editar', entidade: 'cons_turma', entidadeId: id, depois: { turma_id: id, ativa }, req });
    return [200, { turma }];
  }

  if ((r = caminho.match(/^\/api\/consultoria\/turmas\/(\d+)$/)) && m === 'DELETE') {
    const id = Number(r[1]);
    const n = (await query('DELETE FROM cons_turmas WHERE id = $1', [id])).rowCount;
    if (!n) falha(404, 'Turma não encontrada.');
    await registrarAuditoria({ usuario: u, acao: 'cons_turma.excluir', entidade: 'cons_turma', entidadeId: id, req });
    return [200, { ok: true }];
  }

  if ((r = caminho.match(/^\/api\/consultoria\/turmas\/(\d+)\/cursos$/)) && m === 'PUT') {
    const turmaId = Number(r[1]);
    if (!await linha('SELECT id FROM cons_turmas WHERE id = $1', [turmaId])) falha(404, 'Turma não encontrada.');
    if (!Array.isArray(corpo.curso_ids)) falha(400, 'curso_ids: lista de cursos.');
    const cursoIds = [...new Set(corpo.curso_ids.map((x) => inteiro(x, { campo: 'curso', obrigatorio: true })))];
    if (cursoIds.length) {
      const ok = await linhas('SELECT id FROM cons_cursos WHERE id = ANY($1::int[])', [cursoIds]);
      if (ok.length !== cursoIds.length) falha(400, 'Algum curso informado não existe.');
    }

    await transacao(async () => {
      await query('DELETE FROM cons_turma_cursos WHERE turma_id = $1 AND NOT (curso_id = ANY($2::int[]))', [turmaId, cursoIds]);
      if (cursoIds.length) {
        await query(
          `INSERT INTO cons_turma_cursos (turma_id, curso_id)
           SELECT $1, unnest($2::int[])
           ON CONFLICT (turma_id, curso_id) DO NOTHING`,
          [turmaId, cursoIds],
        );
      }
    });
    return [200, { ok: true, curso_ids: cursoIds }];
  }

  if ((r = caminho.match(/^\/api\/consultoria\/turmas\/(\d+)\/matriculas$/)) && m === 'GET') {
    const turmaId = Number(r[1]);
    if (!await linha('SELECT id FROM cons_turmas WHERE id = $1', [turmaId])) falha(404, 'Turma não encontrada.');
    const matriculas = await linhas(
      `SELECT mat.id, mat.turma_id, mat.membro_id, mat.status, mat.liberado_em, mat.expira_em,
              me.nome AS membro_nome, me.email AS membro_email, me.ativo AS membro_ativo
       FROM cons_matriculas mat
       JOIN membros me ON me.id = mat.membro_id
       WHERE mat.turma_id = $1 AND mat.status = 'ativa'
       ORDER BY me.nome ASC`,
      [turmaId],
    );
    return [200, { matriculas }];
  }

  if ((r = caminho.match(/^\/api\/consultoria\/turmas\/(\d+)\/matriculas$/)) && m === 'POST') {
    const turmaId = Number(r[1]);
    if (!await linha('SELECT id FROM cons_turmas WHERE id = $1', [turmaId])) falha(404, 'Turma não encontrada.');
    if (!Array.isArray(corpo.membro_ids) || !corpo.membro_ids.length) falha(400, 'Informe ao menos um membro em membro_ids.');
    const membroIds = [...new Set(corpo.membro_ids.map((x) => inteiro(x, { campo: 'membro', obrigatorio: true })))];
    const ok = await linhas('SELECT id FROM membros WHERE id = ANY($1::int[])', [membroIds]);
    if (ok.length !== membroIds.length) falha(400, 'Algum membro informado não existe.');

    const expiraData = corpo.expira_em ? data(String(corpo.expira_em).slice(0, 10), { campo: 'a data de expiração' }) : null;
    const expiraTs = expiraData ? `${expiraData}T23:59:59-03:00` : null;

    await query(
      `INSERT INTO cons_matriculas (turma_id, membro_id, status, expira_em, concedido_por, atualizado_em)
       SELECT $1, unnest($2::int[]), 'ativa', $3::timestamptz, $4, now()
       ON CONFLICT (conta_id, turma_id, membro_id) DO UPDATE SET
         status = 'ativa',
         expira_em = EXCLUDED.expira_em,
         concedido_por = EXCLUDED.concedido_por,
         atualizado_em = now()`,
      [turmaId, membroIds, expiraTs, u.id],
    );
    // Notifica cada membro sobre a liberação da turma/cursos
    const infoTurma = await linha(
      `SELECT t.nome,
              (SELECT c.slug FROM cons_turma_cursos tc JOIN cons_cursos c ON c.id = tc.curso_id WHERE tc.turma_id = t.id AND c.publicado = true ORDER BY c.id LIMIT 1) AS curso_slug,
              (SELECT COUNT(*)::int FROM cons_turma_cursos tc JOIN cons_cursos c ON c.id = tc.curso_id WHERE tc.turma_id = t.id AND c.publicado = true) AS qtd_cursos
       FROM cons_turmas t WHERE t.id = $1`,
      [turmaId],
    );
    const destino = infoTurma?.qtd_cursos === 1 && infoTurma?.curso_slug
      ? `/clientes/cursos/${infoTurma.curso_slug}`
      : '/clientes';
    await query(
      `INSERT INTO cons_notificacoes (membro_id, tipo, titulo, mensagem, destino_url)
       SELECT unnest($1::int[]), 'matricula', $2, $3, $4`,
      [
        membroIds,
        'Novo acesso liberado',
        `Você recebeu acesso à turma "${infoTurma?.nome || 'Consultoria'}".`,
        destino,
      ],
    );
    await registrarAuditoria({
      usuario: u,
      acao: 'cons_matricula.conceder',
      entidade: 'cons_turma',
      entidadeId: turmaId,
      depois: { turma_id: turmaId, qtd_membros: membroIds.length, expira_em: expiraData },
      req,
    });
    return [200, { ok: true, total: membroIds.length }];
  }

  if ((r = caminho.match(/^\/api\/consultoria\/turmas\/(\d+)\/matriculas\/(\d+)$/)) && m === 'DELETE') {
    const turmaId = Number(r[1]);
    const membroId = Number(r[2]);
    const n = (await query(
      `UPDATE cons_matriculas SET status = 'revogada', atualizado_em = now()
       WHERE turma_id = $1 AND membro_id = $2 AND status = 'ativa'`,
      [turmaId, membroId],
    )).rowCount;
    if (!n) falha(404, 'Matrícula ativa não encontrada.');
    await registrarAuditoria({
      usuario: u,
      acao: 'cons_matricula.revogar',
      entidade: 'cons_turma',
      entidadeId: turmaId,
      depois: { turma_id: turmaId, membro_id: membroId },
      req,
    });
    return [200, { ok: true }];
  }

  // ---------- Categorias ----------
  if (caminho === '/api/consultoria/categorias' && m === 'GET') {
    const categorias = await linhas(
      `SELECT cat.id, cat.nome, cat.slug, cat.ordem, cat.visivel,
              (SELECT COUNT(*)::int FROM cons_cursos c WHERE c.categoria_id = cat.id) AS total_cursos
       FROM cons_categorias cat
       ORDER BY cat.ordem ASC, cat.id ASC`,
    );
    return [200, { categorias }];
  }

  if (caminho === '/api/consultoria/categorias' && m === 'POST') {
    const nome = texto(corpo.nome, { campo: 'o nome da categoria', max: 120, obrigatorio: true });
    const slug = await slugUnico('cons_categorias', corpo.slug || nome);
    const ordem = inteiro(corpo.ordem ?? 0, { campo: 'ordem', min: 0, max: 9999 });
    const visivel = corpo.visivel === undefined ? true : booleano(corpo.visivel, true);
    const categoria = await linha(
      'INSERT INTO cons_categorias (nome, slug, ordem, visivel) VALUES ($1, $2, $3, $4) RETURNING *',
      [nome, slug, ordem, visivel],
    );
    return [201, { categoria: { ...categoria, total_cursos: 0 } }];
  }

  if ((r = caminho.match(/^\/api\/consultoria\/categorias\/(\d+)$/)) && m === 'PATCH') {
    const id = Number(r[1]);
    const atual = await linha('SELECT * FROM cons_categorias WHERE id = $1', [id]);
    if (!atual) falha(404, 'Categoria não encontrada.');
    const nome = corpo.nome === undefined ? atual.nome : texto(corpo.nome, { campo: 'o nome', max: 120, obrigatorio: true });
    const slug = corpo.slug === undefined ? atual.slug : await slugUnico('cons_categorias', corpo.slug || nome, null, null, id);
    const ordem = corpo.ordem === undefined ? atual.ordem : inteiro(corpo.ordem, { campo: 'ordem', min: 0, max: 9999 });
    const visivel = corpo.visivel === undefined ? atual.visivel : booleano(corpo.visivel, atual.visivel);
    const categoria = await linha(
      'UPDATE cons_categorias SET nome = $2, slug = $3, ordem = $4, visivel = $5 WHERE id = $1 RETURNING *',
      [id, nome, slug, ordem, visivel],
    );
    return [200, { categoria }];
  }

  if ((r = caminho.match(/^\/api\/consultoria\/categorias\/(\d+)$/)) && m === 'DELETE') {
    const id = Number(r[1]);
    const qtd = (await linha('SELECT COUNT(*)::int AS n FROM cons_cursos WHERE categoria_id = $1', [id]))?.n || 0;
    if (qtd > 0) falha(409, `Existem ${qtd} curso(s) vinculados a esta categoria. Mova ou exclua-os antes.`);
    const n = (await query('DELETE FROM cons_categorias WHERE id = $1', [id])).rowCount;
    if (!n) falha(404, 'Categoria não encontrada.');
    return [200, { ok: true }];
  }

  // ---------- Cursos ----------
  if (caminho === '/api/consultoria/cursos' && m === 'GET') {
    const cursos = await linhas(
      `SELECT c.id, c.categoria_id, cat.nome AS categoria_nome, c.titulo, c.slug, c.descricao,
              c.thumbnail_caminho, c.publicado, c.exibir_se_bloqueado, c.ordem, c.atualizado_em,
              c.certificado_ativo, c.carga_horaria_min, c.certificado_assinante, c.certificado_cargo,
              (SELECT COUNT(*)::int FROM cons_modulos mo WHERE mo.curso_id = c.id) AS total_modulos,
              (SELECT COUNT(*)::int FROM cons_aulas a WHERE a.curso_id = c.id) AS total_aulas
       FROM cons_cursos c
       JOIN cons_categorias cat ON cat.id = c.categoria_id
       ORDER BY cat.ordem ASC, c.ordem ASC, c.id ASC`,
    );
    return [200, {
      cursos: cursos.map(({ thumbnail_caminho, ...c }) => ({
        ...c,
        thumbnail_url: thumbnail_caminho ? `/api/consultoria/cursos/${c.id}/thumbnail` : null,
      })),
    }];
  }

  if ((r = caminho.match(/^\/api\/consultoria\/cursos\/(\d+)\/thumbnail$/)) && m === 'GET') {
    const curso = await linha('SELECT id, thumbnail_caminho, thumbnail_mime FROM cons_cursos WHERE id = $1', [Number(r[1])]);
    if (!curso || !curso.thumbnail_caminho) falha(404, 'Imagem não encontrada.');
    const raiz = pastaConsultoria();
    const absoluto = path.resolve(raiz, curso.thumbnail_caminho);
    if (!absoluto.startsWith(raiz + path.sep)) falha(403, 'Caminho inválido.');
    return [200, {
      __arquivo: absoluto,
      contentType: curso.thumbnail_mime || 'image/jpeg',
      filename: `curso-${curso.id}`,
      inline: true,
    }];
  }

  if ((r = caminho.match(/^\/api\/consultoria\/cursos\/(\d+)$/)) && m === 'GET') {
    const id = Number(r[1]);
    const curso = await linha(
      `SELECT c.id, c.categoria_id, cat.nome AS categoria_nome, c.titulo, c.slug, c.descricao,
              c.thumbnail_caminho, c.publicado, c.exibir_se_bloqueado, c.ordem,
              c.certificado_ativo, c.carga_horaria_min, c.certificado_assinante, c.certificado_cargo
       FROM cons_cursos c
       JOIN cons_categorias cat ON cat.id = c.categoria_id
       WHERE c.id = $1`,
      [id],
    );
    if (!curso) falha(404, 'Curso não encontrado.');

    const modulosRows = await linhas('SELECT id, titulo, descricao, ordem FROM cons_modulos WHERE curso_id = $1 ORDER BY ordem ASC, id ASC', [id]);
    const aulasRows = await linhas(
      `SELECT id, modulo_id, titulo, slug, tipo, descricao, conteudo_texto, video_provedor, video_ref, duracao_seg, ordem, publicada,
              (SELECT COUNT(*)::int FROM cons_transcricoes tr WHERE tr.aula_id = cons_aulas.id) AS total_segmentos_transcricao
       FROM cons_aulas WHERE curso_id = $1 ORDER BY ordem ASC, id ASC`,
      [id],
    );
    const anexosRows = await linhas(
      `SELECT ax.id, ax.aula_id, ax.nome_original, ax.extensao, ax.tamanho_bytes
       FROM cons_anexos ax
       JOIN cons_aulas a ON a.id = ax.aula_id
       WHERE a.curso_id = $1
       ORDER BY ax.id ASC`,
      [id],
    );

    const anexosPorAula = new Map();
    for (const ax of anexosRows) {
      if (!anexosPorAula.has(ax.aula_id)) anexosPorAula.set(ax.aula_id, []);
      anexosPorAula.get(ax.aula_id).push(ax);
    }

    const aulasPorModulo = new Map();
    for (const a of aulasRows) {
      if (!aulasPorModulo.has(a.modulo_id)) aulasPorModulo.set(a.modulo_id, []);
      aulasPorModulo.get(a.modulo_id).push({ ...a, anexos: anexosPorAula.get(a.id) || [] });
    }

    const { thumbnail_caminho, ...cursoLimpo } = curso;
    return [200, {
      curso: {
        ...cursoLimpo,
        thumbnail_url: thumbnail_caminho ? `/api/consultoria/cursos/${curso.id}/thumbnail` : null,
      },
      modulos: modulosRows.map((mo) => ({ ...mo, aulas: aulasPorModulo.get(mo.id) || [] })),
    }];
  }

  if (caminho === '/api/consultoria/cursos' && m === 'POST') {
    const categoriaId = inteiro(corpo.categoria_id, { campo: 'a categoria', obrigatorio: true });
    if (!await linha('SELECT id FROM cons_categorias WHERE id = $1', [categoriaId])) falha(400, 'Categoria não encontrada.');
    const titulo = texto(corpo.titulo, { campo: 'o título do curso', max: 160, obrigatorio: true });
    const slug = await slugUnico('cons_cursos', corpo.slug || titulo);
    const descricao = texto(corpo.descricao, { campo: 'a descrição', max: 2000 }) || null;
    const publicado = booleano(corpo.publicado, false);
    const exibirSeBloqueado = corpo.exibir_se_bloqueado === undefined ? true : booleano(corpo.exibir_se_bloqueado, true);
    const ordem = inteiro(corpo.ordem ?? 0, { campo: 'ordem', min: 0, max: 9999 });
    const certificadoAtivo = booleano(corpo.certificado_ativo, false);
    const cargaHorariaMin = corpo.carga_horaria_min === undefined || corpo.carga_horaria_min === null || corpo.carga_horaria_min === ''
      ? null
      : inteiro(corpo.carga_horaria_min, { campo: 'a carga horária', min: 0, max: 100000 });
    const certAssinante = texto(corpo.certificado_assinante, { campo: 'o assinante do certificado', max: 120 }) || null;
    const certCargo = texto(corpo.certificado_cargo, { campo: 'o cargo do assinante', max: 120 }) || null;

    let thumbCaminho = null;
    let thumbMime = null;
    if (corpo.thumbnail_base64) {
      const buf = Buffer.from(extrairBase64(corpo.thumbnail_base64), 'base64');
      if (!buf.length) falha(400, 'Imagem de capa vazia.');
      if (buf.length > LIMITE_THUMB_BYTES) falha(413, 'Imagem de capa acima do limite de 4 MB.');
      const det = detectarMimeImagem(buf);
      if (!det) falha(400, 'Capa inválida. Envie PNG, JPEG ou WebP.');
      thumbCaminho = await salvarArquivoDisco(u.conta_id, buf, 'thumbs');
      thumbMime = det.mime;
    }

    const curso = await linha(
      `INSERT INTO cons_cursos (categoria_id, titulo, slug, descricao, thumbnail_caminho, thumbnail_mime, publicado, exibir_se_bloqueado, ordem, certificado_ativo, carga_horaria_min, certificado_assinante, certificado_cargo)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       RETURNING id, categoria_id, titulo, slug, descricao, thumbnail_caminho, publicado, exibir_se_bloqueado, ordem, certificado_ativo, carga_horaria_min, certificado_assinante, certificado_cargo`,
      [categoriaId, titulo, slug, descricao, thumbCaminho, thumbMime, publicado, exibirSeBloqueado, ordem, certificadoAtivo, cargaHorariaMin, certAssinante, certCargo],
    );
    await registrarAuditoria({ usuario: u, acao: 'cons_curso.criar', entidade: 'cons_curso', entidadeId: curso.id, depois: { curso_id: curso.id, publicado }, req });
    const { thumbnail_caminho, ...limpo } = curso;
    return [201, { curso: { ...limpo, thumbnail_url: thumbnail_caminho ? `/api/consultoria/cursos/${curso.id}/thumbnail` : null } }];
  }

  if ((r = caminho.match(/^\/api\/consultoria\/cursos\/(\d+)$/)) && m === 'PATCH') {
    const id = Number(r[1]);
    const atual = await linha('SELECT * FROM cons_cursos WHERE id = $1', [id]);
    if (!atual) falha(404, 'Curso não encontrado.');

    const categoriaId = corpo.categoria_id === undefined ? atual.categoria_id : inteiro(corpo.categoria_id, { campo: 'a categoria', obrigatorio: true });
    if (categoriaId !== atual.categoria_id && !await linha('SELECT id FROM cons_categorias WHERE id = $1', [categoriaId])) {
      falha(400, 'Categoria não encontrada.');
    }
    const titulo = corpo.titulo === undefined ? atual.titulo : texto(corpo.titulo, { campo: 'o título', max: 160, obrigatorio: true });
    const slug = corpo.slug === undefined ? atual.slug : await slugUnico('cons_cursos', corpo.slug || titulo, null, null, id);
    const descricao = corpo.descricao === undefined ? atual.descricao : (texto(corpo.descricao, { campo: 'a descrição', max: 2000 }) || null);
    const publicado = corpo.publicado === undefined ? atual.publicado : booleano(corpo.publicado, atual.publicado);
    const exibirSeBloqueado = corpo.exibir_se_bloqueado === undefined ? atual.exibir_se_bloqueado : booleano(corpo.exibir_se_bloqueado, atual.exibir_se_bloqueado);
    const ordem = corpo.ordem === undefined ? atual.ordem : inteiro(corpo.ordem, { campo: 'ordem', min: 0, max: 9999 });
    const certificadoAtivo = corpo.certificado_ativo === undefined ? atual.certificado_ativo : booleano(corpo.certificado_ativo, atual.certificado_ativo);
    const cargaHorariaMin = corpo.carga_horaria_min === undefined
      ? atual.carga_horaria_min
      : (corpo.carga_horaria_min === null || corpo.carga_horaria_min === '' ? null : inteiro(corpo.carga_horaria_min, { campo: 'a carga horária', min: 0, max: 100000 }));
    const certAssinante = corpo.certificado_assinante === undefined
      ? atual.certificado_assinante
      : (texto(corpo.certificado_assinante, { campo: 'o assinante do certificado', max: 120 }) || null);
    const certCargo = corpo.certificado_cargo === undefined
      ? atual.certificado_cargo
      : (texto(corpo.certificado_cargo, { campo: 'o cargo do assinante', max: 120 }) || null);

    let thumbCaminho = atual.thumbnail_caminho;
    let thumbMime = atual.thumbnail_mime;
    if (corpo.remover_thumbnail === true) {
      await removerArquivoDisco(atual.thumbnail_caminho);
      thumbCaminho = null;
      thumbMime = null;
    } else if (corpo.thumbnail_base64) {
      const buf = Buffer.from(extrairBase64(corpo.thumbnail_base64), 'base64');
      if (!buf.length) falha(400, 'Imagem de capa vazia.');
      if (buf.length > LIMITE_THUMB_BYTES) falha(413, 'Imagem de capa acima do limite de 4 MB.');
      const det = detectarMimeImagem(buf);
      if (!det) falha(400, 'Capa inválida. Envie PNG, JPEG ou WebP.');
      const novoCaminho = await salvarArquivoDisco(u.conta_id, buf, 'thumbs');
      await removerArquivoDisco(atual.thumbnail_caminho);
      thumbCaminho = novoCaminho;
      thumbMime = det.mime;
    }

    const curso = await linha(
      `UPDATE cons_cursos SET
         categoria_id = $2, titulo = $3, slug = $4, descricao = $5,
         thumbnail_caminho = $6, thumbnail_mime = $7, publicado = $8,
         exibir_se_bloqueado = $9, ordem = $10,
         certificado_ativo = $11, carga_horaria_min = $12,
         certificado_assinante = $13, certificado_cargo = $14,
         atualizado_em = now()
       WHERE id = $1
       RETURNING id, categoria_id, titulo, slug, descricao, thumbnail_caminho, publicado, exibir_se_bloqueado, ordem, certificado_ativo, carga_horaria_min, certificado_assinante, certificado_cargo`,
      [id, categoriaId, titulo, slug, descricao, thumbCaminho, thumbMime, publicado, exibirSeBloqueado, ordem, certificadoAtivo, cargaHorariaMin, certAssinante, certCargo],
    );
    await registrarAuditoria({ usuario: u, acao: 'cons_curso.editar', entidade: 'cons_curso', entidadeId: id, depois: { curso_id: id, publicado }, req });
    const { thumbnail_caminho, ...limpo } = curso;
    return [200, { curso: { ...limpo, thumbnail_url: thumbnail_caminho ? `/api/consultoria/cursos/${curso.id}/thumbnail` : null } }];
  }

  if ((r = caminho.match(/^\/api\/consultoria\/cursos\/(\d+)$/)) && m === 'DELETE') {
    const id = Number(r[1]);
    const atual = await linha('SELECT id, thumbnail_caminho FROM cons_cursos WHERE id = $1', [id]);
    if (!atual) falha(404, 'Curso não encontrado.');
    const anexos = await linhas(
      'SELECT ax.caminho_disco FROM cons_anexos ax JOIN cons_aulas a ON a.id = ax.aula_id WHERE a.curso_id = $1',
      [id],
    );
    await query('DELETE FROM cons_cursos WHERE id = $1', [id]);
    await removerArquivoDisco(atual.thumbnail_caminho);
    for (const ax of anexos) await removerArquivoDisco(ax.caminho_disco);
    await registrarAuditoria({ usuario: u, acao: 'cons_curso.excluir', entidade: 'cons_curso', entidadeId: id, req });
    return [200, { ok: true }];
  }

  // ---------- Módulos ----------
  if (caminho === '/api/consultoria/modulos' && m === 'POST') {
    const cursoId = inteiro(corpo.curso_id, { campo: 'o curso', obrigatorio: true });
    if (!await linha('SELECT id FROM cons_cursos WHERE id = $1', [cursoId])) falha(404, 'Curso não encontrado.');
    const titulo = texto(corpo.titulo, { campo: 'o título do módulo', max: 160, obrigatorio: true });
    const descricao = texto(corpo.descricao, { campo: 'a descrição', max: 1000 }) || null;
    const proxOrdem = Number((await linha('SELECT COALESCE(MAX(ordem), -1) + 1 AS o FROM cons_modulos WHERE curso_id = $1', [cursoId]))?.o || 0);
    const ordem = corpo.ordem === undefined ? proxOrdem : inteiro(corpo.ordem, { campo: 'ordem', min: 0, max: 9999 });
    const liberarEmDias = corpo.liberar_em_dias === undefined ? 0 : inteiro(corpo.liberar_em_dias, { campo: 'dias para liberar', min: 0, max: 3650 });
    const modulo = await linha(
      'INSERT INTO cons_modulos (curso_id, titulo, descricao, ordem, liberar_em_dias) VALUES ($1, $2, $3, $4, $5) RETURNING *',
      [cursoId, titulo, descricao, ordem, liberarEmDias],
    );
    return [201, { modulo }];
  }

  if ((r = caminho.match(/^\/api\/consultoria\/modulos\/(\d+)$/)) && m === 'PATCH') {
    const id = Number(r[1]);
    const atual = await linha('SELECT * FROM cons_modulos WHERE id = $1', [id]);
    if (!atual) falha(404, 'Módulo não encontrado.');
    const titulo = corpo.titulo === undefined ? atual.titulo : texto(corpo.titulo, { campo: 'o título', max: 160, obrigatorio: true });
    const descricao = corpo.descricao === undefined ? atual.descricao : (texto(corpo.descricao, { campo: 'a descrição', max: 1000 }) || null);
    const ordem = corpo.ordem === undefined ? atual.ordem : inteiro(corpo.ordem, { campo: 'ordem', min: 0, max: 9999 });
    const liberarEmDias = corpo.liberar_em_dias === undefined ? Number(atual.liberar_em_dias || 0) : inteiro(corpo.liberar_em_dias, { campo: 'dias para liberar', min: 0, max: 3650 });
    const modulo = await linha(
      'UPDATE cons_modulos SET titulo = $2, descricao = $3, ordem = $4, liberar_em_dias = $5 WHERE id = $1 RETURNING *',
      [id, titulo, descricao, ordem, liberarEmDias],
    );
    return [200, { modulo }];
  }

  if ((r = caminho.match(/^\/api\/consultoria\/modulos\/(\d+)$/)) && m === 'DELETE') {
    const id = Number(r[1]);
    const anexos = await linhas(
      'SELECT ax.caminho_disco FROM cons_anexos ax JOIN cons_aulas a ON a.id = ax.aula_id WHERE a.modulo_id = $1',
      [id],
    );
    const n = (await query('DELETE FROM cons_modulos WHERE id = $1', [id])).rowCount;
    if (!n) falha(404, 'Módulo não encontrado.');
    for (const ax of anexos) await removerArquivoDisco(ax.caminho_disco);
    return [200, { ok: true }];
  }

  if ((r = caminho.match(/^\/api\/consultoria\/cursos\/(\d+)\/modulos\/ordenar$/)) && m === 'POST') {
    const cursoId = Number(r[1]);
    if (!Array.isArray(corpo.ids)) falha(400, 'ids: lista ordenada de módulos.');
    const ids = corpo.ids.map((x) => inteiro(x, { campo: 'módulo', obrigatorio: true }));
    await transacao(async () => {
      for (let i = 0; i < ids.length; i++) {
        await query('UPDATE cons_modulos SET ordem = $3 WHERE id = $1 AND curso_id = $2', [ids[i], cursoId, i]);
      }
    });
    return [200, { ok: true }];
  }

  // ---------- Aulas ----------
  if (caminho === '/api/consultoria/aulas' && m === 'POST') {
    const moduloId = inteiro(corpo.modulo_id, { campo: 'o módulo', obrigatorio: true });
    const mod = await linha('SELECT id, curso_id FROM cons_modulos WHERE id = $1', [moduloId]);
    if (!mod) falha(404, 'Módulo não encontrado.');

    const titulo = texto(corpo.titulo, { campo: 'o título da aula', max: 200, obrigatorio: true });
    const slug = await slugUnico('cons_aulas', corpo.slug || titulo, 'curso_id', mod.curso_id);
    const tipo = opcao(corpo.tipo, ['video', 'texto'], { campo: 'tipo da aula', padrao: 'video' });
    const descricao = texto(corpo.descricao, { campo: 'a descrição', max: 4000 }) || null;
    const conteudoTexto = tipo === 'texto' ? (texto(corpo.conteudo_texto, { campo: 'o conteúdo', max: 100000 }) || '') : null;
    const provedorHint = corpo.video_provedor ? opcao(corpo.video_provedor, ['pandavideo', 'youtube'], { campo: 'provedor do vídeo' }) : null;
    const videoInfo = tipo === 'video' ? normalizarVideo(corpo.video_ref, provedorHint) : null;
    if (tipo === 'video' && !videoInfo) falha(400, 'Informe a URL ou ID do vídeo (PandaVideo ou YouTube).');
    const videoProvedor = videoInfo?.provedor || 'pandavideo';
    const videoRef = videoInfo?.ref || null;
    const duracaoSeg = tipo === 'video' ? inteiro(corpo.duracao_seg ?? 0, { campo: 'a duração', min: 0, max: 864000 }) : 0;
    const publicada = corpo.publicada === undefined ? true : booleano(corpo.publicada, true);
    const liberarEmDias = corpo.liberar_em_dias === undefined ? 0 : inteiro(corpo.liberar_em_dias, { campo: 'dias para liberar', min: 0, max: 3650 });
    const proxOrdem = Number((await linha('SELECT COALESCE(MAX(ordem), -1) + 1 AS o FROM cons_aulas WHERE modulo_id = $1', [moduloId]))?.o || 0);
    const ordem = corpo.ordem === undefined ? proxOrdem : inteiro(corpo.ordem, { campo: 'ordem', min: 0, max: 9999 });

    const aula = await linha(
      `INSERT INTO cons_aulas (curso_id, modulo_id, titulo, slug, tipo, descricao, conteudo_texto, video_provedor, video_ref, duracao_seg, ordem, publicada, liberar_em_dias)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       RETURNING *`,
      [mod.curso_id, moduloId, titulo, slug, tipo, descricao, conteudoTexto, videoProvedor, videoRef, duracaoSeg, ordem, publicada, liberarEmDias],
    );
    return [201, { aula: { ...aula, anexos: [] } }];
  }

  if ((r = caminho.match(/^\/api\/consultoria\/aulas\/(\d+)$/)) && m === 'PATCH') {
    const id = Number(r[1]);
    const atual = await linha('SELECT * FROM cons_aulas WHERE id = $1', [id]);
    if (!atual) falha(404, 'Aula não encontrada.');

    const titulo = corpo.titulo === undefined ? atual.titulo : texto(corpo.titulo, { campo: 'o título', max: 200, obrigatorio: true });
    const slug = corpo.slug === undefined ? atual.slug : await slugUnico('cons_aulas', corpo.slug || titulo, 'curso_id', atual.curso_id, id);
    const tipo = corpo.tipo === undefined ? atual.tipo : opcao(corpo.tipo, ['video', 'texto'], { campo: 'tipo da aula' });
    const descricao = corpo.descricao === undefined ? atual.descricao : (texto(corpo.descricao, { campo: 'a descrição', max: 4000 }) || null);
    const conteudoTexto = tipo === 'texto'
      ? (corpo.conteudo_texto === undefined ? atual.conteudo_texto : (texto(corpo.conteudo_texto, { campo: 'o conteúdo', max: 100000 }) || ''))
      : null;
    const provedorHint = corpo.video_provedor ? opcao(corpo.video_provedor, ['pandavideo', 'youtube'], { campo: 'provedor do vídeo' }) : null;
    let videoProvedor = atual.video_provedor || 'pandavideo';
    let videoRef = atual.video_ref;
    if (tipo === 'video') {
      if (corpo.video_ref !== undefined) {
        const info = normalizarVideo(corpo.video_ref, provedorHint);
        if (!info) falha(400, 'Informe a URL ou ID do vídeo (PandaVideo ou YouTube).');
        videoProvedor = info.provedor;
        videoRef = info.ref;
      } else if (!videoRef) {
        falha(400, 'Informe a URL ou ID do vídeo (PandaVideo ou YouTube).');
      }
    } else {
      videoProvedor = 'pandavideo';
      videoRef = null;
    }
    const duracaoSeg = tipo === 'video'
      ? (corpo.duracao_seg === undefined ? atual.duracao_seg : inteiro(corpo.duracao_seg, { campo: 'a duração', min: 0, max: 864000 }))
      : 0;
    const ordem = corpo.ordem === undefined ? atual.ordem : inteiro(corpo.ordem, { campo: 'ordem', min: 0, max: 9999 });
    const publicada = corpo.publicada === undefined ? atual.publicada : booleano(corpo.publicada, atual.publicada);
    const liberarEmDias = corpo.liberar_em_dias === undefined ? Number(atual.liberar_em_dias || 0) : inteiro(corpo.liberar_em_dias, { campo: 'dias para liberar', min: 0, max: 3650 });

    const aula = await linha(
      `UPDATE cons_aulas SET
         titulo = $2, slug = $3, tipo = $4, descricao = $5, conteudo_texto = $6,
         video_provedor = $7, video_ref = $8, duracao_seg = $9, ordem = $10, publicada = $11, liberar_em_dias = $12, atualizado_em = now()
       WHERE id = $1
       RETURNING *`,
      [id, titulo, slug, tipo, descricao, conteudoTexto, videoProvedor, videoRef, duracaoSeg, ordem, publicada, liberarEmDias],
    );
    return [200, { aula }];
  }

  if ((r = caminho.match(/^\/api\/consultoria\/aulas\/(\d+)$/)) && m === 'DELETE') {
    const id = Number(r[1]);
    const anexos = await linhas('SELECT caminho_disco FROM cons_anexos WHERE aula_id = $1', [id]);
    const n = (await query('DELETE FROM cons_aulas WHERE id = $1', [id])).rowCount;
    if (!n) falha(404, 'Aula não encontrada.');
    for (const ax of anexos) await removerArquivoDisco(ax.caminho_disco);
    return [200, { ok: true }];
  }

  if ((r = caminho.match(/^\/api\/consultoria\/modulos\/(\d+)\/aulas\/ordenar$/)) && m === 'POST') {
    const moduloId = Number(r[1]);
    if (!Array.isArray(corpo.ids)) falha(400, 'ids: lista ordenada de aulas.');
    const ids = corpo.ids.map((x) => inteiro(x, { campo: 'aula', obrigatorio: true }));
    await transacao(async () => {
      for (let i = 0; i < ids.length; i++) {
        await query('UPDATE cons_aulas SET ordem = $3 WHERE id = $1 AND modulo_id = $2', [ids[i], moduloId, i]);
      }
    });
    return [200, { ok: true }];
  }

  // ---------- Anexos ----------
  if ((r = caminho.match(/^\/api\/consultoria\/aulas\/(\d+)\/anexos$/)) && m === 'POST') {
    const aulaId = Number(r[1]);
    if (!await linha('SELECT id FROM cons_aulas WHERE id = $1', [aulaId])) falha(404, 'Aula não encontrada.');
    const nomeOriginal = sanitizarNome(texto(corpo.nome_arquivo, { campo: 'o nome do arquivo', max: 140, obrigatorio: true }));
    const base64 = extrairBase64(corpo.conteudo_base64);
    if (!base64) falha(400, 'Envie o arquivo em conteudo_base64.');
    const buf = Buffer.from(base64, 'base64');
    if (!buf.length) falha(400, 'Arquivo vazio.');
    if (buf.length > LIMITE_ANEXO_BYTES) falha(413, 'Arquivo acima do limite de 15 MB.');

    const det = detectarMimeAnexo(buf, nomeOriginal);
    if (!det) falha(400, 'Tipo de arquivo não aceito. Envie PDF, DOCX, XLSX, PPTX, ZIP, PNG, JPG, WEBP ou TXT.');

    const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
    const caminhoDisco = await salvarArquivoDisco(u.conta_id, buf, 'anexos');
    const anexo = await linha(
      `INSERT INTO cons_anexos (aula_id, nome_original, extensao, content_type, tamanho_bytes, caminho_disco, sha256)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, aula_id, nome_original, extensao, tamanho_bytes, criado_em`,
      [aulaId, nomeOriginal, det.ext, det.mime, buf.length, caminhoDisco, sha256],
    );
    return [201, { anexo }];
  }

  if ((r = caminho.match(/^\/api\/consultoria\/anexos\/(\d+)$/)) && m === 'DELETE') {
    const id = Number(r[1]);
    const anexo = await linha('SELECT id, caminho_disco FROM cons_anexos WHERE id = $1', [id]);
    if (!anexo) falha(404, 'Anexo não encontrado.');
    await query('DELETE FROM cons_anexos WHERE id = $1', [id]);
    await removerArquivoDisco(anexo.caminho_disco);
    return [200, { ok: true }];
  }

  // ---------- Transcrições por aula (VTT/SRT/texto timestampado) ----------
  if ((r = caminho.match(/^\/api\/consultoria\/aulas\/(\d+)\/transcricao$/)) && m === 'GET') {
    const aulaId = Number(r[1]);
    if (!await linha('SELECT id FROM cons_aulas WHERE id = $1', [aulaId])) falha(404, 'Aula não encontrada.');
    const segmentos = await linhas(
      'SELECT inicio_seg, fim_seg, texto FROM cons_transcricoes WHERE aula_id = $1 ORDER BY ordem ASC, inicio_seg ASC LIMIT 500',
      [aulaId],
    );
    const total = (await linha('SELECT COUNT(*)::int AS n FROM cons_transcricoes WHERE aula_id = $1', [aulaId]))?.n || 0;
    return [200, { total_segmentos: Number(total), segmentos }];
  }

  if ((r = caminho.match(/^\/api\/consultoria\/aulas\/(\d+)\/transcricao$/)) && m === 'PUT') {
    const aulaId = Number(r[1]);
    if (!await linha('SELECT id FROM cons_aulas WHERE id = $1', [aulaId])) falha(404, 'Aula não encontrada.');
    const conteudo = typeof corpo.conteudo === 'string' ? corpo.conteudo : '';
    const segmentos = parsearTranscricao(conteudo);
    if (conteudo.trim() && segmentos.length === 0) {
      falha(400, 'Não foi possível identificar timestamps. Envie um arquivo .vtt, .srt ou linhas no formato "MM:SS texto".');
    }

    await transacao(async () => {
      await query('DELETE FROM cons_transcricoes WHERE aula_id = $1', [aulaId]);
      if (segmentos.length) {
        for (let i = 0; i < segmentos.length; i += 200) {
          const lote = segmentos.slice(i, i + 200);
          const vals = [];
          const ph = lote.map((seg, idx) => {
            const b = idx * 6;
            vals.push(aulaId, i + idx, seg.inicio_seg, seg.fim_seg, seg.texto, seg.texto_busca);
            return `($${b + 1}, $${b + 2}, $${b + 3}, $${b + 4}, $${b + 5}, to_tsvector('simple', $${b + 6}))`;
          });
          await query(
            `INSERT INTO cons_transcricoes (aula_id, ordem, inicio_seg, fim_seg, texto, busca)
             VALUES ${ph.join(', ')}`,
            vals,
          );
        }
      }
    });

    await registrarAuditoria({
      usuario: u,
      acao: 'cons_transcricao.atualizar',
      entidade: 'cons_aula',
      entidadeId: aulaId,
      depois: { aula_id: aulaId, segmentos: segmentos.length },
      req,
    });
    return [200, { ok: true, total_segmentos: segmentos.length }];
  }

  // ---------- Moderação de Comentários ----------
  if (caminho === '/api/consultoria/comentarios' && m === 'GET') {
    const cursoId = inteiro(params.get('curso'), { campo: 'curso' });
    const turmaId = inteiro(params.get('turma'), { campo: 'turma' });
    const conds = ['cm.excluido_em IS NULL'];
    const vals = [];
    if (cursoId) { vals.push(cursoId); conds.push(`cm.curso_id = $${vals.length}`); }
    if (turmaId) { vals.push(turmaId); conds.push(`cm.turma_id = $${vals.length}`); }

    const rows = await linhas(
      `SELECT cm.id, cm.parent_id, cm.turma_id, t.nome AS turma_nome,
              cm.curso_id, c.titulo AS curso_titulo, c.slug AS curso_slug,
              cm.aula_id, a.titulo AS aula_titulo, a.slug AS aula_slug,
              cm.autor_tipo, cm.membro_id, cm.usuario_id,
              CASE WHEN cm.autor_tipo = 'membro' THEN me.nome ELSE COALESCE(us.nome, 'Equipe') END AS autor_nome,
              CASE WHEN cm.autor_tipo = 'membro' THEN me.email ELSE us.email END AS autor_email,
              cm.texto, cm.criado_em
       FROM cons_comentarios cm
       JOIN cons_turmas t ON t.id = cm.turma_id
       JOIN cons_cursos c ON c.id = cm.curso_id
       JOIN cons_aulas a ON a.id = cm.aula_id
       LEFT JOIN membros me ON me.id = cm.membro_id
       LEFT JOIN usuarios us ON us.id = cm.usuario_id
       WHERE ${conds.join(' AND ')}
       ORDER BY cm.criado_em ASC, cm.id ASC`,
      vals,
    );

    const mapa = new Map();
    const raizes = [];
    for (const row of rows) {
      if (row.parent_id === null) {
        const th = { ...row, respostas: [] };
        mapa.set(row.id, th);
        raizes.push(th);
      } else if (mapa.has(row.parent_id)) {
        mapa.get(row.parent_id).respostas.push(row);
      }
    }
    return [200, { comentarios: raizes.reverse().slice(0, 100) }];
  }

  if ((r = caminho.match(/^\/api\/consultoria\/comentarios\/(\d+)\/responder$/)) && m === 'POST') {
    const id = Number(r[1]);
    const raiz = await linha(
      `SELECT cm.id, cm.turma_id, cm.curso_id, cm.aula_id, cm.parent_id, cm.membro_id, cm.autor_tipo,
              a.slug AS aula_slug, a.titulo AS aula_titulo, c.slug AS curso_slug
       FROM cons_comentarios cm
       JOIN cons_aulas a ON a.id = cm.aula_id
       JOIN cons_cursos c ON c.id = cm.curso_id
       WHERE cm.id = $1 AND cm.excluido_em IS NULL`,
      [id],
    );
    if (!raiz) falha(404, 'Comentário não encontrado.');
    const parentId = raiz.parent_id ?? raiz.id;
    const txt = texto(corpo.texto, { campo: 'a resposta', max: 2400, obrigatorio: true });

    const resp = await linha(
      `INSERT INTO cons_comentarios (turma_id, curso_id, aula_id, parent_id, autor_tipo, usuario_id, texto)
       VALUES ($1, $2, $3, $4, 'equipe', $5, $6)
       RETURNING id, parent_id, turma_id, autor_tipo, texto, criado_em`,
      [raiz.turma_id, raiz.curso_id, raiz.aula_id, parentId, u.id, txt],
    );

    if (raiz.autor_tipo === 'membro' && raiz.membro_id) {
      await query(
        `INSERT INTO cons_notificacoes (membro_id, tipo, titulo, mensagem, destino_url)
         VALUES ($1, 'comentario', 'A equipe respondeu ao seu comentário', $2, $3)`,
        [
          raiz.membro_id,
          `${raiz.aula_titulo}: "${txt.slice(0, 140)}"`,
          `/clientes/cursos/${raiz.curso_slug}/aulas/${raiz.aula_slug}`,
        ],
      );
    }

    await registrarAuditoria({ usuario: u, acao: 'cons_comentario.responder', entidade: 'cons_comentario', entidadeId: resp.id, depois: { parent_id: parentId }, req });
    return [201, { comentario: { ...resp, autor_nome: u.nome } }];
  }

  if ((r = caminho.match(/^\/api\/consultoria\/comentarios\/(\d+)$/)) && m === 'DELETE') {
    const id = Number(r[1]);
    const n = (await query(
      'UPDATE cons_comentarios SET excluido_em = now() WHERE id = $1 AND excluido_em IS NULL',
      [id],
    )).rowCount;
    if (!n) falha(404, 'Comentário não encontrado.');
    await registrarAuditoria({ usuario: u, acao: 'cons_comentario.excluir', entidade: 'cons_comentario', entidadeId: id, req });
    return [200, { ok: true }];
  }

  // ---------- Atendimento recebido ----------
  if (caminho === '/api/consultoria/atendimentos' && m === 'GET') {
    const status = params.get('status');
    const conds = [];
    const vals = [];
    if (status && ['aberta', 'respondida', 'fechada'].includes(status)) {
      vals.push(status);
      conds.push(`at.status = $${vals.length}`);
    }
    const atendimentos = await linhas(
      `SELECT at.id, at.membro_id, me.nome AS membro_nome, me.email AS membro_email,
              at.curso_id, c.titulo AS curso_titulo,
              at.mensagem, at.status, at.resposta, at.respondido_em,
              us.nome AS respondido_por_nome, at.criado_em
       FROM cons_atendimentos at
       JOIN membros me ON me.id = at.membro_id
       LEFT JOIN cons_cursos c ON c.id = at.curso_id
       LEFT JOIN usuarios us ON us.id = at.respondido_por
       ${conds.length ? `WHERE ${conds.join(' AND ')}` : ''}
       ORDER BY CASE at.status WHEN 'aberta' THEN 0 WHEN 'respondida' THEN 1 ELSE 2 END, at.criado_em DESC`,
      vals,
    );
    return [200, { atendimentos }];
  }

  if ((r = caminho.match(/^\/api\/consultoria\/atendimentos\/(\d+)\/responder$/)) && m === 'POST') {
    const id = Number(r[1]);
    const atual = await linha('SELECT id, membro_id FROM cons_atendimentos WHERE id = $1', [id]);
    if (!atual) falha(404, 'Atendimento não encontrado.');
    const respostaTxt = texto(corpo.resposta, { campo: 'a resposta', max: 4000, obrigatorio: true });

    const atendimento = await linha(
      `UPDATE cons_atendimentos
       SET resposta = $2, status = 'respondida', respondido_por = $3, respondido_em = now(), atualizado_em = now()
       WHERE id = $1
       RETURNING *`,
      [id, respostaTxt, u.id],
    );
    await query(
      `INSERT INTO cons_notificacoes (membro_id, tipo, titulo, mensagem, destino_url)
       VALUES ($1, 'atendimento', 'Sua solicitação foi respondida', $2, '/clientes/atendimento')`,
      [atual.membro_id, respostaTxt.slice(0, 160)],
    );
    await registrarAuditoria({ usuario: u, acao: 'cons_atendimento.responder', entidade: 'cons_atendimento', entidadeId: id, req });
    return [200, { atendimento }];
  }

  if ((r = caminho.match(/^\/api\/consultoria\/atendimentos\/(\d+)\/fechar$/)) && m === 'POST') {
    const id = Number(r[1]);
    const n = (await query(
      `UPDATE cons_atendimentos SET status = 'fechada', atualizado_em = now() WHERE id = $1`,
      [id],
    )).rowCount;
    if (!n) falha(404, 'Atendimento não encontrado.');
    return [200, { ok: true }];
  }

  // ---------- Certificados emitidos ----------
  if (caminho === '/api/consultoria/certificados' && m === 'GET') {
    const cursoId = inteiro(params.get('curso'), { campo: 'curso' });
    const conds = [];
    const vals = [];
    if (cursoId) { vals.push(cursoId); conds.push(`cert.curso_id = $${vals.length}`); }
    const certificados = await linhas(
      `SELECT cert.id, cert.codigo_verificacao AS codigo, cert.membro_id, me.nome AS membro_nome, me.email AS membro_email,
              cert.curso_id, c.titulo AS curso_titulo, cert.carga_horaria_min, cert.emitido_em
       FROM cons_certificados cert
       JOIN membros me ON me.id = cert.membro_id
       JOIN cons_cursos c ON c.id = cert.curso_id
       ${conds.length ? `WHERE ${conds.join(' AND ')}` : ''}
       ORDER BY cert.emitido_em DESC, cert.id DESC
       LIMIT 300`,
      vals,
    );
    return [200, { certificados }];
  }

  // ---------- FASE 4: Quizzes ----------
  if (caminho === '/api/consultoria/quizzes' && m === 'GET') {
    const cursoId = inteiro(params.get('curso'), { campo: 'curso' });
    const conds = [];
    const vals = [];
    if (cursoId) { vals.push(cursoId); conds.push(`q.curso_id = $${vals.length}`); }
    const quizzes = await linhas(
      `SELECT q.*, c.titulo AS curso_titulo, a.titulo AS aula_titulo,
              (SELECT COUNT(*)::int FROM cons_quiz_perguntas p WHERE p.quiz_id = q.id) AS total_perguntas,
              (SELECT COUNT(*)::int FROM cons_quiz_tentativas t WHERE t.quiz_id = q.id) AS total_tentativas
       FROM cons_quizzes q
       JOIN cons_cursos c ON c.id = q.curso_id
       LEFT JOIN cons_aulas a ON a.id = q.aula_id
       ${conds.length ? `WHERE ${conds.join(' AND ')}` : ''}
       ORDER BY q.curso_id ASC, q.ordem ASC, q.id ASC`,
      vals,
    );
    return [200, { quizzes }];
  }

  if ((r = caminho.match(/^\/api\/consultoria\/quizzes\/(\d+)$/)) && m === 'GET') {
    const id = Number(r[1]);
    const quiz = await linha(
      `SELECT q.*, c.titulo AS curso_titulo, a.titulo AS aula_titulo
       FROM cons_quizzes q JOIN cons_cursos c ON c.id = q.curso_id LEFT JOIN cons_aulas a ON a.id = q.aula_id
       WHERE q.id = $1`,
      [id],
    );
    if (!quiz) falha(404, 'Quiz não encontrado.');
    const perguntas = await linhas(
      'SELECT * FROM cons_quiz_perguntas WHERE quiz_id = $1 ORDER BY ordem ASC, id ASC',
      [id],
    );
    return [200, { quiz, perguntas }];
  }

  if (caminho === '/api/consultoria/quizzes' && m === 'POST') {
    const cursoId = inteiro(corpo.curso_id, { campo: 'o curso', obrigatorio: true });
    if (!await linha('SELECT id FROM cons_cursos WHERE id = $1', [cursoId])) falha(404, 'Curso não encontrado.');
    const aulaId = corpo.aula_id ? inteiro(corpo.aula_id, { campo: 'a aula' }) : null;
    const titulo = texto(corpo.titulo, { campo: 'o título do quiz', max: 180, obrigatorio: true });
    const descricao = texto(corpo.descricao, { campo: 'a descrição', max: 2000 }) || null;
    const notaMinima = corpo.nota_minima === undefined ? 70 : inteiro(corpo.nota_minima, { campo: 'nota mínima', min: 0, max: 100 });
    const publicado = corpo.publicado === undefined ? true : booleano(corpo.publicado, true);
    const quiz = await linha(
      `INSERT INTO cons_quizzes (curso_id, aula_id, titulo, descricao, nota_minima, publicado)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [cursoId, aulaId, titulo, descricao, notaMinima, publicado],
    );
    await registrarAuditoria({ usuario: u, acao: 'cons_quiz.criar', entidade: 'cons_quiz', entidadeId: quiz.id, depois: { titulo, curso_id: cursoId }, req });
    return [201, { quiz }];
  }

  if ((r = caminho.match(/^\/api\/consultoria\/quizzes\/(\d+)$/)) && m === 'PATCH') {
    const id = Number(r[1]);
    const atual = await linha('SELECT * FROM cons_quizzes WHERE id = $1', [id]);
    if (!atual) falha(404, 'Quiz não encontrado.');
    const titulo = corpo.titulo === undefined ? atual.titulo : texto(corpo.titulo, { campo: 'o título', max: 180, obrigatorio: true });
    const descricao = corpo.descricao === undefined ? atual.descricao : (texto(corpo.descricao, { campo: 'a descrição', max: 2000 }) || null);
    const notaMinima = corpo.nota_minima === undefined ? Number(atual.nota_minima || 0) : inteiro(corpo.nota_minima, { campo: 'nota mínima', min: 0, max: 100 });
    const publicado = corpo.publicado === undefined ? atual.publicado : booleano(corpo.publicado, atual.publicado);
    const quiz = await linha(
      `UPDATE cons_quizzes SET titulo = $2, descricao = $3, nota_minima = $4, publicado = $5, atualizado_em = now()
       WHERE id = $1 RETURNING *`,
      [id, titulo, descricao, notaMinima, publicado],
    );
    return [200, { quiz }];
  }

  if ((r = caminho.match(/^\/api\/consultoria\/quizzes\/(\d+)$/)) && m === 'DELETE') {
    const id = Number(r[1]);
    const n = (await query('DELETE FROM cons_quizzes WHERE id = $1', [id])).rowCount;
    if (!n) falha(404, 'Quiz não encontrado.');
    return [200, { ok: true }];
  }

  if ((r = caminho.match(/^\/api\/consultoria\/quizzes\/(\d+)\/perguntas$/)) && m === 'POST') {
    const quizId = Number(r[1]);
    if (!await linha('SELECT id FROM cons_quizzes WHERE id = $1', [quizId])) falha(404, 'Quiz não encontrado.');
    const enunciado = texto(corpo.enunciado, { campo: 'o enunciado', max: 1000, obrigatorio: true });
    const opcoes = Array.isArray(corpo.opcoes)
      ? corpo.opcoes.map((o) => String(o ?? '').trim()).filter(Boolean).slice(0, 8)
      : [];
    if (opcoes.length < 2) falha(400, 'Informe pelo menos 2 alternativas.');
    const corretaIndice = inteiro(corpo.correta_indice, { campo: 'a alternativa correta', min: 0, max: opcoes.length - 1, obrigatorio: true });
    const explicacao = texto(corpo.explicacao, { campo: 'a explicação', max: 1000 }) || null;
    const proxOrdem = Number((await linha('SELECT COALESCE(MAX(ordem), -1) + 1 AS o FROM cons_quiz_perguntas WHERE quiz_id = $1', [quizId]))?.o || 0);
    const pergunta = await linha(
      `INSERT INTO cons_quiz_perguntas (quiz_id, enunciado, opcoes, correta_indice, explicacao, ordem)
       VALUES ($1, $2, $3::jsonb, $4, $5, $6) RETURNING *`,
      [quizId, enunciado, JSON.stringify(opcoes), corretaIndice, explicacao, proxOrdem],
    );
    return [201, { pergunta }];
  }

  if ((r = caminho.match(/^\/api\/consultoria\/quiz-perguntas\/(\d+)$/)) && m === 'DELETE') {
    const id = Number(r[1]);
    const n = (await query('DELETE FROM cons_quiz_perguntas WHERE id = $1', [id])).rowCount;
    if (!n) falha(404, 'Pergunta não encontrada.');
    return [200, { ok: true }];
  }

  if ((r = caminho.match(/^\/api\/consultoria\/quizzes\/(\d+)\/tentativas$/)) && m === 'GET') {
    const quizId = Number(r[1]);
    const quiz = await linha('SELECT id, titulo, nota_minima FROM cons_quizzes WHERE id = $1', [quizId]);
    if (!quiz) falha(404, 'Quiz não encontrado.');

    const perguntas = await linhas(
      'SELECT id, enunciado, opcoes, correta_indice, ordem FROM cons_quiz_perguntas WHERE quiz_id = $1 ORDER BY ordem ASC, id ASC',
      [quizId],
    );

    const tentativas = await linhas(
      `SELECT t.id, t.membro_id, me.nome AS membro_nome, me.email AS membro_email,
              t.respostas, t.acertos, t.total_perguntas, t.nota_pct, t.aprovado, t.criado_em
       FROM cons_quiz_tentativas t
       JOIN membros me ON me.id = t.membro_id
       WHERE t.quiz_id = $1
       ORDER BY t.criado_em DESC, t.id DESC
       LIMIT 200`,
      [quizId],
    );

    return [200, {
      quiz,
      perguntas: perguntas.map((p) => ({
        id: p.id,
        enunciado: p.enunciado,
        opcoes: Array.isArray(p.opcoes) ? p.opcoes : [],
        correta_indice: Number(p.correta_indice),
      })),
      tentativas: tentativas.map((t) => ({
        id: t.id,
        membro_id: t.membro_id,
        membro_nome: t.membro_nome,
        membro_email: t.membro_email,
        respostas: t.respostas && typeof t.respostas === 'object' ? t.respostas : {},
        acertos: Number(t.acertos || 0),
        total_perguntas: Number(t.total_perguntas || 0),
        nota_pct: Number(t.nota_pct || 0),
        aprovado: Boolean(t.aprovado),
        criado_em: t.criado_em,
      })),
    }];
  }

  // ---------- FASE 4: Comunidades ----------
  if (caminho === '/api/consultoria/comunidades' && m === 'GET') {
    const comunidades = await linhas(
      `SELECT cm.*, t.nome AS turma_nome,
              (SELECT COUNT(*)::int FROM cons_posts p WHERE p.comunidade_id = cm.id AND p.apagado_em IS NULL) AS total_posts
       FROM cons_comunidades cm
       LEFT JOIN cons_turmas t ON t.id = cm.turma_id
       ORDER BY cm.ordem ASC, cm.id ASC`,
    );
    return [200, { comunidades }];
  }

  if (caminho === '/api/consultoria/comunidades' && m === 'POST') {
    const nome = texto(corpo.nome, { campo: 'o nome', max: 120, obrigatorio: true });
    const slug = await slugUnico('cons_comunidades', corpo.slug || nome);
    const descricao = texto(corpo.descricao, { campo: 'a descrição', max: 1000 }) || null;
    const turmaId = corpo.turma_id ? inteiro(corpo.turma_id, { campo: 'a turma' }) : null;
    const ativa = corpo.ativa === undefined ? true : booleano(corpo.ativa, true);
    const proxOrdem = Number((await linha('SELECT COALESCE(MAX(ordem), -1) + 1 AS o FROM cons_comunidades'))?.o || 0);
    const comunidade = await linha(
      `INSERT INTO cons_comunidades (turma_id, nome, slug, descricao, ativa, ordem)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [turmaId, nome, slug, descricao, ativa, proxOrdem],
    );
    await registrarAuditoria({ usuario: u, acao: 'cons_comunidade.criar', entidade: 'cons_comunidade', entidadeId: comunidade.id, depois: { nome }, req });
    return [201, { comunidade }];
  }

  if ((r = caminho.match(/^\/api\/consultoria\/comunidades\/(\d+)$/)) && m === 'PATCH') {
    const id = Number(r[1]);
    const atual = await linha('SELECT * FROM cons_comunidades WHERE id = $1', [id]);
    if (!atual) falha(404, 'Comunidade não encontrada.');
    const nome = corpo.nome === undefined ? atual.nome : texto(corpo.nome, { campo: 'o nome', max: 120, obrigatorio: true });
    const descricao = corpo.descricao === undefined ? atual.descricao : (texto(corpo.descricao, { campo: 'a descrição', max: 1000 }) || null);
    const turmaId = corpo.turma_id === undefined ? atual.turma_id : (corpo.turma_id ? inteiro(corpo.turma_id, { campo: 'a turma' }) : null);
    const ativa = corpo.ativa === undefined ? atual.ativa : booleano(corpo.ativa, atual.ativa);
    const comunidade = await linha(
      `UPDATE cons_comunidades SET nome = $2, descricao = $3, turma_id = $4, ativa = $5 WHERE id = $1 RETURNING *`,
      [id, nome, descricao, turmaId, ativa],
    );
    return [200, { comunidade }];
  }

  if ((r = caminho.match(/^\/api\/consultoria\/comunidades\/(\d+)$/)) && m === 'DELETE') {
    const id = Number(r[1]);
    const n = (await query('DELETE FROM cons_comunidades WHERE id = $1', [id])).rowCount;
    if (!n) falha(404, 'Comunidade não encontrada.');
    return [200, { ok: true }];
  }

  if ((r = caminho.match(/^\/api\/consultoria\/comunidades\/(\d+)\/posts$/)) && m === 'GET') {
    const cmId = Number(r[1]);
    const posts = await linhas(
      `SELECT p.id, p.comunidade_id, p.autor_tipo, p.titulo, p.texto, p.fixado, p.criado_em,
              CASE WHEN p.autor_tipo = 'equipe' THEN COALESCE(u.nome, 'Equipe') ELSE COALESCE(me.nome, 'Membro') END AS autor_nome,
              (SELECT COUNT(*)::int FROM cons_post_respostas rp WHERE rp.post_id = p.id AND rp.apagado_em IS NULL) AS total_respostas,
              (SELECT COUNT(*)::int FROM cons_post_curtidas c WHERE c.post_id = p.id) AS curtidas
       FROM cons_posts p
       LEFT JOIN membros me ON me.id = p.membro_id
       LEFT JOIN usuarios u ON u.id = p.usuario_id
       WHERE p.comunidade_id = $1 AND p.apagado_em IS NULL
       ORDER BY p.fixado DESC, p.criado_em DESC LIMIT 100`,
      [cmId],
    );
    return [200, { posts }];
  }

  if ((r = caminho.match(/^\/api\/consultoria\/comunidades\/posts\/(\d+)\/fixar$/)) && m === 'POST') {
    const id = Number(r[1]);
    const post = await linha(
      'UPDATE cons_posts SET fixado = NOT fixado, atualizado_em = now() WHERE id = $1 AND apagado_em IS NULL RETURNING id, fixado',
      [id],
    );
    if (!post) falha(404, 'Publicação não encontrada.');
    return [200, { post }];
  }

  if ((r = caminho.match(/^\/api\/consultoria\/comunidades\/posts\/(\d+)\/responder$/)) && m === 'POST') {
    const postId = Number(r[1]);
    const post = await linha('SELECT id, membro_id FROM cons_posts WHERE id = $1 AND apagado_em IS NULL', [postId]);
    if (!post) falha(404, 'Publicação não encontrada.');
    const txt = texto(corpo.texto, { campo: 'a resposta', max: 3000, obrigatorio: true });
    const resp = await linha(
      `INSERT INTO cons_post_respostas (post_id, autor_tipo, usuario_id, texto)
       VALUES ($1, 'equipe', $2, $3) RETURNING *`,
      [postId, u.id, txt],
    );
    if (post.membro_id) {
      await query(
        `INSERT INTO cons_notificacoes (membro_id, tipo, titulo, mensagem, destino_url)
         VALUES ($1, 'comunidade', 'A equipe respondeu à sua publicação', $2, '/clientes/comunidade')`,
        [post.membro_id, txt.slice(0, 140)],
      ).catch(() => {});
    }
    return [201, { resposta: { ...resp, autor_nome: u.nome } }];
  }

  if ((r = caminho.match(/^\/api\/consultoria\/comunidades\/posts\/(\d+)$/)) && m === 'DELETE') {
    const id = Number(r[1]);
    const n = (await query('UPDATE cons_posts SET apagado_em = now() WHERE id = $1 AND apagado_em IS NULL', [id])).rowCount;
    if (!n) falha(404, 'Publicação não encontrada.');
    return [200, { ok: true }];
  }

  // ---------- FASE 3 (Conclusão): Ranking por turma ----------
  if (caminho === '/api/consultoria/ranking' && m === 'GET') {
    const turmaId = inteiro(params.get('turma'), { campo: 'turma' });
    const rows = turmaId
      ? await linhas(
          `SELECT me.id AS membro_id, me.nome, me.email, me.foto,
                  COALESCE(SUM(x.pontos), 0)::int AS xp_total
           FROM membros me
           JOIN cons_matriculas mat
             ON mat.membro_id = me.id
            AND mat.turma_id = $1
            AND mat.status = 'ativa'
            AND (mat.expira_em IS NULL OR mat.expira_em > now())
           LEFT JOIN cons_xp_eventos x ON x.membro_id = me.id
           WHERE me.ativo = true
           GROUP BY me.id, me.nome, me.email, me.foto
           ORDER BY xp_total DESC, me.nome ASC
           LIMIT 200`,
          [turmaId],
        )
      : await linhas(
          `SELECT me.id AS membro_id, me.nome, me.email, me.foto,
                  COALESCE(SUM(x.pontos), 0)::int AS xp_total
           FROM membros me
           LEFT JOIN cons_xp_eventos x ON x.membro_id = me.id
           WHERE me.ativo = true
           GROUP BY me.id, me.nome, me.email, me.foto
           ORDER BY xp_total DESC, me.nome ASC
           LIMIT 200`,
        );

    const ranking = rows.map((row, idx) => {
      const xp = Number(row.xp_total || 0);
      return {
        posicao: idx + 1,
        membro_id: row.membro_id,
        nome: row.nome,
        email: row.email,
        foto: row.foto || null,
        xp_total: xp,
        nivel: 1 + Math.floor(xp / 200),
      };
    });
    return [200, { turma_id: turmaId || null, ranking }];
  }

  return null;
}
