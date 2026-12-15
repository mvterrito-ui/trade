import { NextResponse, type NextRequest } from "next/server";
import { currentUser } from "@/lib/server/auth";
import { candlesFor, parseRequest } from "@/lib/server/market";

// Candles de um ativo: /api/market?symbol=NQ1!&interval=1h  (tempo em segundos UTC)
export async function GET(req: NextRequest) {
  if (!(await currentUser())) return NextResponse.json({ error: "não autenticado" }, { status: 401 });
  const p = parseRequest(req.nextUrl.searchParams.get("symbol"), req.nextUrl.searchParams.get("interval"));
  if (!p) return NextResponse.json({ error: "ativo ou timeframe inválido" }, { status: 400 });
  try {
    return NextResponse.json(await candlesFor(p.symbol, p.interval));
  } catch (err) {
    console.error("market", p, err);
    return NextResponse.json({ error: "fonte de dados indisponível" }, { status: 502 });
  }
}
