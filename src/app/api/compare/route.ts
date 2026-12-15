import { NextResponse, type NextRequest } from "next/server";
import { currentUser } from "@/lib/server/auth";
import { bitstampCandles } from "@/lib/server/market/sources";
import { globalM2 } from "@/lib/server/market/m2";
import type { Interval } from "@/lib/binance";

const ALLOWED: Interval[] = ["1d", "1w", "1M"];

// Bitcoin (Bitstamp, histórico desde 2011) e M2 global sem China (mensal, US$ trilhões).
export async function GET(req: NextRequest) {
  if (!(await currentUser())) return NextResponse.json({ error: "não autenticado" }, { status: 401 });
  const interval = req.nextUrl.searchParams.get("interval") as Interval;
  if (!ALLOWED.includes(interval)) return NextResponse.json({ error: "timeframe inválido" }, { status: 400 });
  try {
    const [btc, m2] = await Promise.all([bitstampCandles(interval), globalM2()]);
    return NextResponse.json({ btc: btc.map((c) => ({ time: c.time, close: c.close })), m2 });
  } catch (err) {
    console.error("compare", err);
    return NextResponse.json({ error: "fonte de dados indisponível" }, { status: 502 });
  }
}
