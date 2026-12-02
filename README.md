# Encurtador de Links — Arquitetura Distribuída na Prática

Encurtador de links (estilo bit.ly) com analytics de cliques, em TypeScript e NestJS. É um projeto de estudo de arquitetura de software: começa com uma API e um Postgres e cresce, fase a fase, até ter os problemas de um sistema distribuído de verdade — banco replicado, dados em shards, cache, eventos assíncronos, várias instâncias atrás de um balanceador, observabilidade e teste de carga.

> **Estado atual: Fase 0 concluída** (de 11). Hoje o repositório tem o esqueleto reprodutível: monorepo npm, API NestJS com health check e Postgres no Docker Compose. O restante deste README descreve o roteiro e o destino; a tabela de fases mostra o que já existe.

## Por que um encurtador

O domínio é pequeno de propósito. Encurtar um link é uma escrita; abrir um link curto é uma leitura. A proporção é muito desigual: um link é criado uma vez e aberto milhares de vezes. É essa desigualdade que justifica réplicas de leitura, cache e analytics assíncrono. Com um domínio pequeno, a atenção vai toda para a arquitetura.

## Roteiro

Cada fase parte do código da anterior e termina com tudo funcionando. Cada peça nova só entra quando o problema que ela resolve já está visível.

| Fase | O que é construído | Conceito central | Status |
| -- | -- | -- | -- |
| 0 | Monorepo npm, Docker Compose, NestJS e um Postgres | Ambiente reprodutível, versões fixadas, injeção de dependência | ✅ |
| 1 | API de criar e resolver link, com testes unitários e e2e | Camadas, SQL explícito, migrações, código curto sem colisão | ⏳ |
| 2 | Primário + réplica com streaming replication | WAL, replication lag, ler a própria escrita | ⏳ |
| 3 | Anel de consistent hashing escrito à mão, com nós virtuais | Distribuir chaves movendo o mínimo quando o número de nós muda | ⏳ |
| 4 | 3 shards Postgres e roteador de shard na aplicação | Particionamento horizontal e o que se perde com ele | ⏳ |
| 5 | 4º shard migrando só as chaves afetadas | Rebalanceamento online, leitura dupla durante a migração | ⏳ |
| 6 | Redis na resolução do link | Cache-aside, TTL, cache stampede, invalidação | ⏳ |
| 7 | Cliques como eventos (outbox + Redpanda) projetados em MongoDB | Outbox pattern, entrega pelo menos uma vez, idempotência, CQRS | ⏳ |
| 8 | 3 instâncias da API atrás de Nginx, com rate limit | Aplicação sem estado, balanceamento, encerramento gracioso | ⏳ |
| 9 | Frontend React com painel de analytics | Consumo do modelo de leitura e consistência eventual na interface | ⏳ |
| 10 | k6, Prometheus/Grafana e CI | Medir antes de afirmar: carga, métricas, pipeline | ⏳ |

## Arquitetura de destino

Este é o desenho ao fim da fase 10, não o ponto de partida. Hoje existe uma API e um Postgres.

```
  navegador ─────────────────► React (painel de analytics)          fase 9
      │                                  │ /api/*
      │ GET /:code (redirect)            │
      ▼                                  ▼
┌──────────────────────────────────────────────────────┐
│ Nginx: balanceamento + rate limit                    │            fase 8
└──────┬─────────────────┬─────────────────┬───────────┘
       ▼                 ▼                 ▼
   api (1)           api (2)           api (3)                      NestJS sem estado
       │
       │  1) Redis (cache-aside)                                    fase 6
       │  2) roteador de shard (consistent hashing)                 fases 3 a 5
       │  3) primário (escrita) / réplica (leitura)                 fase 2
       ▼
┌──────────────────────────────────────────────────────┐
│ shard A      shard B      shard C      shard D       │            Postgres
│ (links + outbox em cada shard)                       │
└──────┬───────────────────────────────────────────────┘
       │ relay do outbox                                            fase 7
       ▼
   Redpanda (clicks) ──► consumidor ──► MongoDB (cliques por link/dia)

  Prometheus + Grafana nas métricas, k6 na carga, CI no GitHub Actions.   fase 10
```

## Stack

**Em uso hoje**

| Peça | Versão |
| -- | -- |
| Node.js | 24.22.3 |
| TypeScript | 5.9.3 |
| NestJS | 11.2.12 |
| PostgreSQL | 17.11 (driver `pg` 8.23.1, sem ORM) |
| Docker Compose | v2 |

**Planejado nas próximas fases:** Jest e supertest (1), Redis (6), Redpanda e MongoDB (7), Nginx (8), React e Vite (9), Prometheus, Grafana, k6 e GitHub Actions (10).

## Como rodar

Pré-requisitos: Docker com Compose v2, Node.js 24.11+ (abaixo de 25) e npm 10+.

```bash
npm ci                 # instala as dependências exatas do package-lock.json
docker compose up -d   # sobe o Postgres (porta 5440 no host)
npm run dev            # API em modo watch, na porta 3100
```

Confira o health check, que consulta o banco:

```bash
curl http://localhost:3100/api/health
```

```json
{
  "status": "ok",
  "database": { "status": "up", "latencyMs": 3, "version": "PostgreSQL 17.11 ..." }
}
```

Se o banco estiver fora do ar, a resposta é `503` com `"status": "error"`.

Para rodar a API também em container (imagem multi-stage, porta 3101):

```bash
docker compose --profile app up -d --build
curl http://localhost:3101/api/health
```

Para derrubar tudo: `docker compose --profile app down` (acrescente `-v` para apagar o volume do banco).

### Configuração

A API funciona sem `.env`: os valores padrão apontam para o Postgres do Compose.

| Variável | Padrão |
| -- | -- |
| `PORT` | `3100` |
| `DATABASE_URL` | `postgres://encurtador:encurtador@localhost:5440/encurtador` |

## Estrutura

```
.
├── apps/
│   └── api/                  # API NestJS (workspace @encurtador/api)
│       ├── src/
│       │   ├── config/       # leitura e validação das variáveis de ambiente
│       │   ├── database/     # pool do pg como provider global
│       │   ├── health/       # GET /api/health
│       │   ├── app.module.ts
│       │   └── main.ts
│       └── Dockerfile        # build multi-stage, roda como usuário não-root
├── docker-compose.yml        # Postgres; API atrás do profile "app"
├── .nvmrc                    # versão do Node
└── package.json              # raiz do monorepo (npm workspaces)
```

## Decisões de arquitetura

**Driver `pg` com SQL explícito, sem ORM.** Nas fases 2 e 4 a aplicação precisa decidir, a cada consulta, em qual banco ela roda: primário ou réplica, e depois qual shard. TypeORM e Prisma escondem a conexão atrás de uma abstração, e os recursos de replicação deles fariam justamente o trabalho que o projeto quer exercitar. O custo é escrever mais código (mapeamento e migrações próprias); o ganho é cada consulta mostrar onde roda e o que faz.

**Versões fixadas em tudo.** Imagens Docker com tag exata (nunca `latest`), Node em `.nvmrc` e `engines` com `engine-strict=true`, dependências com versão exata (`save-exact=true`), `package-lock.json` versionado e `npm ci` no Dockerfile. O projeto só muda quando alguém edita uma versão e commita.

**Monorepo com npm workspaces.** Uma API agora, um frontend na fase 9 e possivelmente um worker de eventos na fase 7, com um único `package-lock.json`. pnpm, Turborepo e Nx são boas ferramentas, mas acrescentam conceitos que não são o tema.

**API no host durante o desenvolvimento, containers para a infraestrutura.** O ciclo editar-testar fica rápido e depurável. A versão em container existe desde a fase 0, atrás do profile `app` e em outra porta (3101), para o Dockerfile ser exercitado desde o início.

**NestJS 11, e não 12.** O Nest 12 é distribuído só como ESM. O ecossistema de testes com Jest e ts-jest ainda assume CommonJS, e misturar essa migração no meio do estudo desviaria o foco da arquitetura.

**Planejadas para as próximas fases**

- Código curto aleatório em base62 com 7 caracteres, em vez de id sequencial: não exige contador global (que viraria gargalo com shards), não expõe o volume do serviço e se espalha de modo uniforme pelo anel de hashing.
- Redirect com `302`, e não `301`: o navegador guarda o `301` em cache e os cliques seguintes não passariam mais pela API, então não seriam contados.
- Rotas JSON em `/api/*` e redirect na raiz em `/:code`, para o link curto não ter prefixo e nunca capturar uma rota da API.
