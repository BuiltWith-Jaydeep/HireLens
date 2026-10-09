-- B18 (owner decision 2026-10-08): no query may run longer than 30 seconds.
-- One slow query can't hold a connection for ever; it fails with the normal
-- error instead. Set on the database itself, because Neon's pooled address
-- ignores a limit asked for by the connection (checked: it stays 0).
-- A later migration that needs longer starts with: SET LOCAL statement_timeout = 0;
DO $$
BEGIN
  EXECUTE format('ALTER DATABASE %I SET statement_timeout = %L', current_database(), '30s');
END
$$;
