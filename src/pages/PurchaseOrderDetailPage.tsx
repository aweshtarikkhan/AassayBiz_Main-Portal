import { useEffect, useState, useMemo, useRef, useCallback } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAppStore } from "@/store/app-store";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Pencil, ArrowLeft, PackageCheck, Printer, Download, Copy, MessageCircle, Mail, Loader2, Lock } from "lucide-react";
import { format } from "date-fns";
import { stateCodeFromGstin, calculateTaxBreakdown } from "@/lib/gst";
import { StyledInvoiceTemplate } from "@/components/invoice/StyledInvoiceTemplate";
import { resolveLineTaxRate } from "@/lib/invoiceCalculations";
import { getDocumentPreviewClass } from "@/lib/document-templates";
import { getWhatsappTemplate, compileWhatsappMessage, openWhatsappShare } from "@/lib/whatsapp";
import { useAutoEmailPDF } from "@/hooks/useAutoEmailPDF";

import { captureElementToCanvas, applyPaperDimensionsToClone } from "@/lib/pdfUtils";
import { jsPDF } from "jspdf";
import { useToast } from "@/hooks/use-toast";
import { buildBrandedEmailHtml } from "@/lib/brand-email-template";
import { useSubscription } from "@/hooks/use-subscription";
import { canSendDirectEmailOrWhatsApp, normalizePlanKey } from "@/lib/subscription";
import { PlanSelectorModal } from "@/components/shared/PlanSelectorModal";

export default function PurchaseOrderDetailPage() {
  const org = useAppStore((s) => s.organization);
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [po, setPo] = useState<any>(null);
  const [lines, setLines] = useState<any[]>([]);
  const [grns, setGrns] = useState<any[]>([]);
  const [duplicateDialogOpen, setDuplicateDialogOpen] = useState(false);
  const invoiceRef = useRef<HTMLDivElement>(null);
  const { toast } = useToast();
  const { subscriptionPlan } = useSubscription();
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [activeOrgPlans, setActiveOrgPlans] = useState<string[]>([]);
  const plan = normalizePlanKey(subscriptionPlan);
  const canSend = canSendDirectEmailOrWhatsApp(plan, activeOrgPlans);

  useEffect(() => {
    if (!org?.id) return;
    const fetchOrgSub = async () => {
      try {
        const { data: subData } = await supabase.rpc("get_my_org_subscription", { p_org_id: org.id });
        if (subData?.all_plans && Array.isArray(subData.all_plans)) {
          setActiveOrgPlans(subData.all_plans);
        }
      } catch (e) {
        console.error("Error fetching sub in PO detail:", e);
      }
    };
    fetchOrgSub();
  }, [org?.id]);

  useEffect(() => {
    (async () => {
      const { data: p } = await (supabase as any).from("purchase_orders").select("*, vendors(*), branches(name), warehouses(name)").eq("id", id).maybeSingle();
      const { data: l } = await (supabase as any).from("purchase_order_lines").select("*, items(name, sku, hsn_code, unit)").eq("po_id", id).order("sort_order");
      const { data: g } = await (supabase as any).from("grns").select("id,grn_number,grn_date,status").eq("po_id", id).order("grn_date", { ascending: false });
      setPo(p); setLines(l || []); setGrns(g || []);
    })();
  }, [id]);

  const mappedLines = useMemo(() => {
    return (lines || []).map((l) => {
      const q = Number(l.quantity) || 0;
      const r = Number(l.rate) || 0;
      const tr = resolveLineTaxRate(l);
      const baseAmt = q * r;
      const taxAmt = l.tax_amount != null && !isNaN(Number(l.tax_amount)) && Number(l.tax_amount) > 0
        ? Number(l.tax_amount)
        : (baseAmt * (tr / 100));
      const totalAmt = baseAmt + taxAmt;
      const hsnVal = l.hsn || l.hsn_code || l.items?.hsn_code || "";

      return {
        ...l,
        hsn: hsnVal,
        hsn_code: hsnVal,
        hsn_sac: hsnVal,
        item: {
          ...(l.items || l.item || {}),
          hsn_code: hsnVal,
          unit: l.unit || l.items?.unit || "PCS",
        },
        items: l.items || {
          name: l.name || l.description || "Item",
          hsn_code: hsnVal,
          unit: l.unit || "PCS",
        },
        name: l.items?.name || l.name || l.description || "Item",
        description: (l.items?.name || l.name) && l.description && (l.items?.name || l.name) !== l.description
          ? l.description
          : (l.item_id ? (l.description !== (l.items?.name || l.name) ? l.description : "") : l.description),
        tax_rate: tr,
        tax_rates: { rate: tr, name: `GST ${tr}%` },
        tax_percent: tr,
        tax_amount: taxAmt,
        rate: r,
        quantity: q,
        amount: totalAmt,
        unit: l.unit || l.items?.unit || "PCS",
      };
    });
  }, [lines]);

  const mappedPoForTemplate = useMemo(() => {
    if (!po) return null;
    const vendor = po.vendors;
    let baseNotes = po.notes || "";
    let extraData: any = {};
    if (typeof baseNotes === "string" && baseNotes.includes("---EXTRA_DATA---")) {
      const parts = baseNotes.split("---EXTRA_DATA---");
      baseNotes = (parts[0] || "").trim();
      for (let i = parts.length - 1; i >= 1; i--) {
        try {
          const parsed = JSON.parse(parts[i].trim());
          if (parsed && typeof parsed === "object") {
            extraData = parsed;
            break;
          }
        } catch {}
      }
    }
    const meta = po.metadata && typeof po.metadata === "object" ? po.metadata : {};
    const displayOpts = extraData.displayOptions || {};
    const showTerms = displayOpts.showTerms ?? extraData.showTerms ?? meta.showTerms ?? true;
    const showNotes = displayOpts.showNotes ?? extraData.showNotes ?? meta.showNotes ?? true;
    const showBank = displayOpts.includeBankDetails ?? extraData.includeBankDetails ?? meta.includeBankDetails ?? true;

    const vendorName = vendor?.display_name || vendor?.name || "";
    const vendorBillingAddr = vendor?.billing_address || (vendor as any)?.address || po.billing_address || null;
    const vendorShippingAddr = vendor?.shipping_address || po.shipping_address || null;
    const vendorGst = vendor?.gstin || vendor?.tax_number || "";
    const vendorEmail = vendor?.email || "";
    const vendorPhone = vendor?.phone || (vendor as any)?.mobile || "";
    const resolvedDueDate = po.expected_date || po.delivery_date || po.due_date || null;

    return {
      ...po,
      notes: baseNotes,
      invoice_number: po.po_number,
      po_date: po.po_date,
      issue_date: po.po_date,
      delivery_date: resolvedDueDate,
      due_date: resolvedDueDate,
      billing_address: vendorBillingAddr,
      shipping_address: vendorShippingAddr,
      client_name: vendorName,
      client_gst: vendorGst,
      client_email: vendorEmail,
      client_phone: vendorPhone,
      total_tax: po.tax_total || po.tax_amount || 0,
      tax_total: po.tax_total || po.tax_amount || 0,
      total_discount: Number(po.discount || po.total_discount || extraData.discount || 0),
      discount_total: Number(po.discount || po.total_discount || extraData.discount || 0),
      adjustment: Number(po.adjustment ?? extraData.adjustment ?? 0),
      adjustment_name: po.adjustment_name || extraData.adjustment_name || "Adjustment",
      shipping_charge: Number(po.shipping_charge ?? extraData.shipping_charge ?? 0),
      tds_tcs_applicable: Boolean(po.tds_tcs_applicable ?? extraData.tds_tcs_applicable),
      tds_tcs_type: po.tds_tcs_type || extraData.tds_tcs_type || "tds",
      tds_tcs_rate: Number(po.tds_tcs_rate ?? extraData.tds_tcs_rate ?? 0),
      tds_tcs_amount: Number(po.tds_tcs_amount ?? extraData.tds_tcs_amount ?? 0),
      metadata: {
        ...meta,
        show_terms: showTerms,
        show_notes: showNotes,
        include_bank_details: showBank,
        show_bank_details: showBank,
      },
      vendors: vendor
        ? {
            ...vendor,
            tax_number: vendorGst,
            gstin: vendorGst,
            billing_address: vendorBillingAddr,
            address: vendorBillingAddr,
            shipping_address: vendorShippingAddr,
            email: vendorEmail,
            phone: vendorPhone,
          }
        : undefined,
      clients: {
        display_name: vendorName,
        company_name: vendor?.company_name || vendorName,
        name: vendorName,
        tax_number: vendorGst,
        gstin: vendorGst,
        billing_address: vendorBillingAddr,
        address: vendorBillingAddr,
        shipping_address: vendorShippingAddr,
        email: vendorEmail,
        phone: vendorPhone
      }
    };
  }, [po]);

  const isInterstate = useMemo(() => {
    if (!po || !org) return false;
    const vendor = po.vendors;
    const orgState = org.gst_number ? stateCodeFromGstin(org.gst_number) : null;
    let vendorState = null;
    if (vendor?.gstin) vendorState = stateCodeFromGstin(vendor.gstin);
    return Boolean(orgState && vendorState && orgState !== vendorState);
  }, [po, org]);

  const taxBreakdown = useMemo(() => {
    if (!po || !org) return [];
    
    const enhancedLines = (lines || []).map(l => {
      const q = Number(l.quantity) || 0;
      const r = Number(l.rate) || 0;
      const tr = Number(l.tax_rate) || 0;
      const tax_amount = l.tax_amount || (q * r * (tr / 100));
      return { ...l, tax_amount, tax_rate: tr };
    });
    
    let breakdown = calculateTaxBreakdown(enhancedLines as any, [], isInterstate);
    
    // Fallback for old POs where line.tax_amount wasn't saved properly
    if (breakdown.length === 0 && (po.tax_total > 0 || po.tax_amount > 0)) {
      const totalTax = Number(po.tax_total || po.tax_amount || 0);
      const subtotal = Number(po.subtotal || 0);
      const assumedRate = subtotal > 0 ? Math.round((totalTax / subtotal) * 100) : 0;
      
      if (isInterstate) {
        breakdown = [{ id: `IGST_${assumedRate}`, name: assumedRate > 0 ? `IGST @ ${assumedRate}%` : 'IGST', rate: assumedRate, amount: totalTax }];
      } else {
        const halfRate = assumedRate / 2;
        breakdown = [
          { id: `CGST_${halfRate}`, name: halfRate > 0 ? `CGST @ ${halfRate}%` : 'CGST', rate: halfRate, amount: totalTax / 2 },
          { id: `SGST_${halfRate}`, name: halfRate > 0 ? `SGST @ ${halfRate}%` : 'SGST', rate: halfRate, amount: totalTax / 2 }
        ];
      }
    }
    return breakdown;
  }, [po, lines, org]);

  const handlePrint = () => {
    window.print();
  };

  const statusColor: Record<string, string> = {
    draft: "bg-muted text-muted-foreground",
    sent: "bg-blue-100 text-blue-700",
    partial: "bg-amber-100 text-amber-700",
    received: "bg-emerald-100 text-emerald-700",
    closed: "bg-slate-200 text-slate-700",
    cancelled: "bg-red-100 text-red-700",
  };


  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const generatePDFBlob = useCallback(async (): Promise<Blob | null> => {
    if (!org || !po) return null;
    const target = (invoiceRef.current?.querySelector(".invoice-printable") as HTMLElement) || (invoiceRef.current?.firstElementChild as HTMLElement) || invoiceRef.current;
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
          (clonedDoc.querySelector(".invoice-printable") as HTMLElement) ||
          (clonedDoc.querySelector('.print\\:m-0')?.firstElementChild as HTMLElement) ||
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
  }, [po, org, mappedLines]);

  useAutoEmailPDF({ entityType: "po", entityData: po, lines: mappedLines, generatePDFBlob });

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
    if (!po || !org || !po.vendors) return;
    const recipientEmail = po.vendors.email;
    if (!recipientEmail) {
      toast({
        title: "No email address",
        description: "This vendor does not have an email address specified.",
        variant: "destructive",
      });
      return;
    }

    setIsSendingEmail(true);
    toast({ title: "Generating Purchase Order PDF for email..." });

    try {
      const pdfBlob = await generatePDFBlob();
      if (!pdfBlob) throw new Error("Could not generate Purchase Order PDF");

      const base64data = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.readAsDataURL(pdfBlob);
        reader.onloadend = () => {
          resolve((reader.result as string).split(",")[1]);
        };
      });

      const subject = `Purchase Order #${po.po_number} from ${org.name || "Aassay Biz"}`;
      const details: Array<{ label: string; value: string; isHighlight?: boolean }> = [
        { label: "PO Number", value: po.po_number },
        { label: "Order Date", value: po.order_date || po.date || new Date().toISOString().split("T")[0] },
      ];
      if (po.delivery_date) {
        details.push({ label: "Expected Delivery Date", value: po.delivery_date, isHighlight: true });
      }

      const html = buildBrandedEmailHtml({
        logoUrl: org.logo_url || "https://aassaybiz.com/logo.png",
        companyName: org.name || "Aassay Biz",
        companyEmail: org.email || "support@aassaybiz.com",
        badgeText: "OFFICIAL PURCHASE ORDER",
        title: `Purchase Order #${po.po_number}`,
        subtitle: `Issued by ${org.name || "Aassay Biz"}`,
        recipientName: po.vendors.name || "Vendor Partner",
        introText: `Please find attached our official Purchase Order from <strong>${org.name || "Aassay Biz"}</strong>:`,
        amountLabel: "Total Order Amount",
        amountValue: fmt(Number(po.total)),
        details,
        attachmentNote: `Purchase Order PDF (${po.po_number}.pdf) is attached to this email. Please review and confirm acceptance and fulfillment schedule.`,
      });

      const { data, error } = await supabase.functions.invoke("send-custom-email", {
        body: {
          to: recipientEmail,
          subject,
          html,
          orgId: org.id,
          attachments: [
            {
              filename: `${po.po_number}.pdf`,
              content: base64data,
              content_type: "application/pdf",
            },
          ],
        },
      });

      if (error || data?.error) throw new Error(error?.message || data?.error || "Failed to dispatch email");

      toast({
        title: "Email Sent Successfully! ✉️",
        description: `Purchase Order PDF was successfully emailed to ${recipientEmail}.`,
      });
    } catch (err: any) {
      console.error("Error emailing PO:", err);
      
      // If it's the specific Edge Function timeout error, it means the request timed out on the client,
      // but the backend is still processing it and will likely send it successfully.
      if (err.message?.includes("Failed to send a request to the Edge Function")) {
        toast({
          title: "Email Queued ✉️",
          description: `Purchase Order is being processed and will be delivered to ${recipientEmail} shortly.`,
        });
        return;
      }

      toast({
        title: "Failed to send email",
        description: err.message || "An error occurred while emailing PO.",
        variant: "destructive",
      });
    } finally {
      setIsSendingEmail(false);
    }
  };

  if (!po) return <div className="p-6 text-muted-foreground">Loading...</div>;

  const cur = po?.currency || (org as any)?.currency || "INR";
  const fmt = (n: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: cur }).format(n);

  return (
    <div className="space-y-4 max-w-5xl mx-auto print:p-0 print:m-0 print:max-w-none print:w-full print:bg-white print:space-y-0">
      <div className="flex items-center justify-between print:hidden">
        <div className="flex items-center gap-3">
          <Button size="icon" variant="ghost" onClick={() => navigate("/purchase-orders")}><ArrowLeft className="h-4 w-4" /></Button>
          <h1 className="text-2xl font-semibold">{po.po_number}</h1>
          <Badge variant="outline" className={statusColor[po.status] || ""}>{po.status}</Badge>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={handleSendEmail} disabled={isSendingEmail} className="text-blue-600 hover:text-blue-700">
            {isSendingEmail ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Mail className="h-4 w-4 mr-1" />}
            {isSendingEmail ? "Sending..." : "Email PO"}
            {!canSend && <Lock className="ml-1 h-3.5 w-3.5 text-amber-500" />}
          </Button>
          <Button variant="outline" disabled={!(useAppStore.getState().userRole === 'admin' || useAppStore.getState().userRole === 'owner' || useAppStore.getState().userPermissions.includes('whatsapp_access'))} onClick={async () => {
            if (!canSend) {
              toast({
                title: "Feature Locked 🔒",
                description: "Sending documents via WhatsApp is a premium feature. Please upgrade to Business Suite or Business Integration to send directly via WhatsApp.",
                variant: "destructive"
              });
              setShowUpgradeModal(true);
              return;
            }
            if (!org || !po || !po.vendors) return;
            
            const template = await getWhatsappTemplate(org.id, "purchase_order");
            const txt = compileWhatsappMessage(template, {
              client_name: po.vendors.name,
              document_no: po.po_number,
              total: fmt(Number(po.total)),
              due_date: po.delivery_date || "",
              subtotal: fmt(Number(po.subtotal)),
              tax: fmt(Number(po.tax_total)),
              discount: fmt(Number(po.discount_total)),
              tds: "0.00",
              adjustment: po.adjustment ? fmt(Number(po.adjustment)) : "0.00",
              items: lines.map(l => `- ${l.item_name || 'Item'} x${l.quantity}`).join('\n'),
              portal_link: "",
              org_name: org.name
            });

            await openWhatsappShare({
              phone: po.vendors.phone,
              message: txt,
              orgId: org.id
            });
          }}>
            <MessageCircle className="h-4 w-4 mr-1 text-emerald-600" /> WhatsApp
            {!canSend && <Lock className="ml-1 h-3.5 w-3.5 text-amber-500" />}
          </Button>
          <Button variant="outline" onClick={() => setDuplicateDialogOpen(true)}><Copy className="h-4 w-4 mr-1" /> Duplicate</Button>
          <Button variant="outline" disabled={downloadingPdf} onClick={async () => {
            setDownloadingPdf(true);
            try {
              const blob = await generatePDFBlob();
              if (blob) {
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = `${po.po_number || "purchase-order"}.pdf`;
                a.click();
                URL.revokeObjectURL(url);
              }
            } finally {
              setDownloadingPdf(false);
            }
          }}>
            {downloadingPdf ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Download className="h-4 w-4 mr-1" />}
            {downloadingPdf ? "Generating..." : "Download PDF"}
          </Button>
          <Button variant="outline" onClick={handlePrint}><Printer className="h-4 w-4 mr-1" />Print</Button>
          <Button variant="outline" onClick={() => navigate(`/purchase-orders/${id}/edit`)}><Pencil className="h-4 w-4 mr-1" />Edit</Button>
          <Button onClick={() => navigate(`/grns/new?po=${id}`)}><PackageCheck className="h-4 w-4 mr-1" />Receive (GRN)</Button>
        </div>
      </div>

      <div ref={invoiceRef} className="print:m-0 print:shadow-none print:border-none">
          {mappedPoForTemplate && (
            <div className={getDocumentPreviewClass(org?.template_style, org?.template_paper_size)}>
              <StyledInvoiceTemplate org={org} invoice={mappedPoForTemplate} lines={mappedLines} fmt={fmt} type="po" taxBreakdown={taxBreakdown} isInterstate={isInterstate} />
            </div>
          )}
      </div>

      {grns.length > 0 && (
        <div className="print:hidden mt-8">
          <h2 className="text-lg font-medium mb-3">Goods Receipt Notes</h2>
          <div className="bg-white border rounded-md shadow-sm">
            <table className="w-full text-sm text-left">
              <thead className="bg-muted/50 text-muted-foreground border-b">
                <tr>
                  <th className="px-4 py-2 font-medium">GRN #</th>
                  <th className="px-4 py-2 font-medium">Date</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {grns.map(g => (
                  <tr key={g.id} className="border-b last:border-0 cursor-pointer hover:bg-muted/50" onClick={() => navigate(`/grns/${g.id}`)}>
                    <td className="px-4 py-2 font-medium">{g.grn_number}</td>
                    <td className="px-4 py-2">{format(new Date(g.grn_date), "dd MMM yyyy")}</td>
                    <td className="px-4 py-2"><Badge variant="outline">{g.status}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Dialog open={duplicateDialogOpen} onOpenChange={setDuplicateDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Duplicate Purchase Order?</DialogTitle>
            <DialogDescription>
              This will create a new copy of this PO using today's date. You can review and edit it before saving.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDuplicateDialogOpen(false)}>Cancel</Button>
            <Button onClick={() => { setDuplicateDialogOpen(false); navigate(`/purchase-orders/new?duplicate=${id}`); }}>Create Duplicate</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <PlanSelectorModal
        isOpen={showUpgradeModal}
        onClose={() => setShowUpgradeModal(false)}
        orgId={org?.id}
      />
    </div>
  );
}

