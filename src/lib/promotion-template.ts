export type ImagePlacement = "top" | "after_header" | "middle" | "bottom" | "placeholder";
export type ImageWidth = "100%" | "80%" | "60%";

export interface PromotionTemplateConfig {
  companyName: string;
  tagline: string;
  showHeader: boolean;
  showLogo: boolean;
  logoUrl?: string;
  headerColor: string;
  bgColor?: string;
  imageUrl: string;
  imageAlt: string;
  imagePlacement: ImagePlacement;
  imageWidth: ImageWidth;
  bodyHtml: string;
  footerText: string;
  isFullCustomHtml: boolean;
}

export interface OrgBrandingLike {
  name?: string | null;
  logo_url?: string | null;
  tagline?: string | null;
  email?: string | null;
  phone?: string | null;
}

const META_PREFIX = "<!--AASSAY_TPL_META:";
const META_SUFFIX = "-->";

export const DEFAULT_PROMOTION_BODY = `<p style="margin:0 0 14px 0;">Hi {{name}},</p>
<p style="margin:0 0 14px 0;">We are excited to share our latest update and exclusive offer with you.</p>
<p style="margin:0 0 14px 0;">Reach out to us anytime if you have questions or would like to know more.</p>
<p style="margin:0;">Warm regards,<br/><strong>{{org_name}}</strong></p>`;

export function getDefaultPromotionConfig(org?: OrgBrandingLike | null): PromotionTemplateConfig {
  const orgAddr = (org as any)?.address;
  const tagline =
    (typeof org?.tagline === "string" && org.tagline.trim()) ||
    (orgAddr && typeof orgAddr === "object" && typeof orgAddr.tagline === "string" ? orgAddr.tagline.trim() : "") ||
    "";
  return {
    companyName: (org?.name || "").trim(),
    tagline,
    showHeader: true,
    showLogo: true,
    logoUrl: (org?.logo_url || "").trim(),
    headerColor: "#1e3a8a",
    bgColor: "#f1f5f9",
    imageUrl: "",
    imageAlt: org?.name ? `${org.name} Banner` : "Campaign Banner",
    imagePlacement: "after_header",
    imageWidth: "100%",
    bodyHtml: DEFAULT_PROMOTION_BODY,
    footerText: "Have questions? Reply directly to this email.",
    isFullCustomHtml: false,
  };
}

function escapeHtml(str: string): string {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderImageBlock(cfg: PromotionTemplateConfig): string {
  if (!cfg.imageUrl?.trim()) return "";
  const w = cfg.imageWidth || "100%";
  const alt = escapeHtml(cfg.imageAlt || "Promotional Image");
  return `<div style="text-align:center;margin:16px 0;">
  <img src="${escapeHtml(cfg.imageUrl.trim())}" alt="${alt}" style="width:${w};max-width:100%;height:auto;border-radius:8px;display:block;margin:0 auto;border:0;" />
</div>`;
}

function insertImageAtPosition(bodyHtml: string, imgBlock: string, placement: ImagePlacement): string {
  if (!imgBlock) return bodyHtml.replaceAll("{{IMAGE}}", "").replaceAll("{{image}}", "");
  if (placement === "placeholder") {
    if (bodyHtml.includes("{{IMAGE}}") || bodyHtml.includes("{{image}}")) {
      return bodyHtml.replaceAll("{{IMAGE}}", imgBlock).replaceAll("{{image}}", imgBlock);
    }
    return `${bodyHtml}\n${imgBlock}`;
  }
  if (placement === "after_header" || placement === "top") {
    return `${imgBlock}\n${bodyHtml}`;
  }
  if (placement === "bottom") {
    return `${bodyHtml}\n${imgBlock}`;
  }
  // middle: insert roughly halfway between block tags or newlines
  const paraSplit = bodyHtml.split(/<\/p>/i);
  if (paraSplit.length > 2) {
    const mid = Math.ceil((paraSplit.length - 1) / 2);
    return paraSplit
      .map((part, idx) => (idx < paraSplit.length - 1 ? `${part}</p>${idx === mid - 1 ? `\n${imgBlock}\n` : ""}` : part))
      .join("");
  }
  const brSplit = bodyHtml.split(/<br\s*\/?>/i);
  if (brSplit.length > 2) {
    const mid = Math.ceil(brSplit.length / 2);
    brSplit.splice(mid, 0, imgBlock);
    return brSplit.join("<br/>");
  }
  return `${bodyHtml}\n${imgBlock}`;
}

function normalizeBodyToHtml(body: string): string {
  const trimmed = (body || "").trim();
  if (!trimmed) return "";
  // If user wrote plain text with no HTML tags, preserve line breaks cleanly
  if (!/<[a-z][\s\S]*>/i.test(trimmed)) {
    return trimmed
      .split(/\n{2,}/)
      .map((p) => `<p style="margin:0 0 14px 0;">${p.replace(/\n/g, "<br/>")}</p>`)
      .join("\n");
  }
  return trimmed;
}

export function buildPromotionEmailHtml(
  cfg: PromotionTemplateConfig,
  org?: OrgBrandingLike | null,
  subject?: string | null,
  sampleName = "{{name}}"
): string {
  const orgName = (cfg.companyName?.trim() || org?.name || "Your Company").trim();
  const logoUrl = (cfg.logoUrl?.trim() || org?.logo_url || "").trim();
  const tagline = (cfg.tagline || "").trim();
  const headerColor = cfg.headerColor || "#1e3a8a";
  const bgColor = (cfg.bgColor || "#f1f5f9").trim();
  const imgBlock = renderImageBlock(cfg);

  const logoImgHtml = logoUrl
    ? `<img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(orgName)}" style="max-height:48px;max-width:200px;width:auto;height:auto;display:block;object-fit:contain;margin:0 auto;" />`
    : escapeHtml(orgName);

  const applyVars = (html: string) =>
    html
      .replaceAll("{{name}}", sampleName)
      .replaceAll("{{org_name}}", escapeHtml(orgName))
      .replaceAll("{{company_name}}", escapeHtml(orgName))
      .replaceAll("{{tagline}}", escapeHtml(tagline))
      .replaceAll("{{logo}}", logoImgHtml)
      .replaceAll("{{company_logo}}", escapeHtml(logoUrl))
      .replaceAll("{{image_url}}", escapeHtml((cfg.imageUrl || "").trim()));

  if (cfg.isFullCustomHtml) {
    let custom = cfg.bodyHtml || "";
    if (imgBlock && (custom.includes("{{IMAGE}}") || custom.includes("{{image}}"))) {
      custom = custom.replaceAll("{{IMAGE}}", imgBlock).replaceAll("{{image}}", imgBlock);
    } else if (!imgBlock) {
      custom = custom.replaceAll("{{IMAGE}}", "").replaceAll("{{image}}", "");
    } else if (cfg.imagePlacement === "top") {
      custom = `${imgBlock}\n${custom}`;
    } else if (cfg.imagePlacement === "bottom") {
      custom = `${custom}\n${imgBlock}`;
    }
    return applyVars(custom);
  }

  const rawBody = normalizeBodyToHtml(cfg.bodyHtml);
  const bodyWithImage =
    cfg.imagePlacement === "top"
      ? rawBody.replaceAll("{{IMAGE}}", "").replaceAll("{{image}}", "")
      : insertImageAtPosition(rawBody, imgBlock, cfg.imagePlacement);

  const logoSection =
    cfg.showLogo && logoUrl
      ? `<div style="background-color:#ffffff;display:inline-block;padding:8px 18px;border-radius:10px;box-shadow:0 3px 10px rgba(0,0,0,0.12);margin-bottom:12px;">
  <img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(orgName)}" style="height:42px;max-height:42px;width:auto;max-width:200px;display:block;object-fit:contain;margin:0 auto;" />
</div>`
      : "";

  const taglineSection = tagline
    ? `<div style="font-size:13px;font-weight:500;color:rgba(255,255,255,0.9);margin-top:4px;">${escapeHtml(tagline)}</div>`
    : "";

  const headerRow =
    cfg.showHeader !== false
      ? `<tr>
      <td style="background:${escapeHtml(headerColor)};padding:28px 24px;text-align:center;">
        ${logoSection}
        <h1 style="margin:0;color:#ffffff;font-size:21px;font-weight:700;letter-spacing:-0.3px;">${escapeHtml(orgName)}</h1>
        ${taglineSection}
      </td>
    </tr>`
      : "";

  const topHeroImage = cfg.imagePlacement === "top" && imgBlock
    ? `<tr><td style="padding:0;background-color:#ffffff;">
        <img src="${escapeHtml(cfg.imageUrl.trim())}" alt="${escapeHtml(cfg.imageAlt || "Banner")}" style="width:${cfg.imageWidth || "100%"};max-width:100%;height:auto;display:block;margin:0 auto;border:0;" />
      </td></tr>`
    : "";

  const footerContact = [org?.phone, org?.email].filter(Boolean).map(escapeHtml).join(" &bull; ");

  return `<div style="background-color:${escapeHtml(bgColor)};padding:28px 12px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1e293b;">
  <table align="center" border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width:720px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;box-shadow:0 4px 12px rgba(0,0,0,0.05);margin:0 auto;">
    ${topHeroImage}
    ${headerRow}
    <tr>
      <td style="padding:26px 24px;font-size:15px;color:#334155;line-height:1.65;">
        ${applyVars(bodyWithImage)}
      </td>
    </tr>
    <tr>
      <td style="background-color:#f8fafc;border-top:1px solid #e2e8f0;padding:18px 24px;text-align:center;font-size:12px;color:#64748b;">
        ${cfg.footerText ? `<p style="margin:0 0 6px 0;">${escapeHtml(cfg.footerText)}</p>` : ""}
        <p style="margin:0;color:#475569;font-weight:600;">${escapeHtml(orgName)}</p>
        ${footerContact ? `<p style="margin:4px 0 0 0;color:#94a3b8;font-size:11px;">${footerContact}</p>` : ""}
      </td>
    </tr>
  </table>
</div>`;
}

export function serializePromotionTemplate(
  cfg: PromotionTemplateConfig,
  org?: OrgBrandingLike | null,
  subject?: string | null
): string {
  const html = buildPromotionEmailHtml(cfg, org, subject, "{{name}}");
  const metaJson = JSON.stringify(cfg).replace(/-->/g, "--\\>");
  return `${html}\n${META_PREFIX}${metaJson}${META_SUFFIX}`;
}

export function stripPromotionMetaComment(rawBody: string): string {
  if (!rawBody) return "";
  const idx = rawBody.indexOf(META_PREFIX);
  return idx >= 0 ? rawBody.slice(0, idx).trim() : rawBody;
}

export function parsePromotionTemplate(
  rawBody: string,
  org?: OrgBrandingLike | null
): { config: PromotionTemplateConfig; html: string; hasMeta: boolean } {
  const defaults = getDefaultPromotionConfig(org);
  if (!rawBody) {
    return { config: defaults, html: "", hasMeta: false };
  }
  const start = rawBody.indexOf(META_PREFIX);
  if (start >= 0) {
    const end = rawBody.indexOf(META_SUFFIX, start + META_PREFIX.length);
    if (end > start) {
      try {
        const jsonStr = rawBody.slice(start + META_PREFIX.length, end).replace(/--\\>/g, "-->");
        const parsed = JSON.parse(jsonStr);
        if (parsed && typeof parsed === "object") {
          const config: PromotionTemplateConfig = { ...defaults, ...parsed };
          return {
            config,
            html: stripPromotionMetaComment(rawBody),
            hasMeta: true,
          };
        }
      } catch {}
    }
  }
  // Legacy template without metadata comment
  return {
    config: {
      ...defaults,
      bodyHtml: rawBody,
      isFullCustomHtml: /<table[\s>]|<!doctype/i.test(rawBody),
    },
    html: rawBody,
    hasMeta: false,
  };
}
