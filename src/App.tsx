import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import {
  LayoutDashboard, Route, Users, Truck, FileText, Wallet, Receipt, MapPin,
  UserRound, Activity, Settings, Bell, LogOut, Plus, Search, Menu, X,
  CircleDollarSign, AlertCircle, Building2, ChevronDown, RefreshCw, CalendarDays, AlertTriangle, ShieldCheck, Clock3, CheckCircle2, Banknote, ClipboardList, FileWarning, ArrowUpRight
} from "lucide-react";
import { configProblem, configReady, supabase } from "./supabase";
import type { Session } from "@supabase/supabase-js";
import ProfileManager from "./ProfileManager";
const WorkspaceModules = lazy(() => import("./WorkspaceModules"));

type Page = "Dashboard" | "Trips" | "Customers" | "Vehicles" | "Invoices" | "Payments" | "Expenses" | "Drivers" | "EMI Tracker" | "Settings";
type Company = { id: string; display_name: string; legal_name: string };
type Customer = { id: string; name: string; phone: string | null; email: string | null; gstin: string | null; status: string };
type Vehicle = { id: string; vehicle_number: string; vehicle_type: string | null; make_model: string | null; status: string; insurance_expiry?: string|null; fitness_expiry?: string|null; permit_expiry?: string|null };
type Driver = { id: string; full_name: string; phone: string | null; status: string; licence_expiry?: string|null };
type Trip = {
  id: string; trip_date: string; customer_id: string | null; driver_id?: string | null; vehicle_id?: string | null; trip_name?: string | null; route_description: string;
  number_of_trips: number; rate_per_trip: number; additional_charges: number;
  deductions: number; total_amount: number; status: string;
  opening_kms?: number | null; closing_kms?: number | null; total_kms?: number | null;
  start_time?: string | null; end_time?: string | null; end_date?: string | null; fixed_trip_amount?: number | null; rate_per_km?: number | null;
  overtime_applicable?: boolean; overtime_hours?: number; driver_expenses?: number | null; driver_notes?: string | null;
  customers?: { name: string } | null;
};
const nav: {name:Page; icon:any}[] = [
  {name:"Dashboard",icon:LayoutDashboard},{name:"Trips",icon:Route},{name:"Customers",icon:Users},
  {name:"Vehicles",icon:Truck},{name:"Invoices",icon:FileText},{name:"Payments",icon:Wallet},
  {name:"Expenses",icon:Receipt},{name:"Drivers",icon:UserRound},{name:"EMI Tracker",icon:Activity}
];
const money = (v:number) => new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:2}).format(Number(v||0));
const today = () => new Date().toLocaleDateString("en-CA");
function calculateOvertime(startDate:string,start:string,endDate:string,end:string){
  if(!startDate||!endDate||!start||!end)return {durationMinutes:0,completedHours:0,overtimeHours:0,overtimeAmount:0};
  const startMs=new Date(`${startDate}T${start.slice(0,5)}:00`).getTime();
  const endMs=new Date(`${endDate}T${end.slice(0,5)}:00`).getTime();
  if(!Number.isFinite(startMs)||!Number.isFinite(endMs)||endMs<startMs)return {durationMinutes:0,completedHours:0,overtimeHours:0,overtimeAmount:0};
  const durationMinutes=Math.floor((endMs-startMs)/60000);
  const completedHours=Math.floor(durationMinutes/60);
  const overtimeHours=Math.max(0,completedHours-12);
  return {durationMinutes,completedHours,overtimeHours,overtimeAmount:overtimeHours*100};
}

function Login({onSignedIn}:{onSignedIn:(s:Session)=>void}) {
  const [email,setEmail]=useState(""); const [password,setPassword]=useState("");
  const [mode,setMode]=useState<"signin"|"signup">("signin");
  const [busy,setBusy]=useState(false); const [error,setError]=useState(""); const [notice,setNotice]=useState("");
  async function submit(e:FormEvent) {
    e.preventDefault(); setError(""); setNotice("");
    if(!supabase){setError(configProblem || "Supabase configuration is missing.");return;}
    setBusy(true);
    try {
      const result = mode==="signin"
        ? await supabase.auth.signInWithPassword({email:email.trim(),password})
        : await supabase.auth.signUp({email:email.trim(),password});
      if(result.error) throw result.error;
      if(result.data.session) onSignedIn(result.data.session);
      else setNotice("Account request submitted. Check your email for the verification link, then sign in.");
    } catch(err:any) { setError(err?.message || "Unable to sign in. Check your connection and Supabase settings."); }
    finally { setBusy(false); }
  }
  return <main className="login-wrap login-wrap-owner"><div className="login-particles" aria-hidden="true"><i/><i/><i/><i/><i/><i/></div><section className={`login-card ${busy?"login-card-busy":""}`}>
    <div className="login-scene" aria-hidden="true"><div className="login-orbit orbit-a"/><div className="login-orbit orbit-b"/><div className="login-route"><span/><span/><span/></div><div className="login-truck">↗</div></div>
    <div className="brand login-brand">FLEET<span>OS</span></div>
    <div className="eyebrow">TRANSPORT MANAGEMENT PLATFORM</div>
    <h1>{mode==="signin"?"Welcome back":"Create your account"}</h1>
    <p className="muted">Sign in to your company workspace.</p>
    {!configReady && <div className="alert error"><AlertCircle size={17}/><span>{configProblem}. Add both values to your .env file and restart the app.</span></div>}
    <form onSubmit={submit}>
      <label>Email address</label><input type="email" required autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@company.com"/>
      <label>Password</label><input type="password" required minLength={6} autoComplete={mode==="signin"?"current-password":"new-password"} value={password} onChange={e=>setPassword(e.target.value)} placeholder="Enter your password"/>
      <button className={`primary full login-submit ${busy?"is-loading":""}`} disabled={busy||!configReady}>{busy&&<span className="login-spinner" aria-hidden="true"/>}{busy?"Connecting securely…":mode==="signin"?"Sign in":"Create account"}</button>
    </form>
    {error && <div className="alert error"><AlertCircle size={17}/>{error}</div>}
    {notice && <div className="alert success">{notice}</div>}
    <button className="link-button" onClick={()=>{setMode(mode==="signin"?"signup":"signin");setError("");setNotice("");}}>
      {mode==="signin"?"Create an account":"Back to sign in"}
    </button>
    <div className="login-foot">Secure company workspace · FleetOS</div>
  </section></main>
}

function App() {
  const [session,setSession]=useState<Session|null>(null);
  const [loading,setLoading]=useState(true);
  const [page,setPage]=useState<Page>("Dashboard");
  const [mobileOpen,setMobileOpen]=useState(false);
  const [showProfile,setShowProfile]=useState(false);
  const [toast,setToast]=useState("");
  const [error,setError]=useState("");
  const [company,setCompany]=useState<Company|null>(null);
  const [customers,setCustomers]=useState<Customer[]>([]);
  const [vehicles,setVehicles]=useState<Vehicle[]>([]);
  const [drivers,setDrivers]=useState<Driver[]>([]);
  const [driverId,setDriverId]=useState("");
  const [vehicleId,setVehicleId]=useState("");
  const [trips,setTrips]=useState<Trip[]>([]);
  const [emiAccounts,setEmiAccounts]=useState<any[]>([]);
  const [emiPayments,setEmiPayments]=useState<any[]>([]);
  const [monthlyPayments,setMonthlyPayments]=useState<any[]>([]);
  const [monthlyExpenses,setMonthlyExpenses]=useState<any[]>([]);
  const [dashboardInvoices,setDashboardInvoices]=useState<any[]>([]);
  const [dashboardRefreshing,setDashboardRefreshing]=useState(false);
  const [notificationEmail,setNotificationEmail]=useState("");
  const [vehicleEmailEnabled,setVehicleEmailEnabled]=useState(false);
  const [emiEmailEnabled,setEmiEmailEnabled]=useState(false);
  const [notificationBusy,setNotificationBusy]=useState(false);
  const [notificationNotice,setNotificationNotice]=useState("");
  const [showNotifications,setShowNotifications]=useState(false);
  const [showTrip,setShowTrip]=useState(false);
  const [editingTrip,setEditingTrip]=useState<Trip|null>(null);
  const [tripDate,setTripDate]=useState(today());
  const [endDate,setEndDate]=useState(today());
  const [overtimeApplicable,setOvertimeApplicable]=useState(false);
  const [driverExpenses,setDriverExpenses]=useState("0");
  const [driverNotes,setDriverNotes]=useState("");
  const [customerId,setCustomerId]=useState("");
  const [tripName,setTripName]=useState("");
  const [route,setRoute]=useState("");
  const [openingKms,setOpeningKms]=useState("0");
  const [closingKms,setClosingKms]=useState("0");
  const [startTime,setStartTime]=useState("");
  const [endTime,setEndTime]=useState("");
  const [fixedAmount,setFixedAmount]=useState("0");
  const [ratePerKm,setRatePerKm]=useState("0");
  const [charges,setCharges]=useState("0");
  const [deductions,setDeductions]=useState("0");
  const [saving,setSaving]=useState(false);
  const [search,setSearch]=useState("");

  useEffect(()=>{
    if(!supabase){setLoading(false);return;}
    supabase.auth.getSession().then(({data})=>{setSession(data.session);setLoading(false);});
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,s)=>setSession(s));
    return ()=>subscription.unsubscribe();
  },[]);

  const loadWorkspace = useCallback(async () => {
    if (!session?.user?.id || !supabase) return;
    setError("");
    const {data: membership, error: memberError} = await supabase
      .from("company_members").select("company_id, role, status")
      .eq("user_id", session.user.id).eq("status","active").limit(1).maybeSingle();
    if (memberError) { setError(`Could not load company membership: ${memberError.message}`); return; }
    if (!membership?.company_id) { setCompany(null); setError("No active company workspace is assigned to this login. Ask your platform administrator to add you to a company."); return; }

    const {data: co, error: companyError} = await supabase.from("companies")
      .select("id, display_name, legal_name").eq("id",membership.company_id).maybeSingle();
    if (companyError || !co) { setError(`Could not load company profile: ${companyError?.message || "Company record not found."}`); return; }
    setCompany(co as Company);
    const {data: notificationSettings,error: notificationSettingsError}=await supabase.from("company_emi_notification_settings").select("notification_email,email_enabled,vehicle_email_enabled").eq("company_id",co.id).maybeSingle();
    if(notificationSettingsError){setError(`Notification settings: ${notificationSettingsError.message}`);}else{
      setNotificationEmail(notificationSettings?.notification_email||session.user.email||"");
      setEmiEmailEnabled(Boolean(notificationSettings?.email_enabled));
      setVehicleEmailEnabled(Boolean(notificationSettings?.vehicle_email_enabled));
    }

    const [customerRes, vehicleRes, driverRes, tripRes, emiAccountRes, emiPaymentRes, paymentRes, expenseRes, invoiceRes, invoicePaymentRes] = await Promise.all([
      supabase.from("customers").select("id,name,phone,email,gstin,status").eq("company_id",co.id).order("name"),
      supabase.from("vehicles").select("id,vehicle_number,vehicle_type,make_model,status,insurance_expiry,fitness_expiry,permit_expiry").eq("company_id",co.id).order("vehicle_number"),
      supabase.from("drivers").select("id,full_name,phone,status,licence_expiry").eq("company_id",co.id).order("full_name"),
      supabase.from("trips").select("id,trip_date,end_date,customer_id,driver_id,vehicle_id,trip_name,route_description,number_of_trips,rate_per_trip,additional_charges,deductions,total_amount,status,opening_kms,closing_kms,total_kms,start_time,end_time,fixed_trip_amount,rate_per_km,overtime_applicable,overtime_hours,driver_expenses,driver_notes,customers!trips_company_id_customer_id_fkey(name)").eq("company_id",co.id).order("trip_date",{ascending:false}).limit(500),
      supabase.from("emi_accounts").select("id,vehicle_id,lender_name,emi_amount,total_emis,status").eq("company_id",co.id).eq("status","active"),
      supabase.from("emi_payments").select("id,emi_account_id,due_date,amount,paid_date,status").eq("company_id",co.id).order("due_date",{ascending:true}).limit(1000),
      supabase.from("payments").select("id,payment_date,amount").eq("company_id",co.id).gte("payment_date",today().slice(0,7)+"-01").order("payment_date",{ascending:false}).limit(300),
      supabase.from("expenses").select("id,expense_date,amount,category,vehicle_id").eq("company_id",co.id).gte("expense_date",today().slice(0,7)+"-01").order("expense_date",{ascending:false}).limit(300),
      supabase.from("invoices").select("id,invoice_number,invoice_date,due_date,total_amount,status").eq("company_id",co.id).order("invoice_date",{ascending:false}).limit(500),
      supabase.from("payments").select("invoice_id,amount").eq("company_id",co.id).not("invoice_id","is",null)
    ]);
    if (customerRes.error) setError(`Customers: ${customerRes.error.message}`);
    else setCustomers((customerRes.data||[]) as Customer[]);
    if (vehicleRes.error) setError(`Vehicles: ${vehicleRes.error.message}`);
    else setVehicles((vehicleRes.data||[]) as Vehicle[]);
    if (driverRes.error) setError(`Drivers: ${driverRes.error.message}`);
    else setDrivers((driverRes.data||[]) as Driver[]);
    if (tripRes.error) setError(`Trips: ${tripRes.error.message}`);
    else setTrips((tripRes.data||[]) as unknown as Trip[]);
    if (emiAccountRes.error) setError(`EMI accounts: ${emiAccountRes.error.message}`);
    else setEmiAccounts(emiAccountRes.data||[]);
    if (emiPaymentRes.error) setError(`EMI schedule: ${emiPaymentRes.error.message}`);
    else setEmiPayments(emiPaymentRes.data||[]);
    if (paymentRes.error) setError(`Payments: ${paymentRes.error.message}`);
    else setMonthlyPayments(paymentRes.data||[]);
    if (expenseRes.error) setError(`Expenses: ${expenseRes.error.message}`);
    else setMonthlyExpenses(expenseRes.data||[]);
    if (invoiceRes.error) setError(`Invoices: ${invoiceRes.error.message}`);
    else {const paidByInvoice:Record<string,number>={};(invoicePaymentRes.data||[]).forEach((p:any)=>{if(p.invoice_id)paidByInvoice[p.invoice_id]=(paidByInvoice[p.invoice_id]||0)+Number(p.amount||0);});setDashboardInvoices((invoiceRes.data||[]).map((i:any)=>({...i,paid_amount:paidByInvoice[i.id]||0,balance_amount:Math.max(0,Number(i.total_amount||0)-(paidByInvoice[i.id]||0))})));}
  },[session?.user?.id]);

  useEffect(()=>{ if(session) void loadWorkspace(); else {setCompany(null);setTrips([]);} },[session,loadWorkspace]);

  async function saveNotificationSettings(e:FormEvent){
    e.preventDefault();
    if(!supabase||!company)return;
    const email=notificationEmail.trim();
    if((vehicleEmailEnabled||emiEmailEnabled)&&!/^\S+@\S+\.\S+$/.test(email)){setNotificationNotice("Enter a valid notification email address.");return;}
    setNotificationBusy(true);setNotificationNotice("");
    const {error:saveError}=await supabase.from("company_emi_notification_settings").upsert({company_id:company.id,notification_email:email||null,email_enabled:emiEmailEnabled,vehicle_email_enabled:vehicleEmailEnabled},{onConflict:"company_id"});
    setNotificationBusy(false);
    setNotificationNotice(saveError?`Could not save settings: ${saveError.message}`:"Email notification settings saved for this workspace.");
  }

  const currentMonthTrips = trips.filter(t=>t.trip_date.slice(0,7)===today().slice(0,7));
  const monthRevenue = currentMonthTrips.reduce((sum,t)=>sum+Number(t.total_amount||0),0);
  const activeVehicles=vehicles.filter(v=>String(v.status||"active").toLowerCase()==="active").length;
  const activeDrivers=drivers.filter(d=>String(d.status||"active").toLowerCase()==="active").length;
  const todayDate=today();
  const dateDiff=(date:string)=>Math.ceil((new Date(date+"T00:00:00").getTime()-new Date(todayDate+"T00:00:00").getTime())/86400000);
  const documentItems=[
    ...vehicles.flatMap(v=>[
      {id:v.id+"-insurance",name:v.vehicle_number,kind:"Insurance",date:v.insurance_expiry,page:"Vehicles" as Page},
      {id:v.id+"-fitness",name:v.vehicle_number,kind:"Fitness certificate",date:v.fitness_expiry,page:"Vehicles" as Page},
      {id:v.id+"-permit",name:v.vehicle_number,kind:"Permit",date:v.permit_expiry,page:"Vehicles" as Page}
    ]),
    ...drivers.map(d=>({id:d.id+"-licence",name:d.full_name,kind:"Driving licence",date:d.licence_expiry,page:"Drivers" as Page}))
  ].filter(x=>!!x.date).map(x=>({...x,days:dateDiff(x.date as string)})).filter(x=>x.days<=30).sort((a,b)=>a.days-b.days);
  const activeEmiIds=new Set(emiAccounts.map(a=>a.id));
  const emiDueItems=emiPayments.filter(p=>activeEmiIds.has(p.emi_account_id)&&!p.paid_date&&p.due_date<=new Date(Date.now()+30*86400000).toLocaleDateString("en-CA")).map(p=>({...p,days:dateDiff(p.due_date),account:emiAccounts.find(a=>a.id===p.emi_account_id),vehicle:vehicles.find(v=>v.id===emiAccounts.find(a=>a.id===p.emi_account_id)?.vehicle_id)})).sort((a,b)=>a.days-b.days);
  const overdueEmis=emiDueItems.filter(p=>p.days<0),upcomingEmis=emiDueItems.filter(p=>p.days>=0);
  const pendingTrips=trips.filter(t=>["draft","submitted","pending"].includes(String(t.status||"").toLowerCase()));
  const monthlyCollections=monthlyPayments.reduce((n,p)=>n+Number(p.amount||0),0);
  const monthlyExpensesTotal=monthlyExpenses.reduce((n,p)=>n+Number(p.amount||0),0);
  const outstandingInvoices=dashboardInvoices.filter(i=>!["cancelled","void"].includes(String(i.status||"").toLowerCase())&&Number(i.balance_amount??i.total_amount)>0);
  const outstandingInvoiceValue=outstandingInvoices.reduce((n,i)=>n+Number(i.balance_amount??i.total_amount??0),0);
  const trackedDocumentCount=vehicles.reduce((n,v)=>n+[v.insurance_expiry,v.fitness_expiry,v.permit_expiry].filter(Boolean).length,0)+drivers.filter(d=>d.licence_expiry).length;
  const calculatedKms=Math.max(0,(Number(closingKms)||0)-(Number(openingKms)||0));
  const overtime=calculateOvertime(tripDate,startTime,endDate,endTime);
  const appliedOvertimeHours=overtimeApplicable?overtime.overtimeHours:0;
  const appliedOvertimeAmount=appliedOvertimeHours*100;
  const tripPreview=Math.max(0,Number(fixedAmount)||0)+(calculatedKms*Math.max(0,Number(ratePerKm)||0))+appliedOvertimeAmount+(Math.max(0,Number(charges)||0))-(Math.max(0,Number(deductions)||0));

  async function signOut(){await supabase?.auth.signOut();setSession(null);}
  async function addTrip(e:FormEvent){
    e.preventDefault();
    if(!supabase||!company||!session)return;
    if(!route.trim() || !tripDate || !endDate || endDate<tripDate || !Number.isFinite(Number(openingKms)) || !Number.isFinite(Number(closingKms)) || Number(closingKms)<Number(openingKms) || Number(fixedAmount)<0 || Number(ratePerKm)<0 || Number(charges)<0 || Number(deductions)<0 || Number(driverExpenses)<0){setError("Enter valid trip dates, route, kilometre readings and non-negative amounts.");return;}
    if(startTime&&endTime&&endDate===tripDate&&endTime<startTime){setError("End time cannot be earlier than start time when both dates are the same.");return;}
    setSaving(true);setError("");
    const payload = {
      company_id:company.id, trip_date:tripDate, end_date:endDate, customer_id:customerId||null,
      driver_id:driverId||null, vehicle_id:vehicleId||null,
      overtime_applicable:overtimeApplicable, overtime_hours:appliedOvertimeHours,
      driver_expenses:Number(driverExpenses)||0, driver_notes:driverNotes.trim()||null,
      trip_name:tripName.trim()||"Uncategorised", route_description:route.trim(), number_of_trips:1,
      opening_kms:Number(openingKms), closing_kms:Number(closingKms),
      total_kms:calculatedKms, start_time:startTime||null, end_time:endTime||null,
      fixed_trip_amount:Number(fixedAmount), rate_per_km:Number(ratePerKm), rate_per_trip:Math.max(0,Number(fixedAmount)||0)+(calculatedKms*Math.max(0,Number(ratePerKm)||0))+appliedOvertimeAmount,
      additional_charges:Number(charges), deductions:Number(deductions), created_by:session.user.id, status:editingTrip?.status||"draft"
    };
    const result = editingTrip
      ? await supabase.from("trips").update(payload).eq("id",editingTrip.id).eq("company_id",company.id)
      : await supabase.from("trips").insert(payload);
    setSaving(false);
    if(result.error){setError(`Trip was not ${editingTrip?"updated":"saved"}: ${result.error.message}`);return;}
    setShowTrip(false);setEditingTrip(null);setTripDate(today());setEndDate(today());setOvertimeApplicable(false);setDriverExpenses("0");setDriverNotes("");setCustomerId("");setDriverId("");setVehicleId("");setTripName("");setRoute("");setOpeningKms("0");setClosingKms("0");setStartTime("");setEndTime("");setFixedAmount("0");setRatePerKm("0");setCharges("0");setDeductions("0");
    setToast(editingTrip?"Trip updated successfully.":"Trip saved successfully to your company database.");
    window.setTimeout(()=>setToast(""),4500);
    await loadWorkspace();
  }

  function editTrip(t:Trip){
    setEditingTrip(t);setTripDate(t.trip_date);setEndDate(t.end_date||t.trip_date);setOvertimeApplicable(Boolean(t.overtime_applicable));setDriverExpenses(String(t.driver_expenses||0));setDriverNotes(t.driver_notes||"");setCustomerId(t.customer_id||"");setDriverId(t.driver_id||"");setVehicleId(t.vehicle_id||"");setTripName(t.trip_name||"");setRoute(t.route_description);setOpeningKms(String(t.opening_kms??0));setClosingKms(String(t.closing_kms??t.total_kms??0));setStartTime(t.start_time||"");setEndTime(t.end_time||"");setFixedAmount(String(t.fixed_trip_amount??t.total_amount??0));setRatePerKm(String(t.rate_per_km??t.rate_per_trip??0));setCharges(String(t.additional_charges||0));setDeductions(String(t.deductions||0));setError("");setShowTrip(true);
  }
  async function approveTrip(t:Trip){
    if(!supabase||!company)return;
    if(t.status!="draft"&&t.status!="submitted")return;
    if(!confirm(`Approve trip ${t.route_description} for ${t.customers?.name||"this customer"}? Approved trips become available for invoicing.`))return;
    const {error}=await supabase.from("trips").update({status:"approved"}).eq("id",t.id).eq("company_id",company.id);
    if(error){setError(`Trip approval failed: ${error.message}`);return;}
    setToast("Trip approved and made available for invoicing.");window.setTimeout(()=>setToast(""),4500);await loadWorkspace();
  }

  async function deleteTrip(t:Trip){
    if(!supabase||!company||!confirm("Delete this trip record? This cannot be undone."))return;
    const {error}=await supabase.from("trips").delete().eq("id",t.id).eq("company_id",company.id);
    if(error){setError(`Trip could not be deleted: ${error.message}`);return;}
    setToast("Trip deleted.");await loadWorkspace();
  }
  if(loading)return <div className="loading">Loading FleetOS…</div>;
  if(!session)return <Login onSignedIn={setSession}/>;
  const userEmail=session.user.email||"User";
  const companyName=company?.display_name||company?.legal_name||"Company workspace";
  const filteredTrips=trips.filter(t=>`${t.trip_name||""} ${t.route_description} ${t.customers?.name||""}`.toLowerCase().includes(search.toLowerCase()));
  return <div className="app-shell">
    <aside className={`sidebar ${mobileOpen?"open":""}`}>
      <div className="brand">FLEET<span>OS</span></div>
      <div className="workspace"><Building2 size={20}/><div><strong>{companyName}</strong><small>Company workspace</small></div><ChevronDown size={15}/></div>
      <div className="nav-label">WORKSPACE</div>
      {nav.map(({name,icon:Icon})=><button key={name} className={`nav-item ${page===name?"active":""}`} onClick={()=>{setPage(name);setMobileOpen(false);}}><Icon size={19}/>{name}</button>)}
      <button className={`nav-item ${page==="Settings"?"active":""}`} onClick={()=>{setPage("Settings");setMobileOpen(false);}}><Settings size={19}/>Settings</button>
      <div className="side-bottom"><span>FleetOS · SaaS</span><button onClick={signOut}><LogOut size={17}/>Sign out</button></div>
    </aside>
    {mobileOpen&&<button className="scrim" onClick={()=>setMobileOpen(false)} aria-label="Close menu"/>}
    <main className="main-area">
      <header className="topbar"><button className="mobile-menu" onClick={()=>setMobileOpen(true)}><Menu/></button><div className="crumb">Workspace <span>/</span> {page}</div><div className="top-actions"><div className="notification-menu">
        <button className="icon-action" aria-label="Open notifications" aria-expanded={showNotifications} onClick={()=>setShowNotifications(v=>!v)}><Bell size={19}/>{(documentItems.length+emiDueItems.length)>0&&<i>{documentItems.length+emiDueItems.length}</i>}</button>
        {showNotifications&&<div className="notification-popover" role="dialog" aria-label="Notifications">
          <div className="notification-popover-head"><div><b>Notifications</b><small>{documentItems.length+emiDueItems.length} items need attention</small></div><button type="button" aria-label="Close notifications" onClick={()=>setShowNotifications(false)}><X size={17}/></button></div>
          <div className="notification-popover-list">
            {documentItems.length===0&&emiDueItems.length===0?<div className="notification-empty">You’re all caught up. No upcoming document or EMI alerts.</div>:<>
              {documentItems.map(item=><button type="button" className="notification-row" key={item.id} onClick={()=>{setPage(item.page);setShowNotifications(false);}}><span className="notification-row-icon"><FileWarning size={17}/></span><span><b>{item.kind} · {item.name}</b><small>{item.days<0?Math.abs(item.days)+" days overdue":item.days===0?"Expires today":"Expires in "+item.days+" days"}</small></span><ArrowUpRight size={15}/></button>)}
              {emiDueItems.map(item=><button type="button" className="notification-row" key={"emi-"+item.id} onClick={()=>{setPage("EMI Tracker");setShowNotifications(false);}}><span className="notification-row-icon"><Banknote size={17}/></span><span><b>EMI · {item.vehicle?.vehicle_number||item.account?.lender_name||"Loan payment"}</b><small>{item.days<0?Math.abs(item.days)+" days overdue":item.days===0?"Payment due today":"Payment due in "+item.days+" days"}</small></span><ArrowUpRight size={15}/></button>)}
            </>}
          </div>
        </div>}
      </div><button className="avatar-button" aria-label="Open profile management" onClick={()=>setShowProfile(true)}>{session.user.user_metadata?.avatar_url?<img src={String(session.user.user_metadata.avatar_url)} alt="Profile"/>:(String(session.user.user_metadata?.full_name||userEmail).slice(0,1).toUpperCase())}</button></div></header>
      <div className="content workspace-content">
        <div className="page-head"><div><div className="eyebrow">COMPANY WORKSPACE</div><h1>{page}</h1><p>{companyName}</p></div>{page==="Trips"&&<button className="primary" onClick={()=>{setEditingTrip(null);setTripDate(today());setEndDate(today());setOvertimeApplicable(false);setDriverExpenses("0");setDriverNotes("");setCustomerId("");setDriverId("");setVehicleId("");setTripName("");setRoute("");setOpeningKms("0");setClosingKms("0");setStartTime("");setEndTime("");setFixedAmount("0");setRatePerKm("0");setCharges("0");setDeductions("0");setError("");setShowTrip(true)}}><Plus size={17}/> Add trip</button>}</div>
        {error&&<div className="alert error"><AlertCircle size={17}/><span>{error}</span></div>}
        {!company ? <section className="panel"><h3>Workspace not available</h3><p>FleetOS could not identify an active company membership for this account.</p><button className="secondary" onClick={()=>void loadWorkspace()}><RefreshCw size={15}/> Retry</button></section> :
        page==="Dashboard" ? <>
          <section className="workspace-hero"><div className="workspace-hero-copy"><span className="hero-kicker"><i/> YOUR FLEET, IN MOTION</span><h2>Good to see you back.</h2><p>Every trip, vehicle and customer — organised in one place. Let’s keep your operations moving.</p><div className="hero-pills"><span><Route size={14}/> Trip operations</span><span><Truck size={14}/> Fleet overview</span><span><Activity size={14}/> Live workspace</span></div></div><div className="hero-illustration" aria-hidden="true"><div className="hero-orbit orbit-one"/><div className="hero-orbit orbit-two"/><div className="hero-route"><svg viewBox="0 0 340 190" role="presentation"><path className="route-line" d="M28 145 C70 145 72 54 135 54 S205 145 260 112 S292 60 318 48"/><circle cx="28" cy="145" r="7"/><circle cx="135" cy="54" r="7"/><circle cx="260" cy="112" r="7"/><circle cx="318" cy="48" r="7"/></svg><div className="hero-truck"><Truck size={34}/></div><div className="hero-pin pin-a"><Route size={16}/></div><div className="hero-pin pin-b"><MapPin size={16}/></div></div><div className="hero-float-card"><span className="float-dot"/><div><b>Fleet status</b><small>Workspace ready</small></div><strong>●</strong></div></div></section>
          <div className="dashboard-toolbar"><div><span className="dashboard-eyebrow">WORKSPACE OVERVIEW</span><p>Live operational snapshot for {company?.display_name||company?.legal_name||"your company"}.</p></div><button className="secondary" disabled={dashboardRefreshing} onClick={async()=>{setDashboardRefreshing(true);await loadWorkspace();setDashboardRefreshing(false);}}><RefreshCw size={15} className={dashboardRefreshing?"spin-icon":""}/> Refresh overview</button></div>
          <div className="stat-grid dashboard-stat-grid">
            <Stat label="Trips this month" value={String(currentMonthTrips.length)} icon={<Route/>} note={pendingTrips.length+" awaiting action"} onClick={()=>setPage("Trips")}/>
            <Stat label="Trip revenue this month" value={money(monthRevenue)} icon={<CircleDollarSign/>} note="Based on saved trip totals" onClick={()=>setPage("Trips")}/>
            <Stat label="Active fleet" value={String(activeVehicles)} icon={<Truck/>} note={vehicles.length+" vehicles registered"} onClick={()=>setPage("Vehicles")}/>
            <Stat label="Active drivers" value={String(activeDrivers)} icon={<Users/>} note={drivers.length+" drivers registered"} onClick={()=>setPage("Drivers")}/>
          </div>
          <div className="dashboard-finance-grid">
            <button className="dashboard-finance-card collection-card" onClick={()=>setPage("Payments")}><span className="finance-icon"><Banknote size={19}/></span><span><small>Payments collected this month</small><strong>{money(monthlyCollections)}</strong><em>Open payment register <ArrowUpRight size={13}/></em></span></button>
            <button className="dashboard-finance-card expense-card" onClick={()=>setPage("Expenses")}><span className="finance-icon"><Receipt size={19}/></span><span><small>Expenses this month</small><strong>{money(monthlyExpensesTotal)}</strong><em>Open expense register <ArrowUpRight/></em></span></button>
            <button className="dashboard-finance-card pending-card" onClick={()=>setPage("Trips")}><span className="finance-icon"><ClipboardList size={19}/></span><span><small>Trips awaiting approval</small><strong>{pendingTrips.length}</strong><em>Review trip entries <ArrowUpRight/></em></span></button>
          </div>
          <section className="panel" style={{marginTop:18}}><div className="panel-head"><div><div className="section-icon-title"><Truck size={18}/><h3>Vehicle-wise diesel & expense tracker</h3></div><p>This month’s recorded expenses grouped by vehicle, including driver-submitted diesel purchases.</p></div><button className="secondary" onClick={()=>setPage("Expenses")}>View all expenses <ArrowUpRight size={14}/></button></div><div className="table-wrap"><table><thead><tr><th>VEHICLE NUMBER</th><th>DIESEL EXPENSE</th><th>OTHER EXPENSES</th><th>TOTAL EXPENSE</th></tr></thead><tbody>{vehicles.map(v=>{const items=monthlyExpenses.filter((e:any)=>e.vehicle_id===v.id);const diesel=items.filter((e:any)=>String(e.category||"").toLowerCase()==="diesel").reduce((n:number,e:any)=>n+Number(e.amount||0),0);const other=items.filter((e:any)=>String(e.category||"").toLowerCase()!=="diesel").reduce((n:number,e:any)=>n+Number(e.amount||0),0);return <tr key={v.id}><td><b>{v.vehicle_number}</b></td><td>{money(diesel)}</td><td>{money(other)}</td><td><b>{money(diesel+other)}</b></td></tr>;})}{!vehicles.length&&<tr><td colSpan={4} className="empty">Add vehicles to view expense tracking.</td></tr>}</tbody></table></div></section>
          <div className="dashboard-tracker-grid">
            <section className="panel dashboard-tracker-panel"><div className="panel-head"><div><div className="section-icon-title"><ShieldCheck size={18}/><h3>Vehicle & driver document tracker</h3></div><p>Documents expiring within the next 30 days or already expired</p></div><button className="secondary" onClick={()=>setPage("Vehicles")}>Manage fleet</button></div>
              <div className="tracker-summary"><span className="summary-danger"><b>{documentItems.filter(x=>x.days<0).length}</b> Expired</span><span className="summary-warning"><b>{documentItems.filter(x=>x.days>=0).length}</b> Due soon</span><span className="summary-neutral"><b>{trackedDocumentCount}</b> Tracked documents</span></div>
              <div className="tracker-list">{documentItems.length?documentItems.slice(0,7).map(item=><button type="button" className="tracker-row tracker-action-row" key={item.id} onClick={()=>setPage(item.page)}><span className="tracker-symbol"><FileWarning size={16}/></span><span className="tracker-main"><b>{item.name}</b><small>{item.kind}</small></span><span className={"tracker-date "+(item.days<0?"is-overdue":item.days<=7?"is-due":"")}>{item.days<0?Math.abs(item.days)+" days overdue":item.days===0?"Due today":item.days+" days left"}<small>{new Date((item.date as string)+"T00:00:00").toLocaleDateString("en-IN")}</small></span></button>):<div className="tracker-empty"><CheckCircle2 size={19}/> No document expiries in the next 30 days. Add expiry dates in Vehicles and Drivers to track them here.</div>}</div>
            </section>
            <section className="panel dashboard-tracker-panel"><div className="panel-head"><div><div className="section-icon-title"><CalendarDays size={18}/><h3>Vehicle EMI tracker</h3></div><p>Upcoming and overdue instalments for active vehicle loans</p></div><button className="secondary" onClick={()=>setPage("EMI Tracker")}>Open EMI tracker</button></div>
              <div className="tracker-summary"><span className="summary-danger"><b>{overdueEmis.length}</b> Overdue</span><span className="summary-warning"><b>{upcomingEmis.length}</b> Upcoming</span><span className="summary-neutral"><b>{emiAccounts.length}</b> Active loans</span></div>
              <div className="tracker-list">{emiDueItems.length?emiDueItems.slice(0,7).map(item=><button type="button" className="tracker-row tracker-action-row" key={item.id} onClick={()=>setPage("EMI Tracker")}><span className="tracker-symbol emi-symbol"><CalendarDays size={16}/></span><span className="tracker-main"><b>{item.vehicle?.vehicle_number||"Vehicle"}</b><small>{item.account?.lender_name||"Vehicle loan"} · {money(item.amount)}</small></span><span className={"tracker-date "+(item.days<0?"is-overdue":item.days<=7?"is-due":"")}>{item.days<0?Math.abs(item.days)+" days overdue":item.days===0?"Due today":item.days+" days left"}<small>{new Date(item.due_date+"T00:00:00").toLocaleDateString("en-IN")}</small></span></button>):<div className="tracker-empty"><CheckCircle2 size={19}/> No unpaid instalments due in the next 30 days.</div>}</div>
            </section>
          </div>
          <button type="button" className="dashboard-invoice-strip" onClick={()=>setPage("Invoices")}><span className="invoice-strip-icon"><FileText size={19}/></span><span className="invoice-strip-copy"><b>Invoice & receivables overview</b><small>{outstandingInvoices.length} outstanding invoices · Review customer billing and payment status</small></span><strong>{money(outstandingInvoiceValue)}</strong><span className="invoice-strip-link">Open invoices <ArrowUpRight size={14}/></span></button>
          <section className="panel dashboard-trips-panel"><div className="panel-head"><div><div className="section-icon-title"><Route size={18}/><h3>Recent trips</h3></div><p>Latest saved trip entries and approval status</p></div><button className="secondary" onClick={()=>setPage("Trips")}>View all trips</button></div><TripTable trips={trips.slice(0,8)} drivers={drivers} vehicles={vehicles} onRowClick={()=>setPage("Trips")}/></section>
        </> : page==="Trips" ? <section className="panel"><div className="panel-head"><div><h3>Trip register</h3><p>Saved to Supabase · Kilometre-based trip billing</p></div><button className="secondary" onClick={()=>void loadWorkspace()}><RefreshCw size={15}/> Refresh</button></div><div className="search"><Search size={17}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search route or customer"/></div><TripTable trips={filteredTrips} drivers={drivers} vehicles={vehicles} onEdit={editTrip} onDelete={deleteTrip} onApprove={approveTrip}/></section>
        : page==="Settings" ? <>
          <section className="panel settings-panel"><h3>Workspace settings</h3><p><b>Company:</b> {companyName}</p><p><b>Signed in as:</b> {userEmail}</p><p><b>Supabase:</b> {configReady?"Connected":"Configuration incomplete"}</p><p className="muted">Company data is loaded using your authenticated company membership. Database access remains governed by your Supabase row-level security policies.</p></section>
          <section className="panel notification-settings-panel"><div className="panel-head"><div><h3>Email notifications</h3><p>Choose where this workspace should receive automatic alerts.</p></div><span className="notification-icon"><Bell size={19}/></span></div>
            <form onSubmit={saveNotificationSettings}>
              <label className="notification-email-field">Notification email address<input type="email" value={notificationEmail} onChange={e=>setNotificationEmail(e.target.value)} placeholder="alerts@yourcompany.com"/></label>
              <label className="notification-toggle"><span><b>Vehicle document alerts</b><small>Insurance, fitness, permit, PUC, road tax and national permit expiry reminders.</small></span><input type="checkbox" checked={vehicleEmailEnabled} onChange={e=>setVehicleEmailEnabled(e.target.checked)}/></label>
              <label className="notification-toggle"><span><b>EMI payment reminders</b><small>Upcoming and overdue instalments for this workspace's active vehicle loans.</small></span><input type="checkbox" checked={emiEmailEnabled} onChange={e=>setEmiEmailEnabled(e.target.checked)}/></label>
              <p className="muted notification-footnote">Alerts are sent only for this company workspace. Reminder schedules are managed by FleetOS.</p>
              {notificationNotice&&<div className={`alert ${notificationNotice.startsWith("Email notification settings saved")?"success":"error"}`}>{notificationNotice}</div>}
              <button className="primary" disabled={notificationBusy}>{notificationBusy?"Saving…":"Save notification settings"}</button>
            </form>
          </section>
          <section className="panel settings-panel"><button className="secondary" onClick={signOut}><LogOut size={16}/> Sign out</button></section>
        </>
        : <Suspense fallback={<section className="module-skeleton"><div className="skeleton-line"/><div className="skeleton-grid"><i/><i/><i/></div><div className="skeleton-panel"/></section>}><WorkspaceModules page={page} company={company} userId={session.user.id} customers={customers} vehicles={vehicles} trips={trips} onChanged={()=>void loadWorkspace()}/></Suspense>}
      </div>
    </main>
    {showProfile&&<ProfileManager session={session} onClose={()=>setShowProfile(false)} onSessionUpdated={setSession}/>}
    {showTrip&&<div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget&&!saving)setShowTrip(false)}}><section className="modal"><button className="close" onClick={()=>!saving&&setShowTrip(false)}><X/></button><div className="eyebrow">TRIP MANAGEMENT</div><h2>{editingTrip?"Edit trip":"Add new trip"}</h2><form onSubmit={addTrip}>
      <div className="form-row"><div><label>Start trip date *</label><input type="date" required value={tripDate} onChange={e=>{setTripDate(e.target.value);if(endDate<e.target.value)setEndDate(e.target.value);}}/></div><div><label>End trip date *</label><input type="date" required min={tripDate} value={endDate} onChange={e=>setEndDate(e.target.value)}/></div></div>
      <label>Customer (optional)</label><select value={customerId} onChange={e=>setCustomerId(e.target.value)}><option value="">Select customer</option>{customers.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select>
      <div className="form-row"><div><label>Driver (optional)</label><select value={driverId} onChange={e=>setDriverId(e.target.value)}><option value="">Select driver</option>{drivers.filter(d=>d.status==="active").map(d=><option key={d.id} value={d.id}>{d.full_name}{d.phone?` · ${d.phone}`:""}</option>)}</select>{drivers.filter(d=>d.status==="active").length===0&&<small className="muted">No active drivers found. Add or activate a driver in Drivers.</small>}</div><div><label>Vehicle (optional)</label><select value={vehicleId} onChange={e=>setVehicleId(e.target.value)}><option value="">Select vehicle</option>{vehicles.filter(v=>v.status==="active").map(v=><option key={v.id} value={v.id}>{v.vehicle_number}{v.make_model?` · ${v.make_model}`:""}</option>)}</select>{vehicles.filter(v=>v.status==="active").length===0&&<small className="muted">No active vehicles found. Add or activate a vehicle in Vehicles.</small>}</div></div>
      <label>Trip name / category *</label><input required value={tripName} onChange={e=>setTripName(e.target.value)} placeholder="e.g. Fixed Trips, Adhoc Trips"/>
      <label>Route description *</label><input required value={route} onChange={e=>setRoute(e.target.value)} placeholder="e.g. Bengaluru to Goa"/>
      <div className="form-row"><div><label>Opening KM *</label><input type="number" min="0" step="0.1" required value={openingKms} onChange={e=>setOpeningKms(e.target.value)}/></div><div><label>Closing KM *</label><input type="number" min="0" step="0.1" required value={closingKms} onChange={e=>setClosingKms(e.target.value)}/></div></div>
      <div className="form-row"><div><label>Start time</label><input type="time" value={startTime} onChange={e=>setStartTime(e.target.value)}/></div><div><label>End time</label><input type="time" value={endTime} onChange={e=>setEndTime(e.target.value)}/></div></div>
      <div className="total-preview"><span>Total kilometres travelled</span><strong>{calculatedKms.toLocaleString("en-IN")} KM</strong></div>
      <div className="total-preview overtime-control"><label style={{display:"flex",alignItems:"center",gap:10,cursor:"pointer",margin:0}}><input type="checkbox" checked={overtimeApplicable} onChange={e=>setOvertimeApplicable(e.target.checked)} style={{width:18,height:18}}/><strong>Overtime applicable</strong></label><div><strong>{overtimeApplicable?`${appliedOvertimeHours} hours · ${money(appliedOvertimeAmount)}`:"Overtime not applied"}</strong></div><small>{startTime&&endTime?`${Math.floor(overtime.durationMinutes/60)} hours ${overtime.durationMinutes%60} minutes recorded · ₹100 per completed hour after 12 hours`:"Enter start/end dates and times. ₹100 per completed hour after 12 hours."}</small></div>
      <div className="form-row"><div><label>Fixed trip amount (₹) *</label><input type="number" min="0" step="0.01" required value={fixedAmount} onChange={e=>setFixedAmount(e.target.value)}/></div><div><label>Rate per KM (₹) *</label><input type="number" min="0" step="0.01" required value={ratePerKm} onChange={e=>setRatePerKm(e.target.value)}/></div></div>
      <div className="form-row"><div><label>Additional charges (₹)</label><input type="number" min="0" step="0.01" value={charges} onChange={e=>setCharges(e.target.value)}/></div><div><label>Deductions (₹)</label><input type="number" min="0" step="0.01" value={deductions} onChange={e=>setDeductions(e.target.value)}/></div></div>
      <div className="form-row"><div><label>Driver expenses (₹)</label><input type="number" min="0" step="0.01" value={driverExpenses} onChange={e=>setDriverExpenses(e.target.value)}/></div><div><label>Driver notes</label><input value={driverNotes} onChange={e=>setDriverNotes(e.target.value)} placeholder="Toll, fuel, trip notes…"/></div></div>
      <div className="total-preview"><span>Calculated trip total</span><strong>{money(tripPreview)}</strong><small>{money(Number(fixedAmount)||0)} fixed + {calculatedKms.toLocaleString("en-IN")} KM × {money(Number(ratePerKm)||0)} per KM + {money(appliedOvertimeAmount)} overtime</small></div>
      <div className="modal-actions"><button type="button" className="secondary" disabled={saving} onClick={()=>setShowTrip(false)}>Cancel</button><button className="primary" disabled={saving}>{saving?"Saving to database…":editingTrip?"Update trip":"Save trip"}</button></div>
    </form></section></div>}
    {toast&&<div className="toast">{toast}</div>}
  </div>;
}
function Stat({label,value,icon,note,onClick}:{label:string;value:string;icon:any;note:string;onClick?:()=>void}){return <button type="button" className="stat-card stat-action" onClick={onClick}><div className="stat-top"><span>{label}</span><i>{icon}</i></div><strong>{value}</strong><small>{note}</small></button>}
function TripTable({trips,drivers=[],vehicles=[],onEdit,onDelete,onApprove,onRowClick}:{trips:Trip[];drivers?:Driver[];vehicles?:Vehicle[];onEdit?:(t:Trip)=>void;onDelete?:(t:Trip)=>void;onApprove?:(t:Trip)=>void;onRowClick?:()=>void}){return <div className="table-wrap"><table><thead><tr><th>START / END DATE</th><th>TRIP NAME / CATEGORY</th><th>ROUTE DESCRIPTION</th><th>CUSTOMER</th><th>DRIVER</th><th>VEHICLE</th><th>TOTAL KM</th><th>START / END</th><th>OT</th><th>DRIVER EXPENSES</th><th>FIXED AMOUNT</th><th>RATE / KM</th><th>TOTAL</th><th>STATUS</th>{onEdit&&<th>ACTIONS</th>}</tr></thead><tbody>{trips.length===0?<tr><td colSpan={onEdit?15:14} className="empty">No trips recorded yet.</td></tr>:trips.map(t=><tr key={t.id} className={onRowClick?"dashboard-trip-row":""} onClick={onRowClick} onKeyDown={e=>{if(onRowClick&&(e.key==="Enter"||e.key===" ")){e.preventDefault();onRowClick();}}} tabIndex={onRowClick?0:undefined} role={onRowClick?"button":undefined}><td>{new Date(t.trip_date+"T00:00:00").toLocaleDateString("en-IN")}{t.end_date&&t.end_date!==t.trip_date?` – ${new Date(t.end_date+"T00:00:00").toLocaleDateString("en-IN")}`:""}</td><td>{t.trip_name||"Uncategorised"}</td><td>{t.route_description}</td><td>{t.customers?.name||"—"}</td><td>{drivers.find(d=>d.id===t.driver_id)?.full_name||"—"}</td><td>{vehicles.find(v=>v.id===t.vehicle_id)?.vehicle_number||"—"}</td><td>{t.total_kms!=null?`${Number(t.total_kms).toLocaleString("en-IN")} KM`:Number(t.number_of_trips)}</td><td>{t.start_time||t.end_time?`${t.start_time||"—"} / ${t.end_time||"—"}`:"—"}</td><td>{t.overtime_applicable?`${Number(t.overtime_hours||0)}h · ${money(Number(t.overtime_hours||0)*100)}`:"—"}</td><td title={t.driver_notes||undefined}>{Number(t.driver_expenses)>0?money(Number(t.driver_expenses)):"—"}</td><td>{t.fixed_trip_amount!=null?money(Number(t.fixed_trip_amount)):"—"}</td><td>{money(Number(t.rate_per_km??t.rate_per_trip))}</td><td><b>{money(Number(t.total_amount))}</b></td><td><span className="status">{t.status}</span></td>{onEdit&&<td>{(t.status==="draft"||t.status==="submitted")&&<button className="primary table-action" onClick={()=>onApprove?.(t)}>Approve</button>} <button className="secondary table-action" disabled={t.status==="invoiced"||t.status==="cancelled"} onClick={()=>onEdit(t)}>Edit</button> <button className="secondary table-action danger-action" disabled={t.status==="invoiced"} onClick={()=>onDelete?.(t)}>Delete</button></td>}</tr>)}</tbody></table></div>}
function SimpleTable({headers,rows,empty}:{headers:string[];rows:string[][];empty:string}){return <div className="table-wrap"><table><thead><tr>{headers.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{rows.length===0?<tr><td className="empty" colSpan={headers.length}>{empty}</td></tr>:rows.map((r,i)=><tr key={i}>{r.map((v,j)=><td key={j}>{v}</td>)}</tr>)}</tbody></table></div>}
export default App;

