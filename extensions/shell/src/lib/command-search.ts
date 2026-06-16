export interface CommandEntry {
  command: string;
  source: "new" | "recent" | "history";
  recencyIndex?: number;
}

const MAX_SECTION_ITEMS = 50;

const normalize = (value: string) => value.trim().toLowerCase();

const getMatchScore = (command: string, query: string) => {
  const normalizedCommand = normalize(command);
  const normalizedQuery = normalize(query);

  if (!normalizedQuery.length) {
    return 0;
  }

  if (normalizedCommand === normalizedQuery) {
    return 3;
  }

  if (normalizedCommand.startsWith(normalizedQuery)) {
    return 2;
  }

  if (normalizedCommand.includes(normalizedQuery)) {
    return 1;
  }

  return -1;
};

const getSourcePriority = (source: CommandEntry["source"]) => {
  switch (source) {
    case "recent":
      return 0;
    case "history":
      return 1;
    default:
      return 2;
  }
};

export function matchesCommandQuery(command: string, query: string): boolean {
  return getMatchScore(command, query) >= 0;
}

export function rankCommandEntries(entries: CommandEntry[], query: string): CommandEntry[] {
  const normalizedQuery = normalize(query);
  const ranked = entries.filter((entry) => matchesCommandQuery(entry.command, normalizedQuery));

  if (!normalizedQuery.length) {
    return ranked.sort((left, right) => {
      const sourceDelta = getSourcePriority(left.source) - getSourcePriority(right.source);
      if (sourceDelta !== 0) {
        return sourceDelta;
      }

      return (left.recencyIndex ?? Number.MAX_SAFE_INTEGER) - (right.recencyIndex ?? Number.MAX_SAFE_INTEGER);
    });
  }

  return ranked.sort((left, right) => {
    const scoreDelta = getMatchScore(right.command, normalizedQuery) - getMatchScore(left.command, normalizedQuery);
    if (scoreDelta !== 0) {
      return scoreDelta;
    }

    const sourceDelta = getSourcePriority(left.source) - getSourcePriority(right.source);
    if (sourceDelta !== 0) {
      return sourceDelta;
    }

    return (left.recencyIndex ?? Number.MAX_SAFE_INTEGER) - (right.recencyIndex ?? Number.MAX_SAFE_INTEGER);
  });
}

export function buildCommandSections(params: {
  query: string;
  recentlyUsed: string[];
  history: string[] | undefined;
}): Array<{ category: string; items: string[] }> {
  const query = params.query.trim();
  const sections: Array<{ category: string; items: string[] }> = [];

  if (query.length > 0) {
    sections.push({
      category: "New command",
      items: [params.query],
    });
  }

  const recentEntries = rankCommandEntries(
    params.recentlyUsed.map((command, recencyIndex) => ({ command, source: "recent" as const, recencyIndex })),
    query
  );
  if (recentEntries.length > 0) {
    sections.push({
      category: "Raycast History",
      items: recentEntries.slice(0, MAX_SECTION_ITEMS).map((entry) => entry.command),
    });
  }

  const recentCommands = new Set(params.recentlyUsed);
  const historyEntries = rankCommandEntries(
    (params.history ?? [])
      .filter((command) => !recentCommands.has(command))
      .map((command, recencyIndex) => ({ command, source: "history" as const, recencyIndex })),
    query
  );
  if (historyEntries.length > 0) {
    sections.push({
      category: "Shell History",
      items: historyEntries.slice(0, MAX_SECTION_ITEMS).map((entry) => entry.command),
    });
  }

  return sections;
}
