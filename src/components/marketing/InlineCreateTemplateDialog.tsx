import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Eye, Image as ImageIcon, Loader2, Upload, X } from "lucide-react";
import {
  buildPromotionEmailHtml,
  getDefaultPromotionConfig,
  serializePromotionTemplate,
  type OrgBrandingLike,
  type PromotionTemplateConfig,
} from "@/lib/promotion-template";
import {
  FestivalCardPosterBrowser,
  renderBrandedPosterBlob,
} from "@/components/marketing/CampaignPosterPicker";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  channel: "email" | "whatsapp";
  orgId: string;
  orgBranding: OrgBrandingLike;
  onCreated: (template: any) => void;
}

export function InlineCreateTemplateDialog({
  open,
  onOpenChange,
  channel,
  orgId,
  orgBranding,
  onCreated,
}: Props) {
  const isEmail = channel === "email";
  const defaultContact = [orgBranding.phone, orgBranding.email].filter(Boolean).join(" | ");

  const [name, setName] = useState("");
  const [subject, setSubject] = useState("");
  const [emailCfg, setEmailCfg] = useState<PromotionTemplateConfig>(() => getDefaultPromotionConfig(orgBranding));
  const [waBody, setWaBody] = useState("");
  const [waImageUrl, setWaImageUrl] = useState("");
  const [waCustomLogoUrl, setWaCustomLogoUrl] = useState("");
  const [waShowLogo, setWaShowLogo] = useState(Boolean(orgBranding.logo_url));
  const [waShowCompanyName, setWaShowCompanyName] = useState(true);
  const [waShowContactDetails, setWaShowContactDetails] = useState(Boolean(defaultContact));
  const [waCompanyName, setWaCompanyName] = useState(orgBranding.name || "");
  const [waContactLine, setWaContactLine] = useState(defaultContact);
  const [showPosters, setShowPosters] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const logoRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setName("");
      setSubject("");
      setEmailCfg(getDefaultPromotionConfig(orgBranding));
      setWaBody("");
      setWaImageUrl("");
      setWaCustomLogoUrl("");
      setWaShowLogo(Boolean(orgBranding.logo_url));
      setWaShowCompanyName(true);
      setWaShowContactDetails(Boolean(defaultContact));
      setWaCompanyName(orgBranding.name || "");
      setWaContactLine(defaultContact);
      setShowPosters(false);
    }
  }, [open, channel]);

  const emailPreviewHtml = useMemo(() => {
    if (!isEmail) return "";
    return buildPromotionEmailHtml(emailCfg, orgBranding, subject || name || orgBranding.name, "Rahul Sharma");
  }, [isEmail, emailCfg, orgBranding, subject, name]);

  const handleUploadLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith("image/")) return;
    setUploading(true);
    try {
      const ext = file.name.split(".").pop()?.toLowerCase() || "png";
      const path = `promotion-logos/${orgId}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
      const { error } = await supabase.storage.from("portal-ads").upload(path, file, { cacheControl: "3600", upsert: false });
      if (!error) {
        const { data: pub } = supabase.storage.from("portal-ads").getPublicUrl(path);
        if (pub?.publicUrl) {
          if (isEmail) setEmailCfg((p) => ({ ...p, logoUrl: pub.publicUrl, showLogo: true }));
          else { setWaCustomLogoUrl(pub.publicUrl); setWaShowLogo(true); }
          toast.success("Custom logo uploaded!");
          return;
        }
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") {
          if (isEmail) setEmailCfg((p) => ({ ...p, logoUrl: reader.result as string, showLogo: true }));
          else { setWaCustomLogoUrl(reader.result as string); setWaShowLogo(true); }
          toast.success("Custom logo loaded!");
        }
      };
      reader.readAsDataURL(file);
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith("image/")) return;
    setUploading(true);
    try {
      const ext = file.name.split(".").pop()?.toLowerCase() || "png";
      const folder = isEmail ? "promotion-templates" : "whatsapp-templates";
      const path = `${folder}/${orgId}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
      const { error } = await supabase.storage.from("portal-ads").upload(path, file, { cacheControl: "3600", upsert: false });
      if (error) throw error;
      const { data: pub } = supabase.storage.from("portal-ads").getPublicUrl(path);
      if (pub?.publicUrl) {
        if (isEmail) setEmailCfg((p) => ({ ...p, imageUrl: pub.publicUrl }));
        else setWaImageUrl(pub.publicUrl);
        toast.success("Poster uploaded!");
      }
    } catch (err: any) {
      toast.error(err?.message || "Failed to upload image");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const handleSave = async () => {
    if (!name.trim()) return toast.error("Template name is required");
    if (isEmail && !emailCfg.bodyHtml.trim() && !emailCfg.imageUrl.trim()) {
      return toast.error("Template body is required");
    }
    if (!isEmail && !waBody.trim() && !waImageUrl.trim()) {
      return toast.error("Message / caption is required");
    }

    setSaving(true);
    try {
      let finalBody = "";
      if (isEmail) {
        finalBody = serializePromotionTemplate(emailCfg, orgBranding, subject.trim() || name.trim());
      } else {
        let img = waImageUrl.trim();
        if (img && (waShowLogo || waShowCompanyName || waShowContactDetails)) {
          try {
            const blob = await renderBrandedPosterBlob(
              {
                poster: { id: "wa-inline", festival: "Poster", name: name.trim(), url: img },
                companyName: waCompanyName.trim() || orgBranding.name || "",
                showLogo: waShowLogo,
                customLogoUrl: waCustomLogoUrl || undefined,
                showCompanyName: waShowCompanyName,
                showContactDetails: waShowContactDetails,
                contactLine: waContactLine.trim(),
                greetingText: waBody,
                subject: "",
              },
              waCustomLogoUrl || orgBranding.logo_url || null
            );
            const path = `whatsapp-templates/${orgId}/branded-${Date.now()}.png`;
            const { error: upErr } = await supabase.storage.from("portal-ads").upload(path, blob, { contentType: "image/png", upsert: true });
            if (!upErr) {
              const { data: pub } = supabase.storage.from("portal-ads").getPublicUrl(path);
              if (pub?.publicUrl) img = pub.publicUrl;
            }
          } catch {}
        }
        finalBody = img ? `${waBody.trim()}\n<!--AASSAY_WA_MEDIA:${img}-->` : waBody.trim();
      }

      const { data: created, error } = await supabase
        .from("message_templates")
        .insert({
          org_id: orgId,
          name: name.trim(),
          channel,
          category: "marketing",
          subject: isEmail ? (subject.trim() || name.trim()) : null,
          body: finalBody,
        })
        .select("*")
        .single();

      if (error || !created) throw error || new Error("Failed to save template");
      toast.success("Template created & selected!");
      onCreated(created);
      onOpenChange(false);
    } catch (e: any) {
      toast.error(e?.message || "Failed to save template");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl w-[96vw] max-h-[92vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle>Create New {isEmail ? "Email" : "WhatsApp"} Template</DialogTitle>
        </DialogHeader>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 overflow-y-auto pr-1 flex-1 min-h-0">
          {/* LEFT: Editor */}
          <div className="space-y-3.5">
            <div className="space-y-1">
              <Label className="text-xs">Template Name *</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={isEmail ? "e.g. New Year Offer Email" : "e.g. New Year WhatsApp Poster"} />
            </div>

            {isEmail ? (
              <>
                <div className="space-y-1">
                  <Label className="text-xs">Email Subject</Label>
                  <Input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="e.g. Exclusive Offer For You!" />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <Label className="text-xs">Company Name</Label>
                    <Input value={emailCfg.companyName} onChange={(e) => setEmailCfg((p) => ({ ...p, companyName: e.target.value }))} />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Tagline</Label>
                    <Input value={emailCfg.tagline} onChange={(e) => setEmailCfg((p) => ({ ...p, tagline: e.target.value }))} placeholder="Optional tagline" />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <Label className="text-xs">Header Color</Label>
                    <div className="flex items-center gap-1.5">
                      <input type="color" value={emailCfg.headerColor} onChange={(e) => setEmailCfg((p) => ({ ...p, headerColor: e.target.value }))} className="h-8 w-9 rounded border cursor-pointer bg-white" />
                      <Input value={emailCfg.headerColor} onChange={(e) => setEmailCfg((p) => ({ ...p, headerColor: e.target.value }))} className="h-8 font-mono text-xs flex-1" />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Background Color</Label>
                    <div className="flex items-center gap-1.5">
                      <input type="color" value={emailCfg.bgColor || "#f1f5f9"} onChange={(e) => setEmailCfg((p) => ({ ...p, bgColor: e.target.value }))} className="h-8 w-9 rounded border cursor-pointer bg-white" />
                      <Input value={emailCfg.bgColor || "#f1f5f9"} onChange={(e) => setEmailCfg((p) => ({ ...p, bgColor: e.target.value }))} className="h-8 font-mono text-xs flex-1" />
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-2.5">
                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-2 text-xs">
                      <Switch checked={emailCfg.showHeader} onCheckedChange={(v) => setEmailCfg((p) => ({ ...p, showHeader: v }))} /> Header
                    </label>
                    <label className="flex items-center gap-2 text-xs">
                      <Switch checked={emailCfg.showLogo} onCheckedChange={(v) => setEmailCfg((p) => ({ ...p, showLogo: v }))} /> Show Logo
                    </label>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input ref={logoRef} type="file" accept="image/*" className="hidden" onChange={handleUploadLogo} />
                    <Button type="button" variant="outline" size="sm" className="h-7 text-xs" disabled={uploading} onClick={() => logoRef.current?.click()}>
                      <Upload className="h-3 w-3 mr-1" /> {emailCfg.logoUrl && emailCfg.logoUrl !== orgBranding.logo_url ? "Change Logo" : "Upload Logo"}
                    </Button>
                    {emailCfg.logoUrl && emailCfg.logoUrl !== orgBranding.logo_url && (
                      <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => setEmailCfg((p) => ({ ...p, logoUrl: orgBranding.logo_url || "" }))}>
                        Reset
                      </Button>
                    )}
                    <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleUpload} />
                    <Button type="button" variant="outline" size="sm" className="h-7 text-xs" disabled={uploading} onClick={() => fileRef.current?.click()}>
                      {uploading ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : <Upload className="h-3 w-3 mr-1" />} Image
                    </Button>
                  </div>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Email Body (HTML or Text) *</Label>
                  <Textarea
                    rows={8}
                    value={emailCfg.bodyHtml}
                    onChange={(e) => setEmailCfg((p) => ({ ...p, bodyHtml: e.target.value }))}
                    className="font-mono text-xs"
                  />
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {["{{name}}", "{{company}}", "{{city}}", "{{org_name}}", "{{tagline}}", "{{image}}"].map((tok) => (
                      <button
                        key={tok}
                        type="button"
                        onClick={() => setEmailCfg((p) => ({ ...p, bodyHtml: `${p.bodyHtml}${p.bodyHtml ? "\n" : ""}${tok}` }))}
                        className="text-[10px] px-1.5 py-0.5 rounded bg-muted hover:bg-primary/10 font-mono text-primary"
                      >
                        {tok}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="border rounded-lg p-3 bg-muted/20 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label className="text-xs font-semibold flex items-center gap-1.5">
                      <ImageIcon className="h-3.5 w-3.5 text-primary" /> Poster / Image (Optional)
                    </Label>
                    <div className="flex gap-1.5">
                      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleUpload} />
                      <Button type="button" variant="outline" size="sm" className="h-7 text-xs" disabled={uploading} onClick={() => fileRef.current?.click()}>
                        {uploading ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : <Upload className="h-3 w-3 mr-1" />} Upload Poster
                      </Button>
                      <Button type="button" variant={showPosters ? "default" : "outline"} size="sm" className="h-7 text-xs" onClick={() => setShowPosters((v) => !v)}>
                        <ImageIcon className="h-3 w-3 mr-1" /> Festival Posters
                      </Button>
                    </div>
                  </div>
                  {showPosters && (
                    <FestivalCardPosterBrowser
                      selectedUrl={waImageUrl}
                      maxHeightClass="max-h-48"
                      onSelect={(p) => {
                        setWaImageUrl(p.url);
                        setShowPosters(false);
                        if (!waBody.trim()) {
                          setWaBody(`Hi {{name}},\n\nWishing you and everyone at {{company}} a very Happy ${p.festival}!\n\nWarm Regards,\nTeam ${orgBranding.name || ""}`);
                        }
                      }}
                    />
                  )}
                  {waImageUrl && (
                    <div className="space-y-2 bg-background border rounded-md p-2">
                      <div className="flex items-center gap-2">
                        <img src={waImageUrl} alt="Poster" className="h-10 w-10 rounded object-cover border" />
                        <span className="text-xs font-medium flex-1 truncate">Poster attached</span>
                        <Button type="button" variant="ghost" size="icon" className="h-7 w-7" onClick={() => setWaImageUrl("")}>
                          <X className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5 pt-1 border-t">
                        <label className="flex items-center justify-between gap-1 text-[10px] border rounded px-1.5 py-1">
                          Logo
                          <span className="flex items-center gap-1">
                            <input ref={logoRef} type="file" accept="image/*" className="hidden" onChange={handleUploadLogo} />
                            <button type="button" onClick={() => logoRef.current?.click()} className="text-primary hover:underline" title="Upload Logo">
                              <Upload className="h-3 w-3" />
                            </button>
                            <Switch checked={waShowLogo} onCheckedChange={setWaShowLogo} />
                          </span>
                        </label>
                        <label className="flex items-center justify-between gap-1 text-[10px] border rounded px-1.5 py-1">
                          Name <Switch checked={waShowCompanyName} onCheckedChange={setWaShowCompanyName} />
                        </label>
                        <label className="flex items-center justify-between gap-1 text-[10px] border rounded px-1.5 py-1">
                          Contact <Switch checked={waShowContactDetails} onCheckedChange={setWaShowContactDetails} />
                        </label>
                      </div>
                      {(waShowCompanyName || waShowContactDetails) && (
                        <div className="grid grid-cols-2 gap-1.5">
                          {waShowCompanyName && <Input value={waCompanyName} onChange={(e) => setWaCompanyName(e.target.value)} placeholder="Company Name" className="h-7 text-xs" />}
                          {waShowContactDetails && <Input value={waContactLine} onChange={(e) => setWaContactLine(e.target.value)} placeholder="Phone | Email" className="h-7 text-xs" />}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="space-y-1">
                  <Label className="text-xs">Message / Caption *</Label>
                  <Textarea
                    rows={7}
                    value={waBody}
                    onChange={(e) => setWaBody(e.target.value)}
                    placeholder={`Hi {{name}},\n\nWishing you a very Happy Festival!\n\nWarm Regards,\n${orgBranding.name || ""}`}
                  />
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {["{{name}}", "{{company}}", "{{city}}", "{{state}}", "{{mobile}}", "{{custom_field}}"].map((tok) => (
                      <button
                        key={tok}
                        type="button"
                        onClick={() => setWaBody((p) => `${p}${p ? " " : ""}${tok}`)}
                        className="text-[10px] px-1.5 py-0.5 rounded bg-muted hover:bg-primary/10 font-mono text-primary"
                      >
                        {tok}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* RIGHT: Live Preview */}
          {isEmail ? (
            <div className="flex flex-col border rounded-lg overflow-hidden bg-slate-100 min-h-[400px]">
              <div className="px-3 py-2 bg-white border-b text-xs font-semibold flex items-center gap-1.5">
                <Eye className="h-3.5 w-3.5 text-blue-600" /> Email Live Preview
              </div>
              <iframe title="Email Preview" sandbox="allow-same-origin" srcDoc={emailPreviewHtml} className="w-full flex-1 bg-white border-0" />
            </div>
          ) : (
            <div className="flex flex-col border rounded-lg overflow-hidden bg-[#efeae2] min-h-[400px]">
              <div className="px-3 py-2 bg-[#075e54] text-white text-xs font-semibold flex items-center gap-1.5">
                <Eye className="h-3.5 w-3.5" /> WhatsApp Live Preview
              </div>
              <div className="flex-1 p-4 overflow-auto flex justify-center items-start">
                <div className="bg-white rounded-lg overflow-hidden shadow-sm w-full max-w-sm">
                  {waImageUrl && (
                    <div>
                      <div className="relative">
                        <img src={waImageUrl} alt="Preview" className="w-full h-auto block object-cover" />
                        {waShowLogo && (waCustomLogoUrl || orgBranding.logo_url) && (
                          <div className="absolute top-2 right-2 bg-white/95 rounded-md px-2 py-1 shadow">
                            <img src={waCustomLogoUrl || orgBranding.logo_url || ""} alt="Logo" className="h-6 max-w-[80px] object-contain" />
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
                    {(waBody || "Your WhatsApp message preview will appear here...")
                      .replaceAll("{{name}}", "Rahul Sharma")
                      .replaceAll("{{company}}", orgBranding.name || "")}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="pt-2 border-t">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="button" onClick={handleSave} disabled={saving}>
            {saving ? "Saving..." : "Save & Use Template"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
