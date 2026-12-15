import { NextResponse } from "next/server";
import { currentUser } from "@/lib/server/auth";

export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "não autenticado" }, { status: 401 });
  return NextResponse.json({ name: user.name, email: user.email });
}
