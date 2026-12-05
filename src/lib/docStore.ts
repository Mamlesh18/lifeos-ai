import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";

/**
 * GET/PUT handlers for a "one document per key" collection (e.g. one per day).
 * Stored as { key, data, updatedAt }.
 *   GET  -> { items: { [key]: data } }
 *   PUT  { items: { [key]: data | null } } -> upserts; null deletes.
 */
export function docRoutes(collectionName: string, keyPattern: RegExp) {
  let indexed = false;
  async function col() {
    const conn = await connectDB();
    const c = conn.connection.db!.collection(collectionName);
    if (!indexed) {
      await c.createIndex({ key: 1 }, { unique: true });
      indexed = true;
    }
    return c;
  }

  async function GET() {
    const docs = await (await col()).find({}, { projection: { _id: 0, key: 1, data: 1 } }).toArray();
    const items: Record<string, unknown> = {};
    for (const d of docs) items[d.key] = d.data;
    return NextResponse.json({ items });
  }

  async function PUT(request: Request) {
    const body = await request.json().catch(() => null);
    const items = body?.items;
    if (!items || typeof items !== "object") {
      return NextResponse.json({ error: "Expected { items }" }, { status: 400 });
    }
    const entries = Object.entries(items);
    if (!entries.length) return NextResponse.json({ ok: true });
    if (!entries.every(([k, v]) => keyPattern.test(k) && (v === null || typeof v === "object"))) {
      return NextResponse.json({ error: "Bad data" }, { status: 400 });
    }
    await (await col()).bulkWrite(
      entries.map(([key, data]) =>
        data === null
          ? { deleteOne: { filter: { key } } }
          : {
              updateOne: {
                filter: { key },
                update: { $set: { data, updatedAt: new Date() } },
                upsert: true,
              },
            },
      ),
    );
    return NextResponse.json({ ok: true });
  }

  return { GET, PUT };
}

export const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;
