"use client";
import { Maximize2, Minimize2, X } from "lucide-react";
import { Dialog as D, DropdownMenu as M, Popover as P, Switch as S, Tabs as T } from "radix-ui";
import * as React from "react";
import { cn } from "../cn";
import { Button } from "./button";
import { KitArt } from "./brand";
import type { KitAsset } from "../brand/kit";

export const Dialog = D.Root;
export const DialogTrigger = D.Trigger;
export const DialogClose = D.Close;

/** Accessible dialog; on small screens it becomes a bottom sheet. */
/**
 * A dialog — a bottom sheet on phones, centred from `sm`. Creative sheets may carry one small Vector Kit painting beside
 * the title (`art`); functional and warning dialogs stay plain. A `full` one may be `expandable`: from `sm`, where it is a
 * card, a control beside Close makes it fill the window and back (on a phone it already does). Escape leaves that first.
 */
export function DialogContent({ title, description, children, className, wide, art, full, expandable }: { title: string; description?: string; children: React.ReactNode; className?: string; wide?: boolean; art?: KitAsset; full?: boolean; expandable?: boolean }) {
  const [expanded, setExpanded] = React.useState(false);
  const filled = Boolean(full && expandable && expanded);
  return (
    <D.Portal>
      <D.Overlay className="fixed inset-0 z-50 bg-navy/30 backdrop-blur-[2px] motion-safe:data-[state=open]:animate-[fade-in_150ms_ease-out]" />
      <D.Content
        onEscapeKeyDown={(e) => {
          if (!filled || !window.matchMedia("(min-width: 40rem)").matches) return;
          e.preventDefault();
          setExpanded(false);
        }}
        className={cn(
          "fixed z-50 flex flex-col overflow-hidden bg-surface shadow-2xl focus:outline-none",
          // `full`: on a phone the whole screen, no edges (a writing surface); from `sm` up the usual centred card.
          full ? cn("inset-0 h-dvh", !filled && "sm:max-h-[88dvh]") : "max-h-[88dvh] inset-x-0 bottom-0 rounded-t-3xl",
          !filled && "sm:inset-auto sm:left-1/2 sm:top-1/2 sm:w-[calc(100%-2rem)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl",
          full && !filled && "sm:h-auto",
          !filled && (wide ? "sm:max-w-2xl" : "sm:max-w-lg"),
          className,
        )}
      >
        <div className={cn("flex items-start justify-between gap-4 px-5", full ? "items-center pb-1 pt-[max(0.5rem,env(safe-area-inset-top))]" : "border-b border-border-soft pb-3 pt-5")}>
          {art && !full ? <KitArt art={art} sizes="3rem" className="-my-1 h-10 w-auto shrink-0" /> : null}
          <div className="min-w-0 flex-1">
            <D.Title className="text-lg font-semibold text-ink">{title}</D.Title>
            {description ? <D.Description className="mt-0.5 text-sm text-ink-muted">{description}</D.Description> : <D.Description className="sr-only">{title}</D.Description>}
          </div>
          {full && expandable ? (
            <button
              type="button"
              aria-label={filled ? "Exit full screen" : "Full screen"}
              // Focus stays where it was, so the next key typed still lands in the note.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setExpanded(!filled)}
              className="-mr-4 -mt-1 hidden size-11 items-center justify-center rounded-full text-ink-muted hover:bg-black/5 sm:inline-flex"
            >
              {filled ? <Minimize2 className="size-[18px]" aria-hidden /> : <Maximize2 className="size-[18px]" aria-hidden />}
            </button>
          ) : null}
          <D.Close aria-label="Close" className="-mr-2 -mt-1 inline-flex size-11 items-center justify-center rounded-full text-ink-muted hover:bg-black/5">
            <X className="size-5" aria-hidden />
          </D.Close>
        </div>
        <div className={cn("overflow-y-auto px-5 pb-[max(1rem,env(safe-area-inset-bottom))]", full ? "flex min-h-0 flex-1 flex-col pt-1" : "pt-4", filled && "sm:mx-auto sm:w-full sm:max-w-3xl sm:pt-6")}>{children}</div>
      </D.Content>
    </D.Portal>
  );
}

/** Confirmation for destructive or consequential actions. */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  body,
  confirmLabel,
  onConfirm,
  destructive,
  busy,
  disabled,
  children,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  body: string;
  confirmLabel: string;
  onConfirm: () => void;
  destructive?: boolean;
  busy?: boolean;
  /** Something in `children` has to be answered first. */
  disabled?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={title}>
        <p className="text-[15px] leading-relaxed text-ink-muted">{body}</p>
        {children}
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant={destructive ? "danger" : "primary"} loading={busy} disabled={disabled} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function Tabs({ value, onValueChange, defaultValue, children, className }: { value?: string; onValueChange?: (v: string) => void; defaultValue?: string; children: React.ReactNode; className?: string }) {
  return (
    <T.Root value={value} onValueChange={onValueChange} defaultValue={defaultValue} className={className}>
      {children}
    </T.Root>
  );
}

export function TabList({ children, label, className }: { children: React.ReactNode; label: string; className?: string }) {
  return (
    <T.List aria-label={label} className={cn("-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none]", className)}>
      {children}
    </T.List>
  );
}

export function Tab({ value, children, className }: { value: string; children: React.ReactNode; className?: string }) {
  return (
    <T.Trigger
      value={value}
      className={cn(
        "inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-sm text-ink-muted transition-colors hover:bg-black/[0.04]",
        "data-[state=active]:bg-accent data-[state=active]:font-medium data-[state=active]:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
        className,
      )}
    >
      {children}
    </T.Trigger>
  );
}

export const TabPanel = ({ value, children, className }: { value: string; children: React.ReactNode; className?: string }) => (
  <T.Content value={value} className={cn("mt-4 focus-visible:outline-none", className)}>
    {children}
  </T.Content>
);

export function Switch({ checked, onCheckedChange, label, disabled, id }: { checked: boolean; onCheckedChange: (v: boolean) => void; label: string; disabled?: boolean; id?: string }) {
  return (
    <S.Root
      id={id}
      checked={checked}
      onCheckedChange={onCheckedChange}
      disabled={disabled}
      aria-label={label}
      className="relative inline-flex h-7 w-12 shrink-0 items-center rounded-full bg-[#d8d3cc] transition-colors data-[state=checked]:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50"
    >
      <S.Thumb className="block size-5 translate-x-1 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-6" />
    </S.Root>
  );
}

export const Menu = M.Root;
export const MenuTrigger = M.Trigger;
/** Never taller than the screen: on a short one (a phone on its side) the menu scrolls, so its last item can be reached. */
export function MenuContent({ children, align = "end", className }: { children: React.ReactNode; align?: "start" | "end"; className?: string }) {
  return (
    <M.Portal>
      <M.Content align={align} sideOffset={6} collisionPadding={8} className={cn("z-50 max-h-[var(--radix-dropdown-menu-content-available-height)] min-w-48 overflow-y-auto overscroll-contain rounded-2xl border border-border-soft bg-surface p-1.5 shadow-xl", className)}>
        {children}
      </M.Content>
    </M.Portal>
  );
}
/** A quiet group heading inside a menu (uppercase, 11px), never focusable. */
export function MenuLabel({ children }: { children: React.ReactNode }) {
  return <M.Label className="px-3 pb-0.5 pt-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-subtle">{children}</M.Label>;
}
export function MenuSeparator() {
  return <M.Separator className="my-1 h-px bg-border-soft" />;
}
export function MenuItem({ children, onSelect, destructive, className }: { children: React.ReactNode; onSelect?: () => void; destructive?: boolean; className?: string }) {
  return (
    <M.Item
      onSelect={onSelect}
      className={cn("flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl px-3 text-sm outline-none data-[highlighted]:bg-surface-muted", destructive ? "text-danger" : "text-ink", className)}
    >
      {children}
    </M.Item>
  );
}

export const Popover = P.Root;
export const PopoverTrigger = P.Trigger;
export const PopoverClose = P.Close;
/** Anchored panel for small, non-modal surfaces (e.g. notifications). Fits a 360px viewport. */
export function PopoverContent({ children, label, align = "end", className }: { children: React.ReactNode; label: string; align?: "start" | "end"; className?: string }) {
  return (
    <P.Portal>
      <P.Content
        align={align}
        sideOffset={6}
        collisionPadding={12}
        aria-label={label}
        className={cn("z-50 w-[min(24rem,calc(100vw-24px))] rounded-2xl border border-border-soft bg-surface p-2 shadow-xl outline-none", className)}
      >
        {children}
      </P.Content>
    </P.Portal>
  );
}
