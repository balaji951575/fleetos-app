import { createClient } from "npm:@supabase/supabase-js@2";

const supabaseUrl = Deno.env.get("SUPABASE_URL");
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const resendApiKey = Deno.env.get("RESEND_API_KEY");
const cronSecret = Deno.env.get("VEHICLE_ALERT_CRON_SECRET")?.trim();
const FROM_EMAIL = "FleetOS Alerts <notifications@alerts.balusolutions.in>";
const DAY_MS = 86_400_000;

if (!supabaseUrl || !serviceRoleKey) throw new Error("Supabase server configuration is missing.");
const supabase = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });

function indiaToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
function daysBetween(today: string, due: string): number {
  return Math.round((Date.parse(`${due}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY_MS);
}
function esc(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[c]!);
}
function reminderKey(days: number, today: string): string {
  if (days < 0) return `overdue-week-${Math.floor(Math.abs(days) / 7)}`;
  return `days-${days}`;
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  if (!cronSecret || req.headers.get("x-cron-secret")?.trim() !== cronSecret) return Response.json({ error: "Unauthorized" }, { status: 401 });
  if (!resendApiKey) return Response.json({ error: "Resend API key is missing" }, { status: 500 });

  const today = indiaToday();
  const { data: settings, error: settingsError } = await supabase
    .from("company_emi_notification_settings")
    .select("company_id,notification_email")
    .eq("vehicle_email_enabled", true)
    .not("notification_email", "is", null);
  if (settingsError) return Response.json({ error: "Could not load vehicle alert settings" }, { status: 500 });

  let sent = 0, skipped = 0;
  const errors: string[] = [];
  const reminderDays = [30, 14, 7, 3, 1, 0];

  for (const setting of settings ?? []) {
    const companyId = setting.company_id;
    const email = String(setting.notification_email ?? "").trim();
    if (!companyId || !email) { skipped++; continue; }

    const [companyResult, vehicleResult, driverResult] = await Promise.all([
      supabase.from("companies").select("display_name,legal_name").eq("id", companyId).maybeSingle(),
      supabase.from("vehicles").select("id,company_id,vehicle_number,insurance_expiry,fitness_expiry,permit_expiry,puc_expiry,road_tax_expiry,national_permit_expiry").eq("company_id", companyId),
      supabase.from("drivers").select("id,company_id,full_name,licence_expiry").eq("company_id", companyId),
    ]);
    if (companyResult.error || vehicleResult.error || driverResult.error) {
      errors.push(`${companyId}: unable to load workspace alert records`);
      continue;
    }

    const companyName = companyResult.data?.display_name || companyResult.data?.legal_name || "FleetOS customer";
    const records: Array<{id:string;label:string;asset:string;expiry:string}> = [];
    for (const vehicle of vehicleResult.data ?? []) {
      if (vehicle.company_id !== companyId) continue;
      const docs: Array<[string,string|null]> = [
        ["Insurance",vehicle.insurance_expiry],["Fitness certificate",vehicle.fitness_expiry],
        ["Permit",vehicle.permit_expiry],["PUC",vehicle.puc_expiry],
        ["Road tax",vehicle.road_tax_expiry],["National permit",vehicle.national_permit_expiry],
      ];
      for (const [label,expiry] of docs) if (expiry) records.push({id:vehicle.id,label,asset:vehicle.vehicle_number,expiry});
    }
    for (const driver of driverResult.data ?? []) {
      if (driver.company_id === companyId && driver.licence_expiry) records.push({id:driver.id,label:"Driving licence",asset:driver.full_name,expiry:driver.licence_expiry});
    }

    for (const record of records) {
      const days = daysBetween(today,record.expiry);
      if (days > 30 || (days >= 0 && !reminderDays.includes(days))) continue;
      const key = reminderKey(days,today);
      const {data:prior,error:logCheckError}=await supabase.from("vehicle_expiry_notification_logs")
        .select("id").eq("company_id",companyId).eq("vehicle_id",record.id)
        .eq("document_type",record.label).eq("expiry_date",record.expiry).eq("reminder_key",key).maybeSingle();
      if (logCheckError) { errors.push(`${record.asset}: unable to check reminder history`); continue; }
      if (prior) { skipped++; continue; }

      const status = days < 0 ? `Expired ${Math.abs(days)} day(s) ago` : days === 0 ? "Expires today" : `Expires in ${days} day(s)`;
      const subject = days < 0 ? `EXPIRED ${record.label}: ${record.asset}` : `Upcoming ${record.label} expiry: ${record.asset}`;
      const html = `<div style="font-family:Arial,sans-serif;max-width:620px;margin:auto;color:#17251e">
        <div style="background:#10251b;color:#fff;padding:22px;border-radius:10px 10px 0 0"><h2 style="margin:0">FLEETOS VEHICLE ALERT</h2><p>Vehicle and driver document expiry notification</p></div>
        <div style="padding:24px;border:1px solid #ddd;border-radius:0 0 10px 10px">
          <p>Hello ${esc(companyName)},</p><p>A document in your FleetOS workspace needs attention.</p>
          <table style="width:100%;border-collapse:collapse">
            <tr><td style="padding:9px;border-bottom:1px solid #ddd">Vehicle / Driver</td><td><b>${esc(record.asset)}</b></td></tr>
            <tr><td style="padding:9px;border-bottom:1px solid #ddd">Document</td><td>${esc(record.label)}</td></tr>
            <tr><td style="padding:9px;border-bottom:1px solid #ddd">Expiry date</td><td><b>${esc(record.expiry)}</b></td></tr>
            <tr><td style="padding:9px">Status</td><td><b>${esc(status)}</b></td></tr>
          </table><p>Please renew or update the document in FleetOS.</p>
          <p style="color:#777;font-size:12px">Automated notification from FleetOS by Balu Solutions.</p>
        </div></div>`;

      try {
        const response=await fetch("https://api.resend.com/emails",{
          method:"POST",
          headers:{Authorization:`Bearer ${resendApiKey}`,"Content-Type":"application/json","Idempotency-Key":`vehicle-${companyId}-${record.id}-${record.label}-${record.expiry}-${key}`},
          body:JSON.stringify({from:FROM_EMAIL,to:[email],subject,html}),
        });
        const result=await response.json();
        if(!response.ok){errors.push(`${record.asset} ${record.label}: email provider rejected the message`);console.error("Vehicle alert email failed",{companyId,recordId:record.id,result});continue;}
        const {error:logError}=await supabase.from("vehicle_expiry_notification_logs").insert({
          company_id:companyId,vehicle_id:record.id,document_type:record.label,expiry_date:record.expiry,reminder_key:key,sent_to:email,
        });
        if(logError){errors.push(`${record.asset}: email sent but reminder history failed to save`);console.error("Vehicle alert log failed",{companyId,recordId:record.id,logError});}
        else sent++;
      } catch(error) { errors.push(`${record.asset} ${record.label}: email request failed`);console.error("Vehicle alert request failed",{companyId,recordId:record.id,error}); }
    }
  }
  return Response.json({success:errors.length===0,date:today,sent,skipped,errors});
});
