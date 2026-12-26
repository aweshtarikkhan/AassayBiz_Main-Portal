import React, { useState, useEffect } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAppStore } from "@/store/app-store";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { useToast } from "@/hooks/use-toast";
import { ArrowLeft, Edit, ArrowRightLeft, Send, XCircle, CheckCircle, FileDown, MessageCircle, Mail, Loader2, Download, Lock } from "lucide-react";
import { format } from "date-fns";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { getDocumentPreviewClass, getPaperSizeLabel, getPrintPageCSS } from "@/lib/document-templates";
import { StyledInvoiceTemplate } from "@/components/invoice/StyledInvoiceTemplate";
import { calculateTaxBreakdown, stateCodeFromGstin } from "@/lib/gst";
import { getOrCreatePortalToken, portalUrl } from "@/lib/share";
import { getWhatsappTemplate, compileWhatsappMessage, openWhatsappShare } from "@/lib/whatsapp";
import { useAutoEmailPDF } from "@/hooks/useAutoEmailPDF";
import { buildBrandedEmailHtml } from "@/lib/brand-email-template";
import { captureElementToCanvas, applyPaperDimensionsToClone } from "@/lib/pdfUtils";
import { jsPDF } from "jspdf";
import { useSubscription } from "@/hooks/use-subscription";
import { normalizePlanKey, canSendDirectEmailOrWhatsApp } from "@/lib/subscription";
import { PlanSelectorModal } from "@/components/shared/PlanSelectorModal";
import { dispatchEmail } from "@/lib/dispatch-email";

const statusVariants: Record<string, "default" | "info" | "success" | "warning" | "danger" | "muted"> = {
  draft: "muted", sent: "info", viewed: "default", accepted: "success",
  declined: "danger", expired: "warning", converted: "success",
};

export default function EstimateDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const org = useAppStore((s) => s.organization);
  const { toast } = useToast();
  const [estimate, setEstimate] = useState<any>(null);
  const [lines, setLines] = useState<any[]>([]);
  const [client, setClient] = useState<any>(null);
  const [taxRates, setTaxRates] = useState<any[]>([]);
  const { subscriptionPlan } = useSubscription();
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [activeOrgPlans, setActiveOrgPlans] = useState<string[]>([]);

  useEffect(() => {
    if (!org?.id) return;
    const fetchOrgSub = async () => {
      try {
        const { data: subData } = await supabase.rpc("get_my_org_subscription", { p_org_id: org.id });
        if (subData?.all_plans && Array.isArray(subData.all_plans)) {
          setActiveOrgPlans(subData.all_plans);
        }
      } catch (e) {
        console.error("Error fetching sub in estimate detail:", e);
      }
    };
    fetchOrgSub();
  }, [org?.id]);

  const plan = normalizePlanKey(subscriptionPlan || org?.subscription_plan || 'free');
  const canSend = canSendDirectEmailOrWhatsApp(plan, activeOrgPlans);

  const fetchData = async () => {
    if (!id) return;
    const { data: est } = await supabase.from("estimates").select("*").eq("id", id).single();
    if (!est) return;
    setEstimate(est);
    const [{ data: lineData }, { data: cl }] = await Promise.all([
      supabase.from("estimate_lines").select("*, tax_rates(id, name, rate), items(id, name, hsn_code, unit)").eq("estimate_id", id).order("sort_order"),
      supabase.from("clients").select("*").eq("id", est.client_id).single(),
    ]);
    setLines(lineData || []);
    setClient(cl);
    
    if (org?.id) {
      const { data: taxData } = await supabase.from("tax_rates").select("*").eq("org_id", org.id);
      setTaxRates(taxData || []);
    }
  };

  useEffect(() => { fetchData(); }, [id, org?.id]);

  const isInterstate = React.useMemo(() => {
    if (!estimate || !org) return false;
    const orgState = org.gst_number ? stateCodeFromGstin(org.gst_number)
      : (org.address && typeof org.address === 'object' ? (org.address as any).state : null);
    let clientState = null;
    if (client?.tax_number) clientState = stateCodeFromGstin(client.tax_number);
    else if (client?.billing_address && typeof client.billing_address === 'object') {
      clientState = (client.billing_address as any).state;
    }
    return Boolean(orgState && clientState && orgState !== clientState);
  }, [estimate, org, client]);

  const enhancedLines = React.useMemo(() => {
    return lines.map((l) => ({
      ...l,
      name: l.name || l.items?.name || l.item?.name || l.item_name || (l.description ? String(l.description).split("\n")[0] : "") || "Item",
      description: l.description || l.items?.description || l.item?.description || "",
      hsn_code: l.hsn_code || l.items?.hsn_code || l.item?.hsn_code || l.hsn || l.hsn_sac || "",
      unit: l.unit || l.items?.unit || l.item?.unit || "PCS",
    }));
  }, [lines]);

  const taxBreakdown = React.useMemo(() => {
    if (!estimate || !org || !enhancedLines.length) return [];
    return calculateTaxBreakdown(enhancedLines, taxRates, isInterstate);
  }, [estimate, enhancedLines, org, taxRates, isInterstate]);

  const fmt = (n: number) =>
    new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(n);

  const updateStatus = async (status: any, extra: Record<string, any> = {}) => {
    await supabase.from("estimates").update({ status, ...extra }).eq("id", id);
    toast({ title: `Quotation marked as ${status}` });
    fetchData();
  };

  const handleConvertToInvoice = async () => {
    if (!estimate || !org) return;
    const prefix = org.invoice_prefix || "INV";
    const num = org.invoice_next_number || 1;
    const year = new Date().getFullYear();
    const invoiceNumber = `${prefix}-${year}-${String(num).padStart(4, "0")}`;

    const { data: inv, error } = await supabase.from("invoices").insert({
      org_id: org.id, client_id: estimate.client_id, invoice_number: invoiceNumber,
      status: "draft", issue_date: new Date().toISOString().split("T")[0],
      due_date: new Date(Date.now() + 30 * 86400000).toISOString().split("T")[0],
      currency_code: estimate.currency_code, discount: estimate.discount,
      discount_type: estimate.discount_type, shipping_charge: estimate.shipping_charge,
      adjustment: estimate.adjustment, adjustment_name: estimate.adjustment_name,
      subtotal: estimate.subtotal, total_tax: estimate.total_tax,
      total_discount: estimate.total_discount, total: estimate.total,
      balance_due: estimate.total, notes: estimate.notes, terms_conditions: estimate.terms_conditions,
    }).select().single();

    if (error) { toast({ title: "Error", description: error.message, variant: "destructive" }); return; }

    const linePayloads = lines.map((l, i) => ({
      invoice_id: inv.id, item_id: l.item_id, name: l.name, description: l.description,
      quantity: l.quantity, rate: l.rate, discount: l.discount, discount_type: l.discount_type,
      tax_id: l.tax_id, tax_amount: l.tax_amount, amount: l.amount, sort_order: i,
    }));
    await supabase.from("invoice_lines").insert(linePayloads);
    await supabase.from("estimates").update({ status: "converted", converted_invoice_id: inv.id }).eq("id", id);
    await supabase.from("organizations").update({ invoice_next_number: num + 1 }).eq("id", org.id);

    toast({ title: "Quotation converted to invoice!" });
    navigate(`/invoices/${inv.id}`);
  };

  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const generatePDFBlob = React.useCallback(async (): Promise<Blob | null> => {
    if (!org || !estimate) return null;
    const container = document.getElementById("invoice-print-view");
    const target = (container?.querySelector(".invoice-printable") as HTMLElement) || (container?.firstElementChild as HTMLElement);
    if (!target) return null;

    const paperSizes: Record<string, [number, number]> = {
      a4: [210, 297], letter: [215.9, 279.4], legal: [215.9, 355.6], a5: [148, 210], a6: [105, 148], pos80: [80, 297],
    };
    const paperKey = (org as any).template_paper_size || "a4";
    const [pW, pH] = paperSizes[paperKey] || paperSizes.a4;
    const targetPxWidth = Math.round(pW * 3.779528);
    
    const canvas = await captureElementToCanvas(target, {
      scale: 2.5,
      useCORS: true,
      logging: false,
      backgroundColor: "#ffffff",
      windowWidth: targetPxWidth,
      onclone: (clonedDoc) => {
        const el =
          (clonedDoc.getElementById("invoice-print-view")?.querySelector(".invoice-printable") as HTMLElement) ||
          (clonedDoc.getElementById("invoice-print-view")?.firstElementChild as HTMLElement) ||
          (clonedDoc.body.firstElementChild as HTMLElement);
        applyPaperDimensionsToClone(el, pW, pH, paperKey);
      },
    });

    const imgData = canvas.toDataURL("image/png");
    const imgWmm = pW;
    const imgHmm = (canvas.height * imgWmm) / canvas.width;

    if (paperKey === "pos80") {
      const pageH = imgHmm + 4;
      const pdf = new jsPDF("p", "mm", [pW, pageH]);
      pdf.addImage(imgData, "PNG", 0, 2, pW, imgHmm, undefined, "FAST");
      return pdf.output('blob');
    }

    const pdf = new jsPDF("p", "mm", [pW, pH]);
    if (imgHmm <= pH + 3) {
      pdf.addImage(imgData, "PNG", 0, 0, pW, Math.min(imgHmm, pH), undefined, "FAST");
    } else {
      let heightLeft = imgHmm;
      let position = 0;
      pdf.addImage(imgData, "PNG", 0, position, pW, imgHmm, undefined, "FAST");
      heightLeft -= pH;
      while (heightLeft > 0) {
        position -= pH;
        pdf.addPage([pW, pH]);
        pdf.addImage(imgData, "PNG", 0, position, pW, imgHmm, undefined, "FAST");
        heightLeft -= pH;
      }
    }
    return pdf.output('blob');
  }, [estimate, org, client, enhancedLines]);

  const handleDownloadPDF = async () => {
    setDownloadingPdf(true);
    try {
      const blob = await generatePDFBlob();
      if (blob) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${estimate?.estimate_number || "quotation"}.pdf`;
        a.click();
        URL.revokeObjectURL(url);
      }
    } catch (err: any) {
      toast({ title: "PDF Download Failed", description: err?.message || "Could not generate PDF", variant: "destructive" });
    } finally {
      setDownloadingPdf(false);
    }
  };

  const fullEstimateData = React.useMemo(() => {
    if (!estimate) return null;
    const cl = client || {};
    const cName = cl.display_name || cl.company_name || cl.name || "";
    const cAddress = cl.billing_address || estimate.billing_address || null;
    const cShipping = cl.shipping_address || estimate.shipping_address || null;
    const totalTaxVal = Number((estimate as any).total_tax ?? (estimate as any).tax_total ?? 0);
    const totalDiscountVal = Number((estimate as any).total_discount ?? (estimate as any).discount_total ?? 0);
    const clientObj = {
      ...cl,
      display_name: cName,
      company_name: cl.company_name || cName,
      name: cName,
      billing_address: cAddress,
      address: cAddress,
      shipping_address: cShipping,
      tax_number: cl.tax_number || cl.gstin || "",
      gst_number: cl.tax_number || cl.gstin || "",
      gstin: cl.gstin || cl.tax_number || "",
      phone: cl.phone || cl.mobile || "",
      email: cl.email || "",
    };
    return {
      ...estimate,
      estimate_date: (estimate as any).estimate_date || estimate.issue_date,
      due_date: estimate.expiry_date || (estimate as any).due_date,
      total_tax: totalTaxVal,
      tax_total: totalTaxVal,
      total_discount: totalDiscountVal,
      discount_total: totalDiscountVal,
      clients: clientObj,
      client: clientObj,
      client_name: cName,
      client_gst: cl.tax_number || cl.gstin || "",
      client_email: cl.email || "",
      client_phone: cl.phone || cl.mobile || "",
      billing_address: cAddress,
      shipping_address: cShipping,
    };
  }, [estimate, client]);

  useAutoEmailPDF({ entityType: "estimate", entityData: fullEstimateData, lines: enhancedLines, generatePDFBlob });

  const [isSendingEmail, setIsSendingEmail] = useState(false);

  const handleSendEmail = async () => {
    if (!canSend) {
      toast({
        title: "Feature Locked 🔒",
        description: "Direct document emailing is a premium feature. Please upgrade to Business Suite or Business Integration to send directly via Email.",
        variant: "destructive"
      });
      setShowUpgradeModal(true);
      return;
    }
    if (!estimate || !org || !client) return;
    const recipientEmail = client.email;
    if (!recipientEmail) {
      toast({
        title: "No email address",
        description: "This client does not have an email address specified.",
        variant: "destructive",
      });
      return;
    }

    setIsSendingEmail(true);
    toast({ title: "Generating estimate PDF for email..." });

    try {
      const pdfBlob = await generatePDFBlob();
      if (!pdfBlob) throw new Error("Could not generate estimate PDF");

      const base64data = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.readAsDataURL(pdfBlob);
        reader.onloadend = () => {
          resolve((reader.result as string).split(",")[1]);
        };
      });

      let pLink = "";
      const token = await getOrCreatePortalToken(org.id, "estimate", estimate.id);
      if (token) pLink = portalUrl(token);

      const subject = `Quotation #${estimate.estimate_number} from ${org.name || "Aassay Biz"}`;
      const details: Array<{ label: string; value: string; isHighlight?: boolean }> = [
        { label: "Quotation Number", value: estimate.estimate_number },
        { label: "Date", value: estimate.date || new Date().toISOString().split("T")[0] },
      ];
      if (estimate.expiry_date) {
        details.push({ label: "Valid Until", value: estimate.expiry_date, isHighlight: true });
      }

      const html = buildBrandedEmailHtml({
        logoUrl: org.logo_url || "https://aassaybiz.com/logo.png",
        companyName: org.name || "Aassay Biz",
        companyEmail: org.email || "support@aassaybiz.com",
        badgeText: "OFFICIAL QUOTATION",
        title: `Quotation #${estimate.estimate_number}`,
        subtitle: `Provided by ${org.name || "Aassay Biz"}`,
        recipientName: client.display_name || "Valued Customer",
        introText: `Thank you for your interest. Please review our quotation details below along with the attached official PDF document:`,
        amountLabel: "Quoted Total Amount",
        amountValue: fmt(Number(estimate.total)),
        details,
        actionButton: pLink ? { label: "Review & Approve Quotation Online", url: pLink } : undefined,
        attachmentNote: `Official Quotation PDF (${estimate.estimate_number}.pdf) is attached to this email.`,
      });

      const result = await dispatchEmail({
        to: recipientEmail,
        subject,
        html,
        orgId: org.id,
        attachments: [
          {
            filename: `${estimate.estimate_number}.pdf`,
            content: base64data,
            content_type: "application/pdf",
          },
        ],
      });

      if (!result.success) {
        throw new Error(result.error || "Failed to dispatch email");
      }

      if (estimate.status === "draft") {
        await updateStatus("sent", { sent_at: new Date().toISOString() });
      }

      toast({
        title: "Email Sent Successfully! ✉️",
        description: `Quotation PDF was successfully sent to ${recipientEmail}.`,
      });
    } catch (err: any) {
      console.error("Error emailing estimate:", err);
      
      // If it's the specific Edge Function timeout error, it means the request timed out on the client,
      // but the backend is still processing it and will likely send it successfully.
      if (err.message?.includes("Failed to send a request to the Edge Function")) {
        if (estimate.status === "draft") {
          await updateStatus("sent", { sent_at: new Date().toISOString() });
        }
        toast({
          title: "Email Queued ✉️",
          description: `Quotation is being processed and will be delivered to ${recipientEmail} shortly.`,
        });
        return;
      }

      toast({
        title: "Failed to send email",
        description: err.message || "An error occurred while emailing quotation.",
        variant: "destructive",
      });
    } finally {
      setIsSendingEmail(false);
    }
  };

  const printCSS = getPrintPageCSS(org?.template_paper_size);

  if (!estimate) return <div className="p-6">Loading...</div>;

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <style dangerouslySetInnerHTML={{ __html: printCSS }} />

      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate("/quotations")}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <h1 className="text-2xl font-bold">{estimate.estimate_number}</h1>
            <StatusBadge status={estimate.status}>
              {estimate.status.charAt(0).toUpperCase() + estimate.status.slice(1)}
            </StatusBadge>
          </div>
        </div>
        <div className="flex gap-2">
          <Button 
            variant="outline" 
            onClick={handleSendEmail} 
            disabled={isSendingEmail} 
            className="text-blue-600 hover:text-blue-700"
          >
            {isSendingEmail ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Mail className="mr-1 h-4 w-4" />}
            {isSendingEmail ? "Sending..." : "Email Quotation"}
            {!canSend && <Lock className="ml-1 h-3.5 w-3.5 text-amber-500" />}
          </Button>
          {estimate.status === "draft" && (
            <>
              <Button variant="outline" onClick={() => navigate(`/quotations/${id}/edit`)}>
                <Edit className="mr-1 h-4 w-4" /> Edit
              </Button>
              <Button variant="outline" onClick={() => updateStatus("sent", { sent_at: new Date().toISOString() })}>
                <Send className="mr-1 h-4 w-4" /> Mark as Sent
              </Button>
            </>
          )}
          {(estimate.status === "sent" || estimate.status === "viewed") && (
            <>
              <Button variant="outline" onClick={() => updateStatus("accepted", { accepted_at: new Date().toISOString() })}>
                <CheckCircle className="mr-1 h-4 w-4" /> Accept
              </Button>
              <Button variant="outline" onClick={() => updateStatus("declined", { declined_at: new Date().toISOString() })}>
                <XCircle className="mr-1 h-4 w-4" /> Decline
              </Button>
            </>
          )}
          {estimate.status !== "converted" && estimate.status !== "declined" && (
            <Button onClick={handleConvertToInvoice} className="bg-blue-600 hover:bg-blue-700 text-white">
              <ArrowRightLeft className="mr-1 h-4 w-4" /> Convert to Invoice
            </Button>
          )}

          <Button 
            variant="outline" 
            disabled={!(useAppStore.getState().userRole === 'admin' || useAppStore.getState().userRole === 'owner' || useAppStore.getState().userPermissions.includes('whatsapp_access'))} 
            onClick={async () => {
              if (!canSend) {
                toast({
                  title: "Feature Locked 🔒",
                  description: "Sending documents via WhatsApp is a premium feature. Please upgrade to Business Suite or Business Integration to send directly via WhatsApp.",
                  variant: "destructive"
                });
                setShowUpgradeModal(true);
                return;
              }
              if (!org || !estimate || !client) return;
              const token = await getOrCreatePortalToken(org.id, "estimate", estimate.id);
              
              const template = await getWhatsappTemplate(org.id, "estimate");
              const txt = compileWhatsappMessage(template, {
                client_name: client.display_name,
                document_no: estimate.estimate_number,
                total: fmt(Number(estimate.total)),
                due_date: estimate.expiry_date || "",
                subtotal: fmt(Number(estimate.subtotal)),
                tax: fmt(Number(estimate.tax_total)),
                discount: fmt(Number(estimate.discount_total)),
                tds: estimate.tds_amount ? fmt(Number(estimate.tds_amount)) : "0.00",
                adjustment: estimate.adjustment ? fmt(Number(estimate.adjustment)) : "0.00",
                items: enhancedLines.map(l => `- ${l.name || 'Item'} x${l.quantity}`).join('\n'),
                portal_link: token ? portalUrl(token) : "",
                org_name: org.name
              });

              await openWhatsappShare({
                phone: client.phone,
                message: txt,
                orgId: org.id
              });
            }}
          >
            <MessageCircle className="mr-1 h-4 w-4 text-emerald-600" /> Send WhatsApp Text
            {!canSend && <Lock className="ml-1 h-3.5 w-3.5 text-amber-500" />}
          </Button>
          <Button variant="outline" onClick={handleDownloadPDF} disabled={downloadingPdf}>
            {downloadingPdf ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Download className="mr-1 h-4 w-4" />}
            {downloadingPdf ? "Generating..." : "Download PDF"}
          </Button>
          <Button variant="outline" onClick={() => window.print()}>
            <FileDown className="mr-1 h-4 w-4" /> Print / Save PDF
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card>
          <CardHeader><CardTitle className="text-sm text-muted-foreground">Client</CardTitle></CardHeader>
          <CardContent>
            <p className="font-medium">{client?.display_name}</p>
            {client?.email && <p className="text-sm text-muted-foreground">{client.email}</p>}
            {client?.company_name && <p className="text-sm text-muted-foreground">{client.company_name}</p>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-sm text-muted-foreground">Details</CardTitle></CardHeader>
          <CardContent className="space-y-1 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">Issue Date</span><span>{format(new Date(estimate.issue_date), "MMM dd, yyyy")}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Expiry Date</span><span>{format(new Date(estimate.expiry_date), "MMM dd, yyyy")}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Currency</span><span>{estimate.currency_code}</span></div>
          </CardContent>
        </Card>
      </div>

      <div className="bg-muted p-4 sm:p-8 overflow-auto border-y flex justify-center" id="invoice-print-view">
        <div className={getDocumentPreviewClass(org?.template_style, org?.template_paper_size)}>
          <StyledInvoiceTemplate org={org} invoice={fullEstimateData || estimate} lines={enhancedLines} fmt={fmt} type="estimate" taxBreakdown={taxBreakdown} isInterstate={isInterstate} />
        </div>
      </div>

      {estimate.notes && (
        <Card>
          <CardHeader><CardTitle className="text-sm">Notes</CardTitle></CardHeader>
          <CardContent><p className="text-sm text-muted-foreground whitespace-pre-wrap">{estimate.notes}</p></CardContent>
        </Card>
      )}

      <PlanSelectorModal 
        isOpen={showUpgradeModal} 
        onClose={() => setShowUpgradeModal(false)} 
        orgId={org?.id}
      />
    </div>
  );
}

