# Export my data

Settings › Privacy & Security › Export my data. Code: `apps/web/src/lib/data-export/`, `exportRows` in
`packages/creator-identity/src/privacy.ts`.

* **What is in it.** A .zip: `data.json` (every row in `EXPORT_TABLES`), `files/` (the creator's photos, recordings, videos,
  documents and generated pictures, by month), `files.json` (which file belongs to which `storage_object_id`), `README.txt`.
* **Every row.** Tables are read 500 rows at a time until none are left; the database API returns 1,000 at most, and the
  export used to stop there. A table whose key isn't `id` is listed in `EXPORT_KEYS`, checked against the schema.
* **Never quietly short.** A table or file that can't be read breaks the download off. A file storage no longer has is named
  in `files-not-included.txt`. A file that didn't pass the safety check is listed in `files.json` with the reason.
* **Hidden columns.** `EXPORT_COLUMNS` names what to read where the creator can't read a whole table.
* **Parts.** Up to 100 MB or 500 files each, because one request may run five minutes. Most accounts have one. A part is
  named by the files it starts after and ends with, so adding or deleting files meanwhile moves nothing between parts.
* **Memory.** Rows and files are streamed; nothing is held whole.
