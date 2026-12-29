export function formatarDuracaoCurta(seg: number): string {
  const s = Math.max(0, Math.floor(Number(seg) || 0));
  if (!s) return '';
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  return `${m}:${String(r).padStart(2, '0')}`;
}

export function formatarDuracaoTotal(seg: number): string {
  const s = Math.max(0, Math.floor(Number(seg) || 0));
  if (!s) return '0m';
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0) return `${h}h`;
  return `${Math.max(1, m)}m`;
}

export function formatarBytes(bytes: number): string {
  const b = Math.max(0, Number(bytes) || 0);
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1).replace('.', ',')} KB`;
  return `${(b / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

export function lerArquivoBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Não foi possível ler o arquivo.'));
    reader.readAsDataURL(file);
  });
}

export function mmssParaSegundos(valor: string): number {
  const limpo = String(valor || '').trim();
  if (!limpo) return 0;
  if (/^\d+$/.test(limpo)) return Math.max(0, Number(limpo));
  const partes = limpo.split(':').map((p) => Number(p));
  if (partes.some((n) => !Number.isFinite(n) || n < 0)) return 0;
  if (partes.length === 2) return partes[0] * 60 + partes[1];
  if (partes.length === 3) return partes[0] * 3600 + partes[1] * 60 + partes[2];
  return 0;
}

export function segundosParaMmss(seg: number): string {
  const s = Math.max(0, Math.floor(Number(seg) || 0));
  if (!s) return '';
  return formatarDuracaoCurta(s);
}
