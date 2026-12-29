// Autenticação independente da Área de Clientes / Consultoria (/clientes).
// Usa cookie próprio (`membro_sessao`) e tabelas próprias (`membros`, `membro_sessoes`).
// NUNCA aceita `rito_sessao` nem tokens Bearer da API do escritório.
import crypto from 'node:crypto';
import { banco, bancoAberto, comConta, linha, query } from './db.js';
import {
  conferirSenha,
  cookieSeguro,
  excedeu,
  hashSenha,
  ipDe,
} from './auth.js';
import { falha } from './http.js';

export const COOKIE_MEMBRO = 'membro_sessao';
const DIAS_SESSAO_MEMBRO = 30;
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
const limparEmail = (e) => String(e || '').trim().toLowerCase();

let hashFalsoMembro = null;
const HASH_FALSO_MEMBRO = async () => (hashFalsoMembro ??= await hashSenha(crypto.randomBytes(12).toString('hex')));

function lerCookie(req, nome) {
  for (const parte of String(req.headers.cookie || '').split(';')) {
    const [k, ...v] = parte.trim().split('=');
    if (k === nome) {
      try { return decodeURIComponent(v.join('=')); } catch { return null; }
    }
  }
  return null;
}

const cookieMembroHeader = (valor, maxAge, req) =>
  `${COOKIE_MEMBRO}=${valor}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${cookieSeguro(req) ? '; Secure' : ''}`;

/**
 * Resolve o ID do escritório principal que hospeda a Área de Clientes / Consultoria.
 * Se CONSULTORIA_CONTA_ID estiver definido, usa ele (validando se está ativo);
 * caso contrário, usa o primeiro escritório ativo (menor id).
 */
export async function contaPrincipalId() {
  const envId = Number(process.env.CONSULTORIA_CONTA_ID);
  if (Number.isInteger(envId) && envId > 0) {
    const { rows } = await banco().query('SELECT id FROM contas WHERE id = $1 AND ativo LIMIT 1', [envId]);
    if (rows[0]?.id) return rows[0].id;
    return null;
  }
  const { rows } = await banco().query('SELECT id FROM contas WHERE ativo ORDER BY id ASC LIMIT 1');
  return rows[0]?.id ?? null;
}

export function membroPublico(m) {
  return {
    id: m.id,
    nome: m.nome,
    email: m.email,
    telefone: m.telefone || null,
    bio: m.bio || null,
    cargo_profissao: m.cargo_profissao || null,
    cidade: m.cidade || null,
    estado: m.estado || null,
    perfil_publico: m.perfil_publico !== false,
    foto: m.foto || null,
    fuso_horario: m.fuso_horario || 'America/Sao_Paulo',
    trocar_senha: Boolean(m.trocar_senha),
    ultimo_acesso: m.ultimo_acesso || null,
    criado_em: m.criado_em || null,
  };
}

// Limpeza periódica de sessões vencidas da Consultoria
setInterval(() => {
  if (!bancoAberto()) return;
  contaPrincipalId()
    .then((contaId) => {
      if (!contaId) return;
      return comConta(contaId, () => query('DELETE FROM membro_sessoes WHERE expira_em < LOCALTIMESTAMP(0)'));
    })
    .catch(() => {});
}, 3600000).unref();

/**
 * Rotas públicas de autenticação de membros: /api/membros/auth/*
 */
export async function rotasMembrosAuth(req, res, caminho, corpo) {
  if (caminho === '/api/membros/auth/entrar' && req.method === 'POST') {
    const mail = limparEmail(corpo.email).slice(0, 254);
    const senha = typeof corpo.senha === 'string' ? corpo.senha.slice(0, 1024) : '';
    const ip = ipDe(req);
    if (
      excedeu(`membro-login-ip:${ip}`, 30, 15)
      || excedeu(`membro-login-email-ip:${mail}:${ip}`, 8, 15)
      || excedeu(`membro-login-email:${mail}`, 60, 15)
    ) {
      falha(429, 'Muitas tentativas. Espere alguns minutos e tente de novo.');
    }

    const contaId = await contaPrincipalId();
    if (!contaId) falha(401, 'E-mail ou senha incorretos.');

    const resultado = await comConta(contaId, async () => {
      const m = await linha(
        `SELECT id, nome, email, senha_hash, telefone, bio, foto, fuso_horario, ativo, trocar_senha, ultimo_acesso
         FROM membros WHERE lower(email) = $1 AND ativo = true`,
        [mail],
      );
      const ok = await conferirSenha(senha, m?.senha_hash || await HASH_FALSO_MEMBRO());
      if (!m || !ok) return null;

      const token = crypto.randomBytes(32).toString('base64url');
      await query(
        `INSERT INTO membro_sessoes (id, membro_id, expira_em, ip, agente)
         VALUES ($1, $2, LOCALTIMESTAMP(0) + make_interval(days => $3), $4, $5)`,
        [sha(token), m.id, DIAS_SESSAO_MEMBRO, ip.slice(0, 60), String(req.headers['user-agent'] || '').slice(0, 300)],
      );
      await query('UPDATE membros SET ultimo_acesso = LOCALTIMESTAMP(0) WHERE id = $1', [m.id]);
      m.ultimo_acesso = new Date().toISOString();
      return { token, membro: m };
    });

    if (!resultado) falha(401, 'E-mail ou senha incorretos.');
    res.setHeader('Set-Cookie', cookieMembroHeader(resultado.token, DIAS_SESSAO_MEMBRO * 86400, req));
    return [200, { membro: membroPublico(resultado.membro) }];
  }

  if (caminho === '/api/membros/auth/sair' && req.method === 'POST') {
    const token = lerCookie(req, COOKIE_MEMBRO);
    if (token && token.length <= 100) {
      const contaId = await contaPrincipalId();
      if (contaId) {
        await comConta(contaId, () => query('DELETE FROM membro_sessoes WHERE id = $1', [sha(token)])).catch(() => {});
      }
    }
    res.setHeader('Set-Cookie', cookieMembroHeader('', 0, req));
    return [200, { ok: true }];
  }

  return null;
}

/**
 * Autentica exclusivamente pelo cookie `membro_sessao`.
 * Retorna o objeto do membro + `conta_id` + `sessao_id`, ou `null`.
 */
export async function membroDaRequisicao(req) {
  const token = lerCookie(req, COOKIE_MEMBRO);
  if (!token || token.length > 100) return null;
  const contaId = await contaPrincipalId();
  if (!contaId) return null;

  return comConta(contaId, async () => {
    const s = await linha(
      `SELECT m.id, m.conta_id, m.nome, m.email, m.telefone, m.bio, m.cargo_profissao, m.cidade, m.estado,
              m.perfil_publico, m.foto, m.fuso_horario, m.criado_em,
              m.trocar_senha, m.ultimo_acesso, s.id AS sessao_id,
              s.expira_em < LOCALTIMESTAMP(0) + make_interval(days => $2) AS renovar
       FROM membro_sessoes s
       JOIN membros m ON m.id = s.membro_id
       WHERE s.id = $1
         AND s.expira_em > LOCALTIMESTAMP(0)
         AND m.ativo = true
         AND s.criado_em > LOCALTIMESTAMP(0) - interval '90 days'`,
      [sha(token), DIAS_SESSAO_MEMBRO / 2],
    );
    if (!s) return null;
    if (s.renovar) {
      await query(
        'UPDATE membro_sessoes SET expira_em = LOCALTIMESTAMP(0) + make_interval(days => $2) WHERE id = $1',
        [s.sessao_id, DIAS_SESSAO_MEMBRO],
      );
    }
    return { ...s, conta_id: contaId };
  });
}
