import "server-only";
import { z } from "zod";
import type { SendResult } from "./sms";

export interface EmailMessage { to: string; subject: string; text: string; html?: string | null }
export interface EmailSender {
  id: string;
  send(msg: EmailMessage): Promise<SendResult>;
}

// The console transport intentionally never writes a customer address, token or order number.
const consoleEmail: EmailSender = {
  id: "console",
  async send() { return { ok: true, provider: "console", ref: null }; },
};

/** Apply the first activation time to queued mail, including retries left by an earlier deployment. */
export function emailEligible(createdAt: Date) {
  const since = process.env.EMAIL_NOT_BEFORE;
  if (!since) return true;
  const cutoff = Date.parse(since);
  return Number.isFinite(cutoff) && createdAt.getTime() >= cutoff;
}

const mailbox = z.email();
const safeErrors = new Set(["EAUTH", "ETLS", "ETIMEDOUT", "ENOTFOUND", "ECONNECTION", "EDNS", "ESOCKET", "EENVELOPE", "EMESSAGE"]);

/** SMTP response bodies may quote private addresses and full transport configuration. */
export function smtpFailure(error: unknown): SendResult {
  const e = error as { code?: unknown; responseCode?: unknown };
  const code = typeof e?.code === "string" && safeErrors.has(e.code) ? e.code : "SMTP";
  const status = typeof e?.responseCode === "number" && Number.isInteger(e.responseCode)
    && e.responseCode >= 400 && e.responseCode < 600 ? e.responseCode : null;
  return { ok: false, provider: "smtp", error: status ? code + " " + status : code,
    retryable: status ? status < 500 : code !== "EAUTH" && code !== "ETLS" };
}

let transporter: import("nodemailer").Transporter | null = null;
function smtp(): EmailSender {
  return {
    id: "smtp",
    async send(msg) {
      // Nodemailer interprets comma-separated strings as address lists. Always deliver privately to one mailbox.
      if (!mailbox.safeParse(msg.to).success || /[\r\n]/.test(msg.subject)) {
        return { ok: false, provider: "smtp", error: "Invalid mail header", retryable: false };
      }
      try {
        if (!transporter) {
          const nodemailer = await import("nodemailer");
          const port = Number(process.env.SMTP_PORT ?? 465);
          const host = process.env.SMTP_HOST ?? "smtp.purelymail.com";
          const loopback = ["localhost", "127.0.0.1", "::1"].includes(host);
          transporter = nodemailer.createTransport({
            host, port, secure: port === 465, requireTLS: port !== 465 && !loopback,
            auth: { user: process.env.SMTP_USER!, pass: process.env.SMTP_PASS! },
            disableFileAccess: true, disableUrlAccess: true,
            connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 30000,
          });
        }
        const info = await transporter.sendMail({
          from: process.env.EMAIL_FROM ?? process.env.SMTP_USER, replyTo: process.env.EMAIL_REPLY_TO || undefined,
          to: { name: "", address: msg.to }, subject: msg.subject, text: msg.text, html: msg.html ?? undefined,
        });
        return { ok: true, provider: "smtp", ref: info.messageId ?? null };
      } catch (e) {
        return smtpFailure(e);
      }
    },
  };
}

/** Keep the original auto-detection on installations without an explicit transport. */
export function getEmailSender(): EmailSender | null {
  const kind = process.env.EMAIL_TRANSPORT;
  if (kind === "console") return consoleEmail;
  if (kind && kind !== "smtp") return null;
  if (process.env.SMTP_USER && process.env.SMTP_PASS) return smtp();
  if (kind === "smtp") return null;
  return process.env.NODE_ENV === "production" ? null : consoleEmail;
}
