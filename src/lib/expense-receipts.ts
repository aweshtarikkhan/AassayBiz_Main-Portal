export type ReceiptFieldKey =
  | 'travel'
  | 'hotel'
  | 'food'
  | 'other'
  | 'custom'
  | 'local'
  | 'manual'
  | 'legacy';

export interface ClaimReceiptItem {
  id: string;
  url: string;
  fieldKey: ReceiptFieldKey;
  fieldLabel: string;
  shortLabel: string;
  tripIndex: number;
  tripLabel: string;
  amount: number;
  details: string;
  fileIndex: number;
  totalInField: number;
  fileName: string;
  isPdf: boolean;
}

export function isPdfReceiptUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const clean = url.split('?')[0].split('#')[0].toLowerCase();
  return clean.endsWith('.pdf');
}

export function getReceiptDisplayName(url: string | null | undefined, fallback = 'Receipt'): string {
  if (!url) return fallback;
  try {
    const clean = url.split('?')[0].split('#')[0];
    const parts = clean.split('/');
    const raw = decodeURIComponent(parts[parts.length - 1] || '');
    return raw || fallback;
  } catch {
    return fallback;
  }
}

export function extractReceiptUrls(item: any, legacyFallbackUrl?: string | null): string[] {
  const out: string[] = [];
  const pushUnique = (u: any) => {
    const s = typeof u === 'string' ? u.trim() : '';
    if (s && !out.includes(s)) out.push(s);
  };
  if (item) {
    if (Array.isArray(item.receipt_urls)) {
      item.receipt_urls.forEach(pushUnique);
    }
    pushUnique(item.receipt_url);
  }
  if (out.length === 0 && legacyFallbackUrl) {
    pushUnique(legacyFallbackUrl);
  }
  return out;
}

export function getReceiptFieldTheme(fieldKey: ReceiptFieldKey): {
  badge: string;
  border: string;
  softBg: string;
  text: string;
} {
  switch (fieldKey) {
    case 'travel':
      return {
        badge: 'bg-blue-100 text-blue-800 border-blue-200',
        border: 'border-blue-200',
        softBg: 'bg-blue-50/70',
        text: 'text-blue-700',
      };
    case 'hotel':
      return {
        badge: 'bg-purple-100 text-purple-800 border-purple-200',
        border: 'border-purple-200',
        softBg: 'bg-purple-50/70',
        text: 'text-purple-700',
      };
    case 'food':
      return {
        badge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
        border: 'border-emerald-200',
        softBg: 'bg-emerald-50/70',
        text: 'text-emerald-700',
      };
    case 'other':
      return {
        badge: 'bg-cyan-100 text-cyan-800 border-cyan-200',
        border: 'border-cyan-200',
        softBg: 'bg-cyan-50/70',
        text: 'text-cyan-700',
      };
    case 'custom':
      return {
        badge: 'bg-orange-100 text-orange-800 border-orange-200',
        border: 'border-orange-200',
        softBg: 'bg-orange-50/70',
        text: 'text-orange-700',
      };
    case 'local':
      return {
        badge: 'bg-amber-100 text-amber-800 border-amber-200',
        border: 'border-amber-200',
        softBg: 'bg-amber-50/70',
        text: 'text-amber-700',
      };
    case 'manual':
      return {
        badge: 'bg-teal-100 text-teal-800 border-teal-200',
        border: 'border-teal-200',
        softBg: 'bg-teal-50/70',
        text: 'text-teal-700',
      };
    default:
      return {
        badge: 'bg-slate-100 text-slate-700 border-slate-200',
        border: 'border-slate-200',
        softBg: 'bg-slate-50',
        text: 'text-slate-700',
      };
  }
}

export function slugifyReceiptPrefix(name: string): string {
  return (name || 'item')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24) || 'item';
}

export function collectOutstationTripReceipts(trip: any, tripIdx: number): ClaimReceiptItem[] {
  const details = trip?.outstation_details || {};
  const items = details.items || {};
  const from = details.trip_from || trip?.travel_from || 'Origin';
  const to = details.trip_to || trip?.travel_to || 'Destination';
  const tripLabel = `Trip #${tripIdx + 1}: ${from} → ${to}`;
  const results: ClaimReceiptItem[] = [];
  const seenKeyUrl = new Set<string>();
  const seenAnyUrl = new Set<string>();

  const pushGroup = (
    fieldKey: ReceiptFieldKey,
    fieldLabel: string,
    shortLabel: string,
    amount: number,
    metaDetails: string,
    urls: string[]
  ) => {
    const clean = urls.filter(Boolean);
    clean.forEach((url, idx) => {
      const k = `${fieldKey}:${fieldLabel}:${url}`;
      if (seenKeyUrl.has(k)) return;
      seenKeyUrl.add(k);
      seenAnyUrl.add(url);
      results.push({
        id: `t${tripIdx}_${fieldKey}_${idx}_${slugifyReceiptPrefix(fieldLabel)}`,
        url,
        fieldKey,
        fieldLabel,
        shortLabel,
        tripIndex: tripIdx,
        tripLabel,
        amount: Number(amount || 0),
        details: metaDetails,
        fileIndex: idx + 1,
        totalInField: clean.length,
        fileName: getReceiptDisplayName(url, shortLabel),
        isPdf: isPdfReceiptUrl(url),
      });
    });
  };

  pushGroup(
    'travel',
    '1. Travel Fare / Tickets',
    'Travel Ticket',
    Number(items?.travel?.amount || 0),
    [items?.travel?.mode || 'Travel', items?.travel?.booking_ref ? `Ref: ${items.travel.booking_ref}` : '']
      .filter(Boolean)
      .join(' • '),
    extractReceiptUrls(items?.travel)
  );

  pushGroup(
    'hotel',
    '2. Hotel / Lodging',
    'Hotel Bill',
    Number(items?.hotel?.amount || 0),
    [items?.hotel?.hotel_name || 'Hotel Stay', items?.hotel?.nights ? `${items.hotel.nights} Nights` : '']
      .filter(Boolean)
      .join(' • '),
    extractReceiptUrls(items?.hotel)
  );

  pushGroup(
    'food',
    '3. Food / Meals',
    'Food Bill',
    Number(items?.food?.amount || 0),
    items?.food?.description || 'Tour meals',
    extractReceiptUrls(items?.food)
  );

  pushGroup(
    'other',
    '4. Other (Laundry & Miscellaneous)',
    'Other Bill',
    Number(items?.other?.amount || 0),
    items?.other?.description || 'Incidentals, laundry, transit',
    extractReceiptUrls(items?.other)
  );

  if (Array.isArray(items?.custom_items)) {
    items.custom_items.forEach((cItem: any, cIdx: number) => {
      const name = (cItem?.name || `Custom Option #${cIdx + 1}`).trim();
      pushGroup(
        'custom',
        `Custom: ${name}`,
        name,
        Number(cItem?.amount || 0),
        cItem?.description || 'Custom outstation expense',
        extractReceiptUrls(cItem)
      );
    });
  }

  // Fallback for any legacy URL stored in outstation_details.receipts not matched in items.*
  if (Array.isArray(details?.receipts)) {
    details.receipts.forEach((r: any, rIdx: number) => {
      const url = typeof r?.url === 'string' ? r.url.trim() : '';
      if (!url || seenAnyUrl.has(url)) return;
      const rawType = String(r?.type || 'legacy').toLowerCase();
      const fk: ReceiptFieldKey =
        rawType === 'travel' || rawType === 'hotel' || rawType === 'food' || rawType === 'other' || rawType === 'custom'
          ? rawType
          : 'legacy';
      const lbl = r?.label || 'Attached Bill';
      pushGroup(fk, lbl, lbl, 0, 'Attached to trip', [url]);
      void rIdx;
    });
  }

  if (results.length === 0 && trip?.receipt_url) {
    pushGroup('legacy', 'Trip Receipt', 'Trip Receipt', Number(trip?.amount || 0), '', [trip.receipt_url]);
  }

  return results;
}

export function collectClaimReceipts(exp: any, normalizedEntries: any[]): ClaimReceiptItem[] {
  if (!exp) return [];
  const results: ClaimReceiptItem[] = [];

  if (exp.expense_type === 'outstation') {
    normalizedEntries.forEach((trip, idx) => {
      results.push(...collectOutstationTripReceipts(trip, idx));
    });
    const seen = new Set(results.map((r) => r.url));
    if (Array.isArray(exp.outstation_details?.receipts)) {
      exp.outstation_details.receipts.forEach((r: any, idx: number) => {
        const url = typeof r?.url === 'string' ? r.url.trim() : '';
        if (url && !seen.has(url)) {
          seen.add(url);
          const lbl = r?.label || 'Attached Bill';
          results.push({
            id: `top_${idx}`,
            url,
            fieldKey: 'legacy',
            fieldLabel: lbl,
            shortLabel: lbl,
            tripIndex: 0,
            tripLabel: 'Outstation Claim',
            amount: 0,
            details: '',
            fileIndex: 1,
            totalInField: 1,
            fileName: getReceiptDisplayName(url, lbl),
            isPdf: isPdfReceiptUrl(url),
          });
        }
      });
    }
    if (exp.receipt_url && !seen.has(exp.receipt_url)) {
      results.push({
        id: `top_legacy`,
        url: exp.receipt_url,
        fieldKey: 'legacy',
        fieldLabel: 'Claim Receipt',
        shortLabel: 'Claim Receipt',
        tripIndex: 0,
        tripLabel: 'Outstation Claim',
        amount: Number(exp.amount || 0),
        details: '',
        fileIndex: 1,
        totalInField: 1,
        fileName: getReceiptDisplayName(exp.receipt_url, 'Claim Receipt'),
        isPdf: isPdfReceiptUrl(exp.receipt_url),
      });
    }
    return results;
  }

  const isLocal = exp.expense_type === 'travel_km';
  normalizedEntries.forEach((entry, idx) => {
    const urls = extractReceiptUrls(entry, normalizedEntries.length === 1 ? exp.receipt_url : null);
    const title = isLocal
      ? `Entry #${idx + 1}: ${entry.travel_from || 'Start'} → ${entry.travel_to || 'End'}`
      : `Entry #${idx + 1}: ${entry.title || entry.category_name || exp.category_name || 'Expense'}`;
    urls.forEach((url, fIdx) => {
      results.push({
        id: `e${idx}_${fIdx}`,
        url,
        fieldKey: isLocal ? 'local' : 'manual',
        fieldLabel: title,
        shortLabel: isLocal ? `Entry #${idx + 1} Bill` : (entry.title || `Entry #${idx + 1}`),
        tripIndex: idx,
        tripLabel: entry.expense_date ? `${entry.expense_date}` : `Entry #${idx + 1}`,
        amount: Number(entry.amount || 0),
        details: entry.description || '',
        fileIndex: fIdx + 1,
        totalInField: urls.length,
        fileName: getReceiptDisplayName(url, title),
        isPdf: isPdfReceiptUrl(url),
      });
    });
  });

  return results;
}
