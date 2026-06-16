import { describe, expect, it } from "vitest";

import { buildCommandSections, matchesCommandQuery, rankCommandEntries } from "./command-search";

describe("matchesCommandQuery", () => {
  it("treats whitespace-only queries as empty", () => {
    expect(matchesCommandQuery("git status", "   ")).toBe(true);
  });
});

describe("rankCommandEntries", () => {
  it("orders exact matches before prefix and substring matches", () => {
    const ranked = rankCommandEntries(
      [
        { command: "git st", source: "history", recencyIndex: 2 },
        { command: "git status", source: "recent", recencyIndex: 1 },
        { command: "my git status wrapper", source: "history", recencyIndex: 0 },
      ],
      "git status"
    );

    expect(ranked.map((entry) => entry.command)).toEqual(["git status", "my git status wrapper"]);
  });

  it("prefers recent entries over history within the same score bucket", () => {
    const ranked = rankCommandEntries(
      [
        { command: "npm run build", source: "history", recencyIndex: 0 },
        { command: "npm run build", source: "recent", recencyIndex: 3 },
      ],
      "npm run"
    );

    expect(ranked.map((entry) => entry.source)).toEqual(["recent", "history"]);
  });
});
describe("buildCommandSections", () => {
  it("keeps the new command section even when recent history duplicates exist", () => {
    const sections = buildCommandSections({
      query: "git status",
      recentlyUsed: ["git status", "git status --short"],
      history: ["git status", "git status --short", "git stash"],
    });

    expect(sections).toEqual([
      { category: "New command", items: ["git status"] },
      { category: "Raycast History", items: ["git status", "git status --short"] },
    ]);
  });

  it("deduplicates shell history entries that already exist in recent history", () => {
    const sections = buildCommandSections({
      query: "npm run build",
      recentlyUsed: ["npm run build", "npm run dev"],
      history: ["npm run build", "npm run build --watch", "echo done"],
    });

    expect(sections).toEqual([
      { category: "New command", items: ["npm run build"] },
      { category: "Raycast History", items: ["npm run build"] },
      { category: "Shell History", items: ["npm run build --watch"] },
    ]);
  });

  it("preserves empty-query section order", () => {
    const sections = buildCommandSections({
      query: "   ",
      recentlyUsed: ["git status"],
      history: ["npm run build"],
    });

    expect(sections).toEqual([
      { category: "Raycast History", items: ["git status"] },
      { category: "Shell History", items: ["npm run build"] },
    ]);
  });
});
