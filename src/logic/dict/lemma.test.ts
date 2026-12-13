import { lemmaCandidates } from "./lemma";

describe("lemmaCandidates", () => {
  it.each([
    ["Provides", "provide"],
    ["patterns", "pattern"],
    ["properties", "property"],
    ["boxes", "box"],
    ["stopped", "stop"],
    ["activated", "activate"],
    ["announced", "announce"],
    ["running", "run"],
    ["making", "make"],
    ["applied", "apply"],
    ["easier", "easy"],
    ["user's", "user"],
    ["automatically", "automatical"],
  ])("%s の候補に %s が入る", (word, lemma) => {
    expect(lemmaCandidates(word)).toContain(lemma);
  });

  it("先頭は小文字にした入力そのもの", () => {
    expect(lemmaCandidates("Access")[0]).toBe("access");
  });
});
