// Imports the desktop Weekly Notes file into MongoDB.
// Usage: node --env-file=.env scripts/import-notes.ts [path-to-notes.json]
// Default path: %APPDATA%\WeeklyNotes\notes.json. Weeks already in MongoDB are replaced.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import mongoose from "mongoose";
import { countNodes, normalizeWeeks, type Weeks } from "../src/lib/notes.ts";

const file = process.argv[2] ?? join(process.env.APPDATA ?? "", "WeeklyNotes", "notes.json");
const data = JSON.parse(readFileSync(file, "utf8")) as { weeks: Weeks };
const weeks = normalizeWeeks(data.weeks);

await mongoose.connect(process.env.MONGODB_URL!, { dbName: "lifeos" });
const col = mongoose.connection.db!.collection("note_weeks");
await col.createIndex({ week: 1 }, { unique: true });

for (const [week, tasks] of Object.entries(weeks)) {
  if (!tasks.length) continue;
  await col.updateOne({ week }, { $set: { tasks, updatedAt: new Date() } }, { upsert: true });
  const c = countNodes(tasks);
  console.log(`${week}: ${tasks.length} tasks, ${c.total} incl. subtasks`);
}
console.log(`Imported from ${file}`);
await mongoose.disconnect();
