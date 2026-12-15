import { NextResponse, type NextRequest } from "next/server";
import { sql } from "@/lib/server/db";
import { verifyPassword } from "@/lib/server/auth";
import { SESSION_COOKIE, cookieOptions, createToken } from "@/lib/server/token";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as { email?: string; password?: string } | null;
  const email = body?.email?.trim().toLowerCase();
  const password = body?.password ?? "";
  if (!email || !password) return NextResponse.json({ error: "Informe e-mail e senha." }, { status: 400 });

  const [user] = await sql<{ id: string; password_hash: string }[]>`
    select id, password_hash from users where email = ${email}
  `;
  if (!user || !verifyPassword(password, user.password_hash)) {
    await sleep(600); // freia tentativas repetidas
    return NextResponse.json({ error: "E-mail ou senha incorretos." }, { status: 401 });
  }

  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, createToken(user.id), cookieOptions);
  return res;
}
