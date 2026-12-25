import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { invitationEmail } from "../_shared/notification-email.ts";

const headers = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type", "Content-Type": "application/json" };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
Deno.serve(async request => {
  if (request.method === "OPTIONS") return reply({});
  if (request.method !== "POST") return reply({ error: "Méthode non autorisée." }, 405);
  const authorization = request.headers.get("Authorization");
  if (!authorization) return reply({ error: "Connexion requise." }, 401);
  try {
    const raw = await request.text();
    if (raw.length > 2048) return reply({ error: "Demande invalide." }, 400);
    const { companyId, id, token, origin } = JSON.parse(raw);
    const allowed = ["https://maat-work.vercel.app", ...(Deno.env.get("APP_ALLOWED_ORIGINS") || "").split(",").map(s => s.trim()).filter(Boolean)];
    if (typeof origin !== "string" || !allowed.includes(origin) || typeof token !== "string" || !/^[0-9a-f]{64}$/.test(token))
      return reply({ error: "Lien invalide." }, 400);
    const client = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: authorization } } });
    const { data: invite, error } = await client.rpc("maat_company_members", { operation: "delivery", company_id: companyId, payload: { id, token } });
    if (error || !invite) return reply({ error: "Invitation inaccessible." }, 403);
    const key = Deno.env.get("RESEND_API_KEY"), from = Deno.env.get("RESEND_FROM_EMAIL");
    if (!key || !from) return reply({ error: "Expéditeur email non configuré. Copiez le lien sécurisé." }, 503);
    const email = invitationEmail({ teamName: invite.companyName, role: invite.role, acceptUrl: origin + "/invitation/" + token, expiresAt: invite.expiresAt });
    const response = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json", "Idempotency-Key": "company-invitation/" + id }, body: JSON.stringify({ from, to: [invite.email], ...email }) });
    if (!response.ok) return reply({ error: "Envoi non confirmé. Copiez le lien sécurisé." }, 502);
    return reply({ sent: true });
  } catch {
    return reply({ error: "Envoi non confirmé. Copiez le lien sécurisé." }, 500);
  }
});
