// Gerador de PDF em JavaScript puro (sem dependências externas) para respostas de formulários.
// Usa fontes padrão Helvetica / Helvetica-Bold com codificação WinAnsiEncoding (suporta acentos do PT-BR).

const PAGE_W = 595.28; // A4 pt
const PAGE_H = 841.89;
const MARGIN_X = 48;
const MARGIN_TOP = 54;
const MARGIN_BOTTOM = 52;
const CONTENT_W = PAGE_W - MARGIN_X * 2;

const WINANSI_MAP = new Map([
  [0x20ac, 0x80], // €
  [0x201a, 0x82],
  [0x0192, 0x83],
  [0x201e, 0x84],
  [0x2026, 0x85], // …
  [0x2020, 0x86],
  [0x2021, 0x87],
  [0x02c6, 0x88],
  [0x2030, 0x89],
  [0x0160, 0x8a],
  [0x2039, 0x8b],
  [0x0152, 0x8c],
  [0x017d, 0x8e],
  [0x2018, 0x91],
  [0x2019, 0x92],
  [0x201c, 0x93],
  [0x201d, 0x94],
  [0x2022, 0x95], // •
  [0x2013, 0x96], // –
  [0x2014, 0x97], // —
  [0x02dc, 0x98],
  [0x2122, 0x99],
  [0x0161, 0x9a],
  [0x203a, 0x9b],
  [0x0153, 0x9c],
  [0x017e, 0x9e],
  [0x0178, 0x9f],
]);

function limparTexto(str) {
  return String(str ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/\t/g, '  ')
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '');
}

function pdfEscapeWinAnsi(str) {
  const s = limparTexto(str);
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    let byte;
    if (code >= 0x20 && code <= 0x7e) {
      byte = code;
    } else if (code >= 0xa0 && code <= 0xff) {
      byte = code;
    } else if (WINANSI_MAP.has(code)) {
      byte = WINANSI_MAP.get(code);
    } else {
      // fallback: tenta remover acento ou substituir por '?'
      const norm = s[i].normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const nc = norm.charCodeAt(0);
      byte = norm && nc >= 0x20 && nc <= 0x7e ? nc : 0x3f;
    }
    if (byte === 0x28 || byte === 0x29 || byte === 0x5c) {
      out += `\\${String.fromCharCode(byte)}`;
    } else if (byte >= 0x20 && byte <= 0x7e) {
      out += String.fromCharCode(byte);
    } else {
      out += `\\${byte.toString(8).padStart(3, '0')}`;
    }
  }
  return out;
}

// Largura aproximada conservadora para Helvetica (evita cortar texto fora da margem)
function larguraAproximada(texto, tamanho, bold = false) {
  const fator = bold ? 0.56 : 0.51;
  let w = 0;
  for (const ch of texto) {
    if ('iIlj1.,:;|! '.includes(ch)) w += 0.28;
    else if ('mwMW@%'.includes(ch)) w += 0.82;
    else if (ch >= 'A' && ch <= 'Z') w += 0.66;
    else w += fator;
  }
  return w * tamanho;
}

function quebrarLinhas(texto, maxLargura, tamanho, bold = false) {
  const limpo = limparTexto(texto);
  if (!limpo) return [''];
  const saida = [];
  for (const paragrafo of limpo.split('\n')) {
    if (!paragrafo.trim()) {
      saida.push('');
      continue;
    }
    const palavras = paragrafo.split(/\s+/);
    let atual = '';
    for (const palavra of palavras) {
      const teste = atual ? `${atual} ${palavra}` : palavra;
      if (larguraAproximada(teste, tamanho, bold) <= maxLargura) {
        atual = teste;
        continue;
      }
      if (atual) saida.push(atual);
      // Palavra muito longa sem espaços
      if (larguraAproximada(palavra, tamanho, bold) > maxLargura) {
        let pedaco = '';
        for (const ch of palavra) {
          if (larguraAproximada(pedaco + ch, tamanho, bold) > maxLargura && pedaco) {
            saida.push(pedaco);
            pedaco = ch;
          } else {
            pedaco += ch;
          }
        }
        atual = pedaco;
      } else {
        atual = palavra;
      }
    }
    if (atual) saida.push(atual);
  }
  return saida.length ? saida : [''];
}

function formatarDataHoraBr(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('pt-BR', {
    timeZone: process.env.APP_TIMEZONE || 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatarResposta(item, valor) {
  if (valor === undefined || valor === null || valor === '') return '(não respondido)';
  if (item.tipo === 'booleano') {
    const pos = item.estilo === 'sim_nao' ? 'Sim' : 'Verdadeiro';
    const neg = item.estilo === 'sim_nao' ? 'Não' : 'Falso';
    if (valor === true || valor === 'true') return pos;
    if (valor === false || valor === 'false') return neg;
    return String(valor);
  }
  if (item.tipo === 'marcacao') {
    if (Array.isArray(valor)) return valor.length ? valor.map((v) => `• ${v}`).join('\n') : '(nenhuma opção marcada)';
    return String(valor);
  }
  return String(valor);
}

function montarPdf(paginas) {
  const objetos = [];
  const addObj = (corpo) => {
    objetos.push(corpo);
    return objetos.length;
  };

  const catalogId = addObj(''); // placeholder 1
  const pagesId = addObj(''); // placeholder 2
  const fontRegId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const fontBoldId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');

  const pageIds = [];
  for (const streamTexto of paginas) {
    const streamBuf = Buffer.from(streamTexto, 'ascii');
    const contentId = addObj(`<< /Length ${streamBuf.length} >>\nstream\n${streamTexto}\nendstream`);
    const pageId = addObj(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PAGE_W.toFixed(2)} ${PAGE_H.toFixed(2)}] ` +
      `/Resources << /Font << /F1 ${fontRegId} 0 R /F2 ${fontBoldId} 0 R >> >> /Contents ${contentId} 0 R >>`,
    );
    pageIds.push(pageId);
  }

  objetos[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objetos[pagesId - 1] = `<< /Type /Pages /Count ${pageIds.length} /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] >>`;

  const partes = ['%PDF-1.4\n'];
  const offsets = [0];
  let pos = Buffer.byteLength(partes[0], 'ascii');
  for (let i = 0; i < objetos.length; i++) {
    offsets.push(pos);
    const bloco = `${i + 1} 0 obj\n${objetos[i]}\nendobj\n`;
    partes.push(bloco);
    pos += Buffer.byteLength(bloco, 'ascii');
  }
  const xrefPos = pos;
  partes.push(`xref\n0 ${objetos.length + 1}\n`);
  partes.push('0000000000 65535 f \n');
  for (let i = 1; i <= objetos.length; i++) {
    partes.push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  partes.push(`trailer\n<< /Size ${objetos.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`);
  return Buffer.from(partes.join(''), 'ascii');
}

export function gerarPdfFormulario({ escritorio, envio, cliente }) {
  const paginas = [];
  let cmds = [];
  let y = PAGE_H - MARGIN_TOP;

  const novaPagina = () => {
    if (cmds.length) paginas.push(cmds.join('\n'));
    cmds = [];
    y = PAGE_H - MARGIN_TOP;
  };

  const garantirEspaco = (altura) => {
    if (y - altura < MARGIN_BOTTOM) novaPagina();
  };

  const textoCmd = (str, x, posY, tamanho, { bold = false, cinza = 0.1 } = {}) => {
    const f = bold ? 'F2' : 'F1';
    const g = cinza.toFixed(2);
    cmds.push(`BT /${f} ${tamanho} Tf ${g} g 1 0 0 1 ${x.toFixed(2)} ${posY.toFixed(2)} Tm (${pdfEscapeWinAnsi(str)}) Tj ET`);
  };

  const linhaHorizontal = (posY, cinza = 0.85, espessura = 0.7) => {
    const g = cinza.toFixed(2);
    cmds.push(`${espessura} w ${g} G ${MARGIN_X.toFixed(2)} ${posY.toFixed(2)} m ${(PAGE_W - MARGIN_X).toFixed(2)} ${posY.toFixed(2)} l S`);
  };

  const escreverBloco = (texto, { x = MARGIN_X, largura = CONTENT_W, tamanho = 10, entrelinha = 14, bold = false, cinza = 0.12 } = {}) => {
    const linhas = quebrarLinhas(texto, largura, tamanho, bold);
    for (const ln of linhas) {
      garantirEspaco(entrelinha);
      if (ln) textoCmd(ln, x, y, tamanho, { bold, cinza });
      y -= entrelinha;
    }
  };

  // Cabeçalho institucional
  textoCmd(escritorio || 'Escritório', MARGIN_X, y, 10, { bold: true, cinza: 0.4 });
  y -= 20;
  escreverBloco(envio.titulo, { tamanho: 17, entrelinha: 22, bold: true, cinza: 0.08 });
  if (envio.descricao) {
    y -= 2;
    escreverBloco(envio.descricao, { tamanho: 9.5, entrelinha: 13.5, cinza: 0.35 });
  }
  y -= 6;
  linhaHorizontal(y, 0.2, 1.1);
  y -= 16;

  // Bloco de identificação do cliente / envio
  const meta = [
    ['Cliente', cliente?.nome || '—'],
    ['Situação', envio.situacao === 'respondido' ? 'Respondido' : envio.situacao === 'cancelado' ? 'Cancelado' : 'Pendente'],
    ['Enviado em', formatarDataHoraBr(envio.enviado_em)],
    ['Respondido em', formatarDataHoraBr(envio.respondido_em)],
    ['Aceite LGPD em', formatarDataHoraBr(envio.consentiu_em)],
  ];
  for (const [rotulo, valor] of meta) {
    garantirEspaco(14);
    textoCmd(`${rotulo}:`, MARGIN_X, y, 9.5, { bold: true, cinza: 0.35 });
    textoCmd(valor, MARGIN_X + 96, y, 9.5, { cinza: 0.1 });
    y -= 14;
  }
  y -= 6;
  linhaHorizontal(y, 0.85, 0.7);
  y -= 18;

  // Itens e respostas
  const itens = Array.isArray(envio.itens_snapshot) ? envio.itens_snapshot : [];
  const respostas = envio.respostas && typeof envio.respostas === 'object' ? envio.respostas : {};
  let numeroPergunta = 0;

  for (const item of itens) {
    if (item.tipo === 'texto') {
      garantirEspaco(28);
      y -= 4;
      if (item.titulo) escreverBloco(item.titulo, { tamanho: 11, entrelinha: 15, bold: true, cinza: 0.12 });
      if (item.descricao) escreverBloco(item.descricao, { tamanho: 9.5, entrelinha: 13.5, cinza: 0.35 });
      y -= 8;
      continue;
    }

    numeroPergunta += 1;
    garantirEspaco(40);
    const rotulo = `${numeroPergunta}. ${item.titulo || 'Pergunta'}${item.obrigatorio ? ' *' : ''}`;
    escreverBloco(rotulo, { tamanho: 10.5, entrelinha: 14.5, bold: true, cinza: 0.08 });
    if (item.descricao) {
      escreverBloco(item.descricao, { x: MARGIN_X + 10, largura: CONTENT_W - 10, tamanho: 8.8, entrelinha: 12, cinza: 0.42 });
    }
    const resp = formatarResposta(item, respostas[item.id]);
    escreverBloco(resp, { x: MARGIN_X + 10, largura: CONTENT_W - 10, tamanho: 10, entrelinha: 14, cinza: 0.15 });
    y -= 8;
    linhaHorizontal(y, 0.9, 0.5);
    y -= 14;
  }

  // Nota final de ciência
  if (envio.consentiu_em) {
    garantirEspaco(28);
    y -= 4;
    escreverBloco(
      `Ciência e consentimento LGPD registrados eletronicamente em ${formatarDataHoraBr(envio.consentiu_em)}.`,
      { tamanho: 8.5, entrelinha: 12, cinza: 0.4 },
    );
  }

  if (cmds.length) paginas.push(cmds.join('\n'));

  // Adiciona rodapé numerado em todas as páginas
  const total = paginas.length;
  const geracao = formatarDataHoraBr(new Date().toISOString());
  const comRodape = paginas.map((conteudo, idx) => {
    const rodape = [
      `0.5 w 0.85 G ${MARGIN_X.toFixed(2)} 38 m ${(PAGE_W - MARGIN_X).toFixed(2)} 38 l S`,
      `BT /F1 8 Tf 0.45 g 1 0 0 1 ${MARGIN_X.toFixed(2)} 25 Tm (${pdfEscapeWinAnsi(`SisJur · Documento gerado em ${geracao}`)}) Tj ET`,
      `BT /F1 8 Tf 0.45 g 1 0 0 1 ${(PAGE_W - MARGIN_X - 60).toFixed(2)} 25 Tm (${pdfEscapeWinAnsi(`Página ${idx + 1} de ${total}`)}) Tj ET`,
    ].join('\n');
    return `${conteudo}\n${rodape}`;
  });

  return montarPdf(comRodape);
}
