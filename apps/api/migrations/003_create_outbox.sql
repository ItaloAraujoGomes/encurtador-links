-- Outbox transacional: eventos gravados na MESMA transação da mudança de estado.
-- Existe em cada shard (a migração roda em todos), porque a transação é local ao shard.
CREATE TABLE outbox (
  id            bigserial    PRIMARY KEY,
  event_id      uuid         NOT NULL UNIQUE,
  event_type    text         NOT NULL,
  link_code     text         NOT NULL,
  payload       jsonb        NOT NULL,
  occurred_at   timestamptz  NOT NULL DEFAULT now(),
  published_at  timestamptz
);

-- Só as linhas pendentes entram no índice: a busca do relay continua barata
-- mesmo com milhões de linhas já publicadas.
CREATE INDEX outbox_pending_idx ON outbox (id) WHERE published_at IS NULL;