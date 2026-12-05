import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";

// One document per week: { week: "YYYY-MM-DD" (the Sunday), tasks: TaskNode[], updatedAt }.
const COLLECTION = "note_weeks";
const WEEK_KEY = /^\d{4}-\d{2}-\d{2}$/;

async function collection() {
  const conn = await connectDB();
  return conn.connection.db!.collection(COLLECTION);
}

export async function GET() {
  const col = await collection();
  const docs = await col.find({}, { projection: { _id: 0, week: 1, tasks: 1 } }).toArray();
  const weeks: Record<string, unknown[]> = {};
  for (const d of docs) weeks[d.week] = d.tasks;
  return NextResponse.json({ weeks });
}

/** Body: { weeks: { [week]: TaskNode[] } } – replaces those weeks; an empty list deletes the week. */
export async function PUT(request: Request) {
  const body = await request.json().catch(() => null);
  const weeks = body?.weeks;
  if (!weeks || typeof weeks !== "object") {
    return NextResponse.json({ error: "Expected { weeks }" }, { status: 400 });
  }
  const entries = Object.entries(weeks);
  if (!entries.every(([k, v]) => WEEK_KEY.test(k) && Array.isArray(v))) {
    return NextResponse.json({ error: "Bad week data" }, { status: 400 });
  }
  const col = await collection();
  await col.bulkWrite(
    entries.map(([week, tasks]) =>
      (tasks as unknown[]).length
        ? {
            updateOne: {
              filter: { week },
              update: { $set: { tasks, updatedAt: new Date() } },
              upsert: true,
            },
          }
        : { deleteOne: { filter: { week } } },
    ),
  );
  return NextResponse.json({ ok: true });
}
