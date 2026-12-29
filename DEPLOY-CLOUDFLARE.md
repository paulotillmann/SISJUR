
# Deploy do SISJUR no Cloudflare

Este guia reúne o passo a passo para publicar o **SISJUR** usando o Cloudflare, respeitando a arquitetura atual do projeto (`painel/`, `landing/` e `api/`).

---

## Visão geral da arquitetura

| Parte | O que é | Como publicar no Cloudflare |
|---|---|---|
| `painel/` | SPA React 19 + Vite + Tailwind v4 (`dist/`) | **Cloudflare Workers Static Assets** ou **Cloudflare Pages** (pronto com `wrangler.jsonc`, `_headers` e `_redirects`) |
| `landing/` | Site institucional estático | **Cloudflare Workers Static Assets** ou **Cloudflare Pages** (pronto com `wrangler.jsonc` e `_headers`) |
| `api/` | Servidor Node.js 24+ com PostgreSQL (RLS), monitor DataJud em background, arquivos locais (`.documentos-privados`, `.whatsapp-sessoes`) e Baileys (WebSocket QR) | **VPS Linux atrás do proxy do Cloudflare** ou **servidor/PC do escritório com Cloudflare Tunnel (`cloudflared`)** — veja [`INSTALAR.md`](./INSTALAR.md) |

> **Importante:** a `api/` **não** roda diretamente como Worker stateless porque mantém conexões PostgreSQL (`pg` + `DB_PAPEL` com RLS), tarefas periódicas em memória, armazenamento em disco e conexão persistente do WhatsApp (QR). O padrão recomendado pelo próprio repositório é servir `painel/` e `api/` sob a **mesma origem** (cookie `HttpOnly` sem problemas de CORS).

---

## 1. Pacotes e arquivos já preparados

- `painel/package.json`: `wrangler` instalado em `devDependencies` + scripts `cf:dev`, `cf:deploy` e `cf:pages:deploy`.
- `painel/wrangler.jsonc`: configuração do Wrangler para assets estáticos de SPA (`directory: "./dist"`, `not_found_handling: "single-page-application"`).
- `painel/public/_headers`: cabeçalhos de segurança (`HSTS`, `nosniff`, `DENY`, `no-referrer`, `Permissions-Policy`, `COOP`) e cache longo para `/assets/*` e `/fontes/*`.
  *(O fallback SPA já é tratado por `not_found_handling: "single-page-application"` no `wrangler.jsonc` — não use `/* /index.html 200` em `_redirects` no Workers Static Assets, pois causa erro de loop infinito `[code: 100324]`.)*
- `landing/wrangler.jsonc` e `landing/_headers`: configuração estática para a landing page.
- `.gitignore`: inclui `.wrangler/` e `.dev.vars*` (além de `.env`, `node_modules/`, `dist/`, `.whatsapp-sessoes/`, `.documentos-privados/` e `backups/`).

---

## 2. Publicar o `painel/` via Cloudflare (CLI)

1. Entre na pasta `painel/` e instale as dependências exatas (em uma máquina nova):
   ```sh
   cd painel
   npm ci
   ```
2. Autentique no Cloudflare (uma única vez):
   ```sh
   npx wrangler login
   ```
3. Teste o pacote estático localmente com Wrangler:
   ```sh
   npm run cf:dev
   ```
4. Publique:
   - **Workers Static Assets (recomendado pelo Wrangler v4):**
     ```sh
     npm run cf:deploy
     ```
   - **Cloudflare Pages (upload direto):**
     ```sh
     npm run cf:pages:deploy
     ```

---

## 3. Publicar `painel/` direto do GitHub (CI automático no Cloudflare)

No painel do Cloudflare (**Workers & Pages › Create › Connect to Git**):

- **Repositório:** `https://github.com/paulotillmann/SISJUR`
- **Branch de produção:** `main`
- **Root directory:** `painel`
- **Build command:** `npm run build`
- **Build output directory:** `dist`
- **Variável de ambiente de build:** `NODE_VERSION` = `24`

Para publicar a `landing/` em outro projeto estático:

- **Root directory:** `landing`
- **Build command:** *(em branco)*
- **Build output directory:** `.`

---

## 4. Publicar a `api/` atrás do Cloudflare (obrigatório para `/api/*`)

O painel consome caminhos relativos (`/api/...`). Para que login, cookies `HttpOnly` e formulários públicos funcionem em produção:

1. **Opção A — VPS Linux atrás do Cloudflare (nuvem laranja)** ou **Opção B — Cloudflare Tunnel (`cloudflared`)** seguindo o [`INSTALAR.md`](./INSTALAR.md).
2. Configure o arquivo `api/.env` **somente no servidor** (nunca no Git):
   ```ini
   NODE_ENV=production
   DATABASE_URL=postgres://rito_dono:SENHA@127.0.0.1:5432/sisjur
   DB_PAPEL=rito_app
   PORT=3000
   HOST=127.0.0.1
   TRUST_PROXY=2
   COOKIE_SECURE=1
   RITO_URL_PUBLICA=https://painel.seuescritorio.com.br
   RITO_CHAVE_SEGREDOS=GERAR_COM_CRYPTO_RANDOMBYTES_32_BASE64
   RITO_CHAVE_BACKUP=GERAR_COM_CRYPTO_RANDOMBYTES_32_BASE64
   ```
   Se `painel/` e `api/` ficarem em domínios diferentes, defina também `CORS_ORIGENS=https://painel.seuescritorio.com.br` (o ideal é mantê-los na mesma origem roteando `/api/*` para a API via Caddy ou Cloudflare Tunnel).
3. Gere chaves seguras no servidor:
   ```sh
   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
   ```
4. Aplique as migrações e suba a API (o `npm start` também executa migrações pendentes):
   ```sh
   cd api
   npm ci
   npm start
   ```

---

## 5. Checklist de segurança no painel do Cloudflare

Conforme verificado em [`AUDITORIA.md`](./AUDITORIA.md):

- **SSL/TLS › Edge Certificates:**
  - Ligue **Sempre usar HTTPS** (*Always Use HTTPS*).
  - Defina **TLS mínimo 1.2**.
  - Em VPS com Caddy, use modo SSL/TLS **Completo (estrito)** (*Full (strict)*).
- **Segurança › WAF › Regras gerenciadas:** mantenha as regras gerenciadas gratuitas ativas.
- **IP real:** com Cloudflare na frente do Caddy/Tunnel, mantenha `TRUST_PROXY=2` na `api/` (sem isso, todos os usuários compartilham o IP do proxy e podem travar o login).
- **Firewall da VPS:** libere a porta `443` somente para os IPs oficiais do Cloudflare (ou use Cloudflare Tunnel sem abrir portas no roteador).
