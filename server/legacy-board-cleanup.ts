import { createDb } from "void/db";
import { env } from "void/env";
import { z } from "zod";
import { boardRoomName } from "../db/boards";
import { boards } from "../db/schema";

declare module "void/handler" {
  interface CloudBindings {
    BoardsBoardWs: DurableObjectNamespace;
  }
}

const objectId = /^[0-9a-f]{64}$/;
const batchSize = 20;
const encoder = new TextEncoder();
const namespaceEndpoint =
  "https://api.cloudflare.com/client/v4/accounts/86bfd357a565877a1c740653e8d4131d/workers/durable_objects/namespaces";
const namespaceList = z.object({
  success: z.literal(true),
  result: z.array(
    z.object({
      id: z.string().min(1).optional(),
      script: z.string().optional(),
      class: z.string().optional(),
    }),
  ),
  result_info: z.object({ total_pages: z.number().optional() }).optional(),
});
const objectList = z.object({
  success: z.literal(true),
  result: z.array(z.object({ id: z.string().regex(objectId), hasStoredData: z.boolean() })),
  result_info: z
    .object({
      cursor: z.string().nullish(),
      cursors: z.object({ after: z.string().nullish() }).optional(),
    })
    .optional(),
});

async function fetchCloudflareList(endpoint: URL, apiToken: string) {
  const response = await fetch(endpoint, {
    headers: { Authorization: `Bearer ${apiToken}` },
    redirect: "manual",
  });
  if (!response.ok) throw new Error(`Cloudflare listing returned ${response.status}`);
  return response.json();
}

async function findNamespaceId(apiToken: string) {
  const endpoint = new URL(namespaceEndpoint);
  endpoint.searchParams.set("per_page", "1000");
  for (let page = 1; ; page++) {
    endpoint.searchParams.set("page", String(page));
    const { result, result_info } = namespaceList.parse(
      await fetchCloudflareList(endpoint, apiToken),
    );
    const match = result.find(
      (entry) => entry.script === "void-board" && entry.class === "BoardsBoardWs",
    );
    if (match?.id) return match.id;
    if (page >= (result_info?.total_pages ?? 1)) break;
  }
  throw new Error("The void-board BoardsBoardWs namespace was not found");
}

export async function planLegacyCleanup(
  bindings: { DB: D1Database; BoardsBoardWs: DurableObjectNamespace },
  apiToken: string,
) {
  const namespace = bindings.BoardsBoardWs;
  const namespaceId = await findNamespaceId(apiToken);
  const endpoint = new URL(`${namespaceEndpoint}/${encodeURIComponent(namespaceId)}/objects`);
  endpoint.searchParams.set("limit", "1000");

  const stored = new Set<string>();
  const cursors = new Set<string>();
  while (true) {
    const { result, result_info } = objectList.parse(await fetchCloudflareList(endpoint, apiToken));
    for (const { id, hasStoredData } of result) {
      if (hasStoredData) {
        namespace.idFromString(id);
        stored.add(id);
      }
    }
    const cursor = result_info?.cursors?.after ?? result_info?.cursor;
    if (!cursor || result.length === 0) break;
    if (cursors.has(cursor)) throw new Error("Cloudflare returned a repeated pagination cursor");
    cursors.add(cursor);
    endpoint.searchParams.set("cursor", cursor);
  }

  // New boards are registered before their rooms can write content.
  const db = createDb(bindings.DB, { session: "first-primary" });
  const registered = await db.select({ id: boards.id }).from(boards);
  for (const { id } of registered) {
    stored.delete(namespace.idFromName(boardRoomName(id)).toString());
  }

  const candidates = [...stored].sort();
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(candidates.join("\n")));
  const fingerprint = btoa(String.fromCharCode(...new Uint8Array(digest)));
  return { total: candidates.length, batch: candidates.slice(0, batchSize), fingerprint };
}

async function importCleanupKey(token: string) {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(token),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

export async function requestLegacyDeletion(
  namespace: DurableObjectNamespace,
  id: string,
  apiToken: string,
) {
  const stub = namespace.get(namespace.idFromString(id));
  // The listing exposes opaque IDs, so the Worker addresses each room directly and signs the internal request.
  const key = await importCleanupKey(apiToken);
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(`legacy-cleanup:${id}`));
  const response = await stub.fetch(`https://legacy-cleanup.invalid/boards/${id}`, {
    method: "DELETE",
    headers: {
      "x-legacy-cleanup-signature": btoa(String.fromCharCode(...new Uint8Array(signature))),
    },
  });
  if (!response.ok) throw new Error(`Durable Object cleanup returned ${response.status}`);
}

export async function isLegacyDeletionRequest(request: Request, id: string) {
  const token = env.LEGACY_CLEANUP_API_TOKEN;
  const signature = request.headers.get("x-legacy-cleanup-signature");
  if (
    !token ||
    request.method !== "DELETE" ||
    new URL(request.url).origin !== "https://legacy-cleanup.invalid" ||
    !objectId.test(id) ||
    !signature ||
    !/^[A-Za-z0-9+/]{43}=$/.test(signature)
  ) {
    return false;
  }
  const key = await importCleanupKey(token);
  return crypto.subtle.verify(
    "HMAC",
    key,
    Uint8Array.from(atob(signature), (character) => character.charCodeAt(0)),
    encoder.encode(`legacy-cleanup:${id}`),
  );
}
