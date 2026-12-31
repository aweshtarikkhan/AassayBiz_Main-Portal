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
  retry_count?: number;
}

function renderBody(body: string, vars: Record<string, string>, name?: string | null, toAddress?: string | null) {
  let out = body;
  const safeName = name || vars?.name || "";
  const safeEmail = vars?.email || (toAddress && toAddress.includes("@") ? toAddress : "");
  const safeMobile = vars?.mobile || vars?.phone || (toAddress && !toAddress.includes("@") ? toAddress : "");

  out = out.replaceAll("{{name}}", safeName);
  out = out.replaceAll("{{email}}", safeEmail);
  out = out.replaceAll("{{mobile}}", safeMobile);
  out = out.replaceAll("{{phone}}", safeMobile);
  out = out.replaceAll("{{company}}", vars?.company || "");
  out = out.replaceAll("{{city}}", vars?.city || "");
  out = out.replaceAll("{{state}}", vars?.state || "");
  out = out.replaceAll("{{dob}}", vars?.dob || "");
  out = out.replaceAll("{{custom_field}}", vars?.custom_field || "");

  for (const [k, v] of Object.entries(vars || {})) {
    out = out.replaceAll(`{{${k}}}`, String(v ?? ""));
  }
  const list = Object.values(vars || {});
  list.forEach((v, i) => {
    out = out.replaceAll(`{{${i + 1}}}`, String(v ?? ""));
  });
  return out;
}

function normalizeWhatsappPhone(raw: string, defaultCC = "91"): string {
  const digits = String(raw || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length === 10) return defaultCC + digits;
  return digits;
}

const WHATSAPP_SEND_INTERVAL_MS = 60_000;

async function sleepWithPauseCheck(supabase: any, campaignId: string, ms: number): Promise<boolean> {
  const step = 5_000;
  let elapsed = 0;
  while (elapsed < ms) {
    const wait = Math.min(step, ms - elapsed);
    await new Promise((res) => setTimeout(res, wait));
    elapsed += wait;
    const { data: statusRow } = await supabase.from("campaigns").select("status").eq("id", campaignId).single();
    if (statusRow?.status === "paused") return true;
  }
  return false;
}

async function sendWhatsApp(orgId: string, to: string, body: string) {
  const baseUrl = (Deno.env.get("WHATSAPP_SERVICE_URL") || "https://aassaybiz.com/api").replace(/\/+$/, "");
  const phone = normalizeWhatsappPhone(to);
  if (!phone) throw new Error("Invalid WhatsApp phone number");

  let imageUrl = "";
  let cleanText = body;
  const mediaMatch = cleanText.match(/<!--AASSAY_WA_MEDIA:([\s\S]*?)-->/);
  if (mediaMatch?.[1]) {
    imageUrl = mediaMatch[1].trim();
    cleanText = cleanText.replace(/<!--AASSAY_WA_MEDIA:[\s\S]*?-->/g, "").trim();
  } else {
    // Also detect trailing portal-ads poster URL if saved by older template
    const urlMatch = cleanText.match(/(https?:\/\/[^\s]+\/portal-ads\/[^\s]+\.(?:png|jpe?g|webp|gif))$/i);
    if (urlMatch?.[1]) {
      imageUrl = urlMatch[1].trim();
      cleanText = cleanText.replace(urlMatch[1], "").trim();
    }
  }
  cleanText = cleanText.replace(/<!--AASSAY_TPL_META:[\s\S]*?-->/g, "").trim();

  const payload: Record<string, any> = {
    org_id: orgId,
    phone,
    text: cleanText,
  };

  // For Promotion / Campaign WhatsApp messages ONLY: use Option 1 (Direct Image Buffer + mimetype)
  if (imageUrl) {
    try {
      const imgRes = await fetch(imageUrl);
      if (imgRes.ok) {
        const arr = new Uint8Array(await imgRes.arrayBuffer());
        let binary = "";
        const chunkSize = 0x8000;
        for (let i = 0; i < arr.length; i += chunkSize) {
          binary += String.fromCharCode(...arr.subarray(i, i + chunkSize));
        }
        payload.imageBase64 = btoa(binary);
        const ct = imgRes.headers.get("content-type") || "";
        payload.imageMimeType = ct.startsWith("image/")
          ? ct.split(";")[0].trim()
          : imageUrl.toLowerCase().endsWith(".png")
            ? "image/png"
            : "image/jpeg";
      } else {
        payload.imageUrl = imageUrl;
      }
    } catch {
      payload.imageUrl = imageUrl;
    }
  }

  const res = await fetch(`${baseUrl}/message/send`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json?.error) {
    throw new Error(json?.error || `WhatsApp send failed (${res.status})`);
  }
  return json?.messageId || "whatsapp-connected";
}

async function sendSms(to: string, body: string) {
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

async function processCampaignJob(supabase: any, campaignId: string, jobId?: string | null) {
  const { data: campaign, error: cErr } = await supabase
    .from("campaigns")
    .select("*, template:message_templates(*)")
    .eq("id", campaignId)
    .single();
  if (cErr || !campaign) throw new Error(cErr?.message || "Campaign not found");

  if (campaign.status === "paused") {
    if (jobId) await supabase.from("campaign_jobs").update({ status: "paused" }).eq("id", jobId);
    return { sent: 0, failed: 0, paused: true, limitReached: false };
  }

  const { data: orgRow } = await supabase
    .from("organizations")
    .select("name, logo_url, email, phone, address, email_daily_limit, email_batch_size")
    .eq("id", campaign.org_id)
    .maybeSingle();

  const orgName = orgRow?.name || "Our Company";
  const orgLogoUrl = orgRow?.logo_url || "";
  const orgTagline =
    orgRow?.address && typeof orgRow.address === "object" && typeof (orgRow.address as any).tagline === "string"
      ? (orgRow.address as any).tagline.trim()
      : "";
  const emailDailyLimit = Number(orgRow?.email_daily_limit || 1000);
  const batchSize = Math.max(10, Math.min(200, Number(orgRow?.email_batch_size || 50)));

  await supabase.from("campaigns").update({ status: "sending" }).eq("id", campaignId);
  if (jobId) {
    await supabase
      .from("campaign_jobs")
      .update({ status: "processing", started_at: new Date().toISOString() })
      .eq("id", jobId);
  }

  // Opt-out / Unsubscribed exclusion sets
  const { data: optedOutRows } = await supabase
    .from("promotion_contacts")
    .select("email, phone")
    .eq("org_id", campaign.org_id)
    .in("consent_status", ["unsubscribed", "opted_out"]);
  const optedOutEmails = new Set<string>(
    (optedOutRows || []).map((x: any) => String(x.email || "").trim().toLowerCase()).filter(Boolean)
  );
  const optedOutPhones = new Set<string>(
    (optedOutRows || []).map((x: any) => String(x.phone || "").replace(/\D/g, "")).filter(Boolean)
  );

  // Check 24h email sending limit
  let sentLast24h = 0;
  if (campaign.channel === "email") {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { count } = await supabase
      .from("message_logs")
      .select("id", { count: "exact", head: true })
      .eq("org_id", campaign.org_id)
      .eq("channel", "email")
      .eq("status", "sent")
      .gte("created_at", since);
    sentLast24h = count || 0;
  }

  let sent = 0;
  let failed = 0;
  let paused = false;
  let limitReached = false;

  while (true) {
    // Re-check if user paused campaign between batches
    const { data: statusRow } = await supabase.from("campaigns").select("status").eq("id", campaignId).single();
    if (statusRow?.status === "paused") {
      paused = true;
      break;
    }

    // Check daily limit for email
    if (campaign.channel === "email" && sentLast24h + sent >= emailDailyLimit) {
      limitReached = true;
      break;
    }

    const remainingQuota = campaign.channel === "email" ? Math.max(1, emailDailyLimit - (sentLast24h + sent)) : batchSize;
    const take = Math.min(batchSize, remainingQuota);

    const { data: recipients } = await supabase
      .from("campaign_recipients")
      .select("*")
      .eq("campaign_id", campaignId)
      .eq("status", "pending")
      .order("created_at", { ascending: true })
      .limit(take);

    if (!recipients || recipients.length === 0) break;

    for (const r of recipients as Recipient[]) {
      try {
        const addrRaw = String(r.to_address || "").trim();
        const addrEmail = addrRaw.toLowerCase();
        const addrDigits = addrRaw.replace(/\D/g, "");
        const isOptedOut =
          (campaign.channel === "email" && optedOutEmails.has(addrEmail)) ||
          (campaign.channel !== "email" &&
            addrDigits &&
            (optedOutPhones.has(addrDigits) || (addrDigits.length >= 10 && optedOutPhones.has(`91${addrDigits.slice(-10)}`))));
        if (isOptedOut) {
          await supabase
            .from("campaign_recipients")
            .update({ status: "failed", error: "Excluded: contact is unsubscribed / opted out", unsubscribed: true })
            .eq("id", r.id);
          failed++;
          continue;
        }

        const body = renderBody(campaign.template?.body || "", r.vars || {}, r.name, r.to_address);
        let providerId: string | null = null;

        if (campaign.channel === "whatsapp") {
          // Backend pacing between consecutive WhatsApp messages
          if (sent + failed > 0) {
            const wasPaused = await sleepWithPauseCheck(supabase, campaignId, WHATSAPP_SEND_INTERVAL_MS);
            if (wasPaused) {
              paused = true;
              break;
            }
          }
          providerId = await sendWhatsApp(campaign.org_id, r.to_address, body);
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
          const effectiveLogoUrl = (String(tplMeta.logoUrl || "").trim() || orgLogoUrl || "").trim();
          const effectiveTagline = (tplMeta.tagline ?? orgTagline ?? "").trim();
          const effectiveImageUrl = String(tplMeta.imageUrl || "").trim();
          const effectiveImageWidth = String(tplMeta.imageWidth || "100%").trim();
          const imgBlock = effectiveImageUrl
            ? `<div style="text-align:center;margin:16px 0;"><img src="${effectiveImageUrl}" alt="${effectiveOrgName}" style="width:${effectiveImageWidth};max-width:100%;height:auto;border-radius:8px;display:block;margin:0 auto;border:0;" /></div>`
            : "";
          const logoHtml = effectiveLogoUrl
            ? `<img src="${effectiveLogoUrl}" alt="${effectiveOrgName}" style="max-height:48px;max-width:200px;width:auto;height:auto;display:block;object-fit:contain;margin:0 auto;" />`
            : effectiveOrgName;

          const rawRendered = body
            .replace(/<!--AASSAY_TPL_META:[\s\S]*?-->/g, "")
            .replaceAll("{{org_name}}", effectiveOrgName)
            .replaceAll("{{company_name}}", effectiveOrgName)
            .replaceAll("{{company_logo}}", effectiveLogoUrl)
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
              <table align="center" border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width: 720px; background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 12px rgba(0, 0, 0, 0.05); margin: 0 auto;">
                <tr>
                  <td style="background: linear-gradient(135deg, #1e3a8a 0%, #2563eb 100%); padding: 32px 24px 28px; text-align: center;">
                    ${effectiveLogoUrl ? `<div style="background-color: #ffffff; display: inline-block; padding: 8px 20px; border-radius: 10px; box-shadow: 0 4px 8px rgba(0, 0, 0, 0.12); margin-bottom: 16px;">
                      <img src="${effectiveLogoUrl}" alt="${effectiveOrgName}" style="height: 38px; max-height: 38px; width: auto; max-width: 200px; display: block; object-fit: contain; margin: 0 auto;" />
                    </div>` : ""}
                    <h1 style="margin: 0; color: #ffffff; font-size: 22px; font-weight: 700; letter-spacing: -0.5px;">${effectiveOrgName}</h1>
                    ${effectiveTagline ? `<div style="font-size: 13px; font-weight: 500; color: #bfdbfe; margin-top: 6px;">${effectiveTagline}</div>` : ""}
                  </td>
                </tr>
                <tr>
                  <td style="padding: 28px 24px;">
                    ${r.name ? `<p style="font-size: 15px; color: #334155; margin: 0 0 16px 0;">Dear <strong>${r.name}</strong>,</p>` : ""}
                    <div style="font-size: 15px; color: #334155; line-height: 1.7;">
                      ${rawRendered.replace(/\n/g, "<br/>")}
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

        await supabase
          .from("campaign_recipients")
          .update({ status: "sent", provider_message_id: providerId, sent_at: new Date().toISOString() })
          .eq("id", r.id);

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
        // Small throttle to respect provider rate limits
        if (campaign.channel === "email") await new Promise((res) => setTimeout(res, 120));
      } catch (e) {
        const err = e instanceof Error ? e.message : String(e);
        await supabase
          .from("campaign_recipients")
          .update({ status: "failed", error: err, retry_count: (r.retry_count || 0) + 1 })
          .eq("id", r.id);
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

    if (jobId) {
      await supabase.from("campaign_jobs").update({ processed_count: sent + failed }).eq("id", jobId);
    }
  }

  // Recompute aggregate counts on campaign
  const [{ count: totalRecipients }, { count: sentRecipients }, { count: failedRecipients }, { count: pendingRecipients }] = await Promise.all([
    supabase.from("campaign_recipients").select("id", { count: "exact", head: true }).eq("campaign_id", campaignId),
    supabase.from("campaign_recipients").select("id", { count: "exact", head: true }).eq("campaign_id", campaignId).eq("status", "sent"),
    supabase.from("campaign_recipients").select("id", { count: "exact", head: true }).eq("campaign_id", campaignId).eq("status", "failed"),
    supabase.from("campaign_recipients").select("id", { count: "exact", head: true }).eq("campaign_id", campaignId).eq("status", "pending"),
  ]);

  const finalStatus = paused
    ? "paused"
    : limitReached
      ? "paused"
      : (pendingRecipients || 0) === 0
        ? "completed"
        : "failed";

  await supabase
    .from("campaigns")
    .update({
      status: finalStatus,
      sent_count: sentRecipients ?? sent,
      failed_count: failedRecipients ?? failed,
      total_count: totalRecipients ?? 0,
    })
    .eq("id", campaignId);

  if (jobId) {
    await supabase
      .from("campaign_jobs")
      .update({
        status: paused ? "paused" : limitReached ? "queued" : "completed",
        processed_count: sent + failed,
        last_error: limitReached ? `Daily email limit (${emailDailyLimit}) reached — queued for next window` : null,
        completed_at: paused || limitReached ? null : new Date().toISOString(),
        run_after: limitReached ? new Date(Date.now() + 60 * 60 * 1000).toISOString() : new Date().toISOString(),
      })
      .eq("id", jobId);
  }

  return { sent, failed, paused, limitReached, remaining: pendingRecipients || 0 };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const bodyJson = await req.json().catch(() => ({}));
    const { campaign_id, background = false, mode } = bodyJson;

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    // Cron mode: process due scheduled campaigns & queued jobs
    if (mode === "process_due") {
      const nowIso = new Date().toISOString();
      const { data: dueCampaigns } = await supabase
        .from("campaigns")
        .select("id, org_id")
        .eq("status", "scheduled")
        .lte("scheduled_at", nowIso)
        .limit(10);

      for (const c of dueCampaigns || []) {
        const { data: job } = await supabase
          .from("campaign_jobs")
          .insert({ org_id: c.org_id, campaign_id: c.id, status: "queued" })
          .select("id")
          .single();
        await processCampaignJob(supabase, c.id, job?.id || null);
      }

      const { data: queuedJobs } = await supabase
        .from("campaign_jobs")
        .select("id, campaign_id")
        .eq("status", "queued")
        .lte("run_after", nowIso)
        .limit(10);

      for (const j of queuedJobs || []) {
        await processCampaignJob(supabase, j.campaign_id, j.id);
      }

      return new Response(JSON.stringify({ processed_scheduled: dueCampaigns?.length || 0, processed_jobs: queuedJobs?.length || 0 }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!campaign_id) throw new Error("campaign_id required");

    const { data: camp } = await supabase.from("campaigns").select("org_id").eq("id", campaign_id).single();
    if (!camp) throw new Error("Campaign not found");

    const { data: job } = await supabase
      .from("campaign_jobs")
      .insert({ org_id: camp.org_id, campaign_id, status: "queued" })
      .select("id")
      .single();

    // Background mode: continue processing even if user closes browser!
    const runtime = (globalThis as any).EdgeRuntime;
    if (background && runtime && typeof runtime.waitUntil === "function") {
      runtime.waitUntil(processCampaignJob(supabase, campaign_id, job?.id || null));
      return new Response(JSON.stringify({ queued: true, job_id: job?.id || null, campaign_id }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const result = await processCampaignJob(supabase, campaign_id, job?.id || null);
    return new Response(JSON.stringify({ ...result, job_id: job?.id || null }), {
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
