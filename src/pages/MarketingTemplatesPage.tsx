import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAppStore } from "@/store/app-store";
import { LockedFeature } from "@/components/subscription/LockedFeature";
import { UpgradeModal } from "@/components/subscription/UpgradeModal";
import { useSubscription } from "@/hooks/use-subscription";
import { hasModuleAccess } from "@/lib/subscription";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Plus, Trash2, Pencil, Eye, Upload, Image as ImageIcon, Monitor, Smartphone, Code2, LayoutTemplate, X, Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  PromotionTemplateConfig,
  ImagePlacement,
  ImageWidth,
  buildPromotionEmailHtml,
  getDefaultPromotionConfig,
  parsePromotionTemplate,
  serializePromotionTemplate,
  stripPromotionMetaComment,
} from "@/lib/promotion-template";
import { FestivalCardPosterBrowser, renderBrandedPosterBlob } from "@/components/marketing/CampaignPosterPicker";

type Template = {
  id: string;
  name: string;
  channel: "sms" | "email" | "whatsapp";
  category: string;
  subject: string | null;
  body: string;
  wa_template_name: string | null;
  wa_language: string | null;
  wa_approved: boolean;
};

const EMPTY_TEMPLATE: Partial<Template> = {
  name: "",
  channel: "email",
  category: "marketing",
  subject: "",
  body: "",
  wa_template_name: "",
  wa_language: "en",
};

const PLACEMENT_OPTIONS: { value: ImagePlacement; label: string; desc: string }[] = [
  { value: "top", label: "Top Hero Banner", desc: "Full banner at very top above the header" },
  { value: "after_header", label: "After Header / Top of Body", desc: "Right below company logo & title" },
  { value: "middle", label: "Middle of Body", desc: "Automatically placed between paragraphs" },
  { value: "bottom", label: "Bottom of Body", desc: "Above the footer" },
  { value: "placeholder", label: "Custom ({{image}})", desc: "Place {{image}} anywhere in your HTML body" },
];

export default function MarketingTemplatesPage() {
  const org = useAppStore((s) => s.organization);
  const { subscriptionPlan } = useSubscription();
  const plan = subscriptionPlan || org?.subscription_plan || "free";
  const isFreePlan = plan === "free";
  const [showUpgrade, setShowUpgrade] = useState(false);

  const [items, setItems] = useState<Template[]>([]);
  const [open, setOpen] = useState(false);
  const [previewItem, setPreviewItem] = useState<Template | null>(null);
  const [previewDevice, setPreviewDevice] = useState<"desktop" | "mobile">("desktop");
  const [form, setForm] = useState<Partial<Template>>(EMPTY_TEMPLATE);
  const [emailCfg, setEmailCfg] = useState<PromotionTemplateConfig>(() => getDefaultPromotionConfig(org));
  const [waImageUrl, setWaImageUrl] = useState("");
  const [waCustomLogoUrl, setWaCustomLogoUrl] = useState("");
  const [waShowLogo, setWaShowLogo] = useState(true);
  const [waShowCompanyName, setWaShowCompanyName] = useState(true);
  const [waShowContactDetails, setWaShowContactDetails] = useState(true);
  const [waCompanyName, setWaCompanyName] = useState("");
  const [waContactLine, setWaContactLine] = useState("");
  const [showWaPosters, setShowWaPosters] = useState(false);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const waFileInputRef = useRef<HTMLInputElement>(null);
  const waLogoInputRef = useRef<HTMLInputElement>(null);

  const orgBranding = useMemo(() => {
    const addr = (org as any)?.address;
    const tagline =
      (typeof (org as any)?.tagline === "string" && (org as any).tagline.trim()) ||
      (addr && typeof addr === "object" && typeof addr.tagline === "string" ? addr.tagline.trim() : "") ||
      "";
    return {
      name: org?.name || "Your Company",
      logo_url: (org as any)?.logo_url || "",
      tagline,
      email: (org as any)?.email || "",
      phone: (org as any)?.phone || "",
    };
  }, [org]);

  const load = async () => {
    if (!org) return;
    const { data } = await supabase
      .from("message_templates")
      .select("*")
      .eq("org_id", org.id)
      .order("created_at", { ascending: false });
    setItems((data as Template[]) || []);
  };
  useEffect(() => {
    load();
  }, [org?.id]);

  const livePreviewHtml = useMemo(() => {
    if (form.channel !== "email") return "";
    return buildPromotionEmailHtml(emailCfg, orgBranding, form.subject || form.name || orgBranding.name, "Valued Customer");
  }, [form.channel, form.subject, form.name, emailCfg, orgBranding]);

  const tablePreviewHtml = useMemo(() => {
    if (!previewItem) return "";
    const parsed = parsePromotionTemplate(previewItem.body, orgBranding);
    return parsed.html.replaceAll("{{name}}", "Valued Customer");
  }, [previewItem, orgBranding]);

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
          description="Marketing Templates and Promotional features require the Business Promotion or Business Suite plan."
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

  const openNew = () => {
    const defaultContact = [orgBranding.phone, orgBranding.email].filter(Boolean).join(" | ");
    setForm({ ...EMPTY_TEMPLATE });
    setEmailCfg(getDefaultPromotionConfig(orgBranding));
    setWaImageUrl("");
    setWaCustomLogoUrl("");
    setWaShowLogo(Boolean(orgBranding.logo_url));
    setWaShowCompanyName(true);
    setWaShowContactDetails(Boolean(defaultContact));
    setWaCompanyName(orgBranding.name || "");
    setWaContactLine(defaultContact);
    setShowWaPosters(false);
    setPreviewDevice("desktop");
    setOpen(true);
  };

  const openEdit = (t: Template) => {
    const defaultContact = [orgBranding.phone, orgBranding.email].filter(Boolean).join(" | ");
    if (t.channel === "email") {
      setForm({ ...t });
      const parsed = parsePromotionTemplate(t.body, orgBranding);
      setEmailCfg(parsed.config);
      setWaImageUrl("");
      setShowWaPosters(false);
    } else {
      const mediaMatch = (t.body || "").match(/<!--AASSAY_WA_MEDIA:([\s\S]*?)-->/);
      const cleanBody = (t.body || "").replace(/<!--AASSAY_WA_MEDIA:[\s\S]*?-->/g, "").trim();
      setForm({ ...t, body: cleanBody });
      setWaImageUrl(mediaMatch?.[1]?.trim() || "");
      setWaShowLogo(false);
      setWaShowCompanyName(false);
      setWaShowContactDetails(false);
      setWaCompanyName(orgBranding.name || "");
      setWaContactLine(defaultContact);
      setShowWaPosters(false);
      setEmailCfg(getDefaultPromotionConfig(orgBranding));
    }
    setPreviewDevice("desktop");
    setOpen(true);
  };

  const handleWaImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !org?.id) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Please select a valid image file (PNG, JPG, WebP)");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Image must be under 5 MB");
      return;
    }
    setUploadingImg(true);
    try {
      const ext = file.name.split(".").pop()?.toLowerCase() || "png";
      const filePath = `whatsapp-templates/${org.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const { error: uploadErr } = await supabase.storage
        .from("portal-ads")
        .upload(filePath, file, { cacheControl: "3600", upsert: false });
      if (!uploadErr) {
        const { data: pub } = supabase.storage.from("portal-ads").getPublicUrl(filePath);
        if (pub?.publicUrl) {
          setWaImageUrl(pub.publicUrl);
          toast.success("WhatsApp poster uploaded!");
          return;
        }
      }
      toast.error(uploadErr?.message || "Failed to upload poster");
    } finally {
      setUploadingImg(false);
      e.target.value = "";
    }
  };

  const handleCustomLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>, target: "email" | "whatsapp") => {
    const file = e.target.files?.[0];
    if (!file || !org?.id) return;
    if (!file.type.startsWith("image/")) return toast.error("Please select a valid image file");
    if (file.size > 3 * 1024 * 1024) return toast.error("Logo must be under 3 MB");
    setUploadingLogo(true);
    try {
      const ext = file.name.split(".").pop()?.toLowerCase() || "png";
      const filePath = `promotion-logos/${org.id}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
      const { error: uploadErr } = await supabase.storage.from("portal-ads").upload(filePath, file, { cacheControl: "3600", upsert: false });
      if (!uploadErr) {
        const { data: pub } = supabase.storage.from("portal-ads").getPublicUrl(filePath);
        if (pub?.publicUrl) {
          if (target === "email") setEmailCfg((p) => ({ ...p, logoUrl: pub.publicUrl, showLogo: true }));
          else { setWaCustomLogoUrl(pub.publicUrl); setWaShowLogo(true); }
          toast.success("Custom logo uploaded!");
          return;
        }
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") {
          if (target === "email") setEmailCfg((p) => ({ ...p, logoUrl: reader.result as string, showLogo: true }));
          else { setWaCustomLogoUrl(reader.result as string); setWaShowLogo(true); }
          toast.success("Custom logo loaded!");
        }
      };
      reader.readAsDataURL(file);
    } finally {
      setUploadingLogo(false);
      e.target.value = "";
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !org?.id) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Please select a valid image file (PNG, JPG, WebP, GIF)");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Image must be under 5 MB");
      return;
    }

    setUploadingImg(true);
    try {
      const ext = file.name.split(".").pop()?.toLowerCase() || "png";
      const filePath = `promotion-templates/${org.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const { error: uploadErr } = await supabase.storage
        .from("portal-ads")
        .upload(filePath, file, { cacheControl: "3600", upsert: false });

      if (!uploadErr) {
        const { data: pub } = supabase.storage.from("portal-ads").getPublicUrl(filePath);
        if (pub?.publicUrl) {
          setEmailCfg((prev) => ({ ...prev, imageUrl: pub.publicUrl }));
          toast.success("Image uploaded successfully!");
          return;
        }
      }
      // Fallback: data URL preview/embed if storage bucket rejects upload
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") {
          setEmailCfg((prev) => ({ ...prev, imageUrl: reader.result as string }));
          toast.success("Image loaded (embedded in template)");
        }
      };
      reader.readAsDataURL(file);
    } catch (err: any) {
      toast.error(err?.message || "Image upload failed");
    } finally {
      setUploadingImg(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const insertToken = (token: string) => {
    setEmailCfg((prev) => ({
      ...prev,
      bodyHtml: prev.bodyHtml + (prev.bodyHtml.endsWith("\n") || !prev.bodyHtml ? "" : "\n") + token,
    }));
  };

  const save = async () => {
    if (!org || !form.name?.trim()) return toast.error("Template name is required");
    const isEmail = form.channel === "email";

    if (isEmail && !emailCfg.bodyHtml.trim() && !emailCfg.imageUrl.trim()) {
      return toast.error("Template body is required");
    }
    if (!isEmail && !(form.body || "").trim() && !waImageUrl.trim()) {
      return toast.error("Template body is required");
    }

    setSaving(true);
    try {
      let effectiveWaImage = waImageUrl.trim();
      if (!isEmail && effectiveWaImage && (waShowLogo || waShowCompanyName || waShowContactDetails)) {
        try {
          const blob = await renderBrandedPosterBlob(
            {
              poster: { id: "wa-tpl", festival: "Poster", name: form.name.trim(), url: effectiveWaImage },
              companyName: waCompanyName.trim() || orgBranding.name,
              showLogo: waShowLogo,
              customLogoUrl: waCustomLogoUrl || undefined,
              showCompanyName: waShowCompanyName,
              showContactDetails: waShowContactDetails,
              contactLine: waContactLine.trim(),
              greetingText: form.body || "",
              subject: "",
            },
            waCustomLogoUrl || orgBranding.logo_url || null
          );
          const filePath = `whatsapp-templates/${org.id}/branded-${Date.now()}.png`;
          const { error: upErr } = await supabase.storage
            .from("portal-ads")
            .upload(filePath, blob, { contentType: "image/png", upsert: true });
          if (!upErr) {
            const { data: pub } = supabase.storage.from("portal-ads").getPublicUrl(filePath);
            if (pub?.publicUrl) effectiveWaImage = pub.publicUrl;
          }
        } catch (renderErr) {
          console.warn("Could not bake branding onto poster:", renderErr);
        }
      }

      const finalBody = isEmail
        ? serializePromotionTemplate(emailCfg, orgBranding, form.subject || form.name)
        : effectiveWaImage
          ? `${(form.body || "").trim()}\n<!--AASSAY_WA_MEDIA:${effectiveWaImage}-->`
          : (form.body || "").trim();
      const payload: any = {
        org_id: org.id,
        name: form.name.trim(),
        channel: form.channel || "email",
        category: form.category || "marketing",
        subject: isEmail ? (form.subject?.trim() || form.name.trim()) : null,
        body: finalBody,
        wa_template_name: form.wa_template_name || null,
        wa_language: form.wa_language || "en",
      };
      const { error } = form.id
        ? await supabase.from("message_templates").update(payload).eq("id", form.id)
        : await supabase.from("message_templates").insert(payload);
      if (error) return toast.error(error.message);
      toast.success(form.id ? "Template updated" : "Template saved");
      setOpen(false);
      setForm(EMPTY_TEMPLATE);
      load();
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id: string) => {
    if (!confirm("Delete template?")) return;
    await supabase.from("message_templates").delete().eq("id", id);
    toast.success("Template deleted");
    load();
  };

  const isEmail = form.channel === "email";

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold">Promotion Templates</h1>
          <p className="text-sm text-muted-foreground">
            Design branded email templates with your organization logo, tagline, uploaded banner image &amp; live preview.
          </p>
        </div>
        <Button onClick={openNew}>
          <Plus className="h-4 w-4 mr-2" />
          New Template
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>All Templates ({items.length})</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Channel</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Subject / WA</TableHead>
                <TableHead>Preview</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((t) => {
                const parsed = t.channel === "email" ? parsePromotionTemplate(t.body, orgBranding) : null;
                const cleanText = stripPromotionMetaComment(t.body).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
                return (
                  <TableRow key={t.id}>
                    <TableCell className="font-medium">
                      <div className="flex items-center gap-2">
                        {parsed?.config.imageUrl && (
                          <img
                            src={parsed.config.imageUrl}
                            alt=""
                            className="h-8 w-8 rounded object-cover border shrink-0"
                          />
                        )}
                        <div>
                          <div>{t.name}</div>
                          {parsed?.hasMeta && (
                            <div className="flex gap-1 mt-0.5">
                              {parsed.config.showLogo && <Badge variant="secondary" className="text-[10px] py-0">Org Logo</Badge>}
                              {parsed.config.imageUrl && <Badge variant="secondary" className="text-[10px] py-0">Image: {parsed.config.imagePlacement}</Badge>}
                              {parsed.config.isFullCustomHtml && <Badge variant="secondary" className="text-[10px] py-0">Full HTML</Badge>}
                            </div>
                          )}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="capitalize">{t.channel}</Badge>
                    </TableCell>
                    <TableCell className="capitalize">{t.category}</TableCell>
                    <TableCell className="text-xs text-muted-foreground max-w-[180px] truncate">
                      {t.channel === "email" ? t.subject || "—" : t.wa_template_name || "—"}
                    </TableCell>
                    <TableCell className="max-w-xs truncate text-sm text-muted-foreground">{cleanText}</TableCell>
                    <TableCell className="text-right space-x-1 whitespace-nowrap">
                      {t.channel === "email" && (
                        <Button size="icon" variant="ghost" title="Preview" onClick={() => { setPreviewDevice("desktop"); setPreviewItem(t); }}>
                          <Eye className="h-4 w-4 text-blue-600" />
                        </Button>
                      )}
                      <Button size="icon" variant="ghost" title="Edit" onClick={() => openEdit(t)}>
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button size="icon" variant="ghost" title="Delete" onClick={() => remove(t.id)}>
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
              {items.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-muted-foreground py-8">
                    No templates yet. Click "New Template" to create your first branded email template.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Template Editor Dialog (2-column with Live Preview for Email & WhatsApp) */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-6xl w-[96vw] max-h-[92vh] overflow-hidden flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between pr-6">
              <span>{form.id ? "Edit" : "New"} Promotion Template</span>
              {isEmail && (
                <div className="flex items-center gap-1 bg-muted rounded-md p-1">
                  <Button
                    type="button"
                    size="sm"
                    variant={!emailCfg.isFullCustomHtml ? "default" : "ghost"}
                    className="h-7 text-xs gap-1"
                    onClick={() => setEmailCfg((p) => ({ ...p, isFullCustomHtml: false }))}
                  >
                    <LayoutTemplate className="h-3.5 w-3.5" /> Builder Mode
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={emailCfg.isFullCustomHtml ? "default" : "ghost"}
                    className="h-7 text-xs gap-1"
                    onClick={() => {
                      if (!emailCfg.isFullCustomHtml) {
                        const fullHtml = buildPromotionEmailHtml(
                          emailCfg,
                          orgBranding,
                          form.subject || form.name || emailCfg.companyName || orgBranding.name,
                          "{{name}}"
                        );
                        setEmailCfg((p) => ({ ...p, isFullCustomHtml: true, bodyHtml: fullHtml }));
                        toast.success("Loaded full top-to-bottom HTML! Edit header, body, and footer freely.");
                      }
                    }}
                  >
                    <Code2 className="h-3.5 w-3.5" /> Full Custom HTML
                  </Button>
                </div>
              )}
            </DialogTitle>
          </DialogHeader>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 overflow-y-auto pr-1 flex-1 min-h-0">
            {/* LEFT: Editor Controls */}
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Template Name *</Label>
                  <Input
                    value={form.name || ""}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="e.g. Diwali Offer Email"
                  />
                </div>
                <div>
                  <Label>Channel</Label>
                  <Select value={form.channel} onValueChange={(v) => setForm({ ...form, channel: v as any })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="email">Email</SelectItem>
                      <SelectItem value="whatsapp">WhatsApp</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Category</Label>
                  <Input
                    value={form.category || ""}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    placeholder="marketing / utility / announcement"
                  />
                </div>
                {isEmail && (
                  <div>
                    <Label>Email Subject</Label>
                    <Input
                      value={form.subject || ""}
                      onChange={(e) => setForm({ ...form, subject: e.target.value })}
                      placeholder="e.g. Exclusive 20% Off Just For You!"
                    />
                  </div>
                )}
              </div>

              {isEmail && (
                <>
                  {/* Organization Logo & Tagline */}
                  <div className="rounded-lg border bg-slate-50/70 p-3 space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {(emailCfg.logoUrl || orgBranding.logo_url) ? (
                          <img
                            src={emailCfg.logoUrl || orgBranding.logo_url}
                            alt={orgBranding.name}
                            className="h-10 max-w-[110px] object-contain bg-white border rounded p-1 shrink-0"
                          />
                        ) : (
                          <div className="h-10 w-10 rounded bg-slate-200 flex items-center justify-center text-xs font-bold text-slate-600 shrink-0">
                            No Logo
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="text-sm font-semibold truncate">{emailCfg.companyName || orgBranding.name}</div>
                          <div className="text-[11px] text-muted-foreground">
                            {emailCfg.logoUrl && emailCfg.logoUrl !== orgBranding.logo_url
                              ? "Custom logo selected for this email template."
                              : orgBranding.logo_url
                                ? "Default org logo selected. You can upload another logo."
                                : "Upload a logo for this email template."}
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <input
                          ref={logoInputRef}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => handleCustomLogoUpload(e, "email")}
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 px-2 text-xs gap-1"
                          disabled={uploadingLogo}
                          onClick={() => logoInputRef.current?.click()}
                        >
                          <Upload className="h-3 w-3" />
                          {emailCfg.logoUrl && emailCfg.logoUrl !== orgBranding.logo_url ? "Change Logo" : "Upload Logo"}
                        </Button>
                        {emailCfg.logoUrl && emailCfg.logoUrl !== orgBranding.logo_url && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs"
                            onClick={() => setEmailCfg((p) => ({ ...p, logoUrl: orgBranding.logo_url || "" }))}
                          >
                            Reset
                          </Button>
                        )}
                        {!emailCfg.isFullCustomHtml && (
                          <div className="flex items-center gap-1.5">
                            <Label className="text-xs">Header</Label>
                            <Switch
                              checked={emailCfg.showHeader !== false}
                              onCheckedChange={(v) => setEmailCfg((p) => ({ ...p, showHeader: v }))}
                            />
                          </div>
                        )}
                        <div className="flex items-center gap-1.5">
                          <Label className="text-xs">Show Logo</Label>
                          <Switch
                            checked={emailCfg.showLogo}
                            onCheckedChange={(v) => setEmailCfg((p) => ({ ...p, showLogo: v }))}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <Label className="text-xs">Company Name (editable)</Label>
                        <Input
                          value={emailCfg.companyName}
                          onChange={(e) => setEmailCfg((p) => ({ ...p, companyName: e.target.value }))}
                          placeholder={orgBranding.name}
                        />
                      </div>
                      <div>
                        <Label className="text-xs">Company Tagline</Label>
                        <Input
                          value={emailCfg.tagline}
                          onChange={(e) => setEmailCfg((p) => ({ ...p, tagline: e.target.value }))}
                          placeholder="Write your company tagline..."
                        />
                      </div>
                    </div>

                    {!emailCfg.isFullCustomHtml && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <Label className="text-xs">Header Color</Label>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="color"
                              value={emailCfg.headerColor}
                              onChange={(e) => setEmailCfg((p) => ({ ...p, headerColor: e.target.value }))}
                              className="h-9 w-11 rounded border cursor-pointer p-0.5 bg-white"
                            />
                            <Input
                              value={emailCfg.headerColor}
                              onChange={(e) => setEmailCfg((p) => ({ ...p, headerColor: e.target.value }))}
                              className="flex-1 font-mono text-xs"
                            />
                          </div>
                        </div>
                        <div>
                          <Label className="text-xs">Email Background Color</Label>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="color"
                              value={emailCfg.bgColor || "#f1f5f9"}
                              onChange={(e) => setEmailCfg((p) => ({ ...p, bgColor: e.target.value }))}
                              className="h-9 w-11 rounded border cursor-pointer p-0.5 bg-white"
                            />
                            <Input
                              value={emailCfg.bgColor || "#f1f5f9"}
                              onChange={(e) => setEmailCfg((p) => ({ ...p, bgColor: e.target.value }))}
                              className="flex-1 font-mono text-xs"
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Image Upload & Placement */}
                  <div className="rounded-lg border bg-slate-50/70 p-3 space-y-3">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-semibold flex items-center gap-1.5">
                        <ImageIcon className="h-3.5 w-3.5 text-primary" /> Promotional Image &amp; Placement
                      </Label>
                      <div className="flex items-center gap-2">
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={handleImageUpload}
                        />
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs gap-1"
                          disabled={uploadingImg}
                          onClick={() => fileInputRef.current?.click()}
                        >
                          {uploadingImg ? <Loader2 className="h-3 w-3 animate-spin" /> : <Upload className="h-3 w-3" />}
                          {uploadingImg ? "Uploading..." : "Upload Image"}
                        </Button>
                        {emailCfg.imageUrl && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-7 px-2 text-xs text-destructive"
                            onClick={() => setEmailCfg((p) => ({ ...p, imageUrl: "" }))}
                          >
                            <X className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </div>

                    <Input
                      value={emailCfg.imageUrl}
                      onChange={(e) => setEmailCfg((p) => ({ ...p, imageUrl: e.target.value }))}
                      placeholder="Upload an image above or paste an image URL..."
                      className="text-xs"
                    />

                    {emailCfg.imageUrl && (
                      <div className="flex items-center gap-3 bg-white border rounded p-2">
                        <img src={emailCfg.imageUrl} alt="Uploaded" className="h-14 w-20 object-cover rounded border shrink-0" />
                        <div className="grid grid-cols-2 gap-2 flex-1">
                          <div>
                            <Label className="text-[11px] text-muted-foreground">Where to Place Image</Label>
                            <Select
                              value={emailCfg.imagePlacement}
                              onValueChange={(v) => setEmailCfg((p) => ({ ...p, imagePlacement: v as ImagePlacement }))}
                            >
                              <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                              <SelectContent>
                                {PLACEMENT_OPTIONS.map((opt) => (
                                  <SelectItem key={opt.value} value={opt.value}>
                                    {opt.label}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <div>
                            <Label className="text-[11px] text-muted-foreground">Image Width</Label>
                            <Select
                              value={emailCfg.imageWidth}
                              onValueChange={(v) => setEmailCfg((p) => ({ ...p, imageWidth: v as ImageWidth }))}
                            >
                              <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value="100%">Full Width (100%)</SelectItem>
                                <SelectItem value="80%">Centered (80%)</SelectItem>
                                <SelectItem value="60%">Compact (60%)</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                      </div>
                    )}
                    {emailCfg.imagePlacement === "placeholder" && (
                      <div className="flex items-center justify-between text-[11px] text-blue-700 bg-blue-50 border border-blue-200 rounded px-2.5 py-1.5">
                        <span>Use <code>{"{{image}}"}</code> inside your HTML template where you want the uploaded image.</span>
                        <Button type="button" size="sm" variant="outline" className="h-6 text-[10px] px-2" onClick={() => insertToken("{{image}}")}>
                          Insert {"{{image}}"}
                        </Button>
                      </div>
                    )}
                  </div>

                  {/* Full Body / HTML Editor */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between flex-wrap gap-1">
                      <Label>{emailCfg.isFullCustomHtml ? "Full Custom HTML Email Template (Top to Bottom) *" : "Email Body (HTML or Text) *"}</Label>
                      <div className="flex flex-wrap gap-1">
                        {["{{logo}}", "{{image}}", "{{org_name}}", "{{tagline}}", "{{name}}", "{{email}}", "{{mobile}}", "{{company}}", "{{city}}", "{{state}}", "{{dob}}", "{{custom_field}}"].map((tok) => (
                          <button
                            key={tok}
                            type="button"
                            onClick={() => insertToken(tok)}
                            className="text-[10px] px-1.5 py-0.5 rounded bg-muted hover:bg-muted/70 border font-mono"
                          >
                            {tok}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="text-[11px] text-slate-600 bg-blue-50/60 border border-blue-100 rounded px-2.5 py-2 leading-relaxed">
                      <strong>Template Placeholders:</strong>{" "}
                      <code>{"{{logo}}"}</code> = Company Logo &bull;{" "}
                      <code>{"{{image}}"}</code> = Uploaded Image &bull;{" "}
                      <code>{"{{org_name}}"}</code> = Company Name &bull;{" "}
                      <code>{"{{tagline}}"}</code> = Tagline &bull;{" "}
                      <code>{"{{name}}"}</code> = Name &bull;{" "}
                      <code>{"{{email}}"}</code> = Email &bull;{" "}
                      <code>{"{{mobile}}"}</code> = Mobile &bull;{" "}
                      <code>{"{{company}}"}</code> = Company &bull;{" "}
                      <code>{"{{city}}"}</code> = City &bull;{" "}
                      <code>{"{{state}}"}</code> = State &bull;{" "}
                      <code>{"{{dob}}"}</code> = DOB &bull;{" "}
                      <code>{"{{custom_field}}"}</code> = Custom Field
                      {!emailCfg.isFullCustomHtml && (
                        <div className="mt-1 text-[10.5px] text-blue-700">
                          Tip: Click <strong>Full Custom HTML</strong> at the top to edit the entire template from top header to footer.
                        </div>
                      )}
                    </div>
                    <Textarea
                      rows={emailCfg.isFullCustomHtml ? 14 : 8}
                      value={emailCfg.bodyHtml}
                      onChange={(e) => setEmailCfg((p) => ({ ...p, bodyHtml: e.target.value }))}
                      className="font-mono text-xs"
                      placeholder={emailCfg.isFullCustomHtml ? "Paste or write your complete HTML email here (header to footer)..." : "Write HTML or plain text body..."}
                    />
                  </div>

                  {!emailCfg.isFullCustomHtml && (
                    <div>
                      <Label className="text-xs">Footer Text</Label>
                      <Input
                        value={emailCfg.footerText}
                        onChange={(e) => setEmailCfg((p) => ({ ...p, footerText: e.target.value }))}
                        placeholder="Have questions? Reply directly to this email."
                      />
                    </div>
                  )}
                </>
              )}

              {!isEmail && (
                <div className="space-y-4">
                  <div className="border rounded-lg p-3 bg-muted/20 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Label className="text-xs font-semibold flex items-center gap-1.5">
                        <ImageIcon className="h-3.5 w-3.5 text-primary" />
                        Poster / Image (Optional)
                      </Label>
                      <div className="flex gap-1.5">
                        <input
                          ref={waFileInputRef}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={handleWaImageUpload}
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 text-xs"
                          disabled={uploadingImg}
                          onClick={() => waFileInputRef.current?.click()}
                        >
                          {uploadingImg ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : <Upload className="h-3 w-3 mr-1" />}
                          Upload Poster
                        </Button>
                        <Button
                          type="button"
                          variant={showWaPosters ? "default" : "outline"}
                          size="sm"
                          className="h-7 text-xs"
                          onClick={() => setShowWaPosters((v) => !v)}
                        >
                          <ImageIcon className="h-3 w-3 mr-1" />
                          Festival Posters
                        </Button>
                      </div>
                    </div>

                    {showWaPosters && (
                      <div className="pt-1">
                        <FestivalCardPosterBrowser
                          selectedUrl={waImageUrl}
                          maxHeightClass="max-h-56"
                          onSelect={(p) => {
                            setWaImageUrl(p.url);
                            setShowWaPosters(false);
                            if (!form.body?.trim()) {
                              setForm((prev) => ({
                                ...prev,
                                body: `Hi {{name}},\n\nWishing you and everyone at {{company}} a very Happy ${p.festival}!\n\nWarm Regards,\nTeam ${orgBranding.name}`,
                              }));
                            }
                          }}
                        />
                      </div>
                    )}

                    {waImageUrl && (
                      <div className="space-y-2.5 bg-background border rounded-md p-2.5">
                        <div className="flex items-center gap-2">
                          <img src={waImageUrl} alt="WhatsApp Poster" className="h-12 w-12 rounded object-cover border" />
                          <div className="flex-1 min-w-0">
                            <div className="text-xs font-medium truncate">Poster attached</div>
                            <div className="text-[10px] text-muted-foreground truncate">Choose what should appear on the poster:</div>
                          </div>
                          <Button type="button" variant="ghost" size="icon" className="h-7 w-7" onClick={() => setWaImageUrl("")}>
                            <X className="h-3.5 w-3.5" />
                          </Button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 border-t">
                          <div className="flex items-center justify-between gap-2 rounded border px-2 py-1.5">
                            <Label className="text-[11px]">Show Logo</Label>
                            <div className="flex items-center gap-1">
                              <input ref={waLogoInputRef} type="file" accept="image/*" className="hidden" onChange={(e) => handleCustomLogoUpload(e, "whatsapp")} />
                              <Button type="button" variant="ghost" size="sm" className="h-5 px-1.5 text-[10px]" onClick={() => waLogoInputRef.current?.click()}>
                                <Upload className="h-3 w-3" />
                              </Button>
                              <Switch checked={waShowLogo} onCheckedChange={setWaShowLogo} />
                            </div>
                          </div>
                          <div className="flex items-center justify-between gap-2 rounded border px-2 py-1.5">
                            <Label className="text-[11px]">Company Name</Label>
                            <Switch checked={waShowCompanyName} onCheckedChange={setWaShowCompanyName} />
                          </div>
                          <div className="flex items-center justify-between gap-2 rounded border px-2 py-1.5">
                            <Label className="text-[11px]">Contact Details</Label>
                            <Switch checked={waShowContactDetails} onCheckedChange={setWaShowContactDetails} />
                          </div>
                        </div>

                        {(waShowCompanyName || waShowContactDetails) && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {waShowCompanyName && (
                              <Input
                                value={waCompanyName}
                                onChange={(e) => setWaCompanyName(e.target.value)}
                                placeholder="Company name on poster"
                                className="h-8 text-xs"
                              />
                            )}
                            {waShowContactDetails && (
                              <Input
                                value={waContactLine}
                                onChange={(e) => setWaContactLine(e.target.value)}
                                placeholder="Phone | Email | City"
                                className="h-8 text-xs"
                              />
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div>
                    <Label>Message / Caption *</Label>
                    <Textarea
                      rows={6}
                      value={form.body || ""}
                      onChange={(e) => setForm({ ...form, body: e.target.value })}
                      placeholder={`Hi {{name}},\n\nWishing you a very Happy Festival!\n\nWarm Regards,\n${orgBranding.name}`}
                    />
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      {["{{name}}", "{{company}}", "{{city}}", "{{state}}", "{{mobile}}", "{{custom_field}}"].map((tok) => (
                        <button
                          key={tok}
                          type="button"
                          onClick={() => setForm((prev) => ({ ...prev, body: (prev.body || "") + (prev.body ? " " : "") + tok }))}
                          className="text-[10px] px-1.5 py-0.5 rounded bg-muted hover:bg-primary/10 font-mono text-primary"
                        >
                          {tok}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* RIGHT: Live Preview */}
            {!isEmail && (
              <div className="flex flex-col border rounded-lg overflow-hidden bg-[#efeae2] min-h-[420px]">
                <div className="flex items-center justify-between px-3 py-2 bg-[#075e54] text-white">
                  <div className="text-xs font-semibold flex items-center gap-1.5">
                    <Eye className="h-3.5 w-3.5" /> WhatsApp Live Preview
                  </div>
                </div>
                <div className="flex-1 p-4 overflow-auto flex justify-center items-start">
                  <div className="bg-white rounded-lg overflow-hidden shadow-sm w-full max-w-sm">
                    {waImageUrl && (
                      <div>
                        <div className="relative">
                          <img src={waImageUrl} alt="WhatsApp Poster Preview" className="w-full h-auto block object-cover" />
                          {waShowLogo && (waCustomLogoUrl || orgBranding.logo_url) && (
                            <div className="absolute top-2 right-2 bg-white/95 rounded-md px-2 py-1 shadow">
                              <img src={waCustomLogoUrl || orgBranding.logo_url} alt="Logo" className="h-6 max-w-[80px] object-contain" />
                            </div>
                          )}
                        </div>
                        {waShowCompanyName && (
                          <div className="bg-slate-50 px-2 py-1.5 text-center font-bold text-slate-900 text-xs truncate">
                            {waCompanyName || orgBranding.name}
                          </div>
                        )}
                        {waShowContactDetails && waContactLine && (
                          <div className="bg-blue-900 text-white px-2 py-1 text-center text-[10px] truncate">
                            {waContactLine}
                          </div>
                        )}
                      </div>
                    )}
                    <div className="p-3 text-sm whitespace-pre-wrap leading-relaxed text-slate-800">
                      {(form.body || "Your WhatsApp message preview will appear here...").replaceAll("{{name}}", "Rahul Sharma").replaceAll("{{company}}", orgBranding.name)}
                    </div>
                  </div>
                </div>
              </div>
            )}
            {isEmail && (
              <div className="flex flex-col border rounded-lg overflow-hidden bg-slate-100 min-h-[420px]">
                <div className="flex items-center justify-between px-3 py-2 bg-white border-b">
                  <div className="text-xs font-semibold flex items-center gap-1.5">
                    <Eye className="h-3.5 w-3.5 text-blue-600" /> Live Preview
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      size="sm"
                      variant={previewDevice === "desktop" ? "secondary" : "ghost"}
                      className="h-7 px-2 text-xs gap-1"
                      onClick={() => setPreviewDevice("desktop")}
                    >
                      <Monitor className="h-3.5 w-3.5" /> Desktop
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={previewDevice === "mobile" ? "secondary" : "ghost"}
                      className="h-7 px-2 text-xs gap-1"
                      onClick={() => setPreviewDevice("mobile")}
                    >
                      <Smartphone className="h-3.5 w-3.5" /> Mobile
                    </Button>
                  </div>
                </div>
                <div className="px-3 py-1.5 bg-slate-50 border-b text-[11px] text-muted-foreground truncate">
                  <strong>Subject:</strong> {form.subject || form.name || "(No subject)"}
                </div>
                <div className="flex-1 overflow-auto p-3 flex justify-center items-start">
                  <iframe
                    title="Email Template Preview"
                    sandbox="allow-same-origin"
                    srcDoc={livePreviewHtml}
                    className="bg-white border rounded shadow-sm transition-all duration-200"
                    style={{
                      width: previewDevice === "mobile" ? 375 : "100%",
                      height: 520,
                    }}
                  />
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="pt-2 border-t">
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={save} disabled={saving}>
              {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
              Save Template
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Quick Preview Modal from Table */}
      <Dialog open={!!previewItem} onOpenChange={(v) => !v && setPreviewItem(null)}>
        <DialogContent className="max-w-3xl max-h-[90vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between pr-6">
              <span>Preview: {previewItem?.name}</span>
              <div className="flex items-center gap-1">
                <Button size="sm" variant={previewDevice === "desktop" ? "secondary" : "ghost"} className="h-7 px-2 text-xs" onClick={() => setPreviewDevice("desktop")}>
                  <Monitor className="h-3.5 w-3.5 mr-1" /> Desktop
                </Button>
                <Button size="sm" variant={previewDevice === "mobile" ? "secondary" : "ghost"} className="h-7 px-2 text-xs" onClick={() => setPreviewDevice("mobile")}>
                  <Smartphone className="h-3.5 w-3.5 mr-1" /> Mobile
                </Button>
              </div>
            </DialogTitle>
          </DialogHeader>
          <div className="text-xs text-muted-foreground border-b pb-2">
            <strong>Subject:</strong> {previewItem?.subject || previewItem?.name || "(No subject)"}
          </div>
          <div className="flex-1 overflow-auto bg-slate-100 rounded p-3 flex justify-center">
            <iframe
              title="Saved Template Preview"
              sandbox="allow-same-origin"
              srcDoc={tablePreviewHtml}
              className="bg-white border rounded shadow-sm"
              style={{ width: previewDevice === "mobile" ? 375 : "100%", height: 520 }}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPreviewItem(null)}>Close</Button>
            {previewItem && (
              <Button onClick={() => { const t = previewItem; setPreviewItem(null); openEdit(t); }}>
                <Pencil className="h-4 w-4 mr-2" /> Edit Template
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
