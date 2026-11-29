import { getUser } from "void/auth";
import { env } from "void/env";
import { defineHandler, type InferProps } from "void/handler";
import { z } from "zod";
import { planLegacyCleanup, requestLegacyDeletion } from "../../server/legacy-board-cleanup";

const path = "/admin/legacy-boards";
const cleanupStatus = z.enum(["done", "partial", "changed"]);
const cleanupForm = z.object({ fingerprint: z.string().regex(/^[A-Za-z0-9+/]{43}=$/) });

export type Props = InferProps<typeof loader>;

export const loader = defineHandler(async (c) => {
  const apiToken = env.LEGACY_CLEANUP_API_TOKEN;
  if (!getUser() || !apiToken) return c.notFound();

  const result = cleanupStatus.safeParse(c.req.query("cleanup")).data ?? null;
  try {
    const { total, batch, fingerprint } = await planLegacyCleanup(c.env, apiToken);
    return { plan: { total, batchSize: batch.length, fingerprint }, result };
  } catch (error) {
    console.error("Unable to list legacy boards", error);
    return { plan: null, result };
  }
});

export const action = defineHandler.withValidator({ body: cleanupForm })(async (c, { body }) => {
  const apiToken = env.LEGACY_CLEANUP_API_TOKEN;
  if (!getUser() || !apiToken) return c.notFound();

  const namespace = c.env.BoardsBoardWs;
  const { batch, fingerprint } = await planLegacyCleanup(c.env, apiToken);
  if (fingerprint !== body.fingerprint) return c.redirect(`${path}?cleanup=changed`, 303);
  if (batch.length === 0) return c.redirect(path, 303);

  let failed = false;
  for (const id of batch) {
    try {
      await requestLegacyDeletion(namespace, id, apiToken);
    } catch (error) {
      failed = true;
      console.error("Unable to clear legacy board", error);
    }
  }

  return c.redirect(`${path}?cleanup=${failed ? "partial" : "done"}`, 303);
});
