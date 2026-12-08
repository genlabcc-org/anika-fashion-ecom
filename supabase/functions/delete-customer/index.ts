import { createClient } from "npm:@supabase/supabase-js@2.108.1";
import { handleCorsPreflight, corsHeaders } from "../_shared/cors.ts";
import { formatWhatsAppPhone } from "../_shared/whatsappOtp.ts";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

Deno.serve(async (req: Request) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  if (req.method !== "POST") {
    return json({ success: false, error: "Method not allowed" }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    if (!supabaseUrl || !serviceKey) {
      return json(
        { success: false, error: "Server configuration missing Supabase credentials." },
        500,
      );
    }

    const authHeader = req.headers.get("Authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (!token) {
      return json(
        { success: false, error: "Unauthorized: Missing authorization token." },
        401,
      );
    }

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });

    // 1. Verify caller identity & admin role
    const {
      data: { user: caller },
      error: callerErr,
    } = await admin.auth.getUser(token);

    if (callerErr || !caller) {
      return json(
        { success: false, error: "Unauthorized: Invalid or expired session." },
        401,
      );
    }

    const { data: callerAdmin, error: adminCheckErr } = await admin
      .from("admin_users")
      .select("id")
      .eq("id", caller.id)
      .eq("role", "admin")
      .maybeSingle();

    if (adminCheckErr) {
      return json({ success: false, error: adminCheckErr.message }, 500);
    }

    if (!callerAdmin) {
      return json(
        { success: false, error: "Forbidden: Admin privileges required." },
        403,
      );
    }

    // 2. Validate target customer ID
    const body = await req.json().catch(() => ({}));
    const customerId = String(body?.customerId || body?.userId || "").trim();

    if (!customerId || !UUID_REGEX.test(customerId)) {
      return json(
        { success: false, error: "Invalid customer account ID." },
        400,
      );
    }

    if (customerId === caller.id) {
      return json(
        {
          success: false,
          error: "You cannot delete your own admin account from Customer Details.",
        },
        400,
      );
    }

    const { data: targetAdmin } = await admin
      .from("admin_users")
      .select("id")
      .eq("id", customerId)
      .maybeSingle();

    if (targetAdmin) {
      return json(
        {
          success: false,
          error: "Admin accounts cannot be deleted from Customer Details.",
        },
        403,
      );
    }

    // 3. Collect known phone numbers to clean up OTP rate-limit records after deletion
    const [{ data: targetUserRes }, { data: targetProfile }] = await Promise.all([
      admin.auth.admin.getUserById(customerId),
      admin.from("profiles").select("phone").eq("id", customerId).maybeSingle(),
    ]);

    const waPhones = new Set<string>();
    for (const rawPhone of [
      targetUserRes?.user?.phone,
      targetUserRes?.user?.user_metadata?.phone,
      targetProfile?.phone,
    ]) {
      const formatted = formatWhatsAppPhone(
        typeof rawPhone === "string" ? rawPhone : null,
      );
      if (formatted) waPhones.add(formatted);
    }

    // 4. Delete user from auth.users (cascades to profiles, addresses, orders, cart, wishlists)
    const { error: deleteErr } = await admin.auth.admin.deleteUser(customerId);

    if (deleteErr) {
      const errMsg = String(deleteErr.message || "");
      const status = Number((deleteErr as { status?: number })?.status || 0);
      if (status === 404 || errMsg.toLowerCase().includes("user not found")) {
        // Fallback: remove orphaned profile row if auth record was already gone
        const { error: profileDelErr } = await admin
          .from("profiles")
          .delete()
          .eq("id", customerId);
        if (profileDelErr) {
          return json({ success: false, error: profileDelErr.message }, 500);
        }
      } else {
        return json(
          {
            success: false,
            error: errMsg || "Failed to delete customer account.",
          },
          500,
        );
      }
    }

    // 5. Best-effort cleanup of rate-limit state for the customer's phone
    if (waPhones.size > 0) {
      await admin
        .from("whatsapp_otp_rate_limits")
        .delete()
        .in("phone", Array.from(waPhones));
    }

    return json({ success: true, deletedCustomerId: customerId }, 200);
  } catch (err: unknown) {
    console.error("[delete-customer] Unexpected error:", err);
    const message = err instanceof Error ? err.message : "Internal server error";
    return json({ success: false, error: message }, 500);
  }
});
