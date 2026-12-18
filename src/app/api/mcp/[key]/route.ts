import { createHash, timingSafeEqual } from "node:crypto";
import { MEALS } from "@/lib/diet";
import { MUSCLES } from "@/lib/gym";
import * as L from "@/lib/server/lifeData";

// Remote MCP server (Streamable HTTP, stateless, JSON responses) for Claude custom connectors.
// URL: <site>/api/mcp/<MCP_SECRET>. The secret in the path is the only guard (proxy.ts lets /api/mcp/* through),
// so keep the URL private. Diet, gym and notes can be read and updated; finance is read-only.

export const maxDuration = 60;

const VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

const INSTRUCTIONS = `LifeOS is the user's personal tracker: Diet (food log vs calorie/protein goals), Gym (muscles trained + daily steps), Notes (weekly task list, weeks run Sunday–Saturday) and Finance (bank transactions and investments, read-only).
Dates are YYYY-MM-DD in India time; "today" and "yesterday" also work and are the default.
For check-ins and follow-ups start with get_daily_status: it lists what is missing today.
To log food, call search_foods first if unsure of the name; log_food uses the menu's calories/protein when the name matches exactly, otherwise pass kcal and protein per serving (estimate realistically for Indian portions).`;

type Tool = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: Record<string, unknown>;
  run: (a: Record<string, unknown>) => Promise<unknown>;
};

const date = { type: "string", description: 'YYYY-MM-DD, "today" or "yesterday" (default today, India time)' };
const read = { readOnlyHint: true, openWorldHint: false };
const write = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };
const obj = (properties: Record<string, unknown>, required: string[] = []) => ({ type: "object", properties, required, additionalProperties: false });
const str = (v: unknown) => (typeof v === "string" ? v : undefined);
const num = (v: unknown) => (typeof v === "number" ? v : undefined);

const TOOLS: Tool[] = [
  {
    name: "get_daily_status",
    description: "Everything logged for one day across diet, gym, notes and money, plus a list of what is still missing. Use for reminders and check-ins.",
    inputSchema: obj({ date }),
    annotations: { title: "Daily status", ...read },
    run: (a) => L.dailyStatus(str(a.date)),
  },
  // ----- diet -----
  {
    name: "get_diet_day",
    description: "Food entries for a day (with ids, per-entry calories/protein/carbs/fat), day totals and goals.",
    inputSchema: obj({ date }),
    annotations: { title: "Diet: day", ...read },
    run: (a) => L.dietDay(L.dayArg(a.date)),
  },
  {
    name: "get_diet_week",
    description: "Monday–Sunday diet summary: daily calories/protein, averages and days logged.",
    inputSchema: obj({ date: { ...date, description: "Any day in the week (default this week)" } }),
    annotations: { title: "Diet: week", ...read },
    run: (a) => L.dietWeek(str(a.date)),
  },
  {
    name: "search_foods",
    description: "Search the built-in food menu (South Indian tiffin, rice, biryani, curries, fruits, juices, fast food…) and the user's saved foods. Returns nutrition per serving.",
    inputSchema: obj({ query: { type: "string", description: "e.g. 'idli', 'chicken biryani', 'orange juice'" } }, ["query"]),
    annotations: { title: "Diet: search foods", ...read },
    run: (a) => L.searchFoods(String(a.query ?? "")),
  },
  {
    name: "log_food",
    description: "Add a food to the diet log. If kcal is omitted, the name must match a menu/saved food exactly (use search_foods). Nutrition values are per one serving; servings multiplies them.",
    inputSchema: obj(
      {
        date,
        meal: { type: "string", enum: [...MEALS] },
        name: { type: "string" },
        servings: { type: "number", description: "How many servings (default 1, decimals allowed)" },
        serving: { type: "string", description: "Serving description for custom foods, e.g. '1 plate'" },
        kcal: { type: "number", description: "Calories per serving (custom foods only)" },
        protein: { type: "number", description: "Protein g per serving" },
        carbs: { type: "number" },
        fat: { type: "number" },
      },
      ["meal", "name"],
    ),
    annotations: { title: "Diet: log food", ...write },
    run: (a) =>
      L.logFood({
        date: str(a.date),
        meal: a.meal as (typeof MEALS)[number],
        name: String(a.name ?? ""),
        servings: num(a.servings),
        serving: str(a.serving),
        kcal: num(a.kcal),
        protein: num(a.protein),
        carbs: num(a.carbs),
        fat: num(a.fat),
      }),
  },
  {
    name: "remove_food",
    description: "Remove one food entry from a day's log (entry id from get_diet_day).",
    inputSchema: obj({ date, entryId: { type: "string" } }, ["entryId"]),
    annotations: { title: "Diet: remove food", readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    run: (a) => L.removeFood(str(a.date), String(a.entryId ?? "")),
  },
  // ----- gym -----
  {
    name: "get_gym_week",
    description: `Monday–Sunday gym summary: muscles trained per day, how often each muscle was hit, muscles not yet trained, and steps (goal ${5000}).`,
    inputSchema: obj({ date: { ...date, description: "Any day in the week (default this week)" } }),
    annotations: { title: "Gym: week", ...read },
    run: (a) => L.gymWeek(str(a.date)),
  },
  {
    name: "log_workout",
    description: `Record muscles trained and/or steps for a day. Muscles: ${MUSCLES.join(", ")}. mode "add" (default) keeps muscles already logged; "replace" overwrites them (an empty list clears them).`,
    inputSchema: obj({
      date,
      muscles: { type: "array", items: { type: "string", enum: [...MUSCLES] } },
      mode: { type: "string", enum: ["add", "replace"] },
      steps: { type: ["integer", "null"], description: "Total steps for the day" },
      notes: { type: "string" },
    }),
    annotations: { title: "Gym: log workout", ...write },
    run: (a) =>
      L.logGym({
        date: str(a.date),
        muscles: Array.isArray(a.muscles) ? a.muscles.map(String) : undefined,
        mode: a.mode === "replace" ? "replace" : "add",
        steps: a.steps === null ? null : num(a.steps),
        notes: str(a.notes),
      }),
  },
  // ----- notes -----
  {
    name: "get_notes",
    description: "The weekly task list (Sunday–Saturday) with ids, status (done / open / moved / failed) and subtasks, plus last week's unfinished tasks. Order is priority: open tasks carry priority 1 (most important), 2, 3…",
    inputSchema: obj({ date: { ...date, description: "Any day in the week (default this week)" } }),
    annotations: { title: "Notes: week", ...read },
    run: (a) => L.notesWeek(str(a.date)),
  },
  {
    name: "add_tasks",
    description: "Add tasks to a week. One task per line; indent lines (2+ spaces) to make subtasks of the line above. With parentId, each line becomes a subtask of that task.",
    inputSchema: obj({ text: { type: "string" }, date: { ...date, description: "Any day in the target week (default this week)" }, parentId: { type: "string" } }, ["text"]),
    annotations: { title: "Notes: add tasks", ...write },
    run: (a) => L.addTasks(String(a.text ?? ""), { date: str(a.date), parentId: str(a.parentId) }),
  },
  {
    name: "update_task",
    description: "Change a task by id: mark done/undone, rename, change priority (up/down one place, or to top/bottom), move an open task to next week, or remove it.",
    inputSchema: obj(
      {
        id: { type: "string" },
        done: { type: "boolean" },
        text: { type: "string" },
        priority: { type: "string", enum: ["up", "down", "top", "bottom"] },
        moveToNextWeek: { type: "boolean" },
        remove: { type: "boolean", description: "Delete the task and its subtasks" },
      },
      ["id"],
    ),
    annotations: { title: "Notes: update task", readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    run: (a) =>
      L.updateTask(String(a.id ?? ""), {
        done: typeof a.done === "boolean" ? a.done : undefined,
        text: str(a.text),
        moveToNextWeek: a.moveToNextWeek === true,
        priority: ["up", "down", "top", "bottom"].includes(String(a.priority)) ? (a.priority as "up") : undefined,
        remove: a.remove === true,
      }),
  },
  // ----- finance (read only) -----
  {
    name: "get_spending_summary",
    description: "Money spent and received with category and merchant breakdown. period: today, week (Mon–today) or month; or give from/to dates. Card bills, self transfers and investments are not counted as spending.",
    inputSchema: obj({ period: { type: "string", enum: ["today", "week", "month"] }, from: date, to: date }),
    annotations: { title: "Finance: spending summary", ...read },
    run: (a) => L.financeSummary({ period: str(a.period), from: str(a.from), to: str(a.to) }),
  },
  {
    name: "list_transactions",
    description: "Bank and card transactions between two dates (default last 7 days), newest first. Optional category or text filter.",
    inputSchema: obj({ from: date, to: date, category: { type: "string" }, search: { type: "string" }, limit: { type: "integer", minimum: 1, maximum: 200 } }),
    annotations: { title: "Finance: transactions", ...read },
    run: (a) => L.listTransactions({ from: str(a.from), to: str(a.to), category: str(a.category), search: str(a.search), limit: num(a.limit) }),
  },
  {
    name: "get_investments",
    description: "Investment portfolio: total value, invested, gain, split by asset class and by platform, and each holding.",
    inputSchema: obj({}),
    annotations: { title: "Finance: investments", ...read },
    run: () => L.investmentsSummary(),
  },
];

// ---------- JSON-RPC ----------

type Msg = { jsonrpc: "2.0"; id?: string | number | null; method?: string; params?: Record<string, unknown> };

const ok = (id: Msg["id"], result: unknown) => ({ jsonrpc: "2.0", id, result });
const fail = (id: Msg["id"], code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

async function handle(m: Msg) {
  switch (m.method) {
    case "initialize": {
      const asked = String(m.params?.protocolVersion ?? "");
      return ok(m.id, {
        protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "lifeos", title: "LifeOS", version: "1.0.0" },
        instructions: INSTRUCTIONS,
      });
    }
    case "ping":
      return ok(m.id, {});
    case "tools/list":
      return ok(m.id, { tools: TOOLS.map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema, annotations: t.annotations })) });
    case "tools/call": {
      const tool = TOOLS.find((t) => t.name === m.params?.name);
      if (!tool) return fail(m.id, -32602, `Unknown tool: ${String(m.params?.name)}`);
      try {
        const result = await tool.run((m.params?.arguments as Record<string, unknown>) ?? {});
        return ok(m.id, { content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: Array.isArray(result) ? { results: result } : result });
      } catch (err) {
        return ok(m.id, { content: [{ type: "text", text: (err as Error).message }], isError: true });
      }
    }
    default:
      return fail(m.id, -32601, `Method not found: ${m.method}`);
  }
}

function authorized(key: string) {
  const secret = process.env.MCP_SECRET;
  if (!secret || secret.length < 16) return false;
  const h = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(h(key), h(secret));
}

type Ctx = { params: Promise<{ key: string }> };

export async function POST(request: Request, { params }: Ctx) {
  if (!authorized((await params).key)) return new Response("Not found", { status: 404 });
  const body = await request.json().catch(() => null);
  if (!body) return Response.json(fail(null, -32700, "Parse error"), { status: 400 });

  const list: Msg[] = Array.isArray(body) ? body : [body];
  const replies = [];
  for (const m of list) {
    if (m.id === undefined || m.id === null) continue; // notification: no reply
    replies.push(await handle(m));
  }
  if (!replies.length) return new Response(null, { status: 202 });
  return Response.json(Array.isArray(body) ? replies : replies[0]);
}

// No server-initiated stream and no sessions.
export async function GET(_request: Request, { params }: Ctx) {
  if (!authorized((await params).key)) return new Response("Not found", { status: 404 });
  return new Response("Method not allowed", { status: 405, headers: { Allow: "POST" } });
}

export const DELETE = GET;
