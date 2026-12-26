import { supabase } from "@/integrations/supabase/client";

export interface NormalizedBankFields {
  bankName: string;
  bankAccountName: string;
  bankAccountNumber: string;
  bankIfsc: string;
  bankBranch: string;
  bankUpiId: string;
}

export function parseBankNotes(notes: any): { branch?: string; account_holder_name?: string } {
  if (!notes) return {};
  if (typeof notes === "object") return notes;
  try {
    const parsed = JSON.parse(String(notes));
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function pickDefaultBankAccount(accounts: any[] | null | undefined, org: any): any | null {
  const list = accounts || [];
  if (list.length === 0) return null;
  const prefs = org?.invoice_preferences || {};
  const defaultId = prefs?.default_bank_account_id;
  if (defaultId) {
    const byId = list.find((a) => a.id === defaultId);
    if (byId) return byId;
  }
  if (org?.bank_account_number) {
    const byNum = list.find((a) => a.account_number && a.account_number === org.bank_account_number);
    if (byNum) return byNum;
  }
  const nonCash = list.filter((a) => String(a.account_type || "").toLowerCase() !== "cash");
  if (nonCash.length > 0) return nonCash[0];
  return list[0];
}

export function mapBankAccountToFields(acc: any, fallbackOrgName = ""): NormalizedBankFields {
  const notesData = parseBankNotes(acc?.notes);
  return {
    bankName: String(acc?.bank_name || "").trim(),
    bankAccountName: String(notesData.account_holder_name || acc?.name || fallbackOrgName || "").trim(),
    bankAccountNumber: String(acc?.account_number || "").trim(),
    bankIfsc: String(acc?.ifsc || "").trim(),
    bankBranch: String(notesData.branch || "").trim(),
    // Never fall back to org.upi_id here so a bank without UPI doesn't inherit another bank's UPI ID.
    bankUpiId: String(acc?.upi_id || "").trim(),
  };
}

export async function persistDefaultBankAccount(
  org: any,
  setOrganization: (next: any) => void,
  account: any | null,
  options?: { enableDisplay?: boolean }
): Promise<{ orgUpdate: any; fields: NormalizedBankFields } | null> {
  if (!org?.id) return null;
  const currentPrefs = (org as any)?.invoice_preferences || {};
  const updatedPrefs = {
    ...currentPrefs,
    default_bank_account_id: account ? account.id : "",
    ...(options?.enableDisplay
      ? { show_bank_details: true, pdf_show_bank_details: true }
      : {}),
  };
  const fields: NormalizedBankFields = account
    ? mapBankAccountToFields(account, org?.name || "")
    : { bankName: "", bankAccountName: "", bankAccountNumber: "", bankIfsc: "", bankBranch: "", bankUpiId: "" };

  const orgUpdate: any = {
    invoice_preferences: updatedPrefs,
    bank_name: fields.bankName || null,
    bank_account_name: fields.bankAccountName || null,
    bank_account_number: fields.bankAccountNumber || null,
    bank_ifsc: fields.bankIfsc || null,
    bank_branch: fields.bankBranch || null,
    upi_id: fields.bankUpiId || null,
    bank_details_enabled: !account
      ? false
      : options?.enableDisplay
      ? true
      : org?.bank_details_enabled !== false,
  };

  const { error } = await supabase.from("organizations").update(orgUpdate).eq("id", org.id);
  if (error) throw error;

  setOrganization({
    ...org,
    ...orgUpdate,
  });

  return { orgUpdate, fields };
}

export async function persistBankTogglePrefs(
  org: any,
  setOrganization: (next: any) => void,
  patch: Partial<{ show_bank_details: boolean; pdf_show_bank_details: boolean }>
): Promise<void> {
  if (!org?.id) return;
  const currentPrefs = (org as any)?.invoice_preferences || {};
  const nextPrefs = {
    ...currentPrefs,
    ...patch,
  };
  const orgUpdate: any = {
    invoice_preferences: nextPrefs,
  };
  if (patch.pdf_show_bank_details !== undefined) {
    orgUpdate.bank_details_enabled = patch.pdf_show_bank_details;
  } else if (patch.show_bank_details !== undefined) {
    orgUpdate.bank_details_enabled = patch.show_bank_details;
  }
  setOrganization({
    ...org,
    ...orgUpdate,
  });
  await supabase.from("organizations").update(orgUpdate).eq("id", org.id);
}
