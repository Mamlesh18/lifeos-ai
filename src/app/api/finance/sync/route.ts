import { NextResponse } from "next/server";
import { syncAll } from "@/lib/finance/sync";

export const maxDuration = 300;

// "Sync now" button (login required via proxy).
export async function POST() {
  return NextResponse.json({ results: await syncAll() });
}
