import { Link } from "react-router-dom";
import { PublicHeader } from "@/components/public/PublicHeader";
import { PublicFooter } from "@/components/public/PublicFooter";

export default function GstBillingPage() {
  return <>
    <PublicHeader />
    <main className="bg-slate-50 text-slate-900">
      <section className="mx-auto grid max-w-6xl items-center gap-12 px-6 pb-16 pt-32 lg:grid-cols-2">
        <div>
          <p className="text-sm font-bold uppercase tracking-widest text-indigo-700">Aassay Biz / Invoicing</p>
          <h1 className="my-5 text-4xl font-black leading-tight tracking-tight sm:text-5xl">GST billing software for Indian businesses</h1>
          <p className="text-lg leading-8 text-slate-600">Create an invoice, record a partial payment and see what your customer still owes. Keep stock and sales records together in Aassay Biz.</p>
          <div className="mt-8 flex flex-wrap gap-4">
            <Link className="rounded-xl bg-indigo-800 px-5 py-3 font-bold text-white hover:bg-indigo-900" to="/book-demo">Book a billing demo</Link>
            <Link className="rounded-xl border border-indigo-200 bg-white px-5 py-3 font-bold text-indigo-800" to="/pricing">Compare plans</Link>
          </div>
        </div>
        <figure className="overflow-hidden rounded-2xl border bg-white shadow-lg">
          <figcaption className="flex justify-between bg-indigo-950 p-6 font-bold text-white"><span>Sample invoice</span><span>INV-024</span></figcaption>
          <dl className="space-y-4 p-6 tabular-nums">
            {[["Desk lamps (4 x ₹1,000)", "₹4,000"], ["CGST (9%)", "₹360"], ["SGST (9%)", "₹360"], ["Invoice total", "₹4,720"], ["Payment received", "₹3,000"]].map(([label, amount]) =>
              <div key={label} className="flex justify-between gap-3"><dt>{label}</dt><dd className="font-semibold">{amount}</dd></div>)}
            <div className="flex justify-between border-t pt-5 text-xl font-bold text-indigo-800"><dt>Balance due</dt><dd>₹1,720</dd></div>
          </dl>
          <p className="px-6 pb-6 text-sm text-slate-500">Illustrative amounts and tax rates for a sample sale.</p>
        </figure>
      </section>
      <section className="mx-auto max-w-6xl px-6 pb-20">
        <h2 className="text-2xl font-bold">From the first sale to the final payment</h2>
        <div className="mt-6 grid gap-5 md:grid-cols-3">
          {[["01 / Create", "Choose a customer and add the items sold. Review quantities, prices and taxes before sharing the invoice."], ["02 / Collect", "Record the amount received against the invoice. In the example above, the customer paid ₹3,000 of ₹4,720."], ["03 / Follow up", "Use the outstanding balance to follow up for ₹1,720. Record the final payment when it arrives."]].map(([title, text]) =>
            <article key={title} className="rounded-xl border bg-white p-6"><h3 className="font-bold text-indigo-800">{title}</h3><p className="mt-3 leading-7 text-slate-600">{text}</p></article>)}
        </div>
        <p className="mt-8"><Link to="/pricing" className="font-semibold text-indigo-800 underline">Check current invoice limits and pricing</Link>.</p>
        <div className="mt-6 flex flex-wrap gap-5 font-semibold text-indigo-800 underline">
          <Link to="/gst-calculator">Calculate GST</Link><Link to="/free-invoice-generator">Prepare an invoice</Link>
          <Link to="/resources">All business tools and guides</Link>
        </div>
      </section>
    </main>
    <PublicFooter />
  </>;
}
