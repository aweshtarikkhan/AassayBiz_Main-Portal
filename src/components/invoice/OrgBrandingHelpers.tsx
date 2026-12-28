import React from "react";
import { format, parseISO } from "date-fns";

export function parseOrgAddressObj(org: any): Record<string, any> {
  if (!org?.address) return {};
  if (typeof org.address === "object") return org.address;
  if (typeof org.address === "string") {
    try {
      const parsed = JSON.parse(org.address);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
}

/**
 * Formats an address state value for display on invoices/documents.
 * Numeric GST state codes (e.g. "23", "07") are omitted so they are not
 * confused with postal/PIN codes. Strings like "Madhya Pradesh (23)" or
 * "23 - Madhya Pradesh" are cleaned to "Madhya Pradesh".
 * The underlying state code remains stored in Settings for GST calculations.
 */
export function formatInvoiceAddressState(stateVal: any): string {
  if (stateVal === null || stateVal === undefined) return "";
  const raw = String(stateVal).trim();
  if (!raw) return "";
  if (/^\d{1,2}$/.test(raw)) return "";
  const cleaned = raw.replace(/\s*\(\s*\d{1,2}\s*\)\s*$/, "").trim();
  if (!cleaned || /^\d{1,2}$/.test(cleaned)) return "";
  const prefixStripped = cleaned.replace(/^\d{1,2}\s*[-–:]\s*/, "").trim();
  if (/^\d{1,2}$/.test(prefixStripped)) return "";
  return prefixStripped;
}

/**
 * Safely converts any address value (object, JSON string, or plain string)
 * into a renderable string so an object like `{}` is never passed to React JSX.
 */
export function safeAddressString(addr: any): string {
  if (!addr) return "";
  if (typeof addr === "string") {
    const trimmed = addr.trim();
    if (!trimmed) return "";
    if (trimmed.startsWith("{")) {
      try {
        const p = JSON.parse(trimmed);
        if (p && typeof p === "object") {
          return [p.street, p.city, formatInvoiceAddressState(p.state), p.zip || p.postal_code || p.pincode, p.country]
            .filter(Boolean)
            .join(", ");
        }
      } catch {
        return trimmed;
      }
    }
    return trimmed;
  }
  if (typeof addr === "object") {
    return [addr.street, addr.city, formatInvoiceAddressState(addr.state), addr.zip || addr.postal_code || addr.pincode, addr.country]
      .filter(Boolean)
      .join(", ");
  }
  return String(addr);
}

export function resolvePartyGst(invoice: any, parsedBillTo?: any): string {
  const cl = invoice?.clients || invoice?.client || {};
  const vn = invoice?.vendors || invoice?.vendor || {};
  const bill =
    parsedBillTo && typeof parsedBillTo === "object"
      ? parsedBillTo
      : typeof invoice?.billing_address === "string"
      ? (() => {
          try {
            const p = JSON.parse(invoice.billing_address);
            return p && typeof p === "object" ? p : {};
          } catch {
            return {};
          }
        })()
      : invoice?.billing_address || {};
  const val =
    cl?.tax_number ||
    cl?.gst_number ||
    cl?.gstin ||
    vn?.tax_number ||
    vn?.gst_number ||
    vn?.gstin ||
    bill?.gstin ||
    bill?.tax_number ||
    bill?.gst_number ||
    invoice?.client_gst ||
    invoice?.client_gstin ||
    "";
  return String(val || "").trim();
}

export function resolveOrgLogoUrl(org: any, invoice?: any): string | null {
  if (
    org?.template_show_logo === false ||
    invoice?.metadata?.show_logo === false ||
    invoice?.metadata?.template_show_logo === false
  ) {
    return null;
  }
  const addr = parseOrgAddressObj(org);
  const url =
    org?.logo_url ||
    addr?.logo_url ||
    org?.company_logo ||
    org?.brand_logo_url ||
    invoice?.metadata?.logo_url ||
    invoice?.metadata?.org_logo_url ||
    null;
  return url && String(url).trim() ? String(url).trim() : null;
}

/**
 * Formats ISO dates, Date objects, timestamps, or DD/MM/YYYY strings safely
 * into "dd MMM yyyy" without ever throwing or returning "Invalid Date".
 */
export function formatDocumentDate(dateVal: any): string {
  if (!dateVal) return "";
  try {
    if (dateVal instanceof Date) {
      return Number.isNaN(dateVal.getTime()) ? "" : format(dateVal, "dd MMM yyyy");
    }
    if (typeof dateVal === "number") {
      const d = new Date(dateVal);
      return Number.isNaN(d.getTime()) ? "" : format(d, "dd MMM yyyy");
    }
    const raw = String(dateVal).trim();
    if (!raw || raw === "-" || raw.toLowerCase() === "invalid date") return "";

    // Handle DD/MM/YYYY or DD-MM-YYYY explicitly before falling back
    const dmyMatch = raw.match(/^(\d{2})[/-](\d{2})[/-](\d{4})$/);
    if (dmyMatch) {
      const parsed = new Date(Number(dmyMatch[3]), Number(dmyMatch[2]) - 1, Number(dmyMatch[1]));
      if (!Number.isNaN(parsed.getTime())) return format(parsed, "dd MMM yyyy");
    }

    const isoParsed = parseISO(raw);
    if (!Number.isNaN(isoParsed.getTime())) {
      return format(isoParsed, "dd MMM yyyy");
    }

    const fallback = new Date(raw);
    if (!Number.isNaN(fallback.getTime())) {
      return format(fallback, "dd MMM yyyy");
    }
    return raw;
  } catch {
    return typeof dateVal === "string" ? dateVal : "";
  }
}

export function resolveDocumentMeta(
  invoice: any,
  type: "invoice" | "estimate" | "bill" | "po" = "invoice"
) {
  const number =
    type === "estimate"
      ? invoice?.estimate_number || invoice?.quotation_number || invoice?.invoice_number || ""
      : type === "po"
      ? invoice?.po_number || invoice?.invoice_number || ""
      : type === "bill"
      ? invoice?.bill_number || invoice?.invoice_number || ""
      : invoice?.invoice_number || "";

  const docDate =
    type === "estimate"
      ? invoice?.estimate_date || invoice?.quotation_date || invoice?.issue_date || invoice?.date || invoice?.created_at
      : type === "po"
      ? invoice?.po_date || invoice?.order_date || invoice?.issue_date || invoice?.date || invoice?.created_at
      : type === "bill"
      ? invoice?.bill_date || invoice?.issue_date || invoice?.date || invoice?.created_at
      : invoice?.issue_date || invoice?.invoice_date || invoice?.date || invoice?.created_at;

  const dueDate =
    type === "estimate"
      ? invoice?.expiry_date || invoice?.valid_until || invoice?.due_date
      : type === "po"
      ? invoice?.delivery_date || invoice?.expected_delivery_date || invoice?.due_date
      : invoice?.due_date;

  const formattedDate = formatDocumentDate(docDate);
  const formattedDueDate = formatDocumentDate(dueDate);
  const hideDueDate = Boolean((invoice?.metadata as any)?.hide_due_date);

  return {
    number,
    docDate,
    dueDate,
    formattedDate,
    formattedDueDate,
    hideDueDate,
  };
}

function parseBankJson(raw: any): Record<string, any> | null {
  if (!raw) return null;
  if (typeof raw === "object") return raw;
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : null;
    } catch {
      return null;
    }
  }
  return null;
}

export interface ResolvedInvoiceBankDetails {
  showBank: boolean;
  bankName: string;
  bankAccountName: string;
  bankAccountNumber: string;
  bankIfsc: string;
  bankBranch: string;
  upiId: string;
}

export function resolveInvoiceBankDetails(org: any, invoice: any): ResolvedInvoiceBankDetails {
  const invBank = parseBankJson(invoice?.bank_details);
  const orgBank = parseBankJson(org?.bank_details);
  const orgAddr = parseOrgAddressObj(org);

  const explicitlyHidden =
    invoice?.metadata?.show_bank_details === false ||
    (invBank && invBank.enabled === false);

  if (explicitlyHidden) {
    return {
      showBank: false,
      bankName: "",
      bankAccountName: "",
      bankAccountNumber: "",
      bankIfsc: "",
      bankBranch: "",
      upiId: "",
    };
  }

  const hasExplicitInvBank = Boolean(
    invBank &&
      invBank.enabled !== false &&
      (invBank.bank_name || invBank.bank_account_number || invBank.account_number || invBank.account_no || invBank.bank_ifsc || invBank.ifsc || invBank.bank_upi_id || invBank.upi_id)
  );

  // When an invoice stores its own bank snapshot, NEVER mix fields (like UPI ID) from a different org bank.
  if (hasExplicitInvBank) {
    return {
      showBank: true,
      bankName: String(invBank.bank_name || "").trim(),
      bankAccountName: String(
        invBank.bank_account_name || invBank.account_holder_name || invBank.account_name || ""
      ).trim(),
      bankAccountNumber: String(
        invBank.bank_account_number || invBank.account_number || invBank.account_no || ""
      ).trim(),
      bankIfsc: String(invBank.bank_ifsc || invBank.ifsc || "").trim(),
      bankBranch: String(invBank.bank_branch || invBank.branch || "").trim(),
      upiId: String(invBank.bank_upi_id || invBank.upi_id || "").trim(),
    };
  }

  // Legacy fallback: invoices saved without a bank_details snapshot use the organization's default bank.
  const orgBankVisible =
    org?.bank_details_enabled !== false &&
    org?.invoice_preferences?.show_bank_details !== false &&
    org?.invoice_preferences?.pdf_show_bank_details !== false;
  return {
    showBank: orgBankVisible,
    bankName: orgBankVisible ? String(orgBank?.bank_name || org?.bank_name || org?.template_bank_name || "").trim() : "",
    bankAccountName: orgBankVisible ? String(
      orgBank?.bank_account_name || orgBank?.account_holder_name || orgBank?.account_name || org?.bank_account_name || org?.name || ""
    ).trim() : "",
    bankAccountNumber: orgBankVisible ? String(
      orgBank?.bank_account_number || orgBank?.account_number || orgBank?.account_no || orgBank?.acc_no || org?.bank_account_number || org?.bank_account_no || org?.bank_acc_number || org?.template_bank_account_no || ""
    ).trim() : "",
    bankIfsc: orgBankVisible ? String(
      orgBank?.bank_ifsc || orgBank?.ifsc || org?.bank_ifsc || org?.template_bank_ifsc || ""
    ).trim() : "",
    bankBranch: orgBankVisible ? String(
      orgBank?.bank_branch || orgBank?.branch || org?.bank_branch || ""
    ).trim() : "",
    upiId: orgBankVisible ? String(
      orgBank?.bank_upi_id || orgBank?.upi_id || org?.upi_id || org?.template_upi_id || org?.upi_number || orgAddr?.upi_id || ""
    ).trim() : "",
  };
}

export function resolvePaymentQrDetails(
  org: any,
  invoice: any,
  type: "invoice" | "estimate" | "bill" | "po" = "invoice"
) {
  const bank = resolveInvoiceBankDetails(org, invoice);
  const showBank = bank.showBank;
  const upiId = bank.upiId;

  const qrOverride = invoice?.metadata?.qr_code_enabled;
  const qrEnabled =
    qrOverride !== undefined ? Boolean(qrOverride) : Boolean(org?.qr_code_enabled);

  // Show QR whenever explicitly enabled, or when UPI ID is available under enabled bank details.
  const showQr =
    type !== "po" && (qrOverride === false ? false : Boolean(qrEnabled || (showBank && upiId)));

  const rawBalance = Number(invoice?.balance_due ?? invoice?.total ?? 0);
  const rawTotal = Number(invoice?.total ?? 0);
  const amount =
    type === "estimate"
      ? rawTotal
      : rawBalance > 0
      ? rawBalance
      : rawTotal;
  const safeAmount = Number.isFinite(amount) && amount >= 0 ? amount : 0;

  const docNum = resolveDocumentMeta(invoice, type).number || "Invoice";
  const payeeName = org?.name || org?.company_name || org?.business_name || "Merchant";
  const upiString = upiId
    ? `upi://pay?pa=${encodeURIComponent(upiId).replace(/%40/g, "@")}&pn=${encodeURIComponent(payeeName)}&am=${safeAmount.toFixed(2)}&cu=${invoice?.currency_code || "INR"}&tn=${encodeURIComponent(`Payment for ${docNum}`)}`
    : "";

  const portalPath = type === "estimate" ? "estimate" : "invoice";
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const qrValue =
    upiString ||
    (invoice?.id ? `${origin}/portal/${portalPath}/${invoice.id}` : `${origin}/portal`);

  return {
    upiId,
    showQr,
    qrValue,
    upiString,
    isUpi: Boolean(upiId),
    label: upiId ? "Scan & Pay" : "Scan to View",
    showBank,
  };
}

export function resolveOrgSignature(org: any): {
  mode: "image" | "font" | "none";
  imageUrl: string | null;
  name: string | null;
  font: string;
} {
  const addr = parseOrgAddressObj(org);
  const sigType = addr?.signature_type;
  const imageUrl =
    addr?.signature_image_url ||
    org?.signature_url ||
    addr?.signature_url ||
    null;
  const name = addr?.signature_name || addr?.signature_text || null;
  const font = addr?.signature_font || "Caveat";

  if (sigType === "none") {
    return { mode: "none", imageUrl: null, name: null, font };
  }
  if (sigType === "image" || (!sigType && imageUrl)) {
    if (imageUrl) return { mode: "image", imageUrl: String(imageUrl), name, font };
  }
  if ((sigType === "font" || sigType === "text") && name) {
    return { mode: "font", imageUrl: null, name: String(name), font };
  }
  if (imageUrl) {
    return { mode: "image", imageUrl: String(imageUrl), name, font };
  }
  if (name) {
    return { mode: "font", imageUrl: null, name: String(name), font };
  }
  return { mode: "none", imageUrl: null, name: null, font };
}

export function OrgSignatureVisual({
  org,
  showSignature = true,
  maxHeight = 40,
  fontSize = 24,
  className = "",
}: {
  org: any;
  showSignature?: boolean;
  maxHeight?: number;
  fontSize?: number;
  className?: string;
}) {
  if (!showSignature) return null;
  const sig = resolveOrgSignature(org);
  if (sig.mode === "none") return null;

  if (sig.mode === "image" && sig.imageUrl) {
    return (
      <img
        src={sig.imageUrl}
        alt="Authorised Signature"
        className={className}
        style={{
          maxHeight,
          maxWidth: "100%",
          objectFit: "contain",
          mixBlendMode: "multiply",
          display: "inline-block",
        }}
      />
    );
  }

  if (sig.mode === "font" && sig.name) {
    return (
      <div
        className={className}
        style={{
          fontFamily: sig.font,
          fontSize,
          lineHeight: 1.05,
          color: "#1e293b",
        }}
      >
        {sig.name}
      </div>
    );
  }

  return null;
}

export function PoweredByAassay({
  compact = false,
  withTopBorder = true,
  className = "",
}: {
  compact?: boolean;
  withTopBorder?: boolean;
  className?: string;
}) {
  const fontSize = compact ? 8.5 : 10.5;
  const logoHeight = compact ? 11 : 14;
  return (
    <div
      className={className}
      style={{
        marginTop: compact ? 6 : 10,
        paddingTop: compact ? 4 : 8,
        borderTop: withTopBorder ? "1px solid #e2e8f0" : "none",
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        gap: compact ? 5 : 6,
        fontSize,
        lineHeight: 1,
        fontWeight: 600,
        color: "#64748b",
      }}
    >
      <span style={{ display: "inline-block", lineHeight: 1, verticalAlign: "middle" }}>
        Powered by
      </span>
      <img
        src="/logo.png"
        alt="Aassay Biz"
        style={{
          height: logoHeight,
          width: "auto",
          objectFit: "contain",
          display: "inline-block",
          verticalAlign: "middle",
        }}
      />
    </div>
  );
}
