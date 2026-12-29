import { InvoiceTotalsTable } from "./InvoiceTotalsTable";
import { OrgSignatureVisual, resolveOrgLogoUrl, resolveDocumentMeta, resolvePaymentQrDetails, resolvePartyGst, resolveInvoiceBankDetails, PoweredByAassay, formatInvoiceAddressState } from "./OrgBrandingHelpers";
import { getAdaptiveCompanyNameStyle, splitCompanyNameIntoTwoLines } from "@/lib/document-templates";
import { resolveLineTaxRate, computeDocumentTotals, computeLineFinancials } from "@/lib/invoiceCalculations";
import { useMemo } from "react";
import { QRCodeSVG } from "qrcode.react";
import { numberToWords } from "@/lib/number-to-words";
import { INDIAN_STATES } from "@/lib/constants";
import { MapPin, Phone, Mail, Globe, CreditCard, FileText, Calendar, Building2, User, ShieldCheck, QrCode } from "lucide-react";
import { isRetailOrg } from "@/lib/business-category";

interface CorporateBlueInvoiceTemplateProps {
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

export function CorporateBlueInvoiceTemplate({
  org,
  invoice,
  lines,
  fmt,
  type = "invoice",
  taxBreakdown = [],
  isInterstate = false,
  showSignature = true,
}: CorporateBlueInvoiceTemplateProps) {
  const primaryBlue = "#0a47d0";
  const darkNavy = "#002060";
  const lightBlueBg = "#eef4ff";
  const lightBorder = "#c7d2fe";
  const snapshot = (invoice?.metadata as any) || {};
  const hasGst = snapshot.has_gst !== undefined
    ? Boolean(snapshot.has_gst)
    : Boolean((org?.gst_number || org?.tax_number)?.trim() && org?.gst_enabled !== false);

  const isRetailDoc = Boolean((invoice?.metadata as any)?.is_retail || isRetailOrg(org));
  const rawBillToObj = invoice?.billing_address || (invoice?.clients as any)?.billing_address || (invoice?.vendors as any)?.billing_address;
  const parsedBillTo = typeof rawBillToObj === "string" ? (() => { try { return JSON.parse(rawBillToObj); } catch { return null; } })() : rawBillToObj;

  const clientName = (invoice?.metadata as any)?.client_name || (parsedBillTo && typeof parsedBillTo === "object" ? parsedBillTo.name : null) || (invoice.clients as any)?.display_name || (invoice.clients as any)?.company_name || (invoice.vendors as any)?.name || (invoice.vendors as any)?.display_name || invoice.client_name || "Client Name";
  const clientGst = resolvePartyGst(invoice, parsedBillTo);
  const referredBy = (invoice?.metadata as any)?.referred_by;
  const referredByLabel = (invoice?.metadata as any)?.referred_by_label || "Referred By";
  const clientPhone = (invoice?.metadata as any)?.client_mobile || (parsedBillTo && typeof parsedBillTo === "object" ? parsedBillTo.phone : null) || (invoice.clients as any)?.phone || (invoice.vendors as any)?.phone || invoice.client_phone;
  const { number, formattedDate, formattedDueDate, hideDueDate } = resolveDocumentMeta(invoice, type);
  const logoUrl = resolveOrgLogoUrl(org, invoice);
  const qrDetails = resolvePaymentQrDetails(org, invoice, type);
  const balanceDue = type === "estimate" ? Number(invoice.total) : Number(invoice.balance_due ?? invoice.total);

  // Address parsing
  const addressLines: string[] = useMemo(() => {
    if (!org?.address) return [];
    try {
      const a = typeof org.address === "string" ? JSON.parse(org.address) : org.address;
      const res: string[] = [];
      if (a?.street) res.push(a.street);
      const cityLine = [a?.city, formatInvoiceAddressState(a?.state), a?.zip].filter(Boolean).join(", ");
      if (cityLine) res.push(cityLine);
      if (a?.country) res.push(a.country);
      return res;
    } catch {
      return [];
    }
  }, [org?.address]);

  // Billing & Shipping address parsing
  const parsePartyLines = (raw: any): { lines: string[]; name: string } => {
    if (!raw) return { lines: [], name: "" };
    try {
      const a = typeof raw === "string" ? JSON.parse(raw) : raw;
      if (a && typeof a === "object") {
        const res: string[] = [];
        if (a?.street) res.push(a.street);
        const cityLine = [a?.city, formatInvoiceAddressState(a?.state), a?.zip].filter(Boolean).join(", ");
        if (cityLine) res.push(cityLine);
        if (a?.country) res.push(a.country);
        return { lines: res, name: a?.name || "" };
      }
      return { lines: [String(raw)], name: "" };
    } catch {
      return { lines: String(raw).trim() ? [String(raw).trim()] : [], name: "" };
    }
  };

  const billingAddressLines: string[] = useMemo(() => {
    const raw = invoice.billing_address || (invoice.clients as any)?.billing_address || (invoice.clients as any)?.address || (invoice.vendors as any)?.address;
    return parsePartyLines(raw).lines;
  }, [invoice?.billing_address, invoice?.clients, invoice?.vendors]);

  const isShipSameAsBill = Boolean(snapshot.shipping_same_as_billing || org?.shipping_same_as_billing);

  const { shipToName, shippingAddressLines, shipToGst, shipToPhone } = useMemo(() => {
    if (isShipSameAsBill) {
      return {
        shipToName: clientName,
        shippingAddressLines: billingAddressLines,
        shipToGst: clientGst,
        shipToPhone: clientPhone,
      };
    }
    const rawShip = invoice.shipping_address || (invoice.clients as any)?.shipping_address;
    if (rawShip) {
      const parsed = parsePartyLines(rawShip);
      const sObj = typeof rawShip === "string" ? (() => { try { return JSON.parse(rawShip); } catch { return null; } })() : rawShip;
      return {
        shipToName: parsed.name || clientName,
        shippingAddressLines: parsed.lines,
        shipToGst: sObj && typeof sObj === "object" ? String(sObj.gstin || sObj.tax_number || sObj.gst_number || "") : "",
        shipToPhone: sObj && typeof sObj === "object" ? String(sObj.phone || sObj.contact || "") : "",
      };
    }
    return {
      shipToName: clientName,
      shippingAddressLines: isRetailDoc ? [] : billingAddressLines,
      shipToGst: isRetailDoc ? "" : clientGst,
      shipToPhone: isRetailDoc ? "" : clientPhone,
    };
  }, [invoice?.shipping_address, invoice?.clients, clientName, isRetailDoc, billingAddressLines, isShipSameAsBill, clientGst, clientPhone]);

  // Place of Supply
  const placeOfSupply = useMemo(() => {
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
    if (clientCity) return clientCity;
    const pos = invoice.place_of_supply || (invoice.billing_address as any)?.state || org?.state;
    if (!pos) return "Maharashtra (27)";
    const foundState = INDIAN_STATES.find(s => s.code === pos || s.name.toLowerCase() === String(pos).toLowerCase());
    if (foundState) return `${foundState.name} (${foundState.code})`;
    return String(pos);
  }, [invoice.place_of_supply, invoice.billing_address, invoice.shipping_address, org?.state]);

  // Detailed tax rates mapping for middle breakdown
  const taxGroupBreakdown = useMemo(() => {
    const map: Record<number, number> = {}; // rate % -> taxable amount
    for (const l of lines) {
      const rawTax = l.tax_rate && typeof l.tax_rate === "object" ? l.tax_rate.rate : l.tax_rate;
      const rate = Number(rawTax || l.tax_rates?.rate || l.tax_percent || l.gst_rate || (l.tax_amount > 0 && l.amount > 0 ? Math.round((l.tax_amount / l.amount) * 100) : 0));
      const taxAmt = Number(l.tax_amount || 0);
      if (taxAmt > 0) {
        map[rate] = (map[rate] || 0) + taxAmt;
      }
    }
    return Object.entries(map).map(([rateStr, totalTaxAmt]) => ({
      rate: Number(rateStr),
      amount: totalTaxAmt,
    }));
  }, [lines]);

  const totalQty = useMemo(() => lines.reduce((acc, l) => acc + Number(l.quantity || 0), 0), [lines]);
  const totalTax = useMemo(() => Number(invoice.total_tax || 0), [invoice.total_tax]);
  const subtotal = useMemo(() => (!hasGst && totalTax === 0 && Number(invoice.subtotal || 0) < Number(invoice.total || 0) ? Number(invoice.total) : Number(invoice.subtotal || invoice.total)), [invoice.subtotal, invoice.total, hasGst, totalTax]);
  const grandTotal = useMemo(() => Number(invoice.total || 0), [invoice.total]);

  const { line1: orgLine1, line2: orgLine2 } = splitCompanyNameIntoTwoLines(org?.name);
  const titleText = type === "estimate" ? "QUOTATION" : (type === "po" ? "PURCHASE ORDER" : (type === "bill" ? "PURCHASE INVOICE" : (hasGst ? "TAX INVOICE" : "INVOICE")));

  return (
    <div
      className="invoice-printable bg-white text-slate-800"
      style={{
        fontFamily: "'Inter', sans-serif, system-ui",
        fontSize: 12,
        lineHeight: 1.4,
        padding: "16px 22px",
        color: "#0f172a",
        boxSizing: "border-box",
        minHeight: "297mm",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {/* 1. Header Section */}
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 14 }}>
        {/* Company Info Left */}
        <div style={{ flex: 1, paddingRight: 20 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 6 }}>
            {logoUrl ? (
              <img src={logoUrl} alt={org?.name || "Logo"} style={{ maxHeight: 54, maxWidth: 180, objectFit: "contain", flexShrink: 0 }} />
            ) : (
              org?.template_show_logo !== false && (
                <div style={{ width: 42, height: 42, background: primaryBlue, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", borderRadius: 8, fontWeight: 900, fontSize: 22, flexShrink: 0 }}>
                  {org?.name?.trim()?.charAt(0)?.toUpperCase() || "B"}
                </div>
              )
            )}
            <div>
              <div style={{ fontSize: getAdaptiveCompanyNameStyle(org?.name).fontSize, fontWeight: 900, color: darkNavy, letterSpacing: -0.3, lineHeight: getAdaptiveCompanyNameStyle(org?.name).lineHeight }}>
                <div>{orgLine1}</div>
                {orgLine2 && <div>{orgLine2}</div>}
              </div>
              {org?.tagline && (
                <div style={{ fontSize: 11, color: "#64748b", marginTop: 2 }}>
                  {org.tagline}
                </div>
              )}
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 3, marginTop: 10, fontSize: 11, color: "#334155" }}>
            {addressLines.length > 0 && (
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <MapPin style={{ width: 13, height: 13, color: primaryBlue, flexShrink: 0 }} />
                <span>{addressLines.join(", ")}</span>
              </div>
            )}
            {org?.phone && (
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <Phone style={{ width: 13, height: 13, color: primaryBlue, flexShrink: 0 }} />
                <span>{org.phone}</span>
              </div>
            )}
            {org?.email && (
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <Mail style={{ width: 13, height: 13, color: primaryBlue, flexShrink: 0 }} />
                <span>{org.email}</span>
              </div>
            )}
            {org?.website && (
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <Globe style={{ width: 13, height: 13, color: primaryBlue, flexShrink: 0 }} />
                <span>{org.website}</span>
              </div>
            )}
            {org?.gst_enabled && org?.gst_number && (
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, marginTop: 2 }}>
                <Building2 style={{ width: 13, height: 13, color: primaryBlue, flexShrink: 0 }} />
                <span>GSTIN: {org.gst_number}</span>
              </div>
            )}
          </div>
        </div>

        {/* Divider */}
        <div style={{ width: 1.5, background: "#cbd5e1", margin: "0 16px" }} />

        {/* Invoice Meta Right */}
        <div style={{ width: 310, flexShrink: 0 }}>
          <div style={{ fontSize: 24, fontWeight: 900, color: darkNavy, letterSpacing: 0.5, textTransform: "uppercase", textAlign: "right" }}>
            {titleText}
          </div>
          <div style={{ height: 3.5, background: primaryBlue, width: "100%", marginTop: 4, marginBottom: 14, borderRadius: 2 }} />

          <div style={{ display: "flex", flexDirection: "column", gap: 7, fontSize: 11 }}>
            <div style={{ display: "grid", gridTemplateColumns: "22px 104px 1fr", alignItems: "center", columnGap: 8 }}>
              <div style={{ background: lightBlueBg, color: primaryBlue, width: 22, height: 22, display: "flex", alignItems: "center", justifyContent: "center", borderRadius: 4 }}>
                <FileText style={{ width: 13, height: 13 }} />
              </div>
              <span style={{ fontWeight: 700, textAlign: "left" }}>{type === "estimate" ? "Quotation No." : (type === "po" ? "PO No." : (type === "bill" ? "Bill No." : "Invoice No."))}</span>
              <span style={{ fontWeight: 600, color: "#0f172a", textAlign: "left" }}>: {number || "-"}</span>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "22px 104px 1fr", alignItems: "center", columnGap: 8 }}>
              <div style={{ background: lightBlueBg, color: primaryBlue, width: 22, height: 22, display: "flex", alignItems: "center", justifyContent: "center", borderRadius: 4 }}>
                <Calendar style={{ width: 13, height: 13 }} />
              </div>
              <span style={{ fontWeight: 700, textAlign: "left" }}>{type === "estimate" ? "Quotation Date" : (type === "po" ? "PO Date" : (type === "bill" ? "Bill Date" : "Invoice Date"))}</span>
              <span style={{ fontWeight: 600, color: "#0f172a", textAlign: "left" }}>: {formattedDate || "-"}</span>
            </div>

            {((type === "invoice" || type === "bill") && formattedDueDate && !isRetailDoc && !hideDueDate) && (
              <div style={{ display: "grid", gridTemplateColumns: "22px 104px 1fr", alignItems: "center", columnGap: 8 }}>
                <div style={{ background: lightBlueBg, color: primaryBlue, width: 22, height: 22, display: "flex", alignItems: "center", justifyContent: "center", borderRadius: 4 }}>
                  <Calendar style={{ width: 13, height: 13 }} />
                </div>
                <span style={{ fontWeight: 700, textAlign: "left" }}>Due Date</span>
                <span style={{ fontWeight: 600, color: "#0f172a", textAlign: "left" }}>: {formattedDueDate}</span>
              </div>
            )}
            {type === "estimate" && formattedDueDate && (
              <div style={{ display: "grid", gridTemplateColumns: "22px 104px 1fr", alignItems: "center", columnGap: 8 }}>
                <div style={{ background: lightBlueBg, color: primaryBlue, width: 22, height: 22, display: "flex", alignItems: "center", justifyContent: "center", borderRadius: 4 }}>
                  <Calendar style={{ width: 13, height: 13 }} />
                </div>
                <span style={{ fontWeight: 700, textAlign: "left" }}>Valid Till</span>
                <span style={{ fontWeight: 600, color: "#0f172a", textAlign: "left" }}>: {formattedDueDate}</span>
              </div>
            )}
            {type === "po" && formattedDueDate && !hideDueDate && (
              <div style={{ display: "grid", gridTemplateColumns: "22px 104px 1fr", alignItems: "center", columnGap: 8 }}>
                <div style={{ background: lightBlueBg, color: primaryBlue, width: 22, height: 22, display: "flex", alignItems: "center", justifyContent: "center", borderRadius: 4 }}>
                  <Calendar style={{ width: 13, height: 13 }} />
                </div>
                <span style={{ fontWeight: 700, textAlign: "left" }}>Delivery Date</span>
                <span style={{ fontWeight: 600, color: "#0f172a", textAlign: "left" }}>: {formattedDueDate}</span>
              </div>
            )}

            <div style={{ display: "grid", gridTemplateColumns: "22px 104px 1fr", alignItems: "center", columnGap: 8 }}>
              <div style={{ background: lightBlueBg, color: primaryBlue, width: 22, height: 22, display: "flex", alignItems: "center", justifyContent: "center", borderRadius: 4 }}>
                <MapPin style={{ width: 13, height: 13 }} />
              </div>
              <span style={{ fontWeight: 700, textAlign: "left" }}>Place of Supply</span>
              <span style={{ fontWeight: 600, color: "#0f172a", textAlign: "left" }}>: {placeOfSupply}</span>
            </div>
          </div>
        </div>
      </div>

      {/* 2. BILL TO & SHIP TO Section */}
      <div style={{ display: "grid", gridTemplateColumns: (!isRetailDoc || shippingAddressLines.length > 0) ? "1fr 1fr" : "1fr", gap: 16, marginBottom: 20 }}>
        <div style={{ border: `1px solid ${lightBorder}`, borderRadius: 6, overflow: "hidden" }}>
          <div style={{ background: lightBlueBg, borderBottom: `1px solid ${lightBorder}`, padding: "6px 12px", display: "flex", alignItems: "center", gap: 8, color: primaryBlue, fontWeight: 800, fontSize: 12 }}>
            <User style={{ width: 15, height: 15 }} />
            <span>{type === "bill" ? "BILL FROM" : "BILL TO"}</span>
          </div>
          <div style={{ padding: "10px 14px", fontSize: 11, background: "#ffffff" }}>
            <div style={{ fontWeight: 800, fontSize: 13, color: darkNavy, marginBottom: 2 }}>{clientName}</div>
            {billingAddressLines.map((line, idx) => (
              <div key={idx} style={{ color: "#475569" }}>{line}</div>
            ))}
            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 20px", marginTop: 6, fontWeight: 600, color: "#1e293b" }}>
              {clientGst && <div>GSTIN : <span style={{ fontWeight: 700 }}>{clientGst}</span></div>}
              {clientPhone && <div>Mobile : <span style={{ fontWeight: 700 }}>{clientPhone}</span></div>}
              {referredBy && <div style={{ color: primaryBlue, fontWeight: 700 }}>{referredByLabel} : <span>{referredBy}</span></div>}
            </div>
          </div>
        </div>

        {(!isRetailDoc || shippingAddressLines.length > 0) && (
          <div style={{ border: `1px solid ${lightBorder}`, borderRadius: 6, overflow: "hidden" }}>
            <div style={{ background: lightBlueBg, borderBottom: `1px solid ${lightBorder}`, padding: "6px 12px", display: "flex", alignItems: "center", gap: 8, color: primaryBlue, fontWeight: 800, fontSize: 12 }}>
              <MapPin style={{ width: 15, height: 15 }} />
              <span>{type === "bill" ? "SHIP FROM" : "SHIP TO"}</span>
            </div>
            <div style={{ padding: "10px 14px", fontSize: 11, background: "#ffffff" }}>
              <div style={{ fontWeight: 800, fontSize: 13, color: darkNavy, marginBottom: 2 }}>{shipToName || clientName}</div>
              {shippingAddressLines.length > 0 ? (
                shippingAddressLines.map((line, idx) => (
                  <div key={idx} style={{ color: "#475569" }}>{line}</div>
                ))
              ) : (
                <div style={{ color: "#64748b" }}>Same as Billing Address</div>
              )}
              {(shipToGst || shipToPhone) && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 20px", marginTop: 6, fontWeight: 600, color: "#1e293b" }}>
                  {shipToGst && <div>GSTIN : <span style={{ fontWeight: 700 }}>{shipToGst}</span></div>}
                  {shipToPhone && <div>Mobile : <span style={{ fontWeight: 700 }}>{shipToPhone}</span></div>}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* 2.5 E-Invoice & E-Way Bill */}
      {type !== "po" && (invoice.irn || invoice.eway_bill_no) && (
        <div style={{ marginBottom: 20, padding: 14, border: "1px solid #cbd5e1", borderRadius: 6, background: "#f8fafc", display: "flex", gap: 24 }}>
          {/* E-Invoice / IRN Details */}
          {(invoice.irn || invoice.ack_no) && (
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: darkNavy, marginBottom: 8, textTransform: "uppercase" }}>E-Invoice Details</div>
              <div style={{ display: "flex", gap: 16 }}>
                <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 6, fontSize: 11 }}>
                  {invoice.irn && <div><span style={{ color: "#64748b" }}>IRN:</span> <strong style={{ wordBreak: "break-all" }}>{invoice.irn}</strong></div>}
                  <div style={{ display: "flex", gap: 16 }}>
                    {invoice.ack_no && <div><span style={{ color: "#64748b" }}>Ack No:</span> <strong>{invoice.ack_no}</strong></div>}
                    {invoice.ack_date && <div><span style={{ color: "#64748b" }}>Ack Date:</span> <strong>{invoice.ack_date}</strong></div>}
                  </div>
                </div>
                {invoice.irn_qr && (
                  <div style={{ padding: 4, background: "#fff", border: "1px solid #cbd5e1", borderRadius: 4 }}>
                    <QRCodeSVG value={invoice.irn_qr} size={56} />
                  </div>
                )}
              </div>
            </div>
          )}
          
          {/* Divider */}
          {invoice.irn && invoice.eway_bill_no && <div style={{ width: 1, background: "#cbd5e1" }} />}
          
          {/* E-Way Bill Details */}
          {invoice.eway_bill_no && (
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: darkNavy, marginBottom: 8, textTransform: "uppercase" }}>E-Way Bill Details</div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px 16px", fontSize: 11 }}>
                <div><span style={{ color: "#64748b" }}>E-Way Bill No:</span> <strong>{invoice.eway_bill_no}</strong></div>
                {invoice.eway_vehicle_no && <div><span style={{ color: "#64748b" }}>Vehicle No:</span> <strong>{invoice.eway_vehicle_no}</strong></div>}
                {invoice.eway_transport_mode && <div><span style={{ color: "#64748b" }}>Mode:</span> <strong>{invoice.eway_transport_mode}</strong></div>}
                {invoice.eway_distance_km && <div><span style={{ color: "#64748b" }}>Distance (Km):</span> <strong>{invoice.eway_distance_km}</strong></div>}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 3. Items Table */}
      <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: 20, border: "1px solid #cbd5e1" }}>
        <thead>
          <tr style={{ background: primaryBlue, color: "#ffffff", fontSize: 11, fontWeight: 700 }}>
            <th style={{ padding: "8px 6px", textAlign: "center", width: 36, borderRight: "1px solid #2563eb" }}>#</th>
            <th style={{ padding: "8px 10px", textAlign: "left", borderRight: "1px solid #2563eb" }}>DESCRIPTION</th>
            {hasGst && <th style={{ padding: "8px 6px", textAlign: "center", width: 90, borderRight: "1px solid #2563eb" }}>HSN / SAC</th>}
            <th style={{ padding: "8px 6px", textAlign: "center", width: 50, borderRight: "1px solid #2563eb" }}>QTY</th>
            <th style={{ padding: "8px 10px", textAlign: "right", width: 90, borderRight: "none" }}>RATE (₹)</th>
            {hasGst && <th style={{ padding: "8px 6px", textAlign: "center", width: 70, borderRight: "1px solid #2563eb" }}>GST %</th>}
            {hasGst && <th style={{ padding: "8px 10px", textAlign: "right", width: 110, borderRight: "1px solid #2563eb" }}>GST AMOUNT (₹)</th>}
            <th style={{ padding: "8px 10px", textAlign: "right", width: 100 }}>SUBTOTAL (₹)</th>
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
              <tr key={line.id || idx} style={{ borderBottom: "1px solid #e2e8f0", background: idx % 2 === 1 ? "#f8fafc" : "#ffffff" }}>
                <td style={{ padding: "8px 6px", textAlign: "center", fontWeight: 600, borderRight: "1px solid #e2e8f0" }}>{idx + 1}</td>
                <td style={{ padding: "8px 10px", textAlign: "left", borderRight: "1px solid #e2e8f0" }}>
                  <div style={{ fontWeight: 700, color: "#0f172a" }}>{itemName}</div>
                  {itemDesc && <div style={{ fontSize: 10, color: "#64748b", marginTop: 2, whiteSpace: "pre-wrap" }}>{itemDesc}</div>}
                </td>
                {hasGst && <td style={{ padding: "8px 6px", textAlign: "center", borderRight: "1px solid #e2e8f0", color: "#475569" }}>{line.hsn_code || line.hsn || line.hsn_sac || line.item?.hsn_code || "-"}</td>}
                <td style={{ padding: "8px 6px", textAlign: "center", borderRight: "1px solid #e2e8f0", fontWeight: 600 }}>
                  <div>{qty} {line.unit && <span style={{ fontSize: 10, color: "#64748b" }}>{line.unit}</span>}</div>
                  {invoice?.show_sub_units !== false && line.sub_unit && line.sub_unit_conversion_rate && Number(line.sub_unit_conversion_rate) > 1 && line.unit?.toLowerCase() !== line.sub_unit?.toLowerCase() && (
                    <div style={{ fontSize: 9, color: "#64748b", fontWeight: 400, marginTop: 1 }}>
                      (= {(Number(line.quantity) * Number(line.sub_unit_conversion_rate)).toLocaleString("en-IN", { maximumFractionDigits: 2 })} {line.sub_unit})
                    </div>
                  )}
                </td>
                <td style={{ padding: "8px 10px", textAlign: "right", borderRight: hasGst ? "1px solid #e2e8f0" : "none" }}>
                  <div>{hasGst ? Number(line.rate).toFixed(2) : (Number(line.amount || 0) / (Number(line.quantity) || 1)).toFixed(2)}</div>
                  {Number(line.discount) > 0 && (
                    <div style={{ fontSize: 9, color: "#16a34a", fontWeight: 600, marginTop: 2 }}>
                      ({line.discount_type === "percentage" ? `${line.discount}% off` : `₹${Number(line.discount).toFixed(2)} off`})
                    </div>
                  )}
                </td>
                {hasGst && <td style={{ padding: "8px 6px", textAlign: "center", borderRight: "1px solid #e2e8f0" }}>{taxRate > 0 ? `${taxRate}%` : "-"}</td>}
                {hasGst && <td style={{ padding: "8px 10px", textAlign: "right", borderRight: "1px solid #e2e8f0" }}>{taxAmt > 0 ? taxAmt.toFixed(2) : "-"}</td>}
                <td style={{ padding: "8px 10px", textAlign: "right", fontWeight: 700, color: "#0f172a" }}>{lineTotal.toFixed(2)}</td>
              </tr>
            );
          })}
          {/* Summary Row */}
          <tr style={{ background: "#f1f5f9", fontWeight: 800, borderTop: "2px solid #cbd5e1" }}>
            <td colSpan={2} style={{ padding: "8px 10px", textAlign: "center", borderRight: "1px solid #cbd5e1" }}>TOTAL</td>
            <td style={{ padding: "8px 6px", textAlign: "center", borderRight: "1px solid #cbd5e1" }}>-</td>
            <td style={{ padding: "8px 6px", textAlign: "center", borderRight: "1px solid #cbd5e1" }}>{totalQty}</td>
            <td style={{ padding: "8px 10px", textAlign: "right", borderRight: hasGst ? "1px solid #cbd5e1" : "none" }}>
              {/* Sum of original rates (before discount) */}
              {lines.reduce((s: number, l: any) => s + (Number(l.quantity || 0) * (hasGst ? Number(l.rate || 0) : (Number(l.amount || 0) / (Number(l.quantity) || 1)))), 0).toFixed(2)}
            </td>
            {hasGst && <td style={{ padding: "8px 6px", textAlign: "center", borderRight: "1px solid #cbd5e1" }}>-</td>}
            {hasGst && <td style={{ padding: "8px 10px", textAlign: "right", borderRight: "1px solid #cbd5e1" }}>{totalTax.toFixed(2)}</td>}
            <td style={{ padding: "8px 10px", textAlign: "right", color: darkNavy, fontSize: 13 }}>{lines.reduce((s: number, l: any) => s + (Number(l.amount || 0) - (hasGst ? Number(l.tax_amount || 0) : 0)), 0).toFixed(2)}</td>
          </tr>
        </tbody>
      </table>

      {/* 4. Middle Section: Notes & Terms (Left) + Totals & Tax Breakdown (Right) */}
      {(() => {
        const showTerms = !isRetailDoc && invoice?.metadata?.show_terms !== false;
        const termsContent = showTerms ? (invoice?.terms_conditions || invoice?.terms || invoice?.default_terms || org?.default_terms)?.trim() : "";
        const hasNotes = invoice?.metadata?.show_notes !== false && invoice.notes && invoice.notes.trim();
        return (
          <div style={{ display: "flex", gap: 32, marginBottom: 20, alignItems: "flex-start" }}>
            {/* Left Side: Notes & Terms */}
            <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 14 }}>
              {hasNotes ? (
                <div>
                  <div style={{ fontSize: 11, fontWeight: 800, color: darkNavy, marginBottom: 4, textDecoration: "underline" }}>Notes:</div>
                  <div style={{ fontSize: 11, color: "#334155", whiteSpace: "pre-wrap", wordBreak: "break-word", lineHeight: 1.5 }}>
                    {invoice.notes.trim()}
                  </div>
                </div>
              ) : null}

              {termsContent ? (
                <div>
                  <div style={{ fontWeight: 800, color: darkNavy, display: "flex", alignItems: "center", gap: 5, marginBottom: 4, fontSize: 11 }}>
                    <ShieldCheck style={{ width: 14, height: 14, color: primaryBlue }} />
                    <span>TERMS &amp; CONDITIONS</span>
                  </div>
                  <div style={{ fontSize: 10.5, color: "#334155", lineHeight: 1.45, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                    {termsContent}
                  </div>
                </div>
              ) : null}
            </div>

            {/* Right Side: Totals & Tax Breakdown */}
            <div style={{ width: 330, fontSize: 11, flexShrink: 0 }}>
              <InvoiceTotalsTable
                invoice={invoice}
                lines={lines}
                taxBreakdown={taxBreakdown}
                hasGst={hasGst}
                fmt={fmt}
                primaryColor={darkNavy}
                accentColor={primaryBlue}
                variant="corporate"
                showItemCount={true}
                type={type}
                isInterstate={isInterstate}
              />
            </div>
          </div>
        );
      })()}

      {/* 5. Footer Grid: Bank Details, QR & Signature */}
      {(() => {
        const resolvedBank = resolveInvoiceBankDetails(org, invoice);
        const bankAccName = resolvedBank.bankAccountName;
        const bankName = resolvedBank.bankName;
        const bankAccNum = resolvedBank.bankAccountNumber;
        const bankIfsc = resolvedBank.bankIfsc;
        const bankBranch = resolvedBank.bankBranch;
        const hasBankDetails = resolvedBank.showBank && Boolean(bankName || bankAccNum || bankIfsc || bankBranch);

        const upiId = qrDetails.upiId;
        const showQr = qrDetails.showQr;

        return (
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-start", gap: 20, paddingTop: 14, borderTop: "1.5px solid #cbd5e1", fontSize: 11 }}>
            {/* Bank Details */}
            {type !== "po" && hasBankDetails && (
              <div style={{ flex: "1 1 220px", minWidth: 200 }}>
                <div style={{ fontWeight: 800, color: darkNavy, display: "flex", alignItems: "center", gap: 5, marginBottom: 4 }}>
                  <CreditCard style={{ width: 14, height: 14, color: primaryBlue }} />
                  <span>BANK DETAILS</span>
                </div>
                <div style={{ fontSize: 10, color: "#334155", display: "flex", flexDirection: "column", gap: 2 }}>
                  {bankAccName && <div>Account Name : <span style={{ fontWeight: 600 }}>{bankAccName}</span></div>}
                  {bankName && <div>Bank Name : <span style={{ fontWeight: 600 }}>{bankName}</span></div>}
                  {bankAccNum && <div>Account No. : <span style={{ fontWeight: 600, fontFamily: "monospace" }}>{bankAccNum}</span></div>}
                  {bankIfsc && <div>IFSC Code : <span style={{ fontWeight: 600, fontFamily: "monospace" }}>{bankIfsc}</span></div>}
                  {bankBranch && <div>Branch : <span style={{ fontWeight: 600 }}>{bankBranch}</span></div>}
                </div>
              </div>
            )}

            {/* Scan to Pay */}
            {showQr && (
              <div style={{ textAlign: "center", flex: "0 0 115px" }}>
                <div style={{ fontWeight: 800, color: darkNavy, display: "flex", alignItems: "center", justifyContent: "center", gap: 4, marginBottom: 4 }}>
                  <QrCode style={{ width: 14, height: 14, color: primaryBlue }} />
                  <span>{qrDetails.label.toUpperCase()}</span>
                </div>
                <div style={{ display: "inline-block", background: "#ffffff", padding: 4, border: "1px solid #e2e8f0", borderRadius: 4 }}>
                  <QRCodeSVG
                    value={qrDetails.qrValue}
                    size={64}
                    level="M"
                  />
                </div>
                {upiId && <div style={{ fontSize: 9, color: "#64748b", marginTop: 3 }}>UPI: {upiId}</div>}
              </div>
            )}

            {/* Authorized Signature */}
            <div style={{ textAlign: "center", display: "flex", flexDirection: "column", justifyContent: "space-between", flex: "0 0 170px", marginLeft: "auto" }}>
              <div style={{ fontWeight: 800, color: darkNavy }}>AUTHORIZED SIGNATURE</div>
              <div style={{ margin: "8px 0 4px", minHeight: 40, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
                <OrgSignatureVisual org={org} showSignature={showSignature} maxHeight={42} fontSize={26} />
              </div>
              <div style={{ borderTop: "1px solid #cbd5e1", paddingTop: 3, fontSize: 10, color: "#64748b" }}>
                For, {org?.name || "Company Name"}
              </div>
            </div>
          </div>
        );
      })()}

      {/* 6. Bottom Banner & Powered By */}
      <div style={{ marginTop: "auto", paddingTop: 14 }}>
        <div style={{ textAlign: "center", fontSize: 11, fontWeight: 700, color: darkNavy, marginBottom: 6 }}>
          Thank you for your business!
        </div>
        {(org?.email || org?.website || org?.phone) && (() => {
          const footerContacts = [
            org?.email ? { icon: <Mail style={{ width: 12, height: 12, flexShrink: 0 }} />, text: org.email } : null,
            org?.website ? { icon: <Globe style={{ width: 12, height: 12, flexShrink: 0 }} />, text: org.website } : null,
            org?.phone ? { icon: <Phone style={{ width: 12, height: 12, flexShrink: 0 }} />, text: org.phone } : null,
          ].filter(Boolean) as { icon: JSX.Element; text: string }[];
          return (
            <div
              style={{
                background: primaryBlue,
                color: "#ffffff",
                borderRadius: "4px",
                padding: "8px 16px",
                display: "flex",
                justifyContent: footerContacts.length === 1 ? "center" : "space-between",
                alignItems: "center",
                gap: 16,
                fontSize: 10,
                lineHeight: 1.2,
                fontWeight: 600,
              }}
            >
              {footerContacts.map((item, idx) => (
                <div key={idx} style={{ display: "inline-flex", alignItems: "center", gap: 6, lineHeight: 1.2 }}>
                  {item.icon}
                  <span style={{ display: "inline-block", lineHeight: 1.2 }}>{item.text}</span>
                </div>
              ))}
            </div>
          );
        })()}
        <PoweredByAassay withTopBorder={false} />
      </div>
    </div>
  );
}
