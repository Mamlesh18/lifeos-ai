// Google OAuth + Gmail REST calls (server only). Read-only scope, plus send for the daily reminder.
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const GMAIL_SCOPE = "https://www.googleapis.com/auth/gmail.readonly";
export const SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send";
export const CALLBACK_PATH = "/api/finance/gmail/callback";

/** Configured OAuth clients: GOOGLE_CLIENT_ID / _SECRET, GOOGLE_CLIENT_ID_2 / _SECRET_2, ... */
export function oauthClients() {
  const out: { index: number; id: string; secret: string }[] = [];
  for (let i = 1; i <= 5; i++) {
    const sfx = i === 1 ? "" : `_${i}`;
    const id = process.env[`GOOGLE_CLIENT_ID${sfx}`];
    const secret = process.env[`GOOGLE_CLIENT_SECRET${sfx}`];
    if (id && secret) out.push({ index: i, id, secret });
  }
  return out;
}

export function oauthClient(index: number) {
  const c = oauthClients().find((x) => x.index === index);
  if (!c) throw new Error(`Google client ${index} is not configured`);
  return c;
}

// ---------- token encryption (AES-256-GCM with TOKEN_SECRET) ----------

function key() {
  const s = process.env.TOKEN_SECRET;
  if (!s) throw new Error("TOKEN_SECRET is not set");
  return createHash("sha256").update(s).digest();
}

export function encrypt(plain: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), data].map((b) => b.toString("base64url")).join(".");
}

export function decrypt(box: string) {
  const [iv, tag, data] = box.split(".").map((p) => Buffer.from(p, "base64url"));
  const d = createDecipheriv("aes-256-gcm", key(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(data), d.final()]).toString("utf8");
}

// ---------- OAuth state (signed, expires in 10 min) ----------

function sig(data: string) {
  return createHmac("sha256", key()).update(`state:${data}`).digest("base64url");
}

export function makeState(clientIndex: number) {
  const data = `${clientIndex}.${Date.now() + 10 * 60_000}.${randomBytes(8).toString("hex")}`;
  return `${data}.${sig(data)}`;
}

export function readState(state: string | null) {
  if (!state) return null;
  const i = state.lastIndexOf(".");
  const data = state.slice(0, i);
  const s = Buffer.from(state.slice(i + 1));
  const want = Buffer.from(sig(data));
  if (s.length !== want.length || !timingSafeEqual(s, want)) return null;
  const [client, exp] = data.split(".");
  if (Number(exp) < Date.now()) return null;
  return { clientIndex: Number(client) };
}

// ---------- OAuth flow ----------

/** `send` also asks to send mail (used only for the reminder email to yourself). */
export function authUrl(clientIndex: number, origin: string, send = false) {
  const c = oauthClient(clientIndex);
  const p = new URLSearchParams({
    client_id: c.id,
    redirect_uri: origin + CALLBACK_PATH,
    response_type: "code",
    scope: send ? `${GMAIL_SCOPE} ${SEND_SCOPE}` : GMAIL_SCOPE,
    include_granted_scopes: "true",
    access_type: "offline",
    prompt: "consent select_account",
    state: makeState(clientIndex),
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}

async function tokenRequest(body: Record<string, string>) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error_description || json.error || `Token request failed (${res.status})`);
  return json as { access_token: string; refresh_token?: string; expires_in: number; scope?: string };
}

export function exchangeCode(clientIndex: number, code: string, origin: string) {
  const c = oauthClient(clientIndex);
  return tokenRequest({
    grant_type: "authorization_code",
    code,
    client_id: c.id,
    client_secret: c.secret,
    redirect_uri: origin + CALLBACK_PATH,
  });
}

export async function accessToken(clientIndex: number, refreshToken: string) {
  const c = oauthClient(clientIndex);
  const t = await tokenRequest({
    grant_type: "refresh_token",
    refresh_token: refreshToken,
    client_id: c.id,
    client_secret: c.secret,
  });
  return t.access_token;
}

export async function revoke(token: string) {
  await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, { method: "POST" }).catch(() => {});
}

// ---------- Gmail ----------

/** Send an HTML email from the connected Gmail (needs SEND_SCOPE). */
export async function sendMail(token: string, to: string, subject: string, html: string) {
  const b64 = (t: string) => Buffer.from(t, "utf8").toString("base64");
  const raw = [
    `To: ${to}`,
    `Subject: =?UTF-8?B?${b64(subject)}?=`,
    "MIME-Version: 1.0",
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    b64(html).replace(/.{76}/g, "$&\r\n"),
  ].join("\r\n");
  const res = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ raw: Buffer.from(raw).toString("base64url") }),
  });
  if (!res.ok) throw new Error(`Gmail send ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

const GMAIL = "https://gmail.googleapis.com/gmail/v1/users/me";

async function gmail<T>(token: string, path: string): Promise<T> {
  const res = await fetch(GMAIL + path, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`Gmail ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

export const profile = (token: string) => gmail<{ emailAddress: string }>(token, "/profile");

export async function listMessageIds(token: string, q: string, max = 500) {
  const ids: string[] = [];
  let pageToken = "";
  do {
    const p = new URLSearchParams({ q, maxResults: "100" });
    if (pageToken) p.set("pageToken", pageToken);
    const r = await gmail<{ messages?: { id: string }[]; nextPageToken?: string }>(token, `/messages?${p}`);
    ids.push(...(r.messages ?? []).map((m) => m.id));
    pageToken = r.nextPageToken ?? "";
  } while (pageToken && ids.length < max);
  return ids.slice(0, max);
}

type Part = { mimeType?: string; body?: { data?: string }; parts?: Part[] };
type Message = {
  id: string;
  internalDate: string;
  snippet: string;
  payload: Part & { headers: { name: string; value: string }[] };
};

function collect(part: Part, out: { plain: string[]; html: string[] }) {
  const data = part.body?.data ? Buffer.from(part.body.data, "base64url").toString("utf8") : "";
  if (part.mimeType === "text/plain" && data) out.plain.push(data);
  if (part.mimeType === "text/html" && data) out.html.push(data);
  for (const p of part.parts ?? []) collect(p, out);
}

export async function getMessage(token: string, id: string) {
  const m = await gmail<Message>(token, `/messages/${id}?format=full`);
  const header = (n: string) => m.payload.headers.find((h) => h.name.toLowerCase() === n)?.value ?? "";
  const bodies = { plain: [] as string[], html: [] as string[] };
  collect(m.payload, bodies);
  return {
    id: m.id,
    from: header("from"),
    subject: header("subject"),
    received: new Date(Number(m.internalDate)),
    snippet: m.snippet,
    plain: bodies.plain.join("\n"),
    html: bodies.html.join("\n"),
  };
}
