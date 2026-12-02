-- Executado pela imagem oficial do Postgres UMA única vez:
-- só quando o volume de dados está vazio (primeira subida).
-- Cria o banco usado pelos testes e2e, separado do banco de desenvolvimento.
CREATE DATABASE encurtador_test OWNER encurtador;