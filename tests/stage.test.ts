import { expect, it } from "vitest";
import { standings, projectEntry } from "../src/services/stage";
import {
  addEntry,
  beginEntry,
  blankSession,
  finishEntry,
} from "../src/domain/session";
it("ranks only actual scores and applies shared position for ties", () => {
  const s = blankSession(),
    song = { id: "fakeVideo01", title: "Faixa fictícia" };
  for (const [id, score] of [
    ["a", 90],
    ["b", 90],
    ["c", 80],
    ["d", null],
  ] as const) {
    addEntry(s, id, song, id);
    beginEntry(s, id);
    finishEntry(
      s,
      score,
      false,
      id === "a" ? { source: "audience", votes: 2 } : undefined,
    );
  }
  expect(standings(s.entries)).toEqual([
    {
      id: "a",
      singer: "a",
      score: 90,
      position: 1,
      source: "audience",
      votes: 2,
    },
    { id: "b", singer: "b", score: 90, position: 1, source: "manual" },
    { id: "c", singer: "c", score: 80, position: 3, source: "manual" },
  ]);
  expect(projectEntry(s.entries[0]!)).toEqual({
    id: "a",
    singer: "a",
    title: song.title,
    videoId: song.id,
  });
});
