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
  // getUser validates the JWT signature; enforce its verified AAL claim for every privileged admin API request.\n  let tokenClaims: Record<string, unknown> = {};\n  try { tokenClaims = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))); } catch { return json({ error: "Invalid session token" }, 401); }\n  if (tokenClaims.aal !== "aal2") return json({ error: "Two-factor authentication is required for administrator access" }, 403);

  // Authorization is read only from protected app_metadata, never user-editable user_metadata.
  const appMeta = authData.user.app_metadata || {};
  const isSuperAdmin = appMeta.fleetos_superadmin === true || (Array.isArray(appMeta.roles) && appMeta.roles.includes("fleetos_superadmin"));
  const delegatedRole = appMeta.fleetos_admin_role === "platform_admin";
  if (!isSuperAdmin && !delegatedRole) return json({ error: "Super Admin access is not enabled for this account" }, 403);

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  try {
    const body = await req.json().catch(() => ({}));
    const action = typeof body.action === "string" ? body.action : "";

    if (action === "create_admin_user") {
      if(!isSuperAdmin)return json({error:"Only the primary Super Admin can create delegated administrators"},403);
      const email=String(body.email||"").trim().toLowerCase(),password=String(body.password||""),fullName=String(body.full_name||"").trim();
      const permissions=Array.isArray(body.permissions)?body.permissions.filter((x:any)=>["workspaces.read","workspaces.manage","users.read","users.manage","operations.read","operations.manage","billing.read","billing.manage","enquiries.manage"].includes(String(x))):[];
      if(!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)||password.length<12||!fullName)return json({error:"Enter a valid email, name and password of at least 12 characters"},400);
      const {data,error}=await admin.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{full_name:fullName},app_metadata:{fleetos_admin_role:"platform_admin",fleetos_permissions:permissions}});
      if(error) return json({error:error.message},400);
      return json({success:true,user:{id:data.user.id,email:data.user.email,full_name:fullName,permissions}});
    }
    if (action === "workspace_records") {
      const companyId=String(body.company_id||""),table=String(body.table||"");
      const allowed:Record<string,string>={customers:"id,name,contact_person,phone,email,gstin,status,created_at",vehicles:"id,vehicle_number,vehicle_type,make_model,ownership_type,vendor_name,capacity,registration_date,insurance_expiry,fitness_expiry,permit_expiry,puc_expiry,road_tax_expiry,national_permit_expiry,status,notes,created_at",drivers:"id,full_name,phone,email,licence_number,licence_expiry,assigned_vehicle_id,status,notes,created_at",trips:"id,trip_date,end_date,trip_name,route_description,vehicle_id,driver_id,customer_id,opening_kms,closing_kms,total_kms,start_time,end_time,fixed_trip_amount,rate_per_km,overtime_applicable,overtime_hours,additional_charges,deductions,total_amount,status,notes,created_at",invoices:"id,customer_id,invoice_number,invoice_date,due_date,subtotal,tax_amount,discount_amount,total_amount,status,gst_type,gst_rate,trip_name,notes,created_at",payments:"id,invoice_id,customer_id,payment_date,amount,mode,reference_number,notes,created_at"};
      if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(companyId)||!allowed[table])return json({error:"Invalid workspace or record type"},400);
      if(!isSuperAdmin&&!((appMeta.fleetos_permissions||[]).includes("operations.read")||(appMeta.fleetos_permissions||[]).includes("operations.manage")))return json({error:"Missing operations permission"},403);
      const {data,error}=await admin.from(table).select(allowed[table]).eq("company_id",companyId).order("created_at",{ascending:false}).limit(1000);
      if(error)throw error;
      return json({records:data||[]});
    }
    if (action === "create_workspace_record" || action === "update_workspace_record") {
      const companyId=String(body.company_id||""),table=String(body.table||""),payload=body.record&&typeof body.record==="object"?body.record:{};
      const writable:Record<string,string[]>={customers:["name","contact_person","phone","email","gstin","billing_address","status"],vehicles:["vehicle_number","vehicle_type","make_model","ownership_type","vendor_name","capacity","registration_date","insurance_expiry","fitness_expiry","permit_expiry","puc_expiry","road_tax_expiry","national_permit_expiry","status","notes","documents"],drivers:["full_name","phone","email","licence_number","licence_expiry","assigned_vehicle_id","status","notes"],trips:["trip_date","end_date","trip_name","route_description","vehicle_id","driver_id","customer_id","opening_kms","closing_kms","total_kms","start_time","end_time","fixed_trip_amount","rate_per_km","overtime_applicable","overtime_hours","additional_charges","deductions","total_amount","status","notes"],invoices:["customer_id","invoice_number","invoice_date","due_date","subtotal","tax_amount","discount_amount","total_amount","status","gst_type","gst_rate","trip_name","notes"],payments:["invoice_id","customer_id","payment_date","amount","mode","reference_number","notes"]};
      if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(companyId)||!writable[table])return json({error:"Invalid workspace or record type"},400);
      if(!isSuperAdmin&&!((appMeta.fleetos_permissions||[]).includes("operations.manage")))return json({error:"Missing operations management permission"},403);
      const clean:Record<string,unknown>={company_id:companyId,updated_at:new Date().toISOString()};
      for(const key of writable[table])if(Object.prototype.hasOwnProperty.call(payload,key))clean[key]=payload[key];
      if(action==="create_workspace_record"){
        if(table==="customers"&&!clean.name||table==="vehicles"&&!clean.vehicle_number||table==="drivers"&&!clean.full_name||table==="trips"&&(!clean.trip_date||!clean.route_description)||table==="invoices"&&(!clean.customer_id||!clean.invoice_number))return json({error:"Required fields are missing"},400);
        const {data,error}=await admin.from(table).insert(clean).select("*").single();if(error)throw error;
        return json({record:data});
      }
      const id=String(body.id||"");if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))return json({error:"Valid record ID required"},400);
      delete clean.company_id;
      const {data,error}=await admin.from(table).update(clean).eq("id",id).eq("company_id",companyId).select("*").single();if(error)throw error;
      return json({record:data});
    }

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
        admin.from("subscriptions").select("id,company_id,status,plan:plans(name)").in("company_id",ids)
      ]) : [{data:[]},{data:[]}];
      const subIds=(subs.data||[]).map(s=>s.id);
      const {data:paidRows}=subIds.length?await admin.from("subscription_payment_transactions").select("subscription_id,payment_status,paid_at").in("subscription_id",subIds).eq("payment_status","success").order("paid_at",{ascending:false}):{data:[]};
      const paidSet=new Set((paidRows||[]).map(t=>t.subscription_id));
      const counts=new Map<string,number>(); for(const m of members.data||[])counts.set(m.company_id,(counts.get(m.company_id)||0)+1);
      const sm=new Map<string,any>(); for(const s of subs.data||[])sm.set(s.company_id,s);
      return json({workspaces:(companies||[]).map(w=>{const s=sm.get(w.id);const p=Array.isArray(s?.plan)?s?.plan[0]:s?.plan;return {...w,subscription_id:s?.id||null,payment_verified:!!s&&paidSet.has(s.id),member_count:counts.get(w.id)||0,subscription_status:s?.status||"no subscription",plan_name:p?.name||"No plan"};})});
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
      const {data,error}=await admin.from("subscriptions").select("id,company_id,plan_id,status,billing_cycle,current_period_start,current_period_end,trial_ends_at,cancel_at_period_end,payment_provider,cashfree_order_id,created_at,plan:plans(name)").order("created_at",{ascending:false}).limit(1000);
      if(error)throw new Error("Unable to load subscriptions");
      const ids=[...new Set((data||[]).map(x=>x.company_id))],subIds=(data||[]).map(x=>x.id);
      const [companies,txns]=await Promise.all([
        ids.length?admin.from("companies").select("id,display_name,legal_name").in("id",ids):Promise.resolve({data:[]}),
        subIds.length?admin.from("subscription_payment_transactions").select("id,company_id,subscription_id,provider,order_id,cf_payment_id,amount_paise,currency,billing_cycle,payment_status,paid_at,created_at").in("subscription_id",subIds).order("created_at",{ascending:false}):Promise.resolve({data:[]})
      ]);
      const names=new Map((companies.data||[]).map(c=>[c.id,c.display_name||c.legal_name||c.id])),latest=new Map();
      for(const t of txns.data||[])if(t.subscription_id&&!latest.has(t.subscription_id))latest.set(t.subscription_id,t);
      return json({subscriptions:(data||[]).map(s=>{const p=Array.isArray(s.plan)?s.plan[0]:s.plan;return {...s,workspace_name:names.get(s.company_id)||s.company_id,plan_name:p?.name||"—",latest_payment:latest.get(s.id)||null};})});
    }

    if (action === "payments") {
      const {data,error}=await admin.from("subscription_payment_transactions").select("id,company_id,subscription_id,plan_id,provider,order_id,cf_payment_id,amount_paise,currency,billing_cycle,payment_status,paid_at,created_at").order("created_at",{ascending:false}).limit(2000);
      if(error)throw new Error("Unable to load Cashfree payment transactions");
      const companyIds=[...new Set((data||[]).map(t=>t.company_id))],planIds=[...new Set((data||[]).map(t=>t.plan_id).filter(Boolean))];
      const [companies,plans]=await Promise.all([
        companyIds.length?admin.from("companies").select("id,display_name,legal_name,email").in("id",companyIds):Promise.resolve({data:[]}),
        planIds.length?admin.from("plans").select("id,name").in("id",planIds):Promise.resolve({data:[]})
      ]);
      const cm=new Map((companies.data||[]).map(c=>[c.id,c])),pm=new Map((plans.data||[]).map(p=>[p.id,p.name]));
      return json({payments:(data||[]).map(t=>{const c=cm.get(t.company_id);return {...t,workspace_name:c?.display_name||c?.legal_name||t.company_id,workspace_email:c?.email||null,plan_name:pm.get(t.plan_id)||"—"};})});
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

    if (action === "set_workspace_status") {
      const companyId=typeof body.company_id==="string"?body.company_id:"";
      const nextStatus=body.status==="suspended"?"suspended":body.status==="active"?"active":"";
      if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(companyId)||!nextStatus)return json({error:"Valid workspace and status are required"},400);
      const {data:company,error:companyRead}=await admin.from("companies").select("id,status").eq("id",companyId).single();
      if(companyRead||!company)return json({error:"Workspace not found"},404);
      const {data:sub,error:subRead}=await admin.from("subscriptions").select("id,status").eq("company_id",companyId).order("created_at",{ascending:false}).limit(1).maybeSingle();
      if(subRead)return json({error:"Unable to read workspace subscription"},500);
      if(nextStatus==="active"&&sub?.status==="pending"){
        const {data:paid}=await admin.from("subscription_payment_transactions").select("id").eq("subscription_id",sub.id).eq("payment_status","success").limit(1).maybeSingle();
        if(!paid)return json({error:"Cannot enable workspace: no verified successful payment found."},409);
        return json({error:"Use Enable workspace approval to activate a paid pending registration and send its setup email."},409);
      }
      const now=new Date().toISOString();
      const {error:updateCompany}=await admin.from("companies").update({status:nextStatus,updated_at:now}).eq("id",companyId);
      if(updateCompany)throw updateCompany;
      // Workspace access is controlled by companies/company_members. Keep the
      // commercial subscription lifecycle separate: "suspended" is not a
      // permitted subscription status and must never overwrite billing state.
      if(sub && nextStatus==="active" && sub.status==="past_due"){
        // Do not silently reactivate an overdue subscription when restoring access.
        return json({error:"This workspace has an overdue subscription. Resolve billing before re-enabling access."},409);
      }
      const {error:updateMembers}=await admin.from("company_members").update({status:nextStatus}).eq("company_id",companyId);
      if(updateMembers)throw updateMembers;
      return json({success:true,company_status:nextStatus,subscription_status:sub?(nextStatus==="suspended"?"suspended":"active"):null});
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
              html: "<div style='font-family:Arial,sans-serif;max-width:640px;margin:auto;color:#172b21;line-height:1.65'><div style='background:#07110d;padding:26px;border-radius:14px 14px 0 0;color:#fff'><h1 style='margin:0;color:#fff'>FLEET<span style=color:#43df97>OS</span></h1><p style='margin:6px 0 0;color:#b7c9be'>Your transport operations, organised.</p></div><div style='padding:26px;border:1px solid #dce8df;border-top:0'><h2 style='color:#16855f'>Welcome aboard, " + (company.display_name || company.legal_name || "your team") + "!</h2><p>Your payment is verified and your FleetOS workspace is now <b>active</b>. You can start setting up your operations.</p><p><a href='" + linkData.properties.action_link + "' style='display:inline-block;padding:13px 20px;background:#16855f;color:#fff;text-decoration:none;border-radius:8px;font-weight:bold'>Set your FleetOS password & sign in</a></p><p>This secure link is single-use and expires. Do not share it.</p><h3 style='color:#16855f'>Your portals</h3><p><b>Owner Portal:</b> <a href='https://owner.balusolutions.in'>owner.balusolutions.in</a><br>Manage your workspace, customers, vehicles, drivers, trips, invoices, payments and reports.</p><p><b>Driver Portal:</b> <a href='https://driver.balusolutions.in'>driver.balusolutions.in</a><br>Drivers can sign in, select their assigned vehicle, record trip details and expenses, and submit trips to the owner for approval.</p><h3 style='color:#16855f'>Quick-start workspace guide</h3><ol><li><b>Owner sign-in:</b> Set your password using the secure button above, then open the Owner Portal.</li><li><b>Company setup:</b> Review your company profile and invite or add team members.</li><li><b>Add fleet:</b> Create vehicle records and enter registration and operating details.</li><li><b>Add drivers:</b> Create driver profiles and assign vehicles as required.</li><li><b>Customers & trips:</b> Add customers, then record trips with date, route, opening/closing kilometres and timings.</li><li><b>Review & billing:</b> Review submitted trips, apply rates or fixed charges, approve them and create invoices.</li><li><b>Track operations:</b> Use the dashboard, payments and EMI tracker to monitor activity and due items.</li></ol><h3 style='color:#16855f'>Owner Portal — daily workflow</h3><ol><li>Sign in at <a href='https://owner.balusolutions.in'>owner.balusolutions.in</a> with the owner account and complete the company profile.</li><li>Open Vehicles and add each vehicle with its registration and operating details.</li><li>Open Drivers, create driver profiles and assign the correct vehicles. Share the Driver Portal URL and the driver's own login details securely.</li><li>Add Customers and their billing/contact details before recording customer trips.</li><li>In Trips, create or review trips. Check trip date, route, opening and closing kilometres, start/end times, driver, vehicle, OT and expenses.</li><li>For driver-submitted trips, review the details, enter the fixed trip amount or per-kilometre rate and applicable additional charges/deductions, then approve.</li><li>Create invoices from approved trips, select the required trip category, verify invoice details and download/share the invoice.</li><li>Use Payments to track collections and the EMI Tracker to maintain vehicle instalments and due dates. Check Dashboard for operating summaries.</li></ol><h3 style='color:#16855f'>Driver Portal — trip submission guide</h3><ol><li>Open <a href='https://driver.balusolutions.in'>driver.balusolutions.in</a> on a mobile phone and sign in using the driver's own account.</li><li>Select the assigned vehicle and enter the trip date, customer if applicable, route, opening/closing KM, start time and end time.</li><li>Add overtime when applicable, plus tolls or other trip expenses and notes. Drivers submit trip information only; they do not enter or edit trip prices.</li><li>Submit the trip to the owner. Check My Trips for Sent to Owner, Approved or Billed status.</li><li>For the next trip, use the latest closing kilometre reading shown for that vehicle as the starting reference. Report any mismatch to the owner before submitting.</li></ol><p><b>Access and security:</b> Owners manage company settings, rates, approvals and invoices. Drivers should use only their own driver account and must never share the owner's login. Share portal links only with authorised team members.</p><p>If you need help with onboarding, reply to this email and our team will assist.</p><p>Regards,<br><b>FleetOS Customer Success Team</b><br>Balu Solutions</p></div></div>"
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