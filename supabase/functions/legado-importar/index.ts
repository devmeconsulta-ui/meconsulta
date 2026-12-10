import { createClient } from "https://esm.sh/@supabase/supabase-js@2.86.0";
import { isSessionToken, tokenDigest } from "../_shared/photo-session.ts";

const headers = { "Content-Type": "application/json", "Cache-Control": "no-store" };
export function createImportHandler(db: any) {
  return async (req: Request) => {
    if (req.method !== "POST") return new Response("{}", { status: 405, headers });
    try {
      const token = req.headers.get("x-import-token") || "";
      if (!isSessionToken(token)) return new Response("{}", { status: 401, headers });
      // This capability can only be minted by the database administrator. It is
      // temporary, restricted to one unpublished batch, and never sent to a browser.
      const { data: lote, error: authError } = await db.from("importacao_legado_lotes")
        .select("id").eq("import_token_hash", await tokenDigest(token)).eq("status", "preparando")
        .gt("import_expires_at", new Date().toISOString()).maybeSingle();
      if (authError || !lote) return new Response("{}", { status: 401, headers });
      const raw = await req.text();
      if (raw.length > 4_000_000) return new Response("{}", { status: 413, headers });
      const body = JSON.parse(raw);
      const allowed: Record<string, string[]> = {
        pacientes: ["origem_id","grupo_id","paciente_id","nome","nome_busca","cpf","telefone","nascimento","identidade_status","atendimentos","documentos"],
        registros: ["tabela","origem_id","paciente_origem_id","grupo_id","agendamento_origem_id","autor_origem_id","criado_em_origem","dados","sha256"],
        midias: ["sha256","mime","conteudo_base64","tamanho"],
      };
      const fields = allowed[body.action];
      if (!fields || !Array.isArray(body.rows) || body.rows.length < 1 || body.rows.length > 500) return new Response("{}", { status: 400, headers });
      const rows = body.rows.map((r: Record<string, unknown>) => ({ ...Object.fromEntries(fields.map(k => [k, r[k] ?? null])), lote_id: lote.id }));
      const { error } = await db.from("importacao_legado_" + body.action).upsert(rows, { ignoreDuplicates: true });
      if (error) return new Response(JSON.stringify({ error: "Não foi possível gravar este bloco." }), { status: 409, headers });
      return new Response(JSON.stringify({ accepted: rows.length }), { headers });
    } catch { return new Response(JSON.stringify({ error: "Bloco inválido ou indisponível." }), { status: 400, headers }); }
  };
}
if (import.meta.main) {
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
  Deno.serve(createImportHandler(db));
}
