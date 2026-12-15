// Cria/atualiza as tabelas. Uso: npm run db:setup
import { readFileSync } from "node:fs";
import postgres from "postgres";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL não definida (veja .env.local).");
  process.exit(1);
}

const sql = postgres(url, { prepare: false, onnotice: () => {} });
const schema = readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8");
await sql.unsafe(schema);
console.log("Banco pronto.");
await sql.end();
