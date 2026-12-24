"use client";

/**
 * Files above this go browser → storage directly: the host refuses request bodies over ~4.5 MB. It is the most one
 * request carries in all, not per file.
 */
export const DIRECT_UPLOAD_OVER = 3 * 1024 * 1024;

export interface DirectUpload {
  name: string;
  path: string;
  token: string;
}

export const connectionMessage = () => (navigator.onLine ? "The connection dropped." : "You're offline.");

/** A request that reports how much has gone up (`fetch` can't). Resolves with the response text. */
export function xhrSend(method: string, url: string, body: FormData, onProgress: (pct: number) => void, headers: Record<string, string> = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url);
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve(xhr.responseText);
      let message: unknown;
      try {
        message = (JSON.parse(xhr.responseText) as { error?: { message?: string } }).error?.message;
      } catch {
        /* not ours to read */
      }
      reject(new Error(typeof message === "string" ? message : "We couldn't save it."));
    };
    xhr.onerror = () => reject(new Error(connectionMessage()));
    xhr.send(body);
  });
}

/**
 * Upload to a signed, single-use storage address (from /api/v1/send/uploads), with progress. The same request the
 * storage client's `uploadToSignedUrl` makes, without loading that client.
 */
export async function putDirect(to: DirectUpload, file: File, onProgress: (pct: number) => void): Promise<void> {
  const url = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/upload/sign/creator-media/${to.path}?token=${encodeURIComponent(to.token)}`;
  const body = new FormData();
  body.append("cacheControl", "3600");
  body.append("", file);
  await xhrSend("PUT", url, body, onProgress, { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY! });
}

/** Which files fit in the request together, and which must go straight to storage. */
export function splitForUpload<F extends { size: number }>(files: F[]): { small: F[]; big: F[] } {
  const small: F[] = [];
  const big: F[] = [];
  let total = 0;
  for (const f of files) {
    if (total + f.size > DIRECT_UPLOAD_OVER) big.push(f);
    else {
      small.push(f);
      total += f.size;
    }
  }
  return { small, big };
}
