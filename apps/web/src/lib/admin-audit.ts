import "server-only";
import { log } from "@wonder/core";
import type { Db } from "@wonder/db";

/** Records what a platform administrator did (who, what, to which row; never anyone's words). Service client. */
export async function auditAdmin(service: Db, adminCreatorId: string, action: `admin.${string}`, objectType: string, objectId: string | null, metadata: Record<string, string | boolean | null>): Promise<void> {
  const { data: admin } = await service.from("creators").select("id, tenant_id, user_id").eq("id", adminCreatorId).maybeSingle();
  const { error } = await service.from("audit_logs").insert({
    tenant_id: admin?.tenant_id ?? null,
    actor_user_id: admin?.user_id ?? null,
    actor_creator_id: adminCreatorId,
    action,
    object_type: objectType,
    object_id: objectId,
    metadata,
  });
  if (error) log("error", "admin.audit_failed", { action, code: error.code });
}
