import { NextResponse, type NextRequest } from "next/server";
import { currentUser } from "@/lib/server/auth";
import type postgres from "postgres";
import { sql } from "@/lib/server/db";

const SYMBOL = /^[A-Z0-9!/._-]{1,20}$/;
const MAX_BYTES = 512 * 1024;

function symbolFrom(req: NextRequest): string | null {
  const s = req.nextUrl.searchParams.get("symbol")?.toUpperCase() ?? "";
  return SYMBOL.test(s) ? s : null;
}

// Desenhos do usuário logado para um ativo.
export async function GET(req: NextRequest) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "não autenticado" }, { status: 401 });
  const symbol = symbolFrom(req);
  if (!symbol) return NextResponse.json({ error: "ativo inválido" }, { status: 400 });

  const [row] = await sql<{ data: unknown[] }[]>`
    select data from drawings where user_id = ${user.id} and symbol = ${symbol}
  `;
  return NextResponse.json(row?.data ?? []);
}

export async function PUT(req: NextRequest) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "não autenticado" }, { status: 401 });
  const symbol = symbolFrom(req);
  if (!symbol) return NextResponse.json({ error: "ativo inválido" }, { status: 400 });

  const text = await req.text();
  if (text.length > MAX_BYTES) return NextResponse.json({ error: "muitos desenhos" }, { status: 413 });
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }
  if (!Array.isArray(data)) return NextResponse.json({ error: "esperado uma lista" }, { status: 400 });

  await sql`
    insert into drawings (user_id, symbol, data, updated_at)
    values (${user.id}, ${symbol}, ${sql.json(data as postgres.JSONValue)}, now())
    on conflict (user_id, symbol) do update set data = excluded.data, updated_at = now()
  `;
  return NextResponse.json({ ok: true });
}
