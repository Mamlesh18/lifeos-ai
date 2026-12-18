// One fixed public address for OAuth redirects and links in emails.
// Google and Upstox only accept the exact redirect URL registered in their consoles, so a request
// arriving on a preview or deployment URL (e.g. lifeos-ai-abc123.vercel.app) must still use this.
//   APP_URL                         explicit override, e.g. https://lifeos-ai-roan.vercel.app
//   VERCEL_PROJECT_PRODUCTION_URL   set by Vercel on every deployment (production domain, no scheme)
export function appOrigin(request?: { nextUrl: { origin: string } }) {
  const explicit = process.env.APP_URL?.replace(/\/+$/, "");
  if (explicit) return explicit;
  const prod = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (prod && process.env.VERCEL_ENV) return `https://${prod}`;
  return request?.nextUrl.origin ?? "http://localhost:3000";
}
