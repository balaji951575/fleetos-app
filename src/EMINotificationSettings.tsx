import {useEffect,useState} from "react";
import {Bell,Mail,Save,RefreshCw} from "lucide-react";
import {supabase} from "./supabase";

type Props={company:any};
export default function EMINotificationSettings({company}:Props){
 const [enabled,setEnabled]=useState(false);
 const [email,setEmail]=useState("");
 const [busy,setBusy]=useState(false);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 async function load(){
  if(!supabase||!company?.id){setLoading(false);return;}
  setLoading(true);setError("");setNotice("");
  const {data,error}=await supabase.from("company_emi_notification_settings").select("email_enabled,notification_email").eq("company_id",company.id).maybeSingle();
  if(error)setError(error.message);
  else{setEnabled(Boolean(data?.email_enabled));setEmail(data?.notification_email||"");}
  setLoading(false);
 }
 useEffect(()=>{void load();},[company?.id]);
 async function save(e:any){
  e.preventDefault();if(!supabase||!company?.id)return;
  const clean=email.trim();
  if(enabled&&(!clean||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean))){setError("Enter a valid notification email address before enabling reminders.");return;}
  setBusy(true);setError("");setNotice("");
  const {error}=await supabase.from("company_emi_notification_settings").upsert({company_id:company.id,email_enabled:enabled,notification_email:clean||null,updated_at:new Date().toISOString()},{onConflict:"company_id"});
  setBusy(false);
  if(error){setError(error.message);return;}
  setNotice("EMI notification preferences saved for this workspace.");
 }
 return <section className="panel settings-panel">
  <div className="panel-head"><div><h3><Bell size={18} style={{verticalAlign:"-3px",marginRight:8}}/>EMI reminder settings</h3><p>Configure reminders for this company workspace only.</p></div><button type="button" className="secondary" onClick={()=>void load()} disabled={loading||busy}><RefreshCw size={15}/> Refresh</button></div>
  {loading?<p className="muted">Loading notification settings…</p>:<form onSubmit={save}>
   <label className="settings-toggle" style={{display:"flex",alignItems:"center",gap:10,margin:"18px 0"}}><input type="checkbox" checked={enabled} onChange={e=>setEnabled(e.target.checked)}/> <span><b>Enable EMI email reminders</b><small style={{display:"block"}}>Upcoming and overdue instalment reminders for this workspace.</small></span></label>
   <label style={{display:"block",maxWidth:520,marginBottom:16}}><span style={{display:"flex",alignItems:"center",gap:7,marginBottom:7}}><Mail size={15}/> Notification email address</span><input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="accounts@yourcompany.com" style={{width:"100%"}}/><small className="muted">Only this workspace’s EMI reminders are sent to this address.</small></label>
   <div className="alert" style={{marginBottom:16}}>Email delivery is not tested or triggered when you save these settings. The scheduled reminder service sends only eligible unpaid instalment reminders.</div>
   {error&&<div className="alert error">{error}</div>}{notice&&<div className="alert success">{notice}</div>}
   <button className="primary" disabled={busy||loading}><Save size={15}/>{busy?"Saving…":"Save notification settings"}</button>
  </form>}
 </section>;
}
