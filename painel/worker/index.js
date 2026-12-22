// Worker do Cloudflare para o painel do SISJUR:
// - Rotas /api/* são encaminhadas (proxy) para a API na VPS Hostinger, mantendo mesma origem para cookies HttpOnly.
// - Demais rotas são entregues pelos Static Assets (SPA) configurados em wrangler.jsonc.
export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname.startsWith('/api/')) {
      const origem = String(env.API_ORIGIN || '').replace(/\/+$/, '');
      if (!origem) {
        return new Response(
          JSON.stringify({ erro: 'API_ORIGIN não configurado no Worker do SisJur.' }),
          { status: 500, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } },
        );
      }

      const destino = `${origem}${url.pathname}${url.search}`;
      const headers = new Headers(request.headers);
      headers.delete('host');
      headers.set('x-forwarded-proto', 'https');
      headers.set('x-forwarded-host', url.host);

      const ipCliente = request.headers.get('cf-connecting-ip');
      if (ipCliente) {
        headers.set('x-forwarded-for', ipCliente);
      }
      if (env.PROXY_SECRET) {
        headers.set('x-sisjur-proxy', env.PROXY_SECRET);
      }

      const semCorpo = request.method === 'GET' || request.method === 'HEAD';
      try {
        const upstream = await fetch(destino, {
          method: request.method,
          headers,
          body: semCorpo ? undefined : request.body,
          redirect: 'manual',
        });

        const respHeaders = new Headers(upstream.headers);
        if (!respHeaders.has('cache-control')) {
          respHeaders.set('cache-control', 'no-store');
        }
        return new Response(upstream.body, {
          status: upstream.status,
          statusText: upstream.statusText,
          headers: respHeaders,
        });
      } catch {
        return new Response(
          JSON.stringify({ erro: 'Não foi possível conectar na API do SisJur.' }),
          { status: 502, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } },
        );
      }
    }

    return env.ASSETS.fetch(request);
  },
};
