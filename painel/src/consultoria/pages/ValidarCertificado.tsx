import { useEffect, useState } from 'react';
import { Award, CheckCircle2, XCircle } from 'lucide-react';
import { membrosApi, type CertificadoValidacaoPublica } from '../api-consultoria';
import { MARCA_CONSULTORIA } from '../marca';

function formatarCarga(min: number): string {
  const total = Math.max(0, Math.floor(Number(min) || 0));
  if (!total) return '';
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h > 0 && m > 0) return `${h}h ${m}min`;
  if (h > 0) return `${h} hora${h > 1 ? 's' : ''}`;
  return `${m} minuto${m > 1 ? 's' : ''}`;
}

export function PaginaValidarCertificado({ codigo }: { codigo: string }) {
  const [dados, setDados] = useState<CertificadoValidacaoPublica | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState(false);

  useEffect(() => {
    let ativo = true;
    setCarregando(true);
    setErro(false);
    membrosApi
      .validarCertificadoPublico(codigo)
      .then((res) => { if (ativo) setDados(res); })
      .catch(() => { if (ativo) setErro(true); })
      .finally(() => { if (ativo) setCarregando(false); });
    return () => { ativo = false; };
  }, [codigo]);

  return (
    <div className="min-h-screen bg-[#f5f5f3] text-[#16181d] flex flex-col items-center justify-center p-5">
      <div className="w-full max-w-[540px] bg-white rounded-[28px] p-7 sm:p-9 shadow-[0_24px_60px_-30px_rgba(0,0,0,0.2)] space-y-6 text-center">
        <img
          src={MARCA_CONSULTORIA.logo}
          alt={MARCA_CONSULTORIA.nomeCompleto}
          className="max-w-[210px] w-full h-auto mx-auto object-contain"
        />

        {carregando ? (
          <div className="py-10 text-sm text-[#8a8d94]">Verificando autenticidade…</div>
        ) : erro || !dados ? (
          <div className="space-y-3 py-4">
            <XCircle className="w-12 h-12 mx-auto text-[#e2603f]" strokeWidth={1.6} />
            <h1 className="text-[22px] font-semibold tracking-[-0.02em]">Certificado não encontrado</h1>
            <p className="text-[14px] text-[#6c727f]">
              O código <code className="font-semibold">{codigo.toUpperCase()}</code> não corresponde a nenhum certificado válido emitido por esta plataforma.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-[13px] font-semibold bg-[#3f9a62]/12 text-[#2d7a4a]">
              <CheckCircle2 className="w-4 h-4" /> Certificado autêntico
            </div>

            <div className="space-y-1.5">
              <div className="text-[13px] text-[#6c727f]">Conferido a</div>
              <h1 className="text-[26px] font-semibold tracking-[-0.03em] leading-tight">
                {dados.membro_nome}
              </h1>
            </div>

            <div className="rounded-[20px] bg-[#f5f5f3] p-5 space-y-2">
              <Award className="w-6 h-6 mx-auto text-[#b0894a]" />
              <div className="text-[16px] font-semibold text-[#16181d]">{dados.curso_titulo}</div>
              <div className="text-[13px] text-[#6c727f]">
                Emitido por <b>{dados.escritorio_nome}</b> em{' '}
                {new Date(dados.emitido_em).toLocaleDateString('pt-BR')}
                {dados.carga_horaria_min > 0 ? ` · ${formatarCarga(dados.carga_horaria_min)}` : ''}
              </div>
              {dados.assinante && (
                <div className="pt-2 text-[12.5px] text-[#6c727f]">
                  Assinatura: {dados.assinante}{dados.cargo ? ` — ${dados.cargo}` : ''}
                </div>
              )}
            </div>

            <div className="text-[12px] text-[#8a8d94]">
              Código de verificação: <code className="font-semibold text-[#16181d]">{dados.codigo}</code>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
