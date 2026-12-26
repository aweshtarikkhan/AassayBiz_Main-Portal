import { useState, useEffect, useRef } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { pickDefaultBankAccount, persistDefaultBankAccount } from "@/lib/bank-defaults";
import { useAppStore } from "@/store/app-store";
import { useAuth } from "@/lib/auth";
import { PageHeader } from "@/components/shared/PageHeader";
import { SEO } from "@/components/shared/SEO";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { stateCodeFromGstin } from "@/lib/gst";
import { INDIAN_STATES } from "@/lib/constants";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Plus, Trash2, UserCheck, X, Loader2, Search, Shield, Settings2, Receipt, Building2, Package, User, Mail, Phone, Globe, Warehouse, ExternalLink, Bell, Landmark, CreditCard, Pencil, LogOut, Copy, Check, MapPin, Hash, Lock, FileText, Printer, Play, CheckCircle2, Layout, SlidersHorizontal, AlertTriangle, Eye, EyeOff } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { fetchGstDetails } from "@/lib/gst-service";
import { AddWarehouseDialog } from "@/components/shared/AddWarehouseDialog";
import { SignatureSettingsTab } from "@/components/settings/SignatureSettingsTab";
import { INDIAN_GST_SLABS } from "@/lib/constants";
import { EmailSettingsTab } from "@/components/settings/EmailSettingsTab";
import { WhatsAppSettingsTab } from "@/components/settings/WhatsAppSettingsTab";
import SupportPage from "@/pages/SupportPage";
import InvoiceTemplatePage from "@/pages/InvoiceTemplatePage";
import CustomFieldsPage from "@/pages/CustomFieldsPage";
import { useToast } from "@/hooks/use-toast";
import { LockedFeature } from "@/components/subscription/LockedFeature";
import { PlanSelectorModal } from "@/components/shared/PlanSelectorModal";
import { useSubscription } from "@/hooks/use-subscription";
import { isRetailOrg } from "@/lib/business-category";
import { hasModuleAccess } from "@/lib/subscription";
import { getOrgCategory, BUSINESS_CATEGORIES } from "@/lib/business-category";



export default function SettingsPage() {
  const org = useAppStore((s) => s.organization);
  const setOrganization = useAppStore((s) => s.setOrganization);
  const { profile, user, signOut, refreshProfile } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get("tab") || "profile";
  const currentTab = rawTab === "organization" ? "profile" : (rawTab === "taxes" ? "inventory" : rawTab);
  const [addWarehouseOpen, setAddWarehouseOpen] = useState(false);
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const { subscriptionPlan } = useSubscription();
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const effectivePlan = subscriptionPlan || org?.subscription_plan || 'free';
  const isIntegrationUnlocked = hasModuleAccess(effectivePlan, 'outreach');
  const isRetail = isRetailOrg(org);

  // Profile form
  const [profileForm, setProfileForm] = useState({
    first_name: "", last_name: "", phone: "",
    address_line: "", city: "", state: "", pincode: "",
  });
  const [profileSaving, setProfileSaving] = useState(false);
  const [copiedAccountId, setCopiedAccountId] = useState(false);

  // Danger Zone: Delete Business / Delete Account 3-Box Verification State
  const [deleteModalMode, setDeleteModalMode] = useState<"business" | "account" | null>(null);
  const [confirmBusinessInput, setConfirmBusinessInput] = useState("");
  const [confirmAccountInput, setConfirmAccountInput] = useState("");
  const [confirmPasswordInput, setConfirmPasswordInput] = useState("");
  const [showDeletePassword, setShowDeletePassword] = useState(false);
  const [isDeletingEntity, setIsDeletingEntity] = useState(false);
  const [copiedDeleteField, setCopiedDeleteField] = useState<"business" | "account" | null>(null);

  const expectedBusinessName = (org?.name || orgForm.name || "My Business").trim();
  const expectedAccountName = (
    `${profileForm.first_name || profile?.first_name || ""} ${profileForm.last_name || profile?.last_name || ""}`.trim() ||
    user?.email ||
    "Account"
  ).trim();

  const openDeleteModal = (mode: "business" | "account") => {
    setConfirmBusinessInput("");
    setConfirmAccountInput("");
    setConfirmPasswordInput("");
    setShowDeletePassword(false);
    setCopiedDeleteField(null);
    setDeleteModalMode(mode);
  };

  const handleCopyDeleteField = async (field: "business" | "account", text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedDeleteField(field);
      setTimeout(() => setCopiedDeleteField((prev) => (prev === field ? null : prev)), 2000);
    } catch {
      toast({ title: "Copy failed", description: "Please select and copy the text manually.", variant: "destructive" });
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteModalMode || !user?.email) return;
    if (confirmBusinessInput.trim() !== expectedBusinessName) {
      toast({ title: "Business name mismatch", description: "Please type the exact Business Name.", variant: "destructive" });
      return;
    }
    if (confirmAccountInput.trim() !== expectedAccountName) {
      toast({ title: "Account name mismatch", description: "Please type the exact Account Name.", variant: "destructive" });
      return;
    }
    if (!confirmPasswordInput) {
      toast({ title: "Password required", description: "Please enter your account password.", variant: "destructive" });
      return;
    }

    setIsDeletingEntity(true);
    try {
      // 1. Verify current user's account password first
      const { error: authErr } = await supabase.auth.signInWithPassword({
        email: user.email,
        password: confirmPasswordInput,
      });
      if (authErr) {
        throw new Error("Incorrect account password. Please try again.");
      }

      if (deleteModalMode === "business") {
        if (!org?.id) throw new Error("No active business selected.");
        const { error: rpcErr } = await (supabase as any).rpc("delete_my_organization", {
          p_org_id: org.id,
        });
        if (rpcErr) throw rpcErr;

        toast({
          title: "Business Deleted",
          description: `"${expectedBusinessName}" has been permanently deleted. Your login account remains active.`,
        });
        setDeleteModalMode(null);

        // Switch to another owned business if available, else go to onboarding
        const { data: remainingOrgs } = await supabase
          .from("organizations")
          .select("*")
          .eq("owner_id", user.id)
          .limit(1);

        if (remainingOrgs && remainingOrgs.length > 0) {
          setOrganization(remainingOrgs[0] as any);
          navigate("/dashboard");
          window.location.reload();
        } else {
          setOrganization(null);
          navigate("/onboarding");
        }
      } else {
        const { error: rpcErr } = await (supabase as any).rpc("delete_my_user_account_full");
        if (rpcErr) throw rpcErr;

        toast({
          title: "Account Permanently Deleted",
          description: "Your account and all associated businesses have been deleted from the database.",
        });
        setDeleteModalMode(null);
        setOrganization(null);
        await signOut();
        navigate("/login");
      }
    } catch (err: any) {
      toast({
        title: deleteModalMode === "business" ? "Failed to Delete Business" : "Failed to Delete Account",
        description: err?.message || "Something went wrong.",
        variant: "destructive",
      });
    } finally {
      setIsDeletingEntity(false);
    }
  };

  // Org form
  const [orgForm, setOrgForm] = useState({
    name: "", email: "", phone: "", website: "", logo_url: "",
    tax_number: "", tax_name: "", currency_code: "INR",
    invoice_prefix: "INV", payment_terms: 30,
    bill_prefix: "BILL", next_bill_number: 1, default_bill_payment_terms: 30,
    default_bill_notes: "", default_bill_terms: "",
    default_notes: "", default_terms: "",
    address: { street: "", city: "", state: "", zip: "", country: "" },
    gst_enabled: false, gst_number: "", show_client_gst: false, qr_code_enabled: false,
    upi_id: "",
    inventory_enabled: false, low_stock_threshold: 5,
    multi_warehouse_enabled: false,
    sub_unit_enabled: false,
    enable_individual_week_offs: false,
    automate_overdue_reminders: false,
    invoice_preferences: {
      show_notes: true,
      show_terms: true,
      show_bank_details: true,
      show_compliance: true,
      pdf_show_bank_details: true,
      pdf_show_terms: true,
      pdf_show_notes: true,
      auto_round_off: true,
      pdf_show_signature: true,
      default_bank_account_id: "",
      bill_show_terms: true,
      bill_show_notes: true,
      bill_show_compliance: true,
      bill_default_add_stock: true,
      bill_default_payment_terms: 30,
      default_bill_notes: "",
      default_bill_terms: "",
      bill_pdf_show_bank_details: true,
      bill_pdf_show_terms: true,
      bill_pdf_show_notes: true,
      bill_pdf_auto_round_off: true,
      bill_pdf_show_signature: true,
    },
  });
  const [isFetchingGst, setIsFetchingGst] = useState(false);
  const [newReferredByOption, setNewReferredByOption] = useState("");
  const [isSavingTermsNotes, setIsSavingTermsNotes] = useState(false);
  const [isSavingPurchaseTermsNotes, setIsSavingPurchaseTermsNotes] = useState(false);
  const [isSavingPurchaseDefaults, setIsSavingPurchaseDefaults] = useState(false);
  const [isRunningReminders, setIsRunningReminders] = useState(false);
  const hasInitializedOrgIdRef = useRef<string | null>(null);

  // Tax rates
  const [taxRates, setTaxRates] = useState<any[]>([]);
  const [taxDialogOpen, setTaxDialogOpen] = useState(false);
  const [taxForm, setTaxForm] = useState({ name: "", rate: 0, is_default: false });

  // Bank accounts
  const [bankAccounts, setBankAccounts] = useState<any[]>([]);
  const [bankDialogOpen, setBankDialogOpen] = useState(false);
  const [editBankId, setEditBankId] = useState<string | null>(null);
  const [bankForm, setBankForm] = useState({
    bank_name: "", account_holder_name: "", account_number: "", ifsc: "", branch: "", upi_id: ""
  });
  const [bankSaving, setBankSaving] = useState(false);

  const fetchBankAccounts = async () => {
    if (!org?.id) return;
    const { data } = await supabase.from("bank_accounts").select("*").eq("org_id", org.id).order("created_at", { ascending: false });
    setBankAccounts(data || []);
  };

  useEffect(() => {
    fetchBankAccounts();
  }, [org?.id]);

  useEffect(() => {
    const orgAddr = (org?.address as any) || {};
    const sharedPhone = (profile as any)?.phone || user?.phone || (user?.user_metadata as any)?.phone || org?.phone || "";
    const sharedStreet = (profile as any)?.address_line || orgAddr.street || "";
    const sharedCity = (profile as any)?.city || orgAddr.city || "";
    const sharedState = (profile as any)?.state || orgAddr.state || "";
    const sharedPin = (profile as any)?.pincode || orgAddr.zip || "";

    if (profile) {
      setProfileForm({
        first_name: profile.first_name || "",
        last_name: profile.last_name || "",
        phone: sharedPhone,
        address_line: sharedStreet,
        city: sharedCity,
        state: sharedState,
        pincode: sharedPin,
      });
    }

    // Only initialize orgForm once per organization to avoid wiping out user edits during background re-renders
    if (org && hasInitializedOrgIdRef.current !== org.id) {
      hasInitializedOrgIdRef.current = org.id;
      setOrgForm({
        name: org.name || "", 
        email: org.email || user?.email || "", 
        phone: sharedPhone,
        website: org.website || "", 
        logo_url: org.logo_url || "", 
        tax_number: org.tax_number || "", 
        tax_name: org.tax_number || "",
        currency_code: "INR", 
        invoice_prefix: org.invoice_prefix || "INV",
        payment_terms: org.payment_terms !== undefined && org.payment_terms !== null ? Number(org.payment_terms) : 30, 
        bill_prefix: (org as any).bill_prefix || "BILL",
        next_bill_number: (org as any).next_bill_number || 1,
        default_bill_payment_terms: (org as any)?.invoice_preferences?.bill_default_payment_terms !== undefined
          ? Number((org as any).invoice_preferences.bill_default_payment_terms)
          : (org.payment_terms !== undefined ? Number(org.payment_terms) : 30),
        default_bill_notes: (org as any)?.invoice_preferences?.default_bill_notes || (org as any).default_bill_notes || org.default_notes || "",
        default_bill_terms: (org as any)?.invoice_preferences?.default_bill_terms || (org as any).default_bill_terms || org.default_terms || "",
        default_notes: org.default_notes || "",
        default_terms: org.default_terms || "",
        address: { 
          street: sharedStreet, 
          city: sharedCity, 
          state: sharedState, 
          zip: sharedPin, 
          country: orgAddr.country || "India" 
        },
        gst_enabled: org.gst_enabled || false, 
        gst_number: org.gst_number || "",
        show_client_gst: org.show_client_gst || false, 
        qr_code_enabled: org.qr_code_enabled || false,
        upi_id: (org as any).upi_id || "",
        inventory_enabled: (org as any).inventory_enabled || false,
        low_stock_threshold: Number((org as any).low_stock_threshold ?? 5),
        multi_warehouse_enabled: (org as any).multi_warehouse_enabled || false,
        sub_unit_enabled: (org as any).sub_unit_enabled || false,
        enable_individual_week_offs: (org as any).enable_individual_week_offs || false,
        automate_overdue_reminders: (org as any).automate_overdue_reminders || false,
        invoice_preferences: {
          show_notes: (org as any)?.invoice_preferences?.show_notes !== false,
          show_terms: (org as any)?.invoice_preferences?.show_terms !== false,
          show_bank_details: (org as any)?.invoice_preferences?.show_bank_details !== false,
          show_compliance: (org as any)?.invoice_preferences?.show_compliance !== false,
          show_batch_no: (org as any)?.invoice_preferences?.show_batch_no !== false,
          show_referred_by: (org as any)?.invoice_preferences?.show_referred_by !== false,
          referred_by_label: (org as any)?.invoice_preferences?.referred_by_label || "Referred By",
          referred_by_options: Array.isArray((org as any)?.invoice_preferences?.referred_by_options)
            ? (org as any).invoice_preferences.referred_by_options
            : ((org as any)?.invoice_preferences?.referred_by_options ? String((org as any).invoice_preferences.referred_by_options).split(',').map((s) => s.trim()).filter(Boolean) : []),
          pdf_show_bank_details: (org as any)?.invoice_preferences?.pdf_show_bank_details !== false,
          pdf_show_terms: (org as any)?.invoice_preferences?.pdf_show_terms !== false,
          pdf_show_notes: (org as any)?.invoice_preferences?.pdf_show_notes !== false,
          auto_round_off: (org as any)?.invoice_preferences?.auto_round_off !== false,
          pdf_show_signature: (org as any)?.invoice_preferences?.pdf_show_signature !== false,
          pdf_show_batch_no: (org as any)?.invoice_preferences?.pdf_show_batch_no !== false,
          default_bank_account_id: (org as any)?.invoice_preferences?.default_bank_account_id || "",
          bill_show_terms: (org as any)?.invoice_preferences?.bill_show_terms !== false,
          bill_show_notes: (org as any)?.invoice_preferences?.bill_show_notes !== false,
          bill_show_compliance: (org as any)?.invoice_preferences?.bill_show_compliance !== false,
          bill_show_batch_no: (org as any)?.invoice_preferences?.bill_show_batch_no !== false,
          bill_default_add_stock: (org as any)?.invoice_preferences?.bill_default_add_stock !== false,
          bill_default_payment_terms: (org as any)?.invoice_preferences?.bill_default_payment_terms !== undefined
            ? Number((org as any).invoice_preferences.bill_default_payment_terms)
            : 30,
          default_bill_notes: (org as any)?.invoice_preferences?.default_bill_notes || "",
          default_bill_terms: (org as any)?.invoice_preferences?.default_bill_terms || "",
          bill_pdf_show_bank_details: (org as any)?.invoice_preferences?.bill_pdf_show_bank_details !== false,
          bill_pdf_show_terms: (org as any)?.invoice_preferences?.bill_pdf_show_terms !== false,
          bill_pdf_show_notes: (org as any)?.invoice_preferences?.bill_pdf_show_notes !== false,
          bill_pdf_auto_round_off: (org as any)?.invoice_preferences?.bill_pdf_auto_round_off !== false,
          bill_pdf_show_signature: (org as any)?.invoice_preferences?.bill_pdf_show_signature !== false,
          bill_pdf_show_batch_no: (org as any)?.invoice_preferences?.bill_pdf_show_batch_no !== false,
        },
      });
      fetchTaxRates();
    }
  }, [profile, user, org?.id]);

  
  const persistReferredByOptions = async (nextOptions: string[]) => {
    const nextPrefs = {
      ...((org as any)?.invoice_preferences || {}),
      ...(orgForm.invoice_preferences || {}),
      referred_by_options: nextOptions,
    };
    setOrgForm((prev: any) => ({
      ...prev,
      invoice_preferences: {
        ...(prev.invoice_preferences || {}),
        referred_by_options: nextOptions,
      }
    }));
    if (!org?.id) return;
    setOrganization({ ...(org as any), invoice_preferences: nextPrefs } as any);
    const { error } = await (supabase as any)
      .from("organizations")
      .update({ invoice_preferences: nextPrefs })
      .eq("id", org.id);
    if (error) {
      toast({ title: "Failed to save categories", description: error.message, variant: "destructive" });
    }
  };

  const handleAddReferredByOption = async () => {
    const raw = newReferredByOption.trim();
    if (!raw) return;
    const parts = raw.split(",").map((s) => s.trim()).filter(Boolean);
    if (parts.length === 0) return;
    const currentOptions = Array.isArray(orgForm.invoice_preferences?.referred_by_options)
      ? orgForm.invoice_preferences.referred_by_options
      : [];
    const nextOptions = [...currentOptions];
    parts.forEach((p) => {
      if (!nextOptions.includes(p)) nextOptions.push(p);
    });
    setNewReferredByOption("");
    await persistReferredByOptions(nextOptions);
  };

  const handleRemoveReferredByOption = async (idxToRemove: number) => {
    const currentOptions = Array.isArray(orgForm.invoice_preferences?.referred_by_options)
      ? orgForm.invoice_preferences.referred_by_options
      : [];
    const nextOptions = currentOptions.filter((_, i) => i !== idxToRemove);
    await persistReferredByOptions(nextOptions);
  };

  const handlePhoneChange = (val: string) => {
    const cleaned = val.replace(/\D/g, '').slice(0, 10);
    setProfileForm(prev => ({ ...prev, phone: cleaned }));
    setOrgForm(prev => ({ ...prev, phone: cleaned }));
  };

  const handleAddressChange = (field: "street" | "city" | "state" | "zip", value: string) => {
    setOrgForm(prev => ({
      ...prev,
      address: {
        ...prev.address,
        [field]: value
      }
    }));
    setProfileForm(prev => ({
      ...prev,
      address_line: field === "street" ? value : prev.address_line,
      city: field === "city" ? value : prev.city,
      state: field === "state" ? value : prev.state,
      pincode: field === "zip" ? value : prev.pincode,
    }));
  };

  const [isSavingAll, setIsSavingAll] = useState(false);

  const saveAllProfileAndOrg = async () => {
    const contactPhone = (profileForm.phone || orgForm.phone || "").trim();
    if (contactPhone && contactPhone.length < 10) {
      toast({ title: "Invalid Phone", description: "Phone number must be at least 10 digits.", variant: "destructive" });
      return;
    }
    const pin = (profileForm.pincode || orgForm.address.zip || "").trim();
    if (pin && pin.length !== 6) {
      toast({ title: "Invalid PIN Code", description: "PIN Code must be exactly 6 digits.", variant: "destructive" });
      return;
    }
    if (!orgForm.name?.trim()) {
      toast({ title: "Business Name Required", description: "Please enter your organization or business name.", variant: "destructive" });
      return;
    }

    setIsSavingAll(true);
    try {
      const street = (profileForm.address_line || orgForm.address.street || "").trim();
      const city = (profileForm.city || orgForm.address.city || "").trim();
      const state = (profileForm.state || orgForm.address.state || "").trim();

      if (profile?.id) {
        const { error: profError } = await supabase.from("profiles").update({
          first_name: profileForm.first_name.trim(),
          last_name: profileForm.last_name.trim(),
          phone: contactPhone || null,
          address_line: street || null,
          city: city || null,
          state: state || null,
          pincode: pin || null,
        } as any).eq("id", profile.id);

        if (profError) throw profError;
        await refreshProfile();
      }

      if (org?.id) {
        const { 
          sub_unit_enabled, 
          enable_individual_week_offs, 
          automate_overdue_reminders,
          default_bill_notes,
          default_bill_terms,
          default_bill_payment_terms,
          ...dbOrgForm 
        } = orgForm as any;

        const isGstPresent = Boolean(orgForm.gst_number && orgForm.gst_number.trim().length > 0);
        const mergedPrefs = {
          ...(orgForm.invoice_preferences || {}),
          default_bill_notes: default_bill_notes || orgForm.invoice_preferences?.default_bill_notes || "",
          default_bill_terms: default_bill_terms || orgForm.invoice_preferences?.default_bill_terms || "",
          bill_default_payment_terms: default_bill_payment_terms !== undefined ? Number(default_bill_payment_terms) : (orgForm.invoice_preferences?.bill_default_payment_terms || 30),
          automate_overdue_reminders: Boolean(automate_overdue_reminders),
        };

        const updatedOrgData = {
          ...dbOrgForm,
          invoice_preferences: mergedPrefs,
          gst_enabled: isGstPresent ? true : Boolean(orgForm.gst_enabled),
          name: orgForm.name.trim(),
          phone: contactPhone,
          email: orgForm.email.trim() || user?.email || "",
          address: {
            street,
            city,
            state,
            zip: pin,
            country: orgForm.address.country || "India",
          }
        };

        const { error: orgError } = await supabase.from("organizations").update(updatedOrgData).eq("id", org.id);
        if (orgError) throw orgError;
        setOrganization({ ...org, ...updatedOrgData } as any);

        if (isGstPresent) {
          const { count } = await supabase.from("tax_rates").select("id", { count: "exact", head: true }).eq("org_id", org.id);
          if (!count || count === 0) {
            await supabase.from("tax_rates").insert([
              { org_id: org.id, name: "GST 0%", rate: 0 },
              { org_id: org.id, name: "GST 5%", rate: 5 },
              { org_id: org.id, name: "GST 12%", rate: 12 },
              { org_id: org.id, name: "GST 18%", rate: 18 },
              { org_id: org.id, name: "GST 28%", rate: 28 },
            ]);
          }
        }
      }

      toast({ 
        title: "Details Saved Successfully!", 
        description: "Profile and business organization details have been saved." 
      });
    } catch (err: any) {
      toast({ title: "Error Saving", description: err.message, variant: "destructive" });
    } finally {
      setIsSavingAll(false);
    }
  };

  const fetchTaxRates = async () => {
    if (!org?.id) return;
    const { data } = await supabase.from("tax_rates").select("*").eq("org_id", org.id).order("name");
    setTaxRates(data || []);
  };

  const saveOrg = async () => {
    if (!org?.id) return;

    // Strip out frontend-only fields that do not exist in the DB schema yet
    const { 
      sub_unit_enabled, 
      enable_individual_week_offs, 
      default_bill_notes,
      default_bill_terms,
      default_bill_payment_terms,
      automate_overdue_reminders,
      ...dbOrgForm 
    } = orgForm as any;

    if (dbOrgForm.gst_number && dbOrgForm.gst_number.trim()) {
      dbOrgForm.gst_enabled = true;
    }

    // Merge purchase defaults and reminder automation into invoice_preferences
    const mergedPrefs = {
      ...(orgForm.invoice_preferences || {}),
      default_bill_notes: default_bill_notes || orgForm.invoice_preferences?.default_bill_notes || "",
      default_bill_terms: default_bill_terms || orgForm.invoice_preferences?.default_bill_terms || "",
      bill_default_payment_terms: default_bill_payment_terms !== undefined ? Number(default_bill_payment_terms) : (orgForm.invoice_preferences?.bill_default_payment_terms || 30),
      automate_overdue_reminders: Boolean(automate_overdue_reminders),
    };
    dbOrgForm.invoice_preferences = mergedPrefs;

    const { error } = await supabase.from("organizations").update(dbOrgForm).eq("id", org.id);
    if (error) {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    } else {
      setOrganization({ 
        ...org, 
        ...orgForm, 
        invoice_preferences: mergedPrefs,
        gst_enabled: dbOrgForm.gst_enabled || orgForm.gst_enabled 
      } as any);
      toast({ title: "Settings saved!" });
    }
  };

  const handleToggleAutomation = async (val: boolean) => {
    setOrgForm((prev) => ({
      ...prev,
      automate_overdue_reminders: val,
    }));

    if (org?.id) {
      setOrganization({
        ...org,
        automate_overdue_reminders: val,
      } as any);

      try {
        const { error } = await supabase
          .from("organizations")
          .update({ 
            automate_overdue_reminders: val,
            invoice_preferences: {
              ...(orgForm.invoice_preferences || {}),
              automate_overdue_reminders: val,
            }
          } as any)
          .eq("id", org.id);

        if (error) {
          toast({ title: "Error Saving Automation", description: error.message, variant: "destructive" });
        } else {
          toast({ 
            title: val ? "Automated Overdue Reminders Active ✓" : "Overdue Reminders Disabled", 
            description: val ? "Automated notifications will be sent for overdue invoices." : "Automated overdue notifications turned off.",
            duration: 2500 
          });
        }
      } catch (err: any) {
        console.error("Failed to update automation:", err);
      }
    }
  };

  const handleRunOverdueReminders = async () => {
    if (!org?.id) return;
    setIsRunningReminders(true);
    try {
      const today = new Date().toISOString().split("T")[0];
      const { data: overdueInvs, error } = await supabase
        .from("invoices")
        .select("id, invoice_number, total, amount_paid, due_date, status, last_reminder_sent_at")
        .eq("org_id", org.id)
        .in("status", ["sent", "overdue"])
        .lt("due_date", today);

      if (error) throw error;

      const unpaidOverdue = (overdueInvs || []).filter(
        (inv) => Number(inv.total) > Number(inv.amount_paid)
      );

      try {
        await supabase.functions.invoke("process-overdue-reminders");
      } catch (e) {
        console.log("Edge function invoke:", e);
      }

      toast({
        title: "Overdue Automation Active & Verified ✓",
        description: `Automation engine scanned successfully. Found ${unpaidOverdue.length} overdue invoice(s) for ${org.name || "your organization"}.`,
        duration: 4000,
      });
    } catch (err: any) {
      toast({ title: "Automation Check Result", description: err.message });
    } finally {
      setIsRunningReminders(false);
    }
  };

  const handleSetDefaultBank = async (account: any) => {
    if (!org?.id) return;
    try {
      const result = await persistDefaultBankAccount({ ...org, invoice_preferences: orgForm.invoice_preferences }, setOrganization, account);
      if (result) {
        setOrgForm(prev => ({
          ...prev,
          invoice_preferences: result.orgUpdate.invoice_preferences,
          bank_name: result.orgUpdate.bank_name || "",
          bank_account_name: result.orgUpdate.bank_account_name || "",
          bank_account_number: result.orgUpdate.bank_account_number || "",
          bank_ifsc: result.orgUpdate.bank_ifsc || "",
          bank_branch: result.orgUpdate.bank_branch || "",
          upi_id: result.orgUpdate.upi_id || "",
        }));
      }
      toast({
        title: "Default Bank Account Set ★",
        description: `${account.bank_name || "Account"} is now your default primary bank account for billing.`,
      });
    } catch (e: any) {
      toast({ title: "Failed to set default bank", description: e.message, variant: "destructive" });
    }
  };

  const handleTogglePreference = async (key: string, val: boolean) => {
    const nextPrefs = {
      ...(orgForm.invoice_preferences || {}),
      [key]: val,
    };
    const orgUpdate: any = { invoice_preferences: nextPrefs };
    if (key === "pdf_show_bank_details") {
      if (val) nextPrefs.show_bank_details = true;
      orgUpdate.bank_details_enabled = val;
    } else if (key === "show_bank_details") {
      nextPrefs.pdf_show_bank_details = val;
      orgUpdate.bank_details_enabled = val;
    }
    // 1. Immediately update form state so switch visually reflects change
    setOrgForm((prev) => ({
      ...prev,
      invoice_preferences: nextPrefs,
    }));

    // 2. Immediately update app-store so background sync retains this value
    if (org?.id) {
      setOrganization({
        ...org,
        ...orgUpdate,
      } as any);

      // 3. Immediately save to Supabase
      try {
        const { error } = await supabase
          .from("organizations")
          .update(orgUpdate)
          .eq("id", org.id);
        if (error) {
          console.error("Failed to auto-save preference:", error);
          toast({ title: "Error Saving", description: error.message, variant: "destructive" });
        } else {
          toast({ title: "Preference Saved", duration: 1500 });
        }
      } catch (err: any) {
        console.error("Preference update error:", err);
      }
    }
  };

  const saveTermsAndNotes = async () => {
    if (!org?.id) return;
    setIsSavingTermsNotes(true);
    try {
      const { error } = await supabase
        .from("organizations")
        .update({
          default_terms: orgForm.default_terms,
          default_notes: orgForm.default_notes,
        })
        .eq("id", org.id);

      if (error) {
        toast({ title: "Error Saving", description: error.message, variant: "destructive" });
      } else {
        setOrganization({
          ...org,
          default_terms: orgForm.default_terms,
          default_notes: orgForm.default_notes,
        } as any);
        toast({ 
          title: "Terms & Conditions Saved!", 
          description: "Your default terms and customer notes have been saved and will appear on new invoices." 
        });
      }
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally {
      setIsSavingTermsNotes(false);
    }
  };

  const handleSavePurchaseDefaults = async () => {
    if (!org?.id) return;
    setIsSavingPurchaseDefaults(true);
    try {
      const nextPrefs = {
        ...(orgForm.invoice_preferences || {}),
        bill_default_payment_terms: Number(orgForm.default_bill_payment_terms) || 0,
      };
      const updateData: any = {
        bill_prefix: orgForm.bill_prefix || "BILL",
        next_bill_number: Number(orgForm.next_bill_number) || 1,
        invoice_preferences: nextPrefs,
      };
      const { error } = await supabase.from("organizations").update(updateData).eq("id", org.id);
      if (error) throw error;
      setOrganization({ ...org, ...updateData } as any);
      toast({ title: "Purchase Defaults Saved", description: "Purchase prefix, sequence and payment terms updated successfully." });
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally {
      setIsSavingPurchaseDefaults(false);
    }
  };

  const handleSavePurchaseTermsNotes = async () => {
    if (!org?.id) return;
    setIsSavingPurchaseTermsNotes(true);
    try {
      const nextPrefs = {
        ...(orgForm.invoice_preferences || {}),
        default_bill_notes: orgForm.default_bill_notes || "",
        default_bill_terms: orgForm.default_bill_terms || "",
      };
      const { error } = await supabase.from("organizations").update({
        invoice_preferences: nextPrefs,
      }).eq("id", org.id);
      if (error) throw error;
      setOrganization({
        ...org,
        invoice_preferences: nextPrefs,
      } as any);
      toast({ title: "Purchase Terms & Notes Saved", description: "Default notes and terms for purchase bills updated successfully." });
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally {
      setIsSavingPurchaseTermsNotes(false);
    }
  };

  const handleFetchGst = async () => {
    if (!orgForm.gst_number || orgForm.gst_number.length !== 15) {
      toast({ title: "Invalid GST", description: "Please enter a valid 15-character GSTIN", variant: "destructive" });
      return;
    }
    setIsFetchingGst(true);
    try {
      const details = await fetchGstDetails(orgForm.gst_number);
      const extractedState = stateCodeFromGstin(orgForm.gst_number);
      const newStreet = details.address || orgForm.address.street || profileForm.address_line;
      const newCity = details.city || orgForm.address.city || profileForm.city;
      const newState = extractedState || details.state || orgForm.address.state || profileForm.state;
      const newZip = details.pincode || orgForm.address.zip || profileForm.pincode;
      const businessName = details.legalName || details.tradeName || orgForm.name;

      setOrgForm(prev => ({
        ...prev,
        name: businessName,
        gst_enabled: true,
        address: {
          ...prev.address,
          street: newStreet,
          city: newCity,
          state: newState,
          zip: newZip,
        }
      }));

      setProfileForm(prev => ({
        ...prev,
        address_line: newStreet,
        city: newCity,
        state: newState,
        pincode: newZip,
      }));

      toast({ title: "GST Details Fetched", description: "Business details and address auto-filled successfully!" });
    } catch (err: any) {
      toast({ title: "GST Fetch Failed", description: err.message, variant: "destructive" });
    } finally {
      setIsFetchingGst(false);
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !org?.id) return;
    
    setIsUploadingLogo(true);
    toast({ title: "Uploading logo...", description: "Please wait" });
    const fileExt = file.name.split('.').pop();
    const fileName = `logo_${Date.now()}.${fileExt}`;
    const path = `${org.id}/${fileName}`;

    const { error: uploadError } = await supabase.storage.from("org-logos").upload(path, file, { upsert: true });
    
    if (uploadError) {
      toast({ title: "Upload Failed", description: uploadError.message, variant: "destructive" });
      setIsUploadingLogo(false);
      return;
    }

    const { data: { publicUrl } } = supabase.storage.from("org-logos").getPublicUrl(path);
    
    // Immediately save logo to database and update state
    await supabase.from("organizations").update({ logo_url: publicUrl }).eq("id", org.id);
    setOrganization({ ...org, logo_url: publicUrl } as any);
    setOrgForm(prev => ({ ...prev, logo_url: publicUrl }));
    setIsUploadingLogo(false);
    toast({ title: "Logo updated!", description: "Your business logo has been saved and applied to all invoices." });
  };


  const handleEditBankAccount = (account: any) => {
    let notesData = {};
    try {
      if (account.notes) notesData = JSON.parse(account.notes);
    } catch (e) {}
    
    setBankForm({
      bank_name: account.bank_name || "",
      account_holder_name: account.name || "",
      account_number: account.account_number || "",
      ifsc: account.ifsc || "",
      branch: (notesData as any).branch || "",
      upi_id: account.upi_id || "",
    });
    setEditBankId(account.id);
    setBankDialogOpen(true);
  };

  const deleteBankAccount = async (id: string) => {
    if (!confirm("Are you sure you want to delete this bank account?")) return;
    await supabase.from("bank_accounts").delete().eq("id", id);
    const remaining = bankAccounts.filter((a) => a.id !== id);
    if (org?.id && orgForm.invoice_preferences?.default_bank_account_id === id) {
      const nextDefault = pickDefaultBankAccount(remaining, { ...org, bank_account_number: "", invoice_preferences: { ...orgForm.invoice_preferences, default_bank_account_id: "" } });
      const result = await persistDefaultBankAccount({ ...org, invoice_preferences: orgForm.invoice_preferences }, setOrganization, nextDefault).catch(() => null);
      if (result) {
        setOrgForm((prev) => ({
          ...prev,
          invoice_preferences: result.orgUpdate.invoice_preferences,
          bank_name: result.orgUpdate.bank_name || "",
          bank_account_name: result.orgUpdate.bank_account_name || "",
          bank_account_number: result.orgUpdate.bank_account_number || "",
          bank_ifsc: result.orgUpdate.bank_ifsc || "",
          bank_branch: result.orgUpdate.bank_branch || "",
          upi_id: result.orgUpdate.upi_id || "",
        }));
      }
    }
    fetchBankAccounts();
    toast({ title: "Bank account deleted" });
  };

  const saveBankAccount = async () => {
    if (!org?.id || !bankForm.account_holder_name) {
      toast({ title: "Error", description: "Account Holder Name is required.", variant: "destructive" });
      return;
    }
    setBankSaving(true);
    
    const notesStr = JSON.stringify({
      branch: bankForm.branch,
      account_holder_name: bankForm.account_holder_name
    });

    const payload = {
      org_id: org.id,
      name: bankForm.account_holder_name,
      bank_name: bankForm.bank_name,
      account_number: bankForm.account_number,
      ifsc: bankForm.ifsc,
      upi_id: bankForm.upi_id,
      notes: notesStr,
      is_active: true,
      account_type: "Current"
    };

    let err;
    let savedRow: any = null;
    if (editBankId) {
      const { data, error } = await supabase.from("bank_accounts").update(payload).eq("id", editBankId).select().single();
      err = error;
      savedRow = data;
    } else {
      const { data, error } = await supabase.from("bank_accounts").insert(payload).select().single();
      err = error;
      savedRow = data;
    }

    setBankSaving(false);
    if (err) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } else {
      const currentDefaultId = orgForm.invoice_preferences?.default_bank_account_id;
      const nonCashCount = bankAccounts.filter((a) => String(a.account_type || "").toLowerCase() !== "cash").length;
      const shouldSyncDefault =
        savedRow &&
        ((editBankId && currentDefaultId === editBankId) ||
          (!editBankId && (!currentDefaultId || nonCashCount === 0)));
      if (shouldSyncDefault) {
        const result = await persistDefaultBankAccount(
          { ...org, invoice_preferences: orgForm.invoice_preferences },
          setOrganization,
          savedRow
        ).catch(() => null);
        if (result) {
          setOrgForm((prev) => ({
            ...prev,
            invoice_preferences: result.orgUpdate.invoice_preferences,
            bank_name: result.orgUpdate.bank_name || "",
            bank_account_name: result.orgUpdate.bank_account_name || "",
            bank_account_number: result.orgUpdate.bank_account_number || "",
            bank_ifsc: result.orgUpdate.bank_ifsc || "",
            bank_branch: result.orgUpdate.bank_branch || "",
            upi_id: result.orgUpdate.upi_id || "",
          }));
        }
      }
      setBankDialogOpen(false);
      setEditBankId(null);
      setBankForm({ bank_name: "", account_holder_name: "", account_number: "", ifsc: "", branch: "", upi_id: "" });
      fetchBankAccounts();
      toast({ title: editBankId ? "Bank account updated!" : "Bank account added!" });
    }
  };

  const saveTaxRate = async () => {
    if (!taxForm.name.trim()) return;
    const { error } = await supabase.from("tax_rates").insert({
      org_id: org!.id,
      name: taxForm.name,
      rate: taxForm.rate,
      is_default: taxForm.is_default,
    });
    if (error) {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    } else {
      setTaxDialogOpen(false);
      setTaxForm({ name: "", rate: 0, is_default: false });
      fetchTaxRates();
      toast({ title: "Tax rate added!" });
    }
  };

  const deleteTaxRate = async (id: string) => {
    await supabase.from("tax_rates").delete().eq("id", id);
    fetchTaxRates();
    toast({ title: "Tax rate deleted" });
  };

  return (
    <div className="space-y-6 w-full">
      <SEO title="Settings" description="Configure organization details, currency, tax rates, branding and document preferences." path="/settings" />
      <PageHeader title="Settings" description="Manage your organization and preferences" />

      <Tabs value={currentTab} onValueChange={(tab) => setSearchParams({ tab })}>
        <TabsList className="flex flex-wrap gap-1 h-auto p-1.5">
          <TabsTrigger value="profile">Profile</TabsTrigger>
          <TabsTrigger value="invoices">Invoices</TabsTrigger>
          <TabsTrigger value="purchases" className="flex items-center gap-1.5">
            <Receipt className="h-4 w-4" />
            Purchases
          </TabsTrigger>
          <TabsTrigger value="inventory" className="flex items-center gap-1.5">
            <Package className="h-4 w-4" />
            Inventory
          </TabsTrigger>
          <TabsTrigger value="email" className="flex items-center gap-1.5">
            Email Settings
            {!isIntegrationUnlocked && <Lock className="h-3 w-3 text-amber-500" />}
          </TabsTrigger>
          <TabsTrigger value="whatsapp" className="flex items-center gap-1.5">
            WhatsApp
            {!isIntegrationUnlocked && <Lock className="h-3 w-3 text-amber-500" />}
          </TabsTrigger>
          <TabsTrigger value="templates" className="flex items-center gap-1.5">
            <Layout className="h-4 w-4" />
            Templates
          </TabsTrigger>
          <TabsTrigger value="custom-fields" className="flex items-center gap-1.5">
            <SlidersHorizontal className="h-4 w-4" />
            Custom Fields
          </TabsTrigger>
          <TabsTrigger value="support">Help & Support</TabsTrigger>
        </TabsList>

        <TabsContent value="email" className="space-y-6 mt-4">
          {!isIntegrationUnlocked ? (
            <LockedFeature
              title="Email Settings Locked"
              description="Custom SMTP email server configuration and automatic document delivery via email requires Business Suite or Business Integration add-on."
              onUpgradeClick={() => setShowUpgradeModal(true)}
            />
          ) : (
            <EmailSettingsTab />
          )}
        </TabsContent>

        <TabsContent value="whatsapp" className="space-y-6 mt-4">
          {!isIntegrationUnlocked ? (
            <LockedFeature
              title="WhatsApp Integration Locked"
              description="WhatsApp automated document sharing and notifications require Business Suite or Business Integration add-on."
              onUpgradeClick={() => setShowUpgradeModal(true)}
            />
          ) : (
            <WhatsAppSettingsTab orgId={org?.id} />
          )}
        </TabsContent>

        <TabsContent value="profile" className="space-y-6 mt-4">
          {/* Unique Account ID & Identity Banner */}
          <Card className="overflow-hidden border-blue-200/70 dark:border-blue-900/60 shadow-sm">
            <CardContent className="p-0">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 p-5 bg-gradient-to-r from-blue-50/90 via-sky-50/50 to-indigo-50/40 dark:from-blue-950/40 dark:via-slate-900/40 dark:to-indigo-950/30">
                <div className="flex items-center gap-4">
                  <div className="h-14 w-14 rounded-2xl bg-blue-600 text-white flex items-center justify-center font-extrabold text-2xl shadow-md shrink-0">
                    #
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-bold text-blue-700 dark:text-blue-300 uppercase tracking-wider bg-blue-100/80 dark:bg-blue-900/60 px-2 py-0.5 rounded-full">
                        Unique Account ID
                      </span>
                      {useAppStore.getState().userRole && (
                        <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300 capitalize bg-white/80 dark:bg-slate-800 px-2 py-0.5 rounded-full border">
                          {useAppStore.getState().userRole}
                        </span>
                      )}
                    </div>
                    <p className="text-2xl font-extrabold text-blue-950 dark:text-blue-100 font-mono tracking-wide mt-0.5">
                      {profile?.account_id || "1" + String(profile?.id || "00000").replace(/\D/g, "").slice(0, 5).padStart(5, "0")}
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="gap-1.5 self-start sm:self-center border-blue-300 text-blue-700 hover:bg-blue-100 dark:border-blue-800 dark:text-blue-300 shadow-sm"
                  onClick={() => {
                    const accId = profile?.account_id || "1" + String(profile?.id || "00000").replace(/\D/g, "").slice(0, 5).padStart(5, "0");
                    navigator.clipboard.writeText(accId);
                    setCopiedAccountId(true);
                    setTimeout(() => setCopiedAccountId(false), 2000);
                    toast({ title: "Copied!", description: `Account ID #${accId} copied to clipboard.` });
                  }}
                >
                  {copiedAccountId ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
                  {copiedAccountId ? "Copied" : "Copy Account ID"}
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Section 1: Business Details & GST */}
          <Card>
            <CardHeader className="pb-4">
              <CardTitle className="text-base flex items-center gap-2">
                <Building2 className="h-5 w-5 text-primary" /> Business Details & Branding
              </CardTitle>
              <CardDescription>
                Your business details appear on all invoices, estimates, quotations, and payment receipts.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              {/* GST Number with auto-fetch */}
              <div className="space-y-2 p-4 rounded-xl bg-slate-50/80 dark:bg-slate-900/60 border">
                <div className="flex items-center justify-between">
                  <Label className="text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1.5">
                    GSTIN / GST Number
                    <span className="text-xs font-normal text-muted-foreground">(Optional)</span>
                  </Label>
                  <span className="text-xs text-muted-foreground">15 Characters</span>
                </div>
                <div className="flex flex-col sm:row gap-2">
                  <Input 
                    value={orgForm.gst_number || ""} 
                    onChange={(e) => {
                      const val = e.target.value.toUpperCase();
                      const st = stateCodeFromGstin(val);
                      setOrgForm(prev => ({ 
                        ...prev, 
                        gst_number: val, 
                        gst_enabled: val.trim().length > 0 ? true : prev.gst_enabled,
                        address: { ...prev.address, state: st || prev.address.state } 
                      }));
                      if (st) setProfileForm(prev => ({ ...prev, state: st }));
                    }} 
                    placeholder="e.g. 22AAAAA0000A1Z5" 
                    maxLength={15}
                    className="border-emerald-500/50 focus-visible:ring-emerald-500 max-w-sm uppercase font-mono tracking-wider"
                  />
                  <Button 
                    type="button" 
                    variant="secondary" 
                    onClick={handleFetchGst}
                    disabled={isFetchingGst || (orgForm.gst_number || "").length !== 15}
                    className="gap-2 shrink-0"
                  >
                    {isFetchingGst ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                    Fetch Business Details
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  Enter your GSTIN to auto-fetch trade name, address, and state code directly from GST records.
                </p>
              </div>

              {/* Organization Logo */}
              <div className="space-y-2 border-b pb-6">
                <Label className="text-sm font-semibold">Business Logo</Label>
                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-6 pt-1">
                  {orgForm.logo_url ? (
                    <div className="relative group border rounded-xl p-2 bg-slate-50 dark:bg-slate-900 w-32 h-32 flex items-center justify-center shrink-0">
                      <img src={orgForm.logo_url} alt="Logo" className="max-w-full max-h-full object-contain" />
                      <button 
                        type="button"
                        className="absolute -top-2 -right-2 bg-red-500 text-white rounded-full p-1 opacity-0 group-hover:opacity-100 transition-opacity shadow-sm"
                        onClick={() => setOrgForm({ ...orgForm, logo_url: "" })}
                        title="Remove logo"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ) : (
                    <div className="border border-dashed rounded-xl p-4 bg-slate-50 dark:bg-slate-900 w-32 h-32 flex flex-col items-center justify-center text-muted-foreground text-xs text-center shrink-0">
                      <Building2 className="h-8 w-8 mb-2 opacity-40 text-primary" />
                      No logo uploaded
                    </div>
                  )}
                  <div className="space-y-2">
                    <Label htmlFor="org-logo-upload" className="cursor-pointer inline-flex h-9 items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow transition-colors hover:bg-primary/90 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50">
                      {isUploadingLogo ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : "Upload Logo"}
                    </Label>
                    <input id="org-logo-upload" type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} disabled={isUploadingLogo} />
                    <p className="text-xs text-muted-foreground max-w-sm">
                      Shown on your Invoices, Quotations, Bills, POs, and Marketing Posters. Recommended: 400x400 PNG/JPG.
                    </p>
                  </div>
                </div>
              </div>

              {/* Business Name, Email, Website */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2 md:col-span-2">
                  <Label>Business / Organization Name *</Label>
                  <Input 
                    value={orgForm.name} 
                    onChange={(e) => setOrgForm({ ...orgForm, name: e.target.value })} 
                    placeholder="e.g. Assay Solutions Pvt Ltd" 
                    required 
                  />
                </div>

                {/* Business Operating Category (Permanent & Read-only) */}
                <div className="space-y-1.5 md:col-span-2">
                  <div className="flex items-center justify-between">
                    <Label className="flex items-center gap-1.5 text-xs font-semibold">
                      <span>Business Category</span>
                      <Lock className="h-3.5 w-3.5 text-muted-foreground" />
                    </Label>
                    <span className="text-[11px] text-muted-foreground font-medium flex items-center gap-1">
                      <Lock className="h-3 w-3" /> Locked (Permanent setting)
                    </span>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-xl border bg-muted/40 text-sm">
                    <div className="flex items-center gap-2.5">
                      <Badge 
                        variant={getOrgCategory(org) === "retail" ? "secondary" : "default"} 
                        className={getOrgCategory(org) === "retail" ? "bg-amber-100 text-amber-900 border-amber-300 font-semibold" : "bg-primary/10 text-primary border-primary/20 font-semibold"}
                      >
                        {BUSINESS_CATEGORIES[getOrgCategory(org)].title}
                      </Badge>
                      <span className="text-xs text-muted-foreground">
                        {BUSINESS_CATEGORIES[getOrgCategory(org)].subtitle}
                      </span>
                    </div>
                    <span className="text-xs text-muted-foreground italic sm:text-right">
                      {getOrgCategory(org) === "retail" 
                        ? "Optimized for retail counter billing & quick client checkout." 
                        : "Full business workflow with client catalog & custom credit terms."}
                    </span>
                  </div>
                </div>
                <div className="space-y-2">
                  <Label>Official Business Email</Label>
                  <Input 
                    type="email" 
                    value={orgForm.email} 
                    onChange={(e) => setOrgForm({ ...orgForm, email: e.target.value })} 
                    placeholder="billing@yourbusiness.com" 
                  />
                  <p className="text-[11px] text-muted-foreground">Appears in invoice contact headers.</p>
                </div>
                <div className="space-y-2">
                  <Label>Business Website</Label>
                  <Input 
                    value={orgForm.website} 
                    onChange={(e) => setOrgForm({ ...orgForm, website: e.target.value })} 
                    placeholder="https://yourbusiness.com" 
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Section 2: Owner & Contact Information */}
          <Card>
            <CardHeader className="pb-4">
              <CardTitle className="text-base flex items-center gap-2">
                <User className="h-5 w-5 text-primary" /> Personal & Contact Details
              </CardTitle>
              <CardDescription>
                Owner profile and primary contact phone for communications and SMS/WhatsApp notifications.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>First Name</Label>
                  <Input 
                    value={profileForm.first_name} 
                    onChange={(e) => setProfileForm({ ...profileForm, first_name: e.target.value })} 
                    placeholder="First Name" 
                  />
                </div>
                <div className="space-y-2">
                  <Label>Last Name</Label>
                  <Input 
                    value={profileForm.last_name} 
                    onChange={(e) => setProfileForm({ ...profileForm, last_name: e.target.value })} 
                    placeholder="Last Name" 
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Primary Mobile / Contact Phone *</Label>
                  <Input
                    value={profileForm.phone || orgForm.phone}
                    onChange={(e) => handlePhoneChange(e.target.value)}
                    placeholder="10-digit mobile number"
                    maxLength={10}
                  />
                  <p className="text-[11px] text-muted-foreground">Used for SMS alerts, customer contact, and account verification.</p>
                </div>
                <div className="space-y-2">
                  <Label>Registered Login Email</Label>
                  <Input value={user?.email || ""} disabled className="bg-slate-50 dark:bg-slate-900 cursor-not-allowed text-muted-foreground" />
                  <p className="text-[11px] text-muted-foreground">Primary login email (securely managed by auth).</p>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Section 3: Registered Address & Location Details */}
          <Card>
            <CardHeader className="pb-4">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-base flex items-center gap-2">
                    <MapPin className="h-5 w-5 text-primary" /> Registered Address & Location
                  </CardTitle>
                  <CardDescription>
                    Official address printed on Invoices, Quotations, and Tax filings.
                  </CardDescription>
                </div>
                {Boolean(
                  (profile?.address_line || (org?.address as any)?.street || profileForm.address_line || orgForm.address.street)?.trim() &&
                  ((profile?.pincode || (org?.address as any)?.zip || profileForm.pincode || orgForm.address.zip)?.trim()?.length === 6)
                ) ? (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 px-2.5 py-1 rounded-full shrink-0 border border-emerald-200 dark:border-emerald-800/60">
                    <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" /> Successfully Submitted
                  </span>
                ) : (
                  <span className="text-[11px] font-semibold bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 px-2.5 py-1 rounded-full shrink-0 border border-amber-200 dark:border-amber-800/60">
                    Required for Invoicing
                  </span>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label>Complete Street Address *</Label>
                <Input
                  value={profileForm.address_line || orgForm.address.street}
                  onChange={(e) => handleAddressChange("street", e.target.value)}
                  placeholder="Shop/Office No., Building Name, Street, Landmark"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                <div className="space-y-2">
                  <Label>City *</Label>
                  <Input
                    value={profileForm.city || orgForm.address.city}
                    onChange={(e) => handleAddressChange("city", e.target.value)}
                    placeholder="City"
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label>State (GST Code) *</Label>
                  <Select
                    value={INDIAN_STATES.find(s => s.code === (profileForm.state || orgForm.address.state) || s.name.toLowerCase() === ((profileForm.state || orgForm.address.state) || "").toLowerCase())?.code || (profileForm.state || orgForm.address.state)}
                    onValueChange={(val) => handleAddressChange("state", val)}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select State" />
                    </SelectTrigger>
                    <SelectContent className="max-h-60">
                      {INDIAN_STATES.map((st) => (
                        <SelectItem key={st.code} value={st.code}>
                          {st.name} ({st.code})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>PIN Code *</Label>
                  <Input
                    value={profileForm.pincode || orgForm.address.zip}
                    onChange={(e) => handleAddressChange("zip", e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="6-digit PIN"
                    maxLength={6}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label>Country</Label>
                  <Input 
                    value={orgForm.address.country || "India"} 
                    onChange={(e) => setOrgForm(prev => ({ ...prev, address: { ...prev.address, country: e.target.value } }))} 
                    placeholder="India" 
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Unified Save Action */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 rounded-xl bg-slate-100 dark:bg-slate-900 border">
            <div className="text-sm text-muted-foreground">
              Saves both your personal profile and business organization details together.
            </div>
            <Button 
              size="lg" 
              onClick={saveAllProfileAndOrg} 
              disabled={isSavingAll} 
              className="w-full sm:w-auto font-semibold gap-2 shadow-sm px-8"
            >
              {isSavingAll ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              {isSavingAll ? "Saving Details..." : "Save All Details"}
            </Button>
          </div>

          {/* Sign Out Card */}
          <Card className="border-red-200/60 dark:border-red-900/40">
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2 text-red-600 dark:text-red-400">
                <LogOut className="h-5 w-5" /> Account Session & Sign Out
              </CardTitle>
              <CardDescription>
                Sign out of your active session on this device. You will need to log back in with your credentials.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
              <div className="space-y-1">
                <p className="text-sm font-medium">Logged in as {user?.email}</p>
                <p className="text-xs text-muted-foreground">Session is secure and active</p>
              </div>
              <Button 
                variant="destructive" 
                onClick={async () => {
                  await signOut();
                  navigate("/login");
                }}
                className="gap-2 font-medium shrink-0"
              >
                <LogOut className="h-4 w-4" />
                Sign Out
              </Button>
            </CardContent>
          </Card>

          {/* Danger Zone: Delete Business & Delete Account */}
          <Card className="border-red-300 dark:border-red-900/70 bg-red-50/30 dark:bg-red-950/10">
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2 text-red-700 dark:text-red-400">
                <AlertTriangle className="h-5 w-5" /> Danger Zone
              </CardTitle>
              <CardDescription className="text-red-700/80 dark:text-red-300/80">
                Irreversible destructive actions. Deleting a business removes only that business; deleting your account removes your entire login and all owned businesses from the database.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 pt-1">
              {/* Option 1: Delete Current Business Only */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl border border-red-200 dark:border-red-900/60 bg-white dark:bg-slate-950">
                <div className="space-y-0.5">
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Delete Business ({expectedBusinessName})
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Permanently delete only this business and its invoices, staff, and records. Your account ({user?.email}) will remain active.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => openDeleteModal("business")}
                  disabled={!org?.id}
                  className="border-red-300 text-red-700 hover:bg-red-600 hover:text-white hover:border-red-600 gap-1.5 font-semibold shrink-0"
                >
                  <Trash2 className="h-4 w-4" />
                  Delete Business
                </Button>
              </div>

              {/* Option 2: Delete Entire Account */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl border border-red-300 dark:border-red-900 bg-white dark:bg-slate-950">
                <div className="space-y-0.5">
                  <p className="text-sm font-bold text-red-700 dark:text-red-400">
                    Delete Account Permanently ({expectedAccountName})
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Permanently delete your entire account, profile, login credentials, and all businesses you own from the database.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="destructive"
                  onClick={() => openDeleteModal("account")}
                  className="gap-1.5 font-semibold shrink-0"
                >
                  <Trash2 className="h-4 w-4" />
                  Delete Account
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="invoices" className="space-y-6 mt-4">
              {/* Invoice Builder Sections & Fields Customization */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <Settings2 className="h-5 w-5 text-primary" />
                    Invoice Builder Sections (Form Inputs)
                  </CardTitle>
                  <CardDescription>
                    Control which optional input sections appear when creating or editing an invoice inside the builder.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {/* Terms & Conditions */}
                  <div className="flex items-center justify-between pb-3 border-b">
                    <div className="space-y-0.5">
                      <Label className="text-sm font-medium">Terms &amp; Conditions Input</Label>
                      <p className="text-xs text-muted-foreground">Show Terms &amp; Conditions editor block inside the invoice builder</p>
                    </div>
                    <Switch
                      checked={orgForm.invoice_preferences?.show_terms !== false}
                      onCheckedChange={(v) => handleTogglePreference("show_terms", v)}
                    />
                  </div>

                  {/* Customer Notes */}
                  <div className="flex items-center justify-between pb-3 border-b">
                    <div className="space-y-0.5">
                      <Label className="text-sm font-medium">Customer Notes Input</Label>
                      <p className="text-xs text-muted-foreground">Show Notes textarea inside the invoice builder</p>
                    </div>
                    <Switch
                      checked={orgForm.invoice_preferences?.show_notes !== false}
                      onCheckedChange={(v) => handleTogglePreference("show_notes", v)}
                    />
                  </div>

                  {/* Bank Account Details */}
                  <div className="flex items-center justify-between pb-3 border-b">
                    <div className="space-y-0.5">
                      <Label className="text-sm font-medium">Bank Account Selector</Label>
                      <p className="text-xs text-muted-foreground">Show bank account selection dropdown &amp; controls in invoice builder</p>
                    </div>
                    <Switch
                      checked={orgForm.invoice_preferences?.show_bank_details !== false}
                      onCheckedChange={(v) => handleTogglePreference("show_bank_details", v)}
                    />
                  </div>



                  {/* Compliance (optional) */}
                  <div className="flex items-center justify-between">
                    <div className="space-y-0.5">
                      <Label className="text-sm font-medium">Compliance (IRN / E-Way Bill)</Label>
                      <p className="text-xs text-muted-foreground">Show optional government compliance input fields (IRN hash, Ack No, E-Way Bill) in invoice builder</p>
                    </div>
                    <Switch
                      checked={orgForm.invoice_preferences?.show_compliance !== false}
                      onCheckedChange={(v) => handleTogglePreference("show_compliance", v)}
                    />
                  </div>

                  {/* Batch Number in Builder */}
                  <div className="flex items-center justify-between">
                    <div className="space-y-0.5">
                      <Label className="text-sm font-medium">Batch Number Field</Label>
                      <p className="text-xs text-muted-foreground">Show Batch Number input column in invoice builder line items</p>
                    </div>
                    <Switch
                      checked={orgForm.invoice_preferences?.show_batch_no !== false}
                      onCheckedChange={(v) => handleTogglePreference("show_batch_no", v)}
                    />
                  </div>
                </CardContent>
              </Card>

              {/* Referred By / Doctor (Retail) or Referred By / Prepared By (Industrial) Settings */}
              <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                  <div>
                    <CardTitle className="text-base flex items-center gap-2">
                      <UserCheck className="h-5 w-5 text-primary" />
                      {isRetail
                        ? "Custom Field (Referred By / Doctor Name)"
                        : "Custom Field (Referred By / Prepared By)"}
                    </CardTitle>
                    <CardDescription>
                      {isRetail
                        ? "Create multiple custom categories (e.g. Referred By, Doctor Name, Consultant) for the Invoice Builder dropdown."
                        : "Create multiple custom categories (e.g. Referred By, Prepared By, Created By, Consultant) for the Invoice Builder dropdown."}
                    </CardDescription>
                  </div>
                  <Button size="sm" onClick={saveOrg}>Save Preferences</Button>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex items-center justify-between pb-3 border-b">
                    <div className="space-y-0.5">
                      <Label className="text-sm font-medium">
                        {isRetail
                          ? 'Enable "Custom Field (Referred By / Doctor Name)" on Invoices'
                          : 'Enable "Custom Field (Referred By / Prepared By)" on Invoices'}
                      </Label>
                      <p className="text-xs text-muted-foreground">
                        Allows picking any created category from the dropdown in Invoice Builder and printing it on invoice PDFs.
                      </p>
                    </div>
                    <Switch
                      checked={orgForm.invoice_preferences?.show_referred_by !== false}
                      onCheckedChange={(v) => handleTogglePreference("show_referred_by", v)}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">
                      Add Custom Field Categories
                    </Label>
                    <div className="flex gap-2">
                      <Input
                        placeholder={isRetail ? "e.g. Referred By, Doctor Name, Consultant" : "e.g. Referred By, Prepared By, Created By, Consultant"}
                        value={newReferredByOption}
                        onChange={(e) => setNewReferredByOption(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleAddReferredByOption();
                          }
                        }}
                        className="h-9 text-xs flex-1"
                      />
                      <Button type="button" size="sm" onClick={handleAddReferredByOption} className="h-9 px-3">
                        <Plus className="h-4 w-4 mr-1" /> Add
                      </Button>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Press Enter or click Add (you can add multiple separated by commas or one by one). All added categories appear in the Invoice Builder dropdown.
                    </p>
                  </div>

                  {Array.isArray(orgForm.invoice_preferences?.referred_by_options) && orgForm.invoice_preferences.referred_by_options.length > 0 && (
                    <div className="pt-2">
                      <Label className="text-xs text-muted-foreground block mb-1.5">
                        Configured Options ({orgForm.invoice_preferences.referred_by_options.length}):
                      </Label>
                      <div className="flex flex-wrap gap-2">
                        {orgForm.invoice_preferences.referred_by_options.map((opt: string, idx: number) => (
                          <Badge key={idx} variant="secondary" className="px-2.5 py-1 text-xs flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 border">
                            <span>{opt}</span>
                            <button
                              type="button"
                              onClick={() => handleRemoveReferredByOption(idx)}
                              className="text-slate-400 hover:text-red-500 rounded-full p-0.5"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Invoice PDF & Print Document Options */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <Printer className="h-5 w-5 text-primary" />
                    Invoice PDF &amp; Document Display Options
                  </CardTitle>
                  <CardDescription>
                    Configure what sections and payment details appear on your downloaded invoice PDFs, printed bills, and client portal.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {/* Bank & UPI Details on PDF */}
                  <div className="flex items-center justify-between pb-3 border-b">
                    <div className="space-y-0.5">
                      <Label className="text-sm font-medium">Show Bank Account &amp; UPI Details on PDF</Label>
                      <p className="text-xs text-muted-foreground">Print your default bank account details, IFSC, and UPI payment instructions on generated invoice PDFs</p>
                    </div>
                    <Switch
                      checked={orgForm.invoice_preferences?.pdf_show_bank_details !== false}
                      onCheckedChange={(v) => handleTogglePreference("pdf_show_bank_details", v)}
                    />
                  </div>

                  {/* Terms & Conditions on PDF */}
                  <div className="flex items-center justify-between pb-3 border-b">
                    <div className="space-y-0.5">
                      <Label className="text-sm font-medium">Show Terms &amp; Conditions on PDF</Label>
                      <p className="text-xs text-muted-foreground">Print standard Terms &amp; Conditions block on generated invoice PDFs</p>
                    </div>
                    <Switch
                      checked={orgForm.invoice_preferences?.pdf_show_terms !== false}
                      onCheckedChange={(v) => handleTogglePreference("pdf_show_terms", v)}
                    />
                  </div>

                  {/* Customer Notes on PDF */}
                  <div className="flex items-center justify-between pb-3 border-b">
                    <div className="space-y-0.5">
                      <Label className="text-sm font-medium">Show Customer Notes on PDF</Label>
                      <p className="text-xs text-muted-foreground">Print customer notes, remarks, and thank you message on generated invoice PDFs</p>
                    </div>
                    <Switch
                      checked={orgForm.invoice_preferences?.pdf_show_notes !== false}
                      onCheckedChange={(v) => handleTogglePreference("pdf_show_notes", v)}
                    />
                  </div>

                  {/* Auto Round Off on PDF */}
                  <div className="flex items-center justify-between pb-3 border-b">
                    <div className="space-y-0.5">
                      <Label className="text-sm font-medium">Auto Round Off Total on PDF</Label>
                      <p className="text-xs text-muted-foreground">Automatically round off the final payable invoice total to the nearest whole rupee</p>
                    </div>
                    <Switch
                      checked={orgForm.invoice_preferences?.auto_round_off !== false}
                      onCheckedChange={(v) => handleTogglePreference("auto_round_off", v)}
                    />
                  </div>

                  {/* Authorized Signature on PDF */}
                  <div className="flex items-center justify-between pb-3 border-b">
                    <div className="space-y-0.5">
                      <Label className="text-sm font-medium">Include Authorized Signature on PDF</Label>
                      <p className="text-xs text-muted-foreground">Print authorized signatory line, uploaded signature, and company stamp block on invoice documents</p>
                    </div>
                    <Switch
                      checked={orgForm.invoice_preferences?.pdf_show_signature !== false}
                      onCheckedChange={(v) => handleTogglePreference("pdf_show_signature", v)}
                    />
                  </div>

                  {/* Print Batch No on PDF */}
                  <div className="flex items-center justify-between">
                    <div className="space-y-0.5">
                      <Label className="text-sm font-medium">Print Batch Number on PDF &amp; POS Receipts</Label>
                      <p className="text-xs text-muted-foreground">Print assigned batch numbers under item names on generated invoice PDFs and thermal receipts</p>
                    </div>
                    <Switch
                      checked={orgForm.invoice_preferences?.pdf_show_batch_no !== false}
                      onCheckedChange={(v) => handleTogglePreference("pdf_show_batch_no", v)}
                    />
                  </div>
                </CardContent>
              </Card>

              {/* Authorized Signature Setup */}
              <SignatureSettingsTab />

              {/* Invoice Defaults & Numbering */}
              <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                  <div>
                    <CardTitle className="text-base">Invoice Defaults &amp; Numbering</CardTitle>
                    <CardDescription className="text-xs">Configure default invoice prefix format and payment terms</CardDescription>
                  </div>
                  <Button size="sm" onClick={saveOrg}>Save Defaults</Button>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="col-span-1 md:col-span-2 space-y-2 mb-2">
                      <Label>Invoice Number Format</Label>
                      <Input value={orgForm.invoice_prefix} onChange={(e) => setOrgForm({ ...orgForm, invoice_prefix: e.target.value })} placeholder="e.g. INV-01 or INV-{YYYY}-{NNNN}" />
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                        By default, invoices follow short sequence <code className="bg-slate-100 dark:bg-slate-800 px-1 rounded">INV-01, INV-02...</code>. You can customize format using placeholders, e.g. <code className="bg-slate-100 dark:bg-slate-800 px-1 rounded">INV-{`{YYYY}`}-{`{NNNN}`}</code> produces INV-2026-0001, <code className="bg-slate-100 dark:bg-slate-800 px-1 rounded">SALES-{`{YY}`}-{`{NN}`}</code> produces SALES-26-01.
                      </p>
                    </div>
                    <div className="space-y-2">
                      <Label>Payment Terms (days) — set 0 for Due on Receipt</Label>
                      <Input 
                        type="number" 
                        min={0}
                        value={orgForm.payment_terms} 
                        onChange={(e) => {
                          const raw = e.target.value;
                          const parsed = raw === "" ? 0 : parseInt(raw, 10);
                          setOrgForm({ ...orgForm, payment_terms: isNaN(parsed) ? 0 : Math.max(0, parsed) });
                        }} 
                      />
                      <p className="text-xs text-muted-foreground">
                        {orgForm.payment_terms === 0 ? "⚡ 0 Days: Due on Receipt (Payment terms & Due Date hidden on invoice builder & documents)" : `Payment due within ${orgForm.payment_terms} days`}
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Bank Accounts */}
              <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                  <div>
                    <CardTitle className="text-base">Bank Accounts</CardTitle>
                    <CardDescription className="text-xs">Manage bank accounts and select which account is used by default for invoices</CardDescription>
                  </div>
                  <Button size="sm" onClick={() => {
                    setBankForm({ bank_name: "", account_holder_name: "", account_number: "", ifsc: "", branch: "", upi_id: "" });
                    setEditBankId(null);
                    setBankDialogOpen(true);
                  }}>
                    <Plus className="mr-1 h-4 w-4" /> Add Bank Account
                  </Button>
                </CardHeader>
                <CardContent>
                  {bankAccounts.length === 0 ? (
                    <div className="p-8 text-center text-sm text-muted-foreground">
                      No bank accounts added. Click 'Add Bank Account' to add one.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {bankAccounts.map((account) => {
                        let notesData = { branch: "", account_holder_name: "" };
                        try {
                          if (account.notes) notesData = JSON.parse(account.notes);
                        } catch (e) {}
                        
                        const isDefault = pickDefaultBankAccount(bankAccounts, { ...org, ...orgForm })?.id === account.id;

                        return (
                          <div key={account.id} className={`p-4 rounded-xl border relative transition-all ${isDefault ? 'bg-blue-50/50 dark:bg-blue-950/20 border-blue-300 dark:border-blue-700 shadow-xs' : 'bg-slate-50 dark:bg-slate-900 border-border'}`}>
                            <div className="absolute top-4 right-4 flex items-center gap-1.5">
                              {isDefault ? (
                                <Badge className="bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-[11px] shadow-xs">
                                  ★ Default
                                </Badge>
                              ) : (
                                <Button 
                                  variant="outline" 
                                  size="sm" 
                                  className="h-7 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-primary hover:text-white"
                                  onClick={() => handleSetDefaultBank(account)}
                                >
                                  Set as Default
                                </Button>
                              )}
                              <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-foreground" onClick={() => handleEditBankAccount(account)}>
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-destructive" onClick={() => deleteBankAccount(account.id)}>
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                            <div className="flex items-center gap-3 mb-4 pr-32">
                              <div className={`h-10 w-10 rounded-full flex items-center justify-center shrink-0 ${isDefault ? 'bg-blue-600 text-white' : 'bg-blue-100 dark:bg-blue-900/30 text-blue-600'}`}>
                                <Landmark className="h-5 w-5" />
                              </div>
                              <div className="min-w-0">
                                <h4 className="font-semibold truncate">{account.bank_name || "Unknown Bank"}</h4>
                                <p className="text-xs text-muted-foreground truncate">{account.name}</p>
                              </div>
                            </div>
                            <div className="space-y-1.5 text-xs">
                              <div className="grid grid-cols-3 gap-1">
                                <span className="text-muted-foreground">Account:</span>
                                <span className="col-span-2 font-mono font-medium">
                                  {account.account_number ? `••••${account.account_number.slice(-4)}` : "—"}
                                </span>
                              </div>
                              <div className="grid grid-cols-3 gap-1">
                                <span className="text-muted-foreground">IFSC:</span>
                                <span className="col-span-2 font-mono font-medium">{account.ifsc || "—"}</span>
                              </div>
                              <div className="grid grid-cols-3 gap-1">
                                <span className="text-muted-foreground">Branch:</span>
                                <span className="col-span-2">{notesData.branch || "—"}</span>
                              </div>
                              {account.upi_id && (
                                <div className="grid grid-cols-3 gap-1">
                                  <span className="text-muted-foreground">UPI ID:</span>
                                  <span className="col-span-2 font-medium text-primary">{account.upi_id}</span>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Terms & Conditions */}
              <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                  <div>
                    <CardTitle className="text-base">Terms &amp; Conditions</CardTitle>
                    <CardDescription className="text-xs">Default terms and customer notes that will automatically appear on new invoices</CardDescription>
                  </div>
                  <Button 
                    size="sm" 
                    onClick={saveTermsAndNotes}
                    disabled={isSavingTermsNotes}
                  >
                    {isSavingTermsNotes ? "Saving..." : "Save Terms & Notes"}
                  </Button>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-2">
                    <Label>Default Terms &amp; Conditions</Label>
                    <Textarea 
                      value={orgForm.default_terms} 
                      onChange={(e) => setOrgForm({ ...orgForm, default_terms: e.target.value })} 
                      placeholder="e.g. 1. Goods once sold will not be returned.&#10;2. Payment is due within 30 days." 
                      rows={4} 
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Customer Notes</Label>
                    <Textarea 
                      value={orgForm.default_notes} 
                      onChange={(e) => setOrgForm({ ...orgForm, default_notes: e.target.value })} 
                      placeholder="Thanks for your business." 
                      rows={3} 
                    />
                  </div>
                </CardContent>
              </Card>

              {/* GST Settings */}
              <Card>
                <CardHeader><CardTitle className="text-base">GST Settings</CardTitle></CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <Label>Enable GST</Label>
                      <p className="text-xs text-slate-600 dark:text-slate-300">Show GST details on invoices</p>
                    </div>
                    <Switch checked={orgForm.gst_enabled} onCheckedChange={(v) => setOrgForm({ ...orgForm, gst_enabled: v })} />
                  </div>
                  {orgForm.gst_enabled && (
                    <>
                      {/* GST Number moved to Business Details top */}
                      <div className="flex items-center justify-between">
                        <div>
                          <Label>Show Client GST</Label>
                          <p className="text-xs text-slate-600 dark:text-slate-300">Include client's GST number on invoice for input tax credit claims</p>
                        </div>
                        <Switch checked={orgForm.show_client_gst} onCheckedChange={(v) => setOrgForm({ ...orgForm, show_client_gst: v })} />
                      </div>
                    </>
                  )}
                </CardContent>
              </Card>

              {/* Automations (Positioned at the very bottom) */}
              <Card className="bg-slate-900 border-slate-800 text-slate-50">
                <CardHeader>
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <CardTitle className="flex items-center gap-2 text-slate-50 text-base">
                      <Bell className="h-5 w-5 text-purple-400" />
                      Automations &amp; Scheduled Reminders
                    </CardTitle>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700 hover:text-white gap-1.5"
                      onClick={handleRunOverdueReminders}
                      disabled={isRunningReminders}
                    >
                      {isRunningReminders ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Checking Overdue...
                        </>
                      ) : (
                        <>
                          <Play className="h-3.5 w-3.5 text-purple-400" />
                          Run Overdue Check Now
                        </>
                      )}
                    </Button>
                  </div>
                  <CardDescription className="text-slate-400">
                    Automate notifications and reminders for your invoices and customers
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex items-center justify-between p-3 rounded-lg bg-slate-800/60 border border-slate-800">
                    <div className="space-y-0.5 pr-4">
                      <Label className="text-sm font-medium text-slate-100">Automate Overdue Reminders</Label>
                      <p className="text-xs text-slate-400">
                        Automatically send WhatsApp and Email payment reminders when invoices pass their due date.
                      </p>
                    </div>
                    <Switch
                      checked={orgForm.automate_overdue_reminders}
                      onCheckedChange={handleToggleAutomation}
                    />
                  </div>
                </CardContent>
              </Card>

              <Dialog open={bankDialogOpen} onOpenChange={setBankDialogOpen}>
                <DialogContent>
                  <DialogHeader><DialogTitle>{editBankId ? "Edit Bank Account" : "Add Bank Account"}</DialogTitle></DialogHeader>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2 col-span-2">
                      <Label>Account Holder Name *</Label>
                      <Input value={bankForm.account_holder_name} onChange={(e) => setBankForm({ ...bankForm, account_holder_name: e.target.value })} placeholder="Business Name or Individual Name" />
                    </div>
                    <div className="space-y-2">
                      <Label>Bank Name</Label>
                      <Input value={bankForm.bank_name} onChange={(e) => setBankForm({ ...bankForm, bank_name: e.target.value })} placeholder="e.g. HDFC Bank" />
                    </div>
                    <div className="space-y-2">
                      <Label>Account Number</Label>
                      <Input value={bankForm.account_number} onChange={(e) => setBankForm({ ...bankForm, account_number: e.target.value })} placeholder="Account Number" />
                    </div>
                    <div className="space-y-2">
                      <Label>IFSC Code</Label>
                      <Input value={bankForm.ifsc} onChange={(e) => setBankForm({ ...bankForm, ifsc: e.target.value.toUpperCase() })} placeholder="e.g. HDFC0001234" />
                    </div>
                    <div className="space-y-2">
                      <Label>Branch</Label>
                      <Input value={bankForm.branch} onChange={(e) => setBankForm({ ...bankForm, branch: e.target.value })} placeholder="Branch Location" />
                    </div>
                    <div className="space-y-2 col-span-2">
                      <Label>UPI ID (Optional)</Label>
                      <Input value={bankForm.upi_id} onChange={(e) => setBankForm({ ...bankForm, upi_id: e.target.value })} placeholder="e.g. yourname@upi" />
                    </div>
                  </div>
                  <DialogFooter>
                    <Button variant="outline" onClick={() => setBankDialogOpen(false)} disabled={bankSaving}>Cancel</Button>
                    <Button onClick={saveBankAccount} disabled={bankSaving}>{bankSaving ? "Saving..." : "Save"}</Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>

              <div className="pt-2">
                <Button onClick={saveOrg}>Save All Preferences</Button>
              </div>
        </TabsContent>

        <TabsContent value="purchases" className="space-y-6 mt-4">
          {/* Purchase Invoice / Bill Builder Sections & Preferences */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Receipt className="h-5 w-5 text-primary" />
                Purchase Invoice / Bill Builder Sections (Form Inputs)
              </CardTitle>
              <CardDescription>
                Control which optional input sections appear when creating or editing a purchase bill in the builder.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Terms & Conditions */}
              <div className="flex items-center justify-between pb-3 border-b">
                <div className="space-y-0.5">
                  <Label className="text-sm font-medium">Terms &amp; Conditions Input</Label>
                  <p className="text-xs text-muted-foreground">Show Terms &amp; Conditions editor block inside the purchase invoice builder</p>
                </div>
                <Switch
                  checked={orgForm.invoice_preferences?.bill_show_terms !== false}
                  onCheckedChange={(v) => handleTogglePreference("bill_show_terms", v)}
                />
              </div>

              {/* Notes */}
              <div className="flex items-center justify-between pb-3 border-b">
                <div className="space-y-0.5">
                  <Label className="text-sm font-medium">Notes Input</Label>
                  <p className="text-xs text-muted-foreground">Show Notes textarea inside the purchase invoice builder</p>
                </div>
                <Switch
                  checked={orgForm.invoice_preferences?.bill_show_notes !== false}
                  onCheckedChange={(v) => handleTogglePreference("bill_show_notes", v)}
                />
              </div>



              {/* Compliance */}
              <div className="flex items-center justify-between pb-3 border-b">
                <div className="space-y-0.5">
                  <Label className="text-sm font-medium">Compliance (IRN / E-Way Bill)</Label>
                  <p className="text-xs text-muted-foreground">Show optional government compliance input fields (IRN hash, Ack No, E-Way Bill) in purchase invoice builder</p>
                </div>
                <Switch
                  checked={orgForm.invoice_preferences?.bill_show_compliance !== false}
                  onCheckedChange={(v) => handleTogglePreference("bill_show_compliance", v)}
                />
              </div>

              {/* Batch Number in Purchase Bill */}
              <div className="flex items-center justify-between pb-3 border-b">
                <div className="space-y-0.5">
                  <Label className="text-sm font-medium">Batch Number Field</Label>
                  <p className="text-xs text-muted-foreground">Show Batch Number input column in purchase bill line items</p>
                </div>
                <Switch
                  checked={orgForm.invoice_preferences?.bill_show_batch_no !== false}
                  onCheckedChange={(v) => handleTogglePreference("bill_show_batch_no", v)}
                />
              </div>

              {/* Default Add Stock */}
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label className="text-sm font-medium">Default "Add stock to inventory"</Label>
                  <p className="text-xs text-muted-foreground">Automatically keep "Add stock to inventory" checked by default when opening a new purchase bill</p>
                </div>
                <Switch
                  checked={orgForm.invoice_preferences?.bill_default_add_stock !== false}
                  onCheckedChange={(v) => handleTogglePreference("bill_default_add_stock", v)}
                />
              </div>
            </CardContent>
          </Card>

          {/* Purchase PDF & Print Document Options */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Printer className="h-5 w-5 text-primary" />
                Purchase PDF &amp; Document Display Options
              </CardTitle>
              <CardDescription>
                Configure what sections and payment details appear on your downloaded purchase invoice PDFs, printed bills, and vendor records.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Bank & UPI Details on Bill / PDF */}
              <div className="flex items-center justify-between pb-3 border-b">
                <div className="space-y-0.5">
                  <Label className="text-sm font-medium">Show Bank Account &amp; UPI Details on Bill / PDF</Label>
                  <p className="text-xs text-muted-foreground">Print bank account and payment details on generated purchase invoice PDFs</p>
                </div>
                <Switch
                  checked={orgForm.invoice_preferences?.bill_pdf_show_bank_details !== false}
                  onCheckedChange={(v) => handleTogglePreference("bill_pdf_show_bank_details", v)}
                />
              </div>

              {/* Terms & Conditions on Bill / PDF */}
              <div className="flex items-center justify-between pb-3 border-b">
                <div className="space-y-0.5">
                  <Label className="text-sm font-medium">Show Terms &amp; Conditions on Bill / PDF</Label>
                  <p className="text-xs text-muted-foreground">Print standard Purchase Terms &amp; Conditions block on generated purchase invoice PDFs</p>
                </div>
                <Switch
                  checked={orgForm.invoice_preferences?.bill_pdf_show_terms !== false}
                  onCheckedChange={(v) => handleTogglePreference("bill_pdf_show_terms", v)}
                />
              </div>

              {/* Notes on Bill / PDF */}
              <div className="flex items-center justify-between pb-3 border-b">
                <div className="space-y-0.5">
                  <Label className="text-sm font-medium">Show Notes on Bill / PDF</Label>
                  <p className="text-xs text-muted-foreground">Print purchase notes, vendor remarks, and instructions on generated purchase invoice PDFs</p>
                </div>
                <Switch
                  checked={orgForm.invoice_preferences?.bill_pdf_show_notes !== false}
                  onCheckedChange={(v) => handleTogglePreference("bill_pdf_show_notes", v)}
                />
              </div>

              {/* Auto Round Off on Bill / PDF */}
              <div className="flex items-center justify-between pb-3 border-b">
                <div className="space-y-0.5">
                  <Label className="text-sm font-medium">Auto Round Off Total on Bill / PDF</Label>
                  <p className="text-xs text-muted-foreground">Automatically round off the final purchase bill total to the nearest whole rupee</p>
                </div>
                <Switch
                  checked={orgForm.invoice_preferences?.bill_pdf_auto_round_off !== false}
                  onCheckedChange={(v) => handleTogglePreference("bill_pdf_auto_round_off", v)}
                />
              </div>

              {/* Authorized Signature on Bill / PDF */}
              <div className="flex items-center justify-between pb-3 border-b">
                <div className="space-y-0.5">
                  <Label className="text-sm font-medium">Include Authorized Signature on Bill / PDF</Label>
                  <p className="text-xs text-muted-foreground">Print authorized signatory line, uploaded signature, and company stamp block on purchase bills</p>
                </div>
                <Switch
                  checked={orgForm.invoice_preferences?.bill_pdf_show_signature !== false}
                  onCheckedChange={(v) => handleTogglePreference("bill_pdf_show_signature", v)}
                />
              </div>

              {/* Print Batch No on Purchase Bill PDF */}
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label className="text-sm font-medium">Print Batch Number on Purchase PDF</Label>
                  <p className="text-xs text-muted-foreground">Print batch numbers under item names on purchase bill PDFs</p>
                </div>
                <Switch
                  checked={orgForm.invoice_preferences?.bill_pdf_show_batch_no !== false}
                  onCheckedChange={(v) => handleTogglePreference("bill_pdf_show_batch_no", v)}
                />
              </div>
            </CardContent>
          </Card>

          {/* Purchase Defaults & Numbering */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base flex items-center gap-2">
                  <Hash className="h-5 w-5 text-primary" />
                  Purchase Invoice Defaults &amp; Numbering
                </CardTitle>
                <CardDescription className="text-xs">Configure purchase bill prefix format, starting sequence number, and default payment terms</CardDescription>
              </div>
              <Button size="sm" onClick={handleSavePurchaseDefaults} disabled={isSavingPurchaseDefaults}>
                {isSavingPurchaseDefaults ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : null}
                Save Defaults
              </Button>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-2">
                  <Label>Purchase Invoice Prefix</Label>
                  <Input 
                    value={orgForm.bill_prefix} 
                    onChange={(e) => setOrgForm({ ...orgForm, bill_prefix: e.target.value })} 
                    placeholder="e.g. BILL or PUR" 
                  />
                  <p className="text-xs text-muted-foreground">
                    Prefix used when auto-generating purchase invoice numbers (e.g. BILL-0001).
                  </p>
                </div>
                <div className="space-y-2">
                  <Label>Next Sequence Number</Label>
                  <Input 
                    type="number" 
                    min={1} 
                    value={orgForm.next_bill_number} 
                    onChange={(e) => setOrgForm({ ...orgForm, next_bill_number: parseInt(e.target.value) || 1 })} 
                  />
                  <p className="text-xs text-muted-foreground">
                    The sequence counter for the next purchase invoice created.
                  </p>
                </div>
                <div className="space-y-2">
                  <Label>Default Payment Terms (days)</Label>
                  <Input 
                    type="number" 
                    min={0} 
                    value={orgForm.default_bill_payment_terms} 
                    onChange={(e) => setOrgForm({ ...orgForm, default_bill_payment_terms: parseInt(e.target.value) || 0 })} 
                    placeholder="e.g. 0 for Due on Receipt, 30"
                  />
                  <p className="text-xs text-muted-foreground">
                    Set 0 for "Due on Receipt" (automatically streamlines top layout by hiding Due Date).
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Default Terms & Notes for Purchases */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base flex items-center gap-2">
                  <FileText className="h-5 w-5 text-primary" />
                  Default Terms &amp; Notes for Purchase Invoices
                </CardTitle>
                <CardDescription className="text-xs">Standard notes and terms pre-filled whenever you create a new purchase bill</CardDescription>
              </div>
              <Button size="sm" onClick={handleSavePurchaseTermsNotes} disabled={isSavingPurchaseTermsNotes}>
                {isSavingPurchaseTermsNotes ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : null}
                Save Terms &amp; Notes
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label>Default Purchase Notes</Label>
                <Textarea 
                  value={orgForm.default_bill_notes} 
                  onChange={(e) => setOrgForm({ ...orgForm, default_bill_notes: e.target.value })} 
                  rows={3} 
                  placeholder="Standard purchase remarks, vendor instructions, receiving notes..." 
                />
              </div>
              <div className="space-y-2">
                <Label>Default Purchase Terms &amp; Conditions</Label>
                <Textarea 
                  value={orgForm.default_bill_terms} 
                  onChange={(e) => setOrgForm({ ...orgForm, default_bill_terms: e.target.value })} 
                  rows={3} 
                  placeholder="Standard purchase terms, goods inspection period, payment schedule, return conditions..." 
                />
              </div>
            </CardContent>
          </Card>

          {/* Inventory & Stock Integration for Purchases */}
          <Card className="border-blue-100 bg-blue-50/30 dark:bg-blue-950/20 dark:border-blue-900">
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2 text-blue-900 dark:text-blue-300">
                <Package className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                Inventory &amp; Auto-Catalog Integration
              </CardTitle>
              <CardDescription className="text-xs text-blue-800/80 dark:text-blue-400">
                How purchase invoices interact with your products catalog and inventory stock
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-slate-700 dark:text-slate-300">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>
                  <strong>Auto-Add to Catalog:</strong> When you enter any new item in a purchase bill and save with "Add stock to inventory" enabled, it is automatically created in your Items catalog as a Product item.
                </span>
              </div>
              <div className="flex items-start gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>
                  <strong>Selling Price Pre-Configuration:</strong> You can enter the selling price (Sell Price ₹) directly in the purchase line item so it gets saved to the item's catalog rate immediately for future sales.
                </span>
              </div>
              <div className="flex items-start gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>
                  <strong>Stock Movements &amp; Audit Trail:</strong> Every purchased quantity automatically increments inventory stock and logs a verifiable stock movement entry linked to the bill.
                </span>
              </div>
              <div className="pt-2">
                <Button 
                  variant="outline" 
                  size="sm" 
                  onClick={() => setSearchParams({ tab: "inventory" })}
                  className="bg-white dark:bg-background"
                >
                  <Package className="h-4 w-4 mr-1.5" /> Manage Inventory Settings ↗
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="inventory" className="space-y-6 mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Package className="h-5 w-5 text-primary" />
                Inventory Management &amp; Stock Tracking
              </CardTitle>
              <CardDescription>
                Configure real-time stock deduction, low stock alert thresholds, sub-units, and multi-warehouse storage.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <Label className="text-base font-medium">Enable Inventory Tracking</Label>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Turn on if you sell physical products. Stock auto-deducts on each invoice. Service businesses can leave this off.
                  </p>
                </div>
                <Switch checked={orgForm.inventory_enabled} onCheckedChange={(v) => setOrgForm({ ...orgForm, inventory_enabled: v })} />
              </div>

              {orgForm.inventory_enabled && (
                <div className="space-y-2 p-4 rounded-lg bg-muted/40 border">
                  <Label>Low Stock Alert Threshold</Label>
                  <Input
                    type="number"
                    min={0}
                    value={orgForm.low_stock_threshold}
                    onChange={(e) => setOrgForm({ ...orgForm, low_stock_threshold: parseFloat(e.target.value) || 0 })}
                  />
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Items at or below this stock level appear in the dashboard low-stock alert.
                  </p>
                </div>
              )}

              <div className="flex items-center justify-between border-t pt-4">
                <div>
                  <Label className="text-base font-medium">Enable Sub Units (e.g. 1 Box = 10 Packs)</Label>
                  <p className="text-xs text-slate-600 dark:text-slate-300">Allows selling products in smaller sub-units.</p>
                </div>
                <Switch checked={orgForm.sub_unit_enabled} onCheckedChange={(v) => setOrgForm({ ...orgForm, sub_unit_enabled: v })} />
              </div>

              <div className="flex items-center justify-between border-t pt-4">
                <div>
                  <Label className="text-base font-medium">Multi-Warehouse Support</Label>
                  <p className="text-xs text-slate-600 dark:text-slate-300">Track and transfer inventory across multiple physical warehouses or godowns.</p>
                </div>
                <div className="flex items-center gap-3">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setAddWarehouseOpen(true)}
                  >
                    <Plus className="mr-1 h-3.5 w-3.5" /> Add Warehouse
                  </Button>
                  <Switch checked={orgForm.multi_warehouse_enabled} onCheckedChange={(v) => setOrgForm({ ...orgForm, multi_warehouse_enabled: v })} />
                </div>
              </div>

              <div className="pt-2">
                <Button onClick={saveOrg} className="font-medium">
                  Save Inventory Settings
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Tax Rates & GST Slabs Section (Embedded in Inventory) */}
          <Card className="border-indigo-100 bg-indigo-50/40">
            <CardHeader className="pb-3">
              <CardTitle className="text-base text-indigo-950">Official GST Slabs</CardTitle>
              <CardDescription className="text-xs text-indigo-700">
                Standard GST tax slabs configured across your catalog, items, and billing
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
                {INDIAN_GST_SLABS.map((slab) => (
                  <div key={slab.id} className="p-3 bg-white rounded-lg border border-indigo-100 shadow-sm flex flex-col justify-between">
                    <div>
                      <span className="inline-block px-2 py-0.5 text-xs font-bold bg-indigo-100 text-indigo-800 rounded mb-1.5">
                        {slab.rate}%
                      </span>
                      <div className="font-semibold text-xs text-slate-800 line-clamp-1">{slab.name.split(" - ")[1] || slab.name}</div>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-2">
                      {slab.rate === 0 && "Exempted goods & services"}
                      {slab.rate === 3 && "Gold, silver & precious metals"}
                      {slab.rate === 5 && "Essential goods & food items"}
                      {slab.rate === 18 && "Standard goods & services"}
                      {slab.rate === 40 && "Luxury & sin goods"}
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base">Custom / Saved Tax Rates</CardTitle>
                <CardDescription className="text-xs">Database tax rate entries synced with your items and billing</CardDescription>
              </div>
              <Button size="sm" onClick={() => {
                setTaxForm({ name: "", rate: 18, is_default: false });
                setTaxDialogOpen(true);
              }}>
                <Plus className="mr-1 h-4 w-4" /> Add Tax Rate
              </Button>
            </CardHeader>
            <CardContent className="p-0">
              {taxRates.length === 0 ? (
                <div className="p-8 text-center text-sm text-muted-foreground">
                  No custom tax rates saved. Standard 5 GST slabs are automatically active.
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead>Rate</TableHead>
                      <TableHead>Default</TableHead>
                      <TableHead className="w-16"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {taxRates.map((t) => (
                      <TableRow key={t.id}>
                        <TableCell className="font-medium">{t.name}</TableCell>
                        <TableCell>{t.rate}%</TableCell>
                        <TableCell>{t.is_default ? "Yes" : "—"}</TableCell>
                        <TableCell>
                          <Button variant="ghost" size="icon" onClick={() => deleteTaxRate(t.id)}>
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>

          <Dialog open={taxDialogOpen} onOpenChange={setTaxDialogOpen}>
            <DialogContent>
              <DialogHeader><DialogTitle>Add Tax Rate</DialogTitle></DialogHeader>
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>Preset Slab</Label>
                  <Select onValueChange={(val) => {
                    const slab = INDIAN_GST_SLABS.find(s => s.id === val);
                    if (slab) {
                      setTaxForm(prev => ({ ...prev, name: slab.name, rate: slab.rate }));
                    }
                  }}>
                    <SelectTrigger><SelectValue placeholder="Pick a standard GST slab" /></SelectTrigger>
                    <SelectContent>
                      {INDIAN_GST_SLABS.map(s => (
                        <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Name</Label>
                  <Input value={taxForm.name} onChange={(e) => setTaxForm({ ...taxForm, name: e.target.value })} placeholder="e.g. GST 18%" />
                </div>
                <div className="space-y-2">
                  <Label>Rate (%)</Label>
                  <Input type="number" step="0.01" value={taxForm.rate} onChange={(e) => setTaxForm({ ...taxForm, rate: parseFloat(e.target.value) || 0 })} />
                </div>
                <div className="flex items-center gap-2">
                  <Checkbox checked={taxForm.is_default} onCheckedChange={(v) => setTaxForm({ ...taxForm, is_default: !!v })} />
                  <Label>Set as default</Label>
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setTaxDialogOpen(false)}>Cancel</Button>
                <Button onClick={saveTaxRate}>Save</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </TabsContent>

        <TabsContent value="templates" className="space-y-6 mt-4">
          <InvoiceTemplatePage embedded={true} />
        </TabsContent>

        <TabsContent value="custom-fields" className="space-y-6 mt-4">
          <CustomFieldsPage embedded={true} />
        </TabsContent>

        <TabsContent value="support" className="space-y-6 mt-4">
          <SupportPage />
        </TabsContent>
        
        </Tabs>
        <AddWarehouseDialog
        open={addWarehouseOpen}
        onOpenChange={setAddWarehouseOpen}
        onWarehouseAdded={() => {
          toast({ title: "Warehouse added successfully" });
        }}
      />
      {/* Supabase / Vercel Style 3-Box Delete Confirmation Modal */}
      <Dialog open={!!deleteModalMode} onOpenChange={(open) => !open && !isDeletingEntity && setDeleteModalMode(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-700 dark:text-red-400">
              <AlertTriangle className="h-5 w-5 shrink-0" />
              {deleteModalMode === "business"
                ? `Delete Business`
                : `Delete Entire Account`}
            </DialogTitle>
            <DialogDescription className="text-xs pt-1">
              {deleteModalMode === "business" ? (
                <>
                  This will permanently delete only the business <strong className="text-foreground">{expectedBusinessName}</strong> and all of its data. Your login account (<strong className="text-foreground">{user?.email}</strong>) will remain safe.
                </>
              ) : (
                <>
                  This will permanently delete your entire account (<strong className="text-foreground">{user?.email}</strong>), profile, and <strong className="text-red-700">all businesses you own</strong> from the database. This cannot be undone.
                </>
              )}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {/* Box 1: Business Name */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-xs font-semibold">
                  1. Enter Business Name to confirm
                </Label>
                <button
                  type="button"
                  onClick={() => handleCopyDeleteField("business", expectedBusinessName)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border text-[11px] font-mono font-semibold text-slate-800 dark:text-slate-200 select-all cursor-pointer"
                  title="Click to copy Business Name"
                >
                  <span className="truncate max-w-[180px]">{expectedBusinessName}</span>
                  {copiedDeleteField === "business" ? (
                    <Check className="h-3 w-3 text-emerald-600 shrink-0" />
                  ) : (
                    <Copy className="h-3 w-3 text-slate-500 shrink-0" />
                  )}
                </button>
              </div>
              <Input
                value={confirmBusinessInput}
                onChange={(e) => setConfirmBusinessInput(e.target.value)}
                placeholder={expectedBusinessName}
                className="h-9 text-xs font-mono"
                autoComplete="off"
              />
            </div>

            {/* Box 2: Account Name */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-xs font-semibold">
                  2. Enter Account Name to confirm
                </Label>
                <button
                  type="button"
                  onClick={() => handleCopyDeleteField("account", expectedAccountName)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border text-[11px] font-mono font-semibold text-slate-800 dark:text-slate-200 select-all cursor-pointer"
                  title="Click to copy Account Name"
                >
                  <span className="truncate max-w-[180px]">{expectedAccountName}</span>
                  {copiedDeleteField === "account" ? (
                    <Check className="h-3 w-3 text-emerald-600 shrink-0" />
                  ) : (
                    <Copy className="h-3 w-3 text-slate-500 shrink-0" />
                  )}
                </button>
              </div>
              <Input
                value={confirmAccountInput}
                onChange={(e) => setConfirmAccountInput(e.target.value)}
                placeholder={expectedAccountName}
                className="h-9 text-xs font-mono"
                autoComplete="off"
              />
            </div>

            {/* Box 3: Account Password */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">
                3. Enter your Account Password
              </Label>
              <div className="relative">
                <Input
                  type={showDeletePassword ? "text" : "password"}
                  value={confirmPasswordInput}
                  onChange={(e) => setConfirmPasswordInput(e.target.value)}
                  placeholder="Enter your account password"
                  className="h-9 text-xs pr-9"
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  onClick={() => setShowDeletePassword((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  tabIndex={-1}
                >
                  {showDeletePassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteModalMode(null)}
              disabled={isDeletingEntity}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={handleConfirmDelete}
              disabled={
                isDeletingEntity ||
                confirmBusinessInput.trim() !== expectedBusinessName ||
                confirmAccountInput.trim() !== expectedAccountName ||
                confirmPasswordInput.length === 0
              }
              className="gap-1.5 font-semibold"
            >
              {isDeletingEntity ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Deleting...
                </>
              ) : deleteModalMode === "business" ? (
                "Permanently Delete Business"
              ) : (
                "Permanently Delete Account"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <PlanSelectorModal 
        open={showUpgradeModal} 
        onClose={() => setShowUpgradeModal(false)} 
        orgId={org?.id}
      />
    </div>
  );
}

