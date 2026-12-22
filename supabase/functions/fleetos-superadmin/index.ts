import { createClient } from "npm:@supabase/supabase-js@2.120.1";

const cors = {
  "Access-Control-Allow-Origin": Deno.env.get("ADMIN_ALLOWED_ORIGIN") || "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const authHeader = req.headers.get("Authorization") || "";
  const token = authHeader.replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Authentication required" }, 401);

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!url || !serviceKey || !anonKey) return json({ error: "Admin service is not configured" }, 503);

  const authClient = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: authData, error: authError } = await authClient.auth.getUser(token);
  if (authError || !authData.user) return json({ error: "Invalid or expired session" }, 401);

  // Authorization is read only from protected app_metadata, never user-editable user_metadata.
  const appMeta = authData.user.app_metadata || {};
  const isSuperAdmin = appMeta.fleetos_superadmin === true ||
    (Array.isArray(appMeta.roles) && appMeta.roles.includes("fleetos_superadmin"));
  if (!isSuperAdmin) return json({ error: "Super Admin access is not enabled for this account" }, 403);

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  try {
    const body = await req.json().catch(() => ({}));
    const action = typeof body.action === "string" ? body.action : "";

    if (action === "overview") {
      const [companies, activeCompanies, vehicles, drivers, trips, authUsers, subs] = await Promise.all([
        admin.from("companies").select("id", { count: "exact", head: true }),
        admin.from("companies").select("id", { count: "exact", head: true }).eq("status", "active"),
        admin.from("vehicles").select("id", { count: "exact", head: true }),
        admin.from("drivers").select("id", { count: "exact", head: true }),
        admin.from("trips").select("id", { count: "exact", head: true }),
        admin.auth.admin.listUsers({page:1,perPage:1000}),
        admin.from("subscriptions").select("status,billing_cycle,plan:plans(monthly_price_paise,annual_price_paise)")
      ]);
      const errors = [companies,activeCompanies,vehicles,drivers,trips,authUsers,subs].filter(x => x.error);
      if (errors.length) throw new Error("Unable to read one or more platform summary tables");
      const statuses = new Map<string,number>();
      let active = 0, trial = 0, mrr = 0;
      for (const s of subs.data || []) {
        const status = String(s.status || "unknown").toLowerCase();
        statuses.set(status,(statuses.get(status)||0)+1);
        if (status === "active") {
          active++;
          const plan = Array.isArray(s.plan) ? s.plan[0] : s.plan;
          const monthly = Number(plan?.monthly_price_paise || 0);
          const annual = Number(plan?.annual_price_paise || 0);
          mrr += String(s.billing_cycle).toLowerCase() === "annual" ? annual / 12 : monthly;
        }
        if (status === "trial" || status === "trialing") trial++;
      }
      const { data: recent } = await admin.from("companies")
        .select("id,display_name,legal_name,email,phone,status,created_at")
        .order("created_at",{ascending:false}).limit(6);
      const recentIds = (recent || []).map(x=>x.id);
      const [recentMembers,recentSubs] = recentIds.length ? await Promise.all([
        admin.from("company_members").select("company_id").in("company_id",recentIds),
        admin.from("subscriptions").select("company_id,status,plan:plans(name)").in("company_id",recentIds)
      ]) : [{data:[]},{data:[]}];
      const memberCounts = new Map<string,number>();
      for (const m of recentMembers.data || []) memberCounts.set(m.company_id,(memberCounts.get(m.company_id)||0)+1);
      const subMap = new Map<string,any>();
      for (const s of recentSubs.data || []) subMap.set(s.company_id,s);
      const recentWorkspaces = (recent||[]).map(w=>{
        const s=subMap.get(w.id); const plan=Array.isArray(s?.plan)?s?.plan[0]:s?.plan;
        return {...w,member_count:memberCounts.get(w.id)||0,subscription_status:s?.status||"no subscription",plan_name:plan?.name||"No plan"};
      });
      return json({
        workspaces:companies.count||0,active_workspaces:activeCompanies.count||0,
        users:authUsers.data?.users?.length??0,vehicles:vehicles.count||0,drivers:drivers.count||0,trips:trips.count||0,
        active_subscriptions:active,trial_subscriptions:trial,monthly_recurring_revenue_paise:Math.round(mrr),
        subscription_mix:Array.from(statuses,([status,count])=>({status,count})),recent_workspaces:recentWorkspaces
      });
    }

    if (action === "workspaces") {
      const { data: companies, error } = await admin.from("companies")
        .select("id,display_name,legal_name,email,phone,status,created_at").order("created_at",{ascending:false}).limit(1000);
      if (error) throw new Error("Unable to load workspaces");
      const ids=(companies||[]).map(x=>x.id);
      const [members,subs] = ids.length ? await Promise.all([
        admin.from("company_members").select("company_id").in("company_id",ids),
        admin.from("subscriptions").select("company_id,status,plan:plans(name)").in("company_id",ids)
      ]) : [{data:[]},{data:[]}];
      const counts=new Map<string,number>(); for(const m of members.data||[])counts.set(m.company_id,(counts.get(m.company_id)||0)+1);
      const sm=new Map<string,any>(); for(const s of subs.data||[])sm.set(s.company_id,s);
      return json({workspaces:(companies||[]).map(w=>{const s=sm.get(w.id);const p=Array.isArray(s?.plan)?s?.plan[0]:s?.plan;return {...w,member_count:counts.get(w.id)||0,subscription_status:s?.status||"no subscription",plan_name:p?.name||"No plan"};})});
    }

    if (action === "users") {
      const { data: authUsers, error } = await admin.auth.admin.listUsers({page:1,perPage:1000});
      if (error) throw new Error("Unable to load user directory");
      const ids=(authUsers.users||[]).map(u=>u.id);
      const [profiles,members] = ids.length ? await Promise.all([
        admin.from("profiles").select("user_id,full_name").in("user_id",ids),
        admin.from("company_members").select("user_id,company_id").in("user_id",ids)
      ]) : [{data:[]},{data:[]}];
      const names=new Map<string,string>();for(const p of profiles.data||[])if(p.full_name)names.set(p.user_id,p.full_name);
      const counts=new Map<string,number>();for(const m of members.data||[])counts.set(m.user_id,(counts.get(m.user_id)||0)+1);
      return json({users:(authUsers.users||[]).map(u=>({id:u.id,email:u.email||null,full_name:names.get(u.id)||u.user_metadata?.full_name||null,created_at:u.created_at,last_sign_in_at:u.last_sign_in_at||null,company_count:counts.get(u.id)||0}))});
    }

    if (action === "subscriptions") {
      const {data,error}=await admin.from("subscriptions").select("id,company_id,plan_id,status,billing_cycle,current_period_start,current_period_end,trial_ends_at,cancel_at_period_end,razorpay_subscription_id,plan:plans(name)").order("created_at",{ascending:false}).limit(1000);
      if(error)throw new Error("Unable to load subscriptions");
      const ids=[...new Set((data||[]).map(x=>x.company_id))];
      const {data:companies}=ids.length?await admin.from("companies").select("id,display_name,legal_name").in("id",ids):{data:[]};
      const names=new Map((companies||[]).map(c=>[c.id,c.display_name||c.legal_name||c.id]));
      return json({subscriptions:(data||[]).map(s=>{const p=Array.isArray(s.plan)?s.plan[0]:s.plan;return {...s,workspace_name:names.get(s.company_id)||s.company_id,plan_name:p?.name||"—"};})});
    }

    if (action === "pending_activations") {
      const { data: subs, error } = await admin.from("subscriptions")
        .select("id,company_id,plan_id,billing_cycle,status,created_at,plan:plans(name)")
        .eq("status", "pending").order("created_at", { ascending: false }).limit(500);
      if (error) throw new Error("Unable to load pending subscriptions");
      const ids = (subs || []).map(s => s.company_id);
      const [companies, txns, members] = ids.length ? await Promise.all([
        admin.from("companies").select("id,display_name,legal_name,email,phone,created_at").in("id", ids),
        admin.from("subscription_payment_transactions").select("id,company_id,subscription_id,order_id,cf_payment_id,amount_paise,currency,payment_status,paid_at").in("company_id", ids).eq("payment_status", "success").order("paid_at", { ascending: false }),
        admin.from("company_members").select("company_id,user_id,status").in("company_id", ids)
      ]) : [{data:[]},{data:[]},{data:[]}];
      const companyMap = new Map((companies.data || []).map(c => [c.id, c]));
      const txnMap = new Map();
      for (const t of txns.data || []) if (t.subscription_id && !txnMap.has(t.subscription_id)) txnMap.set(t.subscription_id, t);
      const memberMap = new Map((members.data || []).map(m => [m.company_id, m]));
      return json({ registrations: (subs || []).filter(s => txnMap.has(s.id)).map(s => {
        const p = Array.isArray(s.plan) ? s.plan[0] : s.plan;
        return { ...s, plan_name: p?.name || "—", company: companyMap.get(s.company_id) || null, payment: txnMap.get(s.id) || null, member: memberMap.get(s.company_id) || null };
      }) });
    }

    if (action === "approve_registration") {
      const subscriptionId = typeof body.subscription_id === "string" ? body.subscription_id : "";
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(subscriptionId)) return json({ error: "A valid subscription ID is required" }, 400);
      const { data: sub, error: subReadError } = await admin.from("subscriptions")
        .select("id,company_id,plan_id,billing_cycle,status").eq("id", subscriptionId).single();
      if (subReadError || !sub) return json({ error: "Registration not found" }, 404);
      if (sub.status === "active") return json({ success: true, already_active: true, email_sent: false });
      if (sub.status !== "pending") return json({ error: "Only pending registrations can be activated" }, 409);
      const { data: paidTxn, error: paidError } = await admin.from("subscription_payment_transactions")
        .select("id,paid_at,payment_status").eq("subscription_id", subscriptionId).eq("payment_status", "success")
        .order("paid_at", { ascending: false }).limit(1).maybeSingle();
      if (paidError || !paidTxn) return json({ error: "Payment has not been verified as successful. Activation is blocked." }, 409);
      const { data: company, error: companyError } = await admin.from("companies")
        .select("id,email,display_name,legal_name").eq("id", sub.company_id).single();
      if (companyError || !company?.email) throw new Error("Company email is unavailable for activation.");
      const { data: member, error: memberError } = await admin.from("company_members")
        .select("id,user_id").eq("company_id", sub.company_id).maybeSingle();
      if (memberError || !member) throw new Error("Workspace owner membership is missing.");
      const now = new Date();
      const end = new Date(now);
      if (sub.billing_cycle === "annual") end.setUTCFullYear(end.getUTCFullYear() + 1);
      else end.setUTCMonth(end.getUTCMonth() + 1);
      const { error: activateError } = await admin.from("subscriptions").update({
        status: "active", current_period_start: now.toISOString(), current_period_end: end.toISOString(), updated_at: now.toISOString()
      }).eq("id", subscriptionId).eq("status", "pending");
      if (activateError) throw activateError;
      const { error: memberActivateError } = await admin.from("company_members").update({ status: "active" }).eq("id", member.id);
      if (memberActivateError) throw memberActivateError;
      const { error: companyActivateError } = await admin.from("companies").update({ status: "active", updated_at: now.toISOString() }).eq("id", sub.company_id);
      if (companyActivateError) throw companyActivateError;

      let emailSent = false;
      const resendKey = Deno.env.get("RESEND_API_KEY");
      if (resendKey) {
        const { data: linkData, error: linkError } = await admin.auth.admin.generateLink({
          type: "recovery", email: company.email, options: { redirectTo: "https://balusolutions.in/signup/" }
        });
        if (!linkError && linkData?.properties?.action_link) {
          const emailResponse = await fetch("https://api.resend.com/emails", {
            method: "POST", headers: { "Authorization": "Bearer " + resendKey, "Content-Type": "application/json" },
            body: JSON.stringify({
              from: "FleetOS <no-reply@alerts.balusolutions.in>", to: [company.email],
              subject: "Your FleetOS workspace is activated",
              html: "<div style='font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#172b21'><h2 style='color:#16855f'>Your FleetOS account is ready</h2><p>Your payment has been verified and your <b>" + (company.display_name || company.legal_name || "company") + "</b> workspace is now active.</p><p>Use the secure, single-use link below to set or reset your password and sign in.</p><p><a href='" + linkData.properties.action_link + "' style='display:inline-block;padding:13px 20px;background:#16855f;color:#fff;text-decoration:none;border-radius:8px;font-weight:bold'>Set your FleetOS password</a></p><p>This link is private and expires. Do not share it.</p><p>Regards,<br><b>FleetOS Team</b><br>Balu Solutions</p></div>"
            })
          });
          emailSent = emailResponse.ok;
          if (!emailSent) console.error("Activation email failed", emailResponse.status, await emailResponse.text());
        } else console.error("Could not generate activation password link", linkError);
      }
      return json({ success: true, activated: true, email_sent: emailSent, message: emailSent ? "Workspace activated and password setup email sent." : "Workspace activated. Email service needs configuration before the customer can receive the setup link." });
    }

    if (action === "activity") {
      const {data,error}=await admin.from("audit_logs").select("id,company_id,actor_user_id,action,entity_type,entity_id,details,created_at").order("created_at",{ascending:false}).limit(100);
      if(error)throw new Error("Unable to load platform activity");
      const ids=[...new Set((data||[]).map(x=>x.company_id).filter(Boolean))];
      const {data:companies}=ids.length?await admin.from("companies").select("id,display_name,legal_name").in("id",ids):{data:[]};
      const names=new Map((companies||[]).map(c=>[c.id,c.display_name||c.legal_name||"Workspace"]));
      return json({events:(data||[]).map(e=>({...e,company_name:e.company_id?names.get(e.company_id)||"Workspace":"Platform"}))});
    }
    if (action === "enquiries") {
      const { data, error } = await admin.from("website_enquiries")
        .select("id,name,company,phone,email,fleet_size,plan,message,status,follow_up_notes,source,created_at,updated_at,contacted_at,converted_at,rejected_at")
        .order("created_at", { ascending: false }).limit(2000);
      if (error) throw new Error("Unable to load website enquiries");
      return json({ enquiries: data || [] });
    }

    if (action === "update_enquiry") {
      const id = typeof body.id === "string" ? body.id : "";
      const status = typeof body.status === "string" ? body.status : "";
      const followUpNotes = typeof body.follow_up_notes === "string" ? body.follow_up_notes.slice(0, 10000) : "";
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
        return json({ error: "A valid enquiry ID is required" }, 400);
      }
      if (!["new", "contacted", "converted", "rejected"].includes(status)) {
        return json({ error: "Invalid enquiry status" }, 400);
      }
      const now = new Date().toISOString();
      const patch: Record<string, unknown> = { status, follow_up_notes: followUpNotes };
      if (status === "contacted") patch.contacted_at = now;
      if (status === "converted") patch.converted_at = now;
      if (status === "rejected") patch.rejected_at = now;
      const { data, error } = await admin.from("website_enquiries")
        .update(patch).eq("id", id)
        .select("id,name,company,phone,email,fleet_size,plan,message,status,follow_up_notes,source,created_at,updated_at,contacted_at,converted_at,rejected_at")
        .single();
      if (error || !data) throw new Error("Unable to update this enquiry");
      return json({ enquiry: data });
    }

    return json({error:"Unknown admin action"},400);
  } catch (error) {
    console.error("fleetos-superadmin error", error);
    return json({error:error instanceof Error?error.message:"Admin request failed"},500);
  }
});