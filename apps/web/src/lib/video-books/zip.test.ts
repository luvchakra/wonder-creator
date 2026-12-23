import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { openZip } from "./zip";

const zip = (bytes: Uint8Array) => new Blob([bytes as Uint8Array<ArrayBuffer>]);
const bytes = () => zipSync({ "book.json": strToU8('{"title":"लैंप"}'.repeat(50)), "files/0001.jpg": [new Uint8Array([1, 2, 3]), { level: 0 }] });

describe("openZip", () => {
  it("reads packed and stored files", async () => {
    const e = await openZip(zip(bytes()));
    expect([...e.keys()]).toEqual(["book.json", "files/0001.jpg"]);
    expect(await (await e.get("book.json")!.read()).text()).toBe('{"title":"लैंप"}'.repeat(50));
    expect(new Uint8Array(await (await e.get("files/0001.jpg")!.read()).arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
  });

  it("refuses what isn't a zip, or is cut short", async () => {
    await expect(openZip(zip(strToU8("hello")))).rejects.toThrow("saved reference book");
    await expect(openZip(zip(bytes().slice(200)))).rejects.toThrow("saved reference book");
  });

  it("stops a file that unpacks to more than it says", async () => {
    const b = bytes();
    const at = b.findIndex((_, i) => b[i] === 0x50 && b[i + 1] === 0x4b && b[i + 2] === 1 && b[i + 3] === 2);
    new DataView(b.buffer).setUint32(at + 24, 10, true);
    await expect((await openZip(zip(b))).get("book.json")!.read()).rejects.toThrow("saved reference book");
  });
});
