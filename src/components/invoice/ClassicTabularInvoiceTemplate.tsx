import { isRetailOrg } from "@/lib/business-category";
import React, { useMemo } from "react";
import { QRCodeSVG } from "qrcode.react";
import { numberToWords } from "@/lib/number-to-words";
import { resolveLineTaxRate, computeDocumentTotals, computeLineFinancials } from "@/lib/invoiceCalculations";
import { InvoiceTotalsTable } from "./InvoiceTotalsTable";
import { OrgSignatureVisual, parseOrgAddressObj, resolveOrgLogoUrl, resolveDocumentMeta, resolvePaymentQrDetails, resolveInvoiceBankDetails, PoweredByAassay, formatInvoiceAddressState } from "./OrgBrandingHelpers";
import { getAdaptiveCompanyNameStyle, splitCompanyNameIntoTwoLines } from "@/lib/document-templates";

export interface InvoiceTemplateProps {
  org: any;
  invoice: any;
  lines: any[];
  fmt: (n: number) => string;
  type?: "invoice" | "estimate" | "bill" | "po";
  taxBreakdown?: { name: string; amount: number; rate?: number }[];
  isInterstate?: boolean;
  showSignature?: boolean;
}

function formatAmountInWords(num: number): string {
  const rounded = Math.round(num * 100) / 100;
  const integerPart = Math.floor(Math.abs(rounded));
  const decimalPart = Math.round((Math.abs(rounded) - integerPart) * 100);
  let words = numberToWords(integerPart) + " Rupees";
  if (decimalPart > 0) {
    words += " and " + numberToWords(decimalPart) + " Paise";
  }
  return words + " Only";
}

export function ClassicTabularInvoiceTemplate({
  org,
  invoice,
  lines,
  fmt,
  type = "invoice",
  taxBreakdown = [],
  isInterstate = false,
  showSignature = true,
}: InvoiceTemplateProps) {
  const primary = (org?.template_accent_color as string) || "#1e293b";
  const accent = "#334155";

  const snapshot = (invoice?.metadata as any) || {};
  const hasGst = snapshot.has_gst !== undefined
    ? Boolean(snapshot.has_gst)
    : Boolean((org?.gst_number || org?.tax_number)?.trim() && org?.gst_enabled !== false);

  const cl = invoice?.clients || invoice?.client || invoice?.vendors;
  const isRetailDoc = Boolean((invoice?.metadata as any)?.is_retail || isRetailOrg(org));
  const referredBy = (invoice?.metadata as any)?.referred_by;
  const referredByLabel = (invoice?.metadata as any)?.referred_by_label || "Referred By";
  const billToName = cl?.company_name || cl?.display_name || cl?.name || invoice?.client_name || "";
  const billToGst = cl?.tax_number || cl?.gst_number || cl?.gstin || invoice?.client_gst || "";
  const billToEmail = cl?.email || invoice?.client_email || "";
  const billToPhone = cl?.phone || cl?.mobile || invoice?.client_phone || "";

  // Parse billing address
  const getAddressString = (addr: any) => {
    if (!addr) return "";
    if (typeof addr === "string") {
      try {
        const p = JSON.parse(addr);
        if (p && typeof p === "object") return [p.street, p.city, formatInvoiceAddressState(p.state), p.zip, p.country].filter(Boolean).join(", ");
      } catch {}
      return addr;
    }
    const parts = [addr.street, addr.city, formatInvoiceAddressState(addr.state), addr.zip, addr.country].filter(Boolean);
    return parts.join(", ");
  };
  const billToAddress = getAddressString(invoice?.billing_address || cl?.billing_address || cl?.address);
  
  // Parse shipping address
  let shipToName = billToName;
  let shipToAddress = billToAddress;
  let shipToContact = billToPhone;
  let shipToEmail = billToEmail;
  let shipToGst = billToGst;
  const isShipSameAsBill = Boolean(snapshot.shipping_same_as_billing || org?.shipping_same_as_billing);
  const sAddr = isShipSameAsBill ? null : (invoice?.shipping_address || cl?.shipping_address);
  if (sAddr) {
    let s: any = sAddr;
    if (typeof sAddr === "string") {
      try { s = JSON.parse(sAddr); } catch { s = sAddr; }
    }
    if (s && typeof s === "object") {
      if (s.name) shipToName = s.name;
      shipToAddress = getAddressString(s) || shipToAddress;
      if (s.phone || s.contact) shipToContact = s.phone || s.contact;
      if (s.email) shipToEmail = s.email;
      if (s.gstin || s.tax_number) shipToGst = s.gstin || s.tax_number;
    } else if (typeof s === "string") {
      shipToAddress = s;
    }
  }

  const orgAddrObj = parseOrgAddressObj(org);
  const logoUrl = resolveOrgLogoUrl(org, invoice);
  const { number: docNumber, formattedDate, formattedDueDate, hideDueDate } = resolveDocumentMeta(invoice, type);
  const qrDetails = resolvePaymentQrDetails(org, invoice, type);

  const customFields = org?.custom_fields || [];

  const getTitleText = () => {
    if (type === "estimate") return "QUOTATION";
    if (type === "po") return "PURCHASE ORDER";
    if (type === "bill") return "PURCHASE INVOICE";
    return hasGst ? "TAX INVOICE" : "INVOICE";
  };

  const docNumberLabel = type === "estimate" ? "Quotation No." : type === "po" ? "P.O. No." : type === "bill" ? "Bill No." : "Invoice No.";
  const docDateLabel = type === "estimate" ? "Quotation Date" : type === "po" ? "P.O. Date" : type === "bill" ? "Bill Date" : "Invoice Date";
  const docDueDateLabel = type === "estimate" ? "Valid Till" : "Due Date";

  const hasIGST = isInterstate;
  const totalTax = taxBreakdown.reduce((sum, t) => sum + t.amount, 0);

  const poNumber = invoice?.po_number || invoice?.reference_number;
  const ewayBill = invoice?.eway_bill_no;
  const vehicleNo = invoice?.vehicle_number || invoice?.eway_vehicle_no;

  const extractCity = (addr: any) => {
    if (!addr) return "";
    if (typeof addr === "object") return addr.city || addr.state || "";
    if (typeof addr === "string") {
      try {
        const parsed = JSON.parse(addr);
        if (parsed && typeof parsed === "object") return parsed.city || parsed.state || "";
      } catch {
        const parts = addr.split(",").map((p: string) => p.trim()).filter(Boolean);
        if (parts.length >= 2) {
          const secondOrThird = parts[1];
          if (secondOrThird && isNaN(Number(secondOrThird))) return secondOrThird;
        }
        return parts[0] || "";
      }
    }
    return "";
  };

  const clientCity = extractCity(invoice?.shipping_address) || extractCity(invoice?.billing_address) || extractCity(invoice?.clients?.billing_address) || (typeof invoice?.clients?.city === "string" ? invoice.clients.city : "") || "";
  const resolvedPlaceOfSupply = clientCity || invoice?.place_of_supply || (invoice?.clients as any)?.state || org?.address?.state || "";

  // Bank Info resolution (single source of truth)
  const resolvedBank = resolveInvoiceBankDetails(org, invoice);
  const resolvedBankName = resolvedBank.bankName;
  const resolvedAccountHolder = resolvedBank.bankAccountName;
  const resolvedAccountNumber = resolvedBank.bankAccountNumber;
  const resolvedIfsc = resolvedBank.bankIfsc;
  const resolvedBranch = resolvedBank.bankBranch;
  const upiId = qrDetails.upiId;
  const showBankDetails = resolvedBank.showBank && Boolean(resolvedBankName || resolvedAccountNumber || resolvedIfsc || resolvedBranch);
  const showTerms = invoice?.metadata?.show_terms !== false;
  const showNotes = invoice?.metadata?.show_notes !== false;
  
  const orgName = org?.name || org?.business_name || "";
  const companyStyle = getAdaptiveCompanyNameStyle(orgName);
  const { line1: orgLine1, line2: orgLine2 } = splitCompanyNameIntoTwoLines(orgName);

  const upiString = qrDetails.upiString;

  return (
    <div className="invoice-printable w-full min-h-[297mm] flex flex-col bg-white text-black p-5 sm:p-6 font-sans" style={{ fontSize: "11px", color: "#333" }}>
      {/* HEADER SECTION */}
      
      <div className="flex justify-between items-start mb-2.5">
        <h1 className="text-lg font-bold uppercase tracking-wider mb-1.5">{getTitleText()}</h1>
      </div>
      <div className="grid grid-cols-2 gap-3 border border-gray-400 mb-3">
        <div className="p-2.5 border-r border-gray-400 flex items-start">
           {logoUrl && <img src={logoUrl} className="h-10 max-w-[110px] object-contain mr-3 shrink-0 self-start mt-0.5" alt="Logo" />}
           <div className="min-w-0 flex-1">
             <h2 className={companyStyle.className} style={{color: primary, fontSize: companyStyle.fontSize, lineHeight: companyStyle.lineHeight}}>
               <span className="block">{orgLine1}</span>
               {orgLine2 && <span className="block">{orgLine2}</span>}
             </h2>
             <p className="whitespace-pre-wrap mt-0.5 text-[10px] text-gray-600 leading-tight">{orgAddrObj?.street || ""}</p>
             <p className="text-[10px] text-gray-600 leading-tight">{[orgAddrObj?.city, formatInvoiceAddressState(orgAddrObj?.state), orgAddrObj?.zip].filter(Boolean).join(", ")}</p>
             {org?.gst_number && <p className="mt-1 text-[10px]"><strong>GSTIN:</strong> {org.gst_number}</p>}
             {org?.email && <p className="mt-0.5 text-[10px]"><strong>Email:</strong> {org.email}</p>}
             {org?.phone && <p className="mt-0.5 text-[10px]"><strong>Mobile:</strong> {org.phone}</p>}
           </div>
        </div>
        <div className="grid grid-cols-3 gap-2 p-2 text-[10px]">
           <div>
             <p className="font-semibold text-gray-500">{docNumberLabel}</p>
             <p className="font-bold">{docNumber || "-"}</p>
           </div>
           <div>
             <p className="font-semibold text-gray-500">{docDateLabel}</p>
             <p className="font-bold">{formattedDate || "-"}</p>
           </div>
           <div>
             <p className="font-semibold text-gray-500">{docDueDateLabel}</p>
             <p className="font-bold">{(!hideDueDate && formattedDueDate) || "-"}</p>
           </div>
           
           {poNumber && (
             <div>
               <p className="font-semibold text-gray-500">P.O. No.</p>
               <p className="font-bold">{poNumber}</p>
             </div>
           )}
           {type !== "po" && ewayBill && (
             <div>
               <p className="font-semibold text-gray-500">E-Way Bill No.</p>
               <p className="font-bold">{ewayBill}</p>
             </div>
           )}
           {type !== "po" && vehicleNo && (
             <div>
               <p className="font-semibold text-gray-500">Vehicle No.</p>
               <p className="font-bold">{vehicleNo}</p>
             </div>
           )}
           
           {customFields.slice(0, 3).map((cf: any, idx: number) => (
             <div key={idx}>
               <p className="font-semibold text-gray-500">{cf.name}</p>
               <p className="font-bold">{cf.value}</p>
             </div>
           ))}
        </div>
      </div>
      

      {/* BILL TO / SHIP TO */}
      <div className="grid grid-cols-2 gap-3 mb-3">
        <div className="border border-gray-400">
          <div className="text-white font-bold px-3 py-1 text-xs" style={{backgroundColor: primary}}>{type === "bill" ? "BILL FROM" : "BILL TO"}</div>
          <div className="p-2.5">
            <h3 className="font-bold text-xs mb-0.5">{billToName}</h3>
            <p className="whitespace-pre-wrap leading-tight text-[10px] text-gray-600">{billToAddress}</p>
            {billToGst && <p className="mt-2"><strong>GSTIN:</strong> {billToGst}</p>}
            {billToEmail && <p className="mt-1"><strong>Email:</strong> {billToEmail}</p>}
            {billToPhone && <p className="mt-0.5"><strong>Mobile:</strong> {billToPhone}</p>}
          </div>
        </div>
        
        <div className="border border-gray-400">
          <div className="text-white font-bold px-3 py-1 text-xs" style={{backgroundColor: primary}}>{referredBy ? referredByLabel.toUpperCase() : (type === "bill" ? "SHIP FROM" : "SHIP TO")}</div>
          <div className="p-2.5">
            {referredBy ? (
              <h3 className="font-bold text-xs mb-0.5">{referredBy}</h3>
            ) : (!isRetailDoc && (
              <h3 className="font-bold text-xs mb-0.5">{shipToName}</h3>
            ))}
            <p className="whitespace-pre-wrap leading-tight text-[10px] text-gray-600">{shipToAddress}</p>
            {shipToGst && <p className="mt-2"><strong>GSTIN:</strong> {shipToGst}</p>}
            {shipToEmail && <p className="mt-1"><strong>Email:</strong> {shipToEmail}</p>}
            {shipToContact && <p className="mt-0.5"><strong>Mobile:</strong> {shipToContact}</p>}
          </div>
        </div>
      </div>

      {/* ITEMS TABLE */}
      <div className="w-full mb-3 border border-gray-400">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="text-white text-[10px]" style={{backgroundColor: primary}}>
              <th className="py-1.5 px-2 text-center w-8">S.No.</th>
              <th className="py-1.5 px-2">Description of Goods / Services</th>
              {hasGst && <th className="py-1.5 px-2 text-center">HSN / SAC</th>}
              <th className="py-1.5 px-2 text-center">Qty</th>
              <th className="py-1.5 px-2 text-center">Unit</th>
              <th className="py-1.5 px-2 text-right">Rate (₹)</th>
              <th className="py-1.5 px-2 text-right" style={{backgroundColor: accent}}>Subtotal (₹)</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line, idx) => {
              const effectiveDisc = Number(invoice?.total_discount ?? (invoice?.discount_type === "percentage" ? (Number(invoice?.subtotal || 0) * Number(invoice?.discount || 0)) / 100 : invoice?.discount) ?? 0);
              const dRatio = invoice?.subtotal > 0 && effectiveDisc > 0 ? Math.min(1, effectiveDisc / Number(invoice.subtotal)) : 0;
              const { qty, rate, taxableAmt, taxRate, taxAmt, lineTotal } = computeLineFinancials(line, dRatio);
              const itemName = line.name || line.items?.name || line.item?.name || line.item_name || (line.description ? String(line.description).split("\n")[0] : "") || "Item";
              const itemDesc = (line.name || line.items?.name || line.item?.name || line.item_name)
                ? (line.description && line.description !== itemName ? line.description : "")
                : (line.description && String(line.description).includes("\n") ? String(line.description).split("\n").slice(1).join("\n") : "");

              return (
              <tr key={idx} className="border-b border-gray-200">
                <td className="py-1.5 px-2 text-center border-r border-gray-200">{idx + 1}</td>
                <td className="py-1.5 px-2 border-r border-gray-200">
                  <div className="font-semibold text-[11px]">{itemName}</div>
                  {itemDesc ? (
                    <div className="text-[9px] text-gray-500 mt-0.5 whitespace-pre-wrap opacity-75">{itemDesc}</div>
                  ) : null}
                </td>
                {hasGst && <td className="py-1.5 px-2 text-center border-r border-gray-200">{line.item?.hsn_code || line.hsn_code || line.hsn || line.hsn_sac || line.items?.hsn_code || "-"}</td>}
                <td className="py-1.5 px-2 text-center border-r border-gray-200">{qty}</td>
                <td className="py-1.5 px-2 text-center border-r border-gray-200">{line.item?.unit || line.unit || line.items?.unit || "PCS"}</td>
                <td className="py-1.5 px-2 text-right border-r border-gray-200">{fmt(rate).replace('₹', '').trim()}</td>
                <td className="py-1.5 px-2 text-right font-bold" style={{color: primary}}>
                  {fmt(lineTotal).replace('₹', '').trim()}
                </td>
              </tr>
            );})}
            {(!lines || lines.length === 0) && (
              <tr className="border-b border-gray-200">
                <td colSpan={hasGst ? 7 : 4} className="py-6 text-center text-gray-400 italic">No items added to this document</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* FOOTER GRID */}
      <div className="grid grid-cols-2 gap-3">
        
        {/* LEFT COLUMN */}
        <div>
           {/* BANK & PAYMENT DETAILS (WITH SCAN & PAY QR NESTED) */}
           {type !== "po" && (showBankDetails || upiId || qrDetails.showQr) && (
             <div className="border mb-2.5 border-gray-400">
               <div className="text-white font-bold px-3 py-1.5 text-xs flex justify-between items-center" style={{backgroundColor: primary}}>
                 <span>{showBankDetails ? "BANK & PAYMENT DETAILS" : "PAYMENT QR"}</span>
                 {upiId && <span className="text-[9px] opacity-90 font-normal">Instant UPI Payment</span>}
               </div>
               <div className="p-2.5 flex items-center justify-between gap-2.5">
                 {showBankDetails && (
                   <div className="grid grid-cols-[105px_1fr] gap-x-2 gap-y-1 text-[10px] flex-1">
                     {resolvedBankName && <><div className="font-semibold text-gray-600">Bank Name :</div><div className="font-medium text-gray-900">{resolvedBankName}</div></>}
                     {resolvedAccountHolder && <><div className="font-semibold text-gray-600">A/C Holder :</div><div className="font-medium text-gray-900">{resolvedAccountHolder}</div></>}
                     {resolvedAccountNumber && <><div className="font-semibold text-gray-600">Account No :</div><div className="font-mono font-bold text-gray-900 tracking-wider">{resolvedAccountNumber}</div></>}
                     {resolvedIfsc && <><div className="font-semibold text-gray-600">IFSC Code :</div><div className="font-mono font-bold text-gray-900">{resolvedIfsc}</div></>}
                     {resolvedBranch && <><div className="font-semibold text-gray-600">Branch :</div><div className="text-gray-900">{resolvedBranch}</div></>}
                     {upiId && <><div className="font-semibold text-gray-600">UPI ID :</div><div className="font-mono font-semibold text-emerald-700">{upiId}</div></>}
                   </div>
                 )}
                 {qrDetails.showQr && (
                   <div className="flex flex-col items-center justify-center p-2 bg-gray-50 border border-gray-300 rounded shrink-0">
                     <QRCodeSVG value={qrDetails.qrValue} size={62} level="M" />
                     <span className="text-[8.5px] font-bold text-gray-700 mt-1 tracking-tight">{qrDetails.label}</span>
                   </div>
                 )}
               </div>
             </div>
           )}

           {/* TERMS */}
           {showTerms && <div className="border mb-2.5 border-gray-400">
             <div className="text-white font-bold px-3 py-1 text-xs" style={{backgroundColor: primary}}>TERMS &amp; CONDITIONS</div>
             <div className="p-2.5 text-[8.5px] leading-tight whitespace-pre-wrap">
               {invoice?.terms_conditions || org?.default_terms || "1. Goods once sold will not be taken back.\n2. Interest @ 18% p.a. will be charged if payment is delayed."}
             </div>
           </div>}
           
           {/* NOTES */}
           {showNotes && invoice?.notes && (
             <div className="border mb-2.5 border-gray-400">
               <div className="text-white font-bold px-3 py-1 text-xs" style={{backgroundColor: primary}}>NOTES</div>
               <div className="p-3 text-[9px] whitespace-pre-wrap">
                 {invoice.notes}
               </div>
             </div>
           )}
        </div>

        {/* RIGHT COLUMN */}
        <div>
           {/* TOTALS */}
           <InvoiceTotalsTable
             invoice={invoice}
             lines={lines}
             taxBreakdown={taxBreakdown}
             hasGst={hasGst}
             fmt={fmt}
             primaryColor={primary}
             accentColor={accent}
             type={type}
             isInterstate={isInterstate}
           />

           <div className="flex justify-end items-end mt-4">
              <div className="text-center min-w-[180px]">
                 <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'flex-end', minHeight: 44, marginBottom: 4 }}>
                   <OrgSignatureVisual org={org} showSignature={showSignature} maxHeight={44} fontSize={28} />
                 </div>
                 <div className="border-b border-gray-400 w-full mb-1.5"></div>
                 <div className="font-bold text-[10px] text-gray-800">Authorized Signatory</div>
                 <div className="text-[9px] text-gray-500">{org?.name || ""}</div>
              </div>
           </div>
        </div>

      </div>

      <div className="mt-auto pt-3">
        <div className="text-center text-[10.5px] font-bold text-gray-700 mb-1">
          Thank you for your business!
        </div>
        <PoweredByAassay />
      </div>
    </div>
  );
}

