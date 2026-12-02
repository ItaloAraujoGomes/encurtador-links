# Encurtador de links distribuído

Um encurtador de links (do tipo bit.ly) com contagem de cliques, construído à mão, fase a fase, para estudar arquitetura de sistemas distribuídos: replicação, particionamento, cache, eventos, balanceamento de carga e observabilidade.

> **Projeto de estudo.** Tudo roda numa máquina, com Docker Compose. Os componentes não têm alta disponibilidade, a segurança é a de um ambiente de desenvolvimento, e números de carga, quando aparecem, servem para comparar variações do próprio sistema, não para anunciar capacidade. A seção "O que falta para produção" lista o que separa isto de um serviço real.

> **Em construção.** Este README descreve o projeto completo. As tags `fase-N` publicadas no repositório mostram até onde o código já chegou.

## O que este projeto demonstra

| Conceito | Onde |
| -- | -- |
| Replicação primário/réplica, leitura na réplica com *fallback* e *replication lag* | `apps/api/src/database/database-router.ts` (tag `fase-2`) |
| Consistent hashing com nós virtuais, escrito à mão e testado por propriedades | `apps/api/src/sharding/hash-ring.ts` |
| Quatro shards Postgres, *scatter-gather* e falha parcial explícita | `apps/api/src/sharding/shard-registry.ts`, `apps/api/src/links/pg-links.repository.ts` |
| Rebalanceamento online: leitura dupla e cópia só das chaves afetadas | `apps/api/src/sharding/rebalancer.ts` |
| Cache-aside com TTL e *jitter*, cache negativo e proteção contra *stampede* | `apps/api/src/cache/caching-links.repository.ts` |
| Outbox transacional por shard, relay para Kafka (Redpanda) e entrega *at-least-once* | `apps/api/src/events/` |
| CQRS: projeção idempotente e comutativa no MongoDB | `apps/api/src/stats/link-stats.ts` |
| Três instâncias sem estado atrás do Nginx, rate limit em duas camadas, encerramento gracioso | `infra/nginx/nginx.conf`, `apps/api/src/rate-limit/`, `apps/api/src/lifecycle/` |
| Interface que mostra a consistência eventual | `apps/web/src/` |
| Métricas Prometheus, painel Grafana, testes de carga com k6, CI | `apps/api/src/metrics/`, `infra/`, `load/k6/`, `.github/workflows/ci.yml` |

## Arquitetura

```
navegador ──► Nginx :3180 ── /app/  ──► frontend React (estático)
                 │  rate limit por IP
                 ├── /api/*, /:code ──► api-1 · api-2 · api-3 (NestJS, sem estado)
                 │                         │  1) Redis: cache-aside, rate limit da criação
                 │                         │  2) anel de consistent hashing → shard dono
                 │                         ▼
                 │        Postgres: shard a · b · c · d (links + outbox em cada um)
                 │                         │ relay da outbox
                 │                         ▼
                 │        Redpanda (tópico link-events) ──► projetor ──► MongoDB (estatísticas)
                 │
Prometheus ◄── métricas das instâncias (:9100)        Grafana ◄── Prometheus        k6 ──► Nginx
```

## Stack

NestJS 11 e TypeScript 5.9 sobre Node 24, driver `pg` com SQL escrito à mão (sem ORM), PostgreSQL 17, Redis 8, Redpanda 25 (compatível com Kafka) com `kafkajs`, MongoDB 8, Nginx 1.28, React 19 com Vite 8, Jest e Vitest, Prometheus 3, Grafana 12, k6 2, GitHub Actions. Todas as versões estão fixadas: imagens com tag exata, dependências com versão exata, `package-lock.json` versionado, Node pelo `.nvmrc`.

## Como rodar

Pré-requisitos: Docker com Compose v2, Node 24 (a versão do `.nvmrc`), npm 10 ou mais novo, cerca de 4 GB de memória livre para a pilha completa.

Instalar e rodar os testes:

```bash
npm ci
npm run lint
npm run build && npm test
npm run web:build && npm run web:test
docker compose --profile events up -d --wait
npm run test:e2e
```

A pilha completa, com as três instâncias, o frontend, os eventos e a observabilidade:

```bash
docker compose --profile lb --profile app --profile obs up -d --build --wait
```

| Endereço | O quê |
| -- | -- |
| http://localhost:3180/app/ | Interface (e os links curtos em http://localhost:3180/CODIGO) |
| http://localhost:3190 | Prometheus |
| http://localhost:3191 | Grafana (painel "Encurtador"; admin/admin) |

Testes de carga (com a pilha no ar):

```bash
docker compose run --rm k6 run /scripts/redirects.js
docker compose run --rm k6 run /scripts/limits.js
```

Profiles do Compose: sem profile, só os shards e o Redis; `events` acrescenta Redpanda e MongoDB; `app`, a API única, o relay e o projetor; `lb`, as três instâncias e o Nginx; `obs`, Prometheus e Grafana; `load`, o k6. Para derrubar tudo, incluindo os dados:

```bash
docker compose --profile lb --profile app --profile obs --profile events down -v
```

Desenvolvimento no host (com `docker compose --profile events up -d --wait`): `npm run dev` (API, porta 3100), `npm run events:relay`, `npm run events:project` e `npm run web:dev` (interface em http://localhost:3150/app/).

## Estrutura

```
apps/api        NestJS: links, shards, cache, eventos, estatísticas, rate limit, métricas
apps/web        React + Vite: criação, lista (lado de escrita), estatísticas (lado de leitura)
infra/          Postgres (init, pg_hba), Nginx, Prometheus, Grafana
load/k6/        roteiros de carga
.github/        CI
```

## Fases

O projeto foi construído em 11 fases, cada uma com uma tag: `fase-0` (monorepo e Postgres) até `fase-10` (medição e CI). `git checkout fase-4` mostra o código como estava com três shards; `git diff fase-5 fase-6` mostra exatamente o que o cache acrescentou.

| Tag | O que entrou |
| -- | -- |
| fase-0 | Monorepo, Docker Compose, NestJS, Postgres |
| fase-1 | Criar e resolver links, migrações, testes |
| fase-2 | Primário e réplica, roteamento de leitura |
| fase-3 | Anel de consistent hashing |
| fase-4 | Três shards |
| fase-5 | Quarto shard e rebalanceamento |
| fase-6 | Cache Redis |
| fase-7 | Outbox, Redpanda e projeção no MongoDB |
| fase-8 | Três instâncias, Nginx, rate limit, encerramento gracioso |
| fase-9 | Frontend React |
| fase-10 | Métricas, Grafana, k6, CI |

## Decisões e trade-offs

| Decisão | Por quê | O que custa |
| -- | -- | -- |
| SQL à mão com `pg`, sem ORM | Cada consulta mostra em qual nó roda; rotear entre réplica e shards fica explícito | Mais código de mapeamento; migrações próprias |
| Código curto aleatório (base62, 7 caracteres) | Sem contador global; espalha bem no anel; é a chave de shard | Colisões possíveis, tratadas com nova tentativa |
| Redirect 302, não 301 | O navegador não guarda o redirect, e todo clique passa pelo sistema | Mais carga, absorvida pelo cache |
| Leitura na réplica com *fallback* para o primário | Lê a própria escrita sem esperar a réplica | Uma consulta a mais quando a réplica está atrasada |
| Anel com nós virtuais, roteamento calculado | Toda instância chega ao mesmo dono sem consultar nada | A configuração do anel vira contrato entre instâncias |
| Leitura dupla durante o rebalanceamento | Nenhum link "some" enquanto os dados mudam de shard | 404 custa duas consultas até o fim da migração |
| Cache-aside com cache negativo e coalescência | Links são imutáveis; o cache nunca serve valor velho | Cache negativo exige cuidado ao mudar a topologia |
| Outbox por shard em vez de publicar direto | Sem escrita dupla: evento e dado na mesma transação | Um processo a mais (relay) e atraso de até 500 ms |
| Projeção idempotente por janela de ids no documento | Atômico sem *replica set* no MongoDB | Duplicatas mais antigas que a janela passariam |
| Rate limit de janela fixa no Redis, *fail open* | Simples, compartilhado entre instâncias, não derruba a criação se o Redis cair | Rajada na virada da janela; sem limite com o Redis fora |
| Métricas numa porta separada | Fora do balanceador e das rotas da API | Mais uma porta para operar |

## O que falta para produção

Alta disponibilidade de cada componente (réplica com *failover* automático em cada shard, Redis replicado, Kafka com três brokers, MongoDB em *replica set*), TLS e autenticação em tudo, segredos fora do repositório, *tracing* distribuído e logs centralizados, alertas, backups testados, migrações sem parada coordenadas com os deploys, infraestrutura como código, limpeza da outbox, proteção contra links maliciosos, testes de carga em ambiente separado.
