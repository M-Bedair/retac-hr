import { createClient } from "npm:@supabase/supabase-js@2.120.0";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (status: number, message: string) =>
  Response.json({ message }, { status, headers: cors });
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return reply(405, "POST required");
  const url = Deno.env.get("SUPABASE_URL")!,
    auth = req.headers.get("Authorization");
  if (!auth?.startsWith("Bearer ")) return reply(401, "Sign-in required");
  const caller = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false },
  });
  const {
    data: { user },
    error,
  } = await caller.auth.getUser(auth.slice(7));
  if (error || !user) return reply(401, "Invalid session");
  const { data: allowed } = await caller.rpc("can_invite_users");
  if (allowed !== true) return reply(403, "Administrator required");
  let email: string;
  try {
    const input = await req.json();
    email = String(input.email).trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)
      return reply(400, "Invalid email");
  } catch {
    return reply(400, "Invalid input");
  }
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const result = await admin.auth.admin.inviteUserByEmail(email);
  return result.error
    ? reply(400, result.error.message)
    : reply(200, "Invitation sent");
});
