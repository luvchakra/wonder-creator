import "server-only";
import { DomainError, log } from "@wonder/core";
import { exportAccount, EXPORT_SOURCES, exportRows } from "@wonder/creator-identity";
import { NOTICE_VERSION } from "@wonder/creator-identity/privacy-options";
import type { Db } from "@wonder/db";
import { serviceClient } from "../supabase/service";
import { canExport, filesIn, nameInZip, planParts, type ExportPart, type OwnFile } from "./plan";
import type { ZipEntry } from "./zip";
import { brandText } from "../branding";

/** Every file the creator has stored, read as the creator (RLS). */
export async function ownFiles(db: Db, creatorId: string): Promise<OwnFile[]> {
  const files: OwnFile[] = [];
  for await (const rows of exportRows(db, creatorId, { table: "storage_objects", column: "creator_id" })) files.push(...(rows as unknown as OwnFile[]));
  return files;
}

const enc = new TextEncoder();
async function* text(s: string) {
  yield enc.encode(s);
}

/** data.json: the same shape as `exportPersonalData`, written table by table so no size of account has to fit in memory. */
async function* dataJson(db: Db, creatorId: string): AsyncGenerator<Uint8Array> {
  const head = { exportedAt: new Date().toISOString(), noticeVersion: NOTICE_VERSION, format: "wonder-creator-export/3", account: await exportAccount(db) };
  yield enc.encode(JSON.stringify(head, null, 2).replace(/\n}$/, ""));
  for (const s of EXPORT_SOURCES) {
    let sep = `,\n  ${JSON.stringify(s.name)}: [`;
    let any = false;
    for await (const rows of exportRows(db, creatorId, s)) {
      yield enc.encode(rows.map((r) => `${any ? ",\n    " : `${sep}\n    `}${((any = true), JSON.stringify(r))}`).join(""));
      sep = "";
    }
    yield enc.encode(any ? "\n  ]" : `${sep}]`);
  }
  yield enc.encode("\n}\n");
}

/** Which file is where, so a row in data.json can be matched to its photo or recording. */
function fileList(files: OwnFile[], parts: ExportPart[]) {
  const partOf = new Map(parts.flatMap((p) => filesIn(files, p).map((f) => [f.id, p.part] as const)));
  return files.map((f) => ({
    storage_object_id: f.id,
    ...(canExport(f) ? { file: nameInZip(f), part: partOf.get(f.id) } : { file: null, why: "Held back by our safety check." }),
    type: f.mime_type,
    bytes: f.size_bytes,
    added: f.created_at,
  }));
}

const readme = (parts: number) => `Your Wonder Creator data

data.json   Everything we hold about you: your profile, Materials, Creations and their versions, messages, choices and more.
files/      Your photos, recordings, videos, documents and pictures, by the month they were added.
files.json  Which file in files/ belongs to which entry in data.json (storage_object_id).
${parts > 1 ? `\nThis is part 1 of ${parts}. The other parts hold the rest of your files. Unzip them all into one folder.\n` : ""}`;

/** What one part holds. The first also has data.json and the lists. */
export async function* exportEntries(db: Db, creatorId: string, files: OwnFile[], range: Pick<ExportPart, "after" | "upto">): AsyncGenerator<ZipEntry> {
  if (!range.after) {
    const parts = planParts(files);
    yield { name: "README.txt", chunks: text((await brandText())(readme(parts.length))) };
    yield { name: "data.json", chunks: dataJson(db, creatorId) };
    yield { name: "files.json", chunks: text(JSON.stringify(fileList(files, parts), null, 2)) };
  }
  // The rows were read as the creator, so these are the creator's own; only the bytes are read with the service key.
  const service = serviceClient();
  const missing: string[] = [];
  for (const f of filesIn(files, range)) {
    const body = await open(service, f);
    // Node can read a web stream piece by piece; the DOM types don't say so.
    if (body) yield { name: nameInZip(f), packed: true, chunks: body as unknown as AsyncIterable<Uint8Array> };
    else missing.push(nameInZip(f));
  }
  if (missing.length) {
    log("error", "account.export_files_missing", { count: missing.length });
    yield { name: "files-not-included.txt", chunks: text(`We couldn't read these files, so they aren't in this download. Try again, or ask us for them in Settings, Privacy & Security.\n\n${missing.join("\n")}\n`) };
  }
}

/** The file's bytes; null when storage no longer has it. Anything else stops the download rather than leave files out. */
async function open(service: Db, f: OwnFile): Promise<ReadableStream<Uint8Array> | null> {
  for (let attempt = 1; ; attempt++) {
    const { data, error } = await service.storage.from(f.bucket).download(f.path).asStream();
    if (data) return data;
    const status = Number((error as { status?: number; statusCode?: string } | null)?.status ?? (error as { statusCode?: string } | null)?.statusCode);
    if (status === 400 || status === 404) return null;
    if (attempt === 3) throw new DomainError("provider_failed", "We couldn't read all of your files. Please try again.", { cause: error });
  }
}
