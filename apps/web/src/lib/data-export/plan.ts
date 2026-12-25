/**
 * What goes in which download (docs/data-export.md). Files are taken oldest first and split into parts small enough to
 * finish on a slow connection. A part is named by the files it starts after and ends with, not by its number, so a file
 * added or deleted while someone is downloading never moves another file between parts.
 */
export interface OwnFile {
  id: string;
  bucket: string;
  path: string;
  mime_type: string;
  size_bytes: number;
  original_filename: string | null;
  security_status: string;
  created_at: string;
}

const MB = 1024 * 1024;
/** One download runs for at most five minutes on the server: 100 MB fits at about 3 Mbit/s. */
export const PART_BYTES = 100 * MB;
/** Each file is opened in turn, which takes time however small it is. */
export const PART_FILES = 500;

/** Oldest first; the id settles files stored at the same time. */
export const fileKey = (f: Pick<OwnFile, "created_at" | "id">) => `${f.created_at}_${f.id}`;
export const FILE_KEY = /^\d{4}-\d\d-\d\dT[\d:.]{8,15}(?:Z|[+-]\d\d:\d\d)_[0-9a-f-]{36}$/;
export const byAge = (a: OwnFile, b: OwnFile) => (a.created_at === b.created_at ? (a.id < b.id ? -1 : 1) : a.created_at < b.created_at ? -1 : 1);

/** Only files that passed the checks: a held or rejected file is never handed out. */
export const canExport = (f: OwnFile) => f.security_status === "clean";

export interface ExportPart {
  part: number;
  files: number;
  bytes: number;
  /** The last file of the part before; none for the first. */
  after: string | null;
  /** The last file of this part; none when there are no files. */
  upto: string | null;
}

export function planParts(files: OwnFile[], maxBytes = PART_BYTES, maxFiles = PART_FILES): ExportPart[] {
  const parts: ExportPart[] = [{ part: 1, files: 0, bytes: 0, after: null, upto: null }];
  for (const f of files.filter(canExport).sort(byAge)) {
    let p = parts[parts.length - 1];
    if (p.files && (p.bytes + f.size_bytes > maxBytes || p.files >= maxFiles)) {
      p = { part: p.part + 1, files: 0, bytes: 0, after: p.upto, upto: null };
      parts.push(p);
    }
    p.files += 1;
    p.bytes += f.size_bytes;
    p.upto = fileKey(f);
  }
  return parts;
}

const afterKey = (f: OwnFile, key: string) => {
  const [at, id] = key.split("_");
  return f.created_at === at ? f.id > id : f.created_at > at;
};
export const filesIn = (files: OwnFile[], { after, upto }: Pick<ExportPart, "after" | "upto">): OwnFile[] =>
  upto ? files.filter((f) => canExport(f) && (!after || afterKey(f, after)) && !afterKey(f, upto)).sort(byAge) : [];

export const partHref = (p: ExportPart) => {
  const q = new URLSearchParams({ part: String(p.part), ...(p.after ? { after: p.after } : {}), ...(p.upto ? { upto: p.upto } : {}) });
  return `/api/v1/account/export?${q}`;
};

const EXT: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/heic": "heic", "image/avif": "avif",
  "audio/mpeg": "mp3", "audio/mp4": "m4a", "audio/wav": "wav", "audio/x-wav": "wav", "audio/ogg": "ogg", "audio/webm": "webm", "audio/aac": "aac", "audio/flac": "flac", "audio/x-flac": "flac",
  "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm",
  "application/pdf": "pdf", "application/epub+zip": "epub", "application/rtf": "rtf", "text/rtf": "rtf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx", "text/plain": "txt", "text/markdown": "md",
};

/** Where a file sits in the download: by month, under its own name, with part of its id so two of the same name both fit. */
export function nameInZip(f: OwnFile): string {
  const own = (f.original_filename ?? "").split(/[\\/]/).pop()!.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, "").trim();
  const dot = own.lastIndexOf(".");
  const ownExt = dot > 0 && /^[a-z0-9]{1,5}$/i.test(own.slice(dot + 1)) ? own.slice(dot + 1) : "";
  const ext = ownExt || EXT[f.mime_type] || "bin";
  const stem = (ownExt ? own.slice(0, dot) : own).replace(/^\.+|[. ]+$/g, "") || f.mime_type.split("/")[0].replace("application", "document");
  return `files/${f.created_at.slice(0, 7)}/${[...stem].slice(0, 80).join("")}-${f.id.slice(0, 8)}.${ext}`;
}
