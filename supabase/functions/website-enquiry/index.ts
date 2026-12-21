import { createClient } from "npm:@supabase/supabase-js@2.120.1";

const allowedOrigins = new Set([
  "https://balusolutions.in",
  "https://www.balusolutions.in",
  "https://fleetos-public-website-preview.vercel.app"
]);
const corsHeaders = (origin: string) => ({
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin"
});
const json = (body: unknown, status = 200, origin = "https://balusolutions.in") =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders(origin), "Content-Type": "application/json" } });
const clean = (v: unknown, max: number) => typeof v === "string" ? v.trim().slice(0, max) : "";
const hash = async (value: string) => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map(x => x.toString(16).padStart(2, "0")).join("");
};

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin") || "";
  if (req.method === "OPTIONS") {
    if (!allowedOrigins.has(origin)) return new Response("Origin not allowed", { status: 403 });
    return new Response("ok", { headers: corsHeaders(origin) });
  }
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);
  if (!allowedOrigins.has(origin)) return json({ error: "Request origin not allowed." }, 403);

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return json({ error: "Invalid enquiry details." }, 400, origin);
  if (clean((body as Record<string, unknown>).website, 200)) return json({ ok: true }, 200, origin);

  const data = body as Record<string, unknown>;
  const name = clean(data.name, 120);
  const company = clean(data.company, 160);
  const phone = clean(data.phone, 40);
  const email = clean(data.email, 254).toLowerCase();
  const fleetSize = clean(data.fleet_size, 60);
  const plan = clean(data.plan, 60);
  const message = clean(data.message, 3000);
  if (!name || !phone) return json({ error: "Please provide your name and mobile number." }, 400, origin);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "Please enter a valid email address." }, 400, origin);

  const ip = (req.headers.get("x-forwarded-for") || req.headers.get("cf-connecting-ip") || "unknown").split(",")[0].trim();
  const ipHash = await hash(ip + (Deno.env.get("RATE_LIMIT_SALT") || "fleetos-website-enquiries"));
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) return json({ error: "Enquiry service is not configured." }, 503, origin);
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  const since = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const { count, error: rateError } = await admin.from("website_enquiry_rate_limits")
    .select("id", { count: "exact", head: true }).eq("ip_hash", ipHash).gte("created_at", since);
  if (rateError) {
    console.error("Website enquiry rate check failed", rateError);
    return json({ error: "We couldn't process your enquiry right now. Please try again." }, 503, origin);
  }
  if ((count || 0) >= 5) return json({ error: "Too many enquiries from this connection. Please try again in 15 minutes." }, 429, origin);

  const { data: enquiry, error } = await admin.from("website_enquiries").insert({
    name, company: company || null, phone, email: email || null,
    fleet_size: fleetSize || null, plan: plan || null, message: message || null,
    source: "balusolutions.in"
  }).select("id,created_at").single();
  if (error || !enquiry) {
    console.error("Website enquiry insert failed", error);
    return json({ error: "We couldn't save your enquiry right now. Please try again." }, 502, origin);
  }
  const { error: rateInsertError } = await admin.from("website_enquiry_rate_limits").insert({ ip_hash: ipHash });
  if (rateInsertError) console.error("Website enquiry rate record failed", rateInsertError);
  return json({ ok: true, id: enquiry.id }, 200, origin);
});