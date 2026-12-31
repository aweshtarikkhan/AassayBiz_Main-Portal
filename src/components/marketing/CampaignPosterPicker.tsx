import { useMemo, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CheckCircle2, Image as ImageIcon, Upload } from "lucide-react";

export interface PosterItem {
  id: string;
  festival: string;
  name: string;
  url: string;
}

export interface BrandedPosterSelection {
  poster: PosterItem;
  companyName: string;
  showLogo: boolean;
  customLogoUrl?: string;
  showCompanyName: boolean;
  showContactDetails: boolean;
  contactLine: string;
  greetingText: string;
  subject: string;
  bgColor?: string;
}

const posterModules = import.meta.glob("../../assets/posters/**/*.png", {
  eager: true,
  query: "?url",
  import: "default",
}) as Record<string, string>;

export const BUNDLED_POSTERS: PosterItem[] = Object.entries(posterModules)
  .map(([path, url]) => {
    const parts = path.split("/");
    const file = parts[parts.length - 1] || "poster.png";
    const folder = parts[parts.length - 2] || "Festival";
    return {
      id: path,
      festival: folder,
      name: file.replace(/\.png$/i, "").replace(/[_-]+/g, " "),
      url,
    };
  })
  .sort((a, b) => a.festival.localeCompare(b.festival) || a.name.localeCompare(b.name));

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

export async function renderBrandedPosterBlob(
  selection: BrandedPosterSelection,
  logoUrl?: string | null
): Promise<Blob> {
  const bg = await loadImage(selection.poster.url);
  const w = bg.naturalWidth || 1080;
  const h = bg.naturalHeight || 1080;
  const companyText = selection.showCompanyName !== false ? (selection.companyName || "").trim() : "";
  const contactText = selection.showContactDetails !== false ? (selection.contactLine || "").trim() : "";
  const companyH = companyText ? Math.round(Math.max(48, h * 0.062)) : 0;
  const contactH = contactText ? Math.round(Math.max(38, h * 0.048)) : 0;
  const footerH = companyH + contactH;

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h + footerH;
  const ctx = canvas.getContext("2d")!;

  // Background poster (exact natural aspect ratio — zero stretch)
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bg, 0, 0, w, h);

  // Optional logo badge (top-right)
  const effectiveLogo = (selection.customLogoUrl || logoUrl || "").trim();
  if (selection.showLogo && effectiveLogo) {
    try {
      const logo = await loadImage(effectiveLogo);
      const maxLogoW = Math.round(w * 0.2);
      const maxLogoH = Math.round(h * 0.085);
      const scale = Math.min(maxLogoW / logo.naturalWidth, maxLogoH / logo.naturalHeight, 1);
      const lw = Math.round(logo.naturalWidth * scale);
      const lh = Math.round(logo.naturalHeight * scale);
      const padX = Math.round(w * 0.015);
      const padY = Math.round(h * 0.01);
      const boxW = lw + padX * 2;
      const boxH = lh + padY * 2;
      const bx = w - boxW - Math.round(w * 0.03);
      const by = Math.round(h * 0.03);

      ctx.save();
      ctx.fillStyle = "rgba(255,255,255,0.95)";
      ctx.beginPath();
      ctx.roundRect(bx, by, boxW, boxH, 12);
      ctx.fill();
      ctx.drawImage(logo, bx + padX, by + padY, lw, lh);
      ctx.restore();
    } catch {
      // Ignore CORS-blocked logo silently
    }
  }

  // Optional company name bar
  if (companyH > 0 && companyText) {
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(0, h, w, companyH);
    let fontSize = Math.round(companyH * 0.5);
    ctx.fillStyle = "#0f172a";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    while (fontSize > 14) {
      ctx.font = `700 ${fontSize}px Inter, Arial, sans-serif`;
      if (ctx.measureText(companyText).width <= w * 0.92) break;
      fontSize -= 2;
    }
    ctx.fillText(companyText, w / 2, h + companyH / 2);
  }

  // Optional contact strip
  if (contactH > 0 && contactText) {
    ctx.fillStyle = "#1e3a8a";
    ctx.fillRect(0, h + companyH, w, contactH);
    let cFont = Math.round(contactH * 0.44);
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    while (cFont > 11) {
      ctx.font = `500 ${cFont}px Inter, Arial, sans-serif`;
      if (ctx.measureText(contactText).width <= w * 0.94) break;
      cFont -= 1;
    }
    ctx.fillText(contactText, w / 2, h + companyH + contactH / 2);
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Failed to render poster image"));
    }, "image/png", 0.92);
  });
}

export interface FestivalGroup {
  festival: string;
  posters: PosterItem[];
  nextDate: Date;
  dateLabel: string;
  isNext: boolean;
}

const FESTIVAL_MONTH_DAY: Record<string, { month: number; day: number }> = {
  "new year's eve": { month: 12, day: 31 },
  "new year": { month: 1, day: 1 },
  "lohri": { month: 1, day: 13 },
  "makar sankranti": { month: 1, day: 14 },
  "pongal": { month: 1, day: 15 },
  "republic day": { month: 1, day: 26 },
  "holi": { month: 3, day: 22 },
  "eid": { month: 3, day: 10 },
  "independence day": { month: 8, day: 15 },
  "raksha bandhan": { month: 8, day: 17 },
  "ganesh chaturthi": { month: 9, day: 4 },
  "diwali": { month: 10, day: 29 },
  "christmas": { month: 12, day: 25 },
};

function getNextFestivalDate(festivalName: string): Date {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const graceMs = 2 * 24 * 60 * 60 * 1000;
  const md = FESTIVAL_MONTH_DAY[festivalName.toLowerCase().trim()];
  if (!md) return new Date(today.getFullYear() + 1, 11, 31);
  let candidate = new Date(today.getFullYear(), md.month - 1, md.day);
  if (candidate.getTime() + graceMs < today.getTime()) {
    candidate = new Date(today.getFullYear() + 1, md.month - 1, md.day);
  }
  return candidate;
}

export function getSortedFestivalGroups(): FestivalGroup[] {
  const map = new Map<string, PosterItem[]>();
  for (const p of BUNDLED_POSTERS) {
    const list = map.get(p.festival) || [];
    list.push(p);
    map.set(p.festival, list);
  }
  const groups: FestivalGroup[] = Array.from(map.entries()).map(([festival, posters]) => {
    const nextDate = getNextFestivalDate(festival);
    const dateLabel = nextDate.toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
    return { festival, posters, nextDate, dateLabel, isNext: false };
  });
  groups.sort((a, b) => a.nextDate.getTime() - b.nextDate.getTime() || a.festival.localeCompare(b.festival));
  if (groups.length > 0) groups[0].isNext = true;
  return groups;
}

export function FestivalCardPosterBrowser({
  selectedUrl,
  onSelect,
  maxHeightClass = "max-h-60",
}: {
  selectedUrl?: string;
  onSelect: (poster: PosterItem) => void;
  maxHeightClass?: string;
}) {
  const groups = useMemo(() => getSortedFestivalGroups(), []);
  const [openFestival, setOpenFestival] = useState<string | null>(null);

  const activeGroup = useMemo(
    () => (openFestival ? groups.find((g) => g.festival === openFestival) || null : null),
    [groups, openFestival]
  );

  if (activeGroup) {
    return (
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs"
            onClick={() => setOpenFestival(null)}
          >
            ← All Festivals
          </Button>
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-semibold">{activeGroup.festival}</span>
            <Badge variant="outline" className="text-[10px]">{activeGroup.dateLabel}</Badge>
            <Badge variant="secondary" className="text-[10px]">{activeGroup.posters.length} posters</Badge>
          </div>
        </div>
        <div className={`grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 ${maxHeightClass} overflow-y-auto pr-1`}>
          {activeGroup.posters.map((p) => {
            const selected = selectedUrl === p.url;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onSelect(p)}
                className={`group relative rounded-lg overflow-hidden border text-left transition-all ${
                  selected ? "border-primary ring-2 ring-primary" : "hover:border-primary/60"
                }`}
              >
                <div
                  className="w-full h-24 bg-muted"
                  style={{
                    backgroundImage: `url(${p.url})`,
                    backgroundSize: "cover",
                    backgroundPosition: "center",
                  }}
                />
                {selected && (
                  <div className="absolute top-1.5 right-1.5 bg-primary text-white rounded-full p-0.5 shadow">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className={`grid grid-cols-2 sm:grid-cols-3 gap-2.5 ${maxHeightClass} overflow-y-auto pr-1`}>
      {groups.map((g) => (
        <button
          key={g.festival}
          type="button"
          onClick={() => setOpenFestival(g.festival)}
          className="group relative rounded-lg overflow-hidden border text-left transition-all hover:border-primary hover:shadow-sm bg-background"
        >
          <div
            className="w-full h-20 bg-muted"
            style={{
              backgroundImage: `url(${g.posters[0]?.url || ""})`,
              backgroundSize: "cover",
              backgroundPosition: "center",
            }}
          />
          {g.isNext && (
            <Badge className="absolute top-1.5 left-1.5 bg-orange-500 hover:bg-orange-500 text-white text-[9px] px-1.5 py-0">
              Upcoming
            </Badge>
          )}
          <div className="p-2 flex items-center justify-between gap-1">
            <div className="min-w-0">
              <div className="text-xs font-semibold truncate">{g.festival}</div>
              <div className="text-[10px] text-muted-foreground">{g.dateLabel} • {g.posters.length} posters</div>
            </div>
          </div>
        </button>
      ))}
      {groups.length === 0 && (
        <div className="col-span-full py-6 text-center text-xs text-muted-foreground flex flex-col items-center gap-1">
          <ImageIcon className="h-6 w-6 opacity-40" />
          No posters found
        </div>
      )}
    </div>
  );
}

interface Props {
  orgName: string;
  orgLogoUrl?: string | null;
  defaultContactLine: string;
  channel?: "email" | "whatsapp";
  value: BrandedPosterSelection | null;
  onChange: (next: BrandedPosterSelection) => void;
}

export function CampaignPosterPicker({
  orgName,
  orgLogoUrl,
  defaultContactLine,
  channel = "email",
  value,
  onChange,
}: Props) {
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  const handleUploadCustomLogo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith("image/") || !value) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        onChange({ ...value, customLogoUrl: reader.result, showLogo: true });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const pickPoster = (poster: PosterItem) => {
    const companyName = value?.companyName || orgName || "Your Company";
    onChange({
      poster,
      companyName,
      showLogo: value ? value.showLogo : Boolean(orgLogoUrl),
      showCompanyName: value ? value.showCompanyName : true,
      showContactDetails: value ? value.showContactDetails : Boolean(defaultContactLine),
      contactLine: value ? value.contactLine : defaultContactLine,
      greetingText: `Hi {{name}},\n\nWishing you and everyone at {{company}} a very Happy ${poster.festival}! May this season bring joy, good health, and prosperity.\n\nWarm Regards,\nTeam ${companyName}`,
      subject: `Happy ${poster.festival} from ${companyName}!`,
      bgColor: value?.bgColor || "#f1f5f9",
    });
  };

  const handleUploadCustomPoster = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith("image/")) return;
    const url = URL.createObjectURL(file);
    pickPoster({
      id: `custom-${Date.now()}`,
      festival: "Custom Poster",
      name: file.name.replace(/\.[^.]+$/, ""),
      url,
    });
    e.target.value = "";
  };

  return (
    <div className="space-y-4">
      {/* Header + Upload Custom Poster */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted-foreground">
          Select a festival card (upcoming festivals shown first)
        </span>
        <div>
          <input
            ref={uploadInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleUploadCustomPoster}
          />
          <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={() => uploadInputRef.current?.click()}>
            <Upload className="h-3.5 w-3.5 mr-1.5" />
            Upload Poster
          </Button>
        </div>
      </div>

      {/* Festival-wise Cards sorted by upcoming date */}
      <FestivalCardPosterBrowser
        selectedUrl={value?.poster.url}
        onSelect={pickPoster}
      />

      {/* Branded Poster Customizer */}
      {value && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border rounded-lg p-3.5 bg-muted/20">
          {/* Live Branded Preview */}
          <div className="rounded-lg overflow-hidden border bg-white shadow-sm self-start">
            <div className="relative w-full aspect-square bg-slate-100">
              <div
                className="w-full h-full"
                style={{
                  backgroundImage: `url(${value.poster.url})`,
                  backgroundSize: "cover",
                  backgroundPosition: "center",
                }}
              />
              {value.showLogo && (value.customLogoUrl || orgLogoUrl) && (
                <div className="absolute top-2 right-2 bg-white/95 rounded-md px-2 py-1 shadow">
                  <img src={value.customLogoUrl || orgLogoUrl || ""} alt="Logo" className="h-7 max-w-[90px] object-contain" />
                </div>
              )}
            </div>
            {value.showCompanyName && (
              <div className="bg-slate-50 px-2 py-1.5 text-center font-bold text-slate-900 text-xs truncate">
                {value.companyName || "Your Company"}
              </div>
            )}
            {value.showContactDetails && value.contactLine && (
              <div className="bg-blue-900 text-white px-2 py-1 text-center text-[10px] truncate">
                {value.contactLine}
              </div>
            )}
          </div>

          {/* Controls */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <Badge variant="outline" className="text-[10px]">{value.poster.festival}</Badge>
              <span className="text-[10px] text-muted-foreground">Show on poster:</span>
            </div>
            <div className="grid grid-cols-1 gap-2 rounded-md border bg-background p-2.5">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-xs">Show Logo</Label>
                <div className="flex items-center gap-1.5">
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleUploadCustomLogo}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-6 px-2 text-[10px]"
                    onClick={() => logoInputRef.current?.click()}
                  >
                    <Upload className="h-3 w-3 mr-1" />
                    {value.customLogoUrl ? "Change" : "Upload Logo"}
                  </Button>
                  {value.customLogoUrl && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-6 px-1.5 text-[10px]"
                      onClick={() => onChange({ ...value, customLogoUrl: "" })}
                    >
                      Reset
                    </Button>
                  )}
                  <Switch
                    checked={value.showLogo}
                    onCheckedChange={(chk) => onChange({ ...value, showLogo: chk })}
                  />
                </div>
              </div>
              <div className="flex items-center justify-between">
                <Label className="text-xs">Show Company Name</Label>
                <Switch
                  checked={value.showCompanyName}
                  onCheckedChange={(chk) => onChange({ ...value, showCompanyName: chk })}
                />
              </div>
              <div className="flex items-center justify-between">
                <Label className="text-xs">Show Contact Details</Label>
                <Switch
                  checked={value.showContactDetails}
                  onCheckedChange={(chk) => onChange({ ...value, showContactDetails: chk })}
                />
              </div>
            </div>
            {value.showCompanyName && (
              <div className="space-y-1">
                <Label className="text-xs">Company Name (on poster)</Label>
                <Input
                  value={value.companyName}
                  onChange={(e) => onChange({ ...value, companyName: e.target.value })}
                  className="h-8 text-xs"
                />
              </div>
            )}
            {value.showContactDetails && (
              <div className="space-y-1">
                <Label className="text-xs">Footer Contact Line</Label>
                <Input
                  value={value.contactLine}
                  onChange={(e) => onChange({ ...value, contactLine: e.target.value })}
                  placeholder="Phone | Email | City"
                  className="h-8 text-xs"
                />
              </div>
            )}
            {channel === "email" && (
              <>
                <div className="space-y-1">
                  <Label className="text-xs">Email Subject</Label>
                  <Input
                    value={value.subject}
                    onChange={(e) => onChange({ ...value, subject: e.target.value })}
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Email Background Color</Label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={value.bgColor || "#f1f5f9"}
                      onChange={(e) => onChange({ ...value, bgColor: e.target.value })}
                      className="h-8 w-10 rounded border cursor-pointer bg-background"
                    />
                    <Input
                      value={value.bgColor || "#f1f5f9"}
                      onChange={(e) => onChange({ ...value, bgColor: e.target.value })}
                      className="h-8 text-xs font-mono flex-1"
                      placeholder="#f1f5f9"
                    />
                    {["#f1f5f9", "#ffffff", "#0f172a", "#fef3c7", "#fff1f2"].map((sw) => (
                      <button
                        key={sw}
                        type="button"
                        title={sw}
                        onClick={() => onChange({ ...value, bgColor: sw })}
                        className="h-6 w-6 rounded border shrink-0"
                        style={{ backgroundColor: sw }}
                      />
                    ))}
                  </div>
                </div>
              </>
            )}
            <div className="space-y-1">
              <Label className="text-xs">Greeting Message</Label>
              <Textarea
                rows={4}
                value={value.greetingText}
                onChange={(e) => onChange({ ...value, greetingText: e.target.value })}
                className="text-xs"
              />
              <p className="text-[10px] text-muted-foreground">Supports <code>{"{{name}}"}</code>, <code>{"{{company}}"}</code>, <code>{"{{city}}"}</code>, etc.</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
