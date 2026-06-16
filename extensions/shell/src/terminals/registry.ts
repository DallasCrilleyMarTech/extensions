import fs from "fs";

import { runInGhostty, runInIterm, runInKitty, runInTerminal, runInWarp } from "./macos";
import { getWindowsDisplayName, getWindowsRunner, WINDOWS_ACTION_ORDER, WINDOWS_RUNNERS } from "./windows";
import type { MacTerminalKey, TerminalKey, WindowsTerminalKey } from "./types";

const MAC_FALLBACK_ORDER: MacTerminalKey[] = ["ghostty", "warp", "kitty", "iterm", "terminal"];
const WINDOWS_FALLBACK_ORDER: WindowsTerminalKey[] = ["powershell7", "powershell", "commandprompt"];
const MAC_PREFERENCE_KEYS: Record<MacTerminalKey, true> = {
  terminal: true,
  iterm: true,
  kitty: true,
  warp: true,
  ghostty: true,
};

const macInstallState: Record<Exclude<MacTerminalKey, "terminal">, boolean> = {
  iterm: fs.existsSync("/Applications/iTerm.app"),
  kitty: fs.existsSync("/Applications/kitty.app"),
  warp: fs.existsSync("/Applications/Warp.app"),
  ghostty: fs.existsSync("/Applications/Ghostty.app"),
};

export interface TerminalOption {
  key: TerminalKey;
  label: string;
  isAvailable: boolean;
  run: (command: string) => void;
  fileIcon?: string;
}

const MAC_TERMINAL_OPTIONS: TerminalOption[] = [
  {
    key: "ghostty",
    label: "Ghostty.app",
    isAvailable: macInstallState.ghostty,
    run: runInGhostty,
    fileIcon: "/Applications/Ghostty.app",
  },
  {
    key: "warp",
    label: "Warp.app",
    isAvailable: macInstallState.warp,
    run: runInWarp,
    fileIcon: "/Applications/Warp.app",
  },
  {
    key: "kitty",
    label: "kitty.app",
    isAvailable: macInstallState.kitty,
    run: runInKitty,
    fileIcon: "/Applications/kitty.app",
  },
  {
    key: "iterm",
    label: "iTerm.app",
    isAvailable: macInstallState.iterm,
    run: runInIterm,
    fileIcon: "/Applications/iTerm.app",
  },
  {
    key: "terminal",
    label: "Terminal.app",
    isAvailable: true,
    run: runInTerminal,
    fileIcon: "/System/Applications/Utilities/Terminal.app",
  },
];

export function getMacTerminalOptions(): TerminalOption[] {
  return MAC_TERMINAL_OPTIONS;
}

export function getWindowsTerminalOptions(): TerminalOption[] {
  return WINDOWS_ACTION_ORDER.map((key) => ({
    key,
    label: getWindowsDisplayName(key),
    isAvailable: true,
    run: getWindowsRunner(key),
  }));
}

export function getPreferredTerminalKey(preferenceValue: string | undefined, isWindows: boolean): TerminalKey {
  const normalizedValue = preferenceValue?.toLowerCase?.();

  if (isWindows) {
    return normalizedValue && normalizedValue in WINDOWS_RUNNERS
      ? (normalizedValue as WindowsTerminalKey)
      : "powershell";
  }

  return normalizedValue && normalizedValue in MAC_PREFERENCE_KEYS ? (normalizedValue as MacTerminalKey) : "terminal";
}

export function selectTerminalOption(preferredKey: TerminalKey, isWindows: boolean): TerminalOption {
  const options = isWindows ? getWindowsTerminalOptions() : getMacTerminalOptions();
  const optionByKey = Object.fromEntries(options.map((option) => [option.key, option])) as Record<
    TerminalKey,
    TerminalOption | undefined
  >;

  if (isWindows) {
    return (
      optionByKey[preferredKey] ??
      optionByKey.powershell7 ??
      optionByKey.powershell ??
      optionByKey.commandprompt ??
      options[0]
    );
  }

  const preferredOption = optionByKey[preferredKey];
  if (preferredOption?.isAvailable) {
    return preferredOption;
  }

  for (const key of MAC_FALLBACK_ORDER) {
    const fallbackOption = optionByKey[key];
    if (fallbackOption?.isAvailable) {
      return fallbackOption;
    }
  }

  return optionByKey.terminal ?? options[options.length - 1];
}

export const terminalLabelForKey = (key: TerminalKey, isWindows: boolean) =>
  (isWindows ? getWindowsTerminalOptions() : getMacTerminalOptions()).find((option) => option.key === key)?.label;

export const getAvailableActionTerminalOptions = (isWindows: boolean) =>
  isWindows ? getWindowsTerminalOptions() : getMacTerminalOptions().filter((option) => option.isAvailable);

export { WINDOWS_FALLBACK_ORDER };
