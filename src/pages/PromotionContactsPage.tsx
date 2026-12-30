import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import * as XLSX from "xlsx";
import { supabase } from "@/integrations/supabase/client";
import { useAppStore } from "@/store/app-store";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Ban,
  CheckCircle2,
  Contact,
  Download,
  FileSpreadsheet,
  Mail,
  Pencil,
  Phone,
  Plus,
  Search,
  Send,
  Trash2,
  Upload,
  UserPlus,
  Users,
} from "lucide-react";

type ContactSource = "excel" | "manual" | "clients" | "leads" | "audience";
type ConsentStatus = "subscribed" | "unsubscribed" | "opted_out";

interface PromotionAudience {
  id: string;
  org_id: string;
  name: string;
  description: string | null;
  source: ContactSource;
  total_count: number;
  valid_count: number;
  created_at: string;
}

interface PromotionContact {
  id: string;
  org_id: string;
  audience_id: string | null;
  name: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  city: string | null;
  state: string | null;
  dob: string | null;
  custom_field: string | null;
  list_name: string | null;
  source: "manual" | "bulk" | "excel";
  consent_status: ConsentStatus;
  unsubscribed_at: string | null;
  notes: string | null;
  created_at: string;
}

interface MappedContact {
  name: string;
  email: string;
  phone: string;
  company: string;
  city: string;
  state: string;
  dob: string;
  custom_field: string;
  consent_status?: ConsentStatus;
}

interface InvalidRecord extends MappedContact {
  reason: string;
  rowNumber: number;
}

type FieldKey = "name" | "email" | "phone" | "company" | "city" | "state" | "dob" | "custom_field";

const FIELD_DEFS: { key: FieldKey; label: string; variable: string; patterns: RegExp[]; exact: string[] }[] = [
  {
    key: "name",
    label: "Name",
    variable: "{{name}}",
    exact: ["name", "full name", "fullname", "customer name", "client name", "contact name", "person name", "naam", "recipient name", "party name", "lead name"],
    patterns: [/\bname\b/, /customer|client|contact|person|recipient|lead|first name/],
  },
  {
    key: "email",
    label: "Email",
    variable: "{{email}}",
    exact: ["email", "email id", "emailid", "e mail", "e mail id", "email address", "mail", "mail id"],
    patterns: [/\be ?mail\b/, /\bmail\b/],
  },
  {
    key: "phone",
    label: "Mobile",
    variable: "{{mobile}}",
    exact: ["mobile", "mobile no", "mobile number", "mob", "mob no", "phone", "phone no", "phone number", "whatsapp", "whatsapp no", "whatsapp number", "contact no", "contact number", "cell", "cell no"],
    patterns: [/mobile|mob\b|whatsapp|cell|phone|\bph\b|telephone|\btel\b/, /contact.*(no|num|number)|number/],
  },
  {
    key: "company",
    label: "Company",
    variable: "{{company}}",
    exact: ["company", "company name", "firm", "firm name", "business", "business name", "organization", "org", "org name", "shop", "shop name"],
    patterns: [/company|firm|business|org|enterprise|store|shop|agency/],
  },
  {
    key: "city",
    label: "City",
    variable: "{{city}}",
    exact: ["city", "location", "town", "place", "district"],
    patterns: [/city|location|town|district/],
  },
  {
    key: "state",
    label: "State",
    variable: "{{state}}",
    exact: ["state", "province", "region"],
    patterns: [/state|province|region/],
  },
  {
    key: "dob",
    label: "Date of Birth",
    variable: "{{dob}}",
    exact: ["dob", "date of birth", "birth date", "birthdate", "birthday", "bday"],
    patterns: [/\bdob\b|birth|bday/],
  },
  {
    key: "custom_field",
    label: "Custom Field",
    variable: "{{custom_field}}",
    exact: ["custom", "custom field", "tag", "notes", "note", "remark", "remarks", "category", "segment", "reference"],
    patterns: [/custom|tag|note|remark|category|segment|extra/],
  },
];

const NONE_COL = "__none__";

function normalizeHeader(h: string): string {
  return String(h || "")
    .toLowerCase()
    .replace(/[_\-./\\()[\]:;,'"]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanEmail(val: unknown): string {
  return String(val ?? "").trim().toLowerCase();
}

function rawCleanPhone(val: unknown): string {
  const s = String(val ?? "").trim();
  if (!s) return "";
  if (/^\d+(\.\d+)?e[+-]?\d+$/i.test(s)) {
    const n = Number(s);
    if (Number.isFinite(n)) return Math.round(n).toString();
  }
  return s.replace(/\.0$/, "").replace(/[^\d+]/g, "");
}

function normalizePhone(val: string): string {
  const cleaned = rawCleanPhone(val);
  if (!cleaned) return "";
  const digits = cleaned.replace(/\D/g, "");
  // Normalize Indian 10-digit numbers to +91XXXXXXXXXX, or 0XXXXXXXXXX -> +91XXXXXXXXXX
  if (digits.length === 10 && /^[6-9]/.test(digits)) return `+91${digits}`;
  if (digits.length === 11 && digits.startsWith("0") && /^[6-9]/.test(digits.slice(1))) return `+91${digits.slice(1)}`;
  if (digits.length === 12 && digits.startsWith("91")) return `+${digits}`;
  if (cleaned.startsWith("+")) return cleaned;
  return digits;
}

function looksLikeEmail(v: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i.test(v.trim());
}

function looksLikePhone(v: string): boolean {
  const digits = v.replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15;
}

function detectAllColumns(headers: string[], sampleRows: string[][]): Record<FieldKey, number> {
  const result: Record<FieldKey, number> = {
    name: -1,
    email: -1,
    phone: -1,
    company: -1,
    city: -1,
    state: -1,
    dob: -1,
    custom_field: -1,
  };
  const used = new Set<number>();
  const normHeaders = headers.map(normalizeHeader);

  // Order matters: match email/phone/company before generic "name"
  const order: FieldKey[] = ["email", "phone", "company", "city", "state", "dob", "name", "custom_field"];

  for (const key of order) {
    const def = FIELD_DEFS.find((d) => d.key === key)!;
    let bestCol = -1;
    let bestScore = 0;
    normHeaders.forEach((h, i) => {
      if (!h || used.has(i)) return;
      if (key === "name" && /company|firm|business|org|list|file|city|state|country|product|item|last\s*name|surname/.test(h)) {
        return;
      }
      if (key === "phone" && /invoice|bill|order|gst|pan|sr|serial|\bid\b/.test(h)) {
        return;
      }
      let score = 0;
      if (def.exact.includes(h)) score = 100;
      else if (def.patterns[0]?.test(h)) score = 80;
      else if (def.patterns[1]?.test(h)) score = 55;
      if (score > bestScore) {
        bestScore = score;
        bestCol = i;
      }
    });
    if (bestCol !== -1) {
      result[key] = bestCol;
      used.add(bestCol);
    }
  }

  // Content sniffing fallbacks for email & phone
  const preview = sampleRows.slice(0, 25);
  if (result.email === -1 && preview.length > 0) {
    let bestHits = 0;
    for (let c = 0; c < headers.length; c++) {
      if (used.has(c)) continue;
      const hits = preview.filter((r) => looksLikeEmail(String(r[c] ?? ""))).length;
      if (hits > bestHits && hits >= Math.max(1, Math.floor(preview.length * 0.25))) {
        bestHits = hits;
        result.email = c;
      }
    }
    if (result.email !== -1) used.add(result.email);
  }
  if (result.phone === -1 && preview.length > 0) {
    let bestHits = 0;
    for (let c = 0; c < headers.length; c++) {
      if (used.has(c)) continue;
      const hits = preview.filter((r) => {
        const s = rawCleanPhone(r[c]);
        return looksLikePhone(s) && !String(r[c] ?? "").includes("@");
      }).length;
      if (hits > bestHits && hits >= Math.max(1, Math.floor(preview.length * 0.25))) {
        bestHits = hits;
        result.phone = c;
      }
    }
    if (result.phone !== -1) used.add(result.phone);
  }

  return result;
}

function parseBulkText(raw: string): MappedContact[] {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const out: MappedContact[] = [];

  for (const line of lines) {
    let parts: string[];
    if (line.includes("\t")) parts = line.split("\t");
    else if (line.includes(",")) parts = line.split(",");
    else if (line.includes(";")) parts = line.split(";");
    else if (line.includes("|")) parts = line.split("|");
    else parts = [line];

    parts = parts.map((p) => p.trim());
    if (parts.every((p) => !p)) continue;

    const joined = parts.map(normalizeHeader).join(" ");
    if (/\bname\b/.test(joined) && (/\bemail\b/.test(joined) || /\bmobile\b|\bphone\b/.test(joined))) {
      continue;
    }

    let name = "";
    let email = "";
    let phone = "";
    const extras: string[] = [];

    for (const part of parts) {
      if (!part) continue;
      if (!email && looksLikeEmail(part)) {
        email = cleanEmail(part);
      } else if (!phone && looksLikePhone(rawCleanPhone(part)) && !/[a-zA-Z]{2,}/.test(part)) {
        phone = rawCleanPhone(part);
      } else if (!name) {
        name = part;
      } else {
        extras.push(part);
      }
    }

    if (name || email || phone) {
      out.push({
        name,
        email,
        phone,
        company: extras[0] || "",
        city: extras[1] || "",
        state: extras[2] || "",
        dob: extras[3] || "",
        custom_field: extras.slice(4).join(" "),
      });
    }
  }
  return out;
}

export default function PromotionContactsPage() {
  const org = useAppStore((s) => s.organization);
  const navigate = useNavigate();

  const [audiences, setAudiences] = useState<PromotionAudience[]>([]);
  const [contacts, setContacts] = useState<PromotionContact[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [audienceFilter, setAudienceFilter] = useState("all");
  const [consentFilter, setConsentFilter] = useState("all");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // 5-Step Wizard state
  const [wizardOpen, setWizardOpen] = useState(false);
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [saving, setSaving] = useState(false);

  // Step 1
  const [audName, setAudName] = useState("");
  const [audDesc, setAudDesc] = useState("");
  const [source, setSource] = useState<ContactSource>("excel");

  // Step 2 — Excel
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [excelFileName, setExcelFileName] = useState("");
  const [workbook, setWorkbook] = useState<XLSX.WorkBook | null>(null);
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [selectedSheet, setSelectedSheet] = useState("");
  const [consentConfirmed, setConsentConfirmed] = useState(true);

  // Step 2 — Manual
  const [manualMode, setManualMode] = useState<"bulk" | "single">("bulk");
  const [bulkText, setBulkText] = useState("");
  const [singleForm, setSingleForm] = useState<MappedContact>({
    name: "",
    email: "",
    phone: "",
    company: "",
    city: "",
    state: "",
    dob: "",
    custom_field: "",
  });
  const [manualList, setManualList] = useState<MappedContact[]>([]);

  // Step 2 — Existing audience import
  const [sourceAudienceId, setSourceAudienceId] = useState("");

  // Shared parsed headers/rows for Step 3 mapping
  const [headers, setHeaders] = useState<string[]>([]);
  const [columnSamples, setColumnSamples] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<string[][]>([]);
  const [colMap, setColMap] = useState<Record<FieldKey, string>>({
    name: NONE_COL,
    email: NONE_COL,
    phone: NONE_COL,
    company: NONE_COL,
    city: NONE_COL,
    state: NONE_COL,
    dob: NONE_COL,
    custom_field: NONE_COL,
  });
  const [autoMatched, setAutoMatched] = useState<Record<FieldKey, boolean>>({
    name: false,
    email: false,
    phone: false,
    company: false,
    city: false,
    state: false,
    dob: false,
    custom_field: false,
  });

  // Step 4 — Validation toggles
  const [removeDuplicates, setRemoveDuplicates] = useState(true);
  const [skipInvalid, setSkipInvalid] = useState(true);
  const [normalizeMobiles, setNormalizeMobiles] = useState(true);

  // Step 5 — Success result
  const [createdAudience, setCreatedAudience] = useState<PromotionAudience | null>(null);
  const [importedCount, setImportedCount] = useState(0);

  // Edit Contact Dialog
  const [editContact, setEditContact] = useState<PromotionContact | null>(null);
  const [editForm, setEditForm] = useState<MappedContact & { consent_status: ConsentStatus; notes: string }>({
    name: "",
    email: "",
    phone: "",
    company: "",
    city: "",
    state: "",
    dob: "",
    custom_field: "",
    consent_status: "subscribed",
    notes: "",
  });

  const loadAll = async () => {
    if (!org?.id) return;
    setLoading(true);
    try {
      const [audRes, conRes] = await Promise.all([
        (supabase as any)
          .from("promotion_audiences")
          .select("*")
          .eq("org_id", org.id)
          .order("created_at", { ascending: false }),
        (supabase as any)
          .from("promotion_contacts")
          .select("*")
          .eq("org_id", org.id)
          .order("created_at", { ascending: false }),
      ]);
      if (audRes.error) throw audRes.error;
      if (conRes.error) throw conRes.error;
      setAudiences((audRes.data || []) as PromotionAudience[]);
      setContacts((conRes.data || []) as PromotionContact[]);
    } catch (e: any) {
      toast.error(e?.message || "Failed to load contact list");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [org?.id]);

  // Existing unsubscribed/opted-out sets for automatic exclusion
  const optedOutEmails = useMemo(() => {
    const s = new Set<string>();
    contacts.forEach((c) => {
      if ((c.consent_status === "unsubscribed" || c.consent_status === "opted_out") && c.email) {
        s.add(cleanEmail(c.email));
      }
    });
    return s;
  }, [contacts]);

  const optedOutPhones = useMemo(() => {
    const s = new Set<string>();
    contacts.forEach((c) => {
      if ((c.consent_status === "unsubscribed" || c.consent_status === "opted_out") && c.phone) {
        const p = normalizePhone(c.phone);
        if (p) s.add(p);
      }
    });
    return s;
  }, [contacts]);

  const stats = useMemo(
    () => ({
      total: contacts.length,
      subscribed: contacts.filter((c) => c.consent_status === "subscribed").length,
      withEmail: contacts.filter((c) => !!c.email?.trim()).length,
      withPhone: contacts.filter((c) => !!c.phone?.trim()).length,
      audiences: audiences.length,
    }),
    [contacts, audiences]
  );

  const audienceMap = useMemo(() => {
    const m = new Map<string, string>();
    audiences.forEach((a) => m.set(a.id, a.name));
    return m;
  }, [audiences]);

  const filteredContacts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return contacts.filter((c) => {
      if (audienceFilter !== "all" && c.audience_id !== audienceFilter) return false;
      if (consentFilter !== "all" && c.consent_status !== consentFilter) return false;
      if (!q) return true;
      return (
        (c.name || "").toLowerCase().includes(q) ||
        (c.email || "").toLowerCase().includes(q) ||
        (c.phone || "").toLowerCase().includes(q) ||
        (c.company || "").toLowerCase().includes(q) ||
        (c.city || "").toLowerCase().includes(q) ||
        (c.state || "").toLowerCase().includes(q) ||
        (c.list_name || "").toLowerCase().includes(q)
      );
    });
  }, [contacts, search, audienceFilter, consentFilter]);

  const resetWizard = () => {
    setStep(1);
    setAudName("");
    setAudDesc("");
    setSource("excel");
    setExcelFileName("");
    setWorkbook(null);
    setSheetNames([]);
    setSelectedSheet("");
    setConsentConfirmed(true);
    setBulkText("");
    setManualList([]);
    setSingleForm({ name: "", email: "", phone: "", company: "", city: "", state: "", dob: "", custom_field: "" });
    setSourceAudienceId("");
    setHeaders([]);
    setRawRows([]);
    setColMap({ name: NONE_COL, email: NONE_COL, phone: NONE_COL, company: NONE_COL, city: NONE_COL, state: NONE_COL, dob: NONE_COL, custom_field: NONE_COL });
    setAutoMatched({ name: false, email: false, phone: false, company: false, city: false, state: false, dob: false, custom_field: false });
    setRemoveDuplicates(true);
    setSkipInvalid(true);
    setNormalizeMobiles(true);
    setCreatedAudience(null);
    setImportedCount(0);
  };

  const openWizard = (defaultSource: ContactSource = "excel") => {
    resetWizard();
    setSource(defaultSource);
    setWizardOpen(true);
  };

  const loadMatrixIntoMapping = (headerRow: string[], dataRows: string[][]) => {
    const detected = detectAllColumns(headerRow, dataRows);
    const previewSlice = dataRows.slice(0, 50);
    const samples = headerRow.map((_, idx) => {
      for (let r = 0; r < previewSlice.length; r++) {
        const val = String(previewSlice[r]?.[idx] ?? "").trim();
        if (val) return val.slice(0, 28);
      }
      return "";
    });
    setHeaders(headerRow);
    setColumnSamples(samples);
    setRawRows(dataRows);
    setColMap({
      name: detected.name >= 0 ? String(detected.name) : NONE_COL,
      email: detected.email >= 0 ? String(detected.email) : NONE_COL,
      phone: detected.phone >= 0 ? String(detected.phone) : NONE_COL,
      company: detected.company >= 0 ? String(detected.company) : NONE_COL,
      city: detected.city >= 0 ? String(detected.city) : NONE_COL,
      state: detected.state >= 0 ? String(detected.state) : NONE_COL,
      dob: detected.dob >= 0 ? String(detected.dob) : NONE_COL,
      custom_field: detected.custom_field >= 0 ? String(detected.custom_field) : NONE_COL,
    });
    setAutoMatched({
      name: detected.name >= 0,
      email: detected.email >= 0,
      phone: detected.phone >= 0,
      company: detected.company >= 0,
      city: detected.city >= 0,
      state: detected.state >= 0,
      dob: detected.dob >= 0,
      custom_field: detected.custom_field >= 0,
    });
  };

  const parseSheet = (wb: XLSX.WorkBook, sheetName: string) => {
    const ws = wb.Sheets[sheetName];
    if (!ws) return;

    // Sparse O(populated cells) parser — completely avoids hanging on Excel sheets with giant !ref ranges (e.g. A1:XFD1048576)
    const rowMap = new Map<number, Map<number, string>>();
    const activeCols = new Set<number>();

    const keys = Object.keys(ws);
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      if (key.charCodeAt(0) === 33) continue; // skip '!ref', '!merges', etc.
      const cell = ws[key];
      if (!cell || cell.v === undefined || cell.v === null) continue;
      const text = String(cell.w !== undefined ? cell.w : cell.v).trim();
      if (!text) continue;

      const decoded = XLSX.utils.decode_cell(key);
      if (decoded.c > 250) continue; // ignore stray far-right garbage cells
      activeCols.add(decoded.c);
      let cols = rowMap.get(decoded.r);
      if (!cols) {
        cols = new Map<number, string>();
        rowMap.set(decoded.r, cols);
      }
      cols.set(decoded.c, text);
    }

    if (rowMap.size === 0 || activeCols.size === 0) {
      setHeaders([]);
      setColumnSamples([]);
      setRawRows([]);
      toast.warning(`Sheet "${sheetName}" is empty`);
      return;
    }

    const sortedRows = Array.from(rowMap.keys()).sort((a, b) => a - b);
    const sortedCols = Array.from(activeCols).sort((a, b) => a - b).slice(0, 100);

    const firstRow = rowMap.get(sortedRows[0])!;
    const headerRow = sortedCols.map((c, idx) => firstRow.get(c) || `Column ${idx + 1}`);
    const dataRows = sortedRows.slice(1).map((r) => {
      const cols = rowMap.get(r)!;
      return sortedCols.map((c) => cols.get(c) || "");
    });

    loadMatrixIntoMapping(headerRow, dataRows);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const t = toast.loading(`Reading ${file.name}...`);
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, {
        type: "array",
        cellStyles: false,
        cellFormula: false,
        cellNF: false,
        cellHTML: false,
        sheetStubs: false,
        dense: false,
      });
      setExcelFileName(file.name);
      setWorkbook(wb);
      setSheetNames(wb.SheetNames);
      const first = wb.SheetNames[0] || "";
      setSelectedSheet(first);
      if (first) parseSheet(wb, first);
      toast.dismiss(t);
    } catch (err: any) {
      toast.dismiss(t);
      toast.error(err?.message || "Invalid file. Please upload .xlsx, .xls, or .csv");
    } finally {
      e.target.value = "";
    }
  };

  const handleDownloadSample = () => {
    const ws = XLSX.utils.json_to_sheet([
      { Name: "Rahul Sharma", Email: "rahul@example.com", Mobile: "9876543210", Company: "ABC Traders", City: "Delhi", State: "Delhi", DOB: "1992-05-14", "Custom Field": "VIP" },
      { Name: "Priya Singh", Email: "priya@example.com", Mobile: "8765432109", Company: "XYZ Ltd", City: "Mumbai", State: "Maharashtra", DOB: "1995-08-22", "Custom Field": "Expo" },
      { Name: "Aman Gupta", Email: "aman@example.com", Mobile: "7654321098", Company: "Gupta Store", City: "Jaipur", State: "Rajasthan", DOB: "1990-01-10", "Custom Field": "Regular" },
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Contacts");
    XLSX.writeFile(wb, "sample-audience-contacts.xlsx");
  };

  const handleAddSingleToManual = () => {
    if (!singleForm.name.trim() && !singleForm.email.trim() && !singleForm.phone.trim()) {
      toast.error("Enter Name, Email, or Mobile");
      return;
    }
    setManualList((prev) => [...prev, { ...singleForm }]);
    setSingleForm({ name: "", email: "", phone: "", company: "", city: "", state: "", dob: "", custom_field: "" });
    toast.success("Added to list");
  };

  // Load rows when moving from Step 2 -> Step 3 (or Step 4 directly for non-excel sources)
  const handleStep2Continue = async () => {
    if (!org?.id) return;
    if (source === "excel") {
      if (!workbook || rawRows.length === 0) {
        toast.error("Please upload an Excel or CSV file with data rows");
        return;
      }
      setStep(3);
      return;
    }
    if (source === "manual") {
      const bulkParsed = bulkText.trim() ? parseBulkText(bulkText) : [];
      const combined = [...manualList, ...bulkParsed];
      if (combined.length === 0) {
        toast.error("Add at least one contact manually or paste contacts in bulk");
        return;
      }
      const hdrs = ["Name", "Email", "Mobile", "Company", "City", "State", "DOB", "Custom Field"];
      const rows = combined.map((c) => [c.name, c.email, c.phone, c.company, c.city, c.state, c.dob, c.custom_field]);
      loadMatrixIntoMapping(hdrs, rows);
      setStep(4);
      return;
    }
    if (source === "clients") {
      const { data, error } = await supabase
        .from("clients")
        .select("display_name,email,phone,company_name,billing_address")
        .eq("org_id", org.id);
      if (error) return toast.error(error.message);
      if (!data || data.length === 0) return toast.error("No customers found");
      const hdrs = ["Name", "Email", "Mobile", "Company", "City", "State", "DOB", "Custom Field"];
      const rows = data.map((c: any) => {
        const addr = c.billing_address && typeof c.billing_address === "object" ? c.billing_address : {};
        return [c.display_name || "", c.email || "", c.phone || "", c.company_name || "", addr.city || "", addr.state || "", "", ""];
      });
      loadMatrixIntoMapping(hdrs, rows);
      setStep(4);
      return;
    }
    if (source === "leads") {
      const { data, error } = await (supabase as any)
        .from("leads")
        .select("name,email,phone,company,city,state,notes")
        .eq("org_id", org.id);
      if (error) return toast.error(error.message);
      if (!data || data.length === 0) return toast.error("No CRM leads found");
      const hdrs = ["Name", "Email", "Mobile", "Company", "City", "State", "DOB", "Custom Field"];
      const rows = data.map((l: any) => [l.name || "", l.email || "", l.phone || "", l.company || "", l.city || "", l.state || "", "", l.notes || ""]);
      loadMatrixIntoMapping(hdrs, rows);
      setStep(4);
      return;
    }
    if (source === "audience") {
      if (!sourceAudienceId) return toast.error("Select a previous audience");
      const prevRows = contacts.filter((c) => c.audience_id === sourceAudienceId);
      if (prevRows.length === 0) return toast.error("Selected audience has no contacts");
      const hdrs = ["Name", "Email", "Mobile", "Company", "City", "State", "DOB", "Custom Field"];
      const rows = prevRows.map((c) => [c.name || "", c.email || "", c.phone || "", c.company || "", c.city || "", c.state || "", c.dob || "", c.custom_field || ""]);
      loadMatrixIntoMapping(hdrs, rows);
      setStep(4);
    }
  };

  // Step 4: Automatic Data Validation (only compute when on Step 4+ so Steps 1-3 stay instant)
  const validation = useMemo(() => {
    if (step < 4 || rawRows.length === 0) {
      return {
        total: rawRows.length,
        valid: [] as MappedContact[],
        invalidRecords: [] as InvalidRecord[],
        duplicateCount: 0,
        invalidEmailCount: 0,
        missingContactCount: 0,
        unsubscribedCount: 0,
      };
    }
    const getVal = (row: string[], key: FieldKey) => {
      const idx = colMap[key];
      if (idx === NONE_COL) return "";
      return String(row[Number(idx)] ?? "").trim();
    };

    const valid: MappedContact[] = [];
    const invalidRecords: InvalidRecord[] = [];
    let duplicateCount = 0;
    let invalidEmailCount = 0;
    let missingContactCount = 0;
    let unsubscribedCount = 0;

    const seenEmails = new Set<string>();
    const seenPhones = new Set<string>();

    rawRows.forEach((row, i) => {
      const rowNumber = i + 2; // 1-based Excel row with header at 1
      const name = getVal(row, "name");
      const email = cleanEmail(getVal(row, "email"));
      const rawPhone = getVal(row, "phone");
      const phone = normalizeMobiles ? normalizePhone(rawPhone) : rawCleanPhone(rawPhone);
      const company = getVal(row, "company");
      const city = getVal(row, "city");
      const state = getVal(row, "state");
      const dob = getVal(row, "dob");
      const custom_field = getVal(row, "custom_field");

      const rec: MappedContact = { name, email, phone, company, city, state, dob, custom_field };

      // 1) Missing both Email & Mobile
      if (!email && !phone) {
        missingContactCount++;
        invalidRecords.push({ ...rec, rowNumber, reason: "Missing Email and Mobile" });
        if (!skipInvalid) valid.push(rec);
        return;
      }

      // 2) Invalid email format (if email is present)
      if (email && !looksLikeEmail(email)) {
        invalidEmailCount++;
        invalidRecords.push({ ...rec, rowNumber, reason: "Invalid Email Format" });
        if (!skipInvalid) valid.push({ ...rec, email: "" });
        return;
      }

      // 3) Unsubscribed / Opted-out check
      const isOptedOut =
        (email && optedOutEmails.has(email)) ||
        (phone && optedOutPhones.has(normalizePhone(phone)));
      if (isOptedOut) {
        unsubscribedCount++;
        invalidRecords.push({ ...rec, rowNumber, reason: "Unsubscribed / Opted Out" });
        return;
      }

      // 4) Duplicate check (within this import batch)
      const isDupe =
        (email && seenEmails.has(email)) ||
        (phone && seenPhones.has(phone));
      if (isDupe) {
        duplicateCount++;
        invalidRecords.push({ ...rec, rowNumber, reason: "Duplicate Contact" });
        if (!removeDuplicates) valid.push(rec);
        return;
      }

      if (email) seenEmails.add(email);
      if (phone) seenPhones.add(phone);
      valid.push(rec);
    });

    return {
      total: rawRows.length,
      valid,
      invalidRecords,
      duplicateCount,
      invalidEmailCount,
      missingContactCount,
      unsubscribedCount,
    };
  }, [step, rawRows, colMap, removeDuplicates, skipInvalid, normalizeMobiles, optedOutEmails, optedOutPhones]);

  const handleDownloadErrorReport = () => {
    if (validation.invalidRecords.length === 0) {
      toast.info("No error or skipped rows to download");
      return;
    }
    const ws = XLSX.utils.json_to_sheet(
      validation.invalidRecords.map((r) => ({
        Row: r.rowNumber,
        Reason: r.reason,
        Name: r.name,
        Email: r.email,
        Mobile: r.phone,
        Company: r.company,
        City: r.city,
        State: r.state,
        DOB: r.dob,
        "Custom Field": r.custom_field,
      }))
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Error Report");
    XLSX.writeFile(wb, `audience-error-report.xlsx`);
  };

  const handleImportAudience = async () => {
    if (!org?.id) return;
    if (validation.valid.length === 0) {
      toast.error("No valid contacts to import");
      return;
    }
    setSaving(true);
    try {
      const { data: aud, error: audErr } = await (supabase as any)
        .from("promotion_audiences")
        .insert({
          org_id: org.id,
          name: audName.trim(),
          description: audDesc.trim() || null,
          source,
          total_count: validation.total,
          valid_count: validation.valid.length,
        })
        .select()
        .single();
      if (audErr || !aud) throw audErr || new Error("Failed to create audience");

      const contactSource: "excel" | "manual" | "bulk" = source === "excel" ? "excel" : source === "manual" ? "manual" : "bulk";
      const payload = validation.valid.map((r) => ({
        org_id: org.id,
        audience_id: aud.id,
        name: r.name || "",
        email: r.email || null,
        phone: r.phone || null,
        company: r.company || null,
        city: r.city || null,
        state: r.state || null,
        dob: r.dob || null,
        custom_field: r.custom_field || null,
        list_name: aud.name,
        source: contactSource,
        consent_status: "subscribed",
      }));

      for (let i = 0; i < payload.length; i += 250) {
        const { error: insErr } = await (supabase as any)
          .from("promotion_contacts")
          .insert(payload.slice(i, i + 250));
        if (insErr) throw insErr;
      }

      setCreatedAudience(aud as PromotionAudience);
      setImportedCount(validation.valid.length);
      setStep(5);
      await loadAll();
    } catch (e: any) {
      toast.error(e?.message || "Failed to import audience");
    } finally {
      setSaving(false);
    }
  };

  const toggleConsent = async (c: PromotionContact) => {
    const next: ConsentStatus = c.consent_status === "subscribed" ? "unsubscribed" : "subscribed";
    try {
      const { error } = await (supabase as any)
        .from("promotion_contacts")
        .update({
          consent_status: next,
          unsubscribed_at: next === "unsubscribed" ? new Date().toISOString() : null,
        })
        .eq("id", c.id);
      if (error) throw error;
      toast.success(next === "unsubscribed" ? "Marked as Unsubscribed (excluded from campaigns)" : "Re-subscribed");
      await loadAll();
    } catch (err: any) {
      toast.error(err?.message || "Failed to update consent");
    }
  };

  const handleDeleteOne = async (id: string) => {
    if (!confirm("Delete this contact?")) return;
    try {
      const { error } = await (supabase as any).from("promotion_contacts").delete().eq("id", id);
      if (error) throw error;
      toast.success("Contact deleted");
      await loadAll();
    } catch (err: any) {
      toast.error(err?.message || "Failed to delete");
    }
  };

  const handleDeleteSelected = async () => {
    if (selectedIds.size === 0) return;
    if (!confirm(`Delete ${selectedIds.size} selected contacts?`)) return;
    try {
      const ids = Array.from(selectedIds);
      for (let i = 0; i < ids.length; i += 200) {
        const { error } = await (supabase as any).from("promotion_contacts").delete().in("id", ids.slice(i, i + 200));
        if (error) throw error;
      }
      toast.success(`Deleted ${ids.length} contacts`);
      setSelectedIds(new Set());
      await loadAll();
    } catch (err: any) {
      toast.error(err?.message || "Failed to delete");
    }
  };

  const openEdit = (c: PromotionContact) => {
    setEditContact(c);
    setEditForm({
      name: c.name || "",
      email: c.email || "",
      phone: c.phone || "",
      company: c.company || "",
      city: c.city || "",
      state: c.state || "",
      dob: c.dob || "",
      custom_field: c.custom_field || "",
      consent_status: c.consent_status || "subscribed",
      notes: c.notes || "",
    });
  };

  const handleSaveEdit = async () => {
    if (!editContact) return;
    const email = cleanEmail(editForm.email);
    if (email && !looksLikeEmail(email)) return toast.error("Invalid email format");
    setSaving(true);
    try {
      const { error } = await (supabase as any)
        .from("promotion_contacts")
        .update({
          name: editForm.name.trim(),
          email: email || null,
          phone: normalizePhone(editForm.phone) || null,
          company: editForm.company.trim() || null,
          city: editForm.city.trim() || null,
          state: editForm.state.trim() || null,
          dob: editForm.dob.trim() || null,
          custom_field: editForm.custom_field.trim() || null,
          consent_status: editForm.consent_status,
          unsubscribed_at: editForm.consent_status === "subscribed" ? null : new Date().toISOString(),
          notes: editForm.notes.trim() || null,
        })
        .eq("id", editContact.id);
      if (error) throw error;
      toast.success("Contact updated");
      setEditContact(null);
      await loadAll();
    } catch (err: any) {
      toast.error(err?.message || "Failed to update");
    } finally {
      setSaving(false);
    }
  };

  const handleExportExcel = () => {
    if (filteredContacts.length === 0) return toast.error("No contacts to export");
    const ws = XLSX.utils.json_to_sheet(
      filteredContacts.map((c) => ({
        Name: c.name || "",
        Email: c.email || "",
        Mobile: c.phone || "",
        Company: c.company || "",
        City: c.city || "",
        State: c.state || "",
        DOB: c.dob || "",
        "Custom Field": c.custom_field || "",
        Audience: (c.audience_id && audienceMap.get(c.audience_id)) || c.list_name || "General",
        Consent: c.consent_status,
      }))
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Contact List");
    XLSX.writeFile(wb, "promotion-contact-list.xlsx");
  };

  const allFilteredSelected = filteredContacts.length > 0 && filteredContacts.every((c) => selectedIds.has(c.id));

  const STEP_LABELS = ["Create Audience", "Source", "Column Mapping", "Validation", "Done"];

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Contact className="h-6 w-6 text-primary" />
            Contact List & Audiences
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Create targeted audiences from Excel/CSV, manual entry, Customers, CRM Leads, or previous audiences with smart mapping & automatic validation.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={handleExportExcel} disabled={filteredContacts.length === 0}>
            <Download className="h-4 w-4 mr-2" />
            Export Excel
          </Button>
          <Button onClick={() => openWizard("excel")}>
            <Plus className="h-4 w-4 mr-2" />
            Create Audience
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-primary/10 text-primary"><Users className="h-5 w-5" /></div>
            <div>
              <p className="text-xs text-muted-foreground">Total Contacts</p>
              <p className="text-2xl font-bold">{stats.total}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-emerald-500/10 text-emerald-600"><CheckCircle2 className="h-5 w-5" /></div>
            <div>
              <p className="text-xs text-muted-foreground">Subscribed</p>
              <p className="text-2xl font-bold">{stats.subscribed}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-blue-500/10 text-blue-600"><Mail className="h-5 w-5" /></div>
            <div>
              <p className="text-xs text-muted-foreground">With Email</p>
              <p className="text-2xl font-bold">{stats.withEmail}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-amber-500/10 text-amber-600"><Phone className="h-5 w-5" /></div>
            <div>
              <p className="text-xs text-muted-foreground">Audiences</p>
              <p className="text-2xl font-bold">{stats.audiences}</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Contacts Table Card */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-1 flex-wrap gap-2">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Search name, email, mobile, company, city..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-9"
                />
              </div>
              <Select value={audienceFilter} onValueChange={setAudienceFilter}>
                <SelectTrigger className="w-52"><SelectValue placeholder="Filter by Audience" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Audiences ({contacts.length})</SelectItem>
                  {audiences.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.name} ({a.valid_count})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={consentFilter} onValueChange={setConsentFilter}>
                <SelectTrigger className="w-40"><SelectValue placeholder="Consent" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Status</SelectItem>
                  <SelectItem value="subscribed">Subscribed</SelectItem>
                  <SelectItem value="unsubscribed">Unsubscribed</SelectItem>
                  <SelectItem value="opted_out">Opted Out</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {selectedIds.size > 0 && (
              <Button variant="destructive" size="sm" onClick={handleDeleteSelected}>
                <Trash2 className="h-4 w-4 mr-1.5" />
                Delete ({selectedIds.size})
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="py-12 text-center text-sm text-muted-foreground">Loading contacts...</div>
          ) : filteredContacts.length === 0 ? (
            <div className="py-14 px-4 text-center space-y-3">
              <Contact className="h-10 w-10 mx-auto text-muted-foreground/50" />
              <div>
                <p className="font-medium">No contacts found</p>
                <p className="text-sm text-muted-foreground mt-1">
                  Click "+ Create Audience" to import via Excel/CSV, manual entry, Customers, CRM Leads, or a previous audience.
                </p>
              </div>
              <Button onClick={() => openWizard("excel")}>
                <Plus className="h-4 w-4 mr-2" />
                Create Audience
              </Button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10">
                      <Checkbox
                        checked={allFilteredSelected}
                        onCheckedChange={() => setSelectedIds(allFilteredSelected ? new Set() : new Set(filteredContacts.map((c) => c.id)))}
                      />
                    </TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>Mobile</TableHead>
                    <TableHead>Company / City</TableHead>
                    <TableHead>Audience</TableHead>
                    <TableHead>Consent</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredContacts.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell>
                        <Checkbox
                          checked={selectedIds.has(c.id)}
                          onCheckedChange={() => {
                            const next = new Set(selectedIds);
                            if (next.has(c.id)) next.delete(c.id);
                            else next.add(c.id);
                            setSelectedIds(next);
                          }}
                        />
                      </TableCell>
                      <TableCell className="font-medium">{c.name || "—"}</TableCell>
                      <TableCell>{c.email || "—"}</TableCell>
                      <TableCell>{c.phone || "—"}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {[c.company, c.city, c.state].filter(Boolean).join(" • ") || "—"}
                      </TableCell>
                      <TableCell>
                        <Badge variant="secondary">
                          {(c.audience_id && audienceMap.get(c.audience_id)) || c.list_name || "General"}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={
                            c.consent_status === "subscribed"
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700 cursor-pointer"
                              : "border-slate-300 bg-slate-100 text-slate-700 cursor-pointer"
                          }
                          onClick={() => toggleConsent(c)}
                          title="Click to toggle consent status"
                        >
                          {c.consent_status === "subscribed" ? "Subscribed" : "Unsubscribed"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right space-x-1">
                        <Button variant="ghost" size="icon" onClick={() => toggleConsent(c)} title="Toggle Subscribe/Unsubscribe">
                          <Ban className="h-4 w-4 text-slate-500" />
                        </Button>
                        <Button variant="ghost" size="icon" onClick={() => openEdit(c)}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="icon" onClick={() => handleDeleteOne(c.id)}>
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 5-STEP CREATE AUDIENCE WIZARD */}
      <Dialog open={wizardOpen} onOpenChange={setWizardOpen}>
        <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between gap-2">
              <span>{step === 5 ? "Audience Created" : "Create Audience"}</span>
              <span className="text-xs font-normal text-muted-foreground">Step {step} of 5</span>
            </DialogTitle>
            {/* Step Progress Bar */}
            <div className="flex items-center gap-1 pt-2">
              {STEP_LABELS.map((lbl, idx) => {
                const n = idx + 1;
                const active = step === n;
                const done = step > n;
                return (
                  <div key={lbl} className="flex-1">
                    <div className={`h-1.5 rounded-full transition-colors ${done ? "bg-emerald-500" : active ? "bg-primary" : "bg-muted"}`} />
                    <div className={`text-[10px] mt-1 truncate ${active ? "font-semibold text-primary" : "text-muted-foreground"}`}>
                      {n}. {lbl}
                    </div>
                  </div>
                );
              })}
            </div>
          </DialogHeader>

          {/* STEP 1 — CREATE AUDIENCE */}
          {step === 1 && (
            <div className="space-y-4 py-2">
              <div className="space-y-1.5">
                <Label>Audience Name *</Label>
                <Input
                  value={audName}
                  onChange={(e) => setAudName(e.target.value)}
                  placeholder="New Year Campaign Leads"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Description</Label>
                <Input
                  value={audDesc}
                  onChange={(e) => setAudDesc(e.target.value)}
                  placeholder="Customers collected from expo"
                />
              </div>
              <div className="space-y-2">
                <Label>Select Contact Source</Label>
                <RadioGroup value={source} onValueChange={(v) => setSource(v as ContactSource)} className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {[
                    { value: "excel", title: "Upload Excel / CSV", desc: ".xlsx, .xls, or .csv with smart mapping" },
                    { value: "manual", title: "Add Contacts Manually", desc: "One by one or bulk paste" },
                    { value: "clients", title: "Import from Customers", desc: "Use existing Accounting clients" },
                    { value: "leads", title: "Import from CRM Leads", desc: "Use existing CRM leads" },
                    { value: "audience", title: "Import from Previous Audience", desc: "Copy contacts from a saved audience" },
                  ].map((opt) => (
                    <label
                      key={opt.value}
                      className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                        source === opt.value ? "border-primary bg-primary/5" : "hover:bg-muted/40"
                      }`}
                    >
                      <RadioGroupItem value={opt.value} className="mt-0.5" />
                      <div>
                        <div className="text-sm font-medium">{opt.title}</div>
                        <div className="text-xs text-muted-foreground">{opt.desc}</div>
                      </div>
                    </label>
                  ))}
                </RadioGroup>
              </div>
              <DialogFooter className="pt-2">
                <Button variant="outline" onClick={() => setWizardOpen(false)}>Cancel</Button>
                <Button
                  onClick={() => {
                    if (!audName.trim()) return toast.error("Audience Name is required");
                    setStep(2);
                  }}
                >
                  Continue <ArrowRight className="h-4 w-4 ml-1.5" />
                </Button>
              </DialogFooter>
            </div>
          )}

          {/* STEP 2 — SOURCE INPUT */}
          {step === 2 && (
            <div className="space-y-4 py-2">
              {source === "excel" && (
                <>
                  <div className="border-2 border-dashed rounded-xl p-6 text-center space-y-2 bg-muted/20">
                    <input ref={fileInputRef} type="file" accept=".xlsx,.xls,.csv" onChange={handleFileChange} className="hidden" />
                    <FileSpreadsheet className="h-10 w-10 mx-auto text-primary" />
                    <div className="text-sm font-medium">
                      {excelFileName ? `Uploaded: ${excelFileName} (${rawRows.length} rows)` : "Upload Excel (.xlsx, .xls) or CSV file"}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Columns are optional — Email is required for Email campaigns and Mobile is required for WhatsApp campaigns.
                    </p>
                    <div className="flex flex-wrap justify-center gap-2 pt-2">
                      <Button type="button" onClick={() => fileInputRef.current?.click()}>
                        <Upload className="h-4 w-4 mr-2" />
                        {excelFileName ? "Replace File" : "Choose Excel / CSV"}
                      </Button>
                      <Button type="button" variant="outline" onClick={handleDownloadSample}>
                        <Download className="h-4 w-4 mr-2" />
                        Download Sample Excel
                      </Button>
                    </div>
                  </div>
                  {sheetNames.length > 1 && (
                    <div className="space-y-1.5">
                      <Label>Select Excel Sheet / Tab</Label>
                      <Select value={selectedSheet} onValueChange={(s) => { setSelectedSheet(s); if (workbook) parseSheet(workbook, s); }}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {sheetNames.map((sn) => <SelectItem key={sn} value={sn}>{sn}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                  <label className="flex items-start gap-2.5 text-xs bg-muted/30 p-3 rounded-lg border cursor-pointer">
                    <Checkbox checked={consentConfirmed} onCheckedChange={(v) => setConsentConfirmed(Boolean(v))} className="mt-0.5" />
                    <span>
                      I confirm these contacts have marketing consent. Unsubscribed / opted-out contacts will be automatically excluded during validation and sending.
                    </span>
                  </label>
                </>
              )}

              {source === "manual" && (
                <Tabs value={manualMode} onValueChange={(v) => setManualMode(v as any)}>
                  <TabsList className="grid w-full grid-cols-2">
                    <TabsTrigger value="bulk"><UserPlus className="h-4 w-4 mr-1.5" /> Bulk Paste</TabsTrigger>
                    <TabsTrigger value="single"><Plus className="h-4 w-4 mr-1.5" /> One by One</TabsTrigger>
                  </TabsList>
                  <TabsContent value="bulk" className="space-y-2 pt-3">
                    <Label>Paste Contacts (one per line)</Label>
                    <Textarea
                      rows={6}
                      value={bulkText}
                      onChange={(e) => setBulkText(e.target.value)}
                      placeholder={`Rahul Sharma, rahul@example.com, 9876543210, ABC Traders, Delhi\nPriya Singh, priya@example.com, 8765432109, XYZ Ltd, Mumbai`}
                      className="font-mono text-xs"
                    />
                    <p className="text-xs text-muted-foreground">Supports comma, tab (Excel copy-paste), semicolon, or pipe.</p>
                  </TabsContent>
                  <TabsContent value="single" className="space-y-3 pt-3">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <Input placeholder="Name" value={singleForm.name} onChange={(e) => setSingleForm({ ...singleForm, name: e.target.value })} />
                      <Input placeholder="Email" value={singleForm.email} onChange={(e) => setSingleForm({ ...singleForm, email: e.target.value })} />
                      <Input placeholder="Mobile" value={singleForm.phone} onChange={(e) => setSingleForm({ ...singleForm, phone: e.target.value })} />
                      <Input placeholder="Company" value={singleForm.company} onChange={(e) => setSingleForm({ ...singleForm, company: e.target.value })} />
                      <Input placeholder="City" value={singleForm.city} onChange={(e) => setSingleForm({ ...singleForm, city: e.target.value })} />
                      <Input placeholder="State" value={singleForm.state} onChange={(e) => setSingleForm({ ...singleForm, state: e.target.value })} />
                      <Input placeholder="DOB" value={singleForm.dob} onChange={(e) => setSingleForm({ ...singleForm, dob: e.target.value })} />
                      <Button type="button" onClick={handleAddSingleToManual}><Plus className="h-4 w-4 mr-1" /> Add</Button>
                    </div>
                    {manualList.length > 0 && (
                      <div className="border rounded-md p-2 text-xs space-y-1 max-h-36 overflow-y-auto">
                        {manualList.map((m, idx) => (
                          <div key={idx} className="flex justify-between items-center py-0.5 border-b last:border-0">
                            <span>{m.name || "—"} • {m.email || "—"} • {m.phone || "—"}</span>
                            <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setManualList(manualList.filter((_, j) => j !== idx))}>
                              <Trash2 className="h-3 w-3 text-destructive" />
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                  </TabsContent>
                </Tabs>
              )}

              {source === "clients" && (
                <Card className="bg-muted/20">
                  <CardContent className="p-4 text-sm">
                    We will fetch all <strong>Customers</strong> from your Accounting module and run automatic validation & duplicate/opt-out checks in the next step.
                  </CardContent>
                </Card>
              )}

              {source === "leads" && (
                <Card className="bg-muted/20">
                  <CardContent className="p-4 text-sm">
                    We will fetch all <strong>CRM Leads</strong> (including name, email, phone, company, city, state) and validate them in the next step.
                  </CardContent>
                </Card>
              )}

              {source === "audience" && (
                <div className="space-y-2">
                  <Label>Choose Previous Audience</Label>
                  <Select value={sourceAudienceId} onValueChange={setSourceAudienceId}>
                    <SelectTrigger><SelectValue placeholder="Select saved audience..." /></SelectTrigger>
                    <SelectContent>
                      {audiences.map((a) => (
                        <SelectItem key={a.id} value={a.id}>{a.name} ({a.valid_count} contacts)</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              <DialogFooter className="pt-2">
                <Button variant="outline" onClick={() => setStep(1)}><ArrowLeft className="h-4 w-4 mr-1.5" /> Back</Button>
                <Button onClick={handleStep2Continue}>
                  Continue <ArrowRight className="h-4 w-4 ml-1.5" />
                </Button>
              </DialogFooter>
            </div>
          )}

          {/* STEP 3 — SMART COLUMN MAPPING */}
          {step === 3 && (
            <div className="space-y-4 py-2">
              <Card className="bg-muted/20">
                <CardHeader className="py-3 px-4">
                  <CardTitle className="text-sm">Smart Column Mapping</CardTitle>
                  <CardDescription className="text-xs">
                    We auto-detected columns from your Excel file. You can manually change any mapping below.
                  </CardDescription>
                </CardHeader>
                <CardContent className="px-4 pb-4 space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {FIELD_DEFS.map((def) => {
                      const val = colMap[def.key];
                      const matched = autoMatched[def.key];
                      return (
                        <div key={def.key} className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <Label className="text-xs font-semibold flex items-center gap-1.5">
                              {def.label}
                              <code className="text-[10px] px-1 py-0.5 rounded bg-muted text-primary font-mono">{def.variable}</code>
                            </Label>
                            {matched ? (
                              <Badge variant="outline" className="text-[10px] border-emerald-200 bg-emerald-50 text-emerald-700">Auto</Badge>
                            ) : (
                              <Badge variant="outline" className="text-[10px] border-amber-300 bg-amber-50 text-amber-800">Manual</Badge>
                            )}
                          </div>
                          <select
                            value={val}
                            onChange={(e) => setColMap((prev) => ({ ...prev, [def.key]: e.target.value }))}
                            className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                          >
                            <option value={NONE_COL}>-- Not Included --</option>
                            {headers.map((h, idx) => {
                              const sample = columnSamples[idx] || "";
                              return (
                                <option key={idx} value={String(idx)}>
                                  {h} {sample ? `(${sample})` : ""}
                                </option>
                              );
                            })}
                          </select>
                        </div>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>
              <div className="text-xs text-muted-foreground bg-blue-50/70 border border-blue-200 rounded-md p-2.5">
                <strong>Sender variables also available in templates:</strong>{" "}
                <code>{"{{org_name}}"}</code>, <code>{"{{logo}}"}</code>, <code>{"{{image}}"}</code>, <code>{"{{tagline}}"}</code>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setStep(2)}><ArrowLeft className="h-4 w-4 mr-1.5" /> Back</Button>
                <Button
                  onClick={() => {
                    if (colMap.email === NONE_COL && colMap.phone === NONE_COL) {
                      toast.error("Please map at least Email or Mobile column");
                      return;
                    }
                    setStep(4);
                  }}
                >
                  Validate Data <ArrowRight className="h-4 w-4 ml-1.5" />
                </Button>
              </DialogFooter>
            </div>
          )}

          {/* STEP 4 — AUTOMATIC DATA VALIDATION */}
          {step === 4 && (
            <div className="space-y-4 py-2">
              <Card>
                <CardHeader className="py-3 px-4 border-b">
                  <CardTitle className="text-sm">Import Summary</CardTitle>
                </CardHeader>
                <CardContent className="px-4 py-3 space-y-2 text-sm">
                  <div className="flex justify-between"><span>Total Records</span><span className="font-semibold">{validation.total.toLocaleString()}</span></div>
                  <div className="flex justify-between"><span>Valid Records</span><span className="font-semibold text-emerald-600">{validation.valid.length.toLocaleString()} 🟢</span></div>
                  <div className="flex justify-between"><span>Duplicate Records</span><span className="font-semibold text-amber-600">{validation.duplicateCount.toLocaleString()} 🟡</span></div>
                  <div className="flex justify-between"><span>Invalid Emails</span><span className="font-semibold text-red-600">{validation.invalidEmailCount.toLocaleString()} 🔴</span></div>
                  <div className="flex justify-between"><span>Missing Contact Info</span><span className="font-semibold text-red-600">{validation.missingContactCount.toLocaleString()} 🔴</span></div>
                  <div className="flex justify-between"><span>Unsubscribed Contacts</span><span className="font-semibold text-slate-700">{validation.unsubscribedCount.toLocaleString()} ⚫</span></div>
                </CardContent>
              </Card>

              <div className="space-y-2 text-sm">
                <label className="flex items-center gap-2 cursor-pointer">
                  <Checkbox checked={removeDuplicates} onCheckedChange={(v) => setRemoveDuplicates(Boolean(v))} />
                  Remove duplicate contacts
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <Checkbox checked={skipInvalid} onCheckedChange={(v) => setSkipInvalid(Boolean(v))} />
                  Skip invalid records
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <Checkbox checked={normalizeMobiles} onCheckedChange={(v) => setNormalizeMobiles(Boolean(v))} />
                  Normalize mobile numbers (+91 formatting for Indian numbers)
                </label>
              </div>

              <div className="flex items-center justify-between flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={handleDownloadErrorReport} disabled={validation.invalidRecords.length === 0}>
                  <Download className="h-4 w-4 mr-1.5" />
                  Download Error Report ({validation.invalidRecords.length})
                </Button>
                <span className="text-xs text-muted-foreground">Unsubscribed & opted-out contacts are automatically excluded.</span>
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={() => setStep(source === "excel" ? 3 : 2)}>
                  <ArrowLeft className="h-4 w-4 mr-1.5" /> Back
                </Button>
                <Button onClick={handleImportAudience} disabled={saving || validation.valid.length === 0}>
                  {saving ? "Importing..." : `Import ${validation.valid.length.toLocaleString()} Contacts`}
                </Button>
              </DialogFooter>
            </div>
          )}

          {/* STEP 5 — SUCCESS */}
          {step === 5 && (
            <div className="py-8 text-center space-y-4">
              <div className="w-14 h-14 mx-auto rounded-full bg-emerald-100 flex items-center justify-center">
                <CheckCircle2 className="h-8 w-8 text-emerald-600" />
              </div>
              <div>
                <h3 className="text-xl font-bold">Audience Created Successfully!</h3>
                <p className="text-sm text-muted-foreground mt-1">
                  <strong>{importedCount.toLocaleString()}</strong> contacts imported into <strong>{createdAudience?.name}</strong>.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-3 pt-2">
                <Button
                  variant="outline"
                  onClick={() => {
                    if (createdAudience) setAudienceFilter(createdAudience.id);
                    setWizardOpen(false);
                  }}
                >
                  View Audience
                </Button>
                <Button
                  onClick={() => {
                    const id = createdAudience?.id;
                    setWizardOpen(false);
                    navigate(id ? `/campaigns?audience=${id}` : "/campaigns");
                  }}
                >
                  <Send className="h-4 w-4 mr-2" />
                  Create Campaign →
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Edit Contact Dialog */}
      <Dialog open={!!editContact} onOpenChange={(o) => !o && setEditContact(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Edit Contact</DialogTitle></DialogHeader>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 py-2">
            <div><Label>Name</Label><Input value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} /></div>
            <div><Label>Email</Label><Input value={editForm.email} onChange={(e) => setEditForm({ ...editForm, email: e.target.value })} /></div>
            <div><Label>Mobile</Label><Input value={editForm.phone} onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })} /></div>
            <div><Label>Company</Label><Input value={editForm.company} onChange={(e) => setEditForm({ ...editForm, company: e.target.value })} /></div>
            <div><Label>City</Label><Input value={editForm.city} onChange={(e) => setEditForm({ ...editForm, city: e.target.value })} /></div>
            <div><Label>State</Label><Input value={editForm.state} onChange={(e) => setEditForm({ ...editForm, state: e.target.value })} /></div>
            <div><Label>Date of Birth</Label><Input value={editForm.dob} onChange={(e) => setEditForm({ ...editForm, dob: e.target.value })} /></div>
            <div><Label>Custom Field</Label><Input value={editForm.custom_field} onChange={(e) => setEditForm({ ...editForm, custom_field: e.target.value })} /></div>
            <div className="sm:col-span-2">
              <Label>Marketing Consent</Label>
              <Select value={editForm.consent_status} onValueChange={(v) => setEditForm({ ...editForm, consent_status: v as ConsentStatus })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="subscribed">Subscribed</SelectItem>
                  <SelectItem value="unsubscribed">Unsubscribed</SelectItem>
                  <SelectItem value="opted_out">Opted Out</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="sm:col-span-2"><Label>Notes</Label><Textarea rows={2} value={editForm.notes} onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditContact(null)}>Cancel</Button>
            <Button onClick={handleSaveEdit} disabled={saving}>{saving ? "Saving..." : "Save Changes"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
