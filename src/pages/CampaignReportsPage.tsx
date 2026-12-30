import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import * as XLSX from "xlsx";
import { supabase } from "@/integrations/supabase/client";
import { useAppStore } from "@/store/app-store";
import { toast } from "sonner";
import { format } from "date-fns";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
  Ban,
  BarChart3,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  MailOpen,
  MousePointerClick,
  Pause,
  Play,
  RefreshCw,
  Search,
  Send,
  Users,
  XCircle,
} from "lucide-react";

const STATUS_BADGE: Record<string, string> = {
  draft: "bg-slate-100 text-slate-700",
  scheduled: "bg-blue-100 text-blue-700",
  sending: "bg-amber-100 text-amber-800",
  paused: "bg-orange-100 text-orange-800",
  completed: "bg-emerald-100 text-emerald-700",
  failed: "bg-red-100 text-red-700",
  sent: "bg-emerald-100 text-emerald-700",
  pending: "bg-amber-100 text-amber-800",
  skipped: "bg-slate-100 text-slate-600",
};

export default function CampaignReportsPage() {
  const org = useAppStore((s) => s.organization);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [campaigns, setCampaigns] = useState<any[]>([]);
  const [selectedCampaignId, setSelectedCampaignId] = useState<string>("all");
  const [recipients, setRecipients] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionBusy, setActionBusy] = useState(false);

  // Filters for recipient status table
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  // Failure reason modal
  const [failureModalOpen, setFailureModalOpen] = useState(false);
  const [activeFailureRow, setActiveFailureRow] = useState<any | null>(null);

  const loadCampaigns = async () => {
    if (!org?.id) return;
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from("campaigns")
        .select("*, template:message_templates(name)")
        .eq("org_id", org.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      const list = data || [];
      setCampaigns(list);

      const paramId = searchParams.get("campaign");
      if (paramId && list.some((c: any) => c.id === paramId)) {
        setSelectedCampaignId(paramId);
      } else if (selectedCampaignId !== "all" && !list.some((c: any) => c.id === selectedCampaignId)) {
        setSelectedCampaignId(list[0]?.id || "all");
      }
    } catch (e: any) {
      toast.error(e?.message || "Failed to load campaigns");
    } finally {
      setLoading(false);
    }
  };

  const loadRecipients = async (campaignId: string) => {
    if (!org?.id) return;
    try {
      let query = (supabase as any)
        .from("campaign_recipients")
        .select("*")
        .eq("org_id", org.id)
        .order("created_at", { ascending: false })
        .limit(1000);
      if (campaignId !== "all") {
        query = query.eq("campaign_id", campaignId);
      }
      const { data, error } = await query;
      if (error) throw error;
      setRecipients(data || []);
    } catch (e: any) {
      toast.error(e?.message || "Failed to load recipient logs");
    }
  };

  useEffect(() => {
    loadCampaigns();
  }, [org?.id]);

  useEffect(() => {
    loadRecipients(selectedCampaignId);
  }, [org?.id, selectedCampaignId]);

  const activeCampaign = useMemo(
    () => (selectedCampaignId === "all" ? null : campaigns.find((c) => c.id === selectedCampaignId) || null),
    [campaigns, selectedCampaignId]
  );

  // Real DB-derived metrics (no fake values)
  const metrics = useMemo(() => {
    const scope = activeCampaign ? [activeCampaign] : campaigns;
    const total = scope.reduce((s, c) => s + Number(c.total_count || 0), 0);
    const sent = scope.reduce((s, c) => s + Number(c.sent_count || 0), 0);
    const failed = scope.reduce((s, c) => s + Number(c.failed_count || 0), 0);
    const deliveredFromCol = scope.reduce((s, c) => s + Number(c.delivered_count || 0), 0);
    const delivered = deliveredFromCol > 0 ? deliveredFromCol : Math.max(0, sent - scope.reduce((s, c) => s + Number(c.bounced_count || 0), 0));
    const opened = scope.reduce((s, c) => s + Number(c.opened_count || 0), 0);
    const clicked = scope.reduce((s, c) => s + Number(c.clicked_count || 0), 0);
    const bounced = scope.reduce((s, c) => s + Number(c.bounced_count || 0), 0);
    const unsubscribed = scope.reduce((s, c) => s + Number(c.unsubscribed_count || 0), 0);

    // Count unsubscribed directly from recipients if column is 0
    const unsubFromRec = recipients.filter(
      (r) => r.unsubscribed || String(r.error || "").toLowerCase().includes("unsubscribed")
    ).length;

    return {
      total,
      sent,
      delivered,
      opened,
      clicked,
      failed,
      bounced,
      unsubscribed: unsubscribed > 0 ? unsubscribed : unsubFromRec,
    };
  }, [activeCampaign, campaigns, recipients]);

  const chartData = useMemo(
    () => [
      { name: "Total", value: metrics.total, fill: "#3b82f6" },
      { name: "Sent", value: metrics.sent, fill: "#2563eb" },
      { name: "Delivered", value: metrics.delivered, fill: "#10b981" },
      { name: "Opened", value: metrics.opened, fill: "#8b5cf6" },
      { name: "Clicked", value: metrics.clicked, fill: "#06b6d4" },
      { name: "Failed", value: metrics.failed, fill: "#ef4444" },
      { name: "Bounced", value: metrics.bounced, fill: "#f97316" },
      { name: "Unsub", value: metrics.unsubscribed, fill: "#64748b" },
    ],
    [metrics]
  );

  const filteredRecipients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return recipients.filter((r) => {
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        String(r.name || "").toLowerCase().includes(q) ||
        String(r.to_address || "").toLowerCase().includes(q) ||
        String(r.error || "").toLowerCase().includes(q)
      );
    });
  }, [recipients, search, statusFilter]);

  const failedReasonsSummary = useMemo(() => {
    const counts = new Map<string, number>();
    recipients
      .filter((r) => r.status === "failed" || r.error)
      .forEach((r) => {
        const key = String(r.error || "Unknown error").trim();
        counts.set(key, (counts.get(key) || 0) + 1);
      });
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [recipients]);

  const handleRetryFailed = async () => {
    if (!activeCampaign) return toast.error("Select a specific campaign first");
    const failedCount = recipients.filter((r) => r.status === "failed").length;
    if (failedCount === 0) return toast.info("No failed messages to retry");
    if (!confirm(`Retry ${failedCount} failed message(s)?`)) return;

    setActionBusy(true);
    try {
      const { error: resetErr } = await (supabase as any)
        .from("campaign_recipients")
        .update({ status: "pending", error: null })
        .eq("campaign_id", activeCampaign.id)
        .eq("status", "failed");
      if (resetErr) throw resetErr;

      const useBackground = activeCampaign.channel === "whatsapp" ? failedCount > 1 : failedCount > 20;
      const t = toast.loading(useBackground ? "Queueing retry in background..." : "Retrying failed messages...");
      const { data, error } = await supabase.functions.invoke("send-campaign", {
        body: { campaign_id: activeCampaign.id, background: useBackground },
      });
      toast.dismiss(t);
      if (error) throw error;
      if (data?.queued) {
        toast.success("Retry queued in background!");
      } else {
        toast.success(`Retry done — Sent: ${data?.sent || 0}, Failed: ${data?.failed || 0}`);
      }
      await loadCampaigns();
      await loadRecipients(activeCampaign.id);
    } catch (e: any) {
      toast.error(e?.message || "Retry failed");
    } finally {
      setActionBusy(false);
    }
  };

  const handlePauseCampaign = async () => {
    if (!activeCampaign) return toast.error("Select a specific campaign first");
    setActionBusy(true);
    try {
      const { error } = await supabase
        .from("campaigns")
        .update({ status: "paused" } as any)
        .eq("id", activeCampaign.id);
      if (error) throw error;
      toast.success("Campaign paused");
      await loadCampaigns();
    } catch (e: any) {
      toast.error(e?.message || "Failed to pause campaign");
    } finally {
      setActionBusy(false);
    }
  };

  const handleResumeCampaign = async () => {
    if (!activeCampaign) return toast.error("Select a specific campaign first");
    setActionBusy(true);
    try {
      const { error } = await supabase
        .from("campaigns")
        .update({ status: "sending" })
        .eq("id", activeCampaign.id);
      if (error) throw error;

      const useBackground = activeCampaign.channel === "whatsapp" ? true : Number(activeCampaign.total_count || 0) > 20;
      const t = toast.loading(useBackground ? "Resuming in background..." : "Resuming campaign...");
      const { data, error: invokeErr } = await supabase.functions.invoke("send-campaign", {
        body: { campaign_id: activeCampaign.id, background: useBackground },
      });
      toast.dismiss(t);
      if (invokeErr) throw invokeErr;
      if (data?.queued) {
        toast.success("Campaign resumed in background!");
      } else {
        toast.success(`Resumed — Sent: ${data?.sent || 0}, Failed: ${data?.failed || 0}`);
      }
      await loadCampaigns();
      await loadRecipients(activeCampaign.id);
    } catch (e: any) {
      toast.error(e?.message || "Failed to resume campaign");
    } finally {
      setActionBusy(false);
    }
  };

  const handleDuplicateCampaign = async () => {
    if (!activeCampaign || !org?.id) return toast.error("Select a specific campaign first");
    setActionBusy(true);
    try {
      const { data: newCamp, error } = await supabase
        .from("campaigns")
        .insert({
          org_id: org.id,
          name: `${activeCampaign.name} (Copy)`,
          channel: activeCampaign.channel,
          template_id: activeCampaign.template_id,
          audience_type: activeCampaign.audience_type,
          status: "draft",
          total_count: recipients.length,
        })
        .select()
        .single();
      if (error || !newCamp) throw error || new Error("Duplicate failed");

      if (recipients.length > 0) {
        const cloned = recipients.map((r) => ({
          campaign_id: newCamp.id,
          org_id: org.id,
          client_id: r.client_id || null,
          name: r.name || "",
          to_address: r.to_address,
          vars: r.vars || {},
          status: "pending",
        }));
        for (let i = 0; i < cloned.length; i += 250) {
          await (supabase as any).from("campaign_recipients").insert(cloned.slice(i, i + 250));
        }
      }

      toast.success(`Duplicated as "${newCamp.name}"`);
      await loadCampaigns();
      setSelectedCampaignId(newCamp.id);
    } catch (e: any) {
      toast.error(e?.message || "Failed to duplicate campaign");
    } finally {
      setActionBusy(false);
    }
  };

  const handleExportReport = () => {
    if (filteredRecipients.length === 0) return toast.error("No recipient data to export");
    const ws = XLSX.utils.json_to_sheet(
      filteredRecipients.map((r) => ({
        Name: r.name || "",
        "Email / Mobile": r.to_address,
        Status: r.status,
        "Failure Reason": r.error || "",
        "Sent At": r.sent_at ? format(new Date(r.sent_at), "dd MMM yyyy HH:mm") : "",
        "Delivered At": r.delivered_at ? format(new Date(r.delivered_at), "dd MMM yyyy HH:mm") : "",
        "Opened At": r.opened_at ? format(new Date(r.opened_at), "dd MMM yyyy HH:mm") : "",
        "Clicked At": r.clicked_at ? format(new Date(r.clicked_at), "dd MMM yyyy HH:mm") : "",
        Unsubscribed: r.unsubscribed ? "Yes" : "No",
      }))
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Delivery Report");
    const fileLabel = activeCampaign ? activeCampaign.name.replace(/[^\w-]+/g, "_") : "all_campaigns";
    XLSX.writeFile(wb, `campaign-delivery-report-${fileLabel}.xlsx`);
  };

  const pct = (part: number, total: number) =>
    total > 0 ? `${((part / total) * 100).toFixed(1)}%` : "0%";

  const metricCards = [
    { label: "Total Recipients", value: metrics.total, sub: "Target audience", icon: Users, color: "text-blue-600 bg-blue-50" },
    { label: "Sent", value: metrics.sent, sub: `${pct(metrics.sent, metrics.total)} of total`, icon: Send, color: "text-indigo-600 bg-indigo-50" },
    { label: "Delivered", value: metrics.delivered, sub: `${pct(metrics.delivered, metrics.sent || metrics.total)} delivery rate`, icon: CheckCircle2, color: "text-emerald-600 bg-emerald-50" },
    { label: "Opened", value: metrics.opened, sub: metrics.opened > 0 ? `${pct(metrics.opened, metrics.delivered || metrics.sent)}` : "Requires tracking webhook", icon: MailOpen, color: "text-purple-600 bg-purple-50" },
    { label: "Clicked", value: metrics.clicked, sub: metrics.clicked > 0 ? `${pct(metrics.clicked, metrics.delivered || metrics.sent)}` : "Requires tracking webhook", icon: MousePointerClick, color: "text-cyan-600 bg-cyan-50" },
    { label: "Failed", value: metrics.failed, sub: `${pct(metrics.failed, metrics.total)} failed`, icon: XCircle, color: "text-red-600 bg-red-50" },
    { label: "Bounced", value: metrics.bounced, sub: `${pct(metrics.bounced, metrics.total)} bounced`, icon: AlertCircle, color: "text-orange-600 bg-orange-50" },
    { label: "Unsubscribed", value: metrics.unsubscribed, sub: "Auto-excluded", icon: Ban, color: "text-slate-600 bg-slate-100" },
  ];

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <BarChart3 className="h-6 w-6 text-primary" />
            Campaign Reports
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Track delivery, engagement, bounces, failures, and unsubscribes across your campaigns.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={selectedCampaignId}
            onValueChange={(v) => {
              setSelectedCampaignId(v);
              if (v === "all") {
                searchParams.delete("campaign");
              } else {
                searchParams.set("campaign", v);
              }
              setSearchParams(searchParams, { replace: true });
            }}
          >
            <SelectTrigger className="w-64">
              <SelectValue placeholder="Select Campaign" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Campaigns Summary ({campaigns.length})</SelectItem>
              {campaigns.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name} ({c.status})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button variant="outline" onClick={() => { loadCampaigns(); loadRecipients(selectedCampaignId); }}>
            <RefreshCw className="h-4 w-4 mr-1.5" /> Refresh
          </Button>
          <Button variant="outline" onClick={handleExportReport}>
            <Download className="h-4 w-4 mr-1.5" /> Export Delivery Report
          </Button>
        </div>
      </div>

      {/* Campaign Quick Actions Bar */}
      {activeCampaign && (
        <Card className="bg-muted/20">
          <CardContent className="p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-sm">{activeCampaign.name}</span>
              <Badge variant="outline" className="uppercase text-[10px]">{activeCampaign.channel}</Badge>
              <Badge className={STATUS_BADGE[activeCampaign.status] || ""}>{activeCampaign.status}</Badge>
              {activeCampaign.template?.name && (
                <span className="text-xs text-muted-foreground">Template: {activeCampaign.template.name}</span>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={handleRetryFailed} disabled={actionBusy}>
                <RefreshCw className="h-3.5 w-3.5 mr-1.5" /> Retry Failed Messages
              </Button>
              {activeCampaign.status === "paused" ? (
                <Button size="sm" onClick={handleResumeCampaign} disabled={actionBusy}>
                  <Play className="h-3.5 w-3.5 mr-1.5" /> Resume Campaign
                </Button>
              ) : (
                <Button size="sm" variant="outline" onClick={handlePauseCampaign} disabled={actionBusy}>
                  <Pause className="h-3.5 w-3.5 mr-1.5" /> Pause Campaign
                </Button>
              )}
              <Button size="sm" variant="outline" onClick={handleDuplicateCampaign} disabled={actionBusy}>
                <Copy className="h-3.5 w-3.5 mr-1.5" /> Duplicate Campaign
              </Button>
              <Button size="sm" variant="outline" onClick={() => setFailureModalOpen(true)}>
                <AlertCircle className="h-3.5 w-3.5 mr-1.5" /> View Failure Reason ({failedReasonsSummary.reduce((s, [, n]) => s + n, 0)})
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* 8 Metric Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {metricCards.map((m) => (
          <Card key={m.label}>
            <CardContent className="p-4 flex items-start gap-3">
              <div className={`p-2 rounded-lg shrink-0 ${m.color}`}>
                <m.icon className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground truncate">{m.label}</p>
                <p className="text-2xl font-bold leading-tight mt-0.5">{m.value.toLocaleString()}</p>
                <p className="text-[11px] text-muted-foreground mt-0.5 truncate">{m.sub}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Note about Open & Click tracking */}
      <div className="text-xs text-muted-foreground bg-blue-50/60 border border-blue-200 rounded-md px-3 py-2">
        <strong>Note:</strong> Open aur Click tracking aapke email/WhatsApp provider ke support aur tracking webhook configuration par depend karti hai. Unconfigured providers par real webhooks aane tak Opened/Clicked 0 dikhega.
      </div>

      {/* Analytics Chart */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Campaign Delivery Funnel</CardTitle>
          <CardDescription className="text-xs">Comparison of Total Recipients, Sent, Delivered, Opened, Clicked, Failed, Bounced & Unsubscribed</CardDescription>
        </CardHeader>
        <CardContent className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 12 }} />
              <YAxis tick={{ fontSize: 12 }} allowDecimals={false} />
              <Tooltip />
              <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                {chartData.map((entry, idx) => (
                  <Cell key={idx} fill={entry.fill} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      {/* Recipient Status Table */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base">Recipient Status</CardTitle>
              <CardDescription className="text-xs">Showing up to 1,000 most recent recipients</CardDescription>
            </div>
            <div className="flex flex-wrap gap-2">
              <div className="relative w-64">
                <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Search recipient or error..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-9 h-9"
                />
              </div>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-36 h-9"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Status</SelectItem>
                  <SelectItem value="sent">Sent</SelectItem>
                  <SelectItem value="pending">Pending</SelectItem>
                  <SelectItem value="failed">Failed</SelectItem>
                  <SelectItem value="skipped">Skipped</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="py-10 text-center text-sm text-muted-foreground">Loading report...</div>
          ) : filteredRecipients.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">No recipient records found.</div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Email / Mobile</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Sent At</TableHead>
                    <TableHead>Failure Reason</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredRecipients.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="font-medium">{r.name || "—"}</TableCell>
                      <TableCell>{r.to_address}</TableCell>
                      <TableCell><Badge className={STATUS_BADGE[r.status] || ""}>{r.status}</Badge></TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {r.sent_at ? format(new Date(r.sent_at), "dd MMM yyyy, hh:mm a") : "—"}
                      </TableCell>
                      <TableCell className="text-xs text-red-600 max-w-xs truncate">{r.error || "—"}</TableCell>
                      <TableCell className="text-right">
                        {r.error ? (
                          <Button size="sm" variant="ghost" onClick={() => setActiveFailureRow(r)}>
                            <Eye className="h-3.5 w-3.5 mr-1" /> Details
                          </Button>
                        ) : (
                          <Button size="sm" variant="ghost" onClick={() => navigate(`/campaigns/${r.campaign_id}`)}>
                            View
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Grouped Failure Reasons Dialog */}
      <Dialog open={failureModalOpen} onOpenChange={setFailureModalOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Failure Reasons Summary</DialogTitle>
            <DialogDescription>Grouped errors across failed recipients in this campaign.</DialogDescription>
          </DialogHeader>
          {failedReasonsSummary.length === 0 ? (
            <div className="py-6 text-center text-sm text-muted-foreground">No failures recorded 🎉</div>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {failedReasonsSummary.map(([reason, count], i) => (
                <div key={i} className="flex items-start justify-between gap-3 p-2.5 rounded-md border bg-red-50/50 text-xs">
                  <span className="text-red-800 break-words">{reason}</span>
                  <Badge variant="destructive" className="shrink-0">{count}</Badge>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Single Recipient Failure Detail Dialog */}
      <Dialog open={!!activeFailureRow} onOpenChange={(o) => !o && setActiveFailureRow(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Failure Detail</DialogTitle>
          </DialogHeader>
          {activeFailureRow && (
            <div className="space-y-2 text-sm">
              <div><strong>Recipient:</strong> {activeFailureRow.name || "—"}</div>
              <div><strong>Address:</strong> {activeFailureRow.to_address}</div>
              <div><strong>Status:</strong> <Badge className={STATUS_BADGE[activeFailureRow.status] || ""}>{activeFailureRow.status}</Badge></div>
              <div className="p-3 rounded-md bg-red-50 border border-red-200 text-red-800 text-xs whitespace-pre-wrap">
                {activeFailureRow.error}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
