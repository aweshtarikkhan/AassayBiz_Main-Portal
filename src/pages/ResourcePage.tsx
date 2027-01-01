import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { PublicHeader } from "@/components/public/PublicHeader";
import { PublicFooter } from "@/components/public/PublicFooter";
import { numberToWords } from "@/lib/number-to-words";
import { resources, tools, documents, products } from "@/lib/resources";
import { calculate, lineTotals } from "@/lib/calculations";

const checks:Record<string,string[]> = {
  "sales-management-software":["Which orders still need dispatch?","Match the ordered quantity to each shipment.","Check billed quantities against signed delivery records.","Flag unbilled units for the next invoice."],
  "expense-management-software":["Why did this month cost more?","Group expenses by category and payee.","Separate one-time costs from ongoing commitments.","Compare the same period and branch last month."],
  "payment-reminder-software":["Who needs a reminder today?","Sort open invoices by the agreed due date.","Exclude disputed amounts and unallocated receipts.","Agree on a next contact date with the customer."],
  "customer-ledger-software":["How do I reconcile a customer statement?","Start with the last mutually agreed balance.","Pair invoice references with payments and credits.","List any unmatched entries with their dates."],
  "whatsapp-billing-software":["What should I check before sharing a bill?","Verify the buyer’s preferred WhatsApp number.","Review the PDF for the correct invoice and business.","Send only the document intended for this recipient."],
  "accounting-software":["Which balances should I review at closing?","Compare the sales register with issued bills.","Reconcile receipts against bank and cash records.","Check unallocated payments before reporting dues."],
  "invoice-software":["How do I avoid issuing a duplicate invoice?","Find the customer and the order reference.","Look for an existing invoice or a saved draft.","Share another copy of the original when appropriate."],
  "inventory-management-software":["Why might available stock differ from shelf stock?","Check the warehouse and unit of measure.","Separate reserved units from freely available stock.","Trace each transfer and return before adjusting stock."],
  "business-management-software":["How can I test the workflow across teams?","Ask sales to create a sample order.","Have stores confirm the items ready for dispatch.","Ask accounts to find the invoice and remaining balance."],
  "crm-software":["What should a follow-up record include?","Name the person responsible for contacting the buyer.","Record the question blocking a decision.","Set a date and define what counts as progress."],
  "hrms-software":["What should HR resolve before closing attendance?","Compare missing punches to the shift roster.","Review approved leave and holidays.","Record who approved each correction."],
  "payroll-software":["How should I check a change in take-home pay?","Compare approved attendance for both periods.","Identify one-time bonuses and reimbursements.","Check every deduction against the payroll inputs."],
  "e-invoicing-software":["What should I bring to an e-invoicing demo?","Use a fictional buyer and sample item codes.","Ask which steps need an external registration portal.","Check how an unsuccessful registration is identified."],
  "quotation-software":["How do I keep revised prices clear?","Number each revision and set its validity date.","State whether freight and tax are included.","Keep the version the customer accepted."],
  "purchase-management-software":["What if the supplier bill differs from the order?","Compare the purchase order and goods received.","Check price, freight and discounts separately.","Resolve any disputed quantity with the supplier."],
  "ai-business-analytics":["How can I verify a business summary?","Select the same dates and branches in both reports.","Compare totals to the underlying transactions.","Investigate large returns or discounts before acting."]
};
const money = (n:number) => n.toLocaleString("en-IN",{style:"currency",currency:"INR"});
const field="mt-1 block w-full min-w-0 rounded-lg border border-slate-300 bg-white p-3 text-slate-900 print:border-0 print:p-0";
const action="inline-block rounded-xl bg-indigo-900 px-5 py-3 font-semibold text-white hover:bg-indigo-700";
function Calculator({slug}:{slug:string}) {
  const [values,set]=useState(slug==="break-even-calculator"?["12000","250","150"]:slug==="salary-calculator"?["30000","2000","1500"]:["1000",slug==="gst-calculator"?"18":"10","0"]);
  const [inclusive,toggle]=useState(false);
  const labels=slug==="break-even-calculator"?["Fixed costs","Selling price per unit","Variable cost per unit"]:slug==="salary-calculator"?["Base pay","Allowances","Deductions"]:slug==="profit-margin-calculator"?["Selling price","Cost"]:["Amount",slug==="gst-calculator"?"GST rate (%)":"Discount (%)"];
  const result=calculate(slug,values.slice(0,labels.length),inclusive);
  return <section className="space-y-5 rounded-2xl border bg-white p-6">
    <h2 className="text-xl font-bold">Enter amounts in rupees</h2>
    {labels.map((label,i)=><label className="block" key={label}>{label}<input className={field} type="number" min="0" step="any" value={values[i]} onChange={e=>set(values.map((v,j)=>i===j?e.target.value:v))}/></label>)}
    {slug==="gst-calculator"&&<label className="block"><input type="checkbox" checked={inclusive} onChange={e=>toggle(e.target.checked)}/> Amount already includes GST</label>}
    <output className="block rounded-xl bg-indigo-950 p-5 text-white">{result?Object.entries(result).map(([label,n])=><span key={label} className="flex flex-wrap justify-between gap-3 py-1">{label}<strong>{label==="Units required"?n.toLocaleString("en-IN"):label==="Margin"?n.toFixed(2)+"%":money(n)}</strong></span>):slug==="break-even-calculator"?"Selling price must exceed the variable cost.":slug==="salary-calculator"?"Deductions cannot exceed gross pay.":slug==="profit-margin-calculator"?"Enter a positive selling price and a non-negative cost.":"Enter an amount and a rate between 0 and 100."}</output>
    <p className="text-sm text-slate-600">{({
      "gst-calculator":"For ₹1,000 before tax at an illustrative 18%, GST is ₹180. To work backwards, enter ₹1,180 and select the inclusive option. The base is the total divided by 1.18.",
      "break-even-calculator":"At ₹250 per unit with ₹150 variable cost, each sale contributes ₹100. Covering ₹12,000 in fixed costs takes 120 units. Fractional units round up.",
      "discount-calculator":"A 10% discount on ₹1,000 saves ₹100. Apply successive discounts to the reduced price each time.",
      "salary-calculator":"Gross pay adds the base and allowances. Take-home pay subtracts your entered deductions. This estimate does not calculate statutory deductions.",
      "profit-margin-calculator":"Margin divides profit by the selling price. Selling at ₹1,000 with a cost of ₹800 produces ₹200 profit and a 20% margin."
    } as Record<string,string>)[slug]}</p>
    <p className="text-sm">Estimates use your inputs only. Check applicable rates and deductions independently.</p>
  </section>;
}
function Words(){
  const [amount,set]=useState("12450.25");
  const paise=Math.round(+amount*100);
  return <section className="rounded-2xl border bg-white p-6">
    <label>Amount in rupees<input className={field} inputMode="decimal" value={amount} onChange={e=>set(e.target.value)}/></label>
    <output className="mt-5 block rounded-xl bg-indigo-950 p-5 text-white">{/^\d{1,9}(?:\.\d{1,2})?$/.test(amount)
      ? "Rupees "+numberToWords(Math.floor(paise/100))+(paise%100?" and "+numberToWords(paise%100)+" Paise":"")+" Only"
      : "Enter up to nine digits and two decimal places."}</output>
  </section>;
}
function Draft({name}:{name:string}) {
  const [items,set]=useState([["","1","0","0"]]);
  const [compact,change]=useState(false);
  const [details,update]=useState<Record<string,string>>({});
  const receipt=name==="Payment receipt", challan=name==="Delivery challan", order=name==="Purchase order";
  const labels=[receipt?"Received by":order?"Buyer":"From",receipt?"Received from":order?"Supplier":"Customer",
    "Document number","Issue date",...(receipt?["Payment method","Invoice reference"]:challan?["Destination","Transport reference"]:
    name.endsWith("note")?["Original invoice","Reason for adjustment"]:order?["Delivery date","Delivery address"]:
    [name==="Invoice"?"Due date":"Valid until","Reference"]), "Notes"];
  const lines=items.map(([,q,p,t])=>lineTotals(receipt?"1":q,challan?"0":p,receipt||challan?"0":t));
  const base=lines.reduce((n,l)=>n+(l?.base??0),0), tax=lines.reduce((n,l)=>n+(l?.tax??0),0);
  const valid=lines.every(Boolean)&&Number.isSafeInteger(base+tax);
  const ready=valid&&items.every(row=>row[0].trim())&&labels.slice(0,4).every(l=>details[l]?.trim())&&(!receipt||base>0);
  return <section className="rounded-2xl border bg-white p-5 print:border-0">
    <h2 className="text-2xl font-bold">{name} draft</h2>
    <label className="print:hidden"><input type="checkbox" checked={compact} onChange={e=>change(e.target.checked)}/> Compact layout</label>
    <div className="my-4 grid gap-3 sm:grid-cols-2 print:grid-cols-2">{labels.map((x,i)=><label key={x} className="min-w-0 break-words text-sm">{x}{i<4?" *":""}
      <input aria-label={x} className={field+" print:hidden"} type={x.endsWith("date")||x==="Valid until"?"date":"text"} value={details[x]||""} onChange={e=>update({...details,[x]:e.target.value})}/>
      <strong className="hidden print:block">{details[x]||"—"}</strong></label>)}</div>
    {items.map((row,i)=><div key={i} className={"grid grid-cols-2 gap-2 border-t sm:grid-cols-[2fr_1fr_1fr_1fr_auto] print:grid-cols-5 print:break-inside-avoid "+(compact?"py-1":"py-5")}>
      {[receipt?"Payment for":"Item", "Qty",receipt?"Amount (₹)":"Rate (₹)","Tax %"].map((label,j)=>(receipt&&(j===1||j===3))||(challan&&j>1)?null:<label key={label} className="min-w-0 break-words">{label}
        <input aria-label={label} className={field+" print:hidden"} type={j?"number":"text"} min={j?0:undefined} step="any" value={row[j]} onChange={e=>set(items.map((r,k)=>i===k?r.map((v,l)=>l===j?e.target.value:v):r))}/>
        <strong className="hidden print:block">{row[j]}</strong></label>)}
      <div className="self-end break-words">{!challan&&valid&&money(lines[i]!.total/100)}<button className="block text-sm text-red-800 print:hidden" disabled={items.length===1} onClick={()=>set(items.filter((_,k)=>i!==k))}>Remove</button></div>
    </div>)}
    {!valid?<p role="alert">Check quantities, rates and tax. Use up to three decimals for quantity and two for prices and percentages.</p>:!challan&&<div className="my-5 text-right">
      {!receipt&&<p>Subtotal {money(base/100)} · Tax {money(tax/100)}</p>}
      <p className="text-xl font-bold">{receipt?"Amount received ":"Total including tax "}{money((base+tax)/100)}</p></div>}
    <div className="flex flex-wrap gap-4 print:hidden"><button className={action} onClick={()=>set([...items,["","1","0","0"]])}>Add item</button>
    <button className={action+" disabled:opacity-50"} disabled={!ready} onClick={()=>window.print()}>Print or save PDF</button></div>
    {!ready&&<p className="mt-3 text-sm print:hidden">Complete starred fields and each item description before printing.{receipt?" Enter a positive receipt amount.":""}</p>}
    <p className="mt-4 text-sm">Draft for review only. Verify required details before issuing. Entries clear on reload.</p>
  </section>;
}
export default function ResourcePage() {
  const path=useLocation().pathname.toLowerCase().replace(/\/+$/,"");
  const [,title,desc,heading,example,steps,related]=resources.find(r=>r[0]===path)!;
  const slug=path.slice(1);
  const tool=tools.some(t=>t[0]===slug);
  const product=products.some(t=>t[0]===slug);
  const list=resources.filter(([url,,,,,,target])=>path==="/blog"?url.startsWith("/blog/"):path==="/resources"?url!==path&&!url.startsWith("/blog/"):url===related||(!related&&target===path));
  return <><div className="print:hidden"><PublicHeader/></div>
    <main className="min-h-screen bg-slate-50 px-5 pb-20 pt-32 text-slate-900 print:p-0">
      <div className="mx-auto max-w-4xl space-y-8">
        <header className="print:hidden"><nav className="mb-6 text-sm font-semibold text-indigo-800"><Link to="/">Aassay Biz</Link> / <Link to="/resources">Resources</Link> / <Link to="/blog">Guides</Link></nav>
        <h1 className="max-w-3xl text-4xl font-black tracking-tight text-indigo-950 sm:text-5xl">{title}</h1><p className="mt-5 max-w-2xl text-lg leading-8 text-slate-600">{desc}</p></header>
        {product&&<div className="flex flex-wrap items-center gap-5"><Link className={action} to="/book-demo">See it in a demo</Link><Link className="font-semibold text-indigo-800" to="/pricing">View plans →</Link></div>}
        {heading&&<article className="space-y-6 rounded-2xl border bg-white p-7 leading-8"><h2 className="text-2xl font-bold">{heading}</h2><p>{example}</p><h2 className="text-xl font-bold">What to check next</h2><p>{steps}</p></article>}
        {product&&checks[slug]&&<section className="rounded-2xl bg-indigo-950 p-7 text-white">
          <h2 className="text-2xl font-bold">{checks[slug][0]}</h2>
          <ol className="mt-6 grid gap-5 sm:grid-cols-3">{checks[slug].slice(1).map((step,i)=><li key={step} className="border-t border-indigo-700 pt-4">
            <span className="mb-2 block text-sm font-bold text-orange-300">0{i+1}</span>{step}
          </li>)}</ol>
        </section>}
        {tool&&(slug==="amount-to-words"?<Words/>:slug.endsWith("calculator")?<Calculator key={slug} slug={slug}/>:slug==="hsn-code-finder"?<section><h2 className="text-xl font-bold">Search by description or code</h2><p className="my-4">Note the product material, use and form. Open the GST portal and choose Services → User Services → Search HSN Code. Compare the full description with your item before selecting a code.</p><a className={action} href="https://www.gst.gov.in/">Open GST portal</a> <a className="underline" href="https://tutorial.gst.gov.in/userguide/taxpayersdashboard/Search_HSN_SAC_Tax_Rates_manual.htm">Official instructions</a></section>:<Draft key={slug} name={documents[slug]}/>)}
        {path==="/resources"&&<nav aria-label="Resource sections" className="flex flex-wrap gap-5 font-bold text-indigo-800"><a href="#software">Software</a><a href="#tools">Free tools</a><Link to="/blog">Guides</Link></nav>}
        {list.length>0&&<h2 className="text-2xl font-bold print:hidden">{path==="/resources"?"Explore software, tools and guides":path==="/blog"?"Practical business guides":"Related resources"}</h2>}
        <div className="grid gap-4 sm:grid-cols-2 print:hidden">{list.map(([url,name,summary])=><Link id={url==="/gst-billing-software"?"software":url==="/amount-to-words"?"tools":undefined} className="scroll-mt-24 rounded-xl border bg-white p-5 hover:border-indigo-500" key={url} to={url}><strong className="text-indigo-900">{name} →</strong><p className="mt-2 text-sm text-slate-600">{summary}</p></Link>)}</div>
        <div className="flex flex-wrap items-center gap-5 print:hidden"><Link className={action} to="/book-demo">Book a demo</Link><Link className="font-bold text-indigo-800" to="/pricing">Compare plans</Link></div>
      </div>
    </main><div className="print:hidden"><PublicFooter/></div></>;
}
