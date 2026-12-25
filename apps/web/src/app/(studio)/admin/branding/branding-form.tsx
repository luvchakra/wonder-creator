"use client";
import { AppBrandProvider, Button, ConfirmDialog, Field, Input, Logo, Tagline } from "@wonder/ui";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { BRAND_FIELDS, brandFile, brandInput, brandTokens, colorProblem, DEFAULTS, shortNameFor, type BrandField, type BrandIcon, type BrandLogo, type BrandValues } from "@/lib/branding-rules";
import { api, errorMessage } from "@/lib/client";

type View = { values: BrandValues; logo: BrandLogo | null; icon: BrandIcon | null };
type Picture = "logo" | "icon";
type Draft = Record<BrandField, string>;

const WORDS: { field: BrandField; label: string; hint: string; max: number }[] = [
  { field: "name", label: "Name", hint: "Replaces the old name everywhere, including emails, Help and the legal pages.", max: 40 },
  { field: "shortName", label: "Short name", hint: "Under the icon on a phone’s home screen, up to 12 characters. Empty: made from the name.", max: 12 },
  { field: "tagline", label: "Tagline", hint: "Shown on the sign-in page.", max: 60 },
  { field: "description", label: "Description", hint: "One or two sentences for search results, shared links and app installs.", max: 200 },
];
const COLORS: { field: "mainColor" | "highlightColor" | "backgroundColor" | "textColor"; label: string; hint: string }[] = [
  { field: "mainColor", label: "Main", hint: "Buttons, links and selected things" },
  { field: "highlightColor", label: "Highlight", hint: "The second colour in the tagline and headlines" },
  { field: "backgroundColor", label: "Page background", hint: "A light colour" },
  { field: "textColor", label: "Text", hint: "A dark colour" },
];
const PICTURES: { kind: Picture; label: string; hint: string }[] = [
  { kind: "logo", label: "Logo", hint: "Top of every page and email. Wide, at least 120 pixels high; a see-through PNG looks best." },
  { kind: "icon", label: "Icon", hint: "Browser tab, home screen and small spaces. Square, at least 512 by 512 pixels." },
];

const draftOf = (v: BrandValues) => Object.fromEntries(BRAND_FIELDS.map((f) => [f, v[f] ?? ""])) as Draft;

/** Words and colours are saved together; a picture is used as soon as it's uploaded. Empty means the original. */
export function BrandingForm({ initial }: { initial: View }) {
  const router = useRouter();
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(() => draftOf(initial.values));
  const [busy, setBusy] = useState<"save" | Picture | null>(null);
  const [errors, setErrors] = useState<Partial<Record<BrandField | Picture | "save", string>>>({});
  const [line, setLine] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);
  const inputs = useRef<Partial<Record<Picture, HTMLInputElement | null>>>({});

  const parsed = brandInput.safeParse(draft);
  // While something is half typed, the preview keeps every value that is already fine.
  const live: BrandValues = parsed.success ? parsed.data : ({ ...saved.values, ...Object.fromEntries(BRAND_FIELDS.filter((f) => !parsed.error.issues.some((i) => i.path[0] === f)).map((f) => [f, draft[f].trim() || null])) } as BrandValues);
  const problem = colorProblem(live);
  const changed = parsed.success ? BRAND_FIELDS.some((f) => parsed.data[f] !== saved.values[f]) : true;
  const original = BRAND_FIELDS.every((f) => saved.values[f] === null) && !saved.logo && !saved.icon;

  function set(field: BrandField, value: string) {
    setDraft((d) => ({ ...d, [field]: value }));
    setErrors((e) => ({ ...e, [field]: undefined, save: undefined }));
    setLine(null);
  }
  /** Every open page picks the change up on its next load; this one asks for it now. */
  function done(view: View, words: string) {
    setSaved({ values: view.values, logo: view.logo, icon: view.icon });
    setLine(words);
    router.refresh();
  }

  async function save(values: BrandValues | Draft, words: string) {
    setBusy("save");
    setErrors({});
    setLine(null);
    try {
      const { branding } = await api<{ branding: View }>("/api/v1/admin/branding", { method: "PUT", json: values });
      setDraft(draftOf(branding.values));
      done(branding, words);
      return true;
    } catch (err) {
      setErrors({ save: errorMessage(err) });
      return false;
    } finally {
      setBusy(null);
    }
  }
  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!parsed.success) return setErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])));
    if (problem) return setErrors({ [problem.field]: problem.message });
    void save(draft, "Saved. Pages and emails use it from now on.");
  }

  async function upload(kind: Picture, file: File | undefined) {
    if (!file) return;
    setBusy(kind);
    setErrors({});
    setLine(null);
    try {
      const body = new FormData();
      body.set("kind", kind);
      body.set("file", file);
      done((await api<{ branding: View }>("/api/v1/admin/branding/picture", { method: "POST", body })).branding, `The new ${kind} is in use.`);
    } catch (err) {
      setErrors({ [kind]: errorMessage(err) });
    } finally {
      setBusy(null);
      const input = inputs.current[kind];
      if (input) input.value = "";
    }
  }
  async function clear(kind: Picture) {
    setBusy(kind);
    setErrors({});
    setLine(null);
    try {
      const { branding } = await api<{ branding: View }>("/api/v1/admin/branding/picture", { method: "DELETE", json: { kind } });
      done(branding, `The original ${kind} is back.`);
      return true;
    } catch (err) {
      setErrors({ [kind]: errorMessage(err) });
      return false;
    } finally {
      setBusy(null);
    }
  }
  async function reset() {
    const ok = (await save(draftOf({} as BrandValues), "The original branding is back.")) && (!saved.logo || (await clear("logo"))) && (!saved.icon || (await clear("icon")));
    if (ok) setLine("The original branding is back.");
    setResetting(false);
  }

  const name = live.name ?? DEFAULTS.name;
  const brand = {
    name,
    tagline: live.tagline ?? DEFAULTS.tagline,
    logo: saved.logo ? { src: brandFile(`logo-${saved.logo.version}`), width: saved.logo.width, height: saved.logo.height } : null,
    icon: saved.icon ? { src: brandFile(`icon-${saved.icon.version}-192`) } : null,
  };
  const card = "rounded-2xl border border-border-soft bg-surface/90 p-3 sm:p-4";

  return (
    <div className="mt-4 space-y-3">
      <AppBrandProvider value={brand}>
        <section aria-label="Preview" style={brandTokens(live) as React.CSSProperties} className="overflow-hidden rounded-2xl border border-border-soft bg-cream">
          <div className="flex items-center justify-between gap-3 border-b border-border-soft px-4 py-2">
            <Logo height={36} className="min-w-0" />
            <span className="shrink-0 text-[12px] text-ink-subtle">Preview</span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-4">
            <div className="min-w-0">
              <Tagline className="text-[26px] leading-tight" />
              <p className="mt-1 text-[14px] text-ink-muted">
                Words on a page, with <span className="font-medium text-accent-ink underline">a link</span>.
              </p>
              {/* Shows the button's look only; there is nothing to press in a preview. */}
              <span aria-hidden className="mt-3 inline-flex h-9 items-center rounded-full bg-[image:var(--gradient-primary)] px-4 text-[14px] font-medium text-white shadow-[var(--shadow-glow)]">
                Start creating
              </span>
            </div>
            <div className="w-20 text-center">
              <Logo variant="mark" height={56} className="mx-auto" />
              <p className="mt-1 truncate text-[12px] text-ink">{shortNameFor(live.name, live.shortName)}</p>
            </div>
          </div>
        </section>
      </AppBrandProvider>

      <form onSubmit={submit} className="space-y-3" noValidate>
        <section aria-labelledby="brand-words" className={card}>
          <h2 id="brand-words" className="text-[15px] font-semibold text-ink">
            Name and words
          </h2>
          <div className="mt-2 space-y-3">
            {WORDS.map((w) => (
              <Field key={w.field} label={w.label} htmlFor={`brand-${w.field}`} hint={w.hint} error={errors[w.field]}>
                <Input id={`brand-${w.field}`} value={draft[w.field]} onChange={(e) => set(w.field, e.target.value)} placeholder={w.field === "shortName" ? shortNameFor(live.name, null) : DEFAULTS[w.field]} maxLength={w.max} autoComplete="off" aria-invalid={errors[w.field] ? true : undefined} />
              </Field>
            ))}
          </div>
        </section>
        <section aria-labelledby="brand-colors" className={card}>
          <h2 id="brand-colors" className="text-[15px] font-semibold text-ink">
            Colours
          </h2>
          <p className="text-[13px] text-ink-muted">Every other shade is worked out from these four, and darkened where needed so words stay readable.</p>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            {COLORS.map((c) => {
              const err = errors[c.field] ?? (problem?.field === c.field ? problem.message : undefined);
              return (
                <Field key={c.field} label={c.label} htmlFor={`brand-${c.field}`} hint={c.hint} error={err}>
                  <div className="flex gap-2">
                    <input type="color" aria-label={`${c.label}: pick a colour`} value={live[c.field] ?? DEFAULTS[c.field]} onChange={(e) => set(c.field, e.target.value)} className="h-11 w-14 shrink-0 cursor-pointer rounded-xl border border-border bg-surface p-1 focus-visible:outline-2 focus-visible:outline-accent" />
                    <Input id={`brand-${c.field}`} value={draft[c.field]} onChange={(e) => set(c.field, e.target.value)} placeholder={DEFAULTS[c.field]} maxLength={7} spellCheck={false} autoComplete="off" aria-invalid={err ? true : undefined} className="min-w-0 flex-1 font-mono" />
                  </div>
                </Field>
              );
            })}
          </div>
        </section>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" loading={busy === "save" && !resetting} disabled={!changed || !!busy}>
            Save
          </Button>
          <p role={errors.save ? "alert" : "status"} aria-live="polite" className={errors.save ? "text-[14px] text-danger" : "text-[14px] text-ink"}>
            {errors.save ?? line}
          </p>
        </div>
      </form>

      <section aria-labelledby="brand-pictures" className={card}>
        <h2 id="brand-pictures" className="text-[15px] font-semibold text-ink">
          Logo and icon
        </h2>
        <p className="text-[13px] text-ink-muted">Used as soon as you upload one. Without a logo of its own, a new name is shown in words beside the icon.</p>
        <div className="mt-1 divide-y divide-border-soft">
          {PICTURES.map((p) => (
            <div key={p.kind} className="flex flex-wrap items-center gap-3 py-2.5">
              <div className="min-w-0 flex-1 basis-56">
                <p className="text-[14px] font-medium text-ink">{p.label}</p>
                <p id={`brand-${p.kind}-help`} role={errors[p.kind] ? "alert" : undefined} className={errors[p.kind] ? "text-[12.5px] text-danger" : "text-[12.5px] text-ink-muted"}>
                  {errors[p.kind] ?? p.hint}
                </p>
              </div>
              <input
                ref={(el) => void (inputs.current[p.kind] = el)}
                type="file"
                accept="image/png,image/webp,image/jpeg"
                className="sr-only"
                tabIndex={-1}
                aria-label={`${p.label} picture`}
                onChange={(e) => void upload(p.kind, e.target.files?.[0])}
              />
              <Button type="button" variant="soft" size="sm" loading={busy === p.kind} disabled={!!busy} aria-describedby={`brand-${p.kind}-help`} onClick={() => inputs.current[p.kind]?.click()}>
                {saved[p.kind] ? `Replace ${p.kind}` : `Upload ${p.kind}`}
              </Button>
              {saved[p.kind] ? (
                <Button type="button" variant="ghost" size="sm" disabled={!!busy} onClick={() => void clear(p.kind)}>
                  Use the original
                </Button>
              ) : null}
            </div>
          ))}
        </div>
      </section>

      <details className={card}>
        <summary className="min-h-6 cursor-pointer text-[14px] font-medium text-ink">What this page can’t change</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px] text-ink-muted">
          <li>The three sign-in emails (confirm your address, reset your password, change your email). The sign-in service keeps its own copy, which is updated separately.</li>
          <li>The app’s web address, and the address emails come from.</li>
          <li>The name on Google’s own sign-in screen and on a payment provider’s page. Those are set with Google and the provider.</li>
          <li>Phones that already have the app on the home screen: they may keep the old name and icon until it’s added again.</li>
          <li>The painted illustrations, and the fonts.</li>
        </ul>
      </details>

      {original ? null : (
        <Button type="button" variant="ghost" size="sm" className="text-danger" disabled={!!busy} onClick={() => setResetting(true)}>
          Put everything back to the original
        </Button>
      )}
      <ConfirmDialog
        open={resetting}
        onOpenChange={setResetting}
        destructive
        busy={!!busy}
        title="Put the original branding back?"
        body="The name, words, colours, logo and icon set here are removed for everyone."
        confirmLabel="Put it back"
        onConfirm={() => void reset()}
      />
    </div>
  );
}
