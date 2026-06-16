import { describe, expect, it, vi } from "vitest";

const { macRunnerMocks, windowsRunnerMocks } = vi.hoisted(() => ({
  macRunnerMocks: {
    runInGhostty: vi.fn(),
    runInIterm: vi.fn(),
    runInKitty: vi.fn(),
    runInTerminal: vi.fn(),
    runInWarp: vi.fn(),
  },
  windowsRunnerMocks: {
    powershell: vi.fn(),
    powershell7: vi.fn(),
    commandprompt: vi.fn(),
  },
}));

vi.mock("fs", () => ({
  default: {
    existsSync: (path: string) => path !== "/Applications/Warp.app",
  },
}));

vi.mock("./macos", () => macRunnerMocks);

vi.mock("./windows", () => ({
  WINDOWS_ACTION_ORDER: ["powershell7", "powershell", "commandprompt"],
  WINDOWS_RUNNERS: {
    powershell: { label: "PowerShell", run: windowsRunnerMocks.powershell },
    powershell7: { label: "PowerShell 7", run: windowsRunnerMocks.powershell7 },
    commandprompt: { label: "Command Prompt", run: windowsRunnerMocks.commandprompt },
  },
  getWindowsDisplayName: (type: string) =>
    ({
      powershell: "PowerShell",
      powershell7: "PowerShell 7",
      commandprompt: "Command Prompt",
    }[type] ?? "PowerShell"),
  getWindowsRunner: (type: string) =>
    windowsRunnerMocks[type as keyof typeof windowsRunnerMocks] ?? windowsRunnerMocks.powershell,
}));

import {
  getAvailableActionTerminalOptions,
  getMacTerminalOptions,
  getPreferredTerminalKey,
  getWindowsTerminalOptions,
  selectTerminalOption,
} from "./registry";

describe("getPreferredTerminalKey", () => {
  it("normalizes unknown mac preferences to terminal", () => {
    expect(getPreferredTerminalKey("unknown", false)).toBe("terminal");
  });

  it("normalizes unknown windows preferences to powershell", () => {
    expect(getPreferredTerminalKey("unknown", true)).toBe("powershell");
  });
});

describe("getMacTerminalOptions", () => {
  it("marks Warp unavailable while keeping Terminal available", () => {
    const options = getMacTerminalOptions();

    expect(options.find((option) => option.key === "warp")?.isAvailable).toBe(false);
    expect(options.find((option) => option.key === "terminal")?.isAvailable).toBe(true);
  });
});

describe("selectTerminalOption", () => {
  it("falls back from an unavailable preferred mac app", () => {
    expect(selectTerminalOption("warp", false).key).toBe("ghostty");
  });

  it("keeps the documented windows fallback order", () => {
    expect(getWindowsTerminalOptions().map((option) => option.key)).toEqual([
      "powershell7",
      "powershell",
      "commandprompt",
    ]);
    expect(selectTerminalOption("powershell", true).key).toBe("powershell");
  });
});

describe("getAvailableActionTerminalOptions", () => {
  it("filters unavailable mac apps out of the action list", () => {
    expect(getAvailableActionTerminalOptions(false).map((option) => option.key)).toEqual([
      "ghostty",
      "kitty",
      "iterm",
      "terminal",
    ]);
  });
});
