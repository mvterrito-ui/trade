import { NextResponse } from "next/server";
import { currentUser } from "@/lib/server/auth";
import { quoteFor } from "@/lib/server/market";
import { SYMBOL_IDS } from "@/lib/symbols";

// Cotações da lista de observação.
export async function GET() {
  if (!(await currentUser())) return NextResponse.json({ error: "não autenticado" }, { status: 401 });
  return NextResponse.json(await Promise.all(SYMBOL_IDS.map(quoteFor)));
}
