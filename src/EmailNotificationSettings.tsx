import {useEffect,useState} from "react";
import {Bell,Mail,Save,RefreshCw,ShieldCheck} from "lucide-react";
import {supabase} from "./supabase";

type Props={company:any};
export default function EmailNotificationSettings({company}:Props){
 const [emiEnabled,setEmiEnabled]=useState(false);
 const [vehicleEnabled,setVehicleEnabled]=useState(false);
 const [email,setEmail]=useState("");
 const [busy,setBusy]=useState(false);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 async function load(){
  if(!supabase||!company?.id){setLoading(false);return;}
  setLoading(true);setError("");setNotice("");
  const {data,error}=await supabase.from("company_emi_notification_settings").select("email_enabled,vehicle_email_enabled,notification_email").eq("company_id",company.id).maybeSingle();
  if(error)setError(error.message);
  else{setEmiEnabled(Boolean(data?.email_enabled));setVehicleEnabled(Boolean(data?.vehicle_email_enabled));setEmail(data?.notification_email||"");}
  setLoading(false);
 }
 useEffect(()=>{void load();},[company?.id]);
 async function save(e:any){
  e.preventDefault();if(!supabase||!company?.id)return;
  const clean=email.trim();
  if((emiEnabled||vehicleEnabled)&&(!clean||!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(clean))){setError("Enter a valid notification email address before enabling email alerts.");return;}
  setBusy(true);setError("");setNotice("");
  const {error}=await supabase.from("company_emi_notification_settings").upsert({company_id:company.id,email_enabled:emiEnabled,vehicle_email_enabled:vehicleEnabled,notification_email:clean||null,updated_at:new Date().toISOString()},{onConflict:"company_id"});
  setBusy(false);
  if(error){setError(error.message);return;}
  setNotice("Email notification preferences saved for this workspace.");
 }
 return <section className="panel settings-panel">
  <div className="panel-head"><div><h3><Bell size={18} style={{verticalAlign:"-3px",marginRight:8}}/>Email notification settings</h3><p>Manage alerts for this company workspace only.</p></div><button type="button" className="secondary" onClick={()=>void load()} disabled={loading||busy}><RefreshCw size={15}/> Refresh</button></div>
  {loading?<p className="muted">Loading notification settings…</p>:<form onSubmit={save}>
   <label className="settings-toggle" style={{display:"flex",alignItems:"center",gap:10,margin:"18px 0"}}><input type="checkbox" checked={emiEnabled} onChange={e=>setEmiEnabled(e.target.checked)}/> <span><b>Enable EMI email reminders</b><small style={{display:"block"}}>Upcoming and overdue unpaid instalment reminders.</small></span></label>
   <label className="settings-toggle" style={{display:"flex",alignItems:"center",gap:10,margin:"18px 0"}}><input type="checkbox" checked={vehicleEnabled} onChange={e=>setVehicleEnabled(e.target.checked)}/> <span><b>Enable vehicle document expiry alerts</b><small style={{display:"block"}}>Insurance, fitness certificate and permit expiry reminders.</small></span></label>
   <label style={{display:"block",maxWidth:520,marginBottom:16}}><span style={{display:"flex",alignItems:"center",gap:7,marginBottom:7}}><Mail size={15}/> Notification email address</span><input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="accounts@yourcompany.com" style={{width:"100%"}}/><small className="muted">Enabled reminders for this workspace are sent to this address.</small></label>
   <div className="alert" style={{marginBottom:16}}><ShieldCheck size={15} style={{verticalAlign:"-3px",marginRight:6}}/>Saving preferences does not send a test email. Scheduled services send only eligible reminders for this workspace.</div>
   {error&&<div className="alert error">{error}</div>}{notice&&<div className="alert success">{notice}</div>}
   <button className="primary" disabled={busy||loading}><Save size={15}/>{busy?"Saving…":"Save email settings"}</button>
  </form>}
 </section>;
}
