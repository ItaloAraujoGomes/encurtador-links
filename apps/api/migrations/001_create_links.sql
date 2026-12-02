CREATE TABLE links (
    code        varchar(16) PRIMARY KEY,
    target_url  text        NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now()
)