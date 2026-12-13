import { decodeBase64, encodeBase64 } from "./base64";

describe("base64", () => {
  it("日本語を往復できる", () => {
    const text = "<p>翻訳 ✓ 𠮷</p>\n";
    expect(decodeBase64(encodeBase64(text))).toBe(text);
  });

  it("GitHub が返す改行入りの base64 を読める", () => {
    expect(decodeBase64("44GC\n44GE\n")).toBe("あい");
  });
});
