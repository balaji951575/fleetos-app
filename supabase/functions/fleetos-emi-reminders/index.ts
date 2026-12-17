import { createClient } from "npm:@supabase/supabase-js@2";

const supabaseUrl = Deno.env.get("SUPABASE_URL");
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const resendApiKey = Deno.env.get("RESEND_API_KEY");
// Reuse the existing cron secret already used by FleetOS's scheduled alert jobs.
const cronSecret = Deno.env.get("VEHICLE_ALERT_CRON_SECRET")?.trim();
const FROM_EMAIL = "FleetOS Alerts <notifications@alerts.balusolutions.in>";
const DAY_MS = 86_400_000;

if (!supabaseUrl || !serviceRoleKey) throw new Error("Supabase server configuration is missing.");
const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

function indiaToday(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}
function addDays(date: string, count: number): string {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + count);
  return value.toISOString().slice(0, 10);
}
function daysBetween(today: string, due: string): number {
  return Math.round((Date.parse(`${due}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY_MS);
}
function esc(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]!);
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  if (!cronSecret || req.headers.get("x-cron-secret")?.trim() !== cronSecret) {
    if (new URL(req.url).searchParams.get("diag") === "1") {
      return Response.json({ error: "Unauthorized", secret_configured: Boolean(cronSecret), header_present: Boolean(req.headers.get("x-cron-secret")), header_matches: Boolean(cronSecret && req.headers.get("x-cron-secret")?.trim() === cronSecret) }, { status: 401 });
    }
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!resendApiKey) return Response.json({ error: "Resend API key is missing" }, { status: 500 });

  const dryRun = new URL(req.url).searchParams.get("dry_run") === "true";
  const today = indiaToday();
  const latestUpcomingDate = addDays(today, 7);
  const { data: settings, error: settingsError } = await supabase
    .from("company_emi_notification_settings")
    .select("company_id, notification_email")
    .eq("email_enabled", true)
    .not("notification_email", "is", null);

  if (settingsError) {
    console.error("Could not load EMI notification settings", settingsError);
    return Response.json({ error: "Could not load notification settings" }, { status: 500 });
  }

  let sent = 0;
  let skipped = 0;
  let wouldSend = 0;
  const errors: string[] = [];

  for (const setting of settings ?? []) {
    const companyId = setting.company_id;
    const email = String(setting.notification_email ?? "").trim();
    if (!companyId || !email) { skipped++; continue; }

    const [companyResult, accountResult, paymentResult] = await Promise.all([
      supabase.from("companies").select("display_name,legal_name").eq("id", companyId).maybeSingle(),
      supabase.from("emi_accounts")
        .select("id,company_id,vehicle_id,lender_name,status")
        .eq("company_id", companyId).eq("status", "active"),
      // Never trust a status label as proof of payment. A non-null paid_date is authoritative.
      supabase.from("emi_payments")
        .select("id,company_id,emi_account_id,due_date,paid_date,amount")
        .eq("company_id", companyId).is("paid_date", null)
        .lte("due_date", latestUpcomingDate),
    ]);

    if (companyResult.error) { errors.push(`${companyId}: company lookup failed`); continue; }
    if (accountResult.error) { errors.push(`${companyId}: EMI account lookup failed`); continue; }
    if (paymentResult.error) { errors.push(`${companyId}: instalment lookup failed`); continue; }

    const accounts = accountResult.data ?? [];
    const accountMap = new Map(accounts.map((account) => [account.id, account]));
    const vehicleIds = [...new Set(accounts.map((account) => account.vehicle_id).filter(Boolean))];
    const vehicleMap = new Map<string, { id: string; vehicle_number: string }>();

    if (vehicleIds.length) {
      const { data: vehicles, error } = await supabase.from("vehicles")
        .select("id,vehicle_number").eq("company_id", companyId).in("id", vehicleIds);
      if (error) { errors.push(`${companyId}: vehicle lookup failed`); continue; }
      for (const vehicle of vehicles ?? []) vehicleMap.set(vehicle.id, vehicle);
    }

    const companyName = companyResult.data?.display_name || companyResult.data?.legal_name || "FleetOS customer";

    for (const payment of paymentResult.data ?? []) {
      if (payment.company_id !== companyId || payment.paid_date) continue;
      const account = accountMap.get(payment.emi_account_id);
      if (!account || account.company_id !== companyId) continue;

      const days = daysBetween(today, payment.due_date);
      if (days >= 0 && ![7, 3, 1, 0].includes(days)) continue;
      const reminderKey = days < 0 ? `overdue-${today}` : `days-${days}`;

      const { data: prior, error: logCheckError } = await supabase
        .from("emi_notification_logs").select("id")
        .eq("company_id", companyId)
        .eq("emi_payment_id", payment.id)
        .eq("due_date", payment.due_date)
        .eq("reminder_key", reminderKey)
        .maybeSingle();

      if (logCheckError) { errors.push(`${payment.id}: reminder history lookup failed`); continue; }
      if (prior) { skipped++; continue; }

      if (dryRun) { wouldSend++; continue; }

      const vehicleNumber = vehicleMap.get(account.vehicle_id)?.vehicle_number || "Vehicle";
      const status = days < 0 ? `Overdue by ${Math.abs(days)} day(s)`
        : days === 0 ? "Due today" : `Due in ${days} day(s)`;
      const subject = days < 0
        ? `OVERDUE EMI: ${vehicleNumber} - ${payment.due_date}`
        : `Upcoming EMI: ${vehicleNumber} - ${payment.due_date}`;
      const amount = Number(payment.amount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      const html = `
        <div style="font-family:Arial,sans-serif;max-width:620px;margin:auto;color:#17251e">
          <div style="background:#10251b;color:#fff;padding:22px;border-radius:10px 10px 0 0">
            <h2 style="margin:0">FLEETOS EMI REMINDER</h2><p>Vehicle loan instalment notification</p>
          </div>
          <div style="padding:24px;border:1px solid #ddd;border-radius:0 0 10px 10px">
            <p>Hello ${esc(companyName)},</p>
            <p>This is a reminder for an unpaid EMI instalment in your FleetOS workspace.</p>
            <table style="width:100%;border-collapse:collapse">
              <tr><td style="padding:9px;border-bottom:1px solid #ddd">Vehicle</td><td><b>${esc(vehicleNumber)}</b></td></tr>
              <tr><td style="padding:9px;border-bottom:1px solid #ddd">Lender</td><td>${esc(account.lender_name || "—")}</td></tr>
              <tr><td style="padding:9px;border-bottom:1px solid #ddd">Due date</td><td><b>${esc(payment.due_date)}</b></td></tr>
              <tr><td style="padding:9px;border-bottom:1px solid #ddd">Amount</td><td><b>₹${amount}</b></td></tr>
              <tr><td style="padding:9px">Status</td><td><b>${esc(status)}</b></td></tr>
            </table>
            <p>After paying, record the actual payment date in the EMI Tracker to stop further reminders.</p>
            <p style="color:#777;font-size:12px">Automated notification from FleetOS by Balu Solutions.</p>
          </div>
        </div>`;

      try {
        const response = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${resendApiKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({ from: FROM_EMAIL, to: [email], subject, html }),
        });
        const result = await response.json();
        if (!response.ok) {
          errors.push(`${payment.id}: email provider rejected the message`);
          console.error("EMI reminder email failed", { companyId, paymentId: payment.id, result });
          continue;
        }

        const { error: logError } = await supabase.from("emi_notification_logs").insert({
          company_id: companyId,
          emi_payment_id: payment.id,
          due_date: payment.due_date,
          reminder_key: reminderKey,
          sent_to: email,
        });
        if (logError) {
          errors.push(`${payment.id}: email sent but reminder history could not be saved`);
          console.error("EMI reminder log insert failed", { companyId, paymentId: payment.id, logError });
        } else {
          sent++;
        }
      } catch (error) {
        errors.push(`${payment.id}: email request failed`);
        console.error("EMI reminder request failed", { companyId, paymentId: payment.id, error });
      }
    }
  }

  return Response.json({ success: errors.length === 0, dry_run: dryRun, date: today, sent, would_send: wouldSend, skipped, errors });
});
