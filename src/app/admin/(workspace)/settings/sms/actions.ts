"use server";

import { requireAdmin } from "@/lib/auth/admin";
import { getStore } from "@/config/store";
import { saveSmsPreferences } from "@/lib/messaging/preferences";
import { defaultSmsText, smsKinds, smsLabels, validSmsTemplate, type SmsKind } from "@/lib/messaging/policy";

export interface SmsState { revision: string; error?: string; saved?: boolean }

export async function saveSmsAction(_previous: SmsState, form: FormData): Promise<SmsState> {
  await requireAdmin();
  const store = getStore();
  const revision = String(form.get("revision") ?? "");
  const stale = { revision, error: "პარამეტრები შეიცვალა. განაახლეთ გვერდი და სცადეთ ხელახლა." };
  if (form.get("store") !== store.id || revision.length > 32) return stale;
  const templates: Partial<Record<SmsKind, string>> = {};
  const disabled: SmsKind[] = [];
  for (const kind of smsKinds) {
    if (form.get(`send.${kind}`) !== "on") disabled.push(kind);
    const value = form.get(`text.${kind}`);
    if (typeof value !== "string") return stale;
    const template = value.trim();
    if (template === defaultSmsText(kind, store.id)) continue;
    if (!template || template.length > 320 || !validSmsTemplate(kind, template)) {
      return { revision, error: `„${smsLabels[kind]}“ — გადაამოწმეთ ტექსტი და ფიგურულ ფრჩხილებში ჩასმული ველები.` };
    }
    templates[kind] = template;
  }
  try {
    const updated = await saveSmsPreferences({ enabled: form.get("enabled") === "on", disabled, templates }, revision);
    return updated ? { revision: updated, saved: true } : stale;
  } catch {
    return { revision, error: "პარამეტრები ვერ შეინახა. სცადეთ ხელახლა." };
  }
}
