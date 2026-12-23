"use client";
import { Button } from "@wonder/ui";
import { Printer } from "lucide-react";
import { useEffect } from "react";

export function PrintButton() {
  // Only the book is printed, however printing starts (this button, or the browser's own menu).
  useEffect(() => {
    document.body.classList.add("printing-book");
    return () => document.body.classList.remove("printing-book");
  }, []);
  return (
    <Button size="sm" onClick={() => window.print()}>
      <Printer className="size-4" aria-hidden /> Print or save as PDF
    </Button>
  );
}
