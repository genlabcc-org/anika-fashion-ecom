import { createClient } from "npm:@supabase/supabase-js@2.108.1";
import { handleCorsPreflight, corsHeaders } from "../_shared/cors.ts";
import { formatWhatsAppPhone, sendWhatsAppOtpTemplate } from "../_shared/whatsappOtp.ts";

const COOLDOWN_SECONDS = 30;
const WINDOW_MINUTES = 10;
const MAX_ATTEMPTS_PER_WINDOW = 6;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

function maskEmail(email: string): string {
  const clean = String(email || "").trim();
  const [local = "", domain = ""] = clean.split("@");
  if (!local || !domain) return "";
  const visibleLocal = local.length <= 2 ? local[0] || "*" : local.slice(0, 2);
  const dotIdx = domain.lastIndexOf(".");
  const host = dotIdx > 0 ? domain.slice(0, dotIdx) : domain;
  const tld = dotIdx > 0 ? domain.slice(dotIdx) : "";
  const visibleHost = host.length <= 2 ? host[0] || "*" : host.slice(0, 2);
  return `${visibleLocal}***@${visibleHost}***${tld}`;
}

Deno.serve(async (req: Request) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  if (req.method !== "POST") {
    return json({ success: false, error: "Method not allowed" }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;

    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || "").trim();
    const waDigits = formatWhatsAppPhone(body?.phone);

    if (!waDigits) {
      return json({ success: false, error: "Please enter a valid 10-digit WhatsApp number." }, 200);
    }

    const edgeAuthOpts = {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    };
    const admin = createClient(supabaseUrl, serviceKey, edgeAuthOpts);

    // Resolve matching auth user by auth.users.phone OR existing email account's profile/metadata phone
    const { data: targetRows, error: resolveErr } = await admin.rpc(
      "resolve_whatsapp_login_target",
      { phone_to_check: waDigits },
    );

    if (resolveErr) {
      console.error("[whatsapp-link-auth] resolve_whatsapp_login_target error:", resolveErr);
      return json({ success: false, error: "Could not check account status. Please try again." }, 200);
    }

    const target = Array.isArray(targetRows) ? targetRows[0] : targetRows;
    const matchStatus = target?.match_status || "not_found";

    if (action === "prepare" || action === "send_link_otp") {
      // Action 'prepare': if auth.users.phone already exists, let client call native signInWithOtp({ phone }).
      // If an unlinked email+profile account exists, generate OTP and deliver via WhatsApp.
      if (action === "prepare") {
        if (matchStatus === "phone_exists") {
          return json({ success: true, status: "phone_exists" });
        }
        if (matchStatus !== "email_profile_match" || !target?.email) {
          return json({ success: true, status: "not_found" });
        }
      }

      if (matchStatus !== "email_profile_match" || !target?.email) {
        return json({
          success: false,
          error: "No unlinked email account found for this WhatsApp number.",
        }, 200);
      }

      // Enforce per-phone OTP rate limits
      const now = Date.now();
      const { data: rateRow } = await admin
        .from("whatsapp_otp_rate_limits")
        .select("*")
        .eq("phone", waDigits)
        .maybeSingle();

      if (rateRow) {
        const lastSentMs = new Date(rateRow.last_sent_at).getTime();
        const elapsedSec = Math.floor((now - lastSentMs) / 1000);
        if (elapsedSec < COOLDOWN_SECONDS) {
          return json({
            success: false,
            error: `Please wait ${COOLDOWN_SECONDS - elapsedSec}s before requesting another OTP.`,
          }, 200);
        }

        const windowStartMs = new Date(rateRow.window_started_at).getTime();
        const withinWindow = (now - windowStartMs) < WINDOW_MINUTES * 60 * 1000;
        if (withinWindow && Number(rateRow.attempt_count || 0) >= MAX_ATTEMPTS_PER_WINDOW) {
          return json({
            success: false,
            error: "Too many OTP requests. Please wait a few minutes and try again.",
          }, 200);
        }

        await admin.from("whatsapp_otp_rate_limits").upsert({
          phone: waDigits,
          last_sent_at: new Date(now).toISOString(),
          window_started_at: withinWindow ? rateRow.window_started_at : new Date(now).toISOString(),
          attempt_count: withinWindow ? Number(rateRow.attempt_count || 0) + 1 : 1,
        });
      } else {
        await admin.from("whatsapp_otp_rate_limits").upsert({
          phone: waDigits,
          last_sent_at: new Date(now).toISOString(),
          window_started_at: new Date(now).toISOString(),
          attempt_count: 1,
        });
      }

      const { data: linkData, error: linkErr } = await admin.auth.admin.generateLink({
        type: "magiclink",
        email: target.email,
      });

      const otp = String(linkData?.properties?.email_otp || "").trim();
      if (linkErr || !otp) {
        console.error("[whatsapp-link-auth] generateLink error:", linkErr);
        return json({
          success: false,
          error: linkErr?.message || "Failed to generate verification code.",
        }, 200);
      }

      const waRes = await sendWhatsAppOtpTemplate(waDigits, otp);
      if (!waRes.ok) {
        return json({
          success: false,
          error: waRes.error || "Failed to send WhatsApp verification code.",
        }, 200);
      }

      return json({
        success: true,
        status: "link_otp_sent",
        maskedEmail: maskEmail(target.email),
      });
    }

    if (action === "verify_link_otp") {
      const token = String(body?.token || "").trim();
      if (!token) {
        return json({ success: false, error: "Please enter the 6-digit OTP code." }, 200);
      }

      if (matchStatus !== "email_profile_match" || !target?.email || !target?.user_id) {
        return json({ success: false, error: "Matching account not found. Please request a new OTP." }, 200);
      }

      // Use a clean stateless anon client to verify the generated OTP against GoTrue and mint user session
      const anonClient = createClient(supabaseUrl, anonKey, edgeAuthOpts);
      const { data: verifyData, error: verifyErr } = await anonClient.auth.verifyOtp({
        email: target.email,
        token,
        type: "email",
      });

      if (verifyErr || !verifyData?.session) {
        return json({
          success: false,
          error: verifyErr?.message || "Invalid or expired OTP.",
        }, 200);
      }

      // Permanently confirm phone on the existing email auth.users record so future logins use Send SMS Hook directly
      let phoneLinked = false;
      const { data: updatedUserData, error: updateErr } = await admin.auth.admin.updateUserById(target.user_id, {
        phone: waDigits,
        phone_confirm: true,
      });

      if (updateErr) {
        console.warn("[whatsapp-link-auth] Could not attach auth.users.phone:", updateErr.message);
      } else {
        phoneLinked = true;
      }

      return json({
        success: true,
        phoneLinked,
        session: verifyData.session,
        user: updatedUserData?.user || verifyData.user,
      });
    }

    return json({ success: false, error: "Unsupported action" }, 400);
  } catch (err) {
    console.error("[whatsapp-link-auth] Unexpected error:", err);
    return json({ success: false, error: String((err as Error)?.message ?? err) }, 500);
  }
});
