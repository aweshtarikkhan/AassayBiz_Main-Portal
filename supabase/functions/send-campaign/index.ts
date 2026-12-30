import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, x-supabase-client-platform, apikey, content-type",
};

interface Recipient {
  id: string;
  to_address: string;
  name: string | null;
  vars: Record<string, string>;
}

function renderBody(body: string, vars: Record<string, string>, name?: string | null) {
  let out = body;
  out = out.replaceAll("{{name}}", name || "");
  for (const [k, v] of Object.entries(vars || {})) {
    out = out.replaceAll(`{{${k}}}`, String(v ?? ""));
  }
  // WhatsApp template numbered params {{1}} {{2}}
  const list = Object.values(vars || {});
  list.forEach((v, i) => {
    out = out.replaceAll(`{{${i + 1}}}`, String(v ?? ""));
  });
  return out;
}

async function sendWhatsApp(to: string, body: string, template?: { name: string; lang: string; params: string[] }) {
  const token = Deno.env.get("WHATSAPP_ACCESS_TOKEN");
  const phoneId = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID");
  if (!token || !phoneId) throw new Error("WhatsApp Cloud API not configured (WHATSAPP_ACCESS_TOKEN / WHATSAPP_PHONE_NUMBER_ID missing)");

  const url = `https://graph.facebook.com/v20.0/${phoneId}/messages`;
  const payload: any = template
    ? {
        messaging_product: "whatsapp",
        to,
        type: "template",
        template: {
          name: template.name,
          language: { code: template.lang || "en" },
          components: template.params.length
            ? [{ type: "body", parameters: template.params.map((p) => ({ type: "text", text: p })) }]
            : [],
        },
      }
    : {
        messaging_product: "whatsapp",
        to,
        type: "text",
        text: { body },
      };

  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json?.error?.message || `WhatsApp error ${res.status}`);
  return json?.messages?.[0]?.id || null;
}

async function sendSms(to: string, body: string) {
  // Placeholder generic HTTP SMS gateway. Configure SMS_API_URL & SMS_API_KEY.
  const url = Deno.env.get("SMS_API_URL");
  const key = Deno.env.get("SMS_API_KEY");
  const from = Deno.env.get("SMS_SENDER_ID") || "SATAH";
  if (!url || !key) throw new Error("SMS not configured (SMS_API_URL / SMS_API_KEY missing)");
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ to, from, text: body }),
  });
  if (!res.ok) throw new Error(`SMS error ${res.status}: ${await res.text()}`);
  const j = await res.json().catch(() => ({}));
  return j?.id || j?.message_id || null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const { campaign_id } = await req.json();
    if (!campaign_id) throw new Error("campaign_id required");

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    const { data: campaign, error: cErr } = await supabase
      .from("campaigns")
      .select("*, template:message_templates(*)")
      .eq("id", campaign_id)
      .single();
    if (cErr || !campaign) throw new Error(cErr?.message || "Campaign not found");

    const { data: orgRow } = await supabase
      .from("organizations")
      .select("name, logo_url, email, phone, address")
      .eq("id", campaign.org_id)
      .maybeSingle();
    const orgName = orgRow?.name || "Our Company";
    const orgLogoUrl = orgRow?.logo_url || "";
    const orgTagline =
      (orgRow?.address && typeof orgRow.address === "object" && typeof (orgRow.address as any).tagline === "string"
        ? (orgRow.address as any).tagline.trim()
        : "");

    await supabase.from("campaigns").update({ status: "sending" }).eq("id", campaign_id);

    const { data: recipients } = await supabase
      .from("campaign_recipients")
      .select("*")
      .eq("campaign_id", campaign_id)
      .eq("status", "pending");

    let sent = 0;
    let failed = 0;

    for (const r of (recipients || []) as Recipient[]) {
      try {
        const body = renderBody(campaign.template?.body || "", r.vars || {}, r.name);
        let providerId: string | null = null;

        if (campaign.channel === "whatsapp") {
          const useTemplate = !!campaign.template?.wa_template_name;
          providerId = await sendWhatsApp(
            r.to_address,
            body,
            useTemplate
              ? {
                  name: campaign.template.wa_template_name!,
                  lang: campaign.template.wa_language || "en",
                  params: Object.values(r.vars || {}).map((v) => String(v ?? "")),
                }
              : undefined
          );
        } else if (campaign.channel === "sms") {
          providerId = await sendSms(r.to_address, body);
        } else if (campaign.channel === "email") {
          const subject = campaign.template?.subject || campaign.template?.name || campaign.name || `Announcement from ${orgName}`;
          let tplMeta: Record<string, any> = {};
          const metaMatch = body.match(/<!--AASSAY_TPL_META:([\s\S]*?)-->/);
          if (metaMatch?.[1]) {
            try {
              tplMeta = JSON.parse(metaMatch[1].replace(/--\\>/g, "-->"));
            } catch {}
          }
          const effectiveOrgName = (tplMeta.companyName || orgName || "Our Company").trim();
          const effectiveTagline = (tplMeta.tagline ?? orgTagline ?? "").trim();
          const effectiveImageUrl = String(tplMeta.imageUrl || "").trim();
          const effectiveImageWidth = String(tplMeta.imageWidth || "100%").trim();
          const imgBlock = effectiveImageUrl
            ? `<div style="text-align:center;margin:16px 0;"><img src="${effectiveImageUrl}" alt="${effectiveOrgName}" style="width:${effectiveImageWidth};max-width:100%;height:auto;border-radius:8px;display:block;margin:0 auto;border:0;" /></div>`
            : "";
          const logoHtml = orgLogoUrl
            ? `<img src="${orgLogoUrl}" alt="${effectiveOrgName}" style="max-height:48px;max-width:200px;width:auto;height:auto;display:block;object-fit:contain;margin:0 auto;" />`
            : effectiveOrgName;

          const rawRendered = body
            .replace(/<!--AASSAY_TPL_META:[\s\S]*?-->/g, "")
            .replaceAll("{{org_name}}", effectiveOrgName)
            .replaceAll("{{company_name}}", effectiveOrgName)
            .replaceAll("{{company_logo}}", orgLogoUrl)
            .replaceAll("{{tagline}}", effectiveTagline)
            .replaceAll("{{logo}}", logoHtml)
            .replaceAll("{{image_url}}", effectiveImageUrl)
            .replaceAll("{{image}}", imgBlock)
            .replaceAll("{{IMAGE}}", imgBlock)
            .trim();

          const isSavedFullHtml = /<table[\s>]|<!doctype|<html|<div[\s>]/i.test(rawRendered);
          const plainTextFallback = rawRendered
            .replace(/<style[\s\S]*?<\/style>/gi, "")
            .replace(/<script[\s\S]*?<\/script>/gi, "")
            .replace(/<br\s*\/?>/gi, "\n")
            .replace(/<\/(p|div|tr|h[1-6])>/gi, "\n")
            .replace(/<[^>]+>/g, " ")
            .replace(/&nbsp;/gi, " ")
            .replace(/&amp;/gi, "&")
            .replace(/&lt;/gi, "<")
            .replace(/&gt;/gi, ">")
            .replace(/&quot;/gi, '"')
            .replace(/&#39;|&apos;/gi, "'")
            .replace(/&copy;/gi, "©")
            .replace(/[ \t]+/g, " ")
            .replace(/\n[ \t]+/g, "\n")
            .replace(/\n{3,}/g, "\n\n")
            .trim();

          const html = isSavedFullHtml
            ? rawRendered
            : `
            <div style="background-color: #f1f5f9; padding: 32px 16px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1e293b;">
              <table align="center" border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width: 600px; background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 12px rgba(0, 0, 0, 0.05); margin: 0 auto;">
                <tr>
                  <td style="background: linear-gradient(135deg, #1e3a8a 0%, #2563eb 100%); padding: 32px 24px 28px; text-align: center;">
                    ${orgLogoUrl ? `<div style="background-color: #ffffff; display: inline-block; padding: 8px 20px; border-radius: 10px; box-shadow: 0 4px 8px rgba(0, 0, 0, 0.12); margin-bottom: 16px;">
                      <img src="${orgLogoUrl}" alt="${effectiveOrgName}" style="height: 38px; max-height: 38px; width: auto; max-width: 200px; display: block; object-fit: contain; margin: 0 auto;" />
                    </div>` : ""}
                    <h1 style="margin: 0; color: #ffffff; font-size: 22px; font-weight: 700; letter-spacing: -0.5px;">${effectiveOrgName}</h1>
                    ${effectiveTagline ? `<div style="font-size: 13px; font-weight: 500; color: #bfdbfe; margin-top: 6px;">${effectiveTagline}</div>` : ""}
                  </td>
                </tr>
                <tr>
                  <td style="padding: 28px 24px;">
                    ${r.name ? `<p style="font-size: 15px; color: #334155; margin: 0 0 16px 0;">Dear <strong>${r.name}</strong>,</p>` : ""}
                    <div style="font-size: 15px; color: #334155; line-height: 1.7;">
                      ${rawRendered.replace(/\n/g, '<br/>')}
                    </div>
                  </td>
                </tr>
                <tr>
                  <td style="background-color: #f8fafc; border-top: 1px solid #e2e8f0; padding: 20px; text-align: center; font-size: 12px; color: #64748b;">
                    <p style="margin: 0 0 6px 0;">Have any questions? Reply directly to this email.</p>
                    <p style="margin: 0; color: #475569; font-weight: 600;">${effectiveOrgName}</p>
                  </td>
                </tr>
              </table>
            </div>
          `;

          const emailRes = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/send-email-dispatcher`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
            },
            body: JSON.stringify({
              orgId: campaign.org_id,
              to: r.to_address,
              subject,
              html,
              text: plainTextFallback,
              fromName: effectiveOrgName,
            }),
          });
          const resData = await emailRes.json().catch(() => ({}));
          if (!emailRes.ok || resData.error) {
            throw new Error(resData.error || `Email failed with status ${emailRes.status}`);
          }
          providerId = resData.messageId || "aws-ses";
        } else {
          throw new Error(`Channel ${campaign.channel} not supported via this function`);
        }

        await supabase.from("campaign_recipients").update({
          status: "sent",
          provider_message_id: providerId,
          sent_at: new Date().toISOString(),
        }).eq("id", r.id);

        await supabase.from("message_logs").insert({
          org_id: campaign.org_id,
          channel: campaign.channel,
          to_address: r.to_address,
          template_id: campaign.template_id,
          campaign_id: campaign.id,
          body,
          status: "sent",
          provider_message_id: providerId,
        });

        sent++;
      } catch (e) {
        const err = e instanceof Error ? e.message : String(e);
        await supabase.from("campaign_recipients").update({ status: "failed", error: err }).eq("id", r.id);
        await supabase.from("message_logs").insert({
          org_id: campaign.org_id,
          channel: campaign.channel,
          to_address: r.to_address,
          template_id: campaign.template_id,
          campaign_id: campaign.id,
          body: "",
          status: "failed",
          error: err,
        });
        failed++;
      }
    }

    const { count: totalRecipients } = await supabase
      .from("campaign_recipients")
      .select("id", { count: "exact", head: true })
      .eq("campaign_id", campaign_id);

    const { count: sentRecipients } = await supabase
      .from("campaign_recipients")
      .select("id", { count: "exact", head: true })
      .eq("campaign_id", campaign_id)
      .eq("status", "sent");

    const { count: failedRecipients } = await supabase
      .from("campaign_recipients")
      .select("id", { count: "exact", head: true })
      .eq("campaign_id", campaign_id)
      .eq("status", "failed");

    const { count: pendingRecipients } = await supabase
      .from("campaign_recipients")
      .select("id", { count: "exact", head: true })
      .eq("campaign_id", campaign_id)
      .eq("status", "pending");

    const finalStatus = (pendingRecipients || 0) === 0 ? "completed" : "failed";

    await supabase
      .from("campaigns")
      .update({
        status: finalStatus,
        sent_count: sentRecipients ?? sent,
        failed_count: failedRecipients ?? failed,
        total_count: totalRecipients ?? (recipients?.length || 0),
      })
      .eq("id", campaign_id);

    return new Response(JSON.stringify({ sent, failed }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Unknown error";
    return new Response(JSON.stringify({ error: msg }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
