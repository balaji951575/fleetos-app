import {useEffect,useMemo,useState} from "react";
import {supabase} from "./supabase";
import {Plus,RefreshCw,Pencil,Trash2,Search,Printer,Palette,Upload,FileText} from "lucide-react";
import EMITracker from "./EMITracker";
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";
import pdfWorkerUrl from "pdfjs-dist/legacy/build/pdf.worker.mjs?url";

(pdfjsLib as any).GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
async function renderLetterheadPdf(url:string){
 const task=(pdfjsLib as any).getDocument({url});
 const pdf=await task.promise;
 const page=await pdf.getPage(1);
 const viewport=page.getViewport({scale:1.6});
 const canvas=document.createElement("canvas");
 canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
 const ctx=canvas.getContext("2d");
 if(!ctx)throw new Error("Could not prepare the letterhead preview.");
 await page.render({canvasContext:ctx,viewport}).promise;
 return canvas.toDataURL("image/png");
}

type Props={page:string;company:any;userId:string;customers:any[];vehicles:any[];trips:any[];onChanged:()=>void};
const money=(v:any)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR"}).format(Number(v||0));
const today=()=>new Date().toLocaleDateString("en-CA");
const configs:any={
 Customers:{table:"customers",title:"Customers",fields:[["name","Customer / company name","text",true],["contact_person","Contact person","text"],["phone","Phone","tel"],["email","Email","email"],["gstin","GSTIN","text"],["status","Status","select",false,["active","inactive"]]],cols:[["name","CUSTOMER"],["contact_person","CONTACT PERSON"],["phone","PHONE"],["email","EMAIL"],["gstin","GSTIN"],["status","STATUS"]]},
 Vehicles:{table:"vehicles",title:"Vehicles",fields:[["vehicle_number","Vehicle number","text",true],["vehicle_type","Vehicle type","text"],["make_model","Make / model","text"],["ownership_type","Ownership type","select",false,["owned","attached","leased","vendor"]],["vendor_name","Vendor name","text"],["capacity","Capacity","text"],["registration_date","Registration date","date"],["insurance_expiry","Insurance expiry","date"],["fitness_expiry","Fitness expiry","date"],["permit_expiry","Permit expiry","date"],["rc_document_path","Upload vehicle RC photo","document"],["status","Status","select",false,["active","inactive","maintenance"]],["notes","Notes","textarea"]],cols:[["vehicle_number","VEHICLE NUMBER"],["vehicle_type","TYPE"],["make_model","MAKE / MODEL"],["ownership_type","OWNERSHIP"],["rc_document_path","RC DOCUMENT"],["status","STATUS"]]},
 Drivers:{table:"drivers",title:"Drivers",fields:[["full_name","Driver name","text",true],["email","Driver email (login invitation)","email",true],["phone","Phone","tel"],["assigned_vehicle_id","Assigned vehicle","vehicle"],["licence_number","Licence number","text"],["licence_expiry","Licence expiry","date"],["licence_photo_path","Upload driver licence photo","document"],["status","Status","select",false,["active","inactive"]],["notes","Notes","textarea"]],cols:[["full_name","DRIVER"],["email","EMAIL / LOGIN"],["phone","PHONE"],["licence_number","LICENCE"],["assigned_vehicle_id","ASSIGNED VEHICLE"],["licence_photo_path","LICENCE PHOTO"],["status","STATUS"]]},
 Expenses:{table:"expenses",title:"Expenses",fields:[["expense_date","Expense date","date",true],["category","Category","text",true],["description","Description","text"],["amount","Amount (₹)","number",true],["payment_mode","Payment mode","select",false,["cash","upi","bank_transfer","card","other"]]],cols:[["expense_date","DATE"],["category","CATEGORY"],["description","DESCRIPTION"],["amount","AMOUNT"],["payment_mode","PAYMENT MODE"]]},
 Payments:{table:"payments",title:"Payments",fields:[["payment_date","Payment date","date",true],["customer_id","Customer","customer",false],["invoice_id","Invoice ID (optional)","text"],["amount","Amount (₹)","number",true],["mode","Payment mode","select",false,["cash","bank_transfer","upi","cheque","other"]],["reference_number","Reference number","text"],["notes","Notes","textarea"]],cols:[["payment_date","DATE"],["amount","AMOUNT"],["mode","MODE"],["reference_number","REFERENCE"]]},
 "EMI Tracker":{table:"emi_accounts",title:"EMI Accounts",fields:[["vehicle_id","Vehicle ID (select vehicle)","vehicle",true],["lender_name","Lender / bank","text"],["loan_account_reference","Loan reference","text"],["loan_amount","Loan amount (₹)","number",true],["emi_amount","Monthly EMI (₹)","number",true],["emi_start_date","EMI start date","date"],["total_emis","Total EMIs","number"],["status","Status","select",false,["active","closed","overdue"]],["notes","Notes","textarea"]],cols:[["lender_name","LENDER"],["loan_amount","LOAN AMOUNT"],["emi_amount","MONTHLY EMI"],["total_emis","TOTAL EMIS"],["status","STATUS"]]}
};
export default function WorkspaceModules({page,company,userId,customers,vehicles,trips,onChanged}:Props){
 const [rows,setRows]=useState<any[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(""),[search,setSearch]=useState(""),[editing,setEditing]=useState<any|null>(null),[form,setForm]=useState<any>({});
 const cfg=configs[page];
 async function load(){if(!supabase||!company)return;setBusy(true);setError("");if(!cfg){setBusy(false);return;}const {data,error}=await supabase.from(cfg.table).select("*").eq("company_id",company.id).order("created_at",{ascending:false}).limit(500);if(error)setError(error.message);else setRows(data||[]);setBusy(false);}
 useEffect(()=>{if(page!=="EMI Tracker"&&page!=="Invoices")void load();},[page,company?.id]);
 const filtered=useMemo(()=>rows.filter(r=>JSON.stringify(r).toLowerCase().includes(search.toLowerCase())),[rows,search]);
 if(page==="EMI Tracker") return <EMITracker company={company} vehicles={vehicles} onChanged={onChanged}/>;
 function openNew(){const x:any={};cfg.fields.forEach((f:any)=>{x[f[0]]=f[0]==="expense_date"||f[0]==="payment_date"?today():f[0]==="status"?"active":""});if(page==="Customers")Object.assign(x,{address_line1:"",address_line2:"",city:"",state:"",pincode:"",country:"India"});setForm(x);setEditing({});setError("");}
 function openEdit(row:any){const address=row.billing_address&&typeof row.billing_address==="object"?row.billing_address:{};setForm({...row,...(page==="Customers"?{address_line1:address.line1||address.address_line1||"",address_line2:address.line2||address.address_line2||"",city:address.city||"",state:address.state||"",pincode:address.pincode||address.postal_code||"",country:address.country||"India"}:{})});setEditing(row);setError("");}
 async function save(e:any){
  e.preventDefault();if(!supabase)return;
  setBusy(true);setError("");
  const documentField=page==="Vehicles"?"rc_document_path":page==="Drivers"?"licence_photo_path":null;
  const fileField=page==="Vehicles"?"rc_document_file":page==="Drivers"?"licence_photo_file":null;
  const selectedFile=fileField&&form[fileField] instanceof File?form[fileField] as File:null;
  if(selectedFile&&(!["image/jpeg","image/png","image/webp"].includes(selectedFile.type)||selectedFile.size>5242880)){
    setBusy(false);setError("Upload a JPG, PNG or WEBP image up to 5 MB.");return;
  }
  const payload:any={...form,company_id:company.id};
  delete payload.id;delete payload.created_at;delete payload.updated_at;
  if(fileField)delete payload[fileField];
  if(page==="Customers"){
    payload.billing_address={line1:form.address_line1||"",line2:form.address_line2||"",city:form.city||"",state:form.state||"",pincode:form.pincode||"",country:form.country||"India"};
    ["address_line1","address_line2","city","state","pincode","country"].forEach(k=>delete payload[k]);
    if(!payload.name?.trim()){setBusy(false);setError("Customer / company name is required.");return;}
    payload.name=payload.name.trim();payload.gstin=payload.gstin?.trim().toUpperCase()||null;
  }
  if(page==="Payments"&&!payload.customer_id)delete payload.customer_id;
  Object.keys(payload).forEach(k=>{if(payload[k]==="")payload[k]=null});
  let recordId=editing?.id||null;
  if(editing?.id){
    const {error}=await supabase.from(cfg.table).update(payload).eq("id",editing.id).eq("company_id",company.id);
    if(error){setBusy(false);setError(error.message);return;}
  }else{
    if(page==="Expenses"||page==="Payments")payload.created_by=userId;
    const {data,error}=await supabase.from(cfg.table).insert(payload).select("id").single();
    if(error||!data){setBusy(false);setError(error?.message||"Record could not be created.");return;}
    recordId=data.id;
  }
  if(selectedFile&&documentField&&recordId){
    const oldPath=editing?.[documentField] as string|null;
    const safeName=selectedFile.name.replace(/[^a-zA-Z0-9._-]/g,"-").slice(-90);
    const objectPath=`${company.id}/${page.toLowerCase()}/${recordId}/${Date.now()}-${safeName}`;
    const {error:uploadError}=await supabase.storage.from("fleet-documents").upload(objectPath,selectedFile,{contentType:selectedFile.type,upsert:false});
    if(uploadError){setBusy(false);setEditing(null);await load();onChanged();setError("Record saved, but document upload failed: "+uploadError.message);return;}
    const {error:updateError}=await supabase.from(cfg.table).update({[documentField]:objectPath}).eq("id",recordId).eq("company_id",company.id);
    if(updateError){await supabase.storage.from("fleet-documents").remove([objectPath]);setBusy(false);setEditing(null);await load();onChanged();setError("Record saved, but its document link could not be saved: "+updateError.message);return;}
    if(oldPath)await supabase.storage.from("fleet-documents").remove([oldPath]);
  }
  setBusy(false);setEditing(null);await load();onChanged();
 }
 async function openPrivateDocument(objectPath:string){
  if(!supabase||!objectPath)return;
  const {data,error}=await supabase.storage.from("fleet-documents").createSignedUrl(objectPath,300);
  if(error||!data?.signedUrl){setError("Document could not be opened: "+(error?.message||"No secure link returned."));return;}
  window.open(data.signedUrl,"_blank","noopener,noreferrer");
 }
 async function remove(row:any){if(page==="Customers"){if(!confirm(`Deactivate ${row.name}? The customer will remain available on existing invoices and trip history.`))return;const {error}=await supabase!.from("customers").update({status:"inactive"}).eq("id",row.id).eq("company_id",company.id);if(error)setError(error.message);else{await load();onChanged();setError("Customer deactivated. Existing invoices and trips were preserved.");}return;}if(!confirm("Delete this record? This cannot be undone."))return;const {error}=await supabase!.from(cfg.table).delete().eq("id",row.id).eq("company_id",company.id);if(error)setError(error.message);else{await load();onChanged();}}
 if(page==="Invoices")return <InvoiceManager company={company} customers={customers} userId={userId} onChanged={onChanged}/>;
 if(!cfg)return null;
 return <>{page==="Drivers"&&<DriverDocumentReview company={company}/>}<section className="panel"><div className="panel-head"><div><h3>{cfg.title} register</h3><p>Create, edit and manage your company records</p></div><div style={{display:"flex",gap:8}}><button className="secondary" onClick={()=>void load()}><RefreshCw size={15}/> Refresh</button><button className="primary" onClick={openNew}><Plus size={16}/> Add {page==="EMI Tracker"?"loan":page.slice(0,-1).toLowerCase()}</button></div></div><div className="search"><Search size={17}/><input placeholder={`Search ${cfg.title.toLowerCase()}`} value={search} onChange={e=>setSearch(e.target.value)}/></div>{error&&<div className="alert error">{error}</div>}<div className="table-wrap"><table><thead><tr>{cfg.cols.map((c:any)=><th>{c[1]}</th>)}<th>ACTIONS</th></tr></thead><tbody>{filtered.map(r=><tr key={r.id}>{cfg.cols.map((c:any)=><td>{c[0].endsWith("_path")?(r[c[0]]?<button type="button" className="secondary" onClick={()=>void openPrivateDocument(r[c[0]])}>View file</button>:"Not uploaded"):c[0]==="amount"||c[0]==="loan_amount"||c[0]==="emi_amount"?money(r[c[0]]):r[c[0]]||"—"}</td>)}<td>{page==="Drivers"&&!r.user_id&&r.email&&<button className="primary table-action" onClick={async()=>{setBusy(true);setError("");const{data,error}=await supabase!.functions.invoke("fleetos-driver-invite",{body:{driver_id:r.id}});setBusy(false);if(error){let detail=error.message;try{const body=await error.context?.json();if(body?.error)detail=body.error;}catch{}setError(detail);}else if(data?.error)setError(data.error);else{setError("SUCCESS: Driver invitation sent to "+(data?.email||r.email));await load();}}}>Invite login</button>} {page==="Drivers"&&r.user_id&&<span className="status">Login linked</span>} <button className="secondary" onClick={()=>openEdit(r)}><Pencil size={13}/> Edit</button> <button className="secondary" title={page==="Customers"?"Deactivate customer":"Delete record"} aria-label={page==="Customers"?"Deactivate customer":"Delete record"} onClick={()=>void remove(r)}>{page==="Customers"?"Deactivate":<Trash2 size={13}/>}</button></td></tr>)}{!filtered.length&&<tr><td colSpan={cfg.cols.length+1} className="empty">{busy?"Loading…":"No records yet. Use Add to create your first record."}</td></tr>}</tbody></table></div>
 {editing!==null&&<div className="modal-backdrop"><form className="modal" onSubmit={save}><button type="button" className="close" onClick={()=>setEditing(null)}>×</button><div className="eyebrow">{editing.id?"UPDATE RECORD":"NEW RECORD"}</div><h2>{editing.id?"Edit":"Add"} {cfg.title}</h2><div className="form-grid">{cfg.fields.map((f:any)=>{const [k,label,type,required,opts]=f;return <label className={type==="textarea"?"wide":""}>{label}{type==="select"?<select required={!!required} value={form[k]||""} onChange={e=>setForm({...form,[k]:e.target.value})}><option value="">Select</option>{opts.map((o:string)=><option value={o}>{o.replace("_"," ")}</option>)}</select>:type==="textarea"?<textarea value={form[k]||""} onChange={e=>setForm({...form,[k]:e.target.value})}/>:type==="customer"?<select value={form[k]||""} onChange={e=>setForm({...form,[k]:e.target.value})}><option value="">Select customer</option>{customers.map(c=><option value={c.id}>{c.name}</option>)}</select>:type==="vehicle"?<select required value={form[k]||""} onChange={e=>setForm({...form,[k]:e.target.value})}><option value="">Select vehicle</option>{vehicles.map(v=><option value={v.id}>{v.vehicle_number}</option>)}</select>:type==="document"?<><input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setForm({...form,[page==="Vehicles"?"rc_document_file":"licence_photo_file"]:e.target.files?.[0]||null})}/><small className="muted">JPG, PNG or WEBP · Maximum 5 MB. Stored privately for this workspace.</small>{form[k]&&<small className="muted">Current document is uploaded. Select a new image to replace it.</small>}</>:<input type={type} required={!!required} min={type==="number"?"0":undefined} value={form[k]??""} onChange={e=>setForm({...form,[k]:e.target.value})}/>}</label>})}{page==="Customers"&&<><div className="wide customer-address-heading"><b>Billing address</b><small>Saved in the customer billing_address JSON field</small></div><label className="wide">Address line 1<input value={form.address_line1||""} onChange={e=>setForm({...form,address_line1:e.target.value})} placeholder="Building, street, area"/></label><label className="wide">Address line 2<input value={form.address_line2||""} onChange={e=>setForm({...form,address_line2:e.target.value})} placeholder="Landmark / locality (optional)"/></label><label>City<input value={form.city||""} onChange={e=>setForm({...form,city:e.target.value})}/></label><label>State<input value={form.state||""} onChange={e=>setForm({...form,state:e.target.value})}/></label><label>PIN code<input inputMode="numeric" maxLength={10} value={form.pincode||""} onChange={e=>setForm({...form,pincode:e.target.value})}/></label><label>Country<input value={form.country||"India"} onChange={e=>setForm({...form,country:e.target.value})}/></label></> }</div>{error&&<div className="alert error">{error}</div>}<div className="modal-actions"><button type="button" className="secondary" onClick={()=>setEditing(null)}>Cancel</button><button className="primary" disabled={busy}>{busy?"Saving…":"Save record"}</button></div></form></div>}
 </section></>;
}
function DriverDocumentReview({company}:{company:any}){
 const [docs,setDocs]=useState<any[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState("");
 async function load(){if(!supabase||!company)return;setBusy(true);const {data,error}=await supabase.from("driver_documents").select("id,driver_id,document_type,file_path,uploaded_at,verification_status,review_notes,drivers(full_name,email)").eq("company_id",company.id).order("uploaded_at",{ascending:false}).limit(300);if(error)setError(error.message);else setDocs(data||[]);setBusy(false);}
 useEffect(()=>{void load();},[company?.id]);
 async function openFile(path:string){if(!supabase)return;const {data,error}=await supabase.storage.from("fleet-documents").createSignedUrl(path,300);if(error||!data?.signedUrl)setError(error?.message||"Could not open private document.");else window.open(data.signedUrl,"_blank","noopener,noreferrer");}
 async function review(d:any,status:"verified"|"rejected"){if(!supabase)return;const note=window.prompt(status==="verified"?"Optional verification note:":"Reason for rejection (required):",d.review_notes||"");if(status==="rejected"&&!note?.trim())return;if(note===null)return;setBusy(true);const {error}=await supabase.from("driver_documents").update({verification_status:status,verified_at:new Date().toISOString(),verified_by:(await supabase.auth.getUser()).data.user?.id,review_notes:note.trim()||null}).eq("id",d.id).eq("company_id",company.id);setBusy(false);if(error)setError(error.message);else await load();}
 return <section className="panel"><div className="panel-head"><div><h3>Driver document verification</h3><p>Review Aadhaar, PAN, bank details, licence and other driver documents.</p></div><button className="secondary" onClick={()=>void load()}><RefreshCw size={15}/> Refresh</button></div>{error&&<div className="alert error">{error}</div>}<div className="table-wrap"><table><thead><tr><th>DRIVER</th><th>DOCUMENT</th><th>UPLOADED</th><th>STATUS</th><th>REVIEW NOTE</th><th>ACTIONS</th></tr></thead><tbody>{docs.map(d=><tr key={d.id}><td>{d.drivers?.full_name||"Driver"}<small style={{display:"block"}}>{d.drivers?.email||""}</small></td><td>{d.document_type}</td><td>{new Date(d.uploaded_at).toLocaleString()}</td><td><span className="status">{d.verification_status||"pending"}</span></td><td>{d.review_notes||"—"}</td><td><button className="secondary" onClick={()=>void openFile(d.file_path)}><FileText size={13}/> View</button> <button className="primary" disabled={busy} onClick={()=>void review(d,"verified")}>Verify</button> <button className="secondary" disabled={busy} onClick={()=>void review(d,"rejected")}>Reject</button></td></tr>)}{!docs.length&&<tr><td colSpan={6} className="empty">{busy?"Loading…":"No driver documents uploaded yet."}</td></tr>}</tbody></table></div></section>;
}
function InvoiceManager({company,customers,userId,onChanged}:{company:any;customers:any[];userId:string;onChanged:()=>void}){
 const [invoices,setInvoices]=useState<any[]>([]),[availableTrips,setAvailableTrips]=useState<any[]>([]);
 const [template,setTemplate]=useState<any>({business_name:company.display_name||company.legal_name||"",tagline:"",address:"",phone:"",email:"",gstin:"",accent:"#16855f",footer:"Thank you for your business.",bank_details:"",logo:""});
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const [letterheadUrl,setLetterheadUrl]=useState("");
 const [letterheadImage,setLetterheadImage]=useState("");
 const [customerId,setCustomerId]=useState(""),[selectedIds,setSelectedIds]=useState<string[]>([]),[tripNameFilter,setTripNameFilter]=useState("");
 const [invoiceDate,setInvoiceDate]=useState(today()),[dueDate,setDueDate]=useState(""),[gstType,setGstType]=useState("cgst_sgst"),[gstRate,setGstRate]=useState("0"),[discount,setDiscount]=useState("0"),[notes,setNotes]=useState("");
 async function load(){if(!supabase||!company)return;setBusy(true);setError("");
  const [ir,tr,br,lr]=await Promise.all([
   supabase.from("invoices").select("*").eq("company_id",company.id).order("invoice_date",{ascending:false}),
   supabase.from("invoice_templates").select("template").eq("company_id",company.id).maybeSingle(),
   supabase.from("trips").select("id,trip_date,customer_id,trip_name,route_description,number_of_trips,rate_per_trip,additional_charges,deductions,total_amount,status,opening_kms,closing_kms,total_kms,start_time,end_time,fixed_trip_amount,rate_per_km").eq("company_id",company.id).order("trip_date",{ascending:false}).limit(1000),
   supabase.from("invoice_lines").select("trip_id").eq("company_id",company.id).not("trip_id","is",null)
  ]);
  const firstError=ir.error||br.error||lr.error;
  if(firstError)setError("Could not load invoice data: "+firstError.message);else{
   const customerById=new Map(customers.map((c:any)=>[c.id,c]));
   setInvoices((ir.data||[]).map((inv:any)=>({...inv,customers:customerById.get(inv.customer_id)||null})));const billed=new Set((lr.data||[]).map((x:any)=>x.trip_id).filter(Boolean));
   setAvailableTrips((br.data||[]).filter((t:any)=>!billed.has(t.id)&&String(t.status||'').toLowerCase()==='approved'&&!!t.customer_id));
  }
  if(tr.error)setError("Invoice design: "+tr.error.message);else if(tr.data?.template){
   const savedTemplate=tr.data.template;setTemplate((v:any)=>({...v,...savedTemplate}));
   if(savedTemplate.letterhead_pdf_path){const {data:lh}=await supabase.storage.from("invoice-letterheads").createSignedUrl(savedTemplate.letterhead_pdf_path,3600);setLetterheadUrl(lh?.signedUrl||"");}
  }
  setBusy(false);
 }
 useEffect(()=>{void load();},[company?.id,customers]);
 useEffect(()=>{
  let cancelled=false;
  setLetterheadImage("");
  if(!letterheadUrl)return;
  (async()=>{
   try{
    const response=await fetch(letterheadUrl);
    if(!response.ok)throw new Error(`PDF download failed (${response.status}).`);
    const data=new Uint8Array(await response.arrayBuffer());
    const pdf=await (pdfjsLib as any).getDocument({data}).promise;
    const page=await pdf.getPage(1);
    const viewport=page.getViewport({scale:2});
    const canvas=document.createElement("canvas");
    canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
    const ctx=canvas.getContext("2d");
    if(!ctx)throw new Error("Could not prepare the letterhead preview.");
    await page.render({canvasContext:ctx,viewport}).promise;
    const image=canvas.toDataURL("image/png");
    if(!cancelled)setLetterheadImage(image);
    await pdf.destroy();
   }catch(err:any){
    if(!cancelled){setLetterheadImage("");setError("Could not load the uploaded PDF letterhead: "+(err?.message||"Unknown PDF error"));}
   }
  })();
  return ()=>{cancelled=true;};
 },[letterheadUrl]);
 const customerTrips=availableTrips.filter(t=>t.customer_id===customerId);
 const selectedTrips=customerTrips.filter(t=>selectedIds.includes(t.id));
 const tripTotal=(t:any)=>Number(t.total_amount??(t.total_kms!=null?(Number(t.fixed_trip_amount||0)+Number(t.total_kms)*Number(t.rate_per_km||0)+Number(t.additional_charges||0)-Number(t.deductions||0)):(Number(t.number_of_trips)*Number(t.rate_per_trip)+Number(t.additional_charges||0)-Number(t.deductions||0))));
 const subtotal=selectedTrips.reduce((sum,t)=>sum+tripTotal(t),0);
 const taxRate=Math.max(0,Number(gstRate)||0),tax=subtotal*taxRate/100,disc=Math.max(0,Number(discount)||0),total=Math.max(0,subtotal+tax-disc);
 const cgstAmount=gstType==="cgst_sgst"?tax/2:0,sgstAmount=gstType==="cgst_sgst"?tax/2:0,igstAmount=gstType==="igst"?tax:0;
 function resetForm(){setCustomerId("");setSelectedIds([]);setTripNameFilter("");setInvoiceDate(today());setDueDate("");setGstType("cgst_sgst");setGstRate("0");setDiscount("0");setNotes("");}
 async function createInvoice(e:any){e.preventDefault();if(!supabase)return;setError("");const c=customers.find(x=>x.id===customerId);if(!c){setError("Select the customer for this invoice.");return;}if(!selectedTrips.length){setError("Select at least one unbilled trip.");return;}if(!Number.isFinite(total)||total<=0){setError("Invoice total must be greater than zero.");return;}
  setBusy(true);const prefix=(template.invoice_prefix||"INV").replace(/[^A-Z0-9-]/gi,"").slice(0,10)||"INV";
  const stamp=invoiceDate.replace(/-/g,"");const no=`${prefix}-${stamp}-${Math.random().toString(36).slice(2,6).toUpperCase()}`;
  const {data:inv,error:ie}=await supabase.from("invoices").insert({company_id:company.id,customer_id:c.id,trip_name:Array.from(new Set(selectedTrips.map(t=>String(t.trip_name||"Uncategorised").trim()))).sort().join(", "),invoice_number:no,invoice_date:invoiceDate,due_date:dueDate||null,subtotal,tax_amount:tax,gst_type:gstType,gst_rate:taxRate,cgst_amount:cgstAmount,sgst_amount:sgstAmount,igst_amount:igstAmount,discount_amount:disc,total_amount:total,status:"issued",notes:notes.trim()||null,created_by:userId}).select("*").single();
  if(ie||!inv){setBusy(false);setError("Invoice could not be created: "+(ie?.message||"No invoice record returned."));return;}
  const lines=selectedTrips.map((t:any)=>{const tripAmount=tripTotal(t);const kmBased=t.total_kms!=null;const adjustments=Number(t.additional_charges||0)||Number(t.deductions||0)?` (Additional charges ${money(t.additional_charges||0)}; deductions ${money(t.deductions||0)})`:"";const kmDetails=kmBased?` | ${Number(t.total_kms).toLocaleString("en-IN")} KM | Fixed ${money(t.fixed_trip_amount||0)} + ${money(t.rate_per_km||0)}/KM | Odo ${t.opening_kms??"—"}–${t.closing_kms??"—"} | ${t.start_time||"—"}–${t.end_time||"—"}`:"";return {company_id:company.id,invoice_id:inv.id,trip_id:t.id,description:`${t.trip_name||"Uncategorised"} | ${String(t.route_description||"Transport service")}`+kmDetails+adjustments,quantity:kmBased?Number(t.total_kms):Number(t.number_of_trips),unit_rate:kmBased?Number(t.rate_per_km):Number(t.rate_per_trip),line_total:tripAmount};});
  const {error:le}=await supabase.from("invoice_lines").insert(lines);
  if(le){await supabase.from("invoices").delete().eq("id",inv.id).eq("company_id",company.id);setBusy(false);setError("Invoice lines could not be saved. The invoice was rolled back. "+le.message);return;}
  const {error:te}=await supabase.from("trips").update({status:"invoiced"}).eq("company_id",company.id).in("id",selectedTrips.map(t=>t.id));
  if(te){await supabase.from("invoices").delete().eq("id",inv.id).eq("company_id",company.id);setBusy(false);setError("Trips could not be linked to the invoice. The invoice was rolled back. "+te.message);return;}
  setBusy(false);setOpen(false);resetForm();await load();onChanged();setError("SUCCESS: Invoice created and selected trips marked as invoiced.");
 }
 return <div className="module-stack invoice-workspace">
  <section className="panel invoice-designer"><div className="panel-head"><div><div className="eyebrow">BRAND YOUR DOCUMENTS</div><h3>Invoice design studio</h3><p>Save your company details once; reuse them on every invoice</p></div><Palette color="#16855f"/></div>
   {error&&<div className={`alert ${error.startsWith("SUCCESS:")?"success":"error"}`}>{error.replace("SUCCESS: ","")}</div>}
   <div className="invoice-designer-grid"><div><div className="form-grid">
    <label>Business / legal name<input value={template.business_name||""} onChange={e=>setTemplate({...template,business_name:e.target.value})}/></label>
    <label>Tagline<input value={template.tagline||""} onChange={e=>setTemplate({...template,tagline:e.target.value})}/></label>
    <label className="wide">Registered / billing address<textarea value={template.address||""} onChange={e=>setTemplate({...template,address:e.target.value})}/></label>
    <label>Business phone<input value={template.phone||""} onChange={e=>setTemplate({...template,phone:e.target.value})}/></label>
    <label>Business email<input type="email" value={template.email||""} onChange={e=>setTemplate({...template,email:e.target.value})}/></label>
    <label>Supplier GSTIN<input value={template.gstin||""} onChange={e=>setTemplate({...template,gstin:e.target.value.toUpperCase()})}/></label>
    <label>Invoice heading<input value={template.invoice_title||"TAX INVOICE"} onChange={e=>setTemplate({...template,invoice_title:e.target.value})}/></label>
    <label>Invoice number prefix<input value={template.invoice_prefix||"INV"} onChange={e=>setTemplate({...template,invoice_prefix:e.target.value.toUpperCase().slice(0,10)})}/></label>
    <label>Accent colour<input type="color" value={template.accent||"#16855f"} onChange={e=>setTemplate({...template,accent:e.target.value})}/></label>
    <label className="wide">Bank / UPI details<textarea value={template.bank_details||""} onChange={e=>setTemplate({...template,bank_details:e.target.value})}/></label>
    <label className="wide">Payment terms<textarea value={template.payment_terms||""} onChange={e=>setTemplate({...template,payment_terms:e.target.value})}/></label>
    <label className="wide">Footer note<textarea value={template.footer||""} onChange={e=>setTemplate({...template,footer:e.target.value})}/></label>
    <label>Authorised signatory<input value={template.signatory||""} onChange={e=>setTemplate({...template,signatory:e.target.value})}/></label>
    <label>Upload authorised signature (PNG / JPG / WEBP)<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{const f=e.target.files?.[0];if(!f)return;if(f.size>1000000){setError("Signature image must be 1 MB or smaller.");return;}const rd=new FileReader();rd.onload=()=>setTemplate((v:any)=>({...v,signature_image:String(rd.result)}));rd.readAsDataURL(f);}}/></label>
    <label>Logo / letterhead image<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{const f=e.target.files?.[0];if(!f)return;if(f.size>1500000){setError("Choose an image smaller than 1.5 MB.");return;}const rd=new FileReader();rd.onload=()=>setTemplate((v:any)=>({...v,logo:String(rd.result)}));rd.readAsDataURL(f);}}/></label>
    <label className="wide">Upload company letterhead (PDF)<input type="file" accept="application/pdf,.pdf" onChange={async e=>{const f=e.target.files?.[0];if(!f)return;if(f.type!=="application/pdf"&&!f.name.toLowerCase().endsWith(".pdf")){setError("Please select a PDF letterhead.");return;}if(f.size>8000000){setError("PDF letterhead must be 8 MB or smaller.");return;}setBusy(true);setError("");const path=`${company.id}/letterhead-${Date.now()}.pdf`;const {error:upErr}=await supabase!.storage.from("invoice-letterheads").upload(path,f,{contentType:"application/pdf",upsert:true});if(upErr){setError("Letterhead upload failed: "+upErr.message);setBusy(false);return;}setTemplate((v:any)=>({...v,letterhead_pdf_path:path,letterhead_pdf_name:f.name}));const {data:sd}=await supabase!.storage.from("invoice-letterheads").createSignedUrl(path,3600);setLetterheadUrl(sd?.signedUrl||"");setBusy(false);}}/></label>
   </div>
   {template.signature_image&&<div className="invoice-upload-row"><img src={template.signature_image} alt="Authorised signature preview" style={{maxWidth:180,maxHeight:75,objectFit:"contain",background:"#fff",border:"1px solid #e1e7e5",padding:6}}/><button type="button" className="secondary" onClick={()=>setTemplate({...template,signature_image:""})}>Remove signature</button></div>}{template.logo&&<div className="invoice-upload-row"><img src={template.logo} alt="Company logo" className="invoice-logo-preview"/><button type="button" className="secondary" onClick={()=>setTemplate({...template,logo:""})}>Remove image</button></div>}{template.letterhead_pdf_path&&<div className="invoice-upload-row"><span>PDF letterhead: {template.letterhead_pdf_name||"Uploaded"}</span><button type="button" className="secondary" onClick={async()=>{const {data}=await supabase!.storage.from("invoice-letterheads").createSignedUrl(template.letterhead_pdf_path,3600);if(data?.signedUrl)window.open(data.signedUrl,"_blank","noopener,noreferrer");else setError("Could not open the uploaded letterhead PDF.");}}>Preview PDF</button><button type="button" className="secondary" onClick={()=>{setTemplate({...template,letterhead_pdf_path:"",letterhead_pdf_name:""});setLetterheadUrl("");}}>Remove PDF</button></div>}
   <div className="invoice-options"><label><input type="checkbox" checked={template.show_gstin!==false} onChange={e=>setTemplate({...template,show_gstin:e.target.checked})}/> Show supplier GSTIN</label><label><input type="checkbox" checked={template.show_bank!==false} onChange={e=>setTemplate({...template,show_bank:e.target.checked})}/> Show bank / UPI details</label><label><input type="checkbox" checked={template.show_signature!==false} onChange={e=>setTemplate({...template,show_signature:e.target.checked})}/> Show signatory</label></div>
   <div className="invoice-actions"><button className="primary" disabled={busy} onClick={async()=>{setBusy(true);const {error}=await supabase!.from("invoice_templates").upsert({company_id:company.id,template,updated_at:new Date().toISOString()},{onConflict:"company_id"});setBusy(false);setError(error?error.message:"SUCCESS: Invoice design saved.");}}><Upload size={15}/> Save invoice design</button><button className="secondary" type="button" disabled={!!template.letterhead_pdf_path&&!letterheadImage} onClick={()=>printInvoice({invoice_number:"PREVIEW-001",invoice_date:today(),subtotal:25000,tax_amount:0,gst_type:"cgst_sgst",gst_rate:0,cgst_amount:0,sgst_amount:0,igst_amount:0,discount_amount:0,total_amount:25000,customers:{name:"Sample Customer"}},template,[{description:"Bengaluru to Goa",quantity:10,unit_rate:2500,line_total:25000}],letterheadImage)}><Printer size={15}/> {template.letterhead_pdf_path&&!letterheadImage?"Loading letterhead…":"Preview / print sample"}</button></div>
   </div><aside className="invoice-live-preview"><div className="preview-top"><span>LIVE PREVIEW</span><span>A4 · PORTRAIT</span></div><div className="preview-paper" style={{"--invoice-accent":template.accent||"#16855f",backgroundImage:letterheadImage?`url(${letterheadImage})`:undefined,backgroundSize:"100% 100%",backgroundRepeat:"no-repeat",minHeight:letterheadImage?600:undefined,paddingTop:letterheadImage?180:undefined} as any}>{!letterheadImage&&template.logo&&<img src={template.logo} className="preview-letterhead" alt="Company logo"/>}{!letterheadImage&&<div className="preview-company"><div><h2>{template.business_name||company.display_name||"Your Company"}</h2><p>{template.address||"Business address"}</p><p>{template.phone||"Phone"} · {template.email||"Email"}</p>{template.show_gstin!==false&&<p>GSTIN: {template.gstin||"Add GSTIN"}</p>}</div><div className="preview-invoice-title"><b>{template.invoice_title||"TAX INVOICE"}</b><small>{template.invoice_prefix||"INV"}-0001</small><small>{today()}</small></div></div>}<div className="preview-billto"><b>BILL TO</b><p>Sample Customer</p></div><table><thead><tr><th>Route description</th><th>Trips</th><th>Rate</th><th>Amount</th></tr></thead><tbody><tr><td>Bengaluru to Goa</td><td>10</td><td>₹2,500</td><td>₹25,000</td></tr></tbody></table><div className="preview-total"><span>Subtotal<br/>GST<br/><b>Total</b></span><span>₹25,000<br/>₹0<br/><b>₹25,000</b></span></div></div></aside></div>
  </section>
  <section className="panel"><div className="panel-head"><div><h3>Customer invoices</h3><p>Only approved, unbilled trips are available for invoice creation</p></div><button className="primary" onClick={()=>{resetForm();setError("");setOpen(true);}}><Plus size={16}/> Create invoice from trips</button></div>
   <div className="table-wrap"><table><thead><tr><th>INVOICE NO.</th><th>TRIP NAME</th><th>CUSTOMER</th><th>INVOICE DATE</th><th>DUE DATE</th><th>TOTAL</th><th>STATUS</th><th>ACTION</th></tr></thead><tbody>{invoices.map(i=><tr key={i.id}><td><b>{i.invoice_number}</b></td><td>{i.trip_name||"—"}</td><td>{i.customers?.name||"—"}</td><td>{i.invoice_date}</td><td>{i.due_date||"—"}</td><td><b>{money(i.total_amount)}</b></td><td><span className="status">{String(i.status||"").replace("part_paid","Partially paid")}</span></td><td><button className="secondary" disabled={!!template.letterhead_pdf_path&&!letterheadImage} onClick={async()=>{const {data:lines,error}=await supabase!.from("invoice_lines").select("description,quantity,unit_rate,line_total").eq("company_id",company.id).eq("invoice_id",i.id);if(error){setError(error.message);return;}printInvoice(i,template,lines||[],letterheadImage);}}><Printer size={14}/> Print / PDF</button></td></tr>)}{!invoices.length&&<tr><td colSpan={8} className="empty">No invoices created yet.</td></tr>}</tbody></table></div>
  </section>
  {open&&<div className="modal-backdrop"><form className="modal" onSubmit={createInvoice}><button type="button" className="close" onClick={()=>setOpen(false)}>×</button><div className="eyebrow">TRIP-BASED BILLING</div><h2>Create invoice from trips</h2>
   <label>Customer<select required value={customerId} onChange={e=>{setCustomerId(e.target.value);setSelectedIds([]);setTripNameFilter("");}}><option value="">Select customer</option>{customers.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
   <div className="invoice-trip-picker">
    <b>Approved trips ready for invoicing</b>
    <p className="muted">Select trips from any category. The invoice will group the selected trips under their trip names. Draft and already invoiced trips are excluded.</p>
    {!customerId ? <p className="empty">Select a customer to view available trips.</p> : customerTrips.length === 0 ? <p className="empty">No approved, unbilled trips are available for this customer. Go to Trips, approve the draft trip, then refresh this page.</p> : (
     <div className="table-wrap"><table><thead><tr><th></th><th>DATE</th><th>TRIP NAME / CATEGORY</th><th>ROUTE DESCRIPTION</th><th>KM</th><th>RATE / KM</th><th>TOTAL</th></tr></thead><tbody>
      {customerTrips.map(t => <tr key={t.id}><td><input type="checkbox" checked={selectedIds.includes(t.id)} onChange={e => setSelectedIds(v => e.target.checked ? [...v,t.id] : v.filter(id => id !== t.id))}/></td><td>{t.trip_date}</td><td>{t.trip_name || "Uncategorised"}</td><td>{t.route_description}</td><td>{t.total_kms != null ? Number(t.total_kms).toLocaleString("en-IN") : t.number_of_trips}</td><td>{money(t.rate_per_km ?? t.rate_per_trip)}</td><td>{money(tripTotal(t))}</td></tr>)}
     </tbody></table></div>
    )}
   </div>
   <div className="form-row"><div><label>Invoice date</label><input type="date" required value={invoiceDate} onChange={e=>setInvoiceDate(e.target.value)}/></div><div><label>Payment due date</label><input type="date" value={dueDate} onChange={e=>setDueDate(e.target.value)}/></div></div>
   <div className="form-row"><div><label>GST type</label><select value={gstType} onChange={e=>setGstType(e.target.value)}><option value="cgst_sgst">CGST + SGST (within state)</option><option value="igst">IGST (inter-state)</option></select></div><div><label>GST rate (%) — enter 0 for non-GST</label><input type="number" min="0" max="100" step="0.01" value={gstRate} onChange={e=>setGstRate(e.target.value)}/></div></div><div className="form-row"><div><label>Discount / adjustment (₹)</label><input type="number" min="0" step="0.01" value={discount} onChange={e=>setDiscount(e.target.value)}/></div><div className="muted" style={{alignSelf:"end",paddingBottom:10}}>{gstType==="cgst_sgst"?`CGST ${taxRate/2}%: ${money(cgstAmount)} · SGST ${taxRate/2}%: ${money(sgstAmount)}`:`IGST ${taxRate}%: ${money(igstAmount)}`}</div></div>
   <label>Notes / remarks<textarea value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Optional invoice remarks"/></label>
   <div className="total-preview"><span>Selected trips: {selectedTrips.length}<br/>Subtotal: {money(subtotal)}<br/>{gstType==="cgst_sgst"?<>CGST ({taxRate/2}%): {money(cgstAmount)}<br/>SGST ({taxRate/2}%): {money(sgstAmount)}<br/></>:<>IGST ({taxRate}%): {money(igstAmount)}<br/></>}Discount: {money(disc)}</span><b>Invoice total: {money(total)}</b></div>
   {error&&!error.startsWith("SUCCESS:")&&<div className="alert error">{error}</div>}
   <div className="modal-actions"><button type="button" className="secondary" disabled={busy} onClick={()=>setOpen(false)}>Cancel</button><button className="primary" disabled={busy||!selectedTrips.length}>{busy?"Creating invoice…":"Create invoice"}</button></div>
  </form></div>}
 </div>;
}

function escapeInvoiceHtml(value:any){return String(value??"").replace(/[&<>"']/g,(c)=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c] as string));}
function formatBillingAddress(value:any){if(!value)return "";if(typeof value==="string")return value;return [value.line1||value.address_line1,value.line2||value.address_line2,value.city,value.state,value.pincode||value.postal_code,value.country].filter(Boolean).join(", ");}
function printInvoice(inv:any,t:any,lines:any[]=[],letterheadImage=""){
 const w=window.open("","_blank","width=1000,height=800");if(!w)return;
 if(t.letterhead_pdf_path&&!letterheadImage){w.document.write("<p>Uploaded PDF letterhead is still loading. Please wait a moment and try Print / PDF again.</p>");return;}
 const accent=/^#[0-9a-f]{6}$/i.test(t.accent||"")?t.accent:"#16855f";
 const e=escapeInvoiceHtml;
 const logo=!letterheadImage&&t.logo&&/^data:image\/(png|jpeg|webp);base64,/i.test(t.logo)?`<img class="logo" src="${t.logo}" alt="Company logo">`:"";
 const groupedLines=new Map<string,any[]>();
 lines.forEach((l:any)=>{const desc=String(l.description||"");const split=desc.indexOf(" | ");const category=split>=0?desc.slice(0,split):"Uncategorised";const detail=split>=0?desc.slice(split+3):desc;if(!groupedLines.has(category))groupedLines.set(category,[]);groupedLines.get(category)!.push({...l,printDescription:detail});});
 const lineRows=Array.from(groupedLines.entries()).map(([category,items])=>`<tr class="category-row"><td colspan="4">${e(category)}</td></tr>`+items.map(l=>`<tr><td>${e(l.printDescription)}</td><td>${e(l.quantity)}</td><td>${money(l.unit_rate)}</td><td>${money(l.line_total)}</td></tr>`).join("")+`<tr class="category-subtotal"><td colspan="3">${e(category)} subtotal</td><td>${money(items.reduce((sum,l)=>sum+Number(l.line_total||0),0))}</td></tr>`).join("");
 const background=letterheadImage?`background-image:url('${letterheadImage}');background-size:100% 100%;background-position:center top;background-repeat:no-repeat;` : "";
 const html=`<!doctype html><html><head><meta charset="utf-8"><title>${e(inv.invoice_number)}</title><style>
 *{box-sizing:border-box}html,body{margin:0;padding:0}body{font:13px Arial,sans-serif;color:#243447;background:#fff}.sheet{width:210mm;min-height:297mm;margin:0 auto;padding:16mm;position:relative;${background}}.sheet.letterhead{padding:48mm 15mm 18mm}.head{border-bottom:3px solid ${accent};padding:0 0 18px;display:flex;justify-content:space-between;gap:24px}.identity{max-width:65%}.logo{max-width:190px;max-height:76px;object-fit:contain;display:block;margin-bottom:10px}h1{font-size:22px;margin:0 0 6px;color:${accent}}.muted{color:#667789;line-height:1.55;white-space:pre-line}.invoice-title{text-align:right;min-width:180px}.invoice-title h2{font-size:22px;margin:0 0 12px;color:${accent}}.meta{font-size:12px;line-height:1.8}.letterhead-meta{text-align:right;font-size:11px;line-height:1.6;margin:0 0 8mm}.bill{margin:25px 0;padding:14px 16px;background:#f5f8f7;border-left:3px solid ${accent}}.bill h3{margin:0 0 7px;color:${accent};font-size:11px;letter-spacing:1px}.bill p{margin:3px 0}.lines{width:100%;border-collapse:collapse;margin-top:22px}.lines th{background:${accent};color:#fff;text-align:left;font-size:11px}.lines .category-row td{background:#edf5f2;color:${accent};font-weight:bold;text-align:left!important}.lines .category-subtotal td{font-weight:bold;background:#fafcfb;text-align:right}.lines .category-subtotal td:first-child{text-align:right}.lines th,.lines td{padding:11px 9px;border:1px solid #e1e7e5}.lines td:nth-child(n+2),.lines th:nth-child(n+2){text-align:right}.totals{width:270px;margin:22px 0 0 auto;border-collapse:collapse}.totals td{padding:6px 4px;text-align:right}.totals tr:last-child{font-size:17px;font-weight:bold;color:${accent};border-top:2px solid ${accent}}.payment{margin-top:26px;padding:13px;background:#f7f9f8;white-space:pre-line;line-height:1.5}.sign{margin:45px 0 0 auto;width:230px;text-align:center;border-top:1px solid #9ba9a3;padding-top:9px}.signature-image{display:block;max-width:150px;max-height:58px;object-fit:contain;margin:0 auto 5px}.footer{border-top:1px solid #e4e9e7;margin-top:30px;padding-top:12px;color:#68777f;font-size:11px;line-height:1.6;white-space:pre-line;text-align:center}.letterhead .bill{margin-top:0}@media print{html,body{width:210mm;height:297mm}.sheet{margin:0;break-after:page;print-color-adjust:exact;-webkit-print-color-adjust:exact}.sheet:last-child{break-after:auto}@page{size:A4;margin:0}}</style></head><body><main class="sheet ${letterheadImage?'letterhead':''}">${letterheadImage?`<div class="letterhead-meta"><b>${e(inv.invoice_number)}</b><br>Invoice date: ${e(inv.invoice_date)}<br>Due date: ${e(inv.due_date||"—")}</div>`:`<header class="head"><div class="identity">${logo}<h1>${e(t.business_name||"Company")}</h1><div class="muted">${e(t.tagline||"")}${t.tagline?"\n":""}${e(t.address||"")}${t.address?"\n":""}${e(t.phone||"")}${t.phone&&t.email?" · ":""}${e(t.email||"")}${t.show_gstin!==false&&t.gstin?"\nGSTIN: "+e(t.gstin):""}</div></div><div class="invoice-title"><h2>${e(t.invoice_title||"TAX INVOICE")}</h2><b>${e(inv.invoice_number)}</b><div class="meta">Invoice date: ${e(inv.invoice_date)}<br>Due date: ${e(inv.due_date||"—")}</div></div></header>`}<section class="bill"><h3>BILL TO</h3><b>${e(inv.customers?.name||"Customer")}</b><p>${e(formatBillingAddress(inv.customers?.billing_address))}</p><p>${e(inv.customers?.phone||"")}${inv.customers?.gstin?" · GSTIN: "+e(inv.customers.gstin):""}</p></section>${inv.trip_name?`<p class="muted"><b>Included trip categories:</b> ${e(inv.trip_name)}</p>`:""}<table class="lines"><thead><tr><th>Description</th><th>Qty / Trips</th><th>Rate</th><th>Amount</th></tr></thead><tbody>${lineRows}</tbody></table><table class="totals"><tr><td>Subtotal</td><td>${money(inv.subtotal)}</td></tr><tr><td>Tax</td><td>${money(inv.tax_amount)}</td></tr><tr><td>Discount</td><td>${money(inv.discount_amount)}</td></tr><tr><td>Total payable</td><td>${money(inv.total_amount)}</td></tr></table>${t.show_bank!==false&&t.bank_details?`<section class="payment"><b>PAYMENT DETAILS</b><br>${e(t.bank_details)}</section>`:""}${inv.notes?`<p class="muted"><b>Notes:</b> ${e(inv.notes)}</p>`:""}${t.payment_terms?`<p class="muted"><b>Payment terms:</b> ${e(t.payment_terms)}</p>`:""}${t.show_signature!==false?`<div class="sign">${t.signature_image&&/^data:image\/(png|jpeg|webp);base64,/i.test(t.signature_image)?`<img class="signature-image" src="${t.signature_image}" alt="Authorised signature">` : ""}${e(t.signatory||"Authorised Signatory")}<br><small>For ${e(t.business_name||"Company")}</small></div>`:""}<footer class="footer">${e(t.footer||"Thank you for your business.")}</footer></main><script>window.addEventListener("load",async()=>{try{if(document.fonts?.ready)await document.fonts.ready;}catch(e){}requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(()=>window.print(),250)));});</script></body></html>`;
 w.document.open();w.document.write(html);w.document.close();
}
