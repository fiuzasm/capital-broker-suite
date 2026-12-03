import { createFileRoute } from "@tanstack/react-router";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { legacyWebdav } from "@/lib/legacy-contracts/contract.server";

const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const response = (status: number) => new Response(null, { status, headers });

async function download(request: Request) {
  const id = z.string().uuid().safeParse(new URL(request.url).searchParams.get("id"));
  if (!id.success) return response(400);
  const token = request.headers.get("authorization")?.match(/^Bearer ([\w.-]+)$/)?.[1];
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!token || token.length > 4096 || !url || !key) return response(401);
  try {
    const db: SupabaseClient = createClient(url, key, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const auth = await db.auth.getClaims(token);
    if (auth.error || !auth.data?.claims.sub) return response(401);
    const active = await db.rpc("is_operational_user");
    if (!active.data || active.error) return response(403);
    const file = await db
      .from("document_versions")
      .select("file_path,original_filename")
      .eq("id", id.data)
      .is("archived_at", null)
      .maybeSingle();
    if (file.error) return response(503);
    if (!file.data?.file_path.startsWith("leads/")) return response(404);
    const object = await legacyWebdav(file.data.file_path);
    if (!object.ok) return response(object.status === 404 ? 404 : 503);
    return new Response(object.body, {
      headers: {
        ...headers,
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file.data.original_filename)}`,
      },
    });
  } catch {
    return response(503);
  }
}

export const Route = createFileRoute("/api/lead-documents/download")({
  server: { handlers: { GET: ({ request }) => download(request) } },
});
