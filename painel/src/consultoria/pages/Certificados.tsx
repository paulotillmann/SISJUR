import { useEffect, useState } from 'react';
import { Award, Check, Copy, Download, ExternalLink } from 'lucide-react';
import { membrosApi, type CertificadoMembro } from '../api-consultoria';

function formatarCarga(min: number): string {
  const total = Math.max(0, Math.floor(Number(min) || 0));
  if (!total) return '';
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h > 0 && m > 0) return `${h}h ${m}min`;
  if (h > 0) return `${h}h`;
  return `${m}min`;
}

export function PaginaCertificados() {
  const [itens, setItens] = useState<CertificadoMembro[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [copiado, setCopiado] = useState<string | null>(null);

  useEffect(() => {
    let ativo = true;
    setCarregando(true);
    membrosApi
      .certificados()
      .then((res) => { if (ativo) setItens(res.certificados); })
      .finally(() => { if (ativo) setCarregando(false); });
    return () => { ativo = false; };
  }, []);

  async function copiarLink(codigo: string) {
    const url = `${window.location.origin}/clientes/certificado/${codigo}`;
    await navigator.clipboard.writeText(url).catch(() => {});
    setCopiado(codigo);
    setTimeout(() => setCopiado((atual) => (atual === codigo ? null : atual)), 2200);
  }

  return (
    <div className="sl-palco k-pagina max-w-[980px]">
      <header className="k-topo">
        <div>
          <h1 className="k-titulo">Certificados</h1>
        </div>
      </header>

      <section className="k-grupo">
        {carregando ? (
          <div className="k-vazio">Carregando certificados…</div>
        ) : itens.length === 0 ? (
          <div className="k-vazio py-14">
            <Award className="w-12 h-12" strokeWidth={1.3} />
            <b>Enriqueça seu currículo</b>
            <p className="max-w-md mx-auto mt-1">
              Complete todas as aulas de um treinamento com certificado para recebê-lo aqui.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {itens.map((cert) => {
              const carga = formatarCarga(cert.carga_horaria_min);
              return (
                <article
                  key={cert.id}
                  className="bg-[var(--sl-interno)] rounded-[22px] p-5 flex flex-col gap-4 border border-[var(--sl-linha)]"
                >
                  <div className="flex items-start gap-3">
                    <span
                      className="w-11 h-11 rounded-2xl grid place-items-center shrink-0"
                      style={{ background: 'color-mix(in srgb, var(--sl-ok) 15%, transparent)', color: 'var(--sl-ok)' }}
                    >
                      <Award className="w-5 h-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h2 className="text-[16.5px] font-medium leading-snug text-[var(--sl-tinta)]">
                        {cert.curso_titulo}
                      </h2>
                      <p className="mt-1 text-[12.5px] text-[var(--sl-suave)] tabular-nums">
                        Emitido em {new Date(cert.emitido_em).toLocaleDateString('pt-BR')}
                        {carga ? ` · ${carga}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-[14px] bg-[var(--k-campo)] text-[12px]">
                    <span className="text-[var(--sl-suave)]">Código:</span>
                    <code className="font-semibold k-mono text-[var(--sl-tinta)]">{cert.codigo}</code>
                  </div>

                  <div className="flex flex-wrap gap-2 mt-auto">
                    <a
                      href={membrosApi.urlPdfCertificado(cert.codigo, false)}
                      className="k-botao k-botao-escuro !h-9 flex-1 justify-center"
                    >
                      <Download className="w-3.5 h-3.5" /> Baixar PDF
                    </a>
                    <a
                      href={membrosApi.urlPdfCertificado(cert.codigo, true)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="k-botao !h-9"
                      title="Visualizar PDF"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> Ver
                    </a>
                    <button
                      type="button"
                      onClick={() => void copiarLink(cert.codigo)}
                      className="k-botao !h-9"
                      title="Copiar link público de validação"
                    >
                      {copiado === cert.codigo ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiado === cert.codigo ? 'Copiado' : 'Link'}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
