import { NextResponse, type NextRequest } from "next/server";
import { currentUser } from "@/lib/server/auth";
import { sql } from "@/lib/server/db";
import { lastClosedBarStart } from "@/lib/server/alerts/engine";
import type { Interval } from "@/lib/binance";
import type { SymbolId } from "@/lib/symbols";

const UUID = /^[0-9a-f-]{36}$/i;

// Ativar / pausar um alerta.
export async function PATCH(req: NextRequest, ctx: RouteContext<"/api/alerts/[id]">) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "não autenticado" }, { status: 401 });
  const { id } = await ctx.params;
  if (!UUID.test(id)) return NextResponse.json({ error: "alerta inválido" }, { status: 400 });
  const body = (await req.json().catch(() => null)) as { active?: boolean } | null;
  if (typeof body?.active !== "boolean") return NextResponse.json({ error: "informe active" }, { status: 400 });

  const [a] = await sql<{ symbol: SymbolId; interval: Interval }[]>`
    select symbol, interval from alerts where id = ${id} and user_id = ${user.id}
  `;
  if (!a) return NextResponse.json({ error: "alerta não encontrado" }, { status: 404 });
  // Ao reativar, só candles futuros contam (não dispara por um cruzamento antigo).
  await sql`
    update alerts set active = ${body.active},
      last_bar_time = case when ${body.active} then ${lastClosedBarStart(a.symbol, a.interval)} else last_bar_time end
    where id = ${id} and user_id = ${user.id}
  `;
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: NextRequest, ctx: RouteContext<"/api/alerts/[id]">) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "não autenticado" }, { status: 401 });
  const { id } = await ctx.params;
  if (!UUID.test(id)) return NextResponse.json({ error: "alerta inválido" }, { status: 400 });
  await sql`delete from alerts where id = ${id} and user_id = ${user.id}`;
  return NextResponse.json({ ok: true });
}
