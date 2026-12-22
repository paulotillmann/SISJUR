// Logo do SisJur com leve animação ao trocar de seção.
import { useEffect, useRef } from 'react';

const AFUNDA: Keyframe[] = [
  { transform: 'scale(1)' },
  { transform: 'scale(0.95)', offset: 0.35, easing: 'cubic-bezier(.2,.7,.3,1)' },
  { transform: 'scale(1)' },
];

export function MarcaRito({ bater, className }: { bater: unknown; className?: string }) {
  const caixa = useRef<HTMLImageElement>(null);
  const primeira = useRef(true);

  useEffect(() => {
    if (primeira.current) { primeira.current = false; return; }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const c = caixa.current?.animate(AFUNDA, { duration: 400 });
    return () => { c?.cancel(); };
  }, [bater]);

  return (
    <img
      ref={caixa}
      src="/logo_SISJUR.png"
      alt="SisJur"
      className={className ? `${className} object-cover` : 'object-cover'}
      style={{ transformOrigin: '50% 50%' }}
    />
  );
}
