// Rotas autenticadas do Portal de Membros (/api/membros/*) — Área de Clientes / Consultoria.
// Todas rodam dentro de comConta(membro.conta_id, ...) e respeitam estritamente a RLS.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { banco, comConta, linha, linhas, query } from './db.js';
import { conferirSenha, excedeu, hashSenha, validarFoto, validarSenha } from './auth.js';
import { membroPublico } from './consultoria-auth.js';
import { montarUrlEmbed } from './consultoria-video.js';
import { montarTsQuery, normalizarBusca } from './consultoria-transcricao.js';
import { gerarPdfCertificado } from './consultoria-certificado-pdf.js';
import { booleano, falha, inteiro, opcao, texto } from './http.js';

const PASTA_API = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function pastaConsultoria() {
  const base = path.resolve(process.env.DOCS_PASTA || path.join(PASTA_API, '.documentos-privados'));
  return path.join(base, 'consultoria');
}

function resolverCaminhoSeguro(caminhoRel) {
  const raiz = pastaConsultoria();
  const absoluto = path.resolve(raiz, String(caminhoRel || ''));
  if (!absoluto.startsWith(raiz + path.sep)) falha(403, 'Caminho de arquivo inválido.');
  return { raiz, absoluto };
}

function corPlayer() {
  return String(process.env.CONSULTORIA_PLAYER_COR || 'e2603f').replace(/^#/, '');
}

async function cursosLiberadosIds(membroId) {
  const rows = await linhas(
    `SELECT DISTINCT tc.curso_id
     FROM cons_matriculas mat
     JOIN cons_turmas t ON t.id = mat.turma_id AND t.ativa = true
     JOIN cons_turma_cursos tc ON tc.turma_id = t.id
     JOIN cons_cursos c ON c.id = tc.curso_id AND c.publicado = true
     WHERE mat.membro_id = $1
       AND mat.status = 'ativa'
       AND (mat.expira_em IS NULL OR mat.expira_em > now())`,
    [membroId],
  );
  return new Set(rows.map((r) => Number(r.curso_id)));
}

async function turmasLiberadasDoCurso(membroId, cursoId) {
  const rows = await linhas(
    `SELECT mat.turma_id
     FROM cons_matriculas mat
     JOIN cons_turmas t ON t.id = mat.turma_id AND t.ativa = true
     JOIN cons_turma_cursos tc ON tc.turma_id = t.id AND tc.curso_id = $2
     JOIN cons_cursos c ON c.id = tc.curso_id AND c.publicado = true
     WHERE mat.membro_id = $1
       AND mat.status = 'ativa'
       AND (mat.expira_em IS NULL OR mat.expira_em > now())
     ORDER BY mat.liberado_em DESC, mat.id DESC`,
    [membroId, cursoId],
  );
  return rows.map((r) => Number(r.turma_id));
}

async function matriculaMaisAntigaDoCurso(membroId, cursoId) {
  const row = await linha(
    `SELECT MIN(mat.liberado_em) AS liberado_em
     FROM cons_matriculas mat
     JOIN cons_turmas t ON t.id = mat.turma_id AND t.ativa = true
     JOIN cons_turma_cursos tc ON tc.turma_id = t.id AND tc.curso_id = $2
     WHERE mat.membro_id = $1
       AND mat.status = 'ativa'
       AND (mat.expira_em IS NULL OR mat.expira_em > now())`,
    [membroId, cursoId],
  );
  return row?.liberado_em ? new Date(row.liberado_em) : null;
}

function calcularDrip(liberadoEm, modDias, aulaDias) {
  const dias = Math.max(Number(modDias || 0), Number(aulaDias || 0));
  if (dias <= 0 || !liberadoEm) return { liberada: true, libera_em: null, dias_restantes: 0 };
  const base = liberadoEm instanceof Date ? liberadoEm : new Date(liberadoEm);
  const liberaMs = base.getTime() + dias * 86400_000;
  const diffMs = liberaMs - Date.now();
  if (diffMs <= 0) return { liberada: true, libera_em: new Date(liberaMs).toISOString(), dias_restantes: 0 };
  return {
    liberada: false,
    libera_em: new Date(liberaMs).toISOString(),
    dias_restantes: Math.max(1, Math.ceil(diffMs / 86400_000)),
  };
}

async function comunidadesDoMembroIds(membroId) {
  const rows = await linhas(
    `SELECT DISTINCT cm.id
     FROM cons_comunidades cm
     LEFT JOIN cons_matriculas mat
       ON mat.turma_id = cm.turma_id
      AND mat.membro_id = $1
      AND mat.status = 'ativa'
      AND (mat.expira_em IS NULL OR mat.expira_em > now())
     LEFT JOIN cons_turmas t ON t.id = cm.turma_id AND t.ativa = true
     WHERE cm.ativa = true
       AND (cm.turma_id IS NULL OR (mat.id IS NOT NULL AND t.id IS NOT NULL))`,
    [membroId],
  );
  return new Set(rows.map((r) => Number(r.id)));
}

const XP_EVENTOS = {
  aula_concluida: 10,
  comentario: 5,
  post_comunidade: 10,
  quiz_aprovado: 50,
  certificado: 100,
};
const nivelDeXp = (xp) => 1 + Math.floor(Math.max(0, Number(xp || 0)) / 200);

async function concederXp(membroId, evento, referenciaId) {
  const pontos = XP_EVENTOS[evento];
  if (!pontos || !membroId || !referenciaId) return;
  await query(
    `INSERT INTO cons_xp_eventos (membro_id, evento, referencia_id, pontos)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (conta_id, membro_id, evento, referencia_id) DO NOTHING`,
    [membroId, evento, referenciaId, pontos],
  ).catch(() => {});
}

async function progressoDoCurso(membroId, cursoId) {
  const r = await linha(
    `SELECT
       COUNT(a.id)::int AS total,
       COUNT(a.id) FILTER (WHERE p.concluida = true)::int AS concluidas
     FROM cons_aulas a
     LEFT JOIN cons_progressos p ON p.aula_id = a.id AND p.membro_id = $1
     WHERE a.curso_id = $2 AND a.publicada = true`,
    [membroId, cursoId],
  );
  const total = Number(r?.total || 0);
  const concluidas = Number(r?.concluidas || 0);
  const pct = total > 0 ? Math.round((concluidas / total) * 100) : 0;
  return { total, concluidas, pct };
}

const ALFABETO_CERT = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function gerarCodigoCertificado() {
  const bytes = crypto.randomBytes(8);
  let p = '';
  for (let i = 0; i < 8; i++) p += ALFABETO_CERT[bytes[i] % ALFABETO_CERT.length];
  return `CERT-${p.slice(0, 4)}-${p.slice(4, 8)}`;
}

async function garantirCertificadoSeConcluido(membro, cursoId) {
  const existente = await linha(
    `SELECT id, codigo_verificacao, carga_horaria_min, emitido_em, dados_snapshot
     FROM cons_certificados WHERE membro_id = $1 AND curso_id = $2`,
    [membro.id, cursoId],
  );
  if (existente) {
    return { codigo: existente.codigo_verificacao, emitido_em: existente.emitido_em, carga_horaria_min: Number(existente.carga_horaria_min || 0) };
  }

  const curso = await linha(
    `SELECT c.id, c.titulo, c.slug, c.publicado, c.certificado_ativo, c.carga_horaria_min,
            c.certificado_assinante, c.certificado_cargo, co.nome AS escritorio_nome,
            (SELECT COALESCE(SUM(a.duracao_seg), 0)::int FROM cons_aulas a WHERE a.curso_id = c.id AND a.publicada = true) AS duracao_total_seg
     FROM cons_cursos c
     JOIN contas co ON co.id = c.conta_id
     WHERE c.id = $1`,
    [cursoId],
  );
  if (!curso || !curso.publicado || !curso.certificado_ativo) return null;

  const prog = await progressoDoCurso(membro.id, cursoId);
  if (prog.total === 0 || prog.concluidas < prog.total) return null;

  const cargaMin = curso.carga_horaria_min && Number(curso.carga_horaria_min) > 0
    ? Number(curso.carga_horaria_min)
    : curso.duracao_total_seg > 0
      ? Math.max(1, Math.ceil(Number(curso.duracao_total_seg) / 60))
      : 0;

  const snapshot = {
    membro_nome: membro.nome,
    curso_titulo: curso.titulo,
    curso_slug: curso.slug,
    escritorio_nome: curso.escritorio_nome,
    assinante: curso.certificado_assinante || curso.escritorio_nome,
    cargo: curso.certificado_cargo || null,
    carga_horaria_min: cargaMin,
  };

  for (let tentativa = 0; tentativa < 5; tentativa++) {
    const codigo = gerarCodigoCertificado();
    try {
      const inserido = await linha(
        `INSERT INTO cons_certificados (membro_id, curso_id, codigo_verificacao, carga_horaria_min, dados_snapshot)
         VALUES ($1, $2, $3, $4, $5::jsonb)
         ON CONFLICT (conta_id, membro_id, curso_id) DO NOTHING
         RETURNING id, codigo_verificacao, carga_horaria_min, emitido_em`,
        [membro.id, cursoId, codigo, cargaMin, JSON.stringify(snapshot)],
      );
      if (inserido) {
        await query(
          `INSERT INTO cons_notificacoes (membro_id, tipo, titulo, mensagem, destino_url)
           VALUES ($1, 'certificado', $2, $3, '/clientes/certificados')`,
          [
            membro.id,
            'Certificado disponível!',
            `Seu certificado do curso "${curso.titulo}" já está pronto para download.`,
          ],
        );
        await concederXp(membro.id, 'certificado', cursoId);
        return {
          codigo: inserido.codigo_verificacao,
          emitido_em: inserido.emitido_em,
          carga_horaria_min: Number(inserido.carga_horaria_min || 0),
        };
      }
      // Concorrência: outro pedido inseriu ao mesmo tempo
      const ja = await linha(
        'SELECT codigo_verificacao, carga_horaria_min, emitido_em FROM cons_certificados WHERE membro_id = $1 AND curso_id = $2',
        [membro.id, cursoId],
      );
      if (ja) return { codigo: ja.codigo_verificacao, emitido_em: ja.emitido_em, carga_horaria_min: Number(ja.carga_horaria_min || 0) };
      break;
    } catch (e) {
      if (e.code === '23505' && tentativa < 4) continue;
      throw e;
    }
  }
  return null;
}

function urlPublicaValidacao(codigo) {
  const base = String(process.env.RITO_URL_PUBLICA || '').replace(/\/+$/, '');
  return base ? `${base}/clientes/certificado/${codigo}` : '';
}

function thumbnailUrl(curso) {
  const id = curso.id ?? curso.curso_id;
  return curso.thumbnail_caminho && id ? `/api/membros/cursos/${id}/thumbnail` : null;
}

export async function rotasMembros(req, caminho, corpo, membro, params) {
  const m = req.method;
  let r;

  // ---------- Minha conta ----------
  if (caminho === '/api/membros/eu' && m === 'GET') {
    const nl = await linha(
      'SELECT COUNT(*)::int AS n FROM cons_notificacoes WHERE membro_id = $1 AND lida_em IS NULL',
      [membro.id],
    );
    return [200, { membro: { ...membroPublico(membro), notificacoes_nao_lidas: Number(nl?.n || 0) } }];
  }

  if (caminho === '/api/membros/eu' && m === 'PATCH') {
    const mudar = {};
    if (corpo.nome !== undefined) {
      mudar.nome = texto(corpo.nome, { campo: 'o nome', max: 120, obrigatorio: true });
    }
    if (corpo.telefone !== undefined) {
      const tel = texto(corpo.telefone, { campo: 'o telefone', max: 30 }) || null;
      if (tel && !/^[+\d\s().-]{8,30}$/.test(tel)) falha(400, 'Telefone inválido.');
      mudar.telefone = tel;
    }
    if (corpo.bio !== undefined) {
      mudar.bio = texto(corpo.bio, { campo: 'a biografia', max: 1000 }) || null;
    }
    if (corpo.cargo_profissao !== undefined) {
      mudar.cargo_profissao = texto(corpo.cargo_profissao, { campo: 'o cargo/profissão', max: 120 }) || null;
    }
    if (corpo.cidade !== undefined) {
      mudar.cidade = texto(corpo.cidade, { campo: 'a cidade', max: 100 }) || null;
    }
    if (corpo.estado !== undefined) {
      mudar.estado = texto(corpo.estado, { campo: 'o estado', max: 40 }) || null;
    }
    if (corpo.perfil_publico !== undefined) {
      mudar.perfil_publico = booleano(corpo.perfil_publico, true);
    }
    if (corpo.foto !== undefined) {
      mudar.foto = validarFoto(corpo.foto);
    }
    if (corpo.fuso_horario !== undefined) {
      const fuso = texto(corpo.fuso_horario, { campo: 'o fuso horário', max: 60, obrigatorio: true });
      if (!/^[A-Za-z0-9_/+.-]{1,60}$/.test(fuso)) falha(400, 'Fuso horário inválido.');
      mudar.fuso_horario = fuso;
    }

    const campos = Object.keys(mudar);
    if (!campos.length) falha(400, 'Nada para atualizar.');
    const sets = campos.map((c, i) => `${c} = $${i + 2}`).join(', ');
    const atualizado = await linha(
      `UPDATE membros SET ${sets}, atualizado_em = now()
       WHERE id = $1
       RETURNING id, nome, email, telefone, bio, cargo_profissao, cidade, estado, perfil_publico, foto, fuso_horario, trocar_senha, ultimo_acesso, criado_em`,
      [membro.id, ...campos.map((c) => mudar[c])],
    );
    return [200, { membro: membroPublico(atualizado) }];
  }

  if (caminho === '/api/membros/eu/senha' && m === 'POST') {
    if (excedeu(`membro-senha-atual:${membro.id}`, 8, 15)) {
      falha(429, 'Muitas tentativas. Espere alguns minutos.');
    }
    const row = await linha('SELECT senha_hash, trocar_senha FROM membros WHERE id = $1', [membro.id]);
    if (!row) falha(404, 'Membro não encontrado.');

    // No primeiro acesso (trocar_senha = true), aceita trocar sem reenviar a senha provisória;
    // nas trocas seguintes, exige a senha atual.
    const enviouAtual = typeof corpo.atual === 'string' && corpo.atual.length > 0;
    if (!row.trocar_senha || enviouAtual) {
      const ok = await conferirSenha(typeof corpo.atual === 'string' ? corpo.atual : '', row.senha_hash);
      if (!ok) falha(400, 'Senha atual incorreta.');
    }

    const nova = validarSenha(corpo.nova);
    await query(
      'UPDATE membros SET senha_hash = $2, trocar_senha = false, atualizado_em = now() WHERE id = $1',
      [membro.id, await hashSenha(nova)],
    );
    // Derruba todas as outras sessões do membro
    await query('DELETE FROM membro_sessoes WHERE membro_id = $1 AND id <> $2', [membro.id, membro.sessao_id]);
    return [200, { ok: true }];
  }

  // ---------- Vitrine ----------
  if (caminho === '/api/membros/vitrine' && m === 'GET') {
    const filtro = params.get('filtro') === 'disponiveis' ? 'disponiveis' : 'todos';
    const liberados = await cursosLiberadosIds(membro.id);

    const cats = await linhas(
      'SELECT id, nome, slug, ordem FROM cons_categorias WHERE visivel = true ORDER BY ordem ASC, id ASC',
    );
    const cursosRows = await linhas(
      `SELECT c.id, c.categoria_id, c.titulo, c.slug, c.descricao, c.thumbnail_caminho,
              c.exibir_se_bloqueado, c.ordem,
              (SELECT COUNT(*)::int FROM cons_aulas a WHERE a.curso_id = c.id AND a.publicada = true) AS total_aulas,
              (SELECT COALESCE(SUM(a.duracao_seg), 0)::int FROM cons_aulas a WHERE a.curso_id = c.id AND a.publicada = true) AS duracao_total_seg,
              (SELECT COUNT(*)::int FROM cons_progressos p
                 JOIN cons_aulas a ON a.id = p.aula_id AND a.publicada = true
                WHERE p.membro_id = $1 AND p.curso_id = c.id AND p.concluida = true) AS aulas_concluidas
       FROM cons_cursos c
       WHERE c.publicado = true
       ORDER BY c.ordem ASC, c.id ASC`,
      [membro.id],
    );

    const porCategoria = new Map();
    for (const c of cursosRows) {
      const bloqueado = !liberados.has(Number(c.id));
      if (filtro === 'disponiveis' && bloqueado) continue;
      if (filtro === 'todos' && bloqueado && !c.exibir_se_bloqueado) continue;

      const total = Number(c.total_aulas || 0);
      const concluidas = Number(c.aulas_concluidas || 0);
      const pct = total > 0 && !bloqueado ? Math.round((concluidas / total) * 100) : 0;

      const item = {
        id: c.id,
        slug: c.slug,
        titulo: c.titulo,
        descricao: c.descricao || null,
        thumbnail_url: thumbnailUrl(c),
        bloqueado,
        total_aulas: total,
        aulas_concluidas: bloqueado ? 0 : concluidas,
        progresso_pct: pct,
        duracao_total_seg: Number(c.duracao_total_seg || 0),
      };
      if (!porCategoria.has(c.categoria_id)) porCategoria.set(c.categoria_id, []);
      porCategoria.get(c.categoria_id).push(item);
    }

    const categorias = cats
      .map((cat) => ({
        id: cat.id,
        nome: cat.nome,
        slug: cat.slug,
        cursos: porCategoria.get(cat.id) || [],
      }))
      .filter((cat) => cat.cursos.length > 0);

    // Hero "Continuar assistindo": última aula em andamento de curso liberado
    let continuar = null;
    if (liberados.size > 0) {
      const idsLib = [...liberados];
      const emAndamento = await linha(
        `SELECT p.curso_id, p.aula_id, p.posicao_seg, p.concluida, p.atualizado_em,
                c.slug AS curso_slug, c.titulo AS curso_titulo, c.thumbnail_caminho,
                a.slug AS aula_slug, a.titulo AS aula_titulo
         FROM cons_progressos p
         JOIN cons_cursos c ON c.id = p.curso_id AND c.publicado = true
         JOIN cons_aulas a ON a.id = p.aula_id AND a.publicada = true
         WHERE p.membro_id = $1
           AND p.curso_id = ANY($2::int[])
           AND p.concluida = false
         ORDER BY p.atualizado_em DESC
         LIMIT 1`,
        [membro.id, idsLib],
      );

      if (emAndamento) {
        const prog = await progressoDoCurso(membro.id, emAndamento.curso_id);
        continuar = {
          curso_id: emAndamento.curso_id,
          curso_slug: emAndamento.curso_slug,
          curso_titulo: emAndamento.curso_titulo,
          aula_slug: emAndamento.aula_slug,
          aula_titulo: emAndamento.aula_titulo,
          posicao_seg: Number(emAndamento.posicao_seg || 0),
          progresso_pct: prog.pct,
          thumbnail_url: thumbnailUrl(emAndamento),
        };
      } else {
        // Caso a última aula registrada esteja concluída, sugere a próxima não concluída desse curso
        const ultimoCurso = await linha(
          `SELECT p.curso_id, c.slug AS curso_slug, c.titulo AS curso_titulo, c.thumbnail_caminho
           FROM cons_progressos p
           JOIN cons_cursos c ON c.id = p.curso_id AND c.publicado = true
           WHERE p.membro_id = $1 AND p.curso_id = ANY($2::int[])
           ORDER BY p.atualizado_em DESC
           LIMIT 1`,
          [membro.id, idsLib],
        );
        if (ultimoCurso) {
          const prox = await linha(
            `SELECT a.slug AS aula_slug, a.titulo AS aula_titulo
             FROM cons_aulas a
             JOIN cons_modulos mo ON mo.id = a.modulo_id
             LEFT JOIN cons_progressos p ON p.aula_id = a.id AND p.membro_id = $1
             WHERE a.curso_id = $2 AND a.publicada = true AND COALESCE(p.concluida, false) = false
             ORDER BY mo.ordem ASC, mo.id ASC, a.ordem ASC, a.id ASC
             LIMIT 1`,
            [membro.id, ultimoCurso.curso_id],
          );
          if (prox) {
            const prog = await progressoDoCurso(membro.id, ultimoCurso.curso_id);
            continuar = {
              curso_id: ultimoCurso.curso_id,
              curso_slug: ultimoCurso.curso_slug,
              curso_titulo: ultimoCurso.curso_titulo,
              aula_slug: prox.aula_slug,
              aula_titulo: prox.aula_titulo,
              posicao_seg: 0,
              progresso_pct: prog.pct,
              thumbnail_url: thumbnailUrl(ultimoCurso),
            };
          }
        }
      }
    }

    return [200, { filtro, continuar, categorias }];
  }

  // ---------- Página de Categoria ----------
  if ((r = caminho.match(/^\/api\/membros\/categorias\/([a-z0-9-]+)$/)) && m === 'GET') {
    const slug = r[1];
    const filtro = params.get('filtro') === 'disponiveis' ? 'disponiveis' : 'todos';
    const cat = await linha(
      'SELECT id, nome, slug FROM cons_categorias WHERE slug = $1 AND visivel = true',
      [slug],
    );
    if (!cat) falha(404, 'Categoria não encontrada.');
    const liberados = await cursosLiberadosIds(membro.id);

    const rows = await linhas(
      `SELECT c.id, c.slug, c.titulo, c.descricao, c.thumbnail_caminho, c.exibir_se_bloqueado,
              (SELECT COUNT(*)::int FROM cons_aulas a WHERE a.curso_id = c.id AND a.publicada = true) AS total_aulas,
              (SELECT COALESCE(SUM(a.duracao_seg), 0)::int FROM cons_aulas a WHERE a.curso_id = c.id AND a.publicada = true) AS duracao_total_seg,
              (SELECT COUNT(*)::int FROM cons_progressos p
                 JOIN cons_aulas a ON a.id = p.aula_id AND a.publicada = true
                WHERE p.membro_id = $1 AND p.curso_id = c.id AND p.concluida = true) AS aulas_concluidas
       FROM cons_cursos c
       WHERE c.categoria_id = $2 AND c.publicado = true
       ORDER BY c.ordem ASC, c.id ASC`,
      [membro.id, cat.id],
    );

    const cursos = rows
      .map((c) => {
        const bloqueado = !liberados.has(Number(c.id));
        if (filtro === 'disponiveis' && bloqueado) return null;
        if (filtro === 'todos' && bloqueado && !c.exibir_se_bloqueado) return null;
        const total = Number(c.total_aulas || 0);
        const concluidas = Number(c.aulas_concluidas || 0);
        return {
          id: c.id,
          slug: c.slug,
          titulo: c.titulo,
          descricao: c.descricao || null,
          thumbnail_url: thumbnailUrl(c),
          bloqueado,
          total_aulas: total,
          aulas_concluidas: bloqueado ? 0 : concluidas,
          progresso_pct: total > 0 && !bloqueado ? Math.round((concluidas / total) * 100) : 0,
          duracao_total_seg: Number(c.duracao_total_seg || 0),
        };
      })
      .filter(Boolean);

    return [200, { categoria: cat, filtro, cursos }];
  }

  // ---------- Thumbnail do Curso ----------
  if ((r = caminho.match(/^\/api\/membros\/cursos\/(\d+)\/thumbnail$/)) && m === 'GET') {
    const cursoId = Number(r[1]);
    const curso = await linha(
      'SELECT id, thumbnail_caminho, thumbnail_mime, publicado, exibir_se_bloqueado FROM cons_cursos WHERE id = $1',
      [cursoId],
    );
    if (!curso || !curso.publicado || !curso.thumbnail_caminho) falha(404, 'Imagem não encontrada.');
    if (!curso.exibir_se_bloqueado) {
      const liberados = await cursosLiberadosIds(membro.id);
      if (!liberados.has(cursoId)) falha(403, 'Conteúdo não liberado.', { bloqueado: true });
    }
    const { absoluto } = resolverCaminhoSeguro(curso.thumbnail_caminho);
    return [200, {
      __arquivo: absoluto,
      contentType: curso.thumbnail_mime || 'image/jpeg',
      filename: `curso-${cursoId}`,
      inline: true,
    }];
  }

  // ---------- Página do Curso ----------
  if ((r = caminho.match(/^\/api\/membros\/cursos\/([a-z0-9-]+)$/)) && m === 'GET') {
    const slug = r[1];
    const curso = await linha(
      `SELECT c.id, c.slug, c.titulo, c.descricao, c.thumbnail_caminho, c.publicado, c.certificado_ativo,
              cat.id AS categoria_id, cat.nome AS categoria_nome, cat.slug AS categoria_slug
       FROM cons_cursos c
       JOIN cons_categorias cat ON cat.id = c.categoria_id
       WHERE c.slug = $1`,
      [slug],
    );
    const liberados = await cursosLiberadosIds(membro.id);
    if (!curso || !curso.publicado || !liberados.has(Number(curso.id))) {
      falha(403, 'Conteúdo não liberado.', { bloqueado: true });
    }

    const liberadoEm = await matriculaMaisAntigaDoCurso(membro.id, curso.id);
    const modulosRows = await linhas(
      'SELECT id, titulo, descricao, ordem, liberar_em_dias FROM cons_modulos WHERE curso_id = $1 ORDER BY ordem ASC, id ASC',
      [curso.id],
    );
    const modDiasMap = new Map(modulosRows.map((mo) => [mo.id, Number(mo.liberar_em_dias || 0)]));
    const aulasRows = await linhas(
      `SELECT a.id, a.modulo_id, a.titulo, a.slug, a.tipo, a.duracao_seg, a.ordem, a.liberar_em_dias,
              COALESCE(p.concluida, false) AS concluida,
              COALESCE(p.posicao_seg, 0)::int AS posicao_seg,
              p.avaliacao
       FROM cons_aulas a
       LEFT JOIN cons_progressos p ON p.aula_id = a.id AND p.membro_id = $1
       WHERE a.curso_id = $2 AND a.publicada = true
       ORDER BY a.ordem ASC, a.id ASC`,
      [membro.id, curso.id],
    );

    const porModulo = new Map();
    for (const a of aulasRows) {
      if (!porModulo.has(a.modulo_id)) porModulo.set(a.modulo_id, []);
      const drip = calcularDrip(liberadoEm, modDiasMap.get(a.modulo_id) || 0, a.liberar_em_dias || 0);
      porModulo.get(a.modulo_id).push({
        id: a.id,
        slug: a.slug,
        titulo: a.titulo,
        tipo: a.tipo,
        duracao_seg: Number(a.duracao_seg || 0),
        concluida: Boolean(a.concluida),
        posicao_seg: Number(a.posicao_seg || 0),
        bloqueada_drip: !drip.liberada,
        libera_em: drip.libera_em,
        dias_restantes: drip.dias_restantes,
      });
    }

    const modulos = modulosRows
      .map((mo) => {
        const dripMod = calcularDrip(liberadoEm, mo.liberar_em_dias || 0, 0);
        return {
          id: mo.id,
          titulo: mo.titulo,
          descricao: mo.descricao || null,
          liberar_em_dias: Number(mo.liberar_em_dias || 0),
          bloqueado_drip: !dripMod.liberada,
          libera_em: dripMod.libera_em,
          aulas: porModulo.get(mo.id) || [],
        };
      })
      .filter((mo) => mo.aulas.length > 0);

    const todasOrdenadas = modulos.flatMap((mo) => mo.aulas);
    const totalAulas = todasOrdenadas.length;
    const aulasConcluidas = todasOrdenadas.filter((a) => a.concluida).length;
    const duracaoTotalSeg = todasOrdenadas.reduce((acc, a) => acc + a.duracao_seg, 0);
    const proxima = todasOrdenadas.find((a) => !a.concluida) || todasOrdenadas[0] || null;

    const progressoPct = totalAulas > 0 ? Math.round((aulasConcluidas / totalAulas) * 100) : 0;
    const certificado = progressoPct === 100 && curso.certificado_ativo
      ? await garantirCertificadoSeConcluido(membro, curso.id)
      : null;

    return [200, {
      curso: {
        id: curso.id,
        slug: curso.slug,
        titulo: curso.titulo,
        descricao: curso.descricao || null,
        thumbnail_url: thumbnailUrl(curso),
        certificado_ativo: Boolean(curso.certificado_ativo),
        categoria: { id: curso.categoria_id, nome: curso.categoria_nome, slug: curso.categoria_slug },
      },
      modulos,
      total_aulas: totalAulas,
      aulas_concluidas: aulasConcluidas,
      progresso_pct: progressoPct,
      duracao_total_seg: duracaoTotalSeg,
      proxima_aula_slug: proxima?.slug || null,
      certificado,
      // Regra de negócio (igual ao Memberkit): curso com exatamente 1 aula publicada abre direto o player.
      redirect_aula_slug: totalAulas === 1 ? todasOrdenadas[0].slug : null,
    }];
  }

  // ---------- Página da Aula ----------
  if ((r = caminho.match(/^\/api\/membros\/cursos\/([a-z0-9-]+)\/aulas\/([a-z0-9-]+)$/)) && m === 'GET') {
    const [, cursoSlug, aulaSlug] = r;
    const curso = await linha(
      `SELECT c.id, c.slug, c.titulo, c.publicado,
              cat.id AS categoria_id, cat.nome AS categoria_nome, cat.slug AS categoria_slug
       FROM cons_cursos c
       JOIN cons_categorias cat ON cat.id = c.categoria_id
       WHERE c.slug = $1`,
      [cursoSlug],
    );
    const liberados = await cursosLiberadosIds(membro.id);
    if (!curso || !curso.publicado || !liberados.has(Number(curso.id))) {
      falha(403, 'Conteúdo não liberado.', { bloqueado: true });
    }

    const liberadoEmAula = await matriculaMaisAntigaDoCurso(membro.id, curso.id);
    const todasAulas = await linhas(
      `SELECT a.id, a.modulo_id, a.titulo, a.slug, a.tipo, a.descricao, a.conteudo_texto,
              a.video_provedor, a.video_ref, a.duracao_seg, a.ordem, a.liberar_em_dias,
              mo.titulo AS modulo_titulo, mo.ordem AS modulo_ordem, mo.liberar_em_dias AS modulo_liberar_em_dias,
              COALESCE(p.concluida, false) AS concluida,
              COALESCE(p.posicao_seg, 0)::int AS posicao_seg,
              p.avaliacao
       FROM cons_aulas a
       JOIN cons_modulos mo ON mo.id = a.modulo_id
       LEFT JOIN cons_progressos p ON p.aula_id = a.id AND p.membro_id = $1
       WHERE a.curso_id = $2 AND a.publicada = true
       ORDER BY mo.ordem ASC, mo.id ASC, a.ordem ASC, a.id ASC`,
      [membro.id, curso.id],
    );

    const idx = todasAulas.findIndex((a) => a.slug === aulaSlug);
    if (idx === -1) falha(404, 'Aula não encontrada.');
    const aula = todasAulas[idx];
    const dripAula = calcularDrip(liberadoEmAula, aula.modulo_liberar_em_dias, aula.liberar_em_dias);
    if (!dripAula.liberada) {
      falha(403, 'Esta aula ainda não foi liberada para a sua matrícula.', {
        bloqueado: false,
        bloqueado_drip: true,
        libera_em: dripAula.libera_em,
        dias_restantes: dripAula.dias_restantes,
      });
    }

    const anexos = await linhas(
      'SELECT id, nome_original, extensao, tamanho_bytes FROM cons_anexos WHERE aula_id = $1 ORDER BY id ASC',
      [aula.id],
    );

    const turmasCurso = await turmasLiberadasDoCurso(membro.id, curso.id);
    const favRow = await linha(
      'SELECT 1 FROM cons_favoritos WHERE membro_id = $1 AND aula_id = $2',
      [membro.id, aula.id],
    );
    const comRow = turmasCurso.length
      ? await linha(
          'SELECT COUNT(*)::int AS n FROM cons_comentarios WHERE aula_id = $1 AND turma_id = ANY($2::int[]) AND excluido_em IS NULL',
          [aula.id, turmasCurso],
        )
      : { n: 0 };

    const tParam = Number(params.get('t') || 0);
    const inicioSeg = Number.isFinite(tParam) && tParam > 0 ? Math.floor(tParam) : Number(aula.posicao_seg || 0);
    const embedUrl = aula.tipo === 'video'
      ? montarUrlEmbed(aula.video_provedor || 'pandavideo', aula.video_ref, { cor: corPlayer(), inicioSeg })
      : null;

    const playlist = todasAulas
      .filter((a) => a.modulo_id === aula.modulo_id)
      .map((a) => {
        const d = calcularDrip(liberadoEmAula, a.modulo_liberar_em_dias, a.liberar_em_dias);
        return {
          id: a.id,
          slug: a.slug,
          titulo: a.titulo,
          tipo: a.tipo,
          duracao_seg: Number(a.duracao_seg || 0),
          concluida: Boolean(a.concluida),
          atual: a.id === aula.id,
          bloqueada_drip: !d.liberada,
          libera_em: d.libera_em,
        };
      });

    const concluidas = todasAulas.filter((a) => a.concluida).length;
    const total = todasAulas.length;
    const ant = idx > 0 ? todasAulas[idx - 1] : null;
    const prox = idx < todasAulas.length - 1 ? todasAulas[idx + 1] : null;

    const pctCurso = total > 0 ? Math.round((concluidas / total) * 100) : 0;
    const certRow = pctCurso === 100
      ? await garantirCertificadoSeConcluido(membro, curso.id)
      : await linha('SELECT codigo_verificacao AS codigo, emitido_em, carga_horaria_min FROM cons_certificados WHERE membro_id = $1 AND curso_id = $2', [membro.id, curso.id]);

    return [200, {
      aula: {
        id: aula.id,
        slug: aula.slug,
        titulo: aula.titulo,
        tipo: aula.tipo,
        descricao: aula.descricao || null,
        conteudo_texto: aula.tipo === 'texto' ? (aula.conteudo_texto || '') : null,
        duracao_seg: Number(aula.duracao_seg || 0),
        video_provedor: aula.tipo === 'video' ? (aula.video_provedor || 'pandavideo') : null,
        embed_url: embedUrl,
      },
      categoria: { id: curso.categoria_id, nome: curso.categoria_nome, slug: curso.categoria_slug },
      curso: { id: curso.id, slug: curso.slug, titulo: curso.titulo },
      modulo: { id: aula.modulo_id, titulo: aula.modulo_titulo },
      playlist,
      anexos,
      anterior: ant ? { slug: ant.slug, titulo: ant.titulo } : null,
      proxima: prox ? { slug: prox.slug, titulo: prox.titulo } : null,
      progresso_aula: {
        concluida: Boolean(aula.concluida),
        posicao_seg: Number(aula.posicao_seg || 0),
        avaliacao: aula.avaliacao === null || aula.avaliacao === undefined ? null : Number(aula.avaliacao),
      },
      favoritada: Boolean(favRow),
      turma_ativa_id: turmasCurso[0] ?? null,
      total_comentarios: Number(comRow?.n || 0),
      progresso_curso: {
        concluidas,
        total,
        pct: pctCurso,
      },
      certificado: certRow || null,
    }];
  }

  // ---------- Salvar progresso / concluir aula ----------
  if ((r = caminho.match(/^\/api\/membros\/aulas\/(\d+)\/progresso$/)) && m === 'POST') {
    const aulaId = Number(r[1]);
    const aula = await linha(
      'SELECT id, curso_id, publicada FROM cons_aulas WHERE id = $1',
      [aulaId],
    );
    if (!aula || !aula.publicada) falha(404, 'Aula não encontrada.');
    const liberados = await cursosLiberadosIds(membro.id);
    if (!liberados.has(Number(aula.curso_id))) falha(403, 'Conteúdo não liberado.', { bloqueado: true });

    const atual = await linha(
      'SELECT concluida, posicao_seg FROM cons_progressos WHERE membro_id = $1 AND aula_id = $2',
      [membro.id, aulaId],
    );
    const concluida = corpo.concluida !== undefined ? booleano(corpo.concluida, false) : Boolean(atual?.concluida);
    const posicaoSeg = corpo.posicao_seg !== undefined
      ? inteiro(corpo.posicao_seg, { campo: 'posição do vídeo', min: 0, max: 864000, obrigatorio: true })
      : Number(atual?.posicao_seg || 0);

    await query(
      `INSERT INTO cons_progressos (membro_id, aula_id, curso_id, concluida, concluida_em, posicao_seg, atualizado_em)
       VALUES ($1, $2, $3, $4, CASE WHEN $4 THEN now() ELSE NULL END, $5, now())
       ON CONFLICT (membro_id, aula_id) DO UPDATE SET
         concluida = EXCLUDED.concluida,
         concluida_em = CASE
           WHEN EXCLUDED.concluida AND NOT cons_progressos.concluida THEN now()
           WHEN NOT EXCLUDED.concluida THEN NULL
           ELSE cons_progressos.concluida_em
         END,
         posicao_seg = EXCLUDED.posicao_seg,
         atualizado_em = now()`,
      [membro.id, aulaId, aula.curso_id, concluida, posicaoSeg],
    );

    if (concluida) await concederXp(membro.id, 'aula_concluida', aulaId);
    const progressoCurso = await progressoDoCurso(membro.id, aula.curso_id);
    const certificado = progressoCurso.pct === 100
      ? await garantirCertificadoSeConcluido(membro, aula.curso_id)
      : null;
    return [200, { concluida, posicao_seg: posicaoSeg, progresso_curso: progressoCurso, certificado }];
  }

  // ---------- Download seguro de anexo ----------
  if ((r = caminho.match(/^\/api\/membros\/anexos\/(\d+)\/download$/)) && m === 'GET') {
    const anexoId = Number(r[1]);
    const anexo = await linha(
      `SELECT ax.id, ax.nome_original, ax.content_type, ax.caminho_disco, a.curso_id, a.publicada
       FROM cons_anexos ax
       JOIN cons_aulas a ON a.id = ax.aula_id
       WHERE ax.id = $1`,
      [anexoId],
    );
    if (!anexo || !anexo.publicada) falha(404, 'Anexo não encontrado.');
    const liberados = await cursosLiberadosIds(membro.id);
    if (!liberados.has(Number(anexo.curso_id))) falha(403, 'Conteúdo não liberado.', { bloqueado: true });

    const { absoluto } = resolverCaminhoSeguro(anexo.caminho_disco);
    // Verifica se o arquivo ainda existe antes de sair do comConta
    await fs.access(absoluto).catch(() => falha(410, 'O arquivo não está mais disponível no servidor.'));
    return [200, {
      __arquivo: absoluto,
      contentType: anexo.content_type || 'application/octet-stream',
      filename: anexo.nome_original,
      inline: false,
    }];
  }

  // ---------- Avaliação 1–5 ----------
  if ((r = caminho.match(/^\/api\/membros\/aulas\/(\d+)\/avaliacao$/)) && m === 'POST') {
    const aulaId = Number(r[1]);
    const aula = await linha('SELECT id, curso_id, publicada FROM cons_aulas WHERE id = $1', [aulaId]);
    if (!aula || !aula.publicada) falha(404, 'Aula não encontrada.');
    const liberados = await cursosLiberadosIds(membro.id);
    if (!liberados.has(Number(aula.curso_id))) falha(403, 'Conteúdo não liberado.', { bloqueado: true });

    const avaliacao = corpo.avaliacao === null || corpo.avaliacao === undefined
      ? null
      : inteiro(corpo.avaliacao, { campo: 'a avaliação', min: 1, max: 5, obrigatorio: true });

    await query(
      `INSERT INTO cons_progressos (membro_id, aula_id, curso_id, concluida, posicao_seg, avaliacao, atualizado_em)
       VALUES ($1, $2, $3, false, 0, $4, now())
       ON CONFLICT (membro_id, aula_id) DO UPDATE SET
         avaliacao = EXCLUDED.avaliacao,
         atualizado_em = now()`,
      [membro.id, aulaId, aula.curso_id, avaliacao],
    );
    return [200, { avaliacao }];
  }

  // ---------- Favoritos ----------
  if ((r = caminho.match(/^\/api\/membros\/aulas\/(\d+)\/favorito$/)) && m === 'POST') {
    const aulaId = Number(r[1]);
    const aula = await linha('SELECT id, curso_id, publicada FROM cons_aulas WHERE id = $1', [aulaId]);
    if (!aula || !aula.publicada) falha(404, 'Aula não encontrada.');
    const liberados = await cursosLiberadosIds(membro.id);
    if (!liberados.has(Number(aula.curso_id))) falha(403, 'Conteúdo não liberado.', { bloqueado: true });

    const jaExiste = await linha('SELECT 1 FROM cons_favoritos WHERE membro_id = $1 AND aula_id = $2', [membro.id, aulaId]);
    if (jaExiste) {
      await query('DELETE FROM cons_favoritos WHERE membro_id = $1 AND aula_id = $2', [membro.id, aulaId]);
      return [200, { favoritada: false }];
    }
    await query(
      'INSERT INTO cons_favoritos (membro_id, aula_id) VALUES ($1, $2) ON CONFLICT (membro_id, aula_id) DO NOTHING',
      [membro.id, aulaId],
    );
    return [200, { favoritada: true }];
  }

  // ---------- Comentários isolados por turma ----------
  if ((r = caminho.match(/^\/api\/membros\/aulas\/(\d+)\/comentarios$/)) && m === 'GET') {
    const aulaId = Number(r[1]);
    const aula = await linha('SELECT id, curso_id, publicada FROM cons_aulas WHERE id = $1', [aulaId]);
    if (!aula || !aula.publicada) falha(404, 'Aula não encontrada.');
    const turmas = await turmasLiberadasDoCurso(membro.id, aula.curso_id);
    if (!turmas.length) falha(403, 'Conteúdo não liberado.', { bloqueado: true });

    const aba = opcao(params.get('aba'), ['recentes', 'antigos', 'meus'], { campo: 'aba', padrao: 'recentes' });
    const rows = await linhas(
      `SELECT cm.id, cm.parent_id, cm.turma_id, cm.autor_tipo, cm.membro_id, cm.usuario_id,
              cm.texto, cm.criado_em,
              CASE WHEN cm.autor_tipo = 'membro' THEN me.nome ELSE COALESCE(us.nome, 'Equipe') END AS autor_nome,
              CASE WHEN cm.autor_tipo = 'membro' THEN me.foto ELSE us.foto END AS autor_foto
       FROM cons_comentarios cm
       LEFT JOIN membros me ON me.id = cm.membro_id
       LEFT JOIN usuarios us ON us.id = cm.usuario_id
       WHERE cm.aula_id = $1
         AND cm.turma_id = ANY($2::int[])
         AND cm.excluido_em IS NULL
       ORDER BY cm.criado_em ASC, cm.id ASC`,
      [aulaId, turmas],
    );

    const mapaRaiz = new Map();
    const raizes = [];
    for (const row of rows) {
      const item = {
        id: row.id,
        parent_id: row.parent_id,
        turma_id: row.turma_id,
        autor_tipo: row.autor_tipo,
        autor_nome: row.autor_nome,
        autor_foto: row.autor_foto || null,
        meu: row.autor_tipo === 'membro' && Number(row.membro_id) === Number(membro.id),
        texto: row.texto,
        criado_em: row.criado_em,
      };
      if (row.parent_id === null) {
        const thread = { ...item, respostas: [] };
        mapaRaiz.set(row.id, thread);
        raizes.push(thread);
      } else if (mapaRaiz.has(row.parent_id)) {
        mapaRaiz.get(row.parent_id).respostas.push(item);
      }
    }

    let resultado = raizes;
    if (aba === 'meus') {
      resultado = raizes.filter((t) => t.meu || t.respostas.some((x) => x.meu)).reverse();
    } else if (aba === 'recentes') {
      resultado = [...raizes].reverse();
    }

    return [200, { aba, total: rows.length, comentarios: resultado }];
  }

  if ((r = caminho.match(/^\/api\/membros\/aulas\/(\d+)\/comentarios$/)) && m === 'POST') {
    const aulaId = Number(r[1]);
    const aula = await linha(
      `SELECT a.id, a.curso_id, a.slug AS aula_slug, a.titulo AS aula_titulo, a.publicada,
              c.slug AS curso_slug
       FROM cons_aulas a
       JOIN cons_cursos c ON c.id = a.curso_id
       WHERE a.id = $1`,
      [aulaId],
    );
    if (!aula || !aula.publicada) falha(404, 'Aula não encontrada.');
    const turmas = await turmasLiberadasDoCurso(membro.id, aula.curso_id);
    if (!turmas.length) falha(403, 'Conteúdo não liberado.', { bloqueado: true });

    const txt = texto(corpo.texto, { campo: 'o comentário', max: 2400, obrigatorio: true });
    const parentId = corpo.parent_id === undefined || corpo.parent_id === null || corpo.parent_id === ''
      ? null
      : inteiro(corpo.parent_id, { campo: 'comentário pai', obrigatorio: true });

    let turmaId = turmas[0];
    let pai = null;
    if (parentId !== null) {
      pai = await linha(
        `SELECT id, turma_id, aula_id, parent_id, membro_id, autor_tipo
         FROM cons_comentarios
         WHERE id = $1 AND aula_id = $2 AND turma_id = ANY($3::int[]) AND excluido_em IS NULL AND parent_id IS NULL`,
        [parentId, aulaId, turmas],
      );
      if (!pai) falha(404, 'Comentário não encontrado.');
      turmaId = Number(pai.turma_id);
    }

    const novo = await linha(
      `INSERT INTO cons_comentarios (turma_id, curso_id, aula_id, parent_id, autor_tipo, membro_id, texto)
       VALUES ($1, $2, $3, $4, 'membro', $5, $6)
       RETURNING id, parent_id, turma_id, autor_tipo, texto, criado_em`,
      [turmaId, aula.curso_id, aulaId, parentId, membro.id, txt],
    );
    await concederXp(membro.id, 'comentario', novo.id);

    if (pai && pai.autor_tipo === 'membro' && pai.membro_id && Number(pai.membro_id) !== Number(membro.id)) {
      await query(
        `INSERT INTO cons_notificacoes (membro_id, tipo, titulo, mensagem, destino_url)
         VALUES ($1, 'comentario', $2, $3, $4)`,
        [
          pai.membro_id,
          `${membro.nome} respondeu ao seu comentário`,
          `${aula.aula_titulo}: "${txt.slice(0, 140)}"`,
          `/clientes/cursos/${aula.curso_slug}/aulas/${aula.aula_slug}`,
        ],
      );
    }

    return [201, {
      comentario: {
        ...novo,
        autor_nome: membro.nome,
        autor_foto: membro.foto || null,
        meu: true,
        respostas: [],
      },
    }];
  }

  if ((r = caminho.match(/^\/api\/membros\/comentarios\/(\d+)$/)) && m === 'DELETE') {
    const id = Number(r[1]);
    const n = (await query(
      `UPDATE cons_comentarios SET excluido_em = now()
       WHERE id = $1 AND autor_tipo = 'membro' AND membro_id = $2 AND excluido_em IS NULL`,
      [id, membro.id],
    )).rowCount;
    if (!n) falha(404, 'Comentário não encontrado.');
    return [200, { ok: true }];
  }

  // ---------- Notificações ----------
  if (caminho === '/api/membros/notificacoes' && m === 'GET') {
    const notificacoes = await linhas(
      `SELECT id, tipo, titulo, mensagem, destino_url, lida_em, criado_em
       FROM cons_notificacoes
       WHERE membro_id = $1
       ORDER BY criado_em DESC, id DESC
       LIMIT 100`,
      [membro.id],
    );
    const nl = await linha(
      'SELECT COUNT(*)::int AS n FROM cons_notificacoes WHERE membro_id = $1 AND lida_em IS NULL',
      [membro.id],
    );
    return [200, { nao_lidas: Number(nl?.n || 0), notificacoes }];
  }

  if (caminho === '/api/membros/notificacoes/ler-todas' && m === 'POST') {
    await query(
      'UPDATE cons_notificacoes SET lida_em = now() WHERE membro_id = $1 AND lida_em IS NULL',
      [membro.id],
    );
    return [200, { ok: true, nao_lidas: 0 }];
  }

  if ((r = caminho.match(/^\/api\/membros\/notificacoes\/(\d+)\/ler$/)) && m === 'POST') {
    const id = Number(r[1]);
    const n = (await query(
      'UPDATE cons_notificacoes SET lida_em = COALESCE(lida_em, now()) WHERE id = $1 AND membro_id = $2',
      [id, membro.id],
    )).rowCount;
    if (!n) falha(404, 'Notificação não encontrada.');
    const nl = await linha(
      'SELECT COUNT(*)::int AS n FROM cons_notificacoes WHERE membro_id = $1 AND lida_em IS NULL',
      [membro.id],
    );
    return [200, { ok: true, nao_lidas: Number(nl?.n || 0) }];
  }

  // ---------- Atendimento interno ----------
  if (caminho === '/api/membros/atendimento' && m === 'GET') {
    const liberados = await cursosLiberadosIds(membro.id);
    const cursosLiberados = liberados.size
      ? await linhas(
          'SELECT id, titulo FROM cons_cursos WHERE id = ANY($1::int[]) ORDER BY titulo ASC',
          [[...liberados]],
        )
      : [];
    const atendimentos = await linhas(
      `SELECT at.id, at.curso_id, c.titulo AS curso_titulo, at.mensagem, at.status,
              at.resposta, at.respondido_em, at.criado_em
       FROM cons_atendimentos at
       LEFT JOIN cons_cursos c ON c.id = at.curso_id
       WHERE at.membro_id = $1
       ORDER BY at.criado_em DESC, at.id DESC
       LIMIT 100`,
      [membro.id],
    );
    return [200, { cursos_liberados: cursosLiberados, atendimentos }];
  }

  if (caminho === '/api/membros/atendimento' && m === 'POST') {
    const msg = texto(corpo.mensagem, { campo: 'a mensagem', max: 4000, obrigatorio: true });
    let cursoId = null;
    if (corpo.curso_id !== undefined && corpo.curso_id !== null && corpo.curso_id !== '') {
      cursoId = inteiro(corpo.curso_id, { campo: 'o conteúdo', obrigatorio: true });
      const liberados = await cursosLiberadosIds(membro.id);
      if (!liberados.has(cursoId)) falha(403, 'Conteúdo não liberado.', { bloqueado: true });
    }
    const criado = await linha(
      `INSERT INTO cons_atendimentos (membro_id, curso_id, mensagem, status)
       VALUES ($1, $2, $3, 'aberta')
       RETURNING id, curso_id, mensagem, status, resposta, respondido_em, criado_em`,
      [membro.id, cursoId, msg],
    );
    return [201, { atendimento: criado }];
  }

  // ---------- Busca global facetada + Favoritos + Transcrições (?t=) ----------
  if (caminho === '/api/membros/busca' && m === 'GET') {
    const qRaw = String(params.get('q') || '').trim().slice(0, 160);
    const qNorm = normalizarBusca(qRaw);
    const tsq = montarTsQuery(qRaw);
    const tipo = opcao(params.get('tipo'), ['todos', 'cursos', 'modulos', 'aulas', 'favoritos'], { campo: 'tipo', padrao: 'todos' });
    const pagina = inteiro(params.get('pagina') || 1, { campo: 'página', min: 1, max: 1000 });
    const porPagina = 10;

    const liberados = await cursosLiberadosIds(membro.id);
    if (liberados.size === 0) {
      return [200, {
        q: qRaw,
        tipo,
        pagina,
        por_pagina: porPagina,
        total: 0,
        total_paginas: 1,
        contagens: { todos: 0, cursos: 0, modulos: 0, aulas: 0, favoritos: 0 },
        itens: [],
      }];
    }
    const idsLib = [...liberados];

    const todosCursos = await linhas(
      `SELECT c.id, c.slug, c.titulo, c.descricao, c.thumbnail_caminho, cat.nome AS categoria_nome
       FROM cons_cursos c
       JOIN cons_categorias cat ON cat.id = c.categoria_id
       WHERE c.id = ANY($1::int[]) AND c.publicado = true
       ORDER BY c.ordem ASC, c.id ASC`,
      [idsLib],
    );
    const todosModulos = await linhas(
      `SELECT mo.id, mo.titulo, mo.descricao, mo.curso_id, c.slug AS curso_slug, c.titulo AS curso_titulo,
              cat.nome AS categoria_nome
       FROM cons_modulos mo
       JOIN cons_cursos c ON c.id = mo.curso_id AND c.publicado = true
       JOIN cons_categorias cat ON cat.id = c.categoria_id
       WHERE mo.curso_id = ANY($1::int[])
       ORDER BY c.ordem ASC, mo.ordem ASC, mo.id ASC`,
      [idsLib],
    );
    const todasAulas = await linhas(
      `SELECT a.id, a.slug, a.titulo, a.descricao, a.conteudo_texto, a.tipo, a.duracao_seg,
              a.curso_id, c.slug AS curso_slug, c.titulo AS curso_titulo,
              mo.titulo AS modulo_titulo, cat.nome AS categoria_nome,
              (f.aula_id IS NOT NULL) AS favoritada,
              COALESCE(p.concluida, false) AS concluida,
              (SELECT COUNT(*)::int FROM cons_comentarios cm
                JOIN cons_matriculas mat ON mat.turma_id = cm.turma_id AND mat.membro_id = $2 AND mat.status = 'ativa'
                  AND (mat.expira_em IS NULL OR mat.expira_em > now())
               WHERE cm.aula_id = a.id AND cm.excluido_em IS NULL) AS total_comentarios,
              (SELECT string_agg(ax.nome_original, ' ') FROM cons_anexos ax WHERE ax.aula_id = a.id) AS anexos_nomes
       FROM cons_aulas a
       JOIN cons_modulos mo ON mo.id = a.modulo_id
       JOIN cons_cursos c ON c.id = a.curso_id AND c.publicado = true
       JOIN cons_categorias cat ON cat.id = c.categoria_id
       LEFT JOIN cons_favoritos f ON f.aula_id = a.id AND f.membro_id = $2
       LEFT JOIN cons_progressos p ON p.aula_id = a.id AND p.membro_id = $2
       WHERE a.curso_id = ANY($1::int[]) AND a.publicada = true
       ORDER BY c.ordem ASC, mo.ordem ASC, a.ordem ASC, a.id ASC`,
      [idsLib, membro.id],
    );

    // Matches em transcrições (indexadas com GIN)
    const trechosPorAula = new Map();
    if (tsq) {
      const rowsTrans = await linhas(
        `SELECT t.aula_id, t.inicio_seg, t.texto
         FROM cons_transcricoes t
         JOIN cons_aulas a ON a.id = t.aula_id AND a.publicada = true
         WHERE a.curso_id = ANY($1::int[])
           AND t.busca @@ to_tsquery('simple', $2)
         ORDER BY t.aula_id ASC, t.inicio_seg ASC`,
        [idsLib, tsq],
      );
      for (const tr of rowsTrans) {
        if (!trechosPorAula.has(tr.aula_id)) trechosPorAula.set(tr.aula_id, []);
        const lista = trechosPorAula.get(tr.aula_id);
        if (lista.length < 3) {
          lista.push({ inicio_seg: Number(tr.inicio_seg), texto: tr.texto });
        }
      }
    }

    const casa = (...campos) => {
      if (!qNorm) return true;
      const textoUnido = normalizarBusca(campos.filter(Boolean).join(' '));
      return qNorm.split(' ').every((termo) => textoUnido.includes(termo));
    };

    const resCursos = todosCursos
      .filter((c) => casa(c.titulo, c.descricao, c.categoria_nome))
      .map((c) => ({
        tipo: 'curso',
        id: c.id,
        titulo: c.titulo,
        descricao: c.descricao || null,
        breadcrumb: c.categoria_nome,
        url: `/clientes/cursos/${c.slug}`,
        thumbnail_url: thumbnailUrl(c),
        trechos: [],
      }));

    const resModulos = todosModulos
      .filter((mo) => casa(mo.titulo, mo.descricao, mo.curso_titulo))
      .map((mo) => ({
        tipo: 'modulo',
        id: mo.id,
        titulo: mo.titulo,
        descricao: mo.descricao || null,
        breadcrumb: `${mo.categoria_nome} › ${mo.curso_titulo}`,
        url: `/clientes/cursos/${mo.curso_slug}`,
        trechos: [],
      }));

    const resAulas = todasAulas
      .filter((a) => casa(a.titulo, a.descricao, a.conteudo_texto, a.anexos_nomes) || trechosPorAula.has(a.id))
      .map((a) => ({
        tipo: 'aula',
        subtipo: a.tipo,
        id: a.id,
        titulo: a.titulo,
        descricao: a.descricao || null,
        breadcrumb: `${a.categoria_nome} › ${a.curso_titulo} › ${a.modulo_titulo}`,
        url: `/clientes/cursos/${a.curso_slug}/aulas/${a.slug}`,
        duracao_seg: Number(a.duracao_seg || 0),
        concluida: Boolean(a.concluida),
        favoritada: Boolean(a.favoritada),
        total_comentarios: Number(a.total_comentarios || 0),
        trechos: trechosPorAula.get(a.id) || [],
      }));

    const resFavoritos = resAulas.filter((a) => a.favoritada);

    const contagens = {
      todos: resCursos.length + resModulos.length + resAulas.length,
      cursos: resCursos.length,
      modulos: resModulos.length,
      aulas: resAulas.length,
      favoritos: resFavoritos.length,
    };

    const listaCompleta = tipo === 'cursos'
      ? resCursos
      : tipo === 'modulos'
        ? resModulos
        : tipo === 'aulas'
          ? resAulas
          : tipo === 'favoritos'
            ? resFavoritos
            : [...resCursos, ...resModulos, ...resAulas];

    const total = listaCompleta.length;
    const totalPaginas = Math.max(1, Math.ceil(total / porPagina));
    const offset = (pagina - 1) * porPagina;
    const itens = listaCompleta.slice(offset, offset + porPagina);

    return [200, {
      q: qRaw,
      tipo,
      pagina,
      por_pagina: porPagina,
      total,
      total_paginas: totalPaginas,
      contagens,
      itens,
    }];
  }

  // ---------- Certificados ----------
  if (caminho === '/api/membros/certificados' && m === 'GET') {
    const liberados = await cursosLiberadosIds(membro.id);
    if (liberados.size > 0) {
      const idsLib = [...liberados];
      const elegiveis = await linhas(
        `SELECT c.id FROM cons_cursos c
         WHERE c.id = ANY($1::int[]) AND c.publicado = true AND c.certificado_ativo = true`,
        [idsLib],
      );
      for (const e of elegiveis) {
        await garantirCertificadoSeConcluido(membro, e.id);
      }
    }

    const rows = await linhas(
      `SELECT cert.id, cert.curso_id, cert.codigo_verificacao AS codigo, cert.carga_horaria_min,
              cert.emitido_em, cert.dados_snapshot, c.slug AS curso_slug
       FROM cons_certificados cert
       JOIN cons_cursos c ON c.id = cert.curso_id
       WHERE cert.membro_id = $1
       ORDER BY cert.emitido_em DESC, cert.id DESC`,
      [membro.id],
    );

    const certificados = rows.map((row) => {
      const snap = row.dados_snapshot || {};
      return {
        id: row.id,
        curso_id: row.curso_id,
        curso_slug: row.curso_slug,
        curso_titulo: snap.curso_titulo || '',
        membro_nome: snap.membro_nome || membro.nome,
        escritorio_nome: snap.escritorio_nome || '',
        codigo: row.codigo,
        carga_horaria_min: Number(row.carga_horaria_min || 0),
        emitido_em: row.emitido_em,
      };
    });
    return [200, { certificados }];
  }

  if ((r = caminho.match(/^\/api\/membros\/certificados\/([A-Za-z0-9-]+)\/pdf$/)) && m === 'GET') {
    const codigo = r[1].toUpperCase();
    const cert = await linha(
      `SELECT id, codigo_verificacao, carga_horaria_min, emitido_em, dados_snapshot
       FROM cons_certificados
       WHERE codigo_verificacao = $1 AND membro_id = $2`,
      [codigo, membro.id],
    );
    if (!cert) falha(404, 'Certificado não encontrado.');
    const snap = cert.dados_snapshot || {};
    const pdfBuf = gerarPdfCertificado({
      codigo: cert.codigo_verificacao,
      membroNome: snap.membro_nome || membro.nome,
      cursoTitulo: snap.curso_titulo || 'Treinamento',
      escritorioNome: snap.escritorio_nome || 'Consultoria',
      cargaHorariaMin: cert.carga_horaria_min || snap.carga_horaria_min || 0,
      emitidoEm: cert.emitido_em,
      assinante: snap.assinante || snap.escritorio_nome || 'Consultoria',
      cargo: snap.cargo || null,
      urlValidacao: urlPublicaValidacao(cert.codigo_verificacao),
    });
    return [200, {
      __binario: pdfBuf,
      contentType: 'application/pdf',
      filename: `certificado-${cert.codigo_verificacao}.pdf`,
      inline: params.get('ver') === '1',
    }];
  }

  // ==================== FASE 4: Anotações pessoais ====================
  if (caminho === '/api/membros/anotacoes' && m === 'GET') {
    const aulaId = inteiro(params.get('aula'), { campo: 'aula' });
    const cursoId = inteiro(params.get('curso'), { campo: 'curso' });
    const conds = ['an.membro_id = $1'];
    const vals = [membro.id];
    if (aulaId) { vals.push(aulaId); conds.push(`an.aula_id = $${vals.length}`); }
    if (cursoId) { vals.push(cursoId); conds.push(`an.curso_id = $${vals.length}`); }
    const anotacoes = await linhas(
      `SELECT an.id, an.curso_id, an.aula_id, an.timestamp_seg, an.texto, an.criado_em, an.atualizado_em,
              c.slug AS curso_slug, c.titulo AS curso_titulo,
              a.slug AS aula_slug, a.titulo AS aula_titulo
       FROM cons_anotacoes an
       JOIN cons_cursos c ON c.id = an.curso_id
       JOIN cons_aulas a ON a.id = an.aula_id
       WHERE ${conds.join(' AND ')}
       ORDER BY an.atualizado_em DESC, an.id DESC
       LIMIT 200`,
      vals,
    );
    return [200, { anotacoes }];
  }

  if ((r = caminho.match(/^\/api\/membros\/aulas\/(\d+)\/anotacoes$/)) && m === 'POST') {
    const aulaId = Number(r[1]);
    const aula = await linha('SELECT id, curso_id, publicada FROM cons_aulas WHERE id = $1', [aulaId]);
    if (!aula || !aula.publicada) falha(404, 'Aula não encontrada.');
    const liberados = await cursosLiberadosIds(membro.id);
    if (!liberados.has(Number(aula.curso_id))) falha(403, 'Conteúdo não liberado.', { bloqueado: true });

    const txt = texto(corpo.texto, { campo: 'a anotação', max: 5000, obrigatorio: true });
    const ts = corpo.timestamp_seg === null || corpo.timestamp_seg === undefined || corpo.timestamp_seg === ''
      ? null
      : inteiro(corpo.timestamp_seg, { campo: 'o tempo', min: 0, max: 864000 });

    const anotacao = await linha(
      `INSERT INTO cons_anotacoes (membro_id, curso_id, aula_id, timestamp_seg, texto)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, curso_id, aula_id, timestamp_seg, texto, criado_em, atualizado_em`,
      [membro.id, aula.curso_id, aula.id, ts, txt],
    );
    return [201, { anotacao }];
  }

  if ((r = caminho.match(/^\/api\/membros\/anotacoes\/(\d+)$/)) && m === 'PATCH') {
    const id = Number(r[1]);
    const atual = await linha('SELECT id, timestamp_seg, texto FROM cons_anotacoes WHERE id = $1 AND membro_id = $2', [id, membro.id]);
    if (!atual) falha(404, 'Anotação não encontrada.');
    const txt = corpo.texto === undefined ? atual.texto : texto(corpo.texto, { campo: 'a anotação', max: 5000, obrigatorio: true });
    const ts = corpo.timestamp_seg === undefined
      ? atual.timestamp_seg
      : (corpo.timestamp_seg === null || corpo.timestamp_seg === '' ? null : inteiro(corpo.timestamp_seg, { campo: 'o tempo', min: 0, max: 864000 }));
    const anotacao = await linha(
      `UPDATE cons_anotacoes SET texto = $2, timestamp_seg = $3, atualizado_em = now()
       WHERE id = $1 AND membro_id = $4
       RETURNING id, curso_id, aula_id, timestamp_seg, texto, criado_em, atualizado_em`,
      [id, txt, ts, membro.id],
    );
    return [200, { anotacao }];
  }

  if ((r = caminho.match(/^\/api\/membros\/anotacoes\/(\d+)$/)) && m === 'DELETE') {
    const id = Number(r[1]);
    const n = (await query('DELETE FROM cons_anotacoes WHERE id = $1 AND membro_id = $2', [id, membro.id])).rowCount;
    if (!n) falha(404, 'Anotação não encontrada.');
    return [200, { ok: true }];
  }

  // ==================== FASE 4: Quizzes ====================
  if ((r = caminho.match(/^\/api\/membros\/cursos\/([a-z0-9-]+)\/quizzes$/)) && m === 'GET') {
    const curso = await linha('SELECT id, slug, titulo, publicado FROM cons_cursos WHERE slug = $1', [r[1]]);
    const liberados = await cursosLiberadosIds(membro.id);
    if (!curso || !curso.publicado || !liberados.has(Number(curso.id))) {
      falha(403, 'Conteúdo não liberado.', { bloqueado: true });
    }
    const rows = await linhas(
      `SELECT q.id, q.curso_id, q.aula_id, q.titulo, q.descricao, q.nota_minima, q.ordem,
              a.slug AS aula_slug, a.titulo AS aula_titulo,
              (SELECT COUNT(*)::int FROM cons_quiz_perguntas p WHERE p.quiz_id = q.id) AS total_perguntas,
              (SELECT COUNT(*)::int FROM cons_quiz_tentativas t WHERE t.quiz_id = q.id AND t.membro_id = $1) AS total_tentativas,
              (SELECT MAX(t.nota_pct)::int FROM cons_quiz_tentativas t WHERE t.quiz_id = q.id AND t.membro_id = $1) AS melhor_nota,
              (SELECT BOOL_OR(t.aprovado) FROM cons_quiz_tentativas t WHERE t.quiz_id = q.id AND t.membro_id = $1) AS aprovado
       FROM cons_quizzes q
       LEFT JOIN cons_aulas a ON a.id = q.aula_id
       WHERE q.curso_id = $2 AND q.publicado = true
       ORDER BY q.ordem ASC, q.id ASC`,
      [membro.id, curso.id],
    );
    return [200, {
      quizzes: rows.map((q) => ({
        ...q,
        total_perguntas: Number(q.total_perguntas || 0),
        total_tentativas: Number(q.total_tentativas || 0),
        melhor_nota: q.melhor_nota === null || q.melhor_nota === undefined ? null : Number(q.melhor_nota),
        aprovado: Boolean(q.aprovado),
      })),
    }];
  }

  if ((r = caminho.match(/^\/api\/membros\/quizzes\/(\d+)$/)) && m === 'GET') {
    const id = Number(r[1]);
    const quiz = await linha(
      `SELECT q.id, q.curso_id, q.aula_id, q.titulo, q.descricao, q.nota_minima, q.publicado,
              c.slug AS curso_slug, c.titulo AS curso_titulo, c.publicado AS curso_publicado,
              a.slug AS aula_slug, a.titulo AS aula_titulo
       FROM cons_quizzes q
       JOIN cons_cursos c ON c.id = q.curso_id
       LEFT JOIN cons_aulas a ON a.id = q.aula_id
       WHERE q.id = $1`,
      [id],
    );
    if (!quiz || !quiz.publicado || !quiz.curso_publicado) falha(404, 'Quiz não encontrado.');
    const liberados = await cursosLiberadosIds(membro.id);
    if (!liberados.has(Number(quiz.curso_id))) falha(403, 'Conteúdo não liberado.', { bloqueado: true });

    // Nunca envia correta_indice nem explicacao antes da resposta
    const perguntas = await linhas(
      `SELECT id, enunciado, opcoes, ordem
       FROM cons_quiz_perguntas WHERE quiz_id = $1 ORDER BY ordem ASC, id ASC`,
      [id],
    );
    const tentativas = await linhas(
      `SELECT id, acertos, total_perguntas, nota_pct, aprovado, criado_em
       FROM cons_quiz_tentativas
       WHERE quiz_id = $1 AND membro_id = $2
       ORDER BY criado_em DESC, id DESC LIMIT 10`,
      [id, membro.id],
    );
    return [200, {
      quiz: {
        id: quiz.id,
        curso_id: quiz.curso_id,
        curso_slug: quiz.curso_slug,
        curso_titulo: quiz.curso_titulo,
        aula_id: quiz.aula_id,
        aula_slug: quiz.aula_slug,
        aula_titulo: quiz.aula_titulo,
        titulo: quiz.titulo,
        descricao: quiz.descricao,
        nota_minima: Number(quiz.nota_minima || 0),
      },
      perguntas: perguntas.map((p) => ({
        id: p.id,
        enunciado: p.enunciado,
        opcoes: Array.isArray(p.opcoes) ? p.opcoes : [],
      })),
      tentativas,
    }];
  }

  if ((r = caminho.match(/^\/api\/membros\/quizzes\/(\d+)\/responder$/)) && m === 'POST') {
    const id = Number(r[1]);
    const quiz = await linha(
      `SELECT q.id, q.curso_id, q.titulo, q.nota_minima, q.publicado, c.slug AS curso_slug, c.publicado AS curso_publicado
       FROM cons_quizzes q JOIN cons_cursos c ON c.id = q.curso_id WHERE q.id = $1`,
      [id],
    );
    if (!quiz || !quiz.publicado || !quiz.curso_publicado) falha(404, 'Quiz não encontrado.');
    const liberados = await cursosLiberadosIds(membro.id);
    if (!liberados.has(Number(quiz.curso_id))) falha(403, 'Conteúdo não liberado.', { bloqueado: true });

    const perguntas = await linhas(
      'SELECT id, enunciado, opcoes, correta_indice, explicacao FROM cons_quiz_perguntas WHERE quiz_id = $1 ORDER BY ordem ASC, id ASC',
      [id],
    );
    if (!perguntas.length) falha(400, 'Este quiz ainda não tem perguntas.');

    const respostasIn = corpo && typeof corpo.respostas === 'object' && corpo.respostas ? corpo.respostas : {};
    let acertos = 0;
    const detalhamento = [];
    const respostasSanitizadas = {};

    for (const p of perguntas) {
      const val = respostasIn[String(p.id)];
      const escolhida = val === undefined || val === null ? -1 : Number(val);
      const correta = Number(p.correta_indice);
      const acertou = Number.isInteger(escolhida) && escolhida === correta;
      if (acertou) acertos++;
      respostasSanitizadas[String(p.id)] = Number.isInteger(escolhida) ? escolhida : -1;
      detalhamento.push({
        pergunta_id: p.id,
        escolhida: Number.isInteger(escolhida) ? escolhida : null,
        correta_indice: correta,
        acertou,
        explicacao: p.explicacao || null,
      });
    }

    const total = perguntas.length;
    const notaPct = Math.round((acertos / total) * 100);
    const aprovado = notaPct >= Number(quiz.nota_minima || 0);

    const tentativa = await linha(
      `INSERT INTO cons_quiz_tentativas (quiz_id, membro_id, respostas, acertos, total_perguntas, nota_pct, aprovado)
       VALUES ($1, $2, $3::jsonb, $4, $5, $6, $7)
       RETURNING id, acertos, total_perguntas, nota_pct, aprovado, criado_em`,
      [id, membro.id, JSON.stringify(respostasSanitizadas), acertos, total, notaPct, aprovado],
    );

    if (aprovado) {
      await concederXp(membro.id, 'quiz_aprovado', id);
      await query(
        `INSERT INTO cons_notificacoes (membro_id, tipo, titulo, mensagem, destino_url)
         VALUES ($1, 'quiz', $2, $3, $4)`,
        [
          membro.id,
          `Quiz aprovado: ${quiz.titulo}`,
          `Você acertou ${acertos} de ${total} (${notaPct}%).`,
          `/clientes/cursos/${quiz.curso_slug}`,
        ],
      ).catch(() => {});
    }

    return [201, { tentativa, detalhamento }];
  }

  // ==================== FASE 4: Comunidades ====================
  if (caminho === '/api/membros/comunidades' && m === 'GET') {
    const ids = Array.from(await comunidadesDoMembroIds(membro.id));
    if (!ids.length) return [200, { comunidades: [] }];
    const comunidades = await linhas(
      `SELECT cm.id, cm.nome, cm.slug, cm.descricao, cm.turma_id, t.nome AS turma_nome,
              (SELECT COUNT(*)::int FROM cons_posts p WHERE p.comunidade_id = cm.id AND p.apagado_em IS NULL) AS total_posts
       FROM cons_comunidades cm
       LEFT JOIN cons_turmas t ON t.id = cm.turma_id
       WHERE cm.id = ANY($1::int[])
       ORDER BY cm.ordem ASC, cm.id ASC`,
      [ids],
    );
    return [200, { comunidades }];
  }

  if ((r = caminho.match(/^\/api\/membros\/comunidades\/([a-z0-9-]+)\/posts$/)) && m === 'GET') {
    const cm = await linha('SELECT id, nome, slug, descricao, turma_id FROM cons_comunidades WHERE slug = $1 AND ativa = true', [r[1]]);
    const ids = await comunidadesDoMembroIds(membro.id);
    if (!cm || !ids.has(Number(cm.id))) falha(403, 'Comunidade não disponível.', { bloqueado: true });

    const postsRows = await linhas(
      `SELECT p.id, p.comunidade_id, p.autor_tipo, p.membro_id, p.titulo, p.texto, p.fixado, p.criado_em,
              CASE WHEN p.autor_tipo = 'equipe' THEN COALESCE(u.nome, 'Equipe') ELSE COALESCE(me.nome, 'Membro') END AS autor_nome,
              CASE WHEN p.autor_tipo = 'equipe' THEN NULL ELSE me.foto END AS autor_foto,
              (SELECT COUNT(*)::int FROM cons_post_curtidas c WHERE c.post_id = p.id) AS curtidas,
              EXISTS (SELECT 1 FROM cons_post_curtidas c WHERE c.post_id = p.id AND c.membro_id = $2) AS curti
       FROM cons_posts p
       LEFT JOIN membros me ON me.id = p.membro_id
       LEFT JOIN usuarios u ON u.id = p.usuario_id
       WHERE p.comunidade_id = $1 AND p.apagado_em IS NULL
       ORDER BY p.fixado DESC, p.criado_em DESC, p.id DESC
       LIMIT 100`,
      [cm.id, membro.id],
    );

    const postIds = postsRows.map((p) => p.id);
    const respRows = postIds.length
      ? await linhas(
          `SELECT rp.id, rp.post_id, rp.autor_tipo, rp.membro_id, rp.texto, rp.criado_em,
                  CASE WHEN rp.autor_tipo = 'equipe' THEN COALESCE(u.nome, 'Equipe') ELSE COALESCE(me.nome, 'Membro') END AS autor_nome,
                  CASE WHEN rp.autor_tipo = 'equipe' THEN NULL ELSE me.foto END AS autor_foto
           FROM cons_post_respostas rp
           LEFT JOIN membros me ON me.id = rp.membro_id
           LEFT JOIN usuarios u ON u.id = rp.usuario_id
           WHERE rp.post_id = ANY($1::int[]) AND rp.apagado_em IS NULL
           ORDER BY rp.criado_em ASC, rp.id ASC`,
          [postIds],
        )
      : [];

    const porPost = new Map();
    for (const rp of respRows) {
      if (!porPost.has(rp.post_id)) porPost.set(rp.post_id, []);
      porPost.get(rp.post_id).push({
        id: rp.id,
        autor_tipo: rp.autor_tipo,
        autor_nome: rp.autor_nome,
        autor_foto: rp.autor_foto || null,
        meu: rp.autor_tipo === 'membro' && Number(rp.membro_id) === Number(membro.id),
        texto: rp.texto,
        criado_em: rp.criado_em,
      });
    }

    const posts = postsRows.map((p) => ({
      id: p.id,
      comunidade_id: p.comunidade_id,
      autor_tipo: p.autor_tipo,
      autor_nome: p.autor_nome,
      autor_foto: p.autor_foto || null,
      meu: p.autor_tipo === 'membro' && Number(p.membro_id) === Number(membro.id),
      titulo: p.titulo || null,
      texto: p.texto,
      fixado: Boolean(p.fixado),
      curtidas: Number(p.curtidas || 0),
      curti: Boolean(p.curti),
      criado_em: p.criado_em,
      respostas: porPost.get(p.id) || [],
    }));

    return [200, { comunidade: cm, posts }];
  }

  if ((r = caminho.match(/^\/api\/membros\/comunidades\/([a-z0-9-]+)\/posts$/)) && m === 'POST') {
    const cm = await linha('SELECT id, slug FROM cons_comunidades WHERE slug = $1 AND ativa = true', [r[1]]);
    const ids = await comunidadesDoMembroIds(membro.id);
    if (!cm || !ids.has(Number(cm.id))) falha(403, 'Comunidade não disponível.', { bloqueado: true });

    const titulo = texto(corpo.titulo, { campo: 'o título', max: 180 }) || null;
    const txt = texto(corpo.texto, { campo: 'a mensagem', max: 5000, obrigatorio: true });
    const post = await linha(
      `INSERT INTO cons_posts (comunidade_id, autor_tipo, membro_id, titulo, texto)
       VALUES ($1, 'membro', $2, $3, $4)
       RETURNING id, comunidade_id, autor_tipo, titulo, texto, fixado, criado_em`,
      [cm.id, membro.id, titulo, txt],
    );
    await concederXp(membro.id, 'post_comunidade', post.id);
    return [201, { post: { ...post, autor_nome: membro.nome, autor_foto: membro.foto || null, meu: true, curtidas: 0, curti: false, respostas: [] } }];
  }

  if ((r = caminho.match(/^\/api\/membros\/comunidades\/posts\/(\d+)\/respostas$/)) && m === 'POST') {
    const postId = Number(r[1]);
    const post = await linha(
      `SELECT p.id, p.comunidade_id, p.membro_id, p.titulo, cm.slug AS comunidade_slug
       FROM cons_posts p JOIN cons_comunidades cm ON cm.id = p.comunidade_id
       WHERE p.id = $1 AND p.apagado_em IS NULL AND cm.ativa = true`,
      [postId],
    );
    if (!post) falha(404, 'Publicação não encontrada.');
    const ids = await comunidadesDoMembroIds(membro.id);
    if (!ids.has(Number(post.comunidade_id))) falha(403, 'Comunidade não disponível.', { bloqueado: true });

    const txt = texto(corpo.texto, { campo: 'a resposta', max: 3000, obrigatorio: true });
    const resp = await linha(
      `INSERT INTO cons_post_respostas (post_id, autor_tipo, membro_id, texto)
       VALUES ($1, 'membro', $2, $3)
       RETURNING id, post_id, autor_tipo, texto, criado_em`,
      [postId, membro.id, txt],
    );
    if (post.membro_id && Number(post.membro_id) !== Number(membro.id)) {
      await query(
        `INSERT INTO cons_notificacoes (membro_id, tipo, titulo, mensagem, destino_url)
         VALUES ($1, 'comunidade', $2, $3, $4)`,
        [
          post.membro_id,
          `${membro.nome} respondeu à sua publicação`,
          txt.slice(0, 140),
          `/clientes/comunidade`,
        ],
      ).catch(() => {});
    }
    return [201, { resposta: { ...resp, autor_nome: membro.nome, autor_foto: membro.foto || null, meu: true } }];
  }

  if ((r = caminho.match(/^\/api\/membros\/comunidades\/posts\/(\d+)\/curtir$/)) && m === 'POST') {
    const postId = Number(r[1]);
    const post = await linha(
      `SELECT p.id, p.comunidade_id FROM cons_posts p JOIN cons_comunidades cm ON cm.id = p.comunidade_id
       WHERE p.id = $1 AND p.apagado_em IS NULL AND cm.ativa = true`,
      [postId],
    );
    if (!post) falha(404, 'Publicação não encontrada.');
    const ids = await comunidadesDoMembroIds(membro.id);
    if (!ids.has(Number(post.comunidade_id))) falha(403, 'Comunidade não disponível.', { bloqueado: true });

    const ja = await linha('SELECT 1 FROM cons_post_curtidas WHERE post_id = $1 AND membro_id = $2', [postId, membro.id]);
    if (ja) {
      await query('DELETE FROM cons_post_curtidas WHERE post_id = $1 AND membro_id = $2', [postId, membro.id]);
    } else {
      await query('INSERT INTO cons_post_curtidas (post_id, membro_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [postId, membro.id]);
    }
    const cnt = await linha('SELECT COUNT(*)::int AS n FROM cons_post_curtidas WHERE post_id = $1', [postId]);
    return [200, { curti: !ja, curtidas: Number(cnt?.n || 0) }];
  }

  if ((r = caminho.match(/^\/api\/membros\/comunidades\/posts\/(\d+)$/)) && m === 'DELETE') {
    const postId = Number(r[1]);
    const n = (await query(
      'UPDATE cons_posts SET apagado_em = now() WHERE id = $1 AND membro_id = $2 AND autor_tipo = \'membro\' AND apagado_em IS NULL',
      [postId, membro.id],
    )).rowCount;
    if (!n) falha(404, 'Publicação não encontrada.');
    return [200, { ok: true }];
  }

  // ==================== FASE 3 (Parcial): Perfil completo com feed (sem XP/ranking) ====================
  if (caminho === '/api/membros/perfil' && m === 'GET') {
    const liberados = Array.from(await cursosLiberadosIds(membro.id));
    const stats = await linha(
      `SELECT
         (SELECT COUNT(*)::int FROM cons_progressos WHERE membro_id = $1 AND concluida = true) AS aulas_concluidas,
         (SELECT COUNT(*)::int FROM cons_certificados WHERE membro_id = $1) AS certificados,
         (SELECT COUNT(DISTINCT quiz_id)::int FROM cons_quiz_tentativas WHERE membro_id = $1 AND aprovado = true) AS quizzes_aprovados,
         (SELECT COUNT(*)::int FROM cons_posts WHERE membro_id = $1 AND autor_tipo = 'membro' AND apagado_em IS NULL) AS posts_comunidade,
         (SELECT COUNT(*)::int FROM cons_anotacoes WHERE membro_id = $1) AS anotacoes,
         (SELECT COALESCE(SUM(pontos), 0)::int FROM cons_xp_eventos WHERE membro_id = $1) AS xp_total`,
      [membro.id],
    );

    const turmas = await linhas(
      `SELECT t.id, t.nome, mat.liberado_em
       FROM cons_matriculas mat
       JOIN cons_turmas t ON t.id = mat.turma_id AND t.ativa = true
       WHERE mat.membro_id = $1
         AND mat.status = 'ativa'
         AND (mat.expira_em IS NULL OR mat.expira_em > now())
       ORDER BY mat.liberado_em DESC`,
      [membro.id],
    );

    const aulasFeed = await linhas(
      `SELECT 'aula_concluida' AS tipo, p.concluida_em AS em,
              a.titulo AS titulo, c.titulo AS subtitulo,
              '/clientes/cursos/' || c.slug || '/aulas/' || a.slug AS destino_url
       FROM cons_progressos p
       JOIN cons_aulas a ON a.id = p.aula_id
       JOIN cons_cursos c ON c.id = a.curso_id
       WHERE p.membro_id = $1 AND p.concluida = true AND p.concluida_em IS NOT NULL
       ORDER BY p.concluida_em DESC LIMIT 15`,
      [membro.id],
    );
    const certsFeed = await linhas(
      `SELECT 'certificado' AS tipo, cert.emitido_em AS em,
              c.titulo AS titulo, cert.codigo_verificacao AS subtitulo,
              '/clientes/certificados' AS destino_url
       FROM cons_certificados cert
       JOIN cons_cursos c ON c.id = cert.curso_id
       WHERE cert.membro_id = $1
       ORDER BY cert.emitido_em DESC LIMIT 10`,
      [membro.id],
    );
    const quizzesFeed = await linhas(
      `SELECT 'quiz_aprovado' AS tipo, t.criado_em AS em,
              q.titulo AS titulo, t.nota_pct::text || '% de acertos' AS subtitulo,
              '/clientes/cursos/' || c.slug AS destino_url
       FROM cons_quiz_tentativas t
       JOIN cons_quizzes q ON q.id = t.quiz_id
       JOIN cons_cursos c ON c.id = q.curso_id
       WHERE t.membro_id = $1 AND t.aprovado = true
       ORDER BY t.criado_em DESC LIMIT 10`,
      [membro.id],
    );
    const postsFeed = await linhas(
      `SELECT 'post_comunidade' AS tipo, p.criado_em AS em,
              COALESCE(p.titulo, left(p.texto, 80)) AS titulo, cm.nome AS subtitulo,
              '/clientes/comunidade' AS destino_url
       FROM cons_posts p
       JOIN cons_comunidades cm ON cm.id = p.comunidade_id
       WHERE p.membro_id = $1 AND p.autor_tipo = 'membro' AND p.apagado_em IS NULL
       ORDER BY p.criado_em DESC LIMIT 10`,
      [membro.id],
    );
    const comentariosFeed = await linhas(
      `SELECT 'comentario' AS tipo, co.criado_em AS em,
              a.titulo AS titulo, left(co.texto, 100) AS subtitulo,
              '/clientes/cursos/' || c.slug || '/aulas/' || a.slug AS destino_url
       FROM cons_comentarios co
       JOIN cons_aulas a ON a.id = co.aula_id
       JOIN cons_cursos c ON c.id = a.curso_id
       WHERE co.membro_id = $1 AND co.autor_tipo = 'membro' AND co.excluido_em IS NULL
       ORDER BY co.criado_em DESC LIMIT 10`,
      [membro.id],
    );

    const feed = [...aulasFeed, ...certsFeed, ...quizzesFeed, ...postsFeed, ...comentariosFeed]
      .sort((a, b) => new Date(b.em).getTime() - new Date(a.em).getTime())
      .slice(0, 30);

    return [200, {
      perfil: membroPublico(membro),
      turmas,
      stats: {
        cursos_liberados: liberados.length,
        aulas_concluidas: Number(stats?.aulas_concluidas || 0),
        certificados: Number(stats?.certificados || 0),
        quizzes_aprovados: Number(stats?.quizzes_aprovados || 0),
        posts_comunidade: Number(stats?.posts_comunidade || 0),
        anotacoes: Number(stats?.anotacoes || 0),
        xp_total: Number(stats?.xp_total || 0),
        nivel: nivelDeXp(stats?.xp_total || 0),
      },
      feed,
    }];
  }

  // ==================== FASE 3 (Conclusão): XP e Ranking por turma ====================
  if (caminho === '/api/membros/ranking' && m === 'GET') {
    const turmas = await linhas(
      `SELECT t.id, t.nome
       FROM cons_matriculas mat
       JOIN cons_turmas t ON t.id = mat.turma_id AND t.ativa = true
       WHERE mat.membro_id = $1
         AND mat.status = 'ativa'
         AND (mat.expira_em IS NULL OR mat.expira_em > now())
       ORDER BY t.nome ASC`,
      [membro.id],
    );
    const minhasTurmaIds = new Set(turmas.map((t) => Number(t.id)));
    const turmaParam = inteiro(params.get('turma'), { campo: 'turma' });
    if (turmaParam && !minhasTurmaIds.has(turmaParam)) {
      falha(403, 'Você não participa desta turma.', { bloqueado: true });
    }
    const alvoTurmas = turmaParam ? [turmaParam] : Array.from(minhasTurmaIds);

    const meuXpRow = await linha(
      'SELECT COALESCE(SUM(pontos), 0)::int AS xp_total FROM cons_xp_eventos WHERE membro_id = $1',
      [membro.id],
    );
    const meuXp = Number(meuXpRow?.xp_total || 0);

    const rows = alvoTurmas.length
      ? await linhas(
          `SELECT me.id AS membro_id, me.nome, me.foto,
                  COALESCE(SUM(x.pontos), 0)::int AS xp_total
           FROM membros me
           JOIN cons_matriculas mat
             ON mat.membro_id = me.id
            AND mat.turma_id = ANY($1::int[])
            AND mat.status = 'ativa'
            AND (mat.expira_em IS NULL OR mat.expira_em > now())
           LEFT JOIN cons_xp_eventos x ON x.membro_id = me.id
           WHERE me.ativo = true
           GROUP BY me.id, me.nome, me.foto
           ORDER BY xp_total DESC, me.nome ASC
           LIMIT 100`,
          [alvoTurmas],
        )
      : [];

    const ranking = rows.map((row, idx) => ({
      posicao: idx + 1,
      membro_id: row.membro_id,
      nome: row.nome,
      foto: row.foto || null,
      xp_total: Number(row.xp_total || 0),
      nivel: nivelDeXp(row.xp_total || 0),
      eu: Number(row.membro_id) === Number(membro.id),
    }));

    return [200, {
      turma_id: turmaParam || null,
      turmas,
      regras: XP_EVENTOS,
      meu: {
        xp_total: meuXp,
        nivel: nivelDeXp(meuXp),
        posicao: ranking.find((r) => r.eu)?.posicao || null,
      },
      ranking,
    }];
  }

  return null;
}

/**
 * Rota pública de validação de certificado por código: GET /api/publico/certificados/:codigo
 * Usa função SECURITY DEFINER mínima para descobrir (id, conta_id) e lê os dados dentro de comConta().
 */
export async function rotaCertificadoPublico(req, caminho) {
  const m = caminho.match(/^\/api\/publico\/certificados\/([A-Za-z0-9-]+)$/);
  if (!m || req.method !== 'GET') return null;

  const codigo = m[1].toUpperCase();
  const { rows } = await banco().query('SELECT id, conta_id FROM resolver_certificado_publico($1)', [codigo]);
  const ref = rows[0];
  if (!ref) falha(404, 'Certificado não encontrado ou código inválido.');

  const dados = await comConta(ref.conta_id, async () => {
    const cert = await linha(
      `SELECT codigo_verificacao, carga_horaria_min, emitido_em, dados_snapshot
       FROM cons_certificados WHERE id = $1`,
      [ref.id],
    );
    if (!cert) return null;
    const snap = cert.dados_snapshot || {};
    return {
      valido: true,
      codigo: cert.codigo_verificacao,
      membro_nome: snap.membro_nome || '',
      curso_titulo: snap.curso_titulo || '',
      escritorio_nome: snap.escritorio_nome || '',
      carga_horaria_min: Number(cert.carga_horaria_min || 0),
      emitido_em: cert.emitido_em,
      assinante: snap.assinante || null,
      cargo: snap.cargo || null,
    };
  });

  if (!dados) falha(404, 'Certificado não encontrado ou código inválido.');
  return [200, dados];
}
