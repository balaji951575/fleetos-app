import { useEffect, useMemo, useState } from 'react'
import { Download, Plus, RefreshCw } from 'lucide-react'
import { jsPDF } from 'jspdf'
import { supabase } from '../lib/supabase'
import type { Company, Customer, Trip } from '../lib/types'

type Invoice = {
  id: string; invoice_number: string; invoice_date: string; due_date: string | null
  subtotal: number; tax_amount: number; discount_amount: number; total_amount: number
  status: string; customer_id: string; customers?: { name: string; email?: string | null; phone?: string | null; gstin?: string | null; billing_address?: Record<string, unknown> | null } | null
}
type Line = { description: string; quantity: number; unit_rate: number; line_total: number }

const money = (n: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(n || 0))
const dateText = (v: string) => new Date(v + 'T00:00:00').toLocaleDateString('en-IN')

export default function InvoiceManager({ company, customers, trips, userId, onChanged }: {
  company: Company; customers: Customer[]; trips: Trip[]; userId: string; onChanged: () => void
}) {
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [showCreate, setShowCreate] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function loadInvoices() {
    setError('')
    const { data, error } = await supabase.from('invoices')
      .select('id, invoice_number, invoice_date, due_date, subtotal, tax_amount, discount_amount, total_amount, status, customer_id, customers(name, email, phone, gstin, billing_address)')
      .eq('company_id', company.id).order('invoice_date', { ascending: false })
    if (error) { setError(error.message); return }
    setInvoices((data || []) as unknown as Invoice[])
  }
  useEffect(() => { void loadInvoices() }, [company.id])

  const eligibleTrips = trips.filter(t => t.status === 'approved' && !!t.customer_id)
  const usedTripIds = new Set<string>()
  // Existing invoice lines identify already-billed trips; fetch and filter below in create form.
  return <div className="panel">
    <div className="panel-head">
      <div><h2>Customer invoices</h2><p className="muted">Combine approved trips for the same customer into one invoice.</p></div>
      <div style={{display:'flex',gap:8}}>
        <button className="secondary" onClick={()=>void loadInvoices()}><RefreshCw size={14}/> Refresh</button>
        <button className="primary" onClick={()=>{setError('');setNotice('');setShowCreate(true)}}><Plus size={16}/> Create invoice</button>
      </div>
    </div>
    {error && <div className="error-banner">{error}</div>}
    {notice && <div className="notice">{notice}</div>}
    <div className="table-wrap"><table><thead><tr><th>INVOICE NO.</th><th>CUSTOMER</th><th>DATE</th><th>DUE DATE</th><th>AMOUNT</th><th>STATUS</th><th>PDF</th></tr></thead>
      <tbody>{invoices.map(inv=><tr key={inv.id}><td><b>{inv.invoice_number}</b></td><td>{inv.customers?.name || '—'}</td><td>{dateText(inv.invoice_date)}</td><td>{inv.due_date ? dateText(inv.due_date) : '—'}</td><td><b>{money(inv.total_amount)}</b></td><td><span className="status">{inv.status}</span></td><td><button className="secondary" onClick={()=>void downloadInvoice(inv)}><Download size={14}/> PDF</button></td></tr>)}</tbody>
    </table>{invoices.length===0&&<div className="empty-state">No invoices created yet.</div>}</div>
    {showCreate && <CreateInvoice company={company} customers={customers} trips={eligibleTrips} userId={userId}
      onClose={()=>setShowCreate(false)} onCreated={async()=>{setShowCreate(false);setNotice('Invoice created successfully.');await loadInvoices();onChanged()}} />}
  </div>

  async function downloadInvoice(inv: Invoice) {
    const [{ data: lines, error: lineError }] = await Promise.all([
      supabase.from('invoice_lines').select('description, quantity, unit_rate, line_total').eq('company_id', company.id).eq('invoice_id', inv.id)
    ])
    if (lineError) { setError(lineError.message); return }
    const doc = new jsPDF()
    doc.setFontSize(20); doc.text(company.display_name || company.legal_name, 14, 20)
    doc.setFontSize(10); doc.text('TAX INVOICE', 14, 29)
    doc.text(`Invoice: ${inv.invoice_number}`, 14, 40)
    doc.text(`Invoice date: ${dateText(inv.invoice_date)}`, 14, 47)
    if (inv.due_date) doc.text(`Due date: ${dateText(inv.due_date)}`, 14, 54)
    doc.text(`Bill to: ${inv.customers?.name || 'Customer'}`, 14, 65)
    if (inv.customers?.phone) doc.text(`Phone: ${inv.customers.phone}`, 14, 72)
    if (inv.customers?.gstin) doc.text(`GSTIN: ${inv.customers.gstin}`, 14, 79)
    doc.setFontSize(9); doc.text('Description', 14, 94); doc.text('Trips', 112, 94); doc.text('Rate', 139, 94); doc.text('Amount', 174, 94, {align:'right'})
    let y=102
    ;(lines || []).forEach((line: Line) => {
      const desc = doc.splitTextToSize(line.description, 88)
      doc.text(desc, 14, y); doc.text(String(line.quantity), 112, y); doc.text(money(line.unit_rate), 139, y); doc.text(money(line.line_total), 194, y, {align:'right'})
      y += Math.max(8, desc.length * 5)
      if (y > 255) { doc.addPage(); y=20 }
    })
    y += 8
    doc.text(`Subtotal: ${money(inv.subtotal)}`, 194, y, {align:'right'}); y+=7
    doc.text(`GST / Tax: ${money(inv.tax_amount)}`, 194, y, {align:'right'}); y+=7
    doc.text(`Discount: ${money(inv.discount_amount)}`, 194, y, {align:'right'}); y+=9
    doc.setFontSize(12); doc.text(`TOTAL: ${money(inv.total_amount)}`, 194, y, {align:'right'})
    doc.save(`${inv.invoice_number}.pdf`)
  }
}

function CreateInvoice({company,customers,trips,userId,onClose,onCreated}:{company:Company;customers:Customer[];trips:Trip[];userId:string;onClose:()=>void;onCreated:()=>void}) {
  const [customerId,setCustomerId]=useState('')
  const [selected,setSelected]=useState<string[]>([])
  const [invoiceDate,setInvoiceDate]=useState(new Date().toISOString().slice(0,10))
  const [dueDate,setDueDate]=useState('')
  const [taxRate,setTaxRate]=useState('0')
  const [discount,setDiscount]=useState('0')
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const customerTrips=trips.filter(t=>t.customer_id===customerId)
  const selectedTrips=customerTrips.filter(t=>selected.includes(t.id))
  const subtotal=selectedTrips.reduce((sum,t)=>sum+Number(t.total_amount ?? (t.number_of_trips*t.rate_per_trip+t.additional_charges-t.deductions)),0)
  const tax=Math.round(subtotal*Number(taxRate||0))/100
  const total=Math.max(0,subtotal+tax-Number(discount||0))
  const fmt=(n:number)=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2}).format(n)
  function toggle(id:string){setSelected(prev=>prev.includes(id)?prev.filter(x=>x!==id):[...prev,id])}
  async function create(e:React.FormEvent){
    e.preventDefault();setBusy(true);setError('')
    if(!selectedTrips.length){setError('Select at least one approved trip.');setBusy(false);return}
    if(Number(discount||0)>subtotal+tax){setError('Discount cannot exceed subtotal plus tax.');setBusy(false);return}
    const now=new Date()
    const stamp=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0'),String(now.getHours()).padStart(2,'0'),String(now.getMinutes()).padStart(2,'0'),String(now.getSeconds()).padStart(2,'0')].join('')
    const invoiceNumber=`TT-${stamp}`
    const header={company_id:company.id,customer_id:customerId,invoice_number:invoiceNumber,invoice_date:invoiceDate,due_date:dueDate||null,subtotal,tax_amount:tax,discount_amount:Number(discount||0),total_amount:total,status:'issued',created_by:userId}
    const {data:inv,error:invError}=await supabase.from('invoices').insert(header).select('id').single()
    if(invError){setError(invError.message);setBusy(false);return}
    const lineRows=selectedTrips.map(t=>({company_id:company.id,invoice_id:inv.id,trip_id:t.id,description:`${t.route_description} (${t.number_of_trips} trips)`,quantity:t.number_of_trips,unit_rate:t.rate_per_trip,line_total:Number(t.total_amount??(t.number_of_trips*t.rate_per_trip+t.additional_charges-t.deductions))}))
    const {error:linesError}=await supabase.from('invoice_lines').insert(lineRows)
    if(linesError){
      await supabase.from('invoices').delete().eq('id',inv.id).eq('company_id',company.id)
      setError(`Invoice lines could not be saved. The invoice header was rolled back. ${linesError.message}`);setBusy(false);return
    }
    const {error:tripError}=await supabase.from('trips').update({status:'invoiced'}).in('id',selected).eq('company_id',company.id)
    if(tripError){
      await supabase.from('invoice_lines').delete().eq('invoice_id',inv.id).eq('company_id',company.id)
      await supabase.from('invoices').delete().eq('id',inv.id).eq('company_id',company.id)
      setError(`Trips could not be marked invoiced. Invoice creation was rolled back. ${tripError.message}`);setBusy(false);return
    }
    setBusy(false);onCreated()
  }
  return <div className="modal-backdrop"><form className="modal-card" onSubmit={create}>
    <div className="modal-head"><div><p className="eyebrow">BILLING</p><h2>Create consolidated invoice</h2></div><button type="button" className="icon-button" onClick={onClose}>×</button></div>
    <div className="form-grid">
      <label className="wide">Customer<select value={customerId} onChange={e=>{setCustomerId(e.target.value);setSelected([])}} required><option value="">Select customer</option>{customers.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <label>Invoice date<input type="date" value={invoiceDate} onChange={e=>setInvoiceDate(e.target.value)} required/></label>
      <label>Payment due date<input type="date" value={dueDate} onChange={e=>setDueDate(e.target.value)}/></label>
    </div>
    <div className="trip-select-list"><h3>Approved trips available for invoicing</h3>{customerId===''?<p className="muted">Select a customer to see their approved trips.</p>:customerTrips.length===0?<p className="muted">No approved trips for this customer. Draft or submitted trips cannot be invoiced yet.</p>:customerTrips.map(t=><label className="trip-choice" key={t.id}><input type="checkbox" checked={selected.includes(t.id)} onChange={()=>toggle(t.id)}/><span><b>{t.route_description}</b><small>{dateText(t.trip_date)} · {t.number_of_trips} trips · {fmt(Number(t.total_amount??(t.number_of_trips*t.rate_per_trip+t.additional_charges-t.deductions)))}</small></span></label>)}</div>
    <div className="form-grid">
      <label>GST / tax rate (%)<input type="number" min="0" max="100" step="0.01" value={taxRate} onChange={e=>setTaxRate(e.target.value)}/></label>
      <label>Discount (₹)<input type="number" min="0" step="0.01" value={discount} onChange={e=>setDiscount(e.target.value)}/></label>
    </div>
    <div className="total-preview"><span>Subtotal: {fmt(subtotal)}</span><strong>{fmt(total)}</strong><small>Tax: {fmt(tax)} · Discount: {fmt(Number(discount||0))}</small></div>
    {error&&<div className="error-banner">{error}</div>}
    <div className="modal-actions"><button type="button" className="secondary" onClick={onClose}>Cancel</button><button className="primary" disabled={busy||selected.length===0}>{busy?'Creating…':'Create invoice'}</button></div>
  </form></div>
}
