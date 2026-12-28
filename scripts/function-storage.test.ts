import { expect, it } from "vitest";
// @ts-expect-error plain JavaScript, run by hand and by the daily check
import { everyVersion, storedBytes } from "./function-storage.mjs";

it("counts a function once however many addresses share it, and once for each region it runs in", () => {
  const app = { size: 100, lambda: { functionName: "app", deployedTo: ["bom1"] } };
  const proxy = { size: 10, lambda: { functionName: "proxy", deployedTo: ["bom1", "fra1", "iad1"] } };
  expect(storedBytes({ builds: [{ output: [{ path: "a", ...app }, { path: "b", ...app }, { path: "_middleware", ...proxy }, { path: "logo.png", size: 5000 }] }] })).toBe(130);
});

it("counts the versions on every page", async () => {
  const pages: Record<string, object> = { first: { deployments: [{ uid: "c" }, { uid: "b" }], pagination: { next: 7 } }, 7: { deployments: [{ uid: "a" }], pagination: { next: null } } };
  expect(await everyVersion(async (until?: number) => pages[until ?? "first"])).toEqual([{ uid: "c" }, { uid: "b" }, { uid: "a" }]);
});
