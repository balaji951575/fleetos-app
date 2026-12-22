import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const allowedOrigin = "https://balusolutions.in";
const cors = { "Access-Control-Allow-Origin": allowedOrigin, "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const url = Deno.env.get("SUPABASE_URL");
    const anon = Deno.env.get("SUPABASE_ANON_KEY");
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const clientId = Deno.env.get("CASHFREE_CLIENT_ID");
    const clientSecret = Deno.env.get("CASHFREE_CLIENT_SECRET");
    if (!url || !anon || !service || !clientId || !clientSecret) return json({ error: "Payment service is not fully configured. Please contact FleetOS support." }, 503);

    const authHeader = req.headers.get("Authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "");
    if (!token) return json({ error: "Please sign in to continue." }, 401);
    const authClient = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: authHeader } } });
    const { data: authData, error: authError } = await authClient.auth.getUser(token);
    if (authError || !authData.user || !authData.user.email) return json({ error: "Your sign-in session is invalid. Please sign in again." }, 401);
    const body = await req.json().catch(() => ({}));
    if (body.action !== "create-order") return json({ error: "Unknown action" }, 400);

    const fullName = String(body.full_name || "").trim().slice(0, 120);
    const companyName = String(body.company_name || "").trim().slice(0, 160);
    const phone = String(body.phone || "").trim().slice(0, 24);
    const planCode = String(body.plan_code || "").toLowerCase();
    const cycle = String(body.billing_cycle || "");
    if (!fullName || !companyName || !phone || !["starter","growth","business"].includes(planCode) || !["monthly","annual"].includes(cycle)) return json({ error: "Please complete all registration fields and select a valid plan." }, 400);

    const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: existingMembership, error: existingError } = await admin.from("company_members").select("id,status").eq("user_id", authData.user.id).limit(1).maybeSingle();
    if (existingError) throw existingError;
    if (existingMembership) return json({ error: existingMembership.status === "active" ? "This login already has an active workspace. Sign in to your FleetOS dashboard." : "Your workspace registration is already being processed. Please contact FleetOS support if you need help." }, 409);

    const { data: plan, error: planError } = await admin.from("plans").select("id,code,name,monthly_price_paise,annual_price_paise,is_active").eq("code", planCode).eq("is_active", true).single();
    if (planError || !plan) return json({ error: "The selected plan is currently unavailable." }, 400);
    const amountPaise = Number(cycle === "annual" ? plan.annual_price_paise : plan.monthly_price_paise);
    if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) return json({ error: "The selected plan has no payable price configured." }, 400);

    const { error: profileError } = await admin.from("profiles").upsert({ user_id: authData.user.id, full_name: fullName, phone }, { onConflict: "user_id" });
    if (profileError) throw profileError;
    const { data: company, error: companyError } = await admin.from("companies").insert({ legal_name: companyName, display_name: companyName, email: authData.user.email, phone, status: "active" }).select("id").single();
    if (companyError || !company) throw companyError || new Error("Could not create company workspace.");
    const { data: membership, error: memberError } = await admin.from("company_members").insert({ company_id: company.id, user_id: authData.user.id, role: "company_admin", status: "invited" }).select("id").single();
    if (memberError) throw memberError;
    const { data: subscription, error: subError } = await admin.from("subscriptions").insert({ company_id: company.id, plan_id: plan.id, status: "pending", billing_cycle: cycle, payment_provider: "cashfree" }).select("id").single();
    if (subError || !subscription) throw subError || new Error("Could not create subscription request.");

    const orderId = "FOS" + Date.now().toString() + crypto.randomUUID().replaceAll("-", "").slice(0, 8).toUpperCase();
    const environment = (Deno.env.get("CASHFREE_ENV") || "sandbox").toLowerCase() === "production" ? "production" : "sandbox";
    const endpoint = environment === "production" ? "https://api.cashfree.com/pg/orders" : "https://sandbox.cashfree.com/pg/orders";
    const returnUrl = "https://balusolutions.in/signup/?payment=return&order_id=" + encodeURIComponent(orderId);
    const cashfreeResponse = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-client-id": clientId, "x-client-secret": clientSecret, "x-api-version": "2023-08-01", "x-idempotency-key": crypto.randomUUID() },
      body: JSON.stringify({
        order_id: orderId, order_amount: amountPaise / 100, order_currency: "INR",
        customer_details: { customer_id: authData.user.id, customer_name: fullName, customer_email: authData.user.email, customer_phone: phone.replace(/\D/g, "").slice(-10) },
        order_meta: { return_url: returnUrl, notify_url: url + "/functions/v1/cashfree-webhook" },
        order_note: "FleetOS " + plan.name + " " + cycle + " subscription"
      })
    });
    const cf = await cashfreeResponse.json().catch(() => ({}));
    if (!cashfreeResponse.ok || !cf.payment_session_id) {
      await admin.from("subscriptions").update({ status: "past_due", updated_at: new Date().toISOString() }).eq("id", subscription.id);
      console.error("Cashfree order creation failed", cashfreeResponse.status, cf);
      return json({ error: "Cashfree could not create the payment session. Please check your merchant API credentials and try again." }, 502);
    }

    const { error: txnError } = await admin.from("subscription_payment_transactions").insert({
      company_id: company.id, subscription_id: subscription.id, plan_id: plan.id, provider: "cashfree",
      order_id: orderId, amount_paise: amountPaise, currency: "INR", billing_cycle: cycle, payment_status: "pending"
    });
    if (txnError) throw txnError;
    await admin.from("subscriptions").update({ cashfree_order_id: orderId, updated_at: new Date().toISOString() }).eq("id", subscription.id);
    return json({ success: true, order_id: orderId, payment_session_id: cf.payment_session_id, environment });
  } catch (error) {
    console.error("fleetos-onboarding error", error);
    return json({ error: error instanceof Error ? error.message : "Unable to start FleetOS onboarding." }, 500);
  }
});