-- Tabelas no schema private; o assistente só enxerga o schema api, e nele só pode EXECUTAR funções.
-- As funções rodam com o dono das tabelas (SECURITY DEFINER) e decidem o acesso pelo usuário da sessão.
CREATE EXTENSION IF NOT EXISTS vector;
CREATE SCHEMA IF NOT EXISTS private;
CREATE SCHEMA IF NOT EXISTS api;

CREATE TABLE IF NOT EXISTS private.users (id text PRIMARY KEY, name text NOT NULL, role text NOT NULL, vacation_days int);
CREATE TABLE IF NOT EXISTS private.role_access (role text, access text, PRIMARY KEY (role, access));
CREATE TABLE IF NOT EXISTS private.orders (number text PRIMARY KEY, owner text REFERENCES private.users, status text NOT NULL, placed_on date NOT NULL, due_on date NOT NULL);
CREATE TABLE IF NOT EXISTS private.products (sku text PRIMARY KEY, name jsonb NOT NULL, units int NOT NULL CHECK (units >= 0));
CREATE TABLE IF NOT EXISTS private.passages (
  id text, lang text, access text NOT NULL, title text NOT NULL, body text NOT NULL,
  hash text NOT NULL, embedding vector(1024) NOT NULL, words tsvector NOT NULL, PRIMARY KEY (id, lang));
CREATE INDEX IF NOT EXISTS passages_words ON private.passages USING gin (words);
CREATE INDEX IF NOT EXISTS passages_embedding ON private.passages USING hnsw (embedding vector_cosine_ops);

CREATE OR REPLACE FUNCTION private.config(p_lang text) RETURNS regconfig LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp
AS $$ SELECT CASE p_lang WHEN 'pt' THEN 'portuguese' WHEN 'es' THEN 'spanish' ELSE 'english' END::regconfig $$;

CREATE OR REPLACE FUNCTION private.role_of(p_user text) RETURNS text LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp
AS $$ SELECT role FROM private.users WHERE id = p_user $$;

CREATE OR REPLACE FUNCTION api.search_words(p_user text, p_lang text, p_question text, p_k int)
RETURNS TABLE (id text, title text, body text, score real) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
  -- plainto_tsquery exige todas as palavras; numa pergunta inteira, basta que alguma combine.
  WITH q AS (SELECT replace(plainto_tsquery(private.config(p_lang), p_question)::text, '&', '|')::tsquery AS v)
  SELECT p.id, p.title, p.body, ts_rank_cd(p.words, q.v, 1) FROM private.passages p, q
  WHERE p.lang = p_lang AND p.words @@ q.v
    AND p.access IN (SELECT a.access FROM private.role_access a WHERE a.role = private.role_of(p_user))
  ORDER BY 4 DESC, p.id LIMIT least(p_k, 20) $$;

CREATE OR REPLACE FUNCTION api.search_meaning(p_user text, p_lang text, p_embedding vector, p_k int)
RETURNS TABLE (id text, title text, body text, score real) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT p.id, p.title, p.body, (1 - (p.embedding <=> p_embedding))::real FROM private.passages p
  WHERE p.lang = p_lang
    AND p.access IN (SELECT a.access FROM private.role_access a WHERE a.role = private.role_of(p_user))
  ORDER BY p.embedding <=> p_embedding LIMIT least(p_k, 20) $$;

CREATE OR REPLACE FUNCTION api.order_status(p_user text, p_number text)
RETURNS TABLE (number text, status text, placed_on text, due_on text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT o.number, o.status, o.placed_on::text, o.due_on::text FROM private.orders o
  WHERE o.number = p_number AND (private.role_of(p_user) = 'sales' OR (private.role_of(p_user) = 'customer' AND o.owner = p_user)) $$;

CREATE OR REPLACE FUNCTION api.product_stock(p_user text, p_sku text, p_lang text)
RETURNS TABLE (sku text, name text, units int) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT p.sku, p.name ->> p_lang, p.units FROM private.products p WHERE p.sku = p_sku AND private.role_of(p_user) = 'sales' $$;

CREATE OR REPLACE FUNCTION api.vacation_balance(p_user text)
RETURNS TABLE (days int) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT u.vacation_days FROM private.users u WHERE u.id = p_user AND u.vacation_days IS NOT NULL $$;

DO $$ BEGIN CREATE ROLE assistant LOGIN PASSWORD 'assistant-demo-only'; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
ALTER ROLE assistant SET default_transaction_read_only = on;
ALTER ROLE assistant SET statement_timeout = '3s';
-- Sem isto, qualquer papel cria tabela temporária, mesmo em transação de leitura.
DO $$ BEGIN
  EXECUTE format('REVOKE ALL ON DATABASE %I FROM PUBLIC', current_database());
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO assistant', current_database());
END $$;
REVOKE ALL ON SCHEMA private, public FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA api, private FROM PUBLIC;
GRANT USAGE ON SCHEMA api, public TO assistant;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA api TO assistant;
