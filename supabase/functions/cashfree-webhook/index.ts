import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json", "cache-control": "no-store" }
});

async function verifySignature(secret: string, timestamp: string, rawBody: string, signature: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signed = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(timestamp + rawBody)));
  let binary = ""; signed.forEach((b) => binary += String.fromCharCode(b));
  return btoa(binary) === signature;
}

Deno.serve(async (req: Request) => {
  if (req.method === "GET") return json({ service: "FleetOS Cashfree webhook", status: "ready_for_signed_events" });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const secret = Deno.env.get("CASHFREE_CLIENT_SECRET");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!secret || !supabaseUrl || !serviceKey) return json({ error: "Webhook server configuration incomplete" }, 503);

  const rawBody = await req.text();
  const timestamp = req.headers.get("x-webhook-timestamp") ?? "";
  const signature = req.headers.get("x-webhook-signature") ?? "";
  if (!timestamp || !signature || !(await verifySignature(secret, timestamp, rawBody, signature))) {
    return json({ error: "Invalid webhook signature" }, 401);
  }

  let payload: any;
  try { payload = JSON.parse(rawBody); } catch { return json({ error: "Invalid JSON" }, 400); }

  // Cashfree's dashboard "Test webhook" sends a signed connectivity probe,
  // not a real payment event. Acknowledge it after signature verification.
  if (payload.type === "WEBHOOK" && payload.data?.test_object) {
    return json({ received: true, test: true });
  }

  const eventType = String(payload.type ?? "UNKNOWN");
  const orderId = String(payload.data?.order?.order_id ?? "");
  const payment = payload.data?.payment ?? {};
  const cfPaymentId = String(payment.cf_payment_id ?? "");
  const paymentStatus = String(payment.payment_status ?? "");
  const amount = Number(payment.payment_amount ?? payload.data?.order?.order_amount ?? NaN);
  const currency = String(payment.payment_currency ?? payload.data?.order?.order_currency ?? "INR");
  if (!orderId) return json({ error: "Missing order ID" }, 400);

  const supabase = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  const eventKey = cfPaymentId ? `${eventType}:${cfPaymentId}` : `${eventType}:${orderId}:${timestamp}`;
  const { error: eventInsertError } = await supabase.from("cashfree_webhook_events").insert({
    event_key: eventKey, event_type: eventType, order_id: orderId, cf_payment_id: cfPaymentId || null, payload, processing_status: "received"
  });
  if (eventInsertError?.code === "23505") return json({ received: true, duplicate: true });
  if (eventInsertError) return json({ error: "Could not record webhook event" }, 500);

  const failEvent = async (message: string, status = "failed") => {
    await supabase.from("cashfree_webhook_events").update({ processing_status: status, error_message: message, processed_at: new Date().toISOString() }).eq("event_key", eventKey);
  };

  const { data: txn, error: txnError } = await supabase.from("subscription_payment_transactions")
    .select("id,company_id,subscription_id,plan_id,order_id,amount_paise,currency,billing_cycle,payment_status")
    .eq("order_id", orderId).maybeSingle();
  if (txnError || !txn) { await failEvent("No matching FleetOS payment order"); return json({ error: "Unknown order" }, 404); }

  if (paymentStatus === "SUCCESS") {
    if (!cfPaymentId || !Number.isFinite(amount) || Math.round(amount * 100) !== Number(txn.amount_paise) || currency !== txn.currency) {
      await failEvent("Payment amount, currency or payment ID mismatch");
      return json({ error: "Payment verification mismatch" }, 400);
    }
    const paidAt = payment.payment_time ? new Date(payment.payment_time).toISOString() : new Date().toISOString();
    const { error: updateError } = await supabase.from("subscription_payment_transactions").update({
      cf_payment_id: cfPaymentId, payment_status: "success", paid_at: paidAt, updated_at: new Date().toISOString()
    }).eq("id", txn.id).neq("payment_status", "success");
    if (updateError) { await failEvent("Could not update payment transaction"); return json({ error: "Payment update failed" }, 500); }

    if (txn.subscription_id) {
      // A successful payment is not activation. Keep the workspace locked until
      // a FleetOS Super Admin explicitly approves the onboarding request.
      const { error: subError } = await supabase.from("subscriptions").update({
        plan_id: txn.plan_id, billing_cycle: txn.billing_cycle,
        payment_provider: "cashfree", updated_at: new Date().toISOString()
      }).eq("id", txn.subscription_id);
      if (subError) { await failEvent("Payment captured but subscription could not be moved to pending activation"); return json({ error: "Subscription update failed" }, 500); }
    }

    const { data: company } = await supabase.from("companies").select("email,display_name,legal_name").eq("id", txn.company_id).maybeSingle();
    const { data: plan } = await supabase.from("plans").select("name").eq("id", txn.plan_id).maybeSingle();
    const resendKey = Deno.env.get("RESEND_API_KEY");
    if (resendKey && company?.email) {
      const amountLabel = new Intl.NumberFormat("en-IN", { style: "currency", currency: txn.currency || "INR" }).format(amount / 1);
      const emailResponse = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { "Authorization": "Bearer " + resendKey, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: "FleetOS <no-reply@alerts.balusolutions.in>",
          to: [company.email],
          subject: "FleetOS payment received — activation pending",
          html: "<div style='font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#172b21'><h2 style='color:#16855f'>Payment received successfully</h2><p>Thank you for choosing FleetOS. We have received your payment of <b>" + amountLabel + "</b> for the <b>" + (plan?.name || "selected") + "</b> plan.</p><p>Your subscription is now <b>Pending Activation</b>. Our team will verify the payment and activate your workspace shortly.</p><p>You will receive another email with a secure account setup link as soon as your workspace is activated.</p><p>Regards,<br><b>FleetOS Team</b><br>Balu Solutions</p></div>"
        })
      });
      if (!emailResponse.ok) console.error("Payment confirmation email failed", emailResponse.status, await emailResponse.text());
    } else {
      console.warn("RESEND_API_KEY missing or company email unavailable; payment email not sent.");
    }
  } else if (paymentStatus === "FAILED" || paymentStatus === "USER_DROPPED") {
    await supabase.from("subscription_payment_transactions").update({
      payment_status: paymentStatus === "FAILED" ? "failed" : "user_dropped", updated_at: new Date().toISOString()
    }).eq("id", txn.id).neq("payment_status", "success");
  } else {
    await failEvent("Event acknowledged without a terminal payment status", "ignored");
    return json({ received: true, ignored: true });
  }

  await supabase.from("cashfree_webhook_events").update({ processing_status: "processed", processed_at: new Date().toISOString() }).eq("event_key", eventKey);
  return json({ received: true, processed: true });
});