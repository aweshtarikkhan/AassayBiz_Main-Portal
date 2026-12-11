import React from "react";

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

export function resolveOrgLogoUrl(org: any): string | null {
  if (org?.template_show_logo === false) return null;
  const addr = parseOrgAddressObj(org);
  const url = org?.logo_url || addr?.logo_url || null;
  return url && String(url).trim() ? String(url).trim() : null;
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
