import "react-native-url-polyfill/auto";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, SafeAreaView, ScrollView, StatusBar, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient, Session } from "@supabase/supabase-js";

const url = process.env.EXPO_PUBLIC_SUPABASE_URL || "";
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "";
const supabase = url && key ? createClient(url, key, {
  auth: { storage: AsyncStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false }
}) : null;

type Driver = { id: string; company_id: string; full_name: string; assigned_vehicle_id: string | null };
type Vehicle = { id: string; vehicle_number: string; vehicle_type: string | null };
type Trip = { id: string; start_date: string; end_date: string | null; start_time: string; end_time: string | null; opening_kms: number; closing_kms: number | null; total_kms: number | null; status: string; trip_description: string | null; trip_category: string | null; driver_notes: string | null };

const C = { bg:"#07110d", panel:"#101d17", panel2:"#16251d", green:"#9be15d", green2:"#baf58a", white:"#f5f7f5", muted:"#9eafa4", line:"#26392e", red:"#ff7777" };
function Field({label,value,onChange,placeholder,keyboardType="default",autoCapitalize="sentences",autoCorrect=true,secureTextEntry=false}:{label:string;value:string;onChange:(v:string)=>void;placeholder?:string;keyboardType?:"default"|"numeric"|"email-address";autoCapitalize?:"none"|"sentences"|"words"|"characters";autoCorrect?:boolean;secureTextEntry?:boolean}) {
  return <View style={s.field}><Text style={s.label}>{label}</Text><TextInput style={s.input} value={value} onChangeText={onChange} placeholder={placeholder||label} placeholderTextColor="#718078" keyboardType={keyboardType} autoCapitalize={autoCapitalize} autoCorrect={autoCorrect} secureTextEntry={secureTextEntry}/></View>;
}
function Button({title,onPress,disabled=false}:{title:string;onPress:()=>void;disabled?:boolean}) {
  return <TouchableOpacity onPress={onPress} disabled={disabled} style={[s.button,disabled&&{opacity:.45}]}><Text style={s.buttonText}>{title}</Text></TouchableOpacity>;
}
export default function App() {
  const [session,setSession]=useState<Session|null>(null);
  const [boot,setBoot]=useState(true);
  const [email,setEmail]=useState(""); const [password,setPassword]=useState(""); const [code,setCode]=useState("");
  const [factorId,setFactorId]=useState(""); const [qrSecret,setQrSecret]=useState(""); const [mfaMode,setMfaMode]=useState<"enroll"|"verify"|null>(null);
  const [driver,setDriver]=useState<Driver|null>(null); const [vehicle,setVehicle]=useState<Vehicle|null>(null);
  const [trips,setTrips]=useState<Trip[]>([]); const [tab,setTab]=useState<"new"|"history">("new");
  const [date,setDate]=useState(new Date().toISOString().slice(0,10)); const [endDate,setEndDate]=useState(new Date().toISOString().slice(0,10));
  const [opening,setOpening]=useState(""); const [closing,setClosing]=useState(""); const [startTime,setStartTime]=useState(""); const [endTime,setEndTime]=useState("");
  const [category,setCategory]=useState("Regular"); const [description,setDescription]=useState(""); const [notes,setNotes]=useState("");
  const [busy,setBusy]=useState(false); const [error,setError]=useState("");

  useEffect(()=>{ if(!supabase){setBoot(false);setError("App configuration is missing. Please contact FleetOS support.");return;}
    supabase.auth.getSession().then(({data})=>{setSession(data.session);setBoot(false);});
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,sess)=>{setSession(sess);});
    return ()=>subscription.unsubscribe();
  },[]);

  useEffect(()=>{ if(session) void checkMfa(); else {setDriver(null);setVehicle(null);setMfaMode(null);} },[session?.user.id]);
  async function checkMfa(){
    if(!supabase)return;
    setBusy(true);setError("");
    try {
      const [{data:aal,error:ae},{data:factors,error:fe}]=await Promise.all([supabase.auth.mfa.getAuthenticatorAssuranceLevel(),supabase.auth.mfa.listFactors()]);
      if(ae)throw ae;if(fe)throw fe;
      if(aal.currentLevel==="aal2"){setMfaMode(null);await loadDriver();return;}
      const verified=(factors.totp||[]).filter((f:any)=>f.status==="verified");
      if(verified.length){setFactorId(verified[0].id);setMfaMode("verify");}
      else {
        const pending=(factors.all||[]).find((f:any)=>f.factor_type==="totp"&&f.status==="unverified");
        if(pending){setFactorId(pending.id);setMfaMode("enroll");setError("A pending authenticator setup exists. Contact FleetOS support if you no longer have its setup key.");}
        else {const {data,error:enrollError}=await supabase.auth.mfa.enroll({factorType:"totp",friendlyName:"FleetOS Driver authenticator"});if(enrollError)throw enrollError;setFactorId(data.id);setQrSecret(data.totp.secret);setMfaMode("enroll");}
      }
    }catch(e:any){setError(e.message||"Unable to verify account security.");}
    finally{setBusy(false);}
  }
  async function loadDriver(){
    if(!supabase||!session)return;
    const {data,error:de}=await supabase.from("drivers").select("id,company_id,full_name,assigned_vehicle_id").eq("user_id",session.user.id).maybeSingle();
    if(de)throw de;
    if(!data){setDriver(null);setError("This login is not linked to an active FleetOS driver profile. Ask your transport company administrator to link your existing driver record.");return;}
    setDriver(data as Driver);
    if(data.assigned_vehicle_id){const {data:v,error:ve}=await supabase.from("vehicles").select("id,vehicle_number,vehicle_type").eq("id",data.assigned_vehicle_id).maybeSingle();if(ve)throw ve;setVehicle(v as Vehicle|null);}
    await loadTrips(data.id);
  }
  async function loadTrips(driverId:string){
    if(!supabase||!session)return;
    const {data,error:te}=await supabase.from("driver_trip_sessions").select("id,start_date,end_date,start_time,end_time,opening_kms,closing_kms,total_kms,status,trip_description,trip_category,driver_notes").eq("driver_id",driverId).order("created_at",{ascending:false}).limit(100);
    if(te)throw te;setTrips((data||[]) as Trip[]);
  }
  async function signIn(){
    if(!supabase)return;setBusy(true);setError("");
    const {data,error:e}=await supabase.auth.signInWithPassword({email:email.trim().toLowerCase(),password});
    if(e)setError(e.message==="Invalid login credentials"?"Email or password was rejected by the configured FleetOS authentication project. Please verify the app is using the same Supabase project as the website.":e.message);else setSession(data.session);
    setBusy(false);
  }
  async function verifyCode(){
    if(!supabase||!factorId||!/^\d{6}$/.test(code))return;
    setBusy(true);setError("");
    try{const {data:ch,error:ce}=await supabase.auth.mfa.challenge({factorId});if(ce)throw ce;
      const {error:ve}=await supabase.auth.mfa.verify({factorId,challengeId:ch.id,code});if(ve)throw ve;
      const {data:aal,error:ae}=await supabase.auth.mfa.getAuthenticatorAssuranceLevel();if(ae)throw ae;
      if(aal.currentLevel!=="aal2")throw new Error("Two-factor verification did not complete.");
      setMfaMode(null);await loadDriver();
    }catch(e:any){setError(e.message||"Invalid authenticator code.");}
    finally{setBusy(false);}
  }
  async function submitTrip(){
    if(!supabase||!driver||!vehicle){setError("Ask your company administrator to assign a vehicle before submitting a trip.");return;}
    if(!date||!opening||!closing||!startTime||!endTime||Number(closing)<Number(opening)){setError("Enter valid trip dates, times and kilometre readings.");return;}
    setBusy(true);setError("");
    const {error:e}=await supabase.from("driver_trip_sessions").insert({
      company_id:driver.company_id,driver_id:driver.id,vehicle_id:vehicle.id,
      start_date:date,start_time:new Date(date+"T"+startTime+":00").toISOString(),
      end_date:endDate,end_time:new Date(endDate+"T"+endTime+":00").toISOString(),
      opening_kms:Number(opening),closing_kms:Number(closing),
      status:"submitted",trip_category:category,trip_description:description.trim(),driver_notes:notes.trim()||null
    });
    if(e)setError(e.message);else {Alert.alert("Trip submitted","Your trip has been sent to your company for review.");setOpening(closing);setClosing("");setDescription("");setNotes("");await loadTrips(driver.id);}
    setBusy(false);
  }
  async function signOut(){await supabase?.auth.signOut();setSession(null);setMfaMode(null);setDriver(null);}
  if(boot||busy&&!session)return <SafeAreaView style={s.center}><ActivityIndicator color={C.green}/><Text style={s.muted}>Preparing FleetOS Driver…</Text></SafeAreaView>;
  if(!session)return <KeyboardAvoidingView style={s.root} behavior={Platform.OS==="ios"?"padding":undefined}><SafeAreaView style={s.safe}><View style={s.brand}><Text style={s.logo}>FLEET<Text style={{color:C.green}}>OS</Text></Text><Text style={s.kicker}>DRIVER APP</Text></View><View style={s.card}><Text style={s.title}>Driver sign in</Text><Text style={s.muted}>Use the login provided by your transport company.</Text><Field label="Email" value={email} onChange={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false}/><Field label="Password" value={password} onChange={setPassword} autoCapitalize="none" autoCorrect={false} secureTextEntry/><Button title={busy?"Signing in…":"Sign in"} onPress={signIn} disabled={busy}/>{!!error&&<Text style={s.error}>{error}</Text>}</View></SafeAreaView></KeyboardAvoidingView>;
  if(mfaMode)return <SafeAreaView style={s.root}><ScrollView contentContainerStyle={s.content}><Text style={s.logo}>FLEET<Text style={{color:C.green}}>OS</Text></Text><Text style={s.kicker}>SECURE DRIVER ACCESS</Text><View style={s.card}><Text style={s.title}>{mfaMode==="enroll"?"Set up authenticator":"Verify sign-in"}</Text><Text style={s.muted}>FleetOS requires a TOTP authenticator. Use Google Authenticator, Microsoft Authenticator or another compatible app.</Text>{qrSecret? <><Text style={s.label}>Manual authenticator setup key</Text><Text selectable style={s.secret}>{qrSecret}</Text><Text style={s.muted}>Add this key manually in your authenticator app, then enter its current six-digit code.</Text></>:null}<Field label="6-digit authenticator code" value={code} onChange={v=>setCode(v.replace(/\D/g,"").slice(0,6))} keyboardType="numeric"/><Button title={busy?"Verifying…":mfaMode==="enroll"?"Verify and secure account":"Verify and continue"} onPress={verifyCode} disabled={busy||code.length!==6}/>{!!error&&<Text style={s.error}>{error}</Text>}<Text style={s.muted}>Authenticator codes work offline. No SMS charges.</Text><Button title="Sign out" onPress={signOut}/></View></ScrollView></SafeAreaView>;
  if(!driver)return <SafeAreaView style={s.root}><View style={s.card}><Text style={s.title}>Driver profile not linked</Text><Text style={s.muted}>{error||"Ask your company administrator to link your existing driver record to this login."}</Text><Button title="Sign out" onPress={signOut}/></View></SafeAreaView>;
  return <SafeAreaView style={s.root}><StatusBar barStyle="light-content"/><View style={s.header}><View><Text style={s.logo}>FLEET<Text style={{color:C.green}}>OS</Text></Text><Text style={s.kicker}>DRIVER WORKSPACE</Text></View><TouchableOpacity onPress={signOut}><Text style={s.signout}>Sign out</Text></TouchableOpacity></View>
    <ScrollView contentContainerStyle={s.content}><Text style={s.welcome}>Hello, {driver.full_name}</Text><Text style={s.muted}>{vehicle?vehicle.vehicle_number:"No vehicle assigned"} {vehicle?.vehicle_type?"· "+vehicle.vehicle_type:""}</Text>
    <View style={s.tabs}><TouchableOpacity onPress={()=>setTab("new")} style={[s.tab,tab==="new"&&s.tabActive]}><Text style={s.tabText}>New trip</Text></TouchableOpacity><TouchableOpacity onPress={()=>setTab("history")} style={[s.tab,tab==="history"&&s.tabActive]}><Text style={s.tabText}>My trips</Text></TouchableOpacity></View>
    {tab==="new"?<View style={s.card}><Text style={s.section}>Trip details</Text><Text style={s.muted}>Trip amounts and billing are managed by your company.</Text><Field label="Trip date (YYYY-MM-DD)" value={date} onChange={setDate}/><Field label="End date (YYYY-MM-DD)" value={endDate} onChange={setEndDate}/><Field label="Start time (HH:MM)" value={startTime} onChange={setStartTime}/><Field label="End time (HH:MM)" value={endTime} onChange={setEndTime}/><Field label="Opening kilometres" value={opening} onChange={setOpening} keyboardType="numeric"/><Field label="Closing kilometres" value={closing} onChange={setClosing} keyboardType="numeric"/><Text style={s.label}>Trip category</Text><View style={s.pills}>{["Regular","Fixed","Adhoc","Other"].map(v=><TouchableOpacity key={v} onPress={()=>setCategory(v)} style={[s.pill,category===v&&s.pillActive]}><Text style={s.pillText}>{v}</Text></TouchableOpacity>)}</View><Field label="Route / trip description" value={description} onChange={setDescription} placeholder="e.g. Bengaluru to Mysuru"/><Field label="Notes for company" value={notes} onChange={setNotes} placeholder="Toll, parking or other trip notes"/><Button title={busy?"Submitting…":"Submit trip"} onPress={submitTrip} disabled={busy||!vehicle}/></View>:<View style={s.card}><Text style={s.section}>Trip history</Text>{trips.length===0?<Text style={s.muted}>No trips submitted yet.</Text>:trips.map(t=><View key={t.id} style={s.trip}><View style={{flex:1}}><Text style={s.tripTitle}>{t.trip_description||t.trip_category||"Trip"}</Text><Text style={s.muted}>{t.start_date} · {t.total_kms??"—"} km</Text></View><Text style={[s.status,t.status==="approved"?{color:C.green}:t.status==="rejected"?{color:C.red}:{color:"#f4ca74"}]}>{t.status}</Text></View>)}</View>}
    {!!error&&<Text style={s.error}>{error}</Text>}</ScrollView></SafeAreaView>;
}
const s=StyleSheet.create({
 root:{flex:1,backgroundColor:C.bg},safe:{flex:1,justifyContent:"center",padding:22},center:{flex:1,backgroundColor:C.bg,alignItems:"center",justifyContent:"center",gap:12},content:{padding:20,paddingBottom:50},brand:{alignItems:"center",marginBottom:28},logo:{fontSize:28,fontWeight:"900",letterSpacing:1.2,color:C.white},kicker:{fontSize:10,letterSpacing:2.4,color:C.green,marginTop:5,fontWeight:"800"},header:{paddingHorizontal:20,paddingTop:12,paddingBottom:16,flexDirection:"row",alignItems:"center",justifyContent:"space-between",borderBottomWidth:1,borderBottomColor:C.line},signout:{color:C.green,fontWeight:"700"},welcome:{fontSize:25,fontWeight:"900",color:C.white,marginTop:14},card:{backgroundColor:C.panel,borderRadius:18,borderWidth:1,borderColor:C.line,padding:18,marginTop:20},title:{fontSize:24,fontWeight:"900",color:C.white,marginBottom:8},section:{fontSize:18,fontWeight:"800",color:C.white,marginBottom:8},muted:{color:C.muted,fontSize:13,lineHeight:19,marginTop:5},field:{marginTop:14},label:{color:C.green2,fontSize:12,fontWeight:"700",marginBottom:7},input:{backgroundColor:C.panel2,borderWidth:1,borderColor:C.line,borderRadius:11,paddingHorizontal:13,paddingVertical:12,color:C.white,fontSize:15},button:{backgroundColor:C.green,borderRadius:12,padding:15,alignItems:"center",marginTop:18},buttonText:{color:"#102015",fontSize:15,fontWeight:"900"},error:{color:C.red,marginTop:14,fontSize:13},secret:{color:C.green2,backgroundColor:C.panel2,padding:12,borderRadius:10,overflow:"hidden",marginVertical:8},tabs:{flexDirection:"row",gap:10,marginTop:22},tab:{paddingVertical:11,paddingHorizontal:20,borderRadius:20,backgroundColor:C.panel2},tabActive:{backgroundColor:C.green},tabText:{color:C.white,fontWeight:"800"},pills:{flexDirection:"row",gap:7,flexWrap:"wrap"},pill:{paddingVertical:8,paddingHorizontal:13,borderRadius:18,backgroundColor:C.panel2},pillActive:{backgroundColor:C.green},pillText:{color:C.white,fontWeight:"700"},trip:{flexDirection:"row",alignItems:"center",paddingVertical:14,borderBottomWidth:1,borderBottomColor:C.line,gap:10},tripTitle:{color:C.white,fontWeight:"800"},status:{fontSize:11,fontWeight:"900",textTransform:"uppercase"}
});
