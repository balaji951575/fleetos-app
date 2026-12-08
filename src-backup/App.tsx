import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import {
  LayoutDashboard, Route, Users, Truck, FileText, Wallet, Receipt,
  UserRound, Activity, Settings, Bell, LogOut, Plus, Search, RefreshCw,
  Menu, X, CircleDollarSign, TrendingUp, ArrowUpRight, AlertCircle,
  Building2, ChevronDown
} from "lucide-react";
import { configProblem, configReady, supabase } from "./supabase";
import type { Session } from "@supabase/supabase-js";

type Page = "Dashboard" | "Trips" | "Customers" | "Vehicles" | "Invoices" | "Payments" | "Expenses" | "Drivers" | "EMI Tracker" | "Settings";
const nav: {name:Page; icon:any}[] = [
  {name:"Dashboard",icon:LayoutDashboard},{name:"Trips",icon:Route},{name:"Customers",icon:Users},
  {name:"Vehicles",icon:Truck},{name:"Invoices",icon:FileText},{name:"Payments",icon:Wallet},
  {name:"Expenses",icon:Receipt},{name:"Drivers",icon:UserRound},{name:"EMI Tracker",icon:Activity}
];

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
  const [toast,setToast]=useState("");
  const [company,setCompany]=useState("THARUN TRANSPORT");
  const [showTrip,setShowTrip]=useState(false);
  const [tripCount,setTripCount]=useState(1);
  const [route,setRoute]=useState("");
  const [rate,setRate]=useState("0");
  const [trips,setTrips]=useState<{date:string;route:string;count:number;rate:number;total:number}[]>([]);
  const [search,setSearch]=useState("");
  useEffect(()=>{
    if(!supabase){setLoading(false);return;}
    supabase.auth.getSession().then(({data})=>{setSession(data.session);setLoading(false);});
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,s)=>setSession(s));
    return ()=>subscription.unsubscribe();
  },[]);
  const total=useMemo(()=>trips.reduce((s,t)=>s+t.total,0),[trips]);
  async function signOut(){await supabase?.auth.signOut();setSession(null);}
  function addTrip(e:FormEvent){
    e.preventDefault(); const r=Number(rate); if(!route.trim()||tripCount<1||r<0)return;
    setTrips(p=>[{date:new Date().toLocaleDateString("en-IN"),route:route.trim(),count:tripCount,rate:r,total:tripCount*r},...p]);
    setShowTrip(false);setRoute("");setRate("0");setTripCount(1);setToast("Trip added in this browser session. Database saving will be connected after schema verification.");
    setTimeout(()=>setToast(""),5500);
  }
  if(loading)return <div className="loading">Loading FleetOS…</div>;
  if(!session)return <Login onSignedIn={setSession}/>;
  const userEmail=session.user.email||"User";
  const title=page;
  return <div className="app-shell">
    <aside className={`sidebar ${mobileOpen?"open":""}`}>
      <div className="brand">FLEET<span>OS</span></div>
      <div className="workspace"><Building2 size={20}/><div><strong>{company}</strong><small>Company workspace</small></div><ChevronDown size={15}/></div>
      <div className="nav-label">WORKSPACE</div>
      {nav.map(({name,icon:Icon})=><button key={name} className={`nav-item ${page===name?"active":""}`} onClick={()=>{setPage(name);setMobileOpen(false);}}><Icon size={19}/>{name}</button>)}
      <button className={`nav-item ${page==="Settings"?"active":""}`} onClick={()=>{setPage("Settings");setMobileOpen(false);}}><Settings size={19}/>Settings</button>
      <div className="side-bottom"><span>FleetOS · SaaS</span><button onClick={signOut}><LogOut size={17}/>Sign out</button></div>
    </aside>
    {mobileOpen&&<button className="scrim" onClick={()=>setMobileOpen(false)} aria-label="Close menu"/>}
    <main className="main-area">
      <header className="topbar"><button className="mobile-menu" onClick={()=>setMobileOpen(true)}><Menu/></button><div className="crumb">Workspace <span>/</span> {page}</div><div className="top-actions"><Bell size={19}/><div className="avatar">{userEmail.slice(0,1).toUpperCase()}</div></div></header>
      <div className="content">
        <div className="page-head"><div><div className="eyebrow">COMPANY WORKSPACE</div><h1>{title}</h1><p>{company}</p></div>{page==="Trips"&&<button className="primary" onClick={()=>setShowTrip(true)}><Plus size={17}/> Add trip</button>}</div>
        {page==="Dashboard" ? <>
          <div className="stat-grid">
            <Stat label="Trips this month" value={String(trips.length)} icon={<Route/>} note="Current browser session"/>
            <Stat label="Trip revenue this month" value={money(total)} icon={<CircleDollarSign/>} note="Current browser session"/>
            <Stat label="Customers" value="—" icon={<Users/>} note="Connect database to load"/>
            <Stat label="Vehicles" value="—" icon={<Truck/>} note="Connect database to load"/>
          </div>
          <section className="panel"><div className="panel-head"><div><h3>Recent trips</h3><p>Latest trip entries for your workspace</p></div><button className="secondary" onClick={()=>setPage("Trips")}>View trips</button></div><TripTable trips={trips.slice(0,8)}/></section>
          <div className="alert info"><AlertCircle size={17}/><span>This is the clean restart build. Trip entries are temporary until we confirm your existing Supabase table structure. No existing database records have been changed.</span></div>
        </> : page==="Trips" ? <section className="panel"><div className="panel-head"><div><h3>Trip register</h3><p>Record customer route, number of trips and rate per trip.</p></div><button className="secondary" onClick={()=>setShowTrip(true)}><Plus size={16}/> Add trip</button></div><div className="search"><Search size={17}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search route description"/></div><TripTable trips={trips.filter(t=>t.route.toLowerCase().includes(search.toLowerCase()))}/></section>
        : page==="Settings" ? <section className="panel settings-panel"><h3>Workspace settings</h3><p><b>Company:</b> {company}</p><p><b>Signed in as:</b> {userEmail}</p><p><b>Supabase:</b> {configReady?"Environment values detected":"Configuration incomplete"}</p><p className="muted">Company profile, team permissions, invoice branding and letterhead upload will be enabled after confirming your database schema.</p><button className="secondary" onClick={signOut}><LogOut size={16}/> Sign out</button></section>
        : <section className="panel coming"><div className="coming-icon"><Activity/></div><h3>{page} module</h3><p>This module is included in the FleetOS build plan. We will connect it to your existing Supabase tables after verifying their names and columns, so no current records are overwritten.</p></section>}
      </div>
    </main>
    {showTrip&&<div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setShowTrip(false)}}><section className="modal"><button className="close" onClick={()=>setShowTrip(false)}><X/></button><div className="eyebrow">TRIP MANAGEMENT</div><h2>Add new trip</h2><form onSubmit={addTrip}><label>Route description *</label><input required value={route} onChange={e=>setRoute(e.target.value)} placeholder="e.g. Bengaluru to Goa"/><div className="form-row"><div><label>No. of trips *</label><input type="number" min="1" step="1" required value={tripCount} onChange={e=>setTripCount(Number(e.target.value))}/></div><div><label>Rate per trip (₹) *</label><input type="number" min="0" step="0.01" required value={rate} onChange={e=>setRate(e.target.value)}/></div></div><div className="total-preview"><span>Trip total</span><strong>{money(tripCount*(Number(rate)||0))}</strong></div><div className="modal-actions"><button type="button" className="secondary" onClick={()=>setShowTrip(false)}>Cancel</button><button className="primary">Add trip</button></div></form></section></div>}
    {toast&&<div className="toast">{toast}</div>}
  </div>;
}
function Stat({label,value,icon,note}:{label:string;value:string;icon:any;note:string}){return <section className="stat-card"><div className="stat-top"><span>{label}</span><i>{icon}</i></div><strong>{value}</strong><small>{note}</small></section>}
function money(v:number){return new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:2}).format(v||0)}
function TripTable({trips}:{trips:{date:string;route:string;count:number;rate:number;total:number}[]}){return <div className="table-wrap"><table><thead><tr><th>DATE</th><th>ROUTE DESCRIPTION</th><th>NO. OF TRIPS</th><th>RATE / TRIP</th><th>TOTAL</th><th>STATUS</th></tr></thead><tbody>{trips.length===0?<tr><td colSpan={6} className="empty">No trips recorded yet.</td></tr>:trips.map((t,i)=><tr key={i}><td>{t.date}</td><td>{t.route}</td><td>{t.count}</td><td>{money(t.rate)}</td><td><b>{money(t.total)}</b></td><td><span className="status">Draft</span></td></tr>)}</tbody></table></div>}
export default App;