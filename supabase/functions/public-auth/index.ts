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

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const body = await req.json().catch(() => ({}));
    const action = String(body?.action ?? "");

    if (action === "bootstrap-status") {
      const { count, error } = await admin
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .eq("role", "admin")
        .eq("approval_status", "approved")
        .eq("is_active", true);

      if (error) {
        return jsonResponse({ error: error.message }, 500);
      }
      const hasApprovedAdmin = (count ?? 0) > 0;
      return jsonResponse({ hasAdmin: hasApprovedAdmin, hasApprovedAdmin });
    }

    if (action === "bootstrap-admin") {
      const fullName = String(body?.fullName ?? body?.full_name ?? "").trim();
      const email = String(body?.email ?? "").trim().toLowerCase();
      const password = String(body?.password ?? "");

      if (!fullName) return jsonResponse({ error: "Full name is required." }, 400);
      if (!email) return jsonResponse({ error: "Email address is required." }, 400);
      if (password.length < 6) {
        return jsonResponse({ error: "Password must be at least 6 characters." }, 400);
      }

      const { count, error: countErr } = await admin
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .eq("role", "admin")
        .eq("approval_status", "approved");

      if (countErr) return jsonResponse({ error: countErr.message }, 500);
      if ((count ?? 0) > 0) {
        return jsonResponse(
          {
            error:
              "An approved Admin account already exists. Please sign in or ask an Admin to create your account.",
          },
          409
        );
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

    if (action === "register-instructor") {
      const fullName = String(body?.fullName ?? body?.full_name ?? "").trim();
      const email = String(body?.email ?? "").trim().toLowerCase();
      const password = String(body?.password ?? "");
      const rawCourses = Array.isArray(body?.assignedCourses)
        ? body.assignedCourses
        : Array.isArray(body?.assigned_courses)
        ? body.assigned_courses
        : [];
      const assignedCourses = Array.from(
        new Set(rawCourses.map((c: unknown) => String(c).trim().toUpperCase()).filter(Boolean))
      );

      if (!fullName) return jsonResponse({ error: "Full name is required." }, 400);
      if (!email) return jsonResponse({ error: "Email address is required." }, 400);
      if (password.length < 6) {
        return jsonResponse({ error: "Password must be at least 6 characters." }, 400);
      }
      if (assignedCourses.length === 0) {
        return jsonResponse({ error: "Select at least one assigned diploma program." }, 400);
      }

      const { data: validProgs, error: progErr } = await admin
        .from("diploma_programs")
        .select("code");
      if (progErr) return jsonResponse({ error: progErr.message }, 500);

      const validSet = new Set((validProgs ?? []).map((p) => p.code));
      const cleanCourses = assignedCourses.filter((c) => validSet.has(c));
      if (cleanCourses.length === 0) {
        return jsonResponse({ error: "No valid diploma programs were selected." }, 400);
      }

      const { data: created, error: createErr } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName },
      });

      if (createErr || !created.user) {
        return jsonResponse(
          { error: createErr?.message || "Failed to register instructor account." },
          400
        );
      }

      const { data: profile, error: profErr } = await admin
        .from("profiles")
        .insert({
          id: created.user.id,
          email,
          full_name: fullName,
          role: "instructor",
          approval_status: "pending",
          is_active: true,
          department: "Faculty Applicant",
        })
        .select("*")
        .single();

      if (profErr) {
        await admin.auth.admin.deleteUser(created.user.id);
        return jsonResponse({ error: profErr.message }, 500);
      }

      const { error: icErr } = await admin.from("instructor_courses").insert(
        cleanCourses.map((program_code) => ({
          user_id: created.user.id,
          program_code,
        }))
      );

      if (icErr) {
        await admin.auth.admin.deleteUser(created.user.id);
        return jsonResponse({ error: icErr.message }, 500);
      }

      return jsonResponse(
        {
          profile: { ...profile, assigned_courses: cleanCourses },
          requiresEmailConfirmation: false,
        },
        201
      );
    }

    return jsonResponse({ error: `Unsupported action: ${action}` }, 400);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected server error.";
    return jsonResponse({ error: message }, 500);
  }
});
