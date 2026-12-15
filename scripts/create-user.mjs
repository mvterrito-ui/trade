// Cria ou atualiza um usuário (não existe cadastro público: só vocês dois).
// Uso: npm run user -- email@exemplo.com "Nome"
// A senha é pedida no terminal, sem aparecer na tela.
import { randomBytes, scryptSync } from "node:crypto";
import { createInterface } from "node:readline";
import postgres from "postgres";

const [email, name] = process.argv.slice(2);
if (!email || !name) {
  console.error('Uso: npm run user -- email@exemplo.com "Nome"');
  process.exit(1);
}

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => {
      if (s.includes(question)) rl.output.write(s);
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write("\n");
      resolve(answer);
    });
  });
}

// Senha via variável (útil em scripts) ou digitada no terminal.
const password = process.env.NEW_PASSWORD ?? (await askHidden("Senha (mín. 8 caracteres): "));
if (!password || password.length < 8) {
  console.error("Senha precisa ter pelo menos 8 caracteres.");
  process.exit(1);
}

// Mesmo formato que src/lib/server/auth.ts verifica: scrypt$salt$hash
const salt = randomBytes(16);
const hash = scryptSync(password, salt, 64);
const passwordHash = `scrypt$${salt.toString("base64url")}$${hash.toString("base64url")}`;

const sql = postgres(process.env.DATABASE_URL, { prepare: false });
const [user] = await sql`
  insert into users (email, name, password_hash)
  values (${email.trim().toLowerCase()}, ${name}, ${passwordHash})
  on conflict (email) do update set name = excluded.name, password_hash = excluded.password_hash
  returning id, email, name
`;
console.log(`Usuário pronto: ${user.name} <${user.email}>`);
await sql.end();
