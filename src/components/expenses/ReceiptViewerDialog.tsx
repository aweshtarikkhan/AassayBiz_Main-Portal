import React, { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  ZoomIn,
  ZoomOut,
  Eye,
} from 'lucide-react';
import {
  type ClaimReceiptItem,
  getReceiptFieldTheme,
} from '@/lib/expense-receipts';

interface ReceiptViewerDialogProps {
  open: boolean;
  onClose: () => void;
  receipts: ClaimReceiptItem[];
  activeIndex: number;
  onChangeIndex: (index: number) => void;
  claimNumber?: string | null;
  employeeName?: string | null;
}

export function ReceiptViewerDialog({
  open,
  onClose,
  receipts,
  activeIndex,
  onChangeIndex,
  claimNumber,
  employeeName,
}: ReceiptViewerDialogProps) {
  const [fullSize, setFullSize] = useState(false);

  const safeIdx = receipts.length > 0 ? Math.min(Math.max(0, activeIndex), receipts.length - 1) : 0;
  const active = receipts[safeIdx] || null;
  const theme = getReceiptFieldTheme(active?.fieldKey || 'legacy');

  useEffect(() => {
    setFullSize(false);
  }, [safeIdx, open]);

  useEffect(() => {
    if (!open || receipts.length <= 1) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        onChangeIndex((safeIdx + 1) % receipts.length);
      } else if (e.key === 'ArrowLeft') {
        onChangeIndex((safeIdx - 1 + receipts.length) % receipts.length);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, receipts.length, safeIdx, onChangeIndex]);

  const handleDownload = async () => {
    if (!active) return;
    try {
      const res = await fetch(active.url);
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = active.fileName || 'receipt';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
    } catch {
      window.open(active.url, '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <Dialog open={open && !!active} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-5xl w-[96vw] h-[92vh] p-0 overflow-hidden flex flex-col gap-0">
        {active && (
          <>
            <DialogHeader className="px-4 py-3 border-b bg-white shrink-0 pr-12">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="space-y-1 min-w-0">
                  <DialogTitle className="text-sm sm:text-base font-bold flex items-center gap-2 flex-wrap text-slate-900">
                    <Badge className={`${theme.badge} border font-bold text-[11px] hover:opacity-95`}>
                      {active.fieldLabel}
                    </Badge>
                    {active.totalInField > 1 && (
                      <Badge variant="outline" className="text-[11px] font-semibold">
                        File {active.fileIndex} of {active.totalInField} in this field
                      </Badge>
                    )}
                    {claimNumber && (
                      <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-slate-900 text-white">
                        #{claimNumber}
                      </span>
                    )}
                  </DialogTitle>
                  <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    {employeeName && <span className="font-semibold text-slate-800">{employeeName}</span>}
                    {employeeName && <span className="text-slate-300">•</span>}
                    <span className="font-medium text-indigo-700">{active.tripLabel}</span>
                    {active.amount > 0 && (
                      <>
                        <span className="text-slate-300">•</span>
                        <span className="font-bold text-slate-900">₹{active.amount.toLocaleString('en-IN')}</span>
                      </>
                    )}
                    {active.details && (
                      <>
                        <span className="text-slate-300">•</span>
                        <span className="text-slate-500 truncate max-w-xs">{active.details}</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                  {receipts.length > 1 && (
                    <span className="text-[11px] font-bold text-slate-600 bg-slate-100 px-2 py-1 rounded">
                      {safeIdx + 1} / {receipts.length}
                    </span>
                  )}
                  {!active.isPdf && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setFullSize((v) => !v)}
                      className="h-7 text-xs px-2 gap-1"
                    >
                      {fullSize ? <ZoomOut className="h-3.5 w-3.5" /> : <ZoomIn className="h-3.5 w-3.5" />}
                      {fullSize ? 'Fit Screen' : 'Full Size'}
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleDownload}
                    className="h-7 text-xs px-2 gap-1"
                  >
                    <Download className="h-3.5 w-3.5" /> Download
                  </Button>
                  <a
                    href={active.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 h-7 px-2 rounded-md border text-xs font-medium text-indigo-700 border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100"
                  >
                    Open <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>
            </DialogHeader>

            <div className="relative flex-1 min-h-0 overflow-auto bg-slate-100 flex items-start justify-center p-3 sm:p-5">
              {receipts.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() => onChangeIndex((safeIdx - 1 + receipts.length) % receipts.length)}
                    className="fixed sm:absolute left-2 sm:left-3 top-1/2 -translate-y-1/2 z-20 p-2 rounded-full bg-white/95 hover:bg-white shadow-md border border-slate-200 text-slate-700"
                    title="Previous Bill"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeIndex((safeIdx + 1) % receipts.length)}
                    className="fixed sm:absolute right-2 sm:right-3 top-1/2 -translate-y-1/2 z-20 p-2 rounded-full bg-white/95 hover:bg-white shadow-md border border-slate-200 text-slate-700"
                    title="Next Bill"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </button>
                </>
              )}

              {active.isPdf ? (
                <iframe
                  src={active.url}
                  title={active.fieldLabel}
                  className="w-full h-full min-h-[65vh] rounded-lg border bg-white shadow-sm"
                />
              ) : (
                <div className={fullSize ? 'p-1' : 'w-full h-full flex items-center justify-center'}>
                  <img
                    src={active.url}
                    alt={`${active.fieldLabel} - ${active.tripLabel}`}
                    className={
                      fullSize
                        ? 'max-w-none w-auto h-auto rounded-lg shadow-md bg-white'
                        : 'max-w-full max-h-full object-contain rounded-lg shadow-md bg-white'
                    }
                  />
                </div>
              )}
            </div>

            {receipts.length > 1 && (
              <div className="border-t bg-white px-3 py-2 shrink-0 overflow-x-auto">
                <div className="flex items-center gap-2 min-w-max">
                  {receipts.map((item, idx) => {
                    const isCurr = idx === safeIdx;
                    const t = getReceiptFieldTheme(item.fieldKey);
                    return (
                      <button
                        key={item.id || idx}
                        type="button"
                        onClick={() => onChangeIndex(idx)}
                        className={`flex items-center gap-2 p-1.5 pr-2.5 rounded-lg border text-left transition-all max-w-[200px] ${
                          isCurr
                            ? 'border-indigo-600 bg-indigo-50/70 ring-2 ring-indigo-200'
                            : 'border-slate-200 bg-slate-50/70 hover:bg-slate-100'
                        }`}
                      >
                        <div className="w-10 h-10 rounded border bg-white overflow-hidden shrink-0 flex items-center justify-center">
                          {item.isPdf ? (
                            <FileText className="h-5 w-5 text-rose-600" />
                          ) : (
                            <img src={item.url} alt="" className="w-full h-full object-contain" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <span className={`inline-block text-[9px] font-bold px-1.5 py-0.2 rounded border truncate max-w-[130px] ${t.badge}`}>
                            {item.shortLabel}
                            {item.totalInField > 1 ? ` (${item.fileIndex}/${item.totalInField})` : ''}
                          </span>
                          <span className="block text-[9px] text-slate-500 truncate mt-0.5">
                            {item.fieldKey === 'local' || item.fieldKey === 'manual' ? `Entry #${item.tripIndex + 1}` : `Trip #${item.tripIndex + 1}`}
                            {item.amount > 0 ? ` • ₹${item.amount.toLocaleString('en-IN')}` : ''}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

interface InlineReceiptStripProps {
  receipts: ClaimReceiptItem[];
  onOpenReceipt: (item: ClaimReceiptItem) => void;
  emptyLabel?: string;
}

export function InlineReceiptStrip({
  receipts,
  onOpenReceipt,
  emptyLabel,
}: InlineReceiptStripProps) {
  if (!receipts || receipts.length === 0) {
    if (!emptyLabel) return null;
    return <span className="text-[10px] text-slate-400 italic">{emptyLabel}</span>;
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 pt-2 border-t border-slate-100">
      {receipts.map((item, idx) => {
        const t = getReceiptFieldTheme(item.fieldKey);
        return (
          <div
            key={item.id || idx}
            className={`group rounded-lg border ${t.border} ${t.softBg} overflow-hidden flex flex-col`}
          >
            <button
              type="button"
              onClick={() => onOpenReceipt(item)}
              className="relative w-full h-36 bg-white flex items-center justify-center overflow-hidden p-1.5 hover:bg-slate-50 transition-colors"
              title={`Open full bill: ${item.fieldLabel}`}
            >
              {item.isPdf ? (
                <div className="flex flex-col items-center justify-center gap-1 text-rose-700">
                  <FileText className="h-10 w-10" />
                  <span className="text-[10px] font-bold">PDF Bill — Click to View</span>
                </div>
              ) : (
                <img
                  src={item.url}
                  alt={item.fieldLabel}
                  className="max-w-full max-h-full object-contain"
                />
              )}
              <span className="absolute bottom-1.5 right-1.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-900/80 text-white text-[10px] font-semibold">
                <Eye className="h-2.5 w-2.5" /> Full Bill
              </span>
            </button>
            <div className="px-2 py-1.5 flex items-center justify-between gap-1.5 bg-white/90 border-t border-slate-100">
              <div className="min-w-0">
                <span className="block text-[10px] font-bold text-slate-800 truncate">
                  {item.shortLabel}
                  {item.totalInField > 1 ? ` — Bill ${item.fileIndex} of ${item.totalInField}` : ''}
                </span>
                <span className="block text-[9px] text-slate-500 truncate">{item.fileName}</span>
              </div>
              <a
                href={item.url}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="p-1 rounded text-slate-500 hover:text-indigo-700 hover:bg-indigo-50 shrink-0"
                title="Open in new tab"
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        );
      })}
    </div>
  );
}
