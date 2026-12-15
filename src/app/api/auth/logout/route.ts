import { NextResponse } from "next/server";
import { SESSION_COOKIE } from "@/lib/server/token";

export async function POST() {
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(SESSION_COOKIE);
  return res;
}
