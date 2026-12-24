"use client";
import { createContext, useContext } from "react";

/** The signed-in creator's id, for things kept on this device that belong to one account (never for access checks). */
const Ctx = createContext<string>("");

export function ViewerProvider({ id, children }: { id: string; children: React.ReactNode }) {
  return <Ctx.Provider value={id}>{children}</Ctx.Provider>;
}

export const useViewerId = () => useContext(Ctx);
