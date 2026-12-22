import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { PaginaFormularioPublico } from './pages/FormularioPublico';
import './index.css';

if (import.meta.env.DEV) {
  import('react-grab');
}

function tokenFormularioDoHash(): string | null {
  const m = window.location.hash.match(/^#\/?formulario\/([A-Za-z0-9_-]+)/);
  return m ? m[1] : null;
}

function Raiz() {
  const [tokenFormulario, setTokenFormulario] = useState<string | null>(() => tokenFormularioDoHash());

  useEffect(() => {
    const atualizar = () => setTokenFormulario(tokenFormularioDoHash());
    window.addEventListener('hashchange', atualizar);
    window.addEventListener('popstate', atualizar);
    return () => {
      window.removeEventListener('hashchange', atualizar);
      window.removeEventListener('popstate', atualizar);
    };
  }, []);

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
