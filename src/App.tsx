import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import {
  LayoutDashboard, Route, Users, Truck, FileText, Wallet, Receipt,
  UserRound, Activity, Settings, Bell, LogOut, Plus, Search, Menu, X,
  CircleDollarSign, AlertCircle, Building2, ChevronDown, RefreshCw
} from "lucide-react";
import { configProblem, configReady, supabase } from "./supabase";
import type { Session } from "@supabase/supabase-js";
import WorkspaceModules from "./WorkspaceModules";
import EMINotificationSettings from "./EMINotificationSettings";
import EmailNotificationSettings from "./EmailNotificationSettings";
import ProfileManager from "./ProfileManager";

type Page = "Dashboard" | "Trips" | "Customers" | "Vehicles" | "Invoices" | "Payments" | "Expenses" | "Drivers" | "EMI Tracker" | "Settings";
type Company = { id: string; display_name: string; legal_name: string };
type Customer = { id: string; name: string; phone: string | null; email: string | null; gstin: string | null; status: string };
type Vehicle = { id: string; vehicle_number: string; vehicle_type: string | null; make_model: string | null; status: string };
type Trip = {
  id: string; trip_date: string; customer_id: string | null; trip_name?: string | null; route_description: string;
  number_of_trips: number; rate_per_trip: number; additional_charges: number;
  deductions: number; total_amount: number; status: string;
  opening_kms?: number | null; closing_kms?: number | null; total_kms?: number | null;
  start_time?: string | null; end_time?: string | null; end_date?: string | null; fixed_trip_amount?: number | null; rate_per_km?: number | null; driver_id?: string | null; vehicle_id?: string | null; overtime_applicable?: boolean; overtime_hours?: number;
  customers?: { name: string } | null;
};
const nav: {name:Page; icon:any}[] = [
  {name:"Dashboard",icon:LayoutDashboard},{name:"Trips",icon:Route},{name:"Customers",icon:Users},
  {name:"Vehicles",icon:Truck},{name:"Invoices",icon:FileText},{name:"Payments",icon:Wallet},
  {name:"Expenses",icon:Receipt},{name:"Drivers",icon:UserRound},{name:"EMI Tracker",icon:Activity}
];
const money = (v:number) => new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:2}).format(Number(v||0));
const today = () => new Date().toLocaleDateString("en-CA");

function Login({onSignedIn}:{onSignedIn:(s:Session)=>void}) {
  const [email,setEmail]=useState(""); const [password,setPassword]=useState("");
  const [mode,setMode]=useState<"signin"|"signup">("signin");
  const [busy,setBusy]=useState(false); const [error,setError]=useState(""); const [notice,setNotice]=useState(""); const [mfaFactor,setMfaFactor]=useState(""); const [mfaChallenge,setMfaChallenge]=useState(""); const [mfaCode,setMfaCode]=useState("");
  async function submit(e:FormEvent) {
    e.preventDefault(); setError(""); setNotice("");
    if(!supabase){setError(configProblem || "Supabase configuration is missing.");return;}
    setBusy(true);
    try {
      const result = mode==="signin"
        ? await supabase.auth.signInWithPassword({email:email.trim(),password})
        : await supabase.auth.signUp({email:email.trim(),password,options:{emailRedirectTo:"https://balusolutions.in/signup/?verified=1"}});
      if(result.error) throw result.error;
      if(result.data.session){const {data:aal,error:aalError}=await supabase.auth.mfa.getAuthenticatorAssuranceLevel();if(aalError)throw aalError;if(aal.nextLevel==="aal2"&&aal.currentLevel!=="aal2"){const {data:factors,error:factorError}=await supabase.auth.mfa.listFactors();if(factorError)throw factorError;const factor=factors.totp.find(x=>x.status==="verified");if(!factor)throw new Error("Two-step verification is required but no verified authenticator is configured. Contact support.");const {data:challenge,error:challengeError}=await supabase.auth.mfa.challenge({factorId:factor.id});if(challengeError)throw challengeError;setMfaFactor(factor.id);setMfaChallenge(challenge.id);setNotice("Enter the six-digit code from your authenticator app.");}else onSignedIn(result.data.session);}
      else setNotice("Account request submitted. Check your email for the verification link, then sign in.");
    } catch(err:any) { setError(err?.message || "Unable to sign in. Check your connection and Supabase settings."); }
    finally { setBusy(false); }
  }
  return <main className="login-wrap"><section className="login-card">
    <div className="brand login-brand">FLEET<span>OS</span></div>
    <div className="eyebrow">TRANSPORT MANAGEMENT PLATFORM</div>
    <h1>{mode==="signin"?"Welcome back":"Create your account"}</h1>
    <p className="muted">Sign in to your company workspace.</p>
    {!configReady && <div className="alert error"><AlertCircle size={17}/><span>{configProblem}. Add both values to your .env file and restart the app.</span></div>}
    <form onSubmit={submit}>
      <label>Email address</label><input type="email" required autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@company.com"/>
      <label>Password</label><input type="password" required minLength={6} autoComplete={mode==="signin"?"current-password":"new-password"} value={password} onChange={e=>setPassword(e.target.value)} placeholder="Enter your password"/>
      <button className="primary full" disabled={busy||!configReady}>{busy?"Please wait…":mode==="signin"?"Sign in":"Create account"}</button>
    </form>
    {mfaChallenge&&<form onSubmit={async e=>{e.preventDefault();if(!supabase){setError("Supabase configuration is missing.");return;}setBusy(true);setError("");const {error}=await supabase.auth.mfa.verify({factorId:mfaFactor,challengeId:mfaChallenge,code:mfaCode.trim()});setBusy(false);if(error){setError(error.message);return;}const {data}=await supabase.auth.getSession();setMfaChallenge("");setMfaCode("");if(data.session)onSignedIn(data.session);}}><label>Authenticator code</label><input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={mfaCode} onChange={e=>setMfaCode(e.target.value.replace(/\\D/g,"").slice(0,6))} placeholder="6-digit code" required/><button className="primary full" disabled={busy||mfaCode.length!==6}>{busy?"Verifying…":"Verify and sign in"}</button></form>}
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
  const [showNotificationPanel,setShowNotificationPanel]=useState(false);
  const [toast,setToast]=useState("");
  const [error,setError]=useState("");
  const [company,setCompany]=useState<Company|null>(null);
  const [customers,setCustomers]=useState<Customer[]>([]);
  const [vehicles,setVehicles]=useState<Vehicle[]>([]);
  const [drivers,setDrivers]=useState<{id:string;full_name:string}[]>([]);
  const [trips,setTrips]=useState<Trip[]>([]);
  const [showTrip,setShowTrip]=useState(false);
  const [editingTrip,setEditingTrip]=useState<Trip|null>(null);
  const [tripDate,setTripDate]=useState(today());
  const [endDate,setEndDate]=useState(today());
  const [driverId,setDriverId]=useState("");
  const [vehicleId,setVehicleId]=useState("");
  const [overtimeApplicable,setOvertimeApplicable]=useState(false);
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

    const [customerRes, vehicleRes, driverRes, tripRes] = await Promise.all([
      supabase.from("customers").select("id,name,phone,email,gstin,status").eq("company_id",co.id).order("name"),
      supabase.from("vehicles").select("id,vehicle_number,vehicle_type,make_model,status").eq("company_id",co.id).order("vehicle_number"),
      supabase.from("drivers").select("id,full_name").eq("company_id",co.id).eq("status","active").order("full_name"),
      supabase.from("trips").select("id,trip_date,end_date,driver_id,vehicle_id,overtime_applicable,overtime_hours,customer_id,trip_name,route_description,number_of_trips,rate_per_trip,additional_charges,deductions,total_amount,status,opening_kms,closing_kms,total_kms,start_time,end_time,fixed_trip_amount,rate_per_km,customers!trips_company_id_customer_id_fkey(name)").eq("company_id",co.id).order("trip_date",{ascending:false}).limit(500)
    ]);
    if (customerRes.error) setError(`Customers: ${customerRes.error.message}`);
    else setCustomers((customerRes.data||[]) as Customer[]);
    if (vehicleRes.error) setError(`Vehicles: ${vehicleRes.error.message}`);
    else setVehicles((vehicleRes.data||[]) as Vehicle[]);
    if (driverRes.error) setError(`Drivers: ${driverRes.error.message}`);
    else setDrivers((driverRes.data||[]) as {id:string;full_name:string}[]);
    if (tripRes.error) setError(`Trips: ${tripRes.error.message}`);
    else setTrips((tripRes.data||[]) as unknown as Trip[]);
  },[session?.user?.id]);

  useEffect(()=>{ if(session) void loadWorkspace(); else {setCompany(null);setTrips([]);} },[session,loadWorkspace]);

  const currentMonthTrips = trips.filter(t=>t.trip_date.slice(0,7)===today().slice(0,7));
  const monthRevenue = currentMonthTrips.reduce((sum,t)=>sum+Number(t.total_amount||0),0);
  const calculatedKms=Math.max(0,(Number(closingKms)||0)-(Number(openingKms)||0));
  const tripDurationHours = startTime && endTime ? Math.max(0,(new Date(`${endDate||tripDate}T${endTime}`).getTime()-new Date(`${tripDate}T${startTime}`).getTime())/3600000) : 0;
  const overtimeHours = overtimeApplicable ? Math.max(0,Math.floor(tripDurationHours-12)) : 0;
  const overtimeAmount = overtimeHours*100;
  const tripPreview = Math.max(0,Number(fixedAmount)||0)+(calculatedKms*Math.max(0,Number(ratePerKm)||0))+overtimeAmount+(Math.max(0,Number(charges)||0))-(Math.max(0,Number(deductions)||0));

  async function signOut(){await supabase?.auth.signOut();setSession(null);}
  async function addTrip(e:FormEvent){
    e.preventDefault();
    if(!supabase||!company||!session)return;
    if(!route.trim() || !Number.isFinite(Number(openingKms)) || !Number.isFinite(Number(closingKms)) || Number(closingKms)<Number(openingKms) || Number(fixedAmount)<0 || Number(ratePerKm)<0 || Number(charges)<0 || Number(deductions)<0){setError("Enter a route, valid kilometre readings (closing KM must be greater than or equal to opening KM), and non-negative amounts.");return;}
    setSaving(true);setError("");
    const payload = {
      company_id:company.id, trip_date:tripDate, end_date:endDate||tripDate, driver_id:driverId||null, vehicle_id:vehicleId||null, overtime_applicable:overtimeApplicable, overtime_hours:overtimeHours, customer_id:customerId||null,
      trip_name:tripName.trim()||"Uncategorised", route_description:route.trim(), number_of_trips:1,
      rate_per_trip:Number(ratePerKm), opening_kms:Number(openingKms), closing_kms:Number(closingKms),
      total_kms:calculatedKms, start_time:startTime||null, end_time:endTime||null,
      fixed_trip_amount:Number(fixedAmount), rate_per_km:Number(ratePerKm), total_amount:tripPreview,
      additional_charges:Number(charges), deductions:Number(deductions), created_by:session.user.id, status:editingTrip?.status||"draft"
    };
    const result = editingTrip
      ? await supabase.from("trips").update(payload).eq("id",editingTrip.id).eq("company_id",company.id)
      : await supabase.from("trips").insert(payload);
    setSaving(false);
    if(result.error){setError(`Trip was not ${editingTrip?"updated":"saved"}: ${result.error.message}`);return;}
    setShowTrip(false);setEditingTrip(null);setTripDate(today());setEndDate(today());setDriverId("");setVehicleId("");setOvertimeApplicable(false);setCustomerId("");setTripName("");setRoute("");setOpeningKms("0");setClosingKms("0");setStartTime("");setEndTime("");setFixedAmount("0");setRatePerKm("0");setCharges("0");setDeductions("0");
    setToast(editingTrip?"Trip updated successfully.":"Trip saved successfully to your company database.");
    window.setTimeout(()=>setToast(""),4500);
    await loadWorkspace();
  }

  function editTrip(t:Trip){
    setEditingTrip(t);setTripDate(t.trip_date);setEndDate(t.end_date||t.trip_date);setDriverId(t.driver_id||"");setVehicleId(t.vehicle_id||"");setOvertimeApplicable(!!t.overtime_applicable);setCustomerId(t.customer_id||"");setTripName(t.trip_name||"");setRoute(t.route_description);setOpeningKms(String(t.opening_kms??0));setClosingKms(String(t.closing_kms??t.total_kms??0));setStartTime(t.start_time||"");setEndTime(t.end_time||"");setFixedAmount(String(t.fixed_trip_amount??t.total_amount??0));setRatePerKm(String(t.rate_per_km??t.rate_per_trip??0));setCharges(String(t.additional_charges||0));setDeductions(String(t.deductions||0));setError("");setShowTrip(true);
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
      <header className="topbar"><button className="mobile-menu" onClick={()=>setMobileOpen(true)}><Menu/></button><div className="crumb">Workspace <span>/</span> {page}</div><div className="top-actions"><button type="button" className="top-notification-button" onClick={()=>{setPage("Dashboard");setShowNotificationPanel(v=>!v);}} aria-label="Open workspace notifications" aria-expanded={showNotificationPanel} title="Workspace notifications"><Bell size={19}/></button><button className="avatar profile-avatar-button" onClick={()=>setShowProfile(true)} title="My profile" aria-label="Open my profile">{userEmail.slice(0,1).toUpperCase()}</button></div></header>
      <div className="content">
        <div className="page-head"><div><div className="eyebrow">COMPANY WORKSPACE</div><h1>{page}</h1><p>{companyName}</p></div>{page==="Trips"&&<button className="primary" onClick={()=>{setEditingTrip(null);setTripDate(today());setCustomerId("");setTripName("");setRoute("");setOpeningKms("0");setClosingKms("0");setStartTime("");setEndTime("");setFixedAmount("0");setRatePerKm("0");setCharges("0");setDeductions("0");setError("");setShowTrip(true)}}><Plus size={17}/> Add trip</button>}</div>
        {error&&<div className="alert error"><AlertCircle size={17}/><span>{error}</span></div>}
        {!company ? <section className="panel"><h3>Workspace not available</h3><p>FleetOS could not identify an active company membership for this account.</p><button className="secondary" onClick={()=>void loadWorkspace()}><RefreshCw size={15}/> Retry</button></section> :
        page==="Dashboard" ? <>
          <div className="stat-grid">
            <Stat label="Trips this month" value={String(currentMonthTrips.length)} icon={<Route/>} note="Open trip register" onClick={()=>setPage("Trips")}/>
            <Stat label="Trip revenue this month" value={money(monthRevenue)} icon={<CircleDollarSign/>} note="View invoices" onClick={()=>setPage("Invoices")}/>
            <Stat label="Customers" value={String(customers.length)} icon={<Users/>} note="Open customer register" onClick={()=>setPage("Customers")}/>
            <Stat label="Vehicles" value={String(vehicles.length)} icon={<Truck/>} note="Open vehicle register" onClick={()=>setPage("Vehicles")}/>
            <Stat label="Drivers" value={String(drivers.length)} icon={<UserRound/>} note="Open driver register" onClick={()=>setPage("Drivers")}/>
            <Stat label="Trips in progress" value={String(trips.filter(t=>t.status==="in_progress").length)} icon={<Activity/>} note="Monitor active trips" onClick={()=>setPage("Trips")}/>
            <Stat label="Awaiting approval" value={String(trips.filter(t=>t.status==="submitted").length)} icon={<Bell/>} note="Review driver submissions" onClick={()=>setPage("Trips")}/>
            <Stat label="Pending invoices" value={String(trips.filter(t=>t.status==="approved").length)} icon={<FileText/>} note="Approved trips to invoice" onClick={()=>setPage("Invoices")}/>
          </div>
          <DashboardNotifications company={company} trips={trips} onNavigate={setPage} externallyOpen={showNotificationPanel} onOpenChange={setShowNotificationPanel}/>
          <section className="panel"><div className="panel-head"><div><h3>Recent trips</h3><p>Latest saved trip entries for your workspace</p></div><button className="secondary" onClick={()=>setPage("Trips")}>View trips</button></div><TripTable trips={trips.slice(0,8)}/></section>
        </> : page==="Trips" ? <section className="panel"><div className="panel-head"><div><h3>Trip register</h3><p>Saved to Supabase · Kilometre-based trip billing</p></div><button className="secondary" onClick={()=>void loadWorkspace()}><RefreshCw size={15}/> Refresh</button></div><div className="search"><Search size={17}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search route or customer"/></div><TripTable trips={filteredTrips} onEdit={editTrip} onDelete={deleteTrip} onApprove={approveTrip}/></section>
        : page==="Settings" ? <div className="module-stack"><section className="panel settings-panel"><h3>Workspace settings</h3><p><b>Company:</b> {companyName}</p><p><b>Signed in as:</b> {userEmail}</p><p><b>Supabase:</b> {configReady?"Connected":"Configuration incomplete"}</p><p className="muted">Company data is loaded using your authenticated company membership. Database access remains governed by your Supabase row-level security policies.</p><button className="secondary" onClick={signOut}><LogOut size={16}/> Sign out</button></section><EMINotificationSettings company={company}/><EmailNotificationSettings company={company}/></div>
        : <WorkspaceModules page={page} company={company} userId={session.user.id} customers={customers} vehicles={vehicles} trips={trips} onChanged={()=>void loadWorkspace()}/>}
      </div>
    </main>
    {showTrip&&<div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget&&!saving)setShowTrip(false)}}><section className="modal"><button className="close" onClick={()=>!saving&&setShowTrip(false)}><X/></button><div className="eyebrow">TRIP MANAGEMENT</div><h2>{editingTrip?"Edit trip":"Add new trip"}</h2><form onSubmit={addTrip}>
      <label>Trip date *</label><input type="date" required value={tripDate} onChange={e=>setTripDate(e.target.value)}/>
      <div className="form-row"><div><label>Trip start date *</label><input type="date" required value={tripDate} onChange={e=>setTripDate(e.target.value)}/></div><div><label>Trip end date *</label><input type="date" required min={tripDate} value={endDate} onChange={e=>setEndDate(e.target.value)}/></div></div>
      <div className="form-row"><div><label>Assign driver</label><select value={driverId} onChange={e=>setDriverId(e.target.value)}><option value="">Select driver</option>{drivers.map(d=><option key={d.id} value={d.id}>{d.full_name}</option>)}</select></div><div><label>Assign vehicle</label><select value={vehicleId} onChange={e=>setVehicleId(e.target.value)}><option value="">Select vehicle</option>{vehicles.map(v=><option key={v.id} value={v.id}>{v.vehicle_number}</option>)}</select></div></div>
      <label>Customer (optional)</label><select value={customerId} onChange={e=>setCustomerId(e.target.value)}><option value="">Select customer</option>{customers.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select>
      <label>Trip name / category *</label><input required value={tripName} onChange={e=>setTripName(e.target.value)} placeholder="e.g. Fixed Trips, Adhoc Trips"/>
      <label>Route description *</label><input required value={route} onChange={e=>setRoute(e.target.value)} placeholder="e.g. Bengaluru to Goa"/>
      <div className="form-row"><div><label>Opening KM *</label><input type="number" min="0" step="0.1" required value={openingKms} onChange={e=>setOpeningKms(e.target.value)}/></div><div><label>Closing KM *</label><input type="number" min="0" step="0.1" required value={closingKms} onChange={e=>setClosingKms(e.target.value)}/></div></div>
      <div className="form-row"><div><label>Start time</label><input type="time" value={startTime} onChange={e=>setStartTime(e.target.value)}/></div><div><label>End time</label><input type="time" value={endTime} onChange={e=>setEndTime(e.target.value)}/></div></div>
      <div className="total-preview"><span>Total kilometres travelled</span><strong>{calculatedKms.toLocaleString("en-IN")} KM</strong></div>
      <label style={{display:"flex",gap:10,alignItems:"center"}}><input type="checkbox" checked={overtimeApplicable} onChange={e=>setOvertimeApplicable(e.target.checked)}/> Overtime applicable (₹100 per completed hour after 12 hours)</label><div className="total-preview"><span>Trip duration: {tripDurationHours.toFixed(2)} hours · Completed OT hours: {overtimeHours}</span><strong>{money(overtimeAmount)}</strong></div>
      <div className="form-row"><div><label>Fixed trip amount (₹) *</label><input type="number" min="0" step="0.01" required value={fixedAmount} onChange={e=>setFixedAmount(e.target.value)}/></div><div><label>Rate per KM (₹) *</label><input type="number" min="0" step="0.01" required value={ratePerKm} onChange={e=>setRatePerKm(e.target.value)}/></div></div>
      <div className="form-row"><div><label>Additional charges (₹)</label><input type="number" min="0" step="0.01" value={charges} onChange={e=>setCharges(e.target.value)}/></div><div><label>Deductions (₹)</label><input type="number" min="0" step="0.01" value={deductions} onChange={e=>setDeductions(e.target.value)}/></div></div>
      <div className="total-preview"><span>Calculated trip total</span><strong>{money(tripPreview)}</strong><small>{money(Number(fixedAmount)||0)} fixed + {calculatedKms.toLocaleString("en-IN")} KM × {money(Number(ratePerKm)||0)} per KM</small></div>
      <div className="modal-actions"><button type="button" className="secondary" disabled={saving} onClick={()=>setShowTrip(false)}>Cancel</button><button className="primary" disabled={saving}>{saving?"Saving to database…":editingTrip?"Update trip":"Save trip"}</button></div>
    </form></section></div>}
    {toast&&<div className="toast">{toast}</div>}
    {showProfile&&<ProfileManager session={session} onClose={()=>setShowProfile(false)} onSessionUpdated={setSession}/>}
  </div>;
}
function Stat({label,value,icon,note,onClick}:{label:string;value:string;icon:any;note:string;onClick?:()=>void}){return <button type="button" className="stat-card" onClick={onClick} style={{textAlign:"left",width:"100%",cursor:onClick?"pointer":"default"}}><div className="stat-top"><span>{label}</span><i>{icon}</i></div><strong>{value}</strong><small>{note}</small></button>}
function DashboardNotifications({company,trips,onNavigate,externallyOpen=false,onOpenChange}:{company:any;trips:Trip[];onNavigate:(p:Page)=>void;externallyOpen?:boolean;onOpenChange?:(v:boolean)=>void}){
 const [docs,setDocs]=useState<any[]>([]),[vehicles,setVehicles]=useState<any[]>([]),[localOpen,setLocalOpen]=useState(false),[error,setError]=useState("");
 const open=externallyOpen||localOpen; const setOpen=(v:boolean)=>{setLocalOpen(v);onOpenChange?.(v);};
 useEffect(()=>{if(!supabase||!company)return;let live=true;(async()=>{const [d,v]=await Promise.all([supabase.from("driver_documents").select("id,document_type,verification_status,uploaded_at,drivers(full_name)").eq("company_id",company.id).eq("verification_status","pending").order("uploaded_at",{ascending:false}).limit(20),supabase.from("vehicles").select("id,vehicle_number,insurance_expiry,fitness_expiry,permit_expiry,puc_expiry,road_tax_expiry,national_permit_expiry").eq("company_id",company.id)]);if(!live)return;if(d.error)setError(d.error.message);else setDocs(d.data||[]);if(v.error)setError(v.error.message);else setVehicles(v.data||[]);})();return()=>{live=false;};},[company?.id]);
 const base=new Date();base.setHours(0,0,0,0);const expiry:any[]=[];for(const v of vehicles){for(const pair of [["insurance_expiry","Insurance"],["fitness_expiry","Fitness"],["permit_expiry","Permit"],["puc_expiry","PUC"],["road_tax_expiry","Road tax"],["national_permit_expiry","National permit"]]){const val=v[pair[0]];if(!val)continue;const days=Math.ceil((new Date(val+"T00:00:00").getTime()-base.getTime())/86400000);if(days<=30)expiry.push({vehicle:v.vehicle_number,label:pair[1],days});}}
 const submitted=trips.filter(t=>t.status==="submitted"),active=trips.filter(t=>t.status==="in_progress"),count=docs.length+expiry.length+submitted.length;
 const toggle=()=>setOpen(!open);
 return <section className="panel notification-centre" aria-label="Workspace notifications">
  <div className="panel-head notification-centre-head">
   <div><h3>Notifications & action centre</h3><p>{count} items need attention in this workspace</p></div>
   <button type="button" className="secondary notification-toggle" aria-expanded={open} aria-controls="workspace-alert-list" onClick={e=>{e.preventDefault();e.stopPropagation();toggle();}} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();toggle();}}}><Bell size={15}/>{open?"Hide alerts":"View alerts"} · {count}</button>
  </div>
  {error&&<div className="alert error" role="alert">{error}</div>}
  <div className="stat-grid notification-shortcuts" style={{marginBottom:0}}>
   <button type="button" className="secondary" onClick={()=>onNavigate("Trips")}>{active.length} trips in progress</button>
   <button type="button" className="secondary" onClick={()=>onNavigate("Trips")}>{submitted.length} trips awaiting approval</button>
   <button type="button" className="secondary" onClick={()=>onNavigate("Drivers")}>{docs.length} documents awaiting verification</button>
   <button type="button" className="secondary" onClick={()=>onNavigate("Vehicles")}>{expiry.length} vehicle documents due / expired</button>
  </div>
  {open&&<div id="workspace-alert-list" className="notification-list" aria-live="polite">
   {submitted.map(t=><div className="notification-item" key={t.id}><span>Trip awaiting approval: <b>{t.route_description}</b></span><button type="button" className="secondary" onClick={()=>onNavigate("Trips")}>Review trip</button></div>)}
   {docs.map(d=><div className="notification-item" key={d.id}><span>Driver document awaiting review: <b>{d.drivers?.full_name||"Driver"} · {d.document_type}</b></span><button type="button" className="secondary" onClick={()=>onNavigate("Drivers")}>Review document</button></div>)}
   {expiry.map((x,i)=><div className="notification-item" key={i}><span>Vehicle {x.vehicle}: <b>{x.label}</b> {x.days<0?"expired "+Math.abs(x.days)+" days ago":"expires in "+x.days+" days"}</span><button type="button" className="secondary" onClick={()=>onNavigate("Vehicles")}>Open vehicle</button></div>)}
   {!count&&<p className="muted">You're all caught up.</p>}
  </div>}
 </section>;
}
function TripTable({trips,onEdit,onDelete,onApprove}:{trips:Trip[];onEdit?:(t:Trip)=>void;onDelete?:(t:Trip)=>void;onApprove?:(t:Trip)=>void}){return <div className="table-wrap"><table><thead><tr><th>DATE</th><th>TRIP NAME / CATEGORY</th><th>ROUTE DESCRIPTION</th><th>CUSTOMER</th><th>TOTAL KM</th><th>START / END</th><th>FIXED AMOUNT</th><th>RATE / KM</th><th>TOTAL</th><th>STATUS</th>{onEdit&&<th>ACTIONS</th>}</tr></thead><tbody>{trips.length===0?<tr><td colSpan={onEdit?11:10} className="empty">No trips recorded yet.</td></tr>:trips.map(t=><tr key={t.id}><td>{new Date(t.trip_date+"T00:00:00").toLocaleDateString("en-IN")}</td><td>{t.trip_name||"Uncategorised"}</td><td>{t.route_description}</td><td>{t.customers?.name||"—"}</td><td>{t.total_kms!=null?`${Number(t.total_kms).toLocaleString("en-IN")} KM`:Number(t.number_of_trips)}</td><td>{t.start_time||t.end_time?`${t.start_time||"—"} / ${t.end_time||"—"}`:"—"}</td><td>{t.fixed_trip_amount!=null?money(Number(t.fixed_trip_amount)):"—"}</td><td>{money(Number(t.rate_per_km??t.rate_per_trip))}</td><td><b>{money(Number(t.total_amount))}</b></td><td><span className="status">{t.status}</span></td>{onEdit&&<td>{(t.status==="draft"||t.status==="submitted")&&<button className="primary table-action" onClick={()=>onApprove?.(t)}>Approve</button>} <button className="secondary table-action" disabled={t.status==="invoiced"||t.status==="cancelled"} onClick={()=>onEdit(t)}>Edit</button> <button className="secondary table-action danger-action" disabled={t.status==="invoiced"} onClick={()=>onDelete?.(t)}>Delete</button></td>}</tr>)}</tbody></table></div>}
function SimpleTable({headers,rows,empty}:{headers:string[];rows:string[][];empty:string}){return <div className="table-wrap"><table><thead><tr>{headers.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{rows.length===0?<tr><td className="empty" colSpan={headers.length}>{empty}</td></tr>:rows.map((r,i)=><tr key={i}>{r.map((v,j)=><td key={j}>{v}</td>)}</tr>)}</tbody></table></div>}
export default App;
