import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed." }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse({ error: "Supabase service environment is not configured." }, 500);
    }

    const authHeader = req.headers.get("Authorization") ?? "";
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (!token) {
      return jsonResponse({ error: "Unauthorized." }, 401);
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: userData, error: userErr } = await admin.auth.getUser(token);
    if (userErr || !userData.user) {
      return jsonResponse({ error: "Invalid or expired session." }, 401);
    }

    const actorId = userData.user.id;
    const { data: actorProfile, error: actorErr } = await admin
      .from("profiles")
      .select("id, role, approval_status, is_active")
      .eq("id", actorId)
      .single();

    if (
      actorErr ||
      !actorProfile ||
      actorProfile.role !== "admin" ||
      actorProfile.approval_status !== "approved" ||
      actorProfile.is_active !== true
    ) {
      return jsonResponse({ error: "Only approved Admin / Registrar accounts can perform this action." }, 403);
    }

    const body = await req.json().catch(() => ({}));
    const action = String(body?.action ?? "");

    if (action === "create-admin") {
      const fullName = String(body?.fullName ?? body?.full_name ?? "").trim();
      const email = String(body?.email ?? "").trim().toLowerCase();
      const password = String(body?.password ?? "");

      if (!fullName) return jsonResponse({ error: "Full name is required." }, 400);
      if (!email) return jsonResponse({ error: "Email address is required." }, 400);
      if (password.length < 6) {
        return jsonResponse({ error: "Temporary password must be at least 6 characters." }, 400);
      }

      const { data: created, error: createErr } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName },
      });

      if (createErr || !created.user) {
        return jsonResponse(
          { error: createErr?.message || "Failed to create Admin account." },
          400
        );
      }

      const { data: profile, error: profErr } = await admin
        .from("profiles")
        .insert({
          id: created.user.id,
          email,
          full_name: fullName,
          role: "admin",
          approval_status: "approved",
          is_active: true,
          department: "Registrar & Admin",
        })
        .select("*")
        .single();

      if (profErr) {
        await admin.auth.admin.deleteUser(created.user.id);
        return jsonResponse({ error: profErr.message }, 500);
      }

      return jsonResponse(
        {
          profile: { ...profile, assigned_courses: [] },
          requiresEmailConfirmation: false,
        },
        201
      );
    }

    if (action === "delete-staff") {
      const targetId = String(body?.targetId ?? "").trim();
      if (!targetId) return jsonResponse({ error: "targetId is required." }, 400);
      if (targetId === actorId) {
        return jsonResponse({ error: "You cannot delete your own currently signed-in account." }, 400);
      }

      const { data: target, error: targetErr } = await admin
        .from("profiles")
        .select("id, role")
        .eq("id", targetId)
        .maybeSingle();

      if (targetErr) return jsonResponse({ error: targetErr.message }, 500);
      if (!target) return jsonResponse({ error: "Account not found." }, 404);

      if (target.role === "admin") {
        const { data: primaryRows, error: primErr } = await admin
          .from("profiles")
          .select("id")
          .eq("role", "admin")
          .eq("approval_status", "approved")
          .order("created_at", { ascending: true })
          .order("id", { ascending: true })
          .limit(1);

        if (primErr) return jsonResponse({ error: primErr.message }, 500);
        const primaryId = primaryRows?.[0]?.id;
        if (!primaryId || primaryId !== actorId) {
          return jsonResponse(
            { error: "Only the Primary (first) Admin account can delete other Admin accounts." },
            403
          );
        }
      }

      const { error: delErr } = await admin.auth.admin.deleteUser(targetId);
      if (delErr) return jsonResponse({ error: delErr.message }, 500);

      return jsonResponse({ ok: true });
    }

    if (action === "reset-password") {
      const targetId = String(body?.targetId ?? "").trim();
      const newPassword = String(body?.newPassword ?? "");
      if (!targetId) return jsonResponse({ error: "targetId is required." }, 400);
      if (newPassword.length < 6) {
        return jsonResponse({ error: "Temporary password must be at least 6 characters." }, 400);
      }

      const { error: updErr } = await admin.auth.admin.updateUserById(targetId, {
        password: newPassword,
      });
      if (updErr) return jsonResponse({ error: updErr.message }, 400);

      return jsonResponse({ ok: true });
    }

    return jsonResponse({ error: `Unsupported action: ${action}` }, 400);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected server error.";
    return jsonResponse({ error: message }, 500);
  }
});
