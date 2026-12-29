// Validação e normalização de vídeos (PandaVideo e YouTube) + helper de slugs para a Consultoria (/clientes).
import { falha } from './http.js';

const HOST_PANDA = /(^|\.)pandavideo\.com\.br$/i;
const HOST_YOUTUBE = /^(www\.|m\.|music\.)?(youtube\.com|youtube-nocookie\.com)$/i;
const HOST_YOUTU_BE = /^(www\.)?youtu\.be$/i;
const ID_PANDA = /^[A-Za-z0-9_-]{8,80}$/;
const ID_YOUTUBE = /^[A-Za-z0-9_-]{11}$/;

export function slugify(valor, fallback = 'item') {
  const s = String(valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
  return s || fallback;
}

function extrairIdYouTube(u) {
  const host = u.hostname.toLowerCase();
  if (HOST_YOUTU_BE.test(host)) {
    const id = u.pathname.replace(/^\/+/, '').split('/')[0];
    return ID_YOUTUBE.test(id) ? id : null;
  }
  if (!HOST_YOUTUBE.test(host)) return null;

  const p = u.pathname;
  if (p === '/watch' || p === '/watch/') {
    const v = u.searchParams.get('v') || '';
    return ID_YOUTUBE.test(v) ? v : null;
  }
  const m = p.match(/^\/(?:embed|shorts|live|v)\/([A-Za-z0-9_-]{11})(?:\/|$)/);
  if (m) return m[1];
  return null;
}

/**
 * Valida e normaliza URL ou ID de vídeo aceitando PandaVideo e YouTube.
 * Rejeita outros domínios, HTTP sem TLS, `javascript:` e código HTML (`<iframe...`).
 * Retorna `{ provedor: 'pandavideo' | 'youtube', ref: string }` ou `null` se vazio.
 */
export function normalizarVideo(valor, provedorHint = null) {
  if (valor === undefined || valor === null || valor === '') return null;
  if (typeof valor !== 'string') falha(400, 'Link ou ID do vídeo inválido.');
  const bruto = valor.trim();
  if (!bruto) return null;
  if (/[<>"'`]/.test(bruto) || /^\s*javascript:/i.test(bruto)) {
    falha(400, 'Informe apenas a URL ou o ID do vídeo (não cole código HTML/iframe).');
  }

  // URL completa
  if (/^https?:\/\//i.test(bruto)) {
    let u;
    try {
      u = new URL(bruto);
    } catch {
      falha(400, 'URL do vídeo inválida.');
    }
    if (u.protocol !== 'https:') {
      falha(400, 'A URL do vídeo precisa usar https://.');
    }

    // YouTube
    if (HOST_YOUTU_BE.test(u.hostname) || HOST_YOUTUBE.test(u.hostname)) {
      const ytId = extrairIdYouTube(u);
      if (!ytId) {
        falha(400, 'Link do YouTube inválido. Use um link de vídeo (watch?v=, youtu.be/, embed/, shorts/ ou live/).');
      }
      return { provedor: 'youtube', ref: ytId };
    }

    // PandaVideo
    if (HOST_PANDA.test(u.hostname)) {
      const videoId = u.searchParams.get('v');
      if (videoId && !ID_PANDA.test(videoId)) {
        falha(400, 'Identificador de vídeo (v=) inválido na URL do PandaVideo.');
      }
      if (videoId) {
        const limpa = new URL(u.origin + (u.pathname || '/embed/'));
        limpa.searchParams.set('v', videoId);
        return { provedor: 'pandavideo', ref: limpa.toString() };
      }
      if (!/\/embed\//i.test(u.pathname)) {
        falha(400, 'Informe a URL de embed do PandaVideo (ex.: https://player-vz-....tv.pandavideo.com.br/embed/?v=...).');
      }
      return { provedor: 'pandavideo', ref: `${u.origin}${u.pathname}` };
    }

    falha(400, 'Apenas vídeos do PandaVideo ou YouTube são aceitos.');
  }

  // ID puro
  if (provedorHint === 'youtube') {
    if (!ID_YOUTUBE.test(bruto)) {
      falha(400, 'ID de vídeo do YouTube inválido (deve ter 11 caracteres).');
    }
    return { provedor: 'youtube', ref: bruto };
  }

  if (ID_PANDA.test(bruto)) {
    return { provedor: 'pandavideo', ref: bruto };
  }

  falha(400, 'Informe uma URL https:// do PandaVideo ou YouTube, ou o ID do vídeo.');
}

/** Compatibilidade com chamadas antigas. */
export function normalizarVideoPanda(valor) {
  const res = normalizarVideo(valor, 'pandavideo');
  return res ? res.ref : null;
}

/**
 * Monta a URL final segura do iframe para o player do membro (PandaVideo ou YouTube).
 */
export function montarUrlEmbed(provedor, videoRef, { cor = 'e2603f', inicioSeg = 0 } = {}) {
  if (!videoRef) return null;
  const t = Math.floor(Number(inicioSeg) || 0);

  if (provedor === 'youtube') {
    let ytId = null;
    if (ID_YOUTUBE.test(videoRef)) {
      ytId = videoRef;
    } else if (/^https:\/\//i.test(videoRef)) {
      try { ytId = extrairIdYouTube(new URL(videoRef)); } catch { return null; }
    }
    if (!ytId) return null;
    const u = new URL(`https://www.youtube-nocookie.com/embed/${ytId}`);
    u.searchParams.set('rel', '0');
    u.searchParams.set('modestbranding', '1');
    if (t > 0) u.searchParams.set('start', String(t));
    return u.toString();
  }

  // Padrão: PandaVideo
  let base;
  if (/^https:\/\//i.test(videoRef)) {
    try {
      const u = new URL(videoRef);
      if (u.protocol !== 'https:' || !HOST_PANDA.test(u.hostname)) return null;
      base = u;
    } catch {
      return null;
    }
  } else if (ID_PANDA.test(videoRef)) {
    const padraoOrigin = String(process.env.PANDAVIDEO_PLAYER_ORIGIN || 'https://player.pandavideo.com.br').replace(/\/+$/, '');
    try {
      const u = new URL(`${padraoOrigin}/embed/`);
      if (u.protocol !== 'https:' || !HOST_PANDA.test(u.hostname)) return null;
      u.searchParams.set('v', videoRef);
      base = u;
    } catch {
      return null;
    }
  } else {
    return null;
  }

  base.searchParams.set('saveProgress', 'false');
  const corLimpa = String(cor || '').replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(corLimpa)) {
    base.searchParams.set('color', corLimpa);
  }
  if (t > 0) {
    base.searchParams.set('t', String(t));
  }
  return base.toString();
}

export function montarUrlEmbedPanda(videoRef, opts) {
  return montarUrlEmbed('pandavideo', videoRef, opts);
}
