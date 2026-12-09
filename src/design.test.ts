import { describe, expect, it } from "vitest";
import { defaultDesign, readDesign, writeDesign } from "./design.ts";

describe("design params", () => {
  it("writes only changed fields and reads them back", () => {
    const base = defaultDesign("spotify");
    const changed = { ...base, template: "quote", font: "newsreader", bg: "#9d0037" } as const;
    const params = new URLSearchParams();
    writeDesign(params, changed, base);
    expect(params.toString()).toBe("tpl=quote&f=newsreader&bg=9d0037");

    const { design, explicit } = readDesign(params, base);
    expect(design).toEqual(changed);
    expect([...explicit].sort()).toEqual(["bg", "font", "template"]);
  });

  it("ignores unknown values", () => {
    const base = defaultDesign("youtube");
    const { design } = readDesign(new URLSearchParams("tpl=hologram&bg=zzz&lb=none"), base);
    expect(design).toEqual({ ...base, label: "none" });
  });

  it("gives Deezer search results and custom songs no platform label", () => {
    expect(defaultDesign("deezer").label).toBe("none");
    expect(defaultDesign("custom").label).toBe("none");
    expect(defaultDesign("spotify").label).toBe("spotify");
  });
});
