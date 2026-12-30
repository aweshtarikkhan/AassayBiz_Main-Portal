import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { ArrowLeft, Send } from "lucide-react";
import { toast } from "sonner";

export default function CampaignDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [campaign, setCampaign] = useState<any>(null);
  const [recipients, setRecipients] = useState<any[]>([]);

  const load = async () => {
    const { data: c } = await supabase.from("campaigns").select("*, template:message_templates(*)").eq("id", id).single();
    const { data: r } = await supabase.from("campaign_recipients").select("*").eq("campaign_id", id).order("created_at");
    setCampaign(c); setRecipients(r || []);
  };
  useEffect(() => { load(); }, [id]);

  const sendNow = async () => {
    const t = toast.loading("Sending...");
    try {
      const { data, error } = await supabase.functions.invoke("send-campaign", { body: { campaign_id: id } });
      toast.dismiss(t);
      if (error) return toast.error(error.message || "Failed to send");
      if (data?.sent > 0) {
        toast.success(`Sent: ${data?.sent} message${data?.sent === 1 ? '' : 's'}${data?.failed ? `, Failed: ${data?.failed}` : ''}`);
      } else if (data?.failed > 0) {
        toast.error(`Sending failed for ${data?.failed} recipient${data?.failed === 1 ? '' : 's'}`);
      } else {
        toast.warning("No pending recipients found to send.");
      }
    } catch (e: any) {
      toast.dismiss(t);
      toast.error(e.message || "Failed to send");
    }
    load();
  };


  const pending = recipients.filter((r) => r.status === "pending").length;

  if (!campaign) return <div className="p-6">Loading...</div>;
  return (
    <div className="space-y-6">
      <Button variant="ghost" size="sm" onClick={() => navigate(-1)}><ArrowLeft className="h-4 w-4 mr-1" />Back</Button>
      <div className="flex justify-between items-start">
        <div>
          <h1 className="text-2xl font-bold">{campaign.name}</h1>
          <p className="text-sm text-muted-foreground">{campaign.channel} • {campaign.template?.name}</p>
        </div>
        {pending > 0 && <Button onClick={sendNow}><Send className="h-4 w-4 mr-2" />Send {pending} Pending</Button>}
      </div>

      <div className="grid grid-cols-4 gap-4">
        <Card><CardContent className="p-4"><div className="text-2xl font-bold">{campaign.total_count}</div><div className="text-xs text-muted-foreground">Total</div></CardContent></Card>
        <Card><CardContent className="p-4"><div className="text-2xl font-bold text-green-600">{campaign.sent_count}</div><div className="text-xs text-muted-foreground">Sent</div></CardContent></Card>
        <Card><CardContent className="p-4"><div className="text-2xl font-bold text-red-600">{campaign.failed_count}</div><div className="text-xs text-muted-foreground">Failed</div></CardContent></Card>
        <Card><CardContent className="p-4"><div className="text-2xl font-bold text-amber-600">{pending}</div><div className="text-xs text-muted-foreground">Pending</div></CardContent></Card>
      </div>

      <Card>
        <CardHeader><CardTitle>Message Preview</CardTitle></CardHeader>
        <CardContent>
          {campaign.channel === "email" && /<[a-z][\s\S]*>/i.test(campaign.template?.body || "") ? (
            <iframe
              title="Campaign Email Preview"
              sandbox="allow-same-origin"
              srcDoc={(campaign.template?.body || "").replace(/<!--AASSAY_TPL_META:[\s\S]*?-->/, "")}
              className="w-full h-[520px] border rounded bg-white"
            />
          ) : (() => {
            const rawBody = campaign.template?.body || "";
            const mediaMatch = rawBody.match(/<!--AASSAY_WA_MEDIA:([\s\S]*?)-->/);
            const trailingUrlMatch = !mediaMatch
              ? rawBody.match(/(https?:\/\/[^\s]+\/portal-ads\/[^\s]+\.(?:png|jpe?g|webp|gif))$/i)
              : null;
            const mediaUrl = (mediaMatch?.[1] || trailingUrlMatch?.[1] || "").trim();
            const cleanText = rawBody
              .replace(/<!--AASSAY_WA_MEDIA:[\s\S]*?-->/g, "")
              .replace(trailingUrlMatch?.[1] || "", "")
              .trim();
            if (mediaUrl) {
              return (
                <div className="bg-[#efeae2] p-4 rounded-lg">
                  <div className="bg-white rounded-lg overflow-hidden shadow-sm max-w-sm">
                    <img src={mediaUrl} alt="Campaign Poster" className="w-full h-auto block object-cover" />
                    {cleanText && (
                      <div className="p-3 text-sm whitespace-pre-wrap leading-relaxed text-slate-800">{cleanText}</div>
                    )}
                  </div>
                </div>
              );
            }
            return <pre className="text-sm whitespace-pre-wrap bg-muted p-3 rounded">{cleanText || rawBody}</pre>;
          })()}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Recipients</CardTitle></CardHeader>
        <CardContent>
          <Table>
            <TableHeader><TableRow>
              <TableHead>Name</TableHead><TableHead>To</TableHead><TableHead>Status</TableHead><TableHead>Error</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {recipients.map((r) => (
                <TableRow key={r.id}>
                  <TableCell>{r.name}</TableCell>
                  <TableCell className="text-xs">{r.to_address}</TableCell>
                  <TableCell><Badge variant={r.status === "sent" ? "default" : r.status === "failed" ? "destructive" : "outline"}>{r.status}</Badge></TableCell>
                  <TableCell className="text-xs text-red-600">{r.error || ""}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

