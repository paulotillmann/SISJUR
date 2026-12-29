// Gerador de PDF 1.4 em JavaScript puro (sem dependências externas) para Certificados de Conclusão.
// Formato A4 Paisagem (841.89 x 595.28 pt), Helvetica/Helvetica-Bold com WinAnsiEncoding (suporta acentos PT-BR).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const PAGE_W = 841.89;
const PAGE_H = 595.28;
const FUNDO_RGB = [250, 249, 246];
const LOGO_CAMINHO = path.join(path.dirname(fileURLToPath(import.meta.url)), 'assets', 'logo-certificado.png');

let cacheLogoPdf = undefined;

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function carregarLogoPdfRgb() {
  if (cacheLogoPdf !== undefined) return cacheLogoPdf;
  try {
    const png = fs.readFileSync(LOGO_CAMINHO);
    if (png.length < 33 || png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') {
      cacheLogoPdf = null;
      return null;
    }
    let width = 0;
    let height = 0;
    let bitDepth = 0;
    let colorType = 0;
    let interlace = 0;
    const idatPartes = [];
    let pos = 8;
    while (pos + 8 <= png.length) {
      const len = png.readUInt32BE(pos);
      const tipo = png.subarray(pos + 4, pos + 8).toString('ascii');
      const dados = png.subarray(pos + 8, pos + 8 + len);
      pos += 12 + len;
      if (tipo === 'IHDR') {
        width = dados.readUInt32BE(0);
        height = dados.readUInt32BE(4);
        bitDepth = dados[8];
        colorType = dados[9];
        interlace = dados[12];
      } else if (tipo === 'IDAT') {
        idatPartes.push(dados);
      } else if (tipo === 'IEND') {
        break;
      }
    }
    if (!width || !height || bitDepth !== 8 || (colorType !== 6 && colorType !== 2) || interlace !== 0) {
      cacheLogoPdf = null;
      return null;
    }
    const bpp = colorType === 6 ? 4 : 3;
    const stride = width * bpp;
    const raw = zlib.inflateSync(Buffer.concat(idatPartes));
    const recon = Buffer.allocUnsafe(height * stride);

    for (let y = 0; y < height; y++) {
      const filtro = raw[y * (stride + 1)];
      const srcOff = y * (stride + 1) + 1;
      const dstOff = y * stride;
      const prevOff = (y - 1) * stride;
      for (let x = 0; x < stride; x++) {
        const val = raw[srcOff + x];
        const a = x >= bpp ? recon[dstOff + x - bpp] : 0;
        const b = y > 0 ? recon[prevOff + x] : 0;
        const c = y > 0 && x >= bpp ? recon[prevOff + x - bpp] : 0;
        let out = val;
        if (filtro === 1) out = (val + a) & 0xff;
        else if (filtro === 2) out = (val + b) & 0xff;
        else if (filtro === 3) out = (val + ((a + b) >> 1)) & 0xff;
        else if (filtro === 4) out = (val + paethPredictor(a, b, c)) & 0xff;
        recon[dstOff + x] = out;
      }
    }

    const rgbBuf = Buffer.allocUnsafe(width * height * 3);
    const [bgR, bgG, bgB] = FUNDO_RGB;
    for (let i = 0, j = 0; i < width * height; i++, j += 3) {
      const o = i * bpp;
      if (bpp === 4) {
        const a = recon[o + 3];
        rgbBuf[j] = Math.round((recon[o] * a + bgR * (255 - a)) / 255);
        rgbBuf[j + 1] = Math.round((recon[o + 1] * a + bgG * (255 - a)) / 255);
        rgbBuf[j + 2] = Math.round((recon[o + 2] * a + bgB * (255 - a)) / 255);
      } else {
        rgbBuf[j] = recon[o];
        rgbBuf[j + 1] = recon[o + 1];
        rgbBuf[j + 2] = recon[o + 2];
      }
    }

    cacheLogoPdf = { width, height, flate: zlib.deflateSync(rgbBuf, { level: 9 }) };
    return cacheLogoPdf;
  } catch {
    cacheLogoPdf = null;
    return null;
  }
}

const WINANSI_MAP = new Map([
  [0x20ac, 0x80], [0x201a, 0x82], [0x0192, 0x83], [0x201e, 0x84], [0x2026, 0x85],
  [0x2020, 0x86], [0x2021, 0x87], [0x02c6, 0x88], [0x2030, 0x89], [0x0160, 0x8a],
  [0x2039, 0x8b], [0x0152, 0x8c], [0x017d, 0x8e], [0x2018, 0x91], [0x2019, 0x92],
  [0x201c, 0x93], [0x201d, 0x94], [0x2022, 0x95], [0x2013, 0x96], [0x2014, 0x97],
  [0x02dc, 0x98], [0x2122, 0x99], [0x0161, 0x9a], [0x203a, 0x9b], [0x0153, 0x9c],
  [0x017e, 0x9e], [0x0178, 0x9f],
]);

function limpar(str) {
  return String(str ?? '')
    .replace(/\r\n?/g, ' ')
    .replace(/\n/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/[\x00-\x1f\x7f]/g, '')
    .trim();
}

function pdfEscape(str) {
  const s = limpar(str);
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    let byte;
    if (code >= 0x20 && code <= 0x7e) byte = code;
    else if (code >= 0xa0 && code <= 0xff) byte = code;
    else if (WINANSI_MAP.has(code)) byte = WINANSI_MAP.get(code);
    else {
      const norm = s[i].normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const nc = norm.charCodeAt(0);
      byte = norm && nc >= 0x20 && nc <= 0x7e ? nc : 0x3f;
    }
    if (byte === 0x28 || byte === 0x29 || byte === 0x5c) out += `\\${String.fromCharCode(byte)}`;
    else if (byte >= 0x20 && byte <= 0x7e) out += String.fromCharCode(byte);
    else out += `\\${byte.toString(8).padStart(3, '0')}`;
  }
  return out;
}

function larguraAprox(texto, tamanho, bold = false) {
  const fator = bold ? 0.54 : 0.49;
  let w = 0;
  for (const ch of texto) {
    if ('iIlj1.,:;|! '.includes(ch)) w += 0.27;
    else if ('mwMW@%'.includes(ch)) w += 0.80;
    else if (ch >= 'A' && ch <= 'Z') w += 0.64;
    else w += fator;
  }
  return w * tamanho;
}

function quebrarCentralizado(texto, maxLargura, tamanho, bold = false, maxLinhas = 2) {
  const palavras = limpar(texto).split(' ').filter(Boolean);
  if (!palavras.length) return [''];
  const linhas = [];
  let atual = '';
  for (const p of palavras) {
    const teste = atual ? `${atual} ${p}` : p;
    if (larguraAprox(teste, tamanho, bold) <= maxLargura) {
      atual = teste;
    } else {
      if (atual) linhas.push(atual);
      atual = p;
      if (linhas.length === maxLinhas - 1) {
        // junta o resto truncado com segurança se exceder
        const resto = [p, ...palavras.slice(palavras.indexOf(p) + 1)].join(' ');
        if (larguraAprox(resto, tamanho, bold) > maxLargura) {
          atual = resto.slice(0, Math.max(10, Math.floor(maxLargura / (tamanho * 0.5)))) + '...';
        }
        break;
      }
    }
  }
  if (atual && linhas.length < maxLinhas) linhas.push(atual);
  return linhas;
}

function formatarCarga(min) {
  const total = Math.max(0, Math.floor(Number(min) || 0));
  if (!total) return '';
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h > 0 && m > 0) return `${h}h ${m}min`;
  if (h > 0) return `${h} hora${h > 1 ? 's' : ''}`;
  return `${m} minuto${m > 1 ? 's' : ''}`;
}

function formatarDataExtenso(iso) {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric', timeZone: 'America/Sao_Paulo' });
}

export function gerarPdfCertificado({
  codigo,
  membroNome,
  cursoTitulo,
  escritorioNome = 'Consultoria',
  cargaHorariaMin = 0,
  emitidoEm,
  assinante,
  cargo,
  urlValidacao,
}) {
  const ops = [];
  const rgb = (r, g, b) => `${(r / 255).toFixed(3)} ${(g / 255).toFixed(3)} ${(b / 255).toFixed(3)}`;

  const textoCentrado = (txt, y, tam, { bold = false, cor = [22, 24, 29] } = {}) => {
    const s = limpar(txt);
    const w = larguraAprox(s, tam, bold);
    const x = Math.max(56, (PAGE_W - w) / 2);
    const fonte = bold ? 'F2' : 'F1';
    ops.push(`BT ${rgb(...cor)} rg /${fonte} ${tam} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td (${pdfEscape(s)}) Tj ET`);
  };

  // Fundo claro quente (#faf9f6)
  ops.push(`${rgb(...FUNDO_RGB)} rg 0 0 ${PAGE_W.toFixed(2)} ${PAGE_H.toFixed(2)} re f`);

  // Moldura dupla bronze/dourada (#b0894a)
  ops.push(`${rgb(176, 137, 74)} RG 2 w 26 26 ${(PAGE_W - 52).toFixed(2)} ${(PAGE_H - 52).toFixed(2)} re S`);
  ops.push(`${rgb(209, 184, 136)} RG 0.8 w 34 34 ${(PAGE_W - 68).toFixed(2)} ${(PAGE_H - 68).toFixed(2)} re S`);

  // Cabeçalho institucional: logomarca (substitui barra e textos do topo)
  const logo = carregarLogoPdfRgb();
  if (logo) {
    const logoW = 290;
    const logoH = logoW * (logo.height / logo.width);
    const logoX = (PAGE_W - logoW) / 2;
    const logoY = 480;
    ops.push(`q ${logoW.toFixed(2)} 0 0 ${logoH.toFixed(2)} ${logoX.toFixed(2)} ${logoY.toFixed(2)} cm /Im1 Do Q`);
  } else {
    ops.push(`${rgb(176, 137, 74)} rg 310 526 222 2.5 re f`);
    textoCentrado(escritorioNome.toUpperCase(), 500, 12, { bold: true, cor: [125, 93, 42] });
    textoCentrado('AREA DE CLIENTES  -  CONSULTORIA', 482, 9.5, { cor: [120, 124, 132] });
  }

  // Título principal
  textoCentrado('CERTIFICADO DE CONCLUSÃO', 428, 30, { bold: true, cor: [22, 24, 29] });

  // Linha divisória central
  ops.push(`${rgb(226, 96, 63)} rg 386 410 70 2 re f`);

  // Corpo
  textoCentrado('Certificamos que', 368, 13.5, { cor: [92, 96, 106] });

  const nomeLinhas = quebrarCentralizado(membroNome, 680, 28, true, 2);
  let y = 328;
  for (const l of nomeLinhas) {
    textoCentrado(l, y, 28, { bold: true, cor: [22, 24, 29] });
    y -= 32;
  }

  textoCentrado('concluiu com êxito o treinamento', y - 4, 13.5, { cor: [92, 96, 106] });
  y -= 38;

  const cursoLinhas = quebrarCentralizado(cursoTitulo, 690, 20, true, 2);
  for (const l of cursoLinhas) {
    textoCentrado(l, y, 20, { bold: true, cor: [154, 118, 58] });
    y -= 24;
  }

  const carga = formatarCarga(cargaHorariaMin);
  const dataExt = formatarDataExtenso(emitidoEm);
  const detalhe = carga
    ? `Carga horária: ${carga}  •  Emitido em ${dataExt}`
    : `Emitido em ${dataExt}`;
  textoCentrado(detalhe, Math.max(176, y - 10), 11.5, { cor: [100, 104, 114] });

  // Assinatura
  const lineY = 122;
  ops.push(`${rgb(176, 137, 74)} RG 0.9 w 300 ${lineY} m 542 ${lineY} l S`);
  textoCentrado(assinante || escritorioNome, lineY - 18, 12, { bold: true, cor: [22, 24, 29] });
  if (cargo) {
    textoCentrado(cargo, lineY - 33, 10, { cor: [110, 114, 122] });
  }

  // Rodapé de verificação
  const codTxt = `Código de verificação: ${codigo}`;
  textoCentrado(codTxt, 62, 9.5, { bold: true, cor: [85, 88, 96] });
  if (urlValidacao) {
    textoCentrado(`Valide em: ${urlValidacao}`, 48, 8.5, { cor: [120, 124, 132] });
  }

  const stream = ops.join('\n');
  const streamBuf = Buffer.from(stream, 'latin1');

  const xobjectDict = logo ? ' /XObject << /Im1 7 0 R >>' : '';
  const objetos = [
    Buffer.from('1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n', 'latin1'),
    Buffer.from('2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n', 'latin1'),
    Buffer.from(
      `3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W.toFixed(2)} ${PAGE_H.toFixed(2)}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >>${xobjectDict} >> /Contents 6 0 R >> endobj\n`,
      'latin1',
    ),
    Buffer.from('4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >> endobj\n', 'latin1'),
    Buffer.from('5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >> endobj\n', 'latin1'),
    Buffer.concat([
      Buffer.from(`6 0 obj << /Length ${streamBuf.length} >>\nstream\n`, 'latin1'),
      streamBuf,
      Buffer.from('\nendstream\nendobj\n', 'latin1'),
    ]),
  ];
  if (logo) {
    objetos.push(
      Buffer.concat([
        Buffer.from(
          `7 0 obj << /Type /XObject /Subtype /Image /Width ${logo.width} /Height ${logo.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ${logo.flate.length} >>\nstream\n`,
          'latin1',
        ),
        logo.flate,
        Buffer.from('\nendstream\nendobj\n', 'latin1'),
      ]),
    );
  }

  const partes = [Buffer.from('%PDF-1.4\n', 'latin1')];
  let bytePos = partes[0].length;
  const offsets = [0];
  for (const obj of objetos) {
    offsets.push(bytePos);
    partes.push(obj);
    bytePos += obj.length;
  }
  const xrefPos = bytePos;
  let xref = `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objetos.length; i++) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  xref += `trailer << /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  partes.push(Buffer.from(xref, 'latin1'));

  return Buffer.concat(partes);
}
