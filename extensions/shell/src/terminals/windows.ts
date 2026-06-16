import { exec } from "child_process";

import type { WindowsTerminalKey } from "./types";

const isWindows = process.platform === "win32";
const envProgramFiles = "${env:ProgramFiles}";
const envProgramFilesX86 = "${env:ProgramFiles(x86)}";
const envLocalAppData = "${env:LocalAppData}";

const encodePowerShellString = (command: string) => Buffer.from(command, "utf16le").toString("base64");
const escapeForPowerShellSingleQuotes = (command: string) => command.replaceAll("'", "''");
const getPowerShellArgumentList = (escapedCommand: string) =>
  `'-NoLogo','-NoProfile','-NoExit','-Command','${escapedCommand}'`;

export const runDetachedPowerShellScript = (script: string) => {
  if (!isWindows) {
    return;
  }

  exec(`powershell -NoLogo -NoProfile -ExecutionPolicy Bypass -EncodedCommand ${encodePowerShellString(script)}`);
};

export const runInPowerShellConsole = (command: string) => {
  const escaped = escapeForPowerShellSingleQuotes(command);
  runDetachedPowerShellScript(`Start-Process PowerShell -ArgumentList ${getPowerShellArgumentList(escaped)}`);
};

export const runInCommandPrompt = (command: string) => {
  const escaped = escapeForPowerShellSingleQuotes(command);
  runDetachedPowerShellScript(`Start-Process cmd -ArgumentList '/d','/k','${escaped}'`);
};

export const runInPowerShell7Console = (command: string) => {
  const escaped = escapeForPowerShellSingleQuotes(command);
  runDetachedPowerShellScript(`
    $candidatePaths = @(
      "${envProgramFiles}\\PowerShell\\7\\pwsh.exe",
      "${envProgramFiles}\\PowerShell\\7-preview\\pwsh.exe",
      "${envProgramFilesX86}\\PowerShell\\7\\pwsh.exe",
      "${envLocalAppData}\\Microsoft\\WindowsApps\\pwsh.exe"
    )
    $pwshExecutable = $candidatePaths | Where-Object { Test-Path $_ } | Select-Object -First 1
    if (-not $pwshExecutable) {
      $pwshCommand = Get-Command pwsh -ErrorAction SilentlyContinue
      if ($pwshCommand) {
        $pwshExecutable = $pwshCommand.Source
      }
    }
    if ($pwshExecutable) {
      Start-Process -FilePath $pwshExecutable -ArgumentList ${getPowerShellArgumentList(escaped)}
    } else {
      Start-Process PowerShell -ArgumentList ${getPowerShellArgumentList(escaped)}
    }
  `);
};

export const WINDOWS_RUNNERS: Record<WindowsTerminalKey, { label: string; run: (command: string) => void }> = {
  powershell: {
    label: "PowerShell",
    run: runInPowerShellConsole,
  },
  powershell7: {
    label: "PowerShell 7",
    run: runInPowerShell7Console,
  },
  commandprompt: {
    label: "Command Prompt",
    run: runInCommandPrompt,
  },
};

export const WINDOWS_ACTION_ORDER: WindowsTerminalKey[] = ["powershell7", "powershell", "commandprompt"];

export const getWindowsRunner = (type: string) =>
  WINDOWS_RUNNERS[type as WindowsTerminalKey]?.run ?? WINDOWS_RUNNERS.powershell.run;
export const getWindowsDisplayName = (type: string) =>
  WINDOWS_RUNNERS[type as WindowsTerminalKey]?.label ?? WINDOWS_RUNNERS.powershell.label;
