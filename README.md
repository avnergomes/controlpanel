# Observatory · Control Panel

Painel estático (GitHub Pages) que monitora os pageviews anônimos do portfólio, do
Serra do Mar WebGIS, de sites de clientes e de três jogos (A Taberna, Pinhão & Aço e Piazada).
O Datageo Paraná (hub e dez painéis), o DGP Comando e o Água Segura foram para o servidor do IDR em 2026-12 e são
medidos lá; o C2 Paraná foi desativado. Nenhum deles aparece mais aqui. Sem cookies, sem IP, sem identificação
de visitante: só os 18 campos do snippet LGPD (`tracking-snippet-lgpd.html`).

**Produção:** https://avnergomes.github.io/controlpanel/

## Como funciona

```
sites (snippet LGPD) ──POST──▶ Edge Function `observatory` ──▶ Postgres (schema `obs`)
painel (este repo)   ──POST──▶ mesma função: login → token de sessão → getData
painel               ──GET───▶ api.github.com (público, cache local 30 min) para a view Repositórios
```

- `index.html` + `styles.css`: shell com sidebar (Visão geral, Repositórios, sites por grupo).
- `src/`: módulos ES sem bundler. `analytics.js` e `normalize.js` são puros e cobertos por testes.
- `vendor/chart.umd.min.js`: Chart.js self-hosted (só séries temporais; distribuições são barras HTML).
- `assets/world-paths.json`: mapa-múndi pré-projetado (gerado por `scripts/build_world_paths.py`).
- `supabase/`: migração do banco e Edge Function (ver "Backend").
- `scripts/import/`: importação do histórico das planilhas Google.
- `docs/PLANO-REFATORACAO.md`: diagnóstico e decisões da versão 3.

## Rodar localmente

```bash
npm install
node scripts/make-fixture.mjs      # gera tests/fixtures (dados sintéticos)
npm run dev                        # http://127.0.0.1:4173/
```

- `http://127.0.0.1:4173/?mock=1` abre o painel com as fixtures, sem login (só em localhost).
- Sem `?mock=1`, o painel usa a API de produção (`src/config.js`) e pede a senha.

## Testes

```bash
npm test          # vitest: normalização, analytics, roteador, cache, export, GitHub
npm run test:e2e  # Playwright: login, overview, site, repositórios, export, mock (API e GitHub mockados, CSP ativa)
npm run check     # os dois
```

O workflow `.github/workflows/deploy.yml` roda os testes antes de publicar e sobe apenas `dist/`
(montado por `scripts/build.mjs`, com versionamento dos assets).

## Adicionar um site ao monitoramento

1. Em `src/sites.js`, adicione o site (key, name, short, code, color, url, repo, group). A `url` define
   quais pageviews são aceitos: origem igual e caminho dentro dela.
2. `npm run fn:deploy` (a função lê a mesma lista) e depois `npm run check` e push.
3. Cole o snippet de `tracking-snippet-lgpd.html` antes de `</body>` no site.

## Backend (Supabase)

- **Banco:** `supabase/migrations/`. As tabelas ficam no schema `obs`, que a API não expõe. O acesso é
  por três funções (`obs_login`, `obs_data`, `obs_track`), executáveis só pelo `service_role`.
- **Edge Function:** `supabase/functions/observatory`. Grava a hora do servidor, aceita só os sites da
  lista e limita a 60 pageviews por minuto por site.
- **Sessão:** 1 h deslizante, 12 h no máximo. 20 senhas erradas em 10 minutos travam o login.
- **Trocar a senha:** no SQL Editor, `select obs.set_password('nova senha');` (encerra as sessões).

```bash
npm run db:push      # aplica migrações
npm run fn:deploy    # publica a função
npm run fn:health    # {"status":"ok","version":"4.0",...}
```

Teste de ponta a ponta com Docker: `npx supabase@2 start` e `node tests/integration/observatory.mjs`.

### Histórico das planilhas

A importação é repetível: site + hora + caminho identificam o pageview, e o que já existe é ignorado.

```bash
py -3.12 scripts/import/read_sheets.py PASTA_XLSX planilhas.json   # um .xlsx por site, nome = chave
node scripts/import/build_sql.mjs planilhas.json sql/              # relatório + arquivos .sql
```

O banco guarda também os sites que saíram do painel (Datageo, DGP Comando, Água Segura, C2). As abas de
cadastro, pedidos, e-mails e formulários das planilhas não foram importadas: têm dado pessoal.

## Segurança e LGPD

- CSP estrita (sem scripts inline), token de sessão só no corpo do POST e em `sessionStorage`.
- Dados anônimos; colunas potencialmente identificadoras de planilhas antigas (user agent,
  session id, resolução) não foram importadas para o banco.
- Exportação CSV neutraliza fórmulas e usa `;` + BOM (Excel pt-BR).
- A URL da API é pública (está em todos os snippets). A chave do banco só existe dentro da Edge Function.
