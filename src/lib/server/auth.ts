import "server-only";
import { scryptSync, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { sql } from "./db";
import { SESSION_COOKIE, verifyToken } from "./token";

export type SessionUser = { id: string; name: string; email: string };

// ---------- senha (scrypt$salt$hash, igual ao scripts/create-user.mjs) ----------

export function verifyPassword(password: string, stored: string): boolean {
  const [alg, saltB64, hashB64] = stored.split("$");
  if (alg !== "scrypt" || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, "base64url");
  const actual = scryptSync(password, Buffer.from(saltB64, "base64url"), expected.length);
  return timingSafeEqual(actual, expected);
}

/** Usuário logado (lê o cookie) ou null. Use em toda rota de API protegida. */
export async function currentUser(): Promise<SessionUser | null> {
  const uid = verifyToken((await cookies()).get(SESSION_COOKIE)?.value);
  if (!uid) return null;
  const [user] = await sql<SessionUser[]>`select id, name, email from users where id = ${uid}`;
  return user ?? null;
}
