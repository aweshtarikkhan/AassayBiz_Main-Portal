import React from "react";
import { QRCodeSVG } from "qrcode.react";
import { OrgSignatureVisual, resolveOrgLogoUrl, resolveDocumentMeta, resolvePaymentQrDetails, resolvePartyGst, resolveInvoiceBankDetails, PoweredByAassay, safeAddressString, formatInvoiceAddressState } from "./OrgBrandingHelpers";
import { numberToWords } from "@/lib/number-to-words";
import { getAdaptiveCompanyNameStyle } from "@/lib/document-templates";
import { computeDocumentTotals } from "@/lib/invoiceCalculations";

interface CorporateMaroonInvoiceTemplateProps {
  org: any;
  invoice: any;
  lines: any[];
  fmt: (n: number) => string;
  type?: "invoice" | "estimate" | "bill" | "po";
  taxBreakdown?: { name: string; amount: number; rate?: number }[];
  isInterstate?: boolean;
  showSignature?: boolean;
}

export function CorporateMaroonInvoiceTemplate({
  org,
  invoice,
  lines,
  fmt,
  type = "invoice",
  taxBreakdown = [],
  isInterstate = false,
  showSignature = true,
}: CorporateMaroonInvoiceTemplateProps) {
  const maroonColor = "#6b1a1a";
  const goldColor = "#e0b150";
  const creamBg = "#fdf8ee";
  const beigeBorder = "#d9cfb8";

  const snapshot = (invoice?.metadata as any) || {};
  const hasGst = snapshot.has_gst !== undefined
    ? Boolean(snapshot.has_gst)
    : Boolean((org?.gst_number || org?.tax_number)?.trim() && org?.gst_enabled !== false);

  const rawBillToObj = invoice?.billing_address || (invoice?.clients as any)?.billing_address || (invoice?.vendors as any)?.billing_address;
  const parsedBillTo = typeof rawBillToObj === "string" ? (() => { try { return JSON.parse(rawBillToObj); } catch { return null; } })() : rawBillToObj;

  const rawShippingObj = invoice?.shipping_address || (invoice?.clients as any)?.shipping_address;
  const parsedShipping = typeof rawShippingObj === "string" ? (() => { try { return JSON.parse(rawShippingObj); } catch { return null; } })() : rawShippingObj;

  const partyObj = (invoice.clients as any) || (invoice.vendors as any) || {};
  const rawClientName = (invoice?.metadata as any)?.client_name || (parsedBillTo && typeof parsedBillTo === "object" ? parsedBillTo.name : null) || partyObj?.display_name || partyObj?.company_name || partyObj?.name || (invoice as any)?.client_name || "";
  const clientName = (rawClientName === "Walk-in Customer") ? "" : rawClientName;

  const isShipSameAsBill = Boolean(snapshot.shipping_same_as_billing || org?.shipping_same_as_billing);
  const clientAddress = (parsedBillTo && typeof parsedBillTo === "object" ? [parsedBillTo.street, parsedBillTo.city, formatInvoiceAddressState(parsedBillTo.state), parsedBillTo.zip].filter(Boolean).join(", ") : null) || safeAddressString(partyObj?.address);
  const shipObj = isShipSameAsBill ? parsedBillTo : parsedShipping;
  const shippingAddress = isShipSameAsBill
    ? clientAddress
    : (safeAddressString(shipObj) || safeAddressString(rawShippingObj) || clientAddress);

  const clientPhone = (invoice?.metadata as any)?.client_mobile || (parsedBillTo && typeof parsedBillTo === "object" ? parsedBillTo.phone : null) || partyObj?.phone || partyObj?.mobile || invoice.client_phone || "";
  const clientEmail = (invoice?.metadata as any)?.client_email || (parsedBillTo && typeof parsedBillTo === "object" ? parsedBillTo.email : null) || partyObj?.email || (invoice as any)?.client_email || "";
  const clientGstin = resolvePartyGst(invoice, parsedBillTo);
  const shipToName = isShipSameAsBill ? clientName : ((shipObj && typeof shipObj === "object" ? shipObj.name : "") || clientName);
  const shipToGstin = isShipSameAsBill ? clientGstin : ((shipObj && typeof shipObj === "object" ? (shipObj.gstin || shipObj.tax_number || shipObj.gst_number) : "") || "");
  const shipToPhone = isShipSameAsBill ? clientPhone : ((shipObj && typeof shipObj === "object" ? (shipObj.phone || shipObj.contact) : "") || "");
  const shipToEmail = isShipSameAsBill ? clientEmail : ((shipObj && typeof shipObj === "object" ? shipObj.email : "") || "");

  const extractCity = (addr: any) => {
    if (!addr) return "";
    if (typeof addr === "object") {
      if (addr.city && String(addr.city).trim()) return String(addr.city).trim();
    }
    if (typeof addr === "string") {
      try {
        const parsed = JSON.parse(addr);
        if (parsed?.city && String(parsed.city).trim()) return String(parsed.city).trim();
      } catch {}
      const parts = addr.split(",").map((p: string) => p.trim()).filter(Boolean);
      if (parts.length >= 2) {
        const candidate = parts[1];
        if (candidate && !/^\d+$/.test(candidate)) return candidate;
      }
    }
    return "";
  };

  const clientCity = extractCity(rawShippingObj) || extractCity(rawBillToObj) || (invoice.clients as any)?.city || (invoice.clients as any)?.billing_address?.city || (invoice.clients as any)?.shipping_address?.city || "";
  const placeOfSupply = clientCity || invoice?.place_of_supply || (invoice.clients as any)?.state || org?.city || org?.state || "";

  const referredBy = (invoice?.metadata as any)?.referred_by;
  const referredByLabel = (invoice?.metadata as any)?.referred_by_label || "Referred By";
  const showNotes = (invoice?.metadata as any)?.show_notes !== false;
  const notesText = (invoice.notes || (invoice?.metadata as any)?.notes || "")?.trim();
  const ewayBillNo = (invoice as any)?.eway_bill_no || (invoice?.metadata as any)?.eway_bill_no;
  const ewayVehicleNo = (invoice as any)?.eway_vehicle_no || (invoice?.metadata as any)?.eway_vehicle_no;
  const ewayTransportMode = (invoice as any)?.eway_transport_mode || (invoice?.metadata as any)?.eway_transport_mode;
  const ewayDistance = (invoice as any)?.eway_distance_km || (invoice?.metadata as any)?.eway_distance_km;

  const { number, formattedDate, formattedDueDate, hideDueDate } = resolveDocumentMeta(invoice, type);
  const logoUrl = resolveOrgLogoUrl(org, invoice);
  const qrDetails = resolvePaymentQrDetails(org, invoice, type);

  const addressLines: string[] = [];
  if (org?.address) {
    try {
      const a = typeof org.address === "string" ? JSON.parse(org.address) : org.address;
      if (a?.street) addressLines.push(a.street);
      const cityLine = [a?.city, formatInvoiceAddressState(a?.state), a?.zip].filter(Boolean).join(", ");
      if (cityLine) addressLines.push(cityLine);
    } catch {}
  }
  const orgAddressStr = addressLines.length > 0 ? addressLines.join(", ") : (org?.city ? [org.city, formatInvoiceAddressState(org?.state)].filter(Boolean).join(", ") : "Shop No. 12, Main Road, City, State - 452001");

  const effectiveIsInterstate = isInterstate || (invoice.clients as any)?.is_interstate;
  const {
    subtotalVal,
    discountAmt,
    expensesAmt,
    shippingAmt,
    taxableAmount,
    tdsAmount,
    tcsAmount,
    gstBreakdown,
    totalTaxAmt,
    effectiveAdjustment,
    effectiveAdjustmentName,
    grandTotal,
  } = computeDocumentTotals(invoice, lines, taxBreakdown, hasGst, effectiveIsInterstate);

  const titleText = type === "estimate" ? "QUOTATION" : type === "po" ? "PURCHASE ORDER" : type === "bill" ? "PURCHASE INVOICE" : (hasGst ? "TAX INVOICE" : "INVOICE");

  const invoiceDate = formattedDate;
  const dueDate = formattedDueDate;

  // Bank details resolution (single source of truth)
  const resolvedBank = resolveInvoiceBankDetails(org, invoice);
  const showBank = resolvedBank.showBank;
  const bankName = resolvedBank.bankName;
  const accountName = resolvedBank.bankAccountName;
  const accNo = resolvedBank.bankAccountNumber;
  const ifsc = resolvedBank.bankIfsc;
  const upiId = qrDetails.upiId;
  const hasBankFields = Boolean(bankName || accNo || ifsc);
  const showBankSection = type !== "po" && showBank && hasBankFields;

  // Amount in words
  const integerPart = Math.floor(grandTotal);
  const decimalPart = Math.round((grandTotal - integerPart) * 100);
  let words = numberToWords(integerPart) + " Rupees";
  if (decimalPart > 0) {
    words += " and " + numberToWords(decimalPart) + " Paise";
  }
  words += " Only";

  const companyStyle = getAdaptiveCompanyNameStyle(org?.name);

  return (
    <div className="invoice-printable w-full max-w-[210mm] min-h-[297mm] flex flex-col mx-auto bg-white text-[#222] p-8 font-sans text-[11px] leading-normal select-none shadow-sm print:border-none print:shadow-none print:p-0">
      {/* Top Header */}
      <div className="flex justify-between items-start gap-4 mb-3">
        {/* Left: Organization Details */}
        <div className="flex-1 space-y-1">
          {logoUrl && (
            <img src={logoUrl} alt={org?.name || "Logo"} className="h-12 max-w-[150px] object-contain mb-1.5" />
          )}
          <div className="text-[#6b1a1a] font-black text-2xl tracking-tight uppercase leading-none">
            {org?.name || "YOUR BUSINESS NAME"}
          </div>
          <div className="text-[11px] text-[#333] pt-1">{orgAddressStr}</div>
          <div className="text-[10.5px] text-[#333]">
            <span>GSTIN: {org?.gst_number || org?.tax_number || "23XXXXX1234X1ZX"}</span>
            {org?.pan_number && <span className="ml-2 font-medium">| PAN: {org.pan_number}</span>}
          </div>
          <div className="text-[10.5px] text-[#333]">
            {(org?.phone || org?.mobile) && <span>Ph: +91 {org.phone || org.mobile}</span>}
            {org?.email && <span className="ml-2">| Email: {org.email}</span>}
          </div>
        </div>

        {/* Right: Golden INVOICE & Meta */}
        <div className="text-right min-w-[210px] space-y-1">
          <div className="text-[#e0b150] font-black text-3xl tracking-widest uppercase mb-1 drop-shadow-sm">
            {titleText}
          </div>
          <div className="text-[11px] font-medium text-[#222] space-y-0.5">
            <div className="flex justify-end gap-1">
              <span className="text-[#555] min-w-[85px] text-left">{type === "estimate" ? "Quotation No:" : type === "po" ? "PO No:" : type === "bill" ? "Bill No:" : "Invoice No:"}</span>
              <span className="font-bold border-b border-dotted border-[#999] min-w-[100px] text-right">{number || "INV-001"}</span>
            </div>
            <div className="flex justify-end gap-1">
              <span className="text-[#555] min-w-[85px] text-left">Date:</span>
              <span className="font-bold border-b border-dotted border-[#999] min-w-[100px] text-right">{invoiceDate || "-"}</span>
            </div>
            {dueDate && (
              <div className="flex justify-end gap-1">
                <span className="text-[#555] min-w-[85px] text-left">{type === "estimate" ? "Valid Till:" : "Due Date:"}</span>
                <span className="font-bold border-b border-dotted border-[#999] min-w-[100px] text-right">{dueDate}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Maroon Divider Line */}
      <div className="w-full h-[2.5px] bg-[#6b1a1a] mb-4" />

      {/* Bill To & Ship To Box */}
      <div className="grid grid-cols-2 gap-4 border border-[#d9cfb8] bg-[#fdf8ee] p-3 rounded-sm mb-4 text-[10.5px]">
        {/* Bill To */}
        <div className="space-y-1">
          <div className="text-[#6b1a1a] font-black tracking-wider uppercase text-[10px]">{type === "bill" ? "BILL FROM" : "BILL TO"}</div>
          <div className="space-y-0.5 text-[#222]">
            <div className="flex items-baseline gap-1">
              <span className="text-[#555] min-w-[125px]">Customer / Firm Name:</span>
              <span className="font-bold border-b border-dotted border-[#999] flex-1 pb-0.5 min-h-[16px]">{clientName}</span>
            </div>
            <div className="flex items-baseline gap-1">
              <span className="text-[#555] min-w-[55px]">Address:</span>
              <span className="border-b border-dotted border-[#999] flex-1 pb-0.5 min-h-[16px]">{clientAddress}</span>
            </div>
            <div className="flex items-baseline gap-2 pt-0.5">
              <div className="flex-1 flex items-baseline gap-1">
                <span className="text-[#555] min-w-[45px]">GSTIN:</span>
                <span className="font-bold border-b border-dotted border-[#999] flex-1 pb-0.5 min-h-[16px]">{clientGstin}</span>
              </div>
              <div className="flex-1 flex items-baseline gap-1">
                <span className="text-[#555] min-w-[45px]">Phone:</span>
                <span className="border-b border-dotted border-[#999] flex-1 pb-0.5 min-h-[16px]">{clientPhone}</span>
              </div>
            </div>
            {clientEmail && (
              <div className="flex items-baseline gap-1 pt-0.5">
                <span className="text-[#555] min-w-[55px]">Email:</span>
                <span className="border-b border-dotted border-[#999] flex-1 pb-0.5 min-h-[16px]">{clientEmail}</span>
              </div>
            )}
            {referredBy && (
              <div className="flex items-baseline gap-1 pt-0.5">
                <span className="text-[#6b1a1a] font-semibold min-w-[100px]">{referredByLabel}:</span>
                <span className="font-bold border-b border-dotted border-[#999] flex-1 pb-0.5 min-h-[16px]">{referredBy}</span>
              </div>
            )}
          </div>
        </div>

        {/* Ship To */}
        <div className="space-y-1 pl-3 border-l border-[#d9cfb8]">
          <div className="text-[#6b1a1a] font-black tracking-wider uppercase text-[10px]">{type === "bill" ? "SHIP FROM" : "SHIP TO"} {isShipSameAsBill ? "" : "(if different)"}</div>
          <div className="space-y-0.5 text-[#222]">
            {shipToName && (
              <div className="flex items-baseline gap-1">
                <span className="text-[#555] min-w-[55px]">Name:</span>
                <span className="font-bold border-b border-dotted border-[#999] flex-1 pb-0.5 min-h-[16px]">{shipToName}</span>
              </div>
            )}
            <div className="flex items-baseline gap-1">
              <span className="text-[#555] min-w-[55px]">Address:</span>
              <span className="border-b border-dotted border-[#999] flex-1 pb-0.5 min-h-[16px]">{shippingAddress}</span>
            </div>
            {(shipToGstin || shipToPhone) && (
              <div className="flex items-baseline gap-2 pt-0.5">
                <div className="flex-1 flex items-baseline gap-1">
                  <span className="text-[#555] min-w-[45px]">GSTIN:</span>
                  <span className="font-bold border-b border-dotted border-[#999] flex-1 pb-0.5 min-h-[16px]">{shipToGstin}</span>
                </div>
                <div className="flex-1 flex items-baseline gap-1">
                  <span className="text-[#555] min-w-[45px]">Phone:</span>
                  <span className="border-b border-dotted border-[#999] flex-1 pb-0.5 min-h-[16px]">{shipToPhone}</span>
                </div>
              </div>
            )}
            {shipToEmail && (
              <div className="flex items-baseline gap-1 pt-0.5">
                <span className="text-[#555] min-w-[55px]">Email:</span>
                <span className="border-b border-dotted border-[#999] flex-1 pb-0.5 min-h-[16px]">{shipToEmail}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Compliance E-Way Bill (Only if added) */}
      {ewayBillNo && (
        <div className="mb-4 p-2.5 border border-[#d9cfb8] bg-[#fdf8ee] rounded-sm text-[10.5px]">
          <span className="font-bold text-[#6b1a1a] uppercase tracking-wide block mb-1">E-Way Bill / Transport Compliance:</span>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[#222]">
            <div><span className="text-[#555]">E-Way Bill:</span> <strong className="font-mono">{ewayBillNo}</strong></div>
            {ewayVehicleNo && <div><span className="text-[#555]">Vehicle:</span> <strong className="font-mono">{ewayVehicleNo}</strong></div>}
            {ewayTransportMode && <div><span className="text-[#555]">Mode:</span> <span className="capitalize">{ewayTransportMode}</span></div>}
            {ewayDistance && <div><span className="text-[#555]">Distance:</span> {ewayDistance} km</div>}
          </div>
        </div>
      )}

      {/* Item Table */}
      <div className="border border-[#d9cfb8] rounded-sm overflow-hidden mb-4">
        <table className="w-full border-collapse text-[10.5px]">
          <thead>
            <tr className="bg-[#6b1a1a] text-white font-bold uppercase text-[10px]">
              <th className="py-2 px-2 text-center w-[5%] border-r border-[#8d2d2d]">#</th>
              <th className="py-2 px-3 text-left border-r border-[#8d2d2d]">Item / Service</th>
              <th className="py-2 px-2 text-center w-[13%] border-r border-[#8d2d2d]">HSN/SAC</th>
              <th className="py-2 px-2 text-center w-[9%] border-r border-[#8d2d2d]">Qty</th>
              <th className="py-2 px-2 text-right w-[14%] border-r border-[#8d2d2d]">Rate (Rs.)</th>
              <th className="py-2 px-2 text-center w-[9%] border-r border-[#8d2d2d]">GST %</th>
              <th className="py-2 px-3 text-right w-[15%]">Amount (Rs.)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#d9cfb8]">
            {lines.map((l, idx) => {
              const lineTotal = Number(l.quantity || 1) * Number(l.rate || 0);
              const rawTax = l.tax_rate && typeof l.tax_rate === "object" ? l.tax_rate.rate : (l.tax_rates && typeof l.tax_rates === "object" ? l.tax_rates.rate : l.tax_rate);
              const lineGst = Number(rawTax ?? l.tax_percent ?? (hasGst ? 18 : 0)) || 0;
              return (
                <tr key={idx} className="border-b border-[#d9cfb8] hover:bg-neutral-50/50">
                  <td className="py-2 px-2 text-center font-medium text-neutral-600 border-r border-[#d9cfb8]">{idx + 1}</td>
                  <td className="py-2 px-3 text-left font-medium text-[#222] border-r border-[#d9cfb8]">
                    <div>{l.name || l.items?.name || l.item?.name || l.item_name || l.description || "Item"}</div>
                    {l.name && l.description && l.description !== l.name && (
                      <div className="text-[9px] text-neutral-500 whitespace-pre-wrap">{l.description}</div>
                    )}
                    {l.batch_number && <div className="text-[9px] text-neutral-500 font-mono">Batch: {l.batch_number}</div>}
                  </td>
                  <td className="py-2 px-2 text-center font-mono text-neutral-600 border-r border-[#d9cfb8]">{l.hsn_code || l.hsn_sac || l.hsn || l.sac || l.items?.hsn_code || "-"}</td>
                  <td className="py-2 px-2 text-center font-semibold text-neutral-800 border-r border-[#d9cfb8]">{l.quantity} {l.unit || ""}</td>
                  <td className="py-2 px-2 text-right font-medium border-r border-[#d9cfb8]">{fmt(Number(l.rate || 0))}</td>
                  <td className="py-2 px-2 text-center font-medium border-r border-[#d9cfb8]">{lineGst}%</td>
                  <td className="py-2 px-3 text-right font-bold text-[#6b1a1a]">{fmt(lineTotal)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Payment Details & Summary Grid */}
      <div className="grid grid-cols-2 gap-6 items-start mb-6">
        {/* Left: Payment Details & Words */}
        <div className="space-y-3">
          {(showBankSection || (type !== "po" && qrDetails.showQr)) && (
            <div className="border border-[#d9cfb8] p-3 rounded-sm flex items-center justify-between gap-3 text-[10.5px]">
              {showBankSection && (
                <div className="space-y-1 flex-1 min-w-0">
                  <div className="font-bold text-[#222] uppercase tracking-wide text-[10px] mb-1">PAYMENT DETAILS</div>
                  <div className="space-y-0.5 text-[#333]">
                    {bankName && <div className="flex gap-1"><span className="text-[#555] min-w-[70px]">Bank:</span><span className="font-medium">{bankName}</span></div>}
                    {accountName && <div className="flex gap-1"><span className="text-[#555] min-w-[70px]">A/c Name:</span><span className="font-medium">{accountName}</span></div>}
                    {accNo && <div className="flex gap-1"><span className="text-[#555] min-w-[70px]">A/c No:</span><span className="font-mono font-medium">{accNo}</span></div>}
                    {ifsc && <div className="flex gap-1"><span className="text-[#555] min-w-[70px]">IFSC:</span><span className="font-mono font-medium">{ifsc}</span></div>}
                    {upiId && <div className="flex gap-1"><span className="text-[#555] min-w-[70px]">UPI ID:</span><span className="font-mono font-medium">{upiId}</span></div>}
                  </div>
                </div>
              )}
              {qrDetails.showQr && (
                <div className="flex flex-col items-center justify-center p-2 bg-[#fdf8ee] border border-[#d9cfb8] rounded-sm shrink-0">
                  <QRCodeSVG value={qrDetails.qrValue} size={62} level="M" />
                  <span className="text-[8.5px] font-bold text-[#6b1a1a] mt-1 tracking-tight">{qrDetails.label}</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right: Totals Box with Maroon Banner */}
        <div className="space-y-2">
        <div className="border border-[#d9cfb8] rounded-sm overflow-hidden text-[11px]">
          <div className="flex justify-between px-3 py-1.5 border-b border-[#d9cfb8]">
            <span className="text-[#555] font-medium">Subtotal</span>
            <span className="font-bold text-[#222]">Rs. {fmt(subtotalVal)}</span>
          </div>
          {discountAmt > 0 && (
            <div className="flex justify-between px-3 py-1.5 border-b border-[#d9cfb8] text-destructive">
              <span>Discount</span>
              <span className="font-semibold">- Rs. {fmt(discountAmt)}</span>
            </div>
          )}
          {expensesAmt > 0 && (
            <div className="flex justify-between px-3 py-1.5 border-b border-[#d9cfb8]">
              <span className="text-[#555]">Fixed Cost (Expenses)</span>
              <span className="font-semibold text-[#222]">+ Rs. {fmt(expensesAmt)}</span>
            </div>
          )}
          {shippingAmt > 0 && (
            <div className="flex justify-between px-3 py-1.5 border-b border-[#d9cfb8]">
              <span className="text-[#555]">Shipping</span>
              <span className="font-semibold text-[#222]">+ Rs. {fmt(shippingAmt)}</span>
            </div>
          )}
          {tdsAmount > 0 && (
            <div className="flex justify-between px-3 py-1.5 border-b border-[#d9cfb8] text-destructive">
              <span>TDS Deducted</span>
              <span className="font-semibold">- Rs. {fmt(tdsAmount)}</span>
            </div>
          )}
          {(discountAmt > 0 || expensesAmt > 0 || shippingAmt > 0 || tdsAmount > 0 || hasGst) && (
            <div className="flex justify-between px-3 py-1.5 border-b border-[#d9cfb8] bg-[#fdf8ee] font-bold">
              <span>Taxable Amount</span>
              <span>Rs. {fmt(taxableAmount)}</span>
            </div>
          )}
          {hasGst && (
            gstBreakdown.length > 0 ? (
              gstBreakdown.map((t, i) => (
                <div key={i} className="flex justify-between px-3 py-1.5 border-b border-[#d9cfb8]">
                  <span className="text-[#555]">{t.name}</span>
                  <span className="font-medium">+ Rs. {fmt(t.amount)}</span>
                </div>
              ))
            ) : totalTaxAmt > 0 ? (
              effectiveIsInterstate ? (
                <div className="flex justify-between px-3 py-1.5 border-b border-[#d9cfb8]">
                  <span className="text-[#555]">IGST</span>
                  <span className="font-medium">+ Rs. {fmt(totalTaxAmt)}</span>
                </div>
              ) : (
                <>
                  <div className="flex justify-between px-3 py-1.5 border-b border-[#d9cfb8]">
                    <span className="text-[#555]">CGST</span>
                    <span className="font-medium">+ Rs. {fmt(totalTaxAmt / 2)}</span>
                  </div>
                  <div className="flex justify-between px-3 py-1.5 border-b border-[#d9cfb8]">
                    <span className="text-[#555]">SGST</span>
                    <span className="font-medium">+ Rs. {fmt(totalTaxAmt / 2)}</span>
                  </div>
                </>
              )
            ) : null
          )}
          {tcsAmount > 0 && (
            <div className="flex justify-between px-3 py-1.5 border-b border-[#d9cfb8] text-emerald-800">
              <span>TCS Collected</span>
              <span className="font-semibold">+ Rs. {fmt(tcsAmount)}</span>
            </div>
          )}
          {effectiveAdjustment !== 0 && (
            <div className="flex justify-between px-3 py-1.5 border-b border-[#d9cfb8] text-gray-700 bg-[#fdf8ee]/60">
              <span>{effectiveAdjustmentName}</span>
              <span className="font-semibold">{effectiveAdjustment > 0 ? "+ " : ""}{fmt(effectiveAdjustment)}</span>
            </div>
          )}

          {/* Grand Total Solid Maroon Banner */}
          <div className="bg-[#6b1a1a] text-white font-black flex justify-between px-3 py-2 text-[13px]">
            <span>GRAND TOTAL</span>
            <span>Rs. {fmt(grandTotal)}</span>
          </div>
        </div>

        <div className="text-[10px] text-[#333] space-y-0.5 px-1">
          <span className="font-bold text-[#222] block">Amount in words:</span>
          <div className="italic text-[#444] border-b border-dotted border-[#999] pb-1 min-h-[20px]">
            {words}
          </div>
        </div>
        </div>
      </div>

      {/* Notes Section (Only if added) */}
      {showNotes && notesText && (
        <div className="mb-4 p-3 border border-[#d9cfb8] bg-[#fdf8ee] rounded-sm text-[10.5px]">
          <span className="font-bold text-[#6b1a1a] uppercase tracking-wide block mb-0.5">Notes:</span>
          <div className="whitespace-pre-wrap leading-relaxed text-[#333]">{notesText}</div>
        </div>
      )}

      {/* Terms & Conditions */}
      <div className="text-[9.5px] text-[#555] mb-8 space-y-1">
        <span className="font-bold text-[#333] block">Terms & Conditions:</span>
        <ol className="list-decimal list-inside space-y-0.5 leading-snug pl-1">
          <li>Payment is due within 15 days. Late payments incur interest at 18% p.a.</li>
          <li>Goods/services are as described in this invoice. Report any dispute within 7 days.</li>
          <li>This is a computer-generated invoice; signature is not required where applicable.</li>
        </ol>
      </div>

      {/* Signatures */}
      <div className="grid grid-cols-2 gap-8 items-end mb-6 text-[10.5px]">
        <div className="text-center">
          <div className="w-48 mx-auto border-t border-[#444] pt-1 text-[#444] font-medium">
            Customer Signature
          </div>
        </div>

        <div className="text-center">
          <div className="text-[10.5px] font-bold text-[#222] mb-1">
            For {org?.name || "YOUR BUSINESS NAME"}
          </div>
          <div className="min-h-[40px] flex items-end justify-center mb-1">
            <OrgSignatureVisual org={org} showSignature={showSignature} maxHeight={44} fontSize={26} />
          </div>
          <div className="w-56 mx-auto border-t border-[#444] pt-1 text-[#222] font-bold">
            Authorised Signatory
          </div>
        </div>
      </div>

      {/* Bottom Center Greeting & Powered By */}
      <div className="mt-auto pt-6">
        <div className="text-center text-[#6b1a1a] font-bold text-sm tracking-wide">
          Thank you for your business!
        </div>
        <PoweredByAassay />
      </div>
    </div>
  );
}
