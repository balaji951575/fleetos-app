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
  const payment = payload.data?.payment ?? payload.data?.payment_details ?? {};
  const subscriptionDetails = payload.data?.subscription_details ?? payload.data?.subscription ?? {};
  const orderId = String(payload.data?.order?.order_id ?? "");
  const subscriptionId = String(payload.data?.subscription_id ?? subscriptionDetails.subscription_id ?? "");
  const cfPaymentId = String(payment.cf_payment_id ?? payload.data?.cf_payment_id ?? "");
  const paymentStatus = String(payment.payment_status ?? payload.data?.payment_status ?? "");
  const amount = Number(payment.payment_amount ?? payload.data?.payment_amount ?? payload.data?.order?.order_amount ?? NaN);
  const currency = String(payment.payment_currency ?? payload.data?.payment_currency ?? payload.data?.order?.order_currency ?? "INR");
  if (!orderId && !subscriptionId) return json({ error: "Missing order or subscription ID" }, 400);

  const supabase = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  const eventKey = cfPaymentId ? `${eventType}:${cfPaymentId}` : `${eventType}:${subscriptionId || orderId}:${timestamp}`;
  const { error: eventInsertError } = await supabase.from("cashfree_webhook_events").insert({
    event_key: eventKey, event_type: eventType, order_id: orderId || subscriptionId || null, cf_payment_id: cfPaymentId || null, payload, processing_status: "received"
  });
  if (eventInsertError?.code === "23505") return json({ received: true, duplicate: true });
  if (eventInsertError) return json({ error: "Could not record webhook event" }, 500);

  const failEvent = async (message: string, status = "failed") => {
    await supabase.from("cashfree_webhook_events").update({ processing_status: status, error_message: message, processed_at: new Date().toISOString() }).eq("event_key", eventKey);
  };

  // Cashfree recurring subscription lifecycle. All events are signature-verified above.
  if (eventType.startsWith("SUBSCRIPTION_")) {
    const subscriptionRef = subscriptionId;
    const { data: initialTxn, error: initialTxnError } = await supabase.from("subscription_payment_transactions")
      .select("id,company_id,subscription_id,plan_id,order_id,amount_paise,currency,billing_cycle")
      .eq("order_id", subscriptionRef).maybeSingle();
    if (initialTxnError || !initialTxn || !initialTxn.subscription_id) {
      await failEvent("No matching FleetOS recurring subscription");
      return json({ error: "Unknown subscription" }, 404);
    }
    const { data: subscription, error: subscriptionError } = await supabase.from("subscriptions")
      .select("id,company_id,plan_id,billing_cycle,status,cashfree_subscription_id")
      .eq("id", initialTxn.subscription_id).maybeSingle();
    if (subscriptionError || !subscription) {
      await failEvent("FleetOS subscription record not found");
      return json({ error: "Subscription record not found" }, 404);
    }
    const now = new Date().toISOString();
    if (eventType === "SUBSCRIPTION_PAYMENT_SUCCESS") {
      if (!cfPaymentId || paymentStatus.toUpperCase() !== "SUCCESS" || !Number.isFinite(amount) || currency !== "INR") {
        await failEvent("Recurring payment notification is incomplete or not successful");
        return json({ error: "Invalid subscription payment notification" }, 400);
      }
      // Verify the payment against Cashfree's server-side subscription payments API.
      const environment = (Deno.env.get("CASHFREE_ENV") || "sandbox").toLowerCase() === "production" ? "production" : "sandbox";
      const base = environment === "production" ? "https://api.cashfree.com/pg" : "https://sandbox.cashfree.com/pg";
      const verifyResponse = await fetch(base + "/subscriptions/" + encodeURIComponent(subscriptionRef) + "/payments", {
        headers: { "x-client-id": Deno.env.get("CASHFREE_CLIENT_ID") || "", "x-client-secret": secret, "x-api-version": "2025-01-01" }
      });
      if (!verifyResponse.ok) { await failEvent("Cashfree recurring payment verification API failed", "retry"); return json({ error: "Payment verification unavailable" }, 503); }
      const verifyData = await verifyResponse.json().catch(() => ({}));
      const verifiedRows = Array.isArray(verifyData) ? verifyData : Array.isArray(verifyData.items) ? verifyData.items : [];
      const verifiedPayment = verifiedRows.find((item: any) => String(item.cf_payment_id) === cfPaymentId && String(item.payment_status).toUpperCase() === "SUCCESS");
      if (!verifiedPayment || Math.round(Number(verifiedPayment.payment_amount) * 100) !== Math.round(amount * 100)) {
        await failEvent("Cashfree subscription payment API did not confirm the webhook payment");
        return json({ error: "Recurring payment verification mismatch" }, 400);
      }
      const paymentType = String(verifiedPayment.payment_type || payment.payment_type || "").toUpperCase();
      if (paymentType === "AUTH") {
        await supabase.from("subscriptions").update({ status: "active", updated_at: now }).eq("id", subscription.id);
      } else {
        const renewalOrderId = "FOSRENEWAL_" + cfPaymentId;
        const { error: renewalError } = await supabase.from("subscription_payment_transactions").upsert({
          company_id: subscription.company_id, subscription_id: subscription.id, plan_id: subscription.plan_id,
          provider: "cashfree", order_id: renewalOrderId, cf_payment_id: cfPaymentId,
          amount_paise: Math.round(amount * 100), currency: "INR",
          billing_cycle: subscription.billing_cycle || initialTxn.billing_cycle,
          payment_status: "success", paid_at: verifiedPayment.payment_time ? new Date(verifiedPayment.payment_time).toISOString() : now, updated_at: now
        }, { onConflict: "order_id" });
        if (renewalError) { await failEvent("Could not record recurring payment"); return json({ error: "Could not record renewal" }, 500); }
        const periodStart = new Date(now);
        const periodEnd = new Date(now);
        if ((subscription.billing_cycle || initialTxn.billing_cycle) === "annual") periodEnd.setFullYear(periodEnd.getFullYear() + 1);
        else periodEnd.setMonth(periodEnd.getMonth() + 1);
        await supabase.from("subscriptions").update({ status: "active", current_period_start: periodStart.toISOString(), current_period_end: periodEnd.toISOString(), updated_at: now }).eq("id", subscription.id);
      }
    } else if (eventType === "SUBSCRIPTION_PAYMENT_FAILED" || eventType === "SUBSCRIPTION_PAYMENT_CANCELLED") {
      if (cfPaymentId) {
        await supabase.from("subscription_payment_transactions").upsert({
          company_id: subscription.company_id, subscription_id: subscription.id, plan_id: subscription.plan_id,
          provider: "cashfree", order_id: "FOSRENEWAL_" + cfPaymentId, cf_payment_id: cfPaymentId,
          amount_paise: Number.isFinite(amount) ? Math.round(amount * 100) : Number(initialTxn.amount_paise),
          currency: "INR", billing_cycle: subscription.billing_cycle || initialTxn.billing_cycle,
          payment_status: "failed", updated_at: now
        }, { onConflict: "order_id" });
      }
      await supabase.from("subscriptions").update({ status: "past_due", updated_at: now }).eq("id", subscription.id);
    } else if (eventType === "SUBSCRIPTION_STATUS_CHANGED" || eventType === "SUBSCRIPTION_AUTH_STATUS") {
      const rawStatus = String(subscriptionDetails.subscription_status ?? payload.data?.subscription_status ?? payload.data?.auth_status ?? "").toUpperCase();
      const mapped = rawStatus === "ACTIVE" || rawStatus === "SUCCESS" || rawStatus === "BANK_APPROVAL_PENDING" ? "active"
        : rawStatus === "CANCELLED" || rawStatus === "CANCELED" ? "cancelled"
        : rawStatus === "COMPLETED" || rawStatus === "EXPIRED" ? "expired"
        : rawStatus === "ON_HOLD" || rawStatus === "PAUSED" || rawStatus === "FAILED" ? "past_due" : null;
      if (mapped) await supabase.from("subscriptions").update({ status: mapped, updated_at: now }).eq("id", subscription.id);
    } else {
      await failEvent("Subscription notification acknowledged without state change", "ignored");
      return json({ received: true, ignored: true });
    }
    await supabase.from("cashfree_webhook_events").update({ processing_status: "processed", processed_at: now }).eq("event_key", eventKey);
    return json({ received: true, processed: true, subscription: true });
  }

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
          html: "<div style='font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#172b21'><h2 style='color:#16855f'>Payment received successfully</h2><p>Thank you for choosing FleetOS. We have received your payment of <b>" + amountLabel + "</b> for the <b>" + (plan?.name || "selected") + "</b> plan.</p><p>Your subscription is now <b>Pending Activation</b>. Our team will verify your payment and activate your workspace within <b>1 hour</b>.</p><p>Once activated, you'll receive a separate welcome email containing your secure owner sign-in link, Owner Portal and Driver Portal links, and a step-by-step workspace setup guide.</p><p>You do not need to register or pay again.</p><p>Regards,<br><b>FleetOS Team</b><br>Balu Solutions</p></div>"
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