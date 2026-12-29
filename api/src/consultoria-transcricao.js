// Parser de transcrições (WebVTT, SRT e texto com timestamps) e normalização de busca sem acento.
// Sem dependências externas; compatível com to_tsvector('simple', ...) / to_tsquery('simple', ...) no PGlite e Postgres.

const MAX_SEGMENTOS = 5000;
const MAX_TEXTO_SEGMENTO = 2000;

export function normalizarBusca(valor) {
  return String(valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Monta uma expressão segura para `to_tsquery('simple', $1)` usando prefixos `termo:*`.
 * Retorna null se não houver termos válidos.
 */
export function montarTsQuery(q) {
  const norm = normalizarBusca(q);
  if (!norm) return null;
  const termos = [...new Set(norm.split(' ').filter((t) => t.length >= 1))].slice(0, 12);
  if (!termos.length) return null;
  return termos.map((t) => `${t}:*`).join(' & ');
}

function tempoParaSegundos(str) {
  const limpo = String(str || '').trim().replace(',', '.');
  const m = limpo.match(/^(?:(\d{1,3}):)?(\d{1,2}):(\d{2})(?:\.\d+)?$/);
  if (!m) return null;
  const h = Number(m[1] || 0);
  const min = Number(m[2] || 0);
  const seg = Number(m[3] || 0);
  if (!Number.isFinite(h) || !Number.isFinite(min) || !Number.isFinite(seg)) return null;
  return Math.max(0, h * 3600 + min * 60 + seg);
}

function limparTags(texto) {
  return String(texto || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Faz parse de:
 *  - WebVTT (.vtt) e SubRip (.srt): blocos `HH:MM:SS.mmm --> HH:MM:SS.mmm` ou `MM:SS,mmm --> MM:SS,mmm`
 *  - Texto com timestamp por linha: `[MM:SS] texto`, `MM:SS - texto` ou `HH:MM:SS texto`
 * Retorna array de `{ inicio_seg, fim_seg, texto, texto_busca }`.
 */
export function parsearTranscricao(conteudo) {
  const bruto = String(conteudo || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
  if (!bruto) return [];

  const segmentos = [];
  const linhas = bruto.split('\n');
  const temSeta = bruto.includes('-->');

  if (temSeta) {
    let i = 0;
    while (i < linhas.length && segmentos.length < MAX_SEGMENTOS) {
      const linha = linhas[i].trim();
      if (!linha || /^WEBVTT\b/i.test(linha) || /^NOTE\b/i.test(linha)) {
        i++;
        continue;
      }
      const m = linha.match(/^(\d{1,3}:\d{2}(?::\d{2})?(?:[.,]\d+)?)\s*-->\s*(\d{1,3}:\d{2}(?::\d{2})?(?:[.,]\d+)?)/);
      if (!m) {
        i++;
        continue;
      }
      const ini = tempoParaSegundos(m[1]);
      const fimRaw = tempoParaSegundos(m[2]);
      i++;
      const textoLinhas = [];
      while (i < linhas.length && linhas[i].trim() !== '') {
        textoLinhas.push(linhas[i].trim());
        i++;
      }
      if (ini === null) continue;
      const texto = limparTags(textoLinhas.join(' ')).slice(0, MAX_TEXTO_SEGMENTO);
      if (!texto) continue;
      const fim = fimRaw !== null && fimRaw >= ini ? fimRaw : ini;
      segmentos.push({
        inicio_seg: ini,
        fim_seg: fim,
        texto,
        texto_busca: normalizarBusca(texto),
      });
    }
    return segmentos;
  }

  // Fallback: linhas com timestamp no início
  for (const raw of linhas) {
    if (segmentos.length >= MAX_SEGMENTOS) break;
    const l = raw.trim();
    if (!l) continue;
    const m = l.match(/^\[?(\d{1,3}:\d{2}(?::\d{2})?)\]?\s*(?:[-–—|]\s*)?(.+)$/);
    if (!m) continue;
    const ini = tempoParaSegundos(m[1]);
    const texto = limparTags(m[2]).slice(0, MAX_TEXTO_SEGMENTO);
    if (ini === null || !texto) continue;
    segmentos.push({
      inicio_seg: ini,
      fim_seg: ini,
      texto,
      texto_busca: normalizarBusca(texto),
    });
  }

  // Ajusta fim_seg aproximado até o próximo segmento
  for (let idx = 0; idx < segmentos.length; idx++) {
    const prox = segmentos[idx + 1];
    if (prox && prox.inicio_seg > segmentos[idx].inicio_seg) {
      segmentos[idx].fim_seg = prox.inicio_seg;
    }
  }
  return segmentos;
}
