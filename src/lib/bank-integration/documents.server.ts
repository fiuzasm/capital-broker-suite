import { z } from "zod";
import { legacyWebdav } from "@/lib/legacy-contracts/contract.server";
import { checked, db } from "./data.server";
import { engine, BankError, hash } from "./engine.server";
import { engineId } from "./contract";

const MAX_SIZE = 20 * 1024 * 1024;

async function documentBytes(path: string) {
  const response = path.startsWith("leads/")
    ? await legacyWebdav(path, { signal: AbortSignal.timeout(12000) })
    : await db.storage
        .from("lead-documents")
        .download(path, {}, { signal: AbortSignal.timeout(12000) })
        .asStream();
  const stream =
    response instanceof Response ? (response.ok ? response.body : null) : response.data;
  if (!stream) throw new BankError(503, "Arquivo original indisponível.");
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      total += part.value.byteLength;
      if (total > MAX_SIZE) {
        await reader.cancel();
        throw new BankError(413, "Arquivo acima do limite de 20 MB do motor.");
      }
      chunks.push(part.value);
    }
    return Buffer.concat(chunks, total);
  } finally {
    reader.releaseLock();
  }
}

export async function syncVersion(lead: string, client: string, version: string) {
  const source = checked(
    await db
      .from("document_versions")
      .select("id,file_path,original_filename")
      .eq("id", version)
      .eq("lead_id", lead)
      .is("archived_at", null)
      .maybeSingle(),
  );
  if (!source) throw new BankError(404, "Versão de documento indisponível.");
  const identity = { document_version_id: version, lead_id: lead };
  const done = checked(
    await db
      .from("bank_document_transfers")
      .select("*")
      .eq("document_version_id", version)
      .maybeSingle(),
  );
  if (done?.status === "completed") return done;
  checked(
    await db
      .from("bank_document_transfers")
      .upsert(
        { ...identity, status: "pending" },
        { onConflict: "document_version_id", ignoreDuplicates: true },
      ),
  );
  try {
    const bytes = await documentBytes(source.file_path);
    const sha256 = hash(bytes);
    const filename = source.original_filename
      .normalize("NFC")
      .replace(/[/\\\p{Cc}]/gu, "_")
      .replace(/^\.+/, "")
      .slice(-130);
    const blobKey = { engine_client_id: client, sha256 };
    checked(
      await db.from("bank_document_blobs").upsert(
        { ...blobKey, filename },
        {
          onConflict: "engine_client_id,sha256",
          ignoreDuplicates: true,
        },
      ),
    );
    const blob = checked(
      await db
        .from("bank_document_blobs")
        .select("filename")
        .eq("engine_client_id", client)
        .eq("sha256", sha256)
        .single(),
    );
    if (!blob) throw new BankError(503, "Destino do documento indisponível.");
    const result = await engine(
      "/clients/" + client + "/documents/upload",
      z.object({ document_id: engineId, client_id: engineId }),
      { query: { filename: blob.filename }, key: sha256, bytes },
    );
    if (result.client_id !== client) throw new BankError(502, "O motor retornou outro cliente.");
    return checked(
      await db
        .from("bank_document_transfers")
        .update({
          status: "completed",
          sha256,
          engine_document_id: result.document_id,
          updated_at: new Date().toISOString(),
        })
        .eq("document_version_id", version)
        .select()
        .single(),
    );
  } catch (error) {
    checked(
      await db
        .from("bank_document_transfers")
        .update({
          status: "failed",
          updated_at: new Date().toISOString(),
        })
        .eq("document_version_id", version)
        .neq("status", "completed"),
    );
    throw error;
  }
}
