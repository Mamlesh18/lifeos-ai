import { NextResponse } from "next/server";
import { CasError, parseCasPdf } from "@/lib/finance/casPdf";
import { fin } from "@/lib/finance/db";

export const maxDuration = 60;

// POST multipart { file: CAS PDF, password? } -> parsed holdings for preview (nothing is saved).
// The statement is read in memory only; the PDF itself is never stored.
export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const password = String(form?.get("password") ?? "").trim() || undefined;
  if (!(file instanceof File)) return NextResponse.json({ error: "Choose a PDF file." }, { status: 400 });
  if (file.size > 4 * 1024 * 1024) return NextResponse.json({ error: "That PDF is over 4 MB." }, { status: 400 });
  try {
    const result = await parseCasPdf(new Uint8Array(await file.arrayBuffer()), password);
    const m = await (await fin()).meta.findOne({ _id: "investments" });
    return NextResponse.json({ ...result, previousAsOf: m?.statementAsOf ?? null });
  } catch (e) {
    if (e instanceof CasError) return NextResponse.json({ error: e.message, code: e.code }, { status: 422 });
    console.error("CAS parse failed:", (e as Error).message);
    return NextResponse.json({ error: "Could not read that statement.", code: "unreadable" }, { status: 422 });
  }
}
