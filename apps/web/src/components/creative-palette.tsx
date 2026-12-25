"use client";
import { CanvasAtmosphere, type AtmosphereMood, KitCameraIcon, KitHomeIcon, KitImageIcon, KitLayersIcon, KitMicIcon, KitPencilIcon, KitPlusIcon, KitSearchIcon, KitSparklesIcon, KitUsersIcon, Palette, type PaletteGroup, type PaletteItem as LeafItem } from "@wonder/ui";
import { ArrowLeft, Compass, CornerUpRight, MoreHorizontal, Music2, UserRound } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { useFeatures } from "./features";
import { useSoundtrack } from "./soundtrack/audio-provider";
import { MOOD_LABEL } from "@wonder/creator-soundtrack";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { resolveContextStrip } from "@/lib/context-strip/resolve";
import { PRIORITY, type StripItem, type StripModel } from "@/lib/context-strip/types";
import { globalPalette, resolvePalette } from "@/lib/palette/resolve";
import type { PaletteContext, PaletteIcon, PaletteItem, PaletteModel } from "@/lib/palette/types";

// The sheets the Palette opens load the first time they're asked for, not with every page (docs/performance.md, phase 4).
const MeTalkSheet = dynamic(() => import("./metalk-sheet").then((m) => m.MeTalkSheet), { ssr: false });
const NewCreationSheet = dynamic(() => import("./new-creation-sheet").then((m) => m.NewCreationSheet), { ssr: false });

/**
 * The context-aware Creative Palette (docs/ui-redesign/palette-spec.md). Each screen says where the creator is with
 * <PaletteScope>; `resolvePalette` picks the three or four things worth doing next, with More… and Go to… (the six
 * global destinations) one tap away. Screens that don't declare a context get the global Palette.
 */

const ICONS: Record<PaletteIcon, React.ComponentType<{ className?: string }>> = {
  home: KitHomeIcon,
  pen: KitPencilIcon,
  images: KitImageIcon,
  users: KitUsersIcon,
  user: UserRound,
  spark: KitSparklesIcon,
  add: KitPlusIcon,
  camera: KitCameraIcon,
  mic: KitMicIcon,
  search: KitSearchIcon,
  compass: Compass,
  people: KitUsersIcon,
  room: KitLayersIcon,
  more: MoreHorizontal,
  go: CornerUpRight,
  back: ArrowLeft,
};

const Ctx = createContext<{ set: (c: PaletteContext | null) => void; openMeTalk: () => void; signal: (s: StripItem | null, id?: string) => void } | null>(null);
const StripCtx = createContext<StripModel>({ primary: null, secondary: null });

/** The navbar Context Strip for the current screen. */
export function useContextStrip() {
  return useContext(StripCtx);
}

/**
 * Raise a transient Context Strip state from a screen (Saving…, Saved, Publish failed). Pass `ttl` for confirmations
 * that should return to the stable context (§13); pass null to clear.
 */
export function useStripSignal() {
  const ctx = useContext(Ctx);
  return useCallback(
    (id: string, s: Omit<StripItem, "id" | "priority" | "expiresAt"> & { priority?: number; ttl?: number } | null) =>
      ctx?.signal(s ? { ...s, id, priority: s.priority ?? PRIORITY.save, expiresAt: s.ttl ? Date.now() + s.ttl : undefined } : null, id),
    [ctx],
  );
}

/** Open the meTalk sheet from anywhere on the Canvas (e.g. the Home empty state). */
export function useMeTalk() {
  return useContext(Ctx)?.openMeTalk ?? (() => undefined);
}

/** The Canvas atmosphere follows where the creator is; utility screens stay quiet. */
function moodFor(page: PaletteContext["page"] | undefined): AtmosphereMood {
  switch (page) {
    case "home":
      return "dawn";
    case "creation":
    case "studio":
    case "context":
    case "transform":
    case "compare":
    case "derivatives":
    case "share":
    case "publish":
      return "studio";
    case "materials":
    case "material":
    case "collection":
    case "spaces":
    case "search":
    case "explore":
      return "materials";
    case "huddles":
    case "huddle":
    case "huddle-summary":
    case "discover":
    case "me":
    case "creator":
      return "together";
    case "room":
    case "crew":
      return "room";
    default:
      return "quiet";
  }
}

export function PaletteProvider({ children }: { children: React.ReactNode }) {
  const [context, setContext] = useState<PaletteContext | null>(null);
  const [talk, setTalk] = useState(false);
  const [creating, setCreating] = useState(false);
  // Mounted from the first open on (so closing can still animate), never before.
  const [talkUsed, setTalkUsed] = useState(false);
  const [createUsed, setCreateUsed] = useState(false);
  if (talk && !talkUsed) setTalkUsed(true);
  if (creating && !createUsed) setCreateUsed(true);
  const [signals, setSignals] = useState<StripItem[]>([]);
  const [online, setOnline] = useState(true);
  const value = useMemo(
    () => ({
      set: setContext,
      openMeTalk: () => setTalk(true),
      signal: (s: StripItem | null, id?: string) => setSignals((all) => [...all.filter((x) => x.id !== (s?.id ?? id)), ...(s ? [s] : [])]),
    }),
    [],
  );
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  // Transient states expire back to the stable context (§13): re-resolve when the next one lapses.
  useEffect(() => {
    const next = Math.min(...signals.map((s) => s.expiresAt ?? Infinity));
    if (!Number.isFinite(next)) return;
    const t = setTimeout(() => {
      setSignals((all) => all.filter((s) => !s.expiresAt || s.expiresAt > Date.now()));
    }, Math.max(0, next - Date.now()) + 20);
    return () => clearTimeout(t);
  }, [signals]);
  // The Adaptive Context Line's AI layer (ai-context-line.md §14): the deterministic line renders at once; for the
  // creator's own Creation, Material or Home, a short semantic line may crossfade in later. Never a loading state.
  // Home brings its own deterministic line (phase 02 §12), so it doesn't ask for one.
  const semanticKey = context && (context.page === "creation" || context.page === "studio" || context.page === "material" || (context.page === "home" && !context.strip?.homeLine)) ? `${context.page}:${context.ids?.artifactId ?? context.ids?.materialId ?? ""}` : null;
  useEffect(() => {
    if (!semanticKey) return;
    const [page, id] = semanticKey.split(":");
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/v1/context-line?page=${page}${id ? `&id=${id}` : ""}`, { signal: ctrl.signal });
        const body = res.ok ? ((await res.json()) as { text?: string | null }) : null;
        if (body?.text) value.signal({ id: "semantic", text: body.text, tone: "neutral", priority: PRIORITY.semantic });
      } catch {
        // Offline, aborted or unavailable: the deterministic line stays.
      }
    }, 600);
    return () => {
      clearTimeout(t);
      ctrl.abort();
      value.signal(null, "semantic");
    };
  }, [semanticKey, value]);
  // Expired signals are pruned above, so the resolver sees only live ones. Screens clear their own signals on leave.
  const strip = useMemo(() => resolveContextStrip({ page: context?.page ?? null, lifecycle: context?.lifecycle, facts: context?.strip, signals, online, now: 0 }), [context, signals, online]);
  return (
    <Ctx.Provider value={value}>
      <CanvasAtmosphere mood={moodFor(context?.page)} />
      <StripCtx.Provider value={strip}>{children}</StripCtx.Provider>
      <CreativePalette context={context} onMeTalk={() => setTalk(true)} onCreate={() => setCreating(true)} />
      {createUsed ? <NewCreationSheet open={creating} onOpenChange={setCreating} /> : null}
      {talkUsed ? <MeTalkSheet open={talk} onOpenChange={setTalk} /> : null}
    </Ctx.Provider>
  );
}

/** Where the creator is on this screen. Rendered once per screen; cleared on leave. */
export function PaletteScope({ context }: { context: Omit<PaletteContext, "pathname"> }) {
  const ctx = useContext(Ctx);
  const key = JSON.stringify(context);
  useEffect(() => {
    ctx?.set(JSON.parse(key) as PaletteContext);
    return () => ctx?.set(null);
  }, [ctx, key]);
  return null;
}

type View = "main" | "more" | "global";

function CreativePalette({ context, onMeTalk, onCreate }: { context: PaletteContext | null; onMeTalk: () => void; onCreate: () => void }) {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>("main");
  const onOpenChange = (o: boolean) => {
    setOpen(o);
    if (!o) setView("main");
  };

  const flags = useFeatures();
  const main: PaletteModel = context ? resolvePalette({ ...context, flags, pathname }) : globalPalette(pathname);
  const model = view === "more" ? { ...main, primary: main.more, title: main.title ? `More for ${main.title.replace(/^This /, "this ")}` : "More" } : view === "global" ? globalPalette(pathname) : main;

  const leaf = (x: PaletteItem): LeafItem => {
    const Icon = x.icon ? ICONS[x.icon] : null;
    const sub = x.target.kind === "command" && (x.target.command === "global" || x.target.command === "more" || x.target.command === "back");
    return {
      key: x.id,
      label: x.label,
      hint: x.hint,
      current: x.current,
      keepOpen: sub,
      icon: Icon ? <Icon className="size-5" /> : undefined,
      onSelect: () => {
        if (x.target.kind === "route") {
          // A tool on this very page (#craft, #aloud, #creativemind): set the hash so the page hears it and opens it.
          const [path, hash] = x.target.href.split("#");
          if (hash && path === pathname) {
            window.location.hash = hash;
            return;
          }
          return router.push(x.target.href);
        }
        if (x.target.command === "metalk") return onMeTalk();
        // Create shows every format at once in its own sheet (owner, 2 Oct 2026).
        if (x.target.command === "create-menu") return onCreate();
      },
    };
  };
  const nav = (id: string, label: string, icon: PaletteIcon, to: View, hint?: string): LeafItem => {
    const Icon = ICONS[icon];
    return { key: id, label, hint, quiet: true, keepOpen: true, icon: <Icon className="size-5" />, onSelect: () => setView(to) };
  };

  // Music only as a quiet, contextual leaf (music-player §16): "Set the mood", or what's playing once it is.
  const sound = useSoundtrack();
  const music: LeafItem[] = sound
    ? [
        {
          key: "music",
          label: sound.current ? `${MOOD_LABEL[sound.state.mood]} · ${sound.current.title}` : "Set the mood",
          hint: sound.current ? "CreativeRadio · change mood, pause or skip" : "CreativeRadio · music for your creativity",
          quiet: true,
          icon: <Music2 className="size-5" />,
          onSelect: () => sound.openPanel("songs"),
        },
      ]
    : [];
  const extras: LeafItem[] =
    view === "main"
      ? [...(main.more.length ? [nav("more", "More…", "more", "more")] : []), ...music, ...(main.global ? [] : [nav("goto", "Go to…", "go", "global", "Home, Materials, Huddles…")])]
      : [nav("back", "Back", "back", "main")];
  const groups: PaletteGroup[] = [
    { key: view, label: model.title ?? undefined, srLabel: model.global ? "Destinations" : undefined, items: model.primary.map(leaf) },
    ...(extras.length ? [{ key: "palette-nav", srLabel: "More options", items: extras }] : []),
  ];
  const count = model.primary.length;
  return <Palette groups={groups} open={open} onOpenChange={onOpenChange} announce={`${view === "main" ? "Creative Palette opened" : (model.title ?? "Destinations")}. ${count} ${count === 1 ? "action" : "actions"} available.`} />;
}
