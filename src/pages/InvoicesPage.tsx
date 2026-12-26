import { useEffect, useState, useMemo } from "react";
import { usePagination } from "@/hooks/use-pagination";
import { TablePagination } from "@/components/shared/TablePagination";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAppStore } from "@/store/app-store";
import { useSubscription } from "@/hooks/use-subscription";
import { useAuth } from "@/lib/auth";
import { PlanSelectorModal } from "@/components/shared/PlanSelectorModal";
import { FREE_PLAN_LIMITS, hasUnlimitedInvoices, normalizePlanKey } from "@/lib/subscription";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/shared/PageHeader";
import { SEO } from "@/components/shared/SEO";
import { SummaryRibbon } from "@/components/shared/SummaryRibbon";
import { EmptyState } from "@/components/shared/EmptyState";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { ImportDialog, ImportField } from "@/components/shared/ImportDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { Checkbox } from "@/components/ui/checkbox";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Plus, FileText, Search, Upload, Trash2, Send, Download, ArrowUp, ArrowDown, MessageCircle, MoreHorizontal, Copy, AlertCircle, Eye, Ban } from "lucide-react";
import { downloadCSV } from "@/lib/export-csv";
import { differenceInDays, parseISO, isToday, isBefore, addDays } from "date-fns";
import { format } from "date-fns";
import { toast } from "@/hooks/use-toast";
import { BulkReminderDialog } from "@/components/shared/BulkReminderDialog";
import { parseTallyExcel } from "@/lib/tally-parser";
import { restoreInvoiceStock } from "@/lib/stock";
import { deleteInvoiceRecord, cancelVoidInvoiceRecord } from "@/lib/invoice-actions";
import { getCurrentFinancialYear, isDateInFinancialYear } from "@/lib/financial-year";
import { FinancialYearSelect } from "@/components/shared/FinancialYearSelect";

const invoiceImportFields: ImportField[] = [
  { key: "invoice_number", label: "Invoice Number", required: true },
  { key: "client_name", label: "Customer Name", required: true },
  { key: "item_name", label: "Item Name" },
  { key: "item_hsn", label: "HSN/SAC" },
  { key: "qty", label: "Quantity" },
  { key: "rate", label: "Item Price" },
  { key: "item_amount", label: "Item Total" },
  { key: "tax_rate", label: "Item Tax %" },
  { key: "igst_rate", label: "IGST Rate %" },
  { key: "cgst_rate", label: "CGST Rate %" },
  { key: "sgst_rate", label: "SGST Rate %" },
  { key: "unit", label: "Unit" },
  { key: "client_gst", label: "GST Identification Number (GSTIN)" },
  { key: "pan_no", label: "Client PAN Number" },
  { key: "client_address", label: "Billing Address" },
  { key: "shipping_name", label: "Shipping Name" },
  { key: "shipping_address", label: "Shipping Address" },
  { key: "invoice_date", label: "Invoice Date" },
  { key: "issue_date", label: "Issued Date" },
  { key: "due_date", label: "Due Date" },
  { key: "total", label: "Total" },
  { key: "balance_due", label: "Balance" },
  { key: "status", label: "Invoice Status" },
  { key: "reference_number", label: "Reference Number" },
  { key: "currency_code", label: "Currency Code" },
  { key: "discount", label: "Discount" },
  { key: "shipping_charge", label: "Shipping Charge" },
  { key: "adjustment", label: "Adjustment" },
  { key: "notes", label: "Customer Notes" },
  { key: "terms_conditions", label: "Terms & Conditions" },
  { key: "amount_paid", label: "Amount Paid" },
];

const statusTabs = ["all", "outstanding", "dueToday", "dueIn30", "overdue", "draft", "sent", "partial", "paid", "void"] as const;

export default function InvoicesPage() {
  const navigate = useNavigate();
  const org = useAppStore((s) => s.organization);
  const userRole = useAppStore((s) => s.userRole);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<string>("all");
  const [importOpen, setImportOpen] = useState(false);
  const [dueDateRule, setDueDateRule] = useState("30");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  
  const [showUpgrade, setShowUpgrade] = useState(false);
  const [showIncompleteProfileDialog, setShowIncompleteProfileDialog] = useState(false);
  const { subscriptionPlan } = useSubscription();
  const { profile, user } = useAuth();
  const plan = subscriptionPlan || org?.subscription_plan || 'free';
  const [activeOrgPlans, setActiveOrgPlans] = useState<string[]>([]);
  const currentFY = useMemo(() => getCurrentFinancialYear(), []);
  const [selectedFY, setSelectedFY] = useState<string>("all");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [reminderOpen, setReminderOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Single & Bulk action states
  const [invoiceToDelete, setInvoiceToDelete] = useState<any>(null);
  const [singleDeleteOpen, setSingleDeleteOpen] = useState(false);
  const [invoiceToVoid, setInvoiceToVoid] = useState<any>(null);
  const [singleVoidOpen, setSingleVoidOpen] = useState(false);
  const [bulkVoidOpen, setBulkVoidOpen] = useState(false);
  const [voiding, setVoiding] = useState(false);
  type SortKey = "issue_date" | "due_date" | "total" | "balance_due" | "invoice_number" | "client" | "status";
  const [sortKey, setSortKey] = useState<SortKey>("issue_date");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const toggleSort = (k: SortKey) => {
    if (sortKey === k) setSortDir(sortDir === "asc" ? "desc" : "asc");
    else { setSortKey(k); setSortDir("asc"); }
  };
  const SortArrow = ({ k }: { k: SortKey }) =>
    sortKey === k ? (
      sortDir === "asc" ? <ArrowUp className="inline h-3 w-3 ml-1" /> : <ArrowDown className="inline h-3 w-3 ml-1" />
    ) : null;

  useEffect(() => {
    if (!org?.id) return;
    const fetch = async () => {
      setLoading(true);
      try {
        const [{ data: invData }, { data: subData }] = await Promise.all([
          supabase
            .from("invoices")
            .select("*, clients(display_name)")
            .eq("org_id", org.id)
            .order("created_at", { ascending: false }),
          supabase.rpc("get_my_org_subscription", { p_org_id: org.id })
        ]);
        setInvoices(invData || []);
        if (subData?.plan_name) {
          const plans = subData.plan_name.split('+').map((s: string) => normalizePlanKey(s)).filter(Boolean);
          setActiveOrgPlans(plans);
        }
      } catch (e) {
        console.error("Failed to fetch invoices or subscription:", e);
      } finally {
        setLoading(false);
      }
    };
    fetch();
  }, [org?.id]);

  // Business Accounting and Business Suite have unlimited invoices;
  // Free plan, Business HR, CRM, and Marketing/Promotion have a strict 100 limit.
  const isUnlimited = useMemo(() => {
    return hasUnlimitedInvoices(plan, activeOrgPlans);
  }, [plan, activeOrgPlans]);

  // Count invoices within current Financial Year (01 Apr to 31 Mar)
  const invoicesThisYear = useMemo(() => {
    return invoices.filter(i => {
      if (!i.issue_date && !i.invoice_date && !i.created_at) return false;
      const d = i.issue_date || i.invoice_date || i.created_at;
      return isDateInFinancialYear(d, currentFY.key);
    });
  }, [invoices, currentFY]);

  const invoiceCount = invoicesThisYear.length;
  const invoiceLimitReached = !isUnlimited && invoiceCount >= 100;
  const remainingInvoices = isUnlimited ? Infinity : Math.max(0, 100 - invoiceCount);

  // Invoices filtered by selected Financial Year (if any selected)
  const fyInvoices = useMemo(() => {
    if (selectedFY === "all") return invoices;
    return invoices.filter(i => {
      const d = i.issue_date || i.invoice_date || i.created_at;
      return isDateInFinancialYear(d, selectedFY);
    });
  }, [invoices, selectedFY]);

  const handleNewInvoiceClick = () => {
    const isOrgOwner = (org as any)?.owner_id === profile?.user_id || userRole === "owner";
    const hasOrgAddress = Boolean(profile?.address_line || (org?.address as any)?.street || (org?.address as any)?.address_line);
    const hasOrgPincode = Boolean(profile?.pincode || (org?.address as any)?.postal_code || (org?.address as any)?.pincode);

    if (isOrgOwner && (!hasOrgAddress || !hasOrgPincode)) {
      setShowIncompleteProfileDialog(true);
      return;
    }
    if (invoiceLimitReached) {
      setShowUpgrade(true);
    } else {
      navigate("/invoices/new");
    }
  };
  const fmt = (n: number) =>
    new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(n);

  const summary = useMemo(() => {
    const today = new Date();
    
    // Outstanding = ALL invoices with balance_due > 0 (except void)
    const outstanding = fyInvoices
      .filter(i => i.status !== "void" && i.status !== "draft" && Number(i.balance_due || 0) > 0)
      .reduce((sum, i) => sum + Number(i.balance_due || 0), 0);

    // Due today
    const dueToday = fyInvoices
      .filter(i => i.status !== "void" && i.status !== "draft" && i.status !== "paid" && Number(i.balance_due || 0) > 0 && i.due_date && isToday(parseISO(i.due_date)))
      .reduce((sum, i) => sum + Number(i.balance_due || 0), 0);

    // Due within 30 days (future, not overdue)
    const dueIn30 = fyInvoices
      .filter(i => {
        if (i.status === "void" || i.status === "draft" || i.status === "paid" || Number(i.balance_due || 0) <= 0 || !i.due_date) return false;
        const due = parseISO(i.due_date);
        return !isToday(due) && isBefore(due, addDays(today, 31)) && !isBefore(due, today);
      })
      .reduce((sum, i) => sum + Number(i.balance_due || 0), 0);

    // Overdue = balance_due > 0 AND due_date < today (dynamic check, not just status)
    const overdue = fyInvoices
      .filter(i => {
        if (i.status === "void" || i.status === "draft" || i.status === "paid" || Number(i.balance_due || 0) <= 0 || !i.due_date) return false;
        return isBefore(parseISO(i.due_date), today) && !isToday(parseISO(i.due_date));
      })
      .reduce((sum, i) => sum + Number(i.balance_due || 0), 0);

    // Average days to get paid
    const paidInvoices = fyInvoices.filter(i => i.status === "paid" && i.paid_at && i.issue_date);
    const avgDays = paidInvoices.length > 0
      ? Math.round(paidInvoices.reduce((sum, i) => sum + differenceInDays(parseISO(i.paid_at), parseISO(i.issue_date)), 0) / paidInvoices.length)
      : 0;

    const paymentsReceived = fyInvoices
      .filter(i => i.status !== "void" && i.status !== "draft")
      .reduce((sum, i) => sum + Number(i.amount_paid || 0), 0);

    return { outstanding, dueToday, dueIn30, overdue, avgDays, paymentsReceived };
  }, [fyInvoices]);

  const filtered = fyInvoices
    .filter((i) => {
      if (tab === "all") return true;
      if (tab === "outstanding") return i.status !== "void" && i.status !== "draft" && Number(i.balance_due || 0) > 0;
      if (tab === "dueToday") return i.status !== "void" && i.status !== "draft" && i.status !== "paid" && Number(i.balance_due || 0) > 0 && i.due_date && isToday(parseISO(i.due_date));
      if (tab === "dueIn30") {
        if (i.status === "void" || i.status === "draft" || i.status === "paid" || Number(i.balance_due || 0) <= 0 || !i.due_date) return false;
        const due = parseISO(i.due_date);
        return !isToday(due) && isBefore(due, addDays(new Date(), 31)) && !isBefore(due, new Date());
      }
      if (tab === "overdue") {
        if (i.status === "void" || i.status === "draft" || i.status === "paid" || Number(i.balance_due || 0) <= 0 || !i.due_date) return false;
        return isBefore(parseISO(i.due_date), new Date()) && !isToday(parseISO(i.due_date));
      }
      return i.status === tab;
    })
    .filter((i) =>
      [i.invoice_number, (i.clients as any)?.display_name]
        .filter(Boolean)
        .some((f) => f.toLowerCase().includes(search.toLowerCase()))
    );

  const sorted = useMemo(() => {
    const arr = [...filtered];
    arr.sort((a, b) => {
      let av: any, bv: any;
      switch (sortKey) {
        case "issue_date":
        case "due_date":
          av = a[sortKey] ? new Date(a[sortKey]).getTime() : 0;
          bv = b[sortKey] ? new Date(b[sortKey]).getTime() : 0;
          break;
        case "total":
        case "balance_due":
          av = Number(a[sortKey] || 0); bv = Number(b[sortKey] || 0); break;
        case "invoice_number":
          av = a.invoice_number || ""; bv = b.invoice_number || ""; break;
        case "client":
          av = (a.clients as any)?.display_name || ""; bv = (b.clients as any)?.display_name || ""; break;
        case "status":
          av = a.status || ""; bv = b.status || ""; break;
      }
      if (av < bv) return sortDir === "asc" ? -1 : 1;
      if (av > bv) return sortDir === "asc" ? 1 : -1;
      return 0;
    });
    return arr;
  }, [filtered, sortKey, sortDir]);

  const { paginatedItems, page, totalPages, totalItems, pageSize, setPage, setPageSize } = usePagination(sorted, 25);

  const allSelected = filtered.length > 0 && filtered.every(i => selected.has(i.id));
  const toggleAll = () => {
    if (allSelected) setSelected(new Set());
    else setSelected(new Set(filtered.map(i => i.id)));
  };
  const toggleOne = (id: string) => {
    const next = new Set(selected);
    next.has(id) ? next.delete(id) : next.add(id);
    setSelected(next);
  };

  const handleDeleteSelected = async () => {
    if (!org) return;
    setDeleting(true);
    const ids = Array.from(selected);
    let totalRestored = 0;
    let failedCount = 0;

    for (const id of ids) {
      const res = await deleteInvoiceRecord(id, org.id, user?.id);
      if (res.success) {
        totalRestored += res.restoredCount;
      } else {
        failedCount++;
      }
    }

    if (failedCount > 0) {
      toast({ title: "Partial Delete", description: `${ids.length - failedCount} deleted, ${failedCount} failed.`, variant: "destructive" });
    } else {
      toast({ 
        title: "Deleted", 
        description: `${ids.length} invoice(s) deleted permanently.${totalRestored > 0 ? ` ${totalRestored} item(s) restocked to inventory.` : ""}` 
      });
    }
    setInvoices(prev => prev.filter(i => !selected.has(i.id)));
    setSelected(new Set());
    setDeleting(false);
    setDeleteOpen(false);
  };

  const handleSingleDelete = async () => {
    if (!invoiceToDelete || !org) return;
    setDeleting(true);
    try {
      const res = await deleteInvoiceRecord(invoiceToDelete.id, org.id, user?.id);
      if (!res.success) {
        toast({ title: "Error", description: res.error || "Failed to delete invoice", variant: "destructive" });
      } else {
        toast({
          title: "Invoice Deleted",
          description: `Invoice ${invoiceToDelete.invoice_number} deleted permanently.${res.restoredCount > 0 ? ` ${res.restoredCount} item(s) restocked to inventory.` : ""}`,
        });
        setInvoices(prev => prev.filter(i => i.id !== invoiceToDelete.id));
        setSingleDeleteOpen(false);
        setInvoiceToDelete(null);
      }
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally {
      setDeleting(false);
    }
  };

  const handleCancelSelected = async () => {
    if (!org) return;
    setVoiding(true);
    const ids = Array.from(selected);
    const nonVoidIds = ids.filter(id => {
      const inv = invoices.find(i => i.id === id);
      return inv && inv.status !== "void";
    });

    if (nonVoidIds.length === 0) {
      toast({ title: "Already cancelled", description: "Selected invoices are already void/cancelled.", variant: "destructive" });
      setVoiding(false);
      setBulkVoidOpen(false);
      return;
    }

    let totalRestored = 0;
    let totalAdvRestored = 0;
    for (const id of nonVoidIds) {
      const res = await cancelVoidInvoiceRecord(id, org.id, user?.id);
      if (res.success) {
        totalRestored += res.restoredCount;
        totalAdvRestored += res.restoredAdvanceAmount || 0;
      }
    }

    toast({
      title: "Invoices Cancelled / Voided",
      description: `${nonVoidIds.length} invoice(s) marked as void.${totalRestored > 0 ? ` ${totalRestored} item(s) restored to stock.` : ""}${totalAdvRestored > 0 ? ` ₹${totalAdvRestored.toLocaleString("en-IN")} advance credit restored.` : ""}`,
    });
    setInvoices(prev => prev.map(i => nonVoidIds.includes(i.id) ? { ...i, status: "void", balance_due: 0 } : i));
    setSelected(new Set());
    setVoiding(false);
    setBulkVoidOpen(false);
  };

  const handleSingleVoid = async () => {
    if (!invoiceToVoid || !org) return;
    setVoiding(true);
    try {
      const res = await cancelVoidInvoiceRecord(invoiceToVoid.id, org.id, user?.id);
      if (!res.success) {
        toast({ title: "Error", description: res.error || "Failed to void invoice", variant: "destructive" });
      } else {
        toast({
          title: "Invoice Cancelled / Voided",
          description: `Invoice ${invoiceToVoid.invoice_number} marked as void.${res.restoredCount > 0 ? ` ${res.restoredCount} item(s) restored to stock.` : ""}${res.restoredAdvanceAmount && res.restoredAdvanceAmount > 0 ? ` ₹${res.restoredAdvanceAmount.toLocaleString("en-IN")} advance credit restored.` : ""}`,
        });
        setInvoices(prev => prev.map(i => i.id === invoiceToVoid.id ? { ...i, status: "void", balance_due: 0 } : i));
        setSingleVoidOpen(false);
        setInvoiceToVoid(null);
      }
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally {
      setVoiding(false);
    }
  };

  const handleMarkSent = async () => {
    const ids = Array.from(selected).filter(id => {
      const inv = invoices.find(i => i.id === id);
      return inv && inv.status === "draft";
    });
    if (ids.length === 0) {
      toast({ title: "No draft invoices", description: "Only draft invoices can be marked as sent.", variant: "destructive" });
      return;
    }
    const now = new Date().toISOString();
    const { error } = await supabase.from("invoices").update({ status: "sent", sent_at: now }).in("id", ids);
    if (error) {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    } else {
      toast({ title: "Updated", description: `${ids.length} invoice(s) marked as sent.` });
      setInvoices(prev => prev.map(i => ids.includes(i.id) ? { ...i, status: "sent", sent_at: now } : i));
      setSelected(new Set());
    }
  };

  const selectedHasDrafts = Array.from(selected).some(id => {
    const inv = invoices.find(i => i.id === id);
    return inv && inv.status === "draft";
  });

  const getOverdueDays = (inv: any) => {
    if (inv.status === "paid" || inv.status === "void" || inv.status === "draft") return 0;
    if (!inv.due_date) return 0;
    const days = differenceInDays(new Date(), parseISO(inv.due_date));
    return days > 0 ? days : 0;
  };

  const getStatusDisplay = (inv: any) => {
    if (inv.status === "paid") return <span className="text-emerald-600 dark:text-emerald-400 font-semibold text-xs uppercase">PAID</span>;
    const overdueDays = getOverdueDays(inv);
    if (overdueDays > 0) return <span className="text-destructive font-semibold text-xs uppercase">OVERDUE BY {overdueDays} DAYS</span>;
    if (inv.status === "partial") return <span className="text-orange-500 font-semibold text-xs uppercase">PARTIAL</span>;
    if (inv.status === "sent" || inv.status === "viewed") return <span className="text-primary font-semibold text-xs uppercase">{inv.status.toUpperCase()}</span>;
    if (inv.status === "void") return <span className="text-muted-foreground font-semibold text-xs uppercase line-through">VOID</span>;
    return <span className="text-muted-foreground font-semibold text-xs uppercase">DRAFT</span>;
  };

  return (
    <div className="space-y-4">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-lg font-bold">All Invoices</h1>
          {isUnlimited ? (
            <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200">
              Unlimited Invoices
            </Badge>
          ) : (
            <Badge 
              variant="outline" 
              className={invoiceLimitReached 
                ? "bg-red-50 text-red-700 border-red-200 font-medium px-2.5 py-0.5" 
                : "bg-blue-50 text-blue-700 border-blue-200 font-medium px-2.5 py-0.5"
              }
            >
              {invoiceCount} / 100 Invoices Used ({remainingInvoices} Remaining)
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-2">
          {selected.size > 0 && selectedHasDrafts && (
            <Button variant="outline" size="sm" onClick={handleMarkSent}>
              <Send className="mr-1 h-4 w-4" /> Mark as Sent
            </Button>
          )}
          {selected.size > 0 && (
            <Button
              variant="outline"
              size="sm"
              className="bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950 dark:text-emerald-300"
              onClick={() => setReminderOpen(true)}
            >
              <MessageCircle className="mr-1 h-4 w-4" /> Send Reminders ({selected.size})
            </Button>
          )}
          {selected.size > 0 && (
            <Button
              variant="outline"
              size="sm"
              className="text-amber-700 border-amber-300 bg-amber-50 hover:bg-amber-100 dark:bg-amber-950 dark:text-amber-300"
              onClick={() => setBulkVoidOpen(true)}
            >
              Cancel / Void ({selected.size})
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => {
            downloadCSV(filtered.map(i => ({
              invoice_number: i.invoice_number,
              customer: (i.clients as any)?.display_name,
              issue_date: i.issue_date,
              due_date: i.due_date,
              total: i.total,
              amount_paid: i.amount_paid,
              balance_due: i.balance_due,
              status: i.status,
              reference_number: i.reference_number || "",
            })), "invoices");
          }}>
            <Download className="mr-1 h-4 w-4" /> Export
          </Button>
          <Button variant="outline" size="sm" onClick={() => setImportOpen(true)}>
            <Upload className="mr-1 h-4 w-4" /> Import
          </Button>
          <Button onClick={handleNewInvoiceClick} size="sm">
            <Plus className="mr-1 h-4 w-4" /> New Invoice
          </Button>
        </div>
      </div>

      {/* Invoice Limit Reached Alert Banner */}
      {invoiceLimitReached && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 bg-amber-50 border border-amber-200 rounded-lg text-amber-900 text-sm shadow-2xs">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-5 w-5 text-amber-600 shrink-0" />
            <div>
              <span className="font-semibold">Invoice Limit Reached ({invoiceCount}/100 Used):</span> You have reached your limit of 100 invoices on this plan. Upgrade to Business Accounting or Business Suite for unlimited invoices.
            </div>
          </div>
          <Button 
            size="sm" 
            onClick={() => setShowUpgrade(true)} 
            className="bg-amber-600 hover:bg-amber-700 text-white shrink-0 self-start sm:self-auto"
          >
            Upgrade Plan
          </Button>
        </div>
      )}

      {/* Payment Summary */}
      <SummaryRibbon
        label="Payment Summary"
        items={[
          { label: "Total Outstanding", value: fmt(summary.outstanding), accent: "warning", onClick: () => setTab("outstanding") },
          { label: "Due Today", value: fmt(summary.dueToday), accent: "warning", onClick: () => setTab("dueToday") },
          { label: "Due Within 30 Days", value: fmt(summary.dueIn30), accent: "default", onClick: () => setTab("dueIn30") },
          { label: "Overdue", value: fmt(summary.overdue), accent: "danger", onClick: () => setTab("overdue") },
          { label: "Payments Received", value: fmt(summary.paymentsReceived), accent: "success", onClick: () => navigate("/payments") },
        ]}
      />

      {/* Filters Row */}
      <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>
            {statusTabs.map((s) => (
              <TabsTrigger key={s} value={s} className="capitalize text-xs">
                {s === "dueToday" ? "Due Today" : s === "dueIn30" ? "Due in 30" : s}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <FinancialYearSelect
            value={selectedFY}
            onValueChange={setSelectedFY}
            includeAll={true}
            allLabel="All Financial Years"
            className="w-44"
          />
          <div className="relative max-w-sm w-full sm:w-auto">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input placeholder="Search invoices..." className="pl-9 h-8 text-sm" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
        </div>
      </div>

      {/* Invoice Table */}
      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-8 text-center text-muted-foreground">Loading...</div>
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="No invoices found"
              description="Create your first invoice to get started."
              actionLabel="New Invoice"
              onAction={() => navigate("/invoices/new")}
            />
          ) : (<>
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/30">
                  <TableHead className="w-10"><Checkbox checked={allSelected} onCheckedChange={toggleAll} /></TableHead>
                  <TableHead onClick={() => toggleSort("issue_date")} className="text-xs uppercase font-semibold text-muted-foreground cursor-pointer select-none hover:text-foreground">Date<SortArrow k="issue_date" /></TableHead>
                  <TableHead onClick={() => toggleSort("invoice_number")} className="text-xs uppercase font-semibold text-muted-foreground cursor-pointer select-none hover:text-foreground">Invoice#<SortArrow k="invoice_number" /></TableHead>
                  <TableHead className="text-xs uppercase font-semibold text-muted-foreground">Order Number</TableHead>
                  <TableHead onClick={() => toggleSort("client")} className="text-xs uppercase font-semibold text-muted-foreground cursor-pointer select-none hover:text-foreground">Customer Name<SortArrow k="client" /></TableHead>
                  <TableHead onClick={() => toggleSort("status")} className="text-xs uppercase font-semibold text-muted-foreground cursor-pointer select-none hover:text-foreground">Status<SortArrow k="status" /></TableHead>
                  <TableHead onClick={() => toggleSort("due_date")} className="text-xs uppercase font-semibold text-muted-foreground cursor-pointer select-none hover:text-foreground">Due Date<SortArrow k="due_date" /></TableHead>
                  <TableHead onClick={() => toggleSort("total")} className="text-xs uppercase font-semibold text-muted-foreground cursor-pointer select-none hover:text-foreground text-right">Amount<SortArrow k="total" /></TableHead>
                  <TableHead onClick={() => toggleSort("balance_due")} className="text-xs uppercase font-semibold text-muted-foreground cursor-pointer select-none hover:text-foreground text-right">Balance Due<SortArrow k="balance_due" /></TableHead>
                  <TableHead className="w-10"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedItems.map((inv) => (
                  <TableRow key={inv.id} className="cursor-pointer hover:bg-muted/50" onClick={() => { if (selected.size === 0) navigate(`/invoices/${inv.id}`); }}>
                    <TableCell onClick={(e) => e.stopPropagation()}><Checkbox checked={selected.has(inv.id)} onCheckedChange={() => toggleOne(inv.id)} /></TableCell>
                    <TableCell className="text-muted-foreground text-sm">{inv.issue_date ? format(parseISO(inv.issue_date), "dd/MM/yyyy") : "-"}</TableCell>
                    <TableCell className="font-medium text-primary text-sm">{inv.invoice_number}</TableCell>
                    <TableCell className="text-muted-foreground text-sm">{inv.reference_number || "-"}</TableCell>
                    <TableCell className="text-sm">{(inv.clients as any)?.display_name}</TableCell>
                    <TableCell>{getStatusDisplay(inv)}</TableCell>
                    <TableCell className="text-muted-foreground text-sm">{inv.due_date ? format(parseISO(inv.due_date), "dd/MM/yyyy") : "-"}</TableCell>
                    <TableCell className="text-right font-medium text-sm">{fmt(Number(inv.total))}</TableCell>
                    <TableCell className="text-right font-medium text-sm">{fmt(Number(inv.balance_due))}</TableCell>
                    <TableCell className="text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={(e) => e.stopPropagation()}>
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={(e) => { e.stopPropagation(); navigate(`/invoices/${inv.id}`); }}>
                            <Eye className="mr-2 h-4 w-4" /> View Details
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={(e) => { e.stopPropagation(); navigate(`/invoices/new?duplicate=${inv.id}`); }}>
                            <Copy className="mr-2 h-4 w-4" /> Duplicate
                          </DropdownMenuItem>
                          {inv.status !== "void" && (
                            <DropdownMenuItem
                              onClick={(e) => {
                                e.stopPropagation();
                                setInvoiceToVoid(inv);
                                setSingleVoidOpen(true);
                              }}
                              className="text-amber-600 focus:text-amber-700"
                            >
                              <Ban className="mr-2 h-4 w-4" /> Cancel / Void
                            </DropdownMenuItem>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <TablePagination page={page} totalPages={totalPages} totalItems={totalItems} pageSize={pageSize} onPageChange={setPage} onPageSizeChange={setPageSize} />
            </>
          )}
        </CardContent>
      </Card>
      <ImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        fields={invoiceImportFields}
        entityName="Invoices"
        renderExtraSettings={() => (
          <div className="flex flex-col gap-2">
            <Label className="font-semibold">If Due Date is missing in file:</Label>
            <Select value={dueDateRule} onValueChange={setDueDateRule}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="0">Same as Invoice Date</SelectItem>
                <SelectItem value="15">Invoice Date + 15 Days</SelectItem>
                <SelectItem value="30">Invoice Date + 30 Days</SelectItem>
                <SelectItem value="45">Invoice Date + 45 Days</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}
        onTallyImport={parseTallyExcel}
        onImport={async (rows) => {
          let success = 0, errors = 0; const failedRows: {row: any, reason: string}[] = [];
          let remainingQuota = isUnlimited ? Infinity : Math.max(0, 100 - invoicesThisYear.length);
          let quotaExceededHit = false;
          const { data: existingClients } = await supabase.from("clients").select("id, display_name").eq("org_id", org!.id);
          const clientMap = new Map<string, string>();
          existingClients?.forEach(c => clientMap.set(c.display_name.toLowerCase(), c.id));

          const { data: existingItems } = await supabase.from("items").select("id, name").eq("org_id", org!.id);
          const itemMap = new Map<string, string>();
          existingItems?.forEach(i => itemMap.set(i.name.toLowerCase(), i.id));

          const parseDate = (val: any) => {
            if (!val) return null;
            const d = String(val).trim();
            // Handle DD-MM-YYYY or DD/MM/YYYY
            const m = d.match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})$/);
            if (m) return `${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`;
            // Handle YYYY-MM-DD
            if (/^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
            // Try native Date parse as fallback
            try { const p = new Date(d); if (!isNaN(p.getTime())) return p.toISOString().split("T")[0]; } catch {}
            return null;
          };

          // Group rows by invoice_number to support multiple line items per invoice
          const { data: existingTaxes } = await supabase.from("tax_rates").select("id, rate").eq("org_id", org!.id);
          const taxMap = new Map();
          existingTaxes?.forEach(t => taxMap.set(Number(t.rate), t.id));

          const invoiceGroups = new Map<string, any[]>();
          for (const row of rows) {
            const num = String(row.invoice_number || "").trim();
            if (!num) continue;
            if (!invoiceGroups.has(num)) invoiceGroups.set(num, []);
            invoiceGroups.get(num)!.push(row);
          }

          for (const [invNum, groupRows] of invoiceGroups.entries()) {
            try {
            const row = groupRows[0]; // Primary invoice data from the first row
            if (!isUnlimited && remainingQuota <= 0) {
              errors++;
              quotaExceededHit = true;
              failedRows.push({
                row,
                reason: "In this plan you can only add 100 invoices maximum. Upgrade to Business Accounting or Business Suite for unlimited invoices."
              });
              continue;
            }
            const name = String(row.client_name || "").trim();
            if (!name) { errors++; failedRows.push({ row, reason: "Missing required field (Client Name)" }); continue; }
            let clientId = clientMap.get(name.toLowerCase());
            // Auto-create client if not found
            if (!clientId) {
              const billingAddr = row.client_address ? { street: row.client_address } : null;
              const shippingAddr = (row.shipping_address || row.shipping_name) ? { street: row.shipping_address || "", name: row.shipping_name || "" } : null;
              
              const { data: newClient, error: cErr } = await supabase.from("clients").insert({
                org_id: org!.id,
                display_name: name,
                tax_number: row.client_gst || null,
                pan_number: row.pan_no || null,
                billing_address: billingAddr,
                shipping_address: shippingAddr,
              }).select("id").single();
              if (cErr || !newClient) { errors++; failedRows.push({ row, reason: "Failed to create client" }); continue; }
              clientId = newClient.id;
              clientMap.set(name.toLowerCase(), clientId);
            }
            const total = parseFloat(row.total) || 0;
            const amountPaid = parseFloat(row.amount_paid) || 0;
            const balanceDue = row.balance_due !== undefined && row.balance_due !== "" ? parseFloat(row.balance_due) : (total - amountPaid);
            const finalAmountPaid = amountPaid || (total - balanceDue);
            const status = balanceDue === 0 && total > 0 ? "paid" : (["draft","sent","paid","overdue","void","partial"].includes(row.status) ? row.status : "draft");
            const issueDate = parseDate(row.issue_date) || parseDate(row.invoice_date) || new Date().toISOString().split("T")[0];
            
            const invoiceBillingAddr = row.client_address ? { street: row.client_address } : null;
            const invoiceShippingAddr = (row.shipping_address || row.shipping_name) ? { street: row.shipping_address || "", name: row.shipping_name || "" } : null;

            const { data: newInvoice, error } = await supabase.from("invoices").insert({
              org_id: org!.id,
              client_id: clientId,
              invoice_number: invNum,
              issue_date: issueDate,
              due_date: parseDate(row.due_date) || (dueDateRule === "0" ? issueDate : new Date(new Date(issueDate).getTime() + parseInt(dueDateRule) * 86400000).toISOString().split("T")[0]),
              total,
              subtotal: total,
              balance_due: balanceDue,
              amount_paid: finalAmountPaid,
              status,
              ...(status === "paid" ? { paid_at: new Date().toISOString() } : {}),
              
              reference_number: row.reference_number || null,
              currency_code: row.currency_code || org!.currency_code,
              discount: parseFloat(row.discount) || 0,
              shipping_charge: parseFloat(row.shipping_charge) || 0,
              adjustment: parseFloat(row.adjustment) || 0,
              notes: row.notes || null,
              terms_conditions: row.terms_conditions || null,
              billing_address: invoiceBillingAddr,
              shipping_address: invoiceShippingAddr,
            }).select("id").single();

            if (error || !newInvoice) { 
              console.error("Invoice insert failed:", invNum, error?.message);
              errors++; 
            } else { 
              success++;
              remainingQuota--;
              
              // Now insert all line items for this invoice
              const lineItems = [];
              for (let i = 0; i < groupRows.length; i++) {
                const gRow = groupRows[i];
                if (gRow.item_name) {
                  const qty = parseFloat(gRow.qty) || 1;
                  const rate = parseFloat(gRow.rate) || 0;
                  const itemAmount = gRow.item_amount ? parseFloat(gRow.item_amount) : (qty * rate);

                  // Handle GST % — support both 18 (percent) and 0.18 (decimal fraction)
                  let rawGst = parseFloat(gRow.tax_rate) || parseFloat(gRow.igst_rate) || parseFloat(gRow.cgst_rate) * 2 || 0;
                  const gstPct = rawGst > 0 && rawGst < 1 ? rawGst * 100 : rawGst;
                  let taxId: string | null = null;
                  let taxAmount = 0;
                  if (gstPct > 0) {
                    taxAmount = (itemAmount * gstPct) / 100;
                    if (taxMap.has(gstPct)) {
                      taxId = taxMap.get(gstPct) || null;
                    } else {
                      const { data: newTax } = await supabase.from("tax_rates").insert({
                        org_id: org!.id,
                        name: `GST ${gstPct}%`,
                        rate: gstPct,
                        type: "simple",
                      }).select("id").single();
                      if (newTax) {
                        taxId = newTax.id;
                        taxMap.set(gstPct, taxId);
                      }
                    }
                  }

                  // Auto-create item in items table if it doesn't exist
                  let itemId = itemMap.get(gRow.item_name.toLowerCase());
                  if (!itemId) {
                    const { data: newItem } = await supabase.from("items").insert({
                      org_id: org!.id,
                      name: gRow.item_name,
                      hsn_code: gRow.item_hsn || null,
                      price: rate,
                      unit: gRow.unit || null,
                      tax_id: taxId
                    }).select("id").single();
                    if (newItem) {
                      itemId = newItem.id;
                      itemMap.set(gRow.item_name.toLowerCase(), itemId);
                    }
                  }

                  lineItems.push({
                    invoice_id: newInvoice.id,
                    item_id: itemId || null,
                    name: gRow.item_name,
                    hsn_code: gRow.item_hsn || null,
                    quantity: qty,
                    rate: rate,
                    amount: gstPct > 0 ? itemAmount + taxAmount : itemAmount,
                    unit: gRow.unit || null,
                    tax_id: taxId,
                    tax_amount: taxAmount,
                    sort_order: i + 1
                  });
                }
              }

              if (lineItems.length > 0) {
                 await supabase.from("invoice_lines").insert(lineItems);
              }
            }
            } catch (e: any) { console.error("Import row error:", invNum, e); errors++; failedRows.push({ row: groupRows[0], reason: e.message || "Unknown error" }); }
          }
          if (quotaExceededHit) {
            setShowUpgrade(true);
          }
          return { success, errors, failedRows };
        }}
      />
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {selected.size} Invoice(s)?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete the selected invoices along with their line items, payments, and portal links. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteSelected} disabled={deleting} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              {deleting ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Single Invoice Delete Dialog */}
      <AlertDialog open={singleDeleteOpen} onOpenChange={setSingleDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Invoice {invoiceToDelete?.invoice_number}?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete invoice <strong className="text-foreground">{invoiceToDelete?.invoice_number}</strong>, along with its line items, attached payments, stock adjustments, and share links. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleSingleDelete}
              disabled={deleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting ? "Deleting..." : "Delete Invoice"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Single Invoice Cancel / Void Dialog */}
      <AlertDialog open={singleVoidOpen} onOpenChange={setSingleVoidOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel / Void Invoice {invoiceToVoid?.invoice_number}?</AlertDialogTitle>
            <AlertDialogDescription>
              Cancelling/voiding invoice <strong className="text-foreground">{invoiceToVoid?.invoice_number}</strong> will mark it as void, set remaining balance to zero, and restore any deducted inventory quantities back to stock.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={voiding}>Go Back</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleSingleVoid}
              disabled={voiding}
              className="bg-amber-600 text-white hover:bg-amber-700 dark:bg-amber-700 dark:hover:bg-amber-800"
            >
              {voiding ? "Cancelling..." : "Confirm Void"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Bulk Cancel / Void Dialog */}
      <AlertDialog open={bulkVoidOpen} onOpenChange={setBulkVoidOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel / Void {selected.size} Invoice(s)?</AlertDialogTitle>
            <AlertDialogDescription>
              This will mark the selected invoices as void, reset their remaining balance to zero, and restore their items back to inventory stock.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={voiding}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleCancelSelected}
              disabled={voiding}
              className="bg-amber-600 text-white hover:bg-amber-700 dark:bg-amber-700 dark:hover:bg-amber-800"
            >
              {voiding ? "Cancelling..." : "Confirm Void"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <BulkReminderDialog
        open={reminderOpen}
        onOpenChange={setReminderOpen}
        invoiceIds={Array.from(selected)}
        orgId={org?.id || ""}
        orgName={org?.name}
        currencyCode={org?.currency_code}
        onSent={(invId) => {
          setInvoices((prev) => prev.map((i) =>
            i.id === invId
              ? { ...i, last_reminder_at: new Date().toISOString(), reminder_count: (i.reminder_count || 0) + 1 }
              : i
          ));
        }}
      />
      <PlanSelectorModal 
        open={showUpgrade} 
        onOpenChange={setShowUpgrade} 
        orgId={org?.id}
      />

      {/* Incomplete Profile Alert Dialog */}
      <AlertDialog open={showIncompleteProfileDialog} onOpenChange={setShowIncompleteProfileDialog}>
        <AlertDialogContent className="max-w-md">
          <AlertDialogHeader>
            <div className="flex items-center gap-3 mb-2">
              <div className="h-10 w-10 rounded-full bg-amber-100 dark:bg-amber-900/50 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
                <AlertCircle className="h-5 w-5" />
              </div>
              <div>
                <AlertDialogTitle className="text-lg">Profile Completion Required</AlertDialogTitle>
                <AlertDialogDescription className="text-xs text-muted-foreground">
                  Address & PIN Code required for invoicing
                </AlertDialogDescription>
              </div>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              To comply with billing standards and generate GST-ready invoices, you must complete your <strong>Street Address</strong> and <strong>PIN Code</strong> in your profile settings before creating invoices.
            </p>
          </AlertDialogHeader>
          <AlertDialogFooter className="mt-4">
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction 
              onClick={() => navigate("/settings?tab=profile")}
              className="bg-primary hover:bg-primary/90 text-primary-foreground font-semibold"
            >
              Complete Profile in Settings
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

