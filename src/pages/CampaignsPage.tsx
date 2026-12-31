import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAppStore } from "@/store/app-store";
import { LockedFeature } from "@/components/subscription/LockedFeature";
import { UpgradeModal } from "@/components/subscription/UpgradeModal";
import { useSubscription } from "@/hooks/use-subscription";
import { hasModuleAccess } from "@/lib/subscription";
import {
  buildPromotionEmailHtml,
  parsePromotionTemplate,
  serializePromotionTemplate,
} from "@/lib/promotion-template";
import {
  CampaignPosterPicker,
  type BrandedPosterSelection,
  renderBrandedPosterBlob,
} from "@/components/marketing/CampaignPosterPicker";
import { InlineCreateTemplateDialog } from "@/components/marketing/InlineCreateTemplateDialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { ScrollArea } from "@/components/ui/scroll-area";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  FileText,
  Image as ImageIcon,
  Mail,
  MessageSquare,
  Plus,
  Send,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";

interface Prospect {
  name: string;
  phone: string;
  email: string;
}

interface RecipientItem {
  client_id: string | null;
  lead_id: string | null;
  name: string;
  to_address: string;
  vars: Record<string, string>;
  org_id: string;
}

const STATUS_COLOR: Record<string, string> = {
  draft: "bg-gray-100 text-gray-700",
  scheduled: "bg-blue-100 text-blue-700",
  sending: "bg-amber-100 text-amber-700",
  completed: "bg-green-100 text-green-700",
  failed: "bg-red-100 text-red-700",
};

const BLANK_TEMPLATE_ID = "__blank__";
const POSTER_TEMPLATE_ID = "__festival_poster__";

function replaceRecipientVars(
  raw: string,
  r: RecipientItem | null,
  fallbackName: string,
  orgName: string
): string {
  const vars = r?.vars || {};
  const effectiveName = (r?.name || vars.name || "").trim() || fallbackName.trim() || "there";
  const email = vars.email || (r?.to_address?.includes("@") ? r.to_address : "");
  const mobile = vars.mobile || vars.phone || (r?.to_address && !r.to_address.includes("@") ? r.to_address : "");
  let out = raw;
  out = out.replaceAll("{{name}}", effectiveName);
  out = out.replaceAll("{{email}}", email);
  out = out.replaceAll("{{mobile}}", mobile);
  out = out.replaceAll("{{phone}}", mobile);
  out = out.replaceAll("{{company}}", vars.company || "");
  out = out.replaceAll("{{city}}", vars.city || "");
  out = out.replaceAll("{{state}}", vars.state || "");
  out = out.replaceAll("{{dob}}", vars.dob || "");
  out = out.replaceAll("{{custom_field}}", vars.custom_field || "");
  out = out.replaceAll("{{org_name}}", orgName || "");
  out = out.replaceAll("{{company_name}}", orgName || "");
  for (const [k, v] of Object.entries(vars)) {
    if (k === "name") continue;
    out = out.replaceAll(`{{${k}}}`, String(v ?? ""));
  }
  return out;
}

export default function CampaignsPage() {
  const org = useAppStore((s) => s.organization);
  const { subscriptionPlan } = useSubscription();
  const plan = subscriptionPlan || org?.subscription_plan || "free";
  const isFreePlan = plan === "free";
  const [showUpgrade, setShowUpgrade] = useState(false);

  if (
    isFreePlan ||
    (!plan.toLowerCase().includes("suite") &&
      !hasModuleAccess(plan as any, "promotion") &&
      !plan.toLowerCase().includes("promotion") &&
      !plan.toLowerCase().includes("marketing") &&
      !plan.toLowerCase().includes("plan_6"))
  ) {
    return (
      <div className="flex-1 bg-slate-50 min-h-screen">
        <LockedFeature
          title="Promotions & Campaigns Locked"
          description="Marketing Campaigns and Promotional features require the Business Promotion or Business Suite plan."
          onUpgradeClick={() => setShowUpgrade(true)}
        />
        <UpgradeModal
          isOpen={showUpgrade}
          onClose={() => setShowUpgrade(false)}
          onSelectPlan={() => {
            window.location.href = "/settings";
          }}
        />
      </div>
    );
  }

  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [campaigns, setCampaigns] = useState<any[]>([]);
  const [templates, setTemplates] = useState<any[]>([]);
  const [clients, setClients] = useState<any[]>([]);
  const [leads, setLeads] = useState<any[]>([]);
  const [savedAudiences, setSavedAudiences] = useState<any[]>([]);
  const [promotionContacts, setPromotionContacts] = useState<any[]>([]);
  const [selectedClientIds, setSelectedClientIds] = useState<string[]>([]);
  const [selectedLeadIds, setSelectedLeadIds] = useState<string[]>([]);
  const [prospects, setProspects] = useState<Prospect[]>([]);
  const [prospectForm, setProspectForm] = useState<Prospect>({ name: "", phone: "", email: "" });

  // 4-step wizard state
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [form, setForm] = useState<any>({
    name: "",
    channel: "email",
    template_id: "",
    audience_type: "all_clients",
    saved_audience_id: "",
    delivery_mode: "send_now" as "send_now" | "schedule" | "draft",
    scheduled_at: "",
  });
  const [fallbackName, setFallbackName] = useState("there");
  const [previewIdx, setPreviewIdx] = useState(0);
  const [testEmail, setTestEmail] = useState(org?.email || "");
  const [sendingTest, setSendingTest] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [step2Mode, setStep2Mode] = useState<"templates" | "posters">("templates");
  const [posterSelection, setPosterSelection] = useState<BrandedPosterSelection | null>(null);
  const [uploadedPosterUrl, setUploadedPosterUrl] = useState<string>("");
  const [preparingPoster, setPreparingPoster] = useState(false);
  const [createTplOpen, setCreateTplOpen] = useState(false);

  const load = async () => {
    if (!org) return;
    const [c, t, cl, ld, aud, pc] = await Promise.all([
      supabase.from("campaigns").select("*, template:message_templates(name)").eq("org_id", org.id).order("created_at", { ascending: false }),
      supabase.from("message_templates").select("*").eq("org_id", org.id).order("created_at", { ascending: false }),
      supabase.from("clients").select("id,display_name,phone,email,company_name").eq("org_id", org.id),
      (supabase as any).from("leads").select("id,name,phone,email,company,city,state").eq("org_id", org.id),
      (supabase as any).from("promotion_audiences").select("*").eq("org_id", org.id).order("created_at", { ascending: false }),
      (supabase as any).from("promotion_contacts").select("*").eq("org_id", org.id),
    ]);
    setCampaigns(c.data || []);
    setTemplates(t.data || []);
    setClients(cl.data || []);
    setLeads(ld.data || []);
    setSavedAudiences(aud.data || []);
    setPromotionContacts(pc.data || []);
  };
  useEffect(() => {
    load();
  }, [org?.id]);

  useEffect(() => {
    if (org?.email && !testEmail) setTestEmail(org.email);
  }, [org?.email]);

  // Support /campaigns?audience=<id> from Contact List wizard Step 5
  useEffect(() => {
    const audId = searchParams.get("audience");
    if (audId) {
      setStep(1);
      setForm((prev: any) => ({ ...prev, audience_type: "saved_audience", saved_audience_id: audId }));
      setOpen(true);
      searchParams.delete("audience");
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams]);

  // Opt-out exclusion sets
  const optedOutEmails = useMemo(() => {
    const s = new Set<string>();
    promotionContacts.forEach((c: any) => {
      if ((c.consent_status === "unsubscribed" || c.consent_status === "opted_out") && c.email) {
        s.add(String(c.email).trim().toLowerCase());
      }
    });
    return s;
  }, [promotionContacts]);

  const optedOutPhones = useMemo(() => {
    const s = new Set<string>();
    promotionContacts.forEach((c: any) => {
      if ((c.consent_status === "unsubscribed" || c.consent_status === "opted_out") && c.phone) {
        const d = String(c.phone).replace(/\D/g, "");
        if (d) s.add(d);
      }
    });
    return s;
  }, [promotionContacts]);

  const isExcluded = (channel: string, addr: string) => {
    if (channel === "email") return optedOutEmails.has(addr.trim().toLowerCase());
    const d = addr.replace(/\D/g, "");
    if (!d) return false;
    return optedOutPhones.has(d) || (d.length >= 10 && optedOutPhones.has(`91${d.slice(-10)}`));
  };

  // Compute live eligible recipients for preview & count
  const eligibleRecipients = useMemo<RecipientItem[]>(() => {
    if (!org) return [];
    const ch = form.channel;
    const makeRec = (
      clientId: string | null,
      leadId: string | null,
      displayName: string,
      phone: string | null,
      email: string | null,
      extra: Record<string, string> = {}
    ): RecipientItem | null => {
      const addr = ch === "email" ? (email?.trim() || "") : (phone?.trim() || "");
      if (!addr || isExcluded(ch, addr)) return null;
      const safeName = (displayName || "").trim();
      return {
        client_id: clientId,
        lead_id: leadId,
        name: safeName,
        to_address: addr,
        vars: {
          name: safeName || fallbackName.trim() || "there",
          email: email?.trim() || "",
          mobile: phone?.trim() || "",
          ...extra,
        },
        org_id: org.id,
      };
    };

    let list: (RecipientItem | null)[] = [];
    if (form.audience_type === "all_clients") {
      list = clients.map((c: any) =>
        makeRec(c.id, null, c.display_name, c.phone, c.email, { company: c.company_name || "" })
      );
    } else if (form.audience_type === "all_leads") {
      list = leads.map((l: any) =>
        makeRec(null, l.id, l.name, l.phone, l.email, { company: l.company || "", city: l.city || "", state: l.state || "" })
      );
    } else if (form.audience_type === "saved_audience" && form.saved_audience_id) {
      list = promotionContacts
        .filter((c: any) => c.audience_id === form.saved_audience_id && c.consent_status === "subscribed")
        .map((c: any) =>
          makeRec(null, null, c.name || "", c.phone, c.email, {
            company: c.company || "",
            city: c.city || "",
            state: c.state || "",
            dob: c.dob || "",
            custom_field: c.custom_field || "",
          })
        );
    } else if (form.audience_type === "custom_clients") {
      list = clients
        .filter((c: any) => selectedClientIds.includes(c.id))
        .map((c: any) => makeRec(c.id, null, c.display_name, c.phone, c.email, { company: c.company_name || "" }));
    } else if (form.audience_type === "custom_leads") {
      list = leads
        .filter((l: any) => selectedLeadIds.includes(l.id))
        .map((l: any) =>
          makeRec(null, l.id, l.name, l.phone, l.email, { company: l.company || "", city: l.city || "", state: l.state || "" })
        );
    } else if (form.audience_type === "prospects") {
      list = prospects.map((p) => makeRec(null, null, p.name, p.phone, p.email));
    } else if (form.audience_type === "overdue") {
      // Async fetched on submit; show clients count hint
      list = clients.map((c: any) => makeRec(c.id, null, c.display_name, c.phone, c.email));
    }
    return list.filter(Boolean) as RecipientItem[];
  }, [org, form.channel, form.audience_type, form.saved_audience_id, clients, leads, promotionContacts, selectedClientIds, selectedLeadIds, prospects, fallbackName, optedOutEmails, optedOutPhones]);

  const buildAudienceForSubmit = async (): Promise<RecipientItem[]> => {
    if (form.audience_type !== "overdue") return eligibleRecipients;
    const { data: ovd } = await supabase
      .from("invoices")
      .select("client_id")
      .eq("org_id", org!.id)
      .gt("balance_due", 0)
      .lt("due_date", new Date().toISOString().split("T")[0]);
    const ids = new Set((ovd || []).map((i: any) => i.client_id));
    return clients
      .filter((c: any) => ids.has(c.id))
      .map((c: any) => {
        const addr = form.channel === "email" ? (c.email?.trim() || "") : (c.phone?.trim() || "");
        if (!addr || isExcluded(form.channel, addr)) return null;
        return {
          client_id: c.id,
          lead_id: null,
          name: (c.display_name || "").trim(),
          to_address: addr,
          vars: {
            name: (c.display_name || "").trim() || fallbackName.trim() || "there",
            email: c.email || "",
            mobile: c.phone || "",
            company: c.company_name || "",
          },
          org_id: org!.id,
        };
      })
      .filter(Boolean) as RecipientItem[];
  };

  const defaultContactLine = useMemo(() => {
    const addr = org?.address && typeof org.address === "object" ? (org.address as any) : {};
    return [org?.phone, org?.email, addr.city].filter(Boolean).join(" | ");
  }, [org]);

  const selectedTemplate = useMemo(() => {
    const orgBranding = {
      name: org?.name || "Your Company",
      logo_url: org?.logo_url || null,
      tagline: (org?.address as any)?.tagline || "",
      email: org?.email || null,
      phone: org?.phone || null,
    };
    if (form.template_id === POSTER_TEMPLATE_ID && posterSelection) {
      const imgUrl = uploadedPosterUrl || posterSelection.poster.url;
      const bodyHtml = posterSelection.greetingText
        .split(/\r?\n/)
        .map((l) => (l.trim() ? `<p style="margin:0 0 10px 0;">${l}</p>` : `<p style="margin:0 0 6px 0;">&nbsp;</p>`))
        .join("");
      const serialized = serializePromotionTemplate(
        {
          companyName: posterSelection.companyName,
          tagline: "",
          showHeader: false,
          showLogo: false,
          headerColor: "#1e3a8a",
          bgColor: posterSelection.bgColor || "#f1f5f9",
          imageUrl: imgUrl,
          imageAlt: `${posterSelection.poster.festival} Poster`,
          imagePlacement: "top",
          imageWidth: "100%",
          bodyHtml,
          footerText: posterSelection.contactLine ? `${posterSelection.companyName} • ${posterSelection.contactLine}` : posterSelection.companyName,
          isFullCustomHtml: false,
        },
        { ...orgBranding, name: posterSelection.companyName, tagline: "" },
        posterSelection.subject || `Happy ${posterSelection.poster.festival}!`
      );
      return {
        id: POSTER_TEMPLATE_ID,
        name: `${posterSelection.poster.festival} Poster`,
        channel: form.channel,
        subject: posterSelection.subject || `Happy ${posterSelection.poster.festival}!`,
        body:
          form.channel === "whatsapp"
            ? `${posterSelection.greetingText}\n<!--AASSAY_WA_MEDIA:${imgUrl}-->`
            : serialized,
      };
    }
    if (form.template_id === BLANK_TEMPLATE_ID) {
      return {
        id: BLANK_TEMPLATE_ID,
        name: "Blank Template",
        channel: form.channel,
        subject: form.name || "Announcement",
        body: `Hi {{name}},\n\nWishing you and everyone at {{company}} all the best!\n\nWarm Regards,\nTeam {{org_name}}`,
      };
    }
    return templates.find((t) => t.id === form.template_id) || null;
  }, [form.template_id, form.channel, form.name, templates, posterSelection, uploadedPosterUrl, org?.name, org?.logo_url, org?.email, org?.phone, org?.address]);

  const audienceLabel = useMemo(() => {
    if (form.audience_type === "saved_audience") {
      return savedAudiences.find((a) => a.id === form.saved_audience_id)?.name || "Saved Audience";
    }
    const labels: Record<string, string> = {
      all_clients: "All Clients",
      all_leads: "All Leads",
      overdue: "Clients with Overdue Invoices",
      custom_clients: `Custom Clients (${selectedClientIds.length})`,
      custom_leads: `Custom Leads (${selectedLeadIds.length})`,
      prospects: `Manual Prospects (${prospects.length})`,
    };
    return labels[form.audience_type] || form.audience_type;
  }, [form.audience_type, form.saved_audience_id, savedAudiences, selectedClientIds.length, selectedLeadIds.length, prospects.length]);

  const currentPreviewRecipient =
    eligibleRecipients[Math.min(previewIdx, Math.max(0, eligibleRecipients.length - 1))] || null;

  const personalizedPreviewHtml = useMemo(() => {
    if (!selectedTemplate) return "";
    const orgBranding = {
      name: org?.name || "Your Company",
      logo_url: org?.logo_url || null,
      tagline: (org?.address as any)?.tagline || "",
      email: org?.email || null,
      phone: org?.phone || null,
    };
    const parsed = parsePromotionTemplate(selectedTemplate.body || "", orgBranding);
    const rawHtml =
      parsed.config?.isFullCustomHtml
        ? parsed.html
        : buildPromotionEmailHtml(
            parsed.config,
            orgBranding,
            selectedTemplate.subject || form.name || "",
            "{{name}}"
          );
    const effectiveOrgName = (parsed.config?.companyName || org?.name || "Your Company").trim();
    return replaceRecipientVars(rawHtml, currentPreviewRecipient, fallbackName, effectiveOrgName);
  }, [selectedTemplate, currentPreviewRecipient, fallbackName, org, form.name]);

  const personalizedPreviewWhatsappMedia = useMemo(() => {
    if (!selectedTemplate || form.channel !== "whatsapp") return "";
    const body = selectedTemplate.body || "";
    const match = body.match(/<!--AASSAY_WA_MEDIA:([\s\S]*?)-->/);
    if (match?.[1]) return match[1].trim();
    const urlMatch = body.match(/(https?:\/\/[^\s]+\/portal-ads\/[^\s]+\.(?:png|jpe?g|webp|gif))$/i);
    return urlMatch?.[1]?.trim() || "";
  }, [selectedTemplate, form.channel]);

  const personalizedPreviewText = useMemo(() => {
    if (!selectedTemplate) return "";
    const orgBranding = {
      name: org?.name || "Your Company",
      logo_url: org?.logo_url || null,
      tagline: (org?.address as any)?.tagline || "",
    };
    const parsed = parsePromotionTemplate(selectedTemplate.body || "", orgBranding);
    const sourceText = (parsed.config?.bodyHtml || selectedTemplate.body || "")
      .replace(/<!--AASSAY_WA_MEDIA:[\s\S]*?-->/g, "")
      .replace(/(https?:\/\/[^\s]+\/portal-ads\/[^\s]+\.(?:png|jpe?g|webp|gif))$/i, "");
    const stripped = sourceText
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/p>/gi, "\n\n")
      .replace(/<[^>]+>/g, "")
      .replace(/&nbsp;/gi, " ")
      .trim();
    return replaceRecipientVars(stripped, currentPreviewRecipient, fallbackName, parsed.config?.companyName || org?.name || "Your Company");
  }, [selectedTemplate, currentPreviewRecipient, fallbackName, org?.name, org?.logo_url, org?.address]);

  const handleSendTestEmail = async () => {
    if (!org?.id) return;
    const recipientEmail = (org.email || "").trim();
    if (!recipientEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) {
      return toast.error("Please configure a valid organization email in Settings first.");
    }
    if (!selectedTemplate) return toast.error("Select a template first");
    setSendingTest(true);
    try {
      const parsed = parsePromotionTemplate(selectedTemplate.body || "", {
        name: org.name || "Your Company",
        logo_url: org.logo_url || null,
        tagline: (org.address as any)?.tagline || "",
      });
      const effectiveOrgName = (parsed.config?.companyName || org.name || "Your Company").trim();
      const { data, error } = await supabase.functions.invoke("send-email-dispatcher", {
        body: {
          orgId: org.id,
          to: recipientEmail,
          subject: `[TEST] ${selectedTemplate.subject || form.name || selectedTemplate.name}`,
          html: personalizedPreviewHtml,
          text: personalizedPreviewText,
          fromName: effectiveOrgName,
        },
      });
      if (error || data?.error) throw new Error(error?.message || data?.error || "Failed to send test email");
      toast.success("Test email sent to your Settings email address");
    } catch (e: any) {
      toast.error(e?.message || "Failed to send test email");
    } finally {
      setSendingTest(false);
    }
  };

  const resetWizard = () => {
    setStep(1);
    setForm({
      name: "",
      channel: "email",
      template_id: "",
      audience_type: "all_clients",
      saved_audience_id: "",
      delivery_mode: "send_now",
      scheduled_at: "",
    });
    setFallbackName("there");
    setPreviewIdx(0);
    setSelectedClientIds([]);
    setSelectedLeadIds([]);
    setProspects([]);
    setProspectForm({ name: "", phone: "", email: "" });
    setStep2Mode("templates");
    setPosterSelection(null);
    setUploadedPosterUrl("");
  };

  const handleSubmitCampaign = async () => {
    if (!org?.id) return;
    if (!form.name.trim()) return toast.error("Campaign name required");
    if (!form.template_id) return toast.error("Select a template");
    if (form.delivery_mode === "schedule" && !form.scheduled_at) {
      return toast.error("Pick a date & time to schedule this campaign");
    }

    setSubmitting(true);
    try {
      const audience = await buildAudienceForSubmit();
      if (audience.length === 0) {
        toast.error(`No eligible recipients with valid ${form.channel === "email" ? "email" : "mobile"} found.`);
        setSubmitting(false);
        return;
      }

      const dbStatus = form.delivery_mode === "schedule" ? "scheduled" : "draft";
      let templateIdForDb: string | null = form.template_id === BLANK_TEMPLATE_ID ? null : form.template_id;

      // Save festival poster as a reusable message_template so send-campaign sends the exact branded poster!
      if (form.template_id === POSTER_TEMPLATE_ID && selectedTemplate) {
        const { data: savedTpl, error: tplErr } = await supabase
          .from("message_templates")
          .insert({
            org_id: org.id,
            name: `${form.name.trim()} — ${selectedTemplate.name}`,
            channel: form.channel,
            category: "festival",
            subject: selectedTemplate.subject || form.name.trim(),
            body: selectedTemplate.body,
          })
          .select("id")
          .single();
        if (tplErr) throw tplErr;
        templateIdForDb = savedTpl?.id || null;
      }

      const { data: campaign, error } = await supabase
        .from("campaigns")
        .insert({
          org_id: org.id,
          name: form.name.trim(),
          channel: form.channel,
          template_id: templateIdForDb,
          audience_type:
            form.audience_type === "overdue"
              ? "overdue"
              : form.audience_type.includes("custom") || form.audience_type === "prospects"
                ? "manual"
                : "all",
          status: dbStatus,
          scheduled_at: form.delivery_mode === "schedule" ? new Date(form.scheduled_at).toISOString() : null,
          total_count: audience.length,
        })
        .select()
        .single();
      if (error || !campaign) throw error || new Error("Failed to create campaign");

      const recipients = audience.map((r) => ({ ...r, campaign_id: campaign.id }));
      for (let i = 0; i < recipients.length; i += 250) {
        const { error: recError } = await (supabase as any).from("campaign_recipients").insert(recipients.slice(i, i + 250));
        if (recError) {
          await supabase.from("campaigns").delete().eq("id", campaign.id);
          throw recError;
        }
      }

      if (form.delivery_mode === "send_now") {
        const useBackground = form.channel === "whatsapp" ? audience.length > 1 : audience.length > 20;
        const t = toast.loading(useBackground ? "Queueing campaign in background..." : "Sending campaign...");
        const { data, error: sendErr } = await supabase.functions.invoke("send-campaign", {
          body: { campaign_id: campaign.id, background: useBackground },
        });
        toast.dismiss(t);
        if (sendErr) {
          toast.error("Campaign saved, but send failed: " + sendErr.message);
        } else if (data?.queued) {
          toast.success(`Campaign queued in background (${audience.length} recipients) — you can safely close the browser!`);
        } else if (data?.limitReached) {
          toast.warning(`Daily email limit reached. Sent: ${data?.sent || 0}, remaining ${data?.remaining || 0} queued for next window.`);
        } else {
          toast.success(`Sent: ${data?.sent || 0}${data?.failed ? `, Failed: ${data.failed}` : ""}`);
        }
      } else if (form.delivery_mode === "schedule") {
        toast.success(`Campaign scheduled for ${format(new Date(form.scheduled_at), "dd MMM yyyy, hh:mm a")}`);
      } else {
        toast.success(`Campaign saved as draft (${audience.length} recipients)`);
      }

      setOpen(false);
      resetWizard();
      load();
    } catch (e: any) {
      toast.error(e?.message || "Failed to create campaign");
    } finally {
      setSubmitting(false);
    }
  };

  const sendNow = async (id: string) => {
    if (!confirm("Send this campaign now to all pending recipients?")) return;
    const target = campaigns.find((c) => c.id === id);
    const useBackground = target?.channel === "whatsapp" ? Number(target?.total_count || 0) > 1 : Number(target?.total_count || 0) > 20;
    const t = toast.loading(useBackground ? "Queueing campaign in background..." : "Sending...");
    try {
      const { data, error } = await supabase.functions.invoke("send-campaign", {
        body: { campaign_id: id, background: useBackground },
      });
      toast.dismiss(t);
      if (error) {
        toast.error(error.message || "Failed to send");
      } else if (data?.queued) {
        toast.success("Campaign queued in background — you can safely close the browser!");
      } else if (data?.sent > 0) {
        toast.success(`Sent: ${data?.sent} message${data?.sent === 1 ? "" : "s"}${data?.failed ? `, Failed: ${data?.failed}` : ""}`);
      } else if (data?.failed > 0) {
        toast.error(`Failed to send: ${data?.failed} messages failed`);
      } else {
        toast.warning("No pending recipients found to send.");
      }
    } catch (e: any) {
      toast.dismiss(t);
      toast.error(e.message || "Failed to send campaign");
    }
    load();
  };

  const remove = async (id: string) => {
    if (!confirm("Delete campaign?")) return;
    await supabase.from("campaigns").delete().eq("id", id);
    load();
  };

  const channelTpls = templates.filter((t) => t.channel === form.channel);
  const displayTpls = channelTpls.length > 0 ? channelTpls : templates;

  const STEP_LABELS = ["Campaign Details", "Select Template", "Personalized Preview", "Review & Send"];

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3">
        <div>
          <h1 className="text-2xl font-bold">Marketing Campaigns</h1>
          <p className="text-sm text-muted-foreground">Bulk promotional broadcasts via Email and WhatsApp to your audiences.</p>
        </div>
        <Button onClick={() => { resetWizard(); setOpen(true); }}>
          <Plus className="h-4 w-4 mr-2" />
          New Campaign
        </Button>
      </div>

      <Card>
        <CardHeader><CardTitle>All Campaigns</CardTitle></CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Channel</TableHead>
                <TableHead>Template</TableHead>
                <TableHead>Audience</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Sent / Total</TableHead>
                <TableHead>Created</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {campaigns.map((c) => (
                <TableRow key={c.id} className="cursor-pointer" onClick={() => navigate(`/campaigns/${c.id}`)}>
                  <TableCell className="font-medium">{c.name}</TableCell>
                  <TableCell className="uppercase text-xs">{c.channel}</TableCell>
                  <TableCell>{c.template?.name || "Blank Template"}</TableCell>
                  <TableCell className="capitalize text-xs">{c.audience_type}</TableCell>
                  <TableCell><Badge className={STATUS_COLOR[c.status] || ""}>{c.status}</Badge></TableCell>
                  <TableCell>{c.sent_count} / {c.total_count}{c.failed_count > 0 && <span className="text-red-500 ml-1">({c.failed_count} fail)</span>}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{format(new Date(c.created_at), "dd MMM yyyy")}</TableCell>
                  <TableCell className="text-right space-x-1" onClick={(e) => e.stopPropagation()}>
                    {(c.status === "draft" || c.status === "scheduled" || c.failed_count > 0) && (
                      <Button size="sm" onClick={() => sendNow(c.id)}><Send className="h-3 w-3 mr-1" />Send</Button>
                    )}
                    <Button size="sm" variant="ghost" onClick={() => remove(c.id)}><Trash2 className="h-3 w-3" /></Button>
                  </TableCell>
                </TableRow>
              ))}
              {campaigns.length === 0 && (
                <TableRow><TableCell colSpan={8} className="text-center text-muted-foreground py-8">No campaigns yet. Click "New Campaign" to start.</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* 4-STEP CREATE CAMPAIGN WIZARD */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between">
              <span>Create Campaign</span>
              <span className="text-xs font-normal text-muted-foreground">Step {step} of 4</span>
            </DialogTitle>
            <div className="flex items-center gap-1.5 pt-2">
              {STEP_LABELS.map((lbl, idx) => {
                const n = idx + 1;
                return (
                  <div key={lbl} className="flex-1">
                    <div className={`h-1.5 rounded-full ${step > n ? "bg-emerald-500" : step === n ? "bg-primary" : "bg-muted"}`} />
                    <div className={`text-[10px] mt-1 truncate ${step === n ? "font-semibold text-primary" : "text-muted-foreground"}`}>{n}. {lbl}</div>
                  </div>
                );
              })}
            </div>
          </DialogHeader>

          {/* STEP 1 — CAMPAIGN DETAILS */}
          {step === 1 && (
            <div className="space-y-4 py-2">
              <div className="space-y-1.5">
                <Label>Campaign Name *</Label>
                <Input
                  placeholder="New Year Wishes 2027"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </div>

              <div className="space-y-1.5">
                <Label>Campaign Type</Label>
                <div className="grid grid-cols-2 gap-3">
                  {[
                    { value: "email", label: "Email", icon: Mail, desc: "Branded HTML newsletters & wishes" },
                    { value: "whatsapp", label: "WhatsApp", icon: MessageSquare, desc: "Direct WhatsApp broadcasts" },
                  ].map((ch) => (
                    <button
                      type="button"
                      key={ch.value}
                      onClick={() => setForm({ ...form, channel: ch.value, template_id: "" })}
                      className={`flex items-center gap-3 p-3.5 rounded-lg border text-left transition-colors ${
                        form.channel === ch.value ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-muted/40"
                      }`}
                    >
                      <ch.icon className={`h-5 w-5 ${form.channel === ch.value ? "text-primary" : "text-muted-foreground"}`} />
                      <div>
                        <div className="text-sm font-semibold">{ch.label}</div>
                        <div className="text-[11px] text-muted-foreground">{ch.desc}</div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label>Select Audience</Label>
                  <Button type="button" variant="link" size="sm" className="h-auto p-0 text-xs" onClick={() => { setOpen(false); navigate("/marketing/contacts"); }}>
                    Manage Audiences →
                  </Button>
                </div>
                <Select value={form.audience_type} onValueChange={(v) => setForm({ ...form, audience_type: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="saved_audience">Saved Audience ({savedAudiences.length})</SelectItem>
                    <SelectItem value="all_clients">All Clients ({clients.length})</SelectItem>
                    <SelectItem value="all_leads">All Leads ({leads.length})</SelectItem>
                    <SelectItem value="overdue">Clients with Overdue Invoices</SelectItem>
                    <SelectItem value="custom_clients">Custom Clients ({selectedClientIds.length} selected)</SelectItem>
                    <SelectItem value="custom_leads">Custom Leads ({selectedLeadIds.length} selected)</SelectItem>
                    <SelectItem value="prospects">Manual Prospects ({prospects.length} added)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {form.audience_type === "saved_audience" && (
                <div className="space-y-1.5 border rounded-md p-3 bg-muted/20">
                  <Label className="text-xs font-semibold">Choose Saved Audience</Label>
                  <Select value={form.saved_audience_id || ""} onValueChange={(v) => setForm({ ...form, saved_audience_id: v })}>
                    <SelectTrigger><SelectValue placeholder="Choose an audience..." /></SelectTrigger>
                    <SelectContent>
                      {savedAudiences.map((a: any) => (
                        <SelectItem key={a.id} value={a.id}>{a.name} ({a.valid_count} contacts)</SelectItem>
                      ))}
                      {savedAudiences.length === 0 && <SelectItem value="_none" disabled>No saved audiences yet</SelectItem>}
                    </SelectContent>
                  </Select>
                </div>
              )}

              {form.audience_type === "custom_clients" && (
                <div className="space-y-2 border rounded-md p-3 bg-muted/20">
                  <div className="flex items-center justify-between pb-1 border-b">
                    <Label className="text-xs font-semibold">Select Clients</Label>
                    <Button variant="ghost" size="sm" className="h-6 text-xs" onClick={() => setSelectedClientIds(selectedClientIds.length === clients.length ? [] : clients.map((c) => c.id))}>
                      {selectedClientIds.length === clients.length ? "Deselect All" : "Select All"}
                    </Button>
                  </div>
                  <ScrollArea className="h-32">
                    <div className="space-y-1.5 pt-1">
                      {clients.map((c) => (
                        <div key={c.id} className="flex items-center space-x-2">
                          <Checkbox id={`cl-${c.id}`} checked={selectedClientIds.includes(c.id)} onCheckedChange={(chk) => setSelectedClientIds(chk ? [...selectedClientIds, c.id] : selectedClientIds.filter((i) => i !== c.id))} />
                          <label htmlFor={`cl-${c.id}`} className="text-xs cursor-pointer">{c.display_name} <span className="text-muted-foreground">({c.email || c.phone || "No contact"})</span></label>
                        </div>
                      ))}
                    </div>
                  </ScrollArea>
                </div>
              )}

              {form.audience_type === "custom_leads" && (
                <div className="space-y-2 border rounded-md p-3 bg-muted/20">
                  <div className="flex items-center justify-between pb-1 border-b">
                    <Label className="text-xs font-semibold">Select Leads</Label>
                    <Button variant="ghost" size="sm" className="h-6 text-xs" onClick={() => setSelectedLeadIds(selectedLeadIds.length === leads.length ? [] : leads.map((l: any) => l.id))}>
                      {selectedLeadIds.length === leads.length ? "Deselect All" : "Select All"}
                    </Button>
                  </div>
                  <ScrollArea className="h-32">
                    <div className="space-y-1.5 pt-1">
                      {leads.map((l: any) => (
                        <div key={l.id} className="flex items-center space-x-2">
                          <Checkbox id={`ld-${l.id}`} checked={selectedLeadIds.includes(l.id)} onCheckedChange={(chk) => setSelectedLeadIds(chk ? [...selectedLeadIds, l.id] : selectedLeadIds.filter((i) => i !== l.id))} />
                          <label htmlFor={`ld-${l.id}`} className="text-xs cursor-pointer">{l.name} {l.company ? `(${l.company})` : ""}</label>
                        </div>
                      ))}
                    </div>
                  </ScrollArea>
                </div>
              )}

              {form.audience_type === "prospects" && (
                <div className="space-y-2 border rounded-md p-3 bg-muted/20">
                  <div className="flex gap-2">
                    <Input placeholder="Name" value={prospectForm.name} onChange={(e) => setProspectForm({ ...prospectForm, name: e.target.value })} className="h-8 text-xs" />
                    <Input placeholder="Phone" value={prospectForm.phone} onChange={(e) => setProspectForm({ ...prospectForm, phone: e.target.value.replace(/\D/g, "") })} className="h-8 text-xs" />
                    <Input placeholder="Email" value={prospectForm.email} onChange={(e) => setProspectForm({ ...prospectForm, email: e.target.value })} className="h-8 text-xs" />
                    <Button size="sm" className="h-8" onClick={() => { if (!prospectForm.name || (!prospectForm.phone && !prospectForm.email)) return toast.error("Name & contact required"); setProspects([...prospects, { ...prospectForm }]); setProspectForm({ name: "", phone: "", email: "" }); }}>
                      <UserPlus className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                  {prospects.length > 0 && (
                    <div className="space-y-1 max-h-28 overflow-y-auto text-xs">
                      {prospects.map((p, i) => (
                        <div key={i} className="flex justify-between items-center py-0.5 border-b last:border-0">
                          <span>{p.name} • {p.email || p.phone}</span>
                          <Button variant="ghost" size="icon" className="h-5 w-5" onClick={() => setProspects(prospects.filter((_, j) => j !== i))}><X className="h-3 w-3" /></Button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2.5">
                <span className="text-xs font-medium text-emerald-900 flex items-center gap-1.5">
                  <Users className="h-4 w-4 text-emerald-600" />
                  Eligible Recipients ({form.channel === "email" ? "valid email" : "valid mobile"}, unsubscribed excluded)
                </span>
                <Badge className="bg-emerald-600 text-white">{eligibleRecipients.length.toLocaleString()}</Badge>
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
                <Button
                  onClick={() => {
                    if (!form.name.trim()) return toast.error("Campaign Name is required");
                    if (form.audience_type === "saved_audience" && !form.saved_audience_id) return toast.error("Select a saved audience");
                    if (eligibleRecipients.length === 0) return toast.error(`No eligible recipients with valid ${form.channel === "email" ? "email" : "mobile"}`);
                    setStep(2);
                  }}
                >
                  Next <ArrowRight className="h-4 w-4 ml-1.5" />
                </Button>
              </DialogFooter>
            </div>
          )}

          {/* STEP 2 — SELECT TEMPLATE OR INLINE FESTIVAL POSTER */}
          {step === 2 && (
            <div className="space-y-4 py-2">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <p className="text-xs text-muted-foreground">
                  {step2Mode === "posters"
                    ? "Pick a festival poster, add your logo & company name, and customize the greeting right here."
                    : "Choose an existing template, pick a festival poster, or create a new template."}
                </p>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant={step2Mode === "posters" ? "default" : "outline"}
                    size="sm"
                    onClick={() => setStep2Mode(step2Mode === "posters" ? "templates" : "posters")}
                  >
                    <ImageIcon className="h-3.5 w-3.5 mr-1.5" />
                    {step2Mode === "posters" ? "Back to Templates" : "Festival Posters"}
                  </Button>
                  <Button type="button" variant="outline" size="sm" onClick={() => setCreateTplOpen(true)}>
                    <Plus className="h-3.5 w-3.5 mr-1.5" /> Create New
                  </Button>
                </div>
              </div>

              {step2Mode === "posters" ? (
                <CampaignPosterPicker
                  orgName={org?.name || "Your Company"}
                  orgLogoUrl={org?.logo_url || null}
                  defaultContactLine={defaultContactLine}
                  channel={form.channel}
                  value={posterSelection}
                  onChange={(next) => {
                    setPosterSelection(next);
                    setForm((prev: any) => ({ ...prev, template_id: POSTER_TEMPLATE_ID }));
                    setUploadedPosterUrl("");
                  }}
                />
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-80 overflow-y-auto pr-1">
                  {displayTpls.map((t) => (
                    <button
                      type="button"
                      key={t.id}
                      onClick={() => setForm({ ...form, template_id: t.id })}
                      className={`p-3.5 rounded-lg border text-left transition-all flex flex-col gap-1.5 ${
                        form.template_id === t.id ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-muted/40"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <FileText className={`h-4 w-4 ${form.template_id === t.id ? "text-primary" : "text-muted-foreground"}`} />
                        <Badge variant="outline" className="text-[10px] uppercase">{t.channel}</Badge>
                      </div>
                      <div className="text-sm font-semibold line-clamp-1">{t.name}</div>
                      <div className="text-[11px] text-muted-foreground line-clamp-1">{t.subject || t.category || "Template"}</div>
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, template_id: BLANK_TEMPLATE_ID })}
                    className={`p-3.5 rounded-lg border border-dashed text-left transition-all flex flex-col justify-center items-center gap-1 min-h-[92px] ${
                      form.template_id === BLANK_TEMPLATE_ID ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-muted/40"
                    }`}
                  >
                    <Plus className="h-5 w-5 text-primary" />
                    <div className="text-sm font-medium">Blank Template</div>
                  </button>
                </div>
              )}

              <DialogFooter>
                <Button variant="outline" onClick={() => setStep(1)}><ArrowLeft className="h-4 w-4 mr-1.5" /> Back</Button>
                <Button
                  disabled={preparingPoster}
                  onClick={async () => {
                    if (step2Mode === "posters") {
                      if (!posterSelection) return toast.error("Please select a festival poster");
                      setPreparingPoster(true);
                      const t = toast.loading("Generating branded poster with logo & company name...");
                      try {
                        const blob = await renderBrandedPosterBlob(posterSelection, org?.logo_url || null);
                        const path = `campaign-posters/${org?.id || "general"}/${Date.now()}.png`;
                        const { error: upErr } = await supabase.storage
                          .from("portal-ads")
                          .upload(path, blob, { contentType: "image/png", upsert: true });
                        if (!upErr) {
                          const { data: pub } = supabase.storage.from("portal-ads").getPublicUrl(path);
                          if (pub?.publicUrl) setUploadedPosterUrl(pub.publicUrl);
                        } else {
                          toast.warning("Poster upload fallback used (preview still shows your poster)");
                        }
                        setForm((prev: any) => ({ ...prev, template_id: POSTER_TEMPLATE_ID }));
                        toast.dismiss(t);
                        setPreviewIdx(0);
                        setStep(3);
                      } catch (err: any) {
                        toast.dismiss(t);
                        toast.error(err?.message || "Failed to generate branded poster");
                      } finally {
                        setPreparingPoster(false);
                      }
                      return;
                    }
                    if (!form.template_id) return toast.error("Please select a template");
                    setPreviewIdx(0);
                    setStep(3);
                  }}
                >
                  {preparingPoster ? "Preparing Poster..." : <>Next <ArrowRight className="h-4 w-4 ml-1.5" /></>}
                </Button>
              </DialogFooter>
            </div>
          )}

          {/* STEP 3 — PERSONALIZED PREVIEW */}
          {step === 3 && (
            <div className="space-y-4 py-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-muted/30 p-3 rounded-lg border">
                <div className="flex items-center gap-2">
                  <Button type="button" variant="outline" size="sm" disabled={previewIdx <= 0} onClick={() => setPreviewIdx((p) => Math.max(0, p - 1))}>
                    <ArrowLeft className="h-3.5 w-3.5 mr-1" /> Previous Recipient
                  </Button>
                  <span className="text-xs font-medium px-2">
                    Recipient {eligibleRecipients.length > 0 ? previewIdx + 1 : 0} of {eligibleRecipients.length}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={previewIdx >= eligibleRecipients.length - 1}
                    onClick={() => setPreviewIdx((p) => Math.min(eligibleRecipients.length - 1, p + 1))}
                  >
                    Next Recipient <ArrowRight className="h-3.5 w-3.5 ml-1" />
                  </Button>
                </div>
                <div className="flex items-center gap-2">
                  <Label className="text-xs whitespace-nowrap">If Name Missing:</Label>
                  <Input
                    value={fallbackName}
                    onChange={(e) => setFallbackName(e.target.value)}
                    placeholder="there"
                    className="h-8 w-28 text-xs"
                  />
                </div>
              </div>

              {currentPreviewRecipient && (
                <div className="text-xs text-muted-foreground flex flex-wrap gap-2">
                  <Badge variant="secondary">{currentPreviewRecipient.name || `(Fallback: ${fallbackName})`}</Badge>
                  <Badge variant="outline">{currentPreviewRecipient.to_address}</Badge>
                  {currentPreviewRecipient.vars.company && <Badge variant="outline">{currentPreviewRecipient.vars.company}</Badge>}
                  {currentPreviewRecipient.vars.city && <Badge variant="outline">{currentPreviewRecipient.vars.city}</Badge>}
                </div>
              )}

              {form.channel === "email" ? (
                <div className="border rounded-lg overflow-hidden bg-white">
                  <iframe
                    title="Personalized Campaign Preview"
                    srcDoc={personalizedPreviewHtml}
                    sandbox=""
                    className="w-full h-[380px] border-0"
                  />
                </div>
              ) : (
                <div className="border rounded-xl p-4 bg-[#efeae2]">
                  <div className="bg-white rounded-lg overflow-hidden shadow-sm max-w-sm">
                    {personalizedPreviewWhatsappMedia && (
                      <img
                        src={personalizedPreviewWhatsappMedia}
                        alt="WhatsApp Poster"
                        className="w-full h-auto block object-cover"
                      />
                    )}
                    <div className="p-3.5 text-sm whitespace-pre-wrap leading-relaxed">
                      {personalizedPreviewText}
                    </div>
                  </div>
                </div>
              )}

              <DialogFooter>
                <Button variant="outline" onClick={() => setStep(2)}><ArrowLeft className="h-4 w-4 mr-1.5" /> Back</Button>
                <Button onClick={() => setStep(4)}>Next <ArrowRight className="h-4 w-4 ml-1.5" /></Button>
              </DialogFooter>
            </div>
          )}

          {/* STEP 4 — REVIEW & SEND */}
          {step === 4 && (
            <div className="space-y-4 py-2">
              <Card className="bg-muted/20">
                <CardHeader className="py-3 px-4 border-b"><CardTitle className="text-sm">Review Campaign</CardTitle></CardHeader>
                <CardContent className="px-4 py-3 space-y-2 text-sm">
                  <div className="flex justify-between"><span className="text-muted-foreground">Campaign:</span><span className="font-semibold">{form.name}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Channel:</span><span className="font-semibold capitalize">{form.channel}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Audience:</span><span className="font-semibold">{audienceLabel}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Recipients:</span><span className="font-semibold text-emerald-600">{eligibleRecipients.length.toLocaleString()}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Template:</span><span className="font-semibold">{selectedTemplate?.name || "—"}</span></div>
                </CardContent>
              </Card>

              <div className="space-y-2">
                <Label className="text-sm font-semibold">Delivery Options</Label>
                <RadioGroup
                  value={form.delivery_mode}
                  onValueChange={(v) => setForm({ ...form, delivery_mode: v })}
                  className="grid grid-cols-1 sm:grid-cols-3 gap-2.5"
                >
                  {[
                    { value: "send_now", label: "Send Now", icon: Send },
                    { value: "schedule", label: "Schedule Campaign", icon: CalendarClock },
                    { value: "draft", label: "Save as Draft", icon: CheckCircle2 },
                  ].map((d) => (
                    <label
                      key={d.value}
                      className={`flex items-center gap-2.5 p-3 rounded-lg border cursor-pointer ${
                        form.delivery_mode === d.value ? "border-primary bg-primary/5" : "hover:bg-muted/40"
                      }`}
                    >
                      <RadioGroupItem value={d.value} />
                      <d.icon className="h-4 w-4 text-primary" />
                      <span className="text-sm font-medium">{d.label}</span>
                    </label>
                  ))}
                </RadioGroup>
                {form.delivery_mode === "schedule" && (
                  <div className="pt-1">
                    <Label className="text-xs">Schedule Date & Time</Label>
                    <Input
                      type="datetime-local"
                      value={form.scheduled_at}
                      onChange={(e) => setForm({ ...form, scheduled_at: e.target.value })}
                      className="mt-1 max-w-xs"
                    />
                  </div>
                )}
              </div>

              {form.channel === "email" && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border rounded-lg p-3 bg-muted/20">
                  <span className="text-xs text-muted-foreground">
                    Test email will be sent to your organization email configured in Settings.
                  </span>
                  <Button type="button" variant="outline" size="sm" onClick={handleSendTestEmail} disabled={sendingTest}>
                    <Mail className="h-4 w-4 mr-1.5" />
                    {sendingTest ? "Sending..." : "Send Test Email"}
                  </Button>
                </div>
              )}

              <DialogFooter>
                <Button variant="outline" onClick={() => setStep(3)}><ArrowLeft className="h-4 w-4 mr-1.5" /> Back</Button>
                <Button onClick={handleSubmitCampaign} disabled={submitting}>
                  {submitting
                    ? "Processing..."
                    : form.delivery_mode === "send_now"
                      ? "Send Campaign"
                      : form.delivery_mode === "schedule"
                        ? "Schedule Campaign"
                        : "Save as Draft"}
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {org?.id && (
        <InlineCreateTemplateDialog
          open={createTplOpen}
          onOpenChange={setCreateTplOpen}
          channel={form.channel === "whatsapp" ? "whatsapp" : "email"}
          orgId={org.id}
          orgBranding={{
            name: org.name || "Your Company",
            logo_url: org.logo_url || null,
            tagline: (org.address as any)?.tagline || "",
            email: org.email || null,
            phone: org.phone || null,
          }}
          onCreated={(created) => {
            setTemplates((prev) => [created, ...prev]);
            setStep2Mode("templates");
            setForm((prev: any) => ({ ...prev, template_id: created.id }));
          }}
        />
      )}
    </div>
  );
}
