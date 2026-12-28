import React from "react";
import { OrgSignatureVisual, resolveOrgLogoUrl, resolvePartyGst, PoweredByAassay, formatInvoiceAddressState } from "./OrgBrandingHelpers";
import { numberToWords } from "@/lib/number-to-words";

interface RetailClassicInvoiceTemplateProps {
  org: any;
  invoice: any;
  lines: any[];
  fmt: (n: number) => string;
  type?: "invoice" | "estimate" | "bill" | "po";
  taxBreakdown?: { name: string; amount: number; rate?: number }[];
  isInterstate?: boolean;
  showSignature?: boolean;
}

export function RetailClassicInvoiceTemplate({
  org,
  invoice,
  lines,
  type = "invoice",
  showSignature = true,
}: RetailClassicInvoiceTemplateProps) {
  const snapshot = (invoice?.metadata as any) || {};
  const hasGst =
    snapshot.has_gst !== undefined
      ? Boolean(snapshot.has_gst)
      : Boolean((org?.gst_number || org?.tax_number)?.trim() && org?.gst_enabled !== false);

  const gstNumber = org?.gst_number || org?.tax_number || "";
  const rawBillToObj = invoice?.billing_address || (invoice?.clients as any)?.billing_address;
  const parsedBillTo =
    typeof rawBillToObj === "string"
      ? (() => {
          try {
            return JSON.parse(rawBillToObj);
          } catch {
            return null;
          }
        })()
      : rawBillToObj;

  const rawClientName =
    snapshot.client_name ||
    (parsedBillTo && typeof parsedBillTo === "object" ? parsedBillTo.name : null) ||
    (invoice?.clients as any)?.display_name ||
    (invoice?.clients as any)?.company_name ||
    (invoice?.vendors as any)?.name ||
    (invoice as any)?.client_name ||
    "";
  const clientName = rawClientName === "Walk-in Customer" ? "" : rawClientName;

  const clientPhone =
    snapshot.client_mobile ||
    (parsedBillTo && typeof parsedBillTo === "object" ? parsedBillTo.phone : null) ||
    (invoice?.clients as any)?.phone ||
    (invoice?.vendors as any)?.phone ||
    invoice?.client_phone ||
    "";
  const clientGst = resolvePartyGst(invoice, parsedBillTo);

  const clientAddressParts: string[] = [];
  if (parsedBillTo && typeof parsedBillTo === "object") {
    if (parsedBillTo.street) clientAddressParts.push(parsedBillTo.street);
    const cityLine = [parsedBillTo.city, formatInvoiceAddressState(parsedBillTo.state), parsedBillTo.zip].filter(Boolean).join(", ");
    if (cityLine) clientAddressParts.push(cityLine);
  } else if (typeof rawBillToObj === "string" && rawBillToObj.trim() && !rawBillToObj.trim().startsWith("{")) {
    clientAddressParts.push(rawBillToObj.trim());
  }
  const clientAddress = snapshot.client_address || clientAddressParts.join(", ");

  const number =
    type === "estimate"
      ? invoice?.estimate_number
      : type === "po"
        ? invoice?.po_number
        : type === "bill"
          ? invoice?.bill_number
          : invoice?.invoice_number;

  // Organization address
  const orgAddressLines: string[] = [];
  if (org?.address) {
    try {
      const a = typeof org.address === "string" ? JSON.parse(org.address) : org.address;
      if (a?.street) orgAddressLines.push(a.street);
      const cityLine = [a?.city, formatInvoiceAddressState(a?.state), a?.zip].filter(Boolean).join(", ");
      if (cityLine) orgAddressLines.push(cityLine);
    } catch {
      if (typeof org.address === "string") orgAddressLines.push(org.address);
    }
  }
  const orgAddressStr =
    orgAddressLines.length > 0
      ? orgAddressLines.join(", ")
      : org?.city
        ? [org.city, formatInvoiceAddressState(org?.state)].filter(Boolean).join(", ")
        : "";

  // Collect custom fields (e.g. Doctor's Name, Reg. No., DL No., or any custom field added by user)
  const customFields: { name: string; value: string }[] = [];
  if (Array.isArray(invoice?.custom_field_values)) {
    invoice.custom_field_values.forEach((cf: any) => {
      const name = cf.custom_field_definitions?.field_name || cf.name || cf.field_name;
      const val = cf.value || cf.field_value;
      if (val && String(val).trim()) {
        customFields.push({ name: String(name || "Custom"), value: String(val).trim() });
      }
    });
  } else if (Array.isArray(snapshot.custom_fields)) {
    snapshot.custom_fields.forEach((cf: any) => {
      const name = cf.name || cf.field_name || cf.key;
      const val = cf.value;
      if (val && String(val).trim()) {
        customFields.push({ name: String(name || "Custom"), value: String(val).trim() });
      }
    });
  }

  // Referred By / Doctor field from Invoice Builder
  const referredBy = snapshot.referred_by ? String(snapshot.referred_by).trim() : "";
  const referredByLabel = String(snapshot.referred_by_label || "Doctor's Name").trim();
  const hasDoctorInCustom = customFields.some(
    (cf) => cf.name.toLowerCase().includes("doctor") || cf.name.toLowerCase() === referredByLabel.toLowerCase()
  );

  // Check if DL No. exists in org custom_fields or invoice_preferences
  const orgCustomFields = Array.isArray(org?.custom_fields) ? org.custom_fields : [];
  const dlField = orgCustomFields.find(
    (cf: any) => String(cf?.name || cf?.field_name || "").toLowerCase().includes("dl")
  );
  const dlNo = dlField?.value || (org?.invoice_preferences as any)?.dl_number || "";

  // Totals
  const subtotal = Number(
    invoice?.subtotal ?? lines.reduce((acc, l) => acc + Number(l.quantity || 1) * Number(l.rate || 0), 0)
  );
  const discountTotal = Number(invoice?.total_discount ?? invoice?.discount_amount ?? 0);
  const taxTotal = Number(invoice?.tax_total ?? invoice?.total_tax ?? 0);
  const roundOff = Number(invoice?.round_off ?? snapshot.round_off ?? 0);
  const grandTotal = Number(invoice?.total ?? subtotal - discountTotal + taxTotal + roundOff);

  const titleText =
    type === "estimate"
      ? "ESTIMATE"
      : type === "po"
        ? "PURCHASE ORDER"
        : type === "bill"
          ? "PURCHASE BILL"
          : hasGst
            ? "GST INVOICE"
            : "INVOICE";

  const formatDate = (d: any) => {
    if (!d) return "-";
    const dt = new Date(d);
    return isNaN(dt.getTime())
      ? String(d)
      : dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
  };

  const termsText = (
    invoice?.terms ||
    snapshot.terms ||
    org?.invoice_preferences?.default_terms ||
    org?.default_terms ||
    "Subject to local jurisdiction. E.&O.E."
  ).trim();

  const showTerms = snapshot.pdf_show_terms !== false && snapshot.show_terms !== false;

  return (
    <div
      className="invoice-printable bg-white text-slate-900 font-sans flex flex-col"
      style={{
        maxWidth: "148mm",
        minHeight: "210mm",
        margin: "0 auto",
        padding: "14px 18px 16px 18px",
        boxSizing: "border-box",
        fontSize: "10.5px",
        lineHeight: 1.35,
      }}
    >
      {/* ── TOP 3-COLUMN BAR ── */}
      <div className="grid grid-cols-3 items-start gap-2 text-[9.5px] text-slate-800 mb-1.5">
        <div className="space-y-0.5 text-left">
          {hasGst && gstNumber && (
            <div>
              <span className="font-bold">GST:</span> {gstNumber}
            </div>
          )}
          {dlNo && (
            <div>
              <span className="font-bold">DL No.:</span> {dlNo}
            </div>
          )}
        </div>
        <div className="text-center">
          <div className="text-[9px] text-slate-600 font-medium">Shri Ganeshaya Namah</div>
          <div className="font-bold text-[11px] tracking-wide uppercase text-slate-900">{titleText}</div>
        </div>
        <div className="text-right">
          {org?.phone && (
            <div>
              <span className="font-bold">Phone:</span> {org.phone}
            </div>
          )}
        </div>
      </div>

      {/* ── COMPANY NAME & ADDRESS ── */}
      <div className="text-center mb-2.5">
        {resolveOrgLogoUrl(org, invoice) && (
          <img src={resolveOrgLogoUrl(org, invoice)!} alt={org?.name || "Logo"} className="h-10 max-w-[120px] object-contain mx-auto mb-1" />
        )}
        <h1
          className="text-xl font-extrabold uppercase tracking-wide"
          style={{ color: "#1e3a8a", fontFamily: "Georgia, 'Times New Roman', serif" }}
        >
          {org?.name || "YOUR COMPANY NAME"}
        </h1>
        {orgAddressStr && <p className="text-[10px] text-slate-700 mt-0.5">{orgAddressStr}</p>}
      </div>

      {/* ── BORDERED CUSTOMER & BILL INFO BOX ── */}
      <div className="border border-slate-700 grid grid-cols-12 text-[10px] mb-2">
        {/* Left: Customer Name & Address */}
        <div className="col-span-6 p-2 space-y-1.5 border-r border-slate-700">
          <div className="flex items-baseline gap-1.5">
            <span className="font-bold shrink-0">Name:</span>
            <span className="border-b border-slate-400 flex-1 min-h-[14px] font-medium text-slate-900 truncate">
              {clientName}
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="font-bold shrink-0">Address:</span>
            <span className="border-b border-slate-400 flex-1 min-h-[14px] text-slate-800 truncate">
              {clientAddress}
            </span>
          </div>
          {clientGst && (
            <div className="flex items-baseline gap-1.5">
              <span className="font-bold shrink-0">GSTIN:</span>
              <span className="border-b border-slate-400 flex-1 min-h-[14px] font-semibold text-slate-900 truncate">
                {clientGst}
              </span>
            </div>
          )}
        </div>

        {/* Right: Bill No, Date, Doctor / Custom Fields, Phone */}
        <div className="col-span-6 p-2 space-y-1.5">
          <div className="grid grid-cols-2 gap-2">
            <div className="flex items-baseline gap-1">
              <span className="font-bold shrink-0">Bill No.:</span>
              <span className="border-b border-slate-400 flex-1 min-h-[14px] font-semibold text-slate-900 truncate">
                {number || ""}
              </span>
            </div>
            <div className="flex items-baseline gap-1">
              <span className="font-bold shrink-0">Date:</span>
              <span className="border-b border-slate-400 flex-1 min-h-[14px] text-slate-900 truncate">
                {formatDate(invoice?.issue_date || invoice?.created_at)}
              </span>
            </div>
          </div>

          {referredBy && !hasDoctorInCustom && (
            <div className="flex items-baseline gap-1">
              <span className="font-bold shrink-0">{referredByLabel}:</span>
              <span className="border-b border-slate-400 flex-1 min-h-[14px] font-medium text-slate-900 truncate">
                {referredBy}
              </span>
            </div>
          )}

          {customFields.map((cf, i) => (
            <div key={i} className="flex items-baseline gap-1">
              <span className="font-bold shrink-0">{cf.name}:</span>
              <span className="border-b border-slate-400 flex-1 min-h-[14px] font-medium text-slate-900 truncate">
                {cf.value}
              </span>
            </div>
          ))}

          {clientPhone && (
            <div className="flex items-baseline gap-1">
              <span className="font-bold shrink-0">Phone:</span>
              <span className="border-b border-slate-400 flex-1 min-h-[14px] text-slate-900 truncate">
                {clientPhone}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* ── ITEMS TABLE (Exact number of rows matching lines.length) ── */}
      <table className="w-full border-collapse border border-slate-700 text-[9.5px] mb-2">
        <thead>
          <tr className="bg-slate-100 text-slate-900 font-bold">
            <th className="border border-slate-700 py-1 px-1 text-center w-[6%]">Sn</th>
            <th className="border border-slate-700 py-1 px-1.5 text-left w-[33%]">Description</th>
            <th className="border border-slate-700 py-1 px-1 text-center w-[9%]">Pack</th>
            <th className="border border-slate-700 py-1 px-1 text-right w-[11%]">M.R.P</th>
            <th className="border border-slate-700 py-1 px-1 text-center w-[12%]">Batch</th>
            <th className="border border-slate-700 py-1 px-1 text-center w-[10%]">EXP</th>
            <th className="border border-slate-700 py-1 px-1 text-center w-[7%]">Qty.</th>
            <th className="border border-slate-700 py-1 px-1.5 text-right w-[12%]">Amount</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line, idx) => {
            const itemName =
              line.name ||
              line.items?.name ||
              line.item?.name ||
              line.item_name ||
              (line.description ? String(line.description).split("\n")[0] : "") ||
              "Item";
            const packVal = line.pack || line.unit || line.items?.unit || "";
            const mrpVal = Number(line.mrp ?? line.items?.mrp ?? line.rate ?? 0);
            const batchVal = line.batch_no || line.items?.batch_no || "";
            const rawExp = line.expiry_date || line.items?.expiry_date || "";
            const expVal = rawExp
              ? (() => {
                  const d = new Date(rawExp);
                  return isNaN(d.getTime())
                    ? String(rawExp)
                    : d.toLocaleDateString("en-IN", { month: "2-digit", year: "2-digit" });
                })()
              : "";
            const qty = Number(line.quantity || 1);
            const rate = Number(line.rate || 0);
            const lineAmount = Number(line.line_total ?? qty * rate);

            return (
              <tr key={line.id || idx}>
                <td className="border border-slate-700 py-1 px-1 text-center text-slate-700">{idx + 1}</td>
                <td className="border border-slate-700 py-1 px-1.5 text-left font-medium text-slate-900">
                  {itemName}
                </td>
                <td className="border border-slate-700 py-1 px-1 text-center text-slate-700">{packVal}</td>
                <td className="border border-slate-700 py-1 px-1 text-right text-slate-800">
                  {mrpVal.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                </td>
                <td className="border border-slate-700 py-1 px-1 text-center text-slate-700">{batchVal}</td>
                <td className="border border-slate-700 py-1 px-1 text-center text-slate-700">{expVal}</td>
                <td className="border border-slate-700 py-1 px-1 text-center font-semibold text-slate-900">{qty}</td>
                <td className="border border-slate-700 py-1 px-1.5 text-right font-semibold text-slate-900">
                  {lineAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {/* ── BOTTOM SUMMARY: WORDS + ITEMS + TERMS (LEFT) | TOTALS + SIGNATORY (RIGHT) ── */}
      <div className="grid grid-cols-12 gap-3 text-[10px] items-start">
        <div className="col-span-7 space-y-1.5">
          <div className="font-semibold text-slate-900">
            Rs.{" "}
            <span className="border-b border-slate-500 px-1">
              {numberToWords(Math.max(0, Math.round(grandTotal)))}
            </span>{" "}
            only
          </div>
          <div className="font-semibold text-slate-800">
            No. of Items: <span className="font-bold">{lines.length}</span>
          </div>
          {showTerms && termsText && (
            <div className="pt-1 text-[9px] text-slate-700 leading-snug">
              <div className="font-bold underline text-slate-900 mb-0.5">Terms &amp; Conditions</div>
              <div className="whitespace-pre-line">{termsText}</div>
            </div>
          )}
        </div>

        <div className="col-span-5 space-y-1">
          <div className="flex justify-between items-center">
            <span className="text-slate-700">Sub Total</span>
            <span className="font-semibold border-b border-slate-400 min-w-[72px] text-right">
              ₹ {subtotal.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
            </span>
          </div>
          {discountTotal > 0 && (
            <div className="flex justify-between items-center">
              <span className="text-slate-700">Discount</span>
              <span className="font-semibold border-b border-slate-400 min-w-[72px] text-right text-rose-700">
                - ₹ {discountTotal.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
              </span>
            </div>
          )}
          {taxTotal > 0 && (
            <div className="flex justify-between items-center">
              <span className="text-slate-700">Tax / GST</span>
              <span className="font-semibold border-b border-slate-400 min-w-[72px] text-right">
                ₹ {taxTotal.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
              </span>
            </div>
          )}
          {roundOff !== 0 && (
            <div className="flex justify-between items-center">
              <span className="text-slate-700">Round Off</span>
              <span className="font-semibold border-b border-slate-400 min-w-[72px] text-right">
                {roundOff > 0 ? `+₹ ${roundOff.toFixed(2)}` : `-₹ ${Math.abs(roundOff).toFixed(2)}`}
              </span>
            </div>
          )}
          <div className="flex justify-between items-center pt-1 border-t border-slate-700 font-bold text-[11px]">
            <span>Grand Total</span>
            <span>₹ {grandTotal.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</span>
          </div>

          <div className="pt-4 text-right space-y-2">
            <div className="font-bold text-[10px]">For {org?.name || "YOUR COMPANY NAME"}</div>
            <div className="min-h-[32px] flex items-end justify-end">
              <OrgSignatureVisual org={org} showSignature={showSignature} maxHeight={34} fontSize={22} />
            </div>
            <div className="text-[9.5px] text-slate-700 font-medium">Authorised Signatory</div>
          </div>
        </div>
      </div>

      {/* ── PINNED FOOTER TAGLINE ── */}
      <div className="mt-auto pt-4">
        <div className="text-center text-[9px] text-slate-600 font-semibold mb-1">
          {(org?.invoice_preferences as any)?.footer_tagline || "Thank you for your business!"}
        </div>
        <PoweredByAassay compact />
      </div>
    </div>
  );
}
