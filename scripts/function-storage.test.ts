import { expect, it } from "vitest";
// @ts-expect-error plain JavaScript, run by hand and by the daily check
import { storedBytes } from "./function-storage.mjs";

it("counts a function once however many addresses share it, and once for each region it runs in", () => {
  const app = { size: 100, lambda: { functionName: "app", deployedTo: ["bom1"] } };
  const proxy = { size: 10, lambda: { functionName: "proxy", deployedTo: ["bom1", "fra1", "iad1"] } };
  expect(storedBytes({ builds: [{ output: [{ path: "a", ...app }, { path: "b", ...app }, { path: "_middleware", ...proxy }, { path: "logo.png", size: 5000 }] }] })).toBe(130);
});
