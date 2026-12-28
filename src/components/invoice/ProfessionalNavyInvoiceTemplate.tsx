import { InvoiceTotalsTable } from "./InvoiceTotalsTable";
import { OrgSignatureVisual, resolveOrgLogoUrl, resolveDocumentMeta, resolvePaymentQrDetails, resolvePartyGst, resolveInvoiceBankDetails, PoweredByAassay, formatInvoiceAddressState } from "./OrgBrandingHelpers";
import { getAdaptiveCompanyNameStyle, splitCompanyNameIntoTwoLines } from "@/lib/document-templates";
import { resolveLineTaxRate, computeDocumentTotals, computeLineFinancials } from "@/lib/invoiceCalculations";
import { useMemo } from "react";
import { QRCodeSVG } from "qrcode.react";
import { numberToWords } from "@/lib/number-to-words";
import { INDIAN_STATES } from "@/lib/constants";
import { MapPin, Phone, Mail, Globe } from "lucide-react";

interface ProfessionalNavyInvoiceTemplateProps {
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

export function ProfessionalNavyInvoiceTemplate({
  org,
  invoice,
  lines,
  fmt,
  type = "invoice",
  taxBreakdown = [],
  isInterstate = false,
  showSignature = true,
}: ProfessionalNavyInvoiceTemplateProps) {
  const navy = "#001a4d";
  const darkBlue = "#0f2e6b";
  const blue = "#164e9a";
  const grayBorder = "#9ca3af";
  const snapshot = (invoice?.metadata as any) || {};
  const hasGst = snapshot.has_gst !== undefined
    ? Boolean(snapshot.has_gst)
    : Boolean((org?.gst_number || org?.tax_number)?.trim() && org?.gst_enabled !== false);

  const clientName = (invoice.clients as any)?.display_name || (invoice.vendors as any)?.name || (invoice.vendors as any)?.display_name || invoice.client_name || "Client Name";
  const referredBy = (invoice?.metadata as any)?.referred_by;
  const referredByLabel = (invoice?.metadata as any)?.referred_by_label || "Referred By";
  const showNotes = (invoice?.metadata as any)?.show_notes !== false;
  const notesText = (invoice.notes || (invoice?.metadata as any)?.notes || "")?.trim();
  const ewayBillNo = (invoice as any)?.eway_bill_no || (invoice?.metadata as any)?.eway_bill_no;
  const ewayVehicleNo = (invoice as any)?.eway_vehicle_no || (invoice?.metadata as any)?.eway_vehicle_no;
  const clientGst = resolvePartyGst(invoice);
  const parsedBillAddrObj = (() => {
    const raw = invoice?.billing_address;
    if (!raw) return {};
    if (typeof raw === "object") return raw;
    try {
      const p = JSON.parse(raw);
      return p && typeof p === "object" ? p : {};
    } catch {
      return {};
    }
  })();
  const clientPhone =
    (invoice?.metadata as any)?.client_mobile ||
    parsedBillAddrObj?.phone ||
    parsedBillAddrObj?.contact ||
    (invoice.clients as any)?.phone ||
    (invoice.clients as any)?.mobile ||
    (invoice.vendors as any)?.phone ||
    invoice.client_phone ||
    "";
  const clientEmail =
    (invoice?.metadata as any)?.client_email ||
    parsedBillAddrObj?.email ||
    (invoice.clients as any)?.email ||
    (invoice.vendors as any)?.email ||
    invoice.client_email ||
    "";
  const { number, formattedDate, formattedDueDate, hideDueDate } = resolveDocumentMeta(invoice, type);
  const qrDetails = resolvePaymentQrDetails(org, invoice, type);
  const balanceDue = type === "estimate" ? Number(invoice.total) : Number(invoice.balance_due ?? invoice.total);

  // Address parsing
  const addressLines: string[] = useMemo(() => {
    if (!org?.address) return [];
    try {
      const a = typeof org.address === "string" ? JSON.parse(org.address) : org.address;
      const res: string[] = [];
      // Support for structured shipping fields
      if (a?.name) res.push("Name: " + a.name);
      if (a?.street) res.push(a.street);
      const cityLine = [a?.city, formatInvoiceAddressState(a?.state), a?.zip].filter(Boolean).join(", ");
      if (cityLine) res.push(cityLine);
      if (a?.country) res.push(a.country);
      if (a?.contact) res.push("Contact: " + a.contact);
      return res;
    } catch {
      return [String(org.address)];
    }
  }, [org?.address]);

  const billToAddressLines: string[] = useMemo(() => {
    const addr = invoice?.billing_address || (invoice.clients as any)?.address || (invoice.clients as any)?.billing_address || (invoice.vendors as any)?.address;
    if (!addr) return [];
    try {
      const a = typeof addr === "string" ? JSON.parse(addr) : addr;
      const res: string[] = [];
      if (a?.street) res.push(a.street);
      const cityLine = [a?.city, formatInvoiceAddressState(a?.state), a?.zip].filter(Boolean).join(", ");
      if (cityLine) res.push(cityLine);
      if (a?.country) res.push(a.country);
      return res;
    } catch {
      return [String(addr)];
    }
  }, [invoice?.billing_address, invoice?.clients, invoice?.vendors]);

  const isShipSameAsBill = Boolean(snapshot.shipping_same_as_billing || org?.shipping_same_as_billing);

  const { shipToAddressLines, shipToName, shipToGst, shipToPhone, shipToEmail } = useMemo(() => {
    if (isShipSameAsBill) {
      return {
        shipToAddressLines: billToAddressLines,
        shipToName: clientName,
        shipToGst: clientGst,
        shipToPhone: clientPhone,
        shipToEmail: clientEmail,
      };
    }
    const addr = invoice?.shipping_address || (invoice.clients as any)?.shipping_address;
    if (!addr) return { shipToAddressLines: [], shipToName: "", shipToGst: "", shipToPhone: "", shipToEmail: "" };
    try {
      const a = typeof addr === "string" ? JSON.parse(addr) : addr;
      const res: string[] = [];
      let name = "";
      let phone = "";
      let email = "";
      let gst = "";
      if (a && typeof a === "object") {
        if (a.name) name = a.name;
        if (a.street) res.push(a.street);
        const cityLine = [a.city, formatInvoiceAddressState(a.state), a.zip].filter(Boolean).join(", ");
        if (cityLine) res.push(cityLine);
        if (a.country) res.push(a.country);
        if (a.phone || a.contact) phone = String(a.phone || a.contact);
        if (a.email) email = String(a.email);
        if (a.gstin || a.tax_number) gst = String(a.gstin || a.tax_number);
        return { shipToAddressLines: res, shipToName: name || clientName, shipToGst: gst, shipToPhone: phone, shipToEmail: email };
      }
      return { shipToAddressLines: [String(addr)], shipToName: clientName, shipToGst: "", shipToPhone: "", shipToEmail: "" };
    } catch {
      return { shipToAddressLines: [String(addr)], shipToName: clientName, shipToGst: "", shipToPhone: "", shipToEmail: "" };
    }
  }, [invoice?.shipping_address, isShipSameAsBill, clientName, billToAddressLines, clientGst, clientPhone, clientEmail]);

  const getTitleText = (t: string) => {
    if (t === "estimate") return "QUOTATION";
    if (t === "po") return "PURCHASE ORDER";
    if (t === "bill") return "PURCHASE INVOICE";
    return hasGst ? "TAX INVOICE" : "INVOICE";
  };

  const getNumberLabel = (t: string) => {
    if (t === "estimate") return "Quotation No.";
    if (t === "po") return "PO No.";
    if (t === "bill") return "Invoice No.";
    return "Invoice No.";
  };

  const getDateLabel = (t: string) => {
    if (t === "estimate") return "Quotation Date";
    if (t === "po") return "PO Date";
    if (t === "bill") return "Invoice Date";
    return "Invoice Date";
  };

  const getDueDateLabel = (t: string) => {
    if (t === "estimate") return "Valid Till";
    return "Due Date";
  };

  const resolvedBank = resolveInvoiceBankDetails(org, invoice);
  const isBankDisabled = !resolvedBank.showBank;
  const bankAccName = resolvedBank.bankAccountName;
  const bankName = resolvedBank.bankName;
  const bankAccNum = resolvedBank.bankAccountNumber;
  const bankIfsc = resolvedBank.bankIfsc;
  const bankBranch = resolvedBank.bankBranch;

  const thStyle = {
    padding: "7px 6px",
    border: "1px solid " + grayBorder,
    borderRight: "1px solid white",
    color: "white",
    fontSize: 10,
    fontWeight: 600,
    lineHeight: 1.25,
    verticalAlign: "middle" as any,
    textAlign: "center" as any,
    background: navy,
  };
  
  const tdStyle = {
    padding: "7px 6px",
    border: "1px solid " + grayBorder,
    fontSize: 10,
    lineHeight: 1.35,
    verticalAlign: "middle" as any,
    textAlign: "center" as any,
    color: "#111827"
  };

  const { line1: orgLine1, line2: orgLine2 } = splitCompanyNameIntoTwoLines(org?.name);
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
  const stateObj = INDIAN_STATES.find(s => s.code === invoice.place_of_supply);
  const posName = clientCity || (stateObj ? `${stateObj.name} (${stateObj.code})` : (invoice.place_of_supply || "-"));

  const logoUrl = resolveOrgLogoUrl(org, invoice);

  return (
    <div
      className="invoice-printable"
      style={{
        fontFamily: org?.template_font || "Inter, system-ui, sans-serif",
        color: "#111827",
        maxWidth: 800,
        minHeight: "297mm",
        display: "flex",
        flexDirection: "column",
        margin: "0 auto",
        backgroundColor: "#fff",
        boxSizing: "border-box",
        padding: "16px 20px"
      }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 10 }}>
        <div style={{ display: "flex", gap: 15, alignItems: "flex-start" }}>
          {logoUrl && (
            <img
              src={logoUrl}
              alt={org?.name || "Logo"}
              style={{ maxHeight: 54, maxWidth: 110, width: "auto", height: "auto", objectFit: "contain", flexShrink: 0, display: "block" }}
            />
          )}
          <div style={{ paddingTop: logoUrl ? 0 : 5 }}>
            <div style={{ fontSize: getAdaptiveCompanyNameStyle(org?.name).fontSize, fontWeight: 800, color: navy, textTransform: "uppercase", letterSpacing: "-0.02em", marginBottom: 2, lineHeight: getAdaptiveCompanyNameStyle(org?.name).lineHeight }}>
              <div>{orgLine1}</div>
              {orgLine2 && <div>{orgLine2}</div>}
            </div>
            <div style={{ fontSize: 10, fontWeight: 700, color: blue, letterSpacing: "0.05em", textTransform: "uppercase", marginBottom: 8 }}>
              {org?.tagline || ""}
            </div>
            
            <div style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 10, lineHeight: 1.3, color: "#374151" }}>
              {org?.gst_number && (
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, color: navy }}>
                  <span>GSTIN: {org.gst_number}</span>
                </div>
              )}
              {addressLines.length > 0 && (
                <div style={{ display: "flex", alignItems: "flex-start", gap: 6 }}>
                  <MapPin style={{ width: 12, height: 12, color: navy, marginTop: 1, flexShrink: 0 }} />
                  <span>{addressLines.join(", ")}</span>
                </div>
              )}
              {org?.phone && (
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <Phone style={{ width: 12, height: 12, color: navy, flexShrink: 0 }} />
                  <span>{org.phone}</span>
                </div>
              )}
              {org?.email && (
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <Mail style={{ width: 12, height: 12, color: navy, flexShrink: 0 }} />
                  <span>{org.email}</span>
                </div>
              )}
              {org?.website && (
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <Globe style={{ width: 12, height: 12, color: navy, flexShrink: 0 }} />
                  <span>{org.website}</span>
                </div>
              )}
            </div>
          </div>
        </div>

        <div style={{ textAlign: "right", minWidth: 280 }}>
          <div style={{ fontSize: 24, fontWeight: 800, color: navy, marginBottom: 15 }}>{getTitleText(type)}</div>
          <table style={{ width: "100%", fontSize: 10, borderCollapse: "collapse" }}>
            <tbody>
              <tr>
                <td style={{ padding: "3px 0", fontWeight: 600, textAlign: "left", width: 110 }}>{getNumberLabel(type)}</td>
                <td style={{ padding: "3px 0", textAlign: "left", width: 10 }}>:</td>
                <td style={{ padding: "3px 0", textAlign: "left" }}>{number || "-"}</td>
              </tr>
              <tr>
                <td style={{ padding: "3px 0", fontWeight: 600, textAlign: "left" }}>{getDateLabel(type)}</td>
                <td style={{ padding: "3px 0", textAlign: "left" }}>:</td>
                <td style={{ padding: "3px 0", textAlign: "left" }}>{formattedDate || "-"}</td>
              </tr>
              {!hideDueDate && (
                <tr>
                  <td style={{ padding: "3px 0", fontWeight: 600, textAlign: "left" }}>{getDueDateLabel(type)}</td>
                  <td style={{ padding: "3px 0", textAlign: "left" }}>:</td>
                  <td style={{ padding: "3px 0", textAlign: "left" }}>{formattedDueDate || "-"}</td>
                </tr>
              )}
              {hasGst && (
                <>
                  <tr>
                    <td style={{ padding: "3px 0", fontWeight: 600, textAlign: "left" }}>Place of Supply</td>
                    <td style={{ padding: "3px 0", textAlign: "left" }}>:</td>
                    <td style={{ padding: "3px 0", textAlign: "left" }}>{posName}</td>
                  </tr>
                  <tr>
                    <td style={{ padding: "3px 0", fontWeight: 600, textAlign: "left" }}>Reverse Charge</td>
                    <td style={{ padding: "3px 0", textAlign: "left" }}>:</td>
                    <td style={{ padding: "3px 0", textAlign: "left" }}>{invoice.reverse_charge ? "Yes" : "No"}</td>
                  </tr>
                </>
              )}
              {org?.custom_fields && org.custom_fields.map((cf: any, idx: number) => (
                <tr key={"cf"+idx}>
                  <td style={{ padding: "3px 0", fontWeight: 600, textAlign: "left" }}>{cf.name}</td>
                  <td style={{ padding: "3px 0", textAlign: "left" }}>:</td>
                  <td style={{ padding: "3px 0", textAlign: "left" }}>{cf.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div style={{ height: 2, backgroundColor: grayBorder, marginBottom: 15 }}></div>

      {/* Bill To & Ship To */}
      <div style={{ display: "flex", gap: 15, marginBottom: 15 }}>
        <div style={{ flex: 1, border: "1px solid " + grayBorder, borderRadius: 6, overflow: "hidden" }}>
          <div style={{ backgroundColor: navy, color: "white", padding: "7px 12px", fontSize: 11, fontWeight: 700, lineHeight: 1.2, display: "flex", alignItems: "center" }}>
            {type === "bill" ? "BILL FROM" : "BILL TO"}
          </div>
          <div style={{ padding: "12px", display: "flex", justifyContent: "space-between" }}>
            <div style={{ fontSize: 11, lineHeight: 1.6 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: darkBlue, marginBottom: 4 }}>{clientName}</div>
              {billToAddressLines.map((line, i) => <div key={i}>{line}</div>)}
              {clientPhone && <div style={{ marginTop: 2 }}>Phone: {clientPhone}</div>}
              {clientEmail && <div style={{ marginTop: 2 }}>Email: {clientEmail}</div>}
              {referredBy && (
                <div style={{ display: "flex", marginTop: 4, color: navy, fontWeight: 700 }}>
                  <span style={{ marginRight: 4 }}>{referredByLabel}:</span>
                  <span>{referredBy}</span>
                </div>
              )}
              {hasGst && clientGst && (
                <div style={{ display: "flex", marginTop: 4 }}>
                  <span style={{ fontWeight: 600, marginRight: 4 }}>GSTIN:</span>
                  <span>{clientGst}</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {shipToAddressLines.length > 0 && (
          <div style={{ flex: 1, border: "1px solid " + grayBorder, borderRadius: 6, overflow: "hidden" }}>
            <div style={{ backgroundColor: navy, color: "white", padding: "7px 12px", fontSize: 11, fontWeight: 700, lineHeight: 1.2, display: "flex", alignItems: "center" }}>
              {type === "bill" ? "SHIP FROM" : "SHIP TO"}
            </div>
            <div style={{ padding: "12px", display: "flex", justifyContent: "space-between" }}>
              <div style={{ fontSize: 11, lineHeight: 1.6 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: darkBlue, marginBottom: 4 }}>{shipToName || clientName}</div>
                {shipToAddressLines.map((line, i) => <div key={i}>{line}</div>)}
                {shipToPhone && <div style={{ marginTop: 2 }}>Phone: {shipToPhone}</div>}
                {shipToEmail && <div style={{ marginTop: 2 }}>Email: {shipToEmail}</div>}
                {hasGst && shipToGst && (
                  <div style={{ display: "flex", marginTop: 4 }}>
                    <span style={{ fontWeight: 600, marginRight: 4 }}>GSTIN:</span>
                    <span>{shipToGst}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Compliance E-Way Bill */}
      {ewayBillNo && (
        <div style={{ marginBottom: 15, padding: "8px 12px", border: "1px solid " + grayBorder, borderRadius: 6, background: "#f8fafc", fontSize: 10 }}>
          <div style={{ fontWeight: 700, color: darkBlue, marginBottom: 4, textTransform: "uppercase" }}>E-Way Bill Details</div>
          <div style={{ display: "flex", gap: 16 }}>
            <div><span style={{ color: "#64748b" }}>E-Way Bill No:</span> <strong>{ewayBillNo}</strong></div>
            {ewayVehicleNo && <div><span style={{ color: "#64748b" }}>Vehicle No:</span> <strong>{ewayVehicleNo}</strong></div>}
          </div>
        </div>
      )}

      {/* Table */}
      <div style={{ borderRadius: 6, overflow: "hidden", border: "1px solid " + grayBorder, marginBottom: 15 }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              <th style={{ ...thStyle, width: "4%" }}>S. No.</th>
              <th style={{ ...thStyle, textAlign: "left", width: "25%" }}>Description of Goods / Services</th>
              {hasGst && <th style={{ ...thStyle, width: "8%" }}>HSN / SAC</th>}
              <th style={{ ...thStyle, width: "6%" }}>Qty.</th>
              <th style={{ ...thStyle, width: "6%" }}>Unit</th>
              <th style={{ ...thStyle, width: "10%" }}>Rate (₹)</th>
              <th style={{ ...thStyle, borderRight: "none", width: "12%" }}>Subtotal<br/>(₹)</th>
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
                <tr key={idx}>
                  <td style={{ ...tdStyle, borderLeft: "none" }}>{idx + 1}</td>
                  <td style={{ ...tdStyle, textAlign: "left" }}>
                    {itemName ? (
                      <>
                        <div style={{ fontWeight: 600, marginBottom: line.description ? 2 : 0 }}>{itemName}</div>
                        {line.description && <div style={{ fontSize: 9, color: "#4b5563", whiteSpace: "pre-wrap" }}>{line.description}</div>}
                      </>
                    ) : (
                      <div style={{ whiteSpace: "pre-wrap" }}>{line.description}</div>
                    )}
                  </td>
                  {hasGst && <td style={{ ...tdStyle }}>{line.hsn_sac || line.hsn_code || line.hsn || line.items?.hsn_code || "-"}</td>}
                  <td style={{ ...tdStyle }}>{qty}</td>
                  <td style={{ ...tdStyle }}>{line.unit || "Pcs"}</td>
                  <td style={{ ...tdStyle }}>{fmt(rate)}</td>
                  <td style={{ ...tdStyle, borderRight: "none" }}>{fmt(lineTotal)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Two-Column Body: LEFT (Terms, Notes, Bank, UPI) | RIGHT (Totals, QR, Signature) */}
      {(() => {
        const showBank = resolvedBank.showBank;
        const showTerms = invoice?.metadata?.show_terms !== false;
        const termsText = (invoice.terms_conditions || invoice.terms || invoice.default_terms || org?.default_terms || "")?.trim();
        const hasLeftBank = type !== "po" && showBank && Boolean(bankName || bankAccNum || qrDetails.upiId);
        const hasRightExtras = true;
        return (
          <>
            <div style={{ display: "flex", gap: 16, alignItems: "flex-start", marginBottom: 16 }}>
              {/* LEFT COLUMN: Terms -> Notes -> Bank Details -> UPI Details */}
              <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 10 }}>
                {showTerms && termsText ? (
                  <div style={{ border: "1px solid " + grayBorder, borderRadius: 6, padding: "10px 12px", fontSize: 10 }}>
                    <div style={{ color: darkBlue, fontWeight: 700, marginBottom: 6, fontSize: 11, lineHeight: 1.3 }}>TERMS &amp; CONDITIONS</div>
                    <div style={{ whiteSpace: "pre-wrap", wordBreak: "break-word", lineHeight: 1.5, color: "#374151", paddingLeft: 14 }}>
                      {termsText.split("\n").map((line, i) => (
                        <div style={{ position: "relative" }} key={i}>
                          <span style={{ position: "absolute", left: -14 }}>{i + 1}.</span> {line}
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}

                {showNotes && notesText ? (
                  <div style={{ padding: "10px 12px", border: "1px solid " + grayBorder, borderRadius: 6, background: "#f9fafb", fontSize: 10 }}>
                    <div style={{ fontWeight: 700, color: darkBlue, marginBottom: 4, lineHeight: 1.3 }}>NOTES:</div>
                    <div style={{ whiteSpace: "pre-wrap", wordBreak: "break-word", lineHeight: 1.5, color: "#374151" }}>{notesText}</div>
                  </div>
                ) : null}

                {hasLeftBank && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    {(bankName || bankAccNum) && (
                      <div style={{ border: "1px solid " + grayBorder, borderRadius: 6, overflow: "hidden" }}>
                        <div style={{ backgroundColor: navy, color: "white", padding: "5px 12px", fontSize: 10, fontWeight: 700, lineHeight: 1.2, display: "flex", alignItems: "center" }}>
                          BANK DETAILS
                        </div>
                        <div style={{ padding: "8px 12px", fontSize: 10 }}>
                          <table style={{ width: "100%", borderCollapse: "collapse" }}>
                            <tbody>
                              {bankName && (
                                <tr>
                                  <td style={{ width: 96, padding: "2px 0", color: "#374151" }}>Bank Name</td>
                                  <td style={{ width: 10 }}>:</td>
                                  <td style={{ padding: "2px 0", fontWeight: 600 }}>{bankName}</td>
                                </tr>
                              )}
                              {bankAccName && (
                                <tr>
                                  <td style={{ padding: "2px 0", color: "#374151" }}>Account Name</td>
                                  <td style={{ width: 10 }}>:</td>
                                  <td style={{ padding: "2px 0", fontWeight: 600 }}>{bankAccName}</td>
                                </tr>
                              )}
                              {bankAccNum && (
                                <tr>
                                  <td style={{ padding: "2px 0", color: "#374151" }}>Account Number</td>
                                  <td style={{ width: 10 }}>:</td>
                                  <td style={{ padding: "2px 0", fontWeight: 600, fontFamily: "monospace" }}>{bankAccNum}</td>
                                </tr>
                              )}
                              {bankIfsc && (
                                <tr>
                                  <td style={{ padding: "2px 0", color: "#374151" }}>IFSC Code</td>
                                  <td style={{ width: 10 }}>:</td>
                                  <td style={{ padding: "2px 0", fontWeight: 600, fontFamily: "monospace" }}>{bankIfsc}</td>
                                </tr>
                              )}
                              {bankBranch && (
                                <tr>
                                  <td style={{ padding: "2px 0", color: "#374151" }}>Branch</td>
                                  <td style={{ width: 10 }}>:</td>
                                  <td style={{ padding: "2px 0", fontWeight: 600 }}>{bankBranch}</td>
                                </tr>
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {qrDetails.upiId && (
                      <div style={{ border: "1px solid " + grayBorder, borderRadius: 6, overflow: "hidden" }}>
                        <div style={{ backgroundColor: navy, color: "white", padding: "5px 12px", fontSize: 10, fontWeight: 700, lineHeight: 1.2, display: "flex", alignItems: "center" }}>
                          UPI DETAILS
                        </div>
                        <div style={{ padding: "8px 12px", fontSize: 10 }}>
                          <table style={{ width: "100%", borderCollapse: "collapse" }}>
                            <tbody>
                              <tr>
                                <td style={{ width: 96, padding: "2px 0", color: "#374151" }}>UPI ID</td>
                                <td style={{ width: 10 }}>:</td>
                                <td style={{ padding: "2px 0", fontWeight: 600 }}>{qrDetails.upiId}</td>
                              </tr>
                              <tr>
                                <td style={{ padding: "2px 0", color: "#374151" }}>Payment Mode</td>
                                <td style={{ width: 10 }}>:</td>
                                <td style={{ padding: "2px 0", fontWeight: 600 }}>NEFT / RTGS / UPI / Cheque</td>
                              </tr>
                              {!hideDueDate && (
                                <tr>
                                  <td style={{ padding: "2px 0", color: "#374151" }}>Payment Due</td>
                                  <td style={{ width: 10 }}>:</td>
                                  <td style={{ padding: "2px 0", fontWeight: 600 }}>{formattedDueDate || "-"}</td>
                                </tr>
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* RIGHT COLUMN: Amount / Totals -> QR -> Authorized Signature */}
              <div style={{ width: 315, flexShrink: 0, display: "flex", flexDirection: "column", gap: 12 }}>
                <InvoiceTotalsTable
                  invoice={invoice}
                  lines={lines}
                  taxBreakdown={taxBreakdown}
                  hasGst={hasGst}
                  fmt={fmt}
                  primaryColor={navy}
                  accentColor={blue}
                  variant="table"
                  type={type}
                  isInterstate={isInterstate}
                />

                {hasRightExtras && (
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, marginTop: 2 }}>
                    {qrDetails.showQr && (
                      <div style={{ border: "1px solid " + grayBorder, borderRadius: 6, padding: "8px 14px", display: "flex", alignItems: "center", gap: 12, width: "100%", justifyContent: "center", backgroundColor: "#f9fafb" }}>
                        <QRCodeSVG
                          value={qrDetails.qrValue}
                          size={68}
                          level="M"
                        />
                        <div style={{ fontSize: 9.5, textAlign: "left" }}>
                          <div style={{ fontWeight: 700, color: darkBlue, marginBottom: 2 }}>{qrDetails.label}</div>
                          {qrDetails.upiId && <div style={{ color: "#374151", wordBreak: "break-all" }}>UPI ID: {qrDetails.upiId}</div>}
                        </div>
                      </div>
                    )}

                    <div style={{ textAlign: "center", width: "100%", maxWidth: 240, paddingTop: 4 }}>
                      <div style={{ fontSize: 10, fontWeight: 700, marginBottom: 6 }}>For {org?.name?.toUpperCase()}</div>
                      <div style={{ minHeight: 42, display: "flex", alignItems: "flex-end", justifyContent: "center", marginBottom: 4 }}>
                        <OrgSignatureVisual org={org} showSignature={showSignature} maxHeight={42} fontSize={26} />
                      </div>
                      <div style={{ height: 1, backgroundColor: grayBorder, width: "100%", marginBottom: 4 }}></div>
                      <div style={{ fontSize: 10, fontWeight: 600 }}>Authorized Signatory</div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </>
        );
      })()}

      {/* Bottom Footer */}
      <div style={{ marginTop: "auto", paddingTop: 14, textAlign: "center" }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: darkBlue, marginBottom: 4 }}>
          Thank you for your business!
        </div>
        <div style={{ fontSize: 8, color: "#9ca3af", marginBottom: 6 }}>
          This is a computer generated invoice and does not require a physical signature.
        </div>
        <PoweredByAassay />
      </div>
    </div>
  );
}
