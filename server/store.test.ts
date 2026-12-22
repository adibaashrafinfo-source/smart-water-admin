// @vitest-environment node
import { describe, expect, it } from "vitest";
import { assignSeq, flattenDb } from "./mysql-store";
import { hashPassword, verifyPassword } from "./passwords";
import { sniffMime } from "./media";
import type { MockDBShape } from "../src/api/mock/model";

type State = Map<string, { seq: number; json: string }>;
const stateOf = (pks: string[], seqs: number[]): State => new Map(pks.map((pk, i) => [pk, { seq: seqs[i]!, json: pk }]));
/** Apply assignSeq and return the pks in the order the database would return them (ORDER BY seq). */
function dbOrder(pks: string[], old: State | undefined): { order: string[]; seqs: number[] } {
  const { seqs } = assignSeq(pks, old);
  return { order: pks.map((pk, i) => ({ pk, s: seqs[i]! })).sort((a, b) => a.s - b.s).map((x) => x.pk), seqs };
}

describe("row order in MySQL (seq)", () => {
  it("numbers a new collection in order", () => {
    const { order } = dbOrder(["a", "b", "c"], undefined);
    expect(order).toEqual(["a", "b", "c"]);
  });

  it("a new row at the front (audit log style unshift) does not rewrite old rows", () => {
    const first = dbOrder(["a", "b", "c"], undefined);
    const old = stateOf(["a", "b", "c"], first.seqs);
    const next = assignSeq(["z", "a", "b", "c"], old);
    expect(next.seqs.slice(1)).toEqual(first.seqs); // a, b, c keep their numbers
    expect(next.seqs[0]).toBeLessThan(first.seqs[0]!);
  });

  it("append and insert in the middle keep every other row untouched", () => {
    const first = dbOrder(["a", "b", "c"], undefined);
    const old = stateOf(["a", "b", "c"], first.seqs);
    const mid = assignSeq(["a", "x", "b", "c", "d"], old);
    expect(mid.seqs[0]).toBe(first.seqs[0]);
    expect(mid.seqs[2]).toBe(first.seqs[1]);
    expect(mid.seqs[3]).toBe(first.seqs[2]);
    expect(mid.seqs[0]! < mid.seqs[1]! && mid.seqs[1]! < mid.seqs[2]!).toBe(true);
    expect(mid.seqs[4]).toBeGreaterThan(first.seqs[2]!);
  });

  it("a reordered list comes back in the new order", () => {
    const first = dbOrder(["a", "b", "c", "d"], undefined);
    const old = stateOf(["a", "b", "c", "d"], first.seqs);
    const { order } = dbOrder(["d", "b", "a", "c"], old);
    expect(order).toEqual(["d", "b", "a", "c"]);
  });

  it("many insertions at the same spot never collide, even after renumbering", () => {
    let pks = ["a", "z"];
    let state: State | undefined;
    for (let i = 0; i < 60; i++) {
      const { seqs } = assignSeq(pks, state);
      state = stateOf(pks, seqs);
      pks = [pks[0]!, `n${i}`, ...pks.slice(1)]; // always insert right after "a"
      const check = dbOrder(pks, state);
      expect(check.order).toEqual(pks);
      expect(new Set(check.seqs).size).toBe(pks.length);
      state = stateOf(pks, check.seqs);
    }
  });
});

describe("flattenDb", () => {
  const db = {
    version: 1,
    users: [{ id: "u1", email: "a@b.c" }],
    role_permissions: [{ role: "admin", resource: "crm" }, { role: "admin", resource: "crm" }],
    counters: { "INV-2026": 3 },
    company: { name: "UH", units: ["Piece", "Bag"] },
    cms: { pages: [{ id: "home" }], settings: { draft: {} } },
    empty: [],
  } as unknown as MockDBShape;

  it("turns arrays into tables, objects into key/value rows and keeps empty arrays", () => {
    const { flat, registry } = flattenDb(db);
    expect(flat.tables.map((t) => t.table).sort()).toEqual(["uh_cms__pages", "uh_company__units", "uh_empty", "uh_role_permissions", "uh_users"]);
    expect(registry.arrays).toContain("empty");
    expect(registry.objects.sort()).toEqual(["cms", "company", "counters"]);
    expect(flat.kv.get("v:version")).toBe("1");
    expect(flat.kv.get("o:counters:INV-2026")).toBe("3");
    expect(flat.kv.get("o:cms:settings")).toBe('{"draft":{}}');
  });

  it("rows without an id get a stable key, duplicates stay distinct", () => {
    const t = flattenDb(db).flat.tables.find((x) => x.table === "uh_role_permissions")!;
    expect(new Set(t.pks).size).toBe(2);
    const again = flattenDb(db).flat.tables.find((x) => x.table === "uh_role_permissions")!;
    expect(again.pks).toEqual(t.pks);
  });
});

describe("passwords", () => {
  it("verifies the right password and refuses everything else", async () => {
    const h = await hashPassword("Correct Horse 9!");
    expect(h.startsWith("scrypt$")).toBe(true);
    expect(await verifyPassword(h, "Correct Horse 9!")).toBe(true);
    expect(await verifyPassword(h, "correct horse 9!")).toBe(false);
    expect(await verifyPassword("", "")).toBe(false);
    expect(await verifyPassword("plain-text", "plain-text")).toBe(false);
  });
});

describe("upload sniffing", () => {
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  it("recognises real files by their first bytes", () => {
    expect(sniffMime(png)).toBe("image/png");
    expect(sniffMime(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(20)]))).toBe("image/jpeg");
    expect(sniffMime(Buffer.from("%PDF-1.7\n1 0 obj\n"))).toBe("application/pdf");
    expect(sniffMime(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>'))).toBe("image/svg+xml");
  });
  it("refuses scripts, disguised files and unsafe SVG", () => {
    expect(sniffMime(Buffer.from("<script>alert(1)</script>   "))).toBeNull();
    expect(sniffMime(Buffer.from("MZ\x90\x00\x03\x00\x00\x00 not an image at all"))).toBeNull();
    expect(sniffMime(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'))).toBeNull();
    expect(sniffMime(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>'))).toBeNull();
    expect(sniffMime(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><a href="javascript:alert(1)"><rect/></a></svg>'))).toBeNull();
  });
});
