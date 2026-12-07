import crypto from "node:crypto";
import { formatWhatsAppPhone, sendWhatsAppOtpTemplate } from "../_shared/whatsappOtp.ts";

const WEBHOOK_TOLERANCE_SECONDS = 300; // 5 minutes

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const hookError = (message: string, httpCode = 500) =>
  json(
    {
      error: {
        http_code: httpCode,
        message,
      },
    },
    httpCode,
  );

/**
 * Verifies a Supabase Auth Hook Standard Webhooks signature (v1,whsec_...).
 */
function verifyStandardWebhook(
  rawBody: string,
  headers: Headers,
  rawSecret: string,
): { valid: boolean; reason?: string } {
  const webhookId = headers.get("webhook-id")?.trim() ?? "";
  const webhookTimestamp = headers.get("webhook-timestamp")?.trim() ?? "";
  const webhookSignature = headers.get("webhook-signature")?.trim() ?? "";

  if (!webhookId || !webhookTimestamp || !webhookSignature) {
    return { valid: false, reason: "Missing Standard Webhooks signature headers" };
  }

  const tsNum = Number(webhookTimestamp);
  if (!Number.isFinite(tsNum)) {
    return { valid: false, reason: "Invalid webhook-timestamp header" };
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSeconds - tsNum) > WEBHOOK_TOLERANCE_SECONDS) {
    return { valid: false, reason: "Webhook timestamp outside tolerance window" };
  }

  // Supabase Auth Hook secrets arrive formatted as "v1,whsec_<base64>" or "whsec_<base64>"
  const base64Key = rawSecret
    .trim()
    .replace(/^v\d+,/, "")
    .replace(/^whsec_/, "");

  if (!base64Key) {
    return { valid: false, reason: "Empty signing key" };
  }

  const keyBinary = atob(base64Key);
  const keyBytes = new Uint8Array(keyBinary.length);
  for (let i = 0; i < keyBinary.length; i++) {
    keyBytes[i] = keyBinary.charCodeAt(i);
  }

  const signedContent = `${webhookId}.${webhookTimestamp}.${rawBody}`;
  const expectedDigest = crypto
    .createHmac("sha256", keyBytes)
    .update(signedContent)
    .digest("base64");

  const encoder = new TextEncoder();
  const expectedBytes = encoder.encode(expectedDigest);

  const candidates = webhookSignature.split(/\s+/).filter(Boolean);
  for (const candidate of candidates) {
    const [version, sigValue] = candidate.split(",", 2);
    if (version !== "v1" || !sigValue) continue;
    const candidateBytes = encoder.encode(sigValue);
    if (
      candidateBytes.length === expectedBytes.length &&
      crypto.timingSafeEqual(candidateBytes, expectedBytes)
    ) {
      return { valid: true };
    }
  }

  return { valid: false, reason: "Invalid webhook signature" };
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") {
    return hookError("Method not allowed", 405);
  }

  try {
    const rawHookSecret = (Deno.env.get("SEND_SMS_HOOK_SECRET") ?? "").replace(/['"\r\n\s]/g, "").trim();
    if (!rawHookSecret) {
      console.error("[send-whatsapp-otp] Missing SEND_SMS_HOOK_SECRET in Supabase Secrets");
      return hookError("Missing SEND_SMS_HOOK_SECRET configuration", 500);
    }

    const rawBody = await req.text();
    const sigCheck = verifyStandardWebhook(rawBody, req.headers, rawHookSecret);
    if (!sigCheck.valid) {
      console.warn("[send-whatsapp-otp] Webhook verification failed:", sigCheck.reason);
      return hookError(sigCheck.reason || "Unauthorized", 401);
    }

    let payload: {
      user?: { id?: string; phone?: string };
      sms?: { otp?: string };
    };
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return hookError("Invalid JSON payload", 400);
    }

    const to = formatWhatsAppPhone(payload?.user?.phone);
    const otp = String(payload?.sms?.otp ?? "").trim();

    if (!to || !otp) {
      return hookError("Missing recipient phone or OTP code in Auth Hook payload", 400);
    }

    const sendRes = await sendWhatsAppOtpTemplate(to, otp);
    if (!sendRes.ok) {
      return hookError(sendRes.error || "Failed to deliver WhatsApp OTP", sendRes.httpCode || 502);
    }

    return json({
      success: true,
      messageId: sendRes.messageId ?? null,
    });
  } catch (err) {
    console.error("[send-whatsapp-otp] Unexpected error:", err);
    return hookError(String((err as Error)?.message ?? err), 500);
  }
});
