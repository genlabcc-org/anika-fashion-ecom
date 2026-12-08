const DEFAULT_API_VERSION = "v27.0";
const DEFAULT_TEMPLATE_NAME = "anika_login_otp";
const DEFAULT_TEMPLATE_LANG = "en";

/**
 * Formats a customer phone number into Meta Cloud API digits-only format (no '+').
 * Defaults 10-digit Indian mobile numbers to the '91' country code.
 */
export function formatWhatsAppPhone(phone?: string | null): string | null {
  if (!phone) return null;
  let digits = String(phone).replace(/\D/g, "");
  if (!digits) return null;
  if (digits.length === 10) digits = `91${digits}`;
  else if (digits.length === 11 && digits.startsWith("0")) digits = `91${digits.slice(1)}`;
  if (digits.length < 10) return null;
  return digits;
}

function buildAuthTemplateComponents(otp: string, includeCopyCodeButton: boolean) {
  const components: Record<string, unknown>[] = [
    {
      type: "body",
      parameters: [{ type: "text", text: otp }],
    },
  ];

  if (includeCopyCodeButton) {
    components.push({
      type: "button",
      sub_type: "url",
      index: "0",
      parameters: [{ type: "text", text: otp }],
    });
  }

  return components;
}

function isButtonParamMismatch(metaErr: any): boolean {
  const code = Number(metaErr?.code);
  const msg = String(metaErr?.message || metaErr?.error_data?.details || "").toLowerCase();
  return (
    [131008, 131009, 132000, 132012, 132018].includes(code) ||
    msg.includes("button") ||
    msg.includes("parameter")
  );
}

export async function sendWhatsAppOtpTemplate(toDigits: string, otp: string): Promise<{
  ok: boolean;
  messageId?: string | null;
  error?: string;
  httpCode?: number;
}> {
  const apiVersion = (Deno.env.get("WHATSAPP_API_VERSION") ?? DEFAULT_API_VERSION).replace(/['"\s]/g, "").trim();
  const phoneNumberId = (Deno.env.get("WHATSAPP_PHONE_NUMBER_ID") ?? "").replace(/['"\s]/g, "").trim();
  const accessToken = (Deno.env.get("WHATSAPP_ACCESS_TOKEN") ?? "")
    .replace(/['"\r\n\s]/g, "")
    .trim()
    .replace(/^Bearer/i, "")
    .trim();
  const templateName = (Deno.env.get("WHATSAPP_OTP_TEMPLATE_NAME") ?? DEFAULT_TEMPLATE_NAME)
    .replace(/['"\s]/g, "")
    .trim();
  const primaryLang = (Deno.env.get("WHATSAPP_OTP_TEMPLATE_LANG") ?? DEFAULT_TEMPLATE_LANG)
    .replace(/['"\s]/g, "")
    .trim();

  if (!phoneNumberId || !accessToken) {
    return {
      ok: false,
      httpCode: 500,
      error: "WhatsApp credentials not configured on server",
    };
  }

  const sendTemplate = async (lang: string, includeCopyCodeButton: boolean) => {
    const resp = await fetch(`https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: toDigits,
        type: "template",
        template: {
          name: templateName,
          language: { code: lang },
          components: buildAuthTemplateComponents(otp, includeCopyCodeButton),
        },
      }),
    });
    return { ok: resp.ok, status: resp.status, data: await resp.json() };
  };

  const sendWithButtonFallback = async (lang: string) => {
    let res = await sendTemplate(lang, true);
    if (!res.ok && isButtonParamMismatch(res.data?.error)) {
      console.warn("[whatsappOtp] Retrying without copy-code button component...");
      res = await sendTemplate(lang, false);
    }
    return res;
  };

  let metaResult = await sendWithButtonFallback(primaryLang);

  // Automatically fall back across English locale variants on Meta #132001 language mismatch
  if (!metaResult.ok && metaResult.data?.error?.code === 132001) {
    const candidates = [primaryLang, "en", "en_US", "en_GB"].filter(
      (lang, i, arr) => lang && arr.indexOf(lang) === i && lang !== primaryLang,
    );
    for (const altLang of candidates) {
      console.warn(`[whatsappOtp] Template ${templateName} missing for ${primaryLang}, retrying ${altLang}...`);
      const altRes = await sendWithButtonFallback(altLang);
      if (altRes.ok) {
        metaResult = altRes;
        break;
      }
    }
  }

  if (!metaResult.ok) {
    const metaErr = metaResult.data?.error;
    const errMsg = metaErr?.error_user_msg || metaErr?.message || "Failed to deliver WhatsApp OTP";
    console.error("[whatsappOtp] Meta API error:", JSON.stringify(metaResult.data));
    return { ok: false, httpCode: 502, error: errMsg };
  }

  return {
    ok: true,
    messageId: metaResult.data?.messages?.[0]?.id ?? null,
  };
}
