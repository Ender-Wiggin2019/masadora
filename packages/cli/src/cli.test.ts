import { describe, expect, it } from "vitest";
import { parseWebpHeader } from "./art-tools.js";

describe("masadora CLI WebP header parser", () => {
  it("parses VP8X dimensions and alpha flag", () => {
    const buf = Buffer.alloc(32);
    buf.write("RIFF", 0, "ascii");
    buf.write("WEBP", 8, "ascii");
    buf.write("VP8X", 12, "ascii");
    buf.writeUInt8(0x10, 20); // alpha bit set
    buf.writeUIntLE(559, 24, 3); // width - 1 => 560
    buf.writeUIntLE(839, 27, 3); // height - 1 => 840
    expect(parseWebpHeader(buf)).toEqual({ width: 560, height: 840, hasAlpha: true });
  });

  it("rejects non-WebP buffers", () => {
    expect(parseWebpHeader(Buffer.from("not a webp"))).toBeNull();
  });
});
