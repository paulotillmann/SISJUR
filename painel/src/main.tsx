import { lazy, StrictMode, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { PaginaFormularioPublico } from './pages/FormularioPublico';
import './index.css';

const AppConsultoria = lazy(() => import('./consultoria/AppConsultoria'));

if (import.meta.env.DEV) {
  import('react-grab');
}

function ehRotaConsultoria(): boolean {
  const p = window.location.pathname;
  return p === '/clientes' || p.startsWith('/clientes/');
}

function tokenFormularioDoHash(): string | null {
  const m = window.location.hash.match(/^#\/?formulario\/([A-Za-z0-9_-]+)/);
  return m ? m[1] : null;
}

function Raiz() {
  const [emConsultoria] = useState<boolean>(() => ehRotaConsultoria());
  const [tokenFormulario, setTokenFormulario] = useState<string | null>(() => tokenFormularioDoHash());

  useEffect(() => {
    if (emConsultoria) return;
    const atualizar = () => setTokenFormulario(tokenFormularioDoHash());
    window.addEventListener('hashchange', atualizar);
    window.addEventListener('popstate', atualizar);
    return () => {
      window.removeEventListener('hashchange', atualizar);
      window.removeEventListener('popstate', atualizar);
    };
  }, [emConsultoria]);

  if (emConsultoria) {
    return (
      <Suspense fallback={<div className="min-h-screen flex items-center justify-center bg-[#f5f5f3] text-sm text-neutral-500">Carregando Área de Clientes…</div>}>
        <AppConsultoria />
      </Suspense>
    );
  }
  if (tokenFormulario) {
    return <PaginaFormularioPublico token={tokenFormulario} />;
  }
  return <App />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Raiz />
  </StrictMode>,
);
