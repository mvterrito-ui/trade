import "server-only";
import postgres from "postgres";

// Uma conexão por instância do servidor. `prepare: false` é exigido pelo
// pool de conexões do Neon (endereço com "-pooler"); funciona igual no Postgres local.
const globalForDb = globalThis as unknown as { sql?: postgres.Sql };

export const sql =
  globalForDb.sql ??
  postgres(process.env.DATABASE_URL!, {
    prepare: false,
    max: 5,
    idle_timeout: 20,
  });

if (process.env.NODE_ENV !== "production") globalForDb.sql = sql;
