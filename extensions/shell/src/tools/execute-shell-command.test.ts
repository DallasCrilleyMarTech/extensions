import { describe, expect, it, vi } from "vitest";

const { askMock, runShellCommandMock } = vi.hoisted(() => ({
  askMock: vi.fn(),
  runShellCommandMock: vi.fn(),
}));

vi.mock("../lib/run-shell-command", () => ({
  runShellCommand: runShellCommandMock,
}));

vi.mock("@raycast/api", () => ({
  AI: {
    ask: askMock,
  },
}));

import executeShellCommand, { confirmation } from "./execute-shell-command";

describe("execute-shell-command tool", () => {
  it("appends the timeout marker exactly", async () => {
    runShellCommandMock.mockResolvedValue({
      stdout: "",
      stderr: "problem",
      combinedOutput: "problem",
      exitCode: null,
      timedOut: true,
      truncated: false,
      terminationSignal: "SIGTERM",
    });

    await expect(executeShellCommand({ command: "sleep 35" })).resolves.toEqual({
      stdout: "",
      stderr: "problem\n[command timed out after 30000ms]",
    });
  });

  it("appends the truncation marker exactly", async () => {
    runShellCommandMock.mockResolvedValue({
      stdout: "trimmed stdout",
      stderr: "trimmed stderr",
      combinedOutput: "trimmed stdouttrimmed stderr",
      exitCode: 0,
      timedOut: false,
      truncated: true,
      terminationSignal: null,
    });

    await expect(executeShellCommand({ command: "cat huge.log" })).resolves.toEqual({
      stdout: "trimmed stdout",
      stderr: "trimmed stderr\n[output truncated at 65536 bytes]",
    });
  });

  it("adds an exit-code marker when stderr is otherwise empty", async () => {
    runShellCommandMock.mockResolvedValue({
      stdout: "",
      stderr: "",
      combinedOutput: "",
      exitCode: 3,
      timedOut: false,
      truncated: false,
      terminationSignal: null,
    });

    await expect(executeShellCommand({ command: "false" })).resolves.toEqual({
      stdout: "",
      stderr: "[process exited with code 3]",
    });
  });

  it("throws setup failures instead of returning fake success", async () => {
    runShellCommandMock.mockResolvedValue({
      stdout: "",
      stderr: "spawn failed",
      combinedOutput: "spawn failed",
      exitCode: null,
      timedOut: false,
      truncated: false,
      terminationSignal: null,
    });

    await expect(executeShellCommand({ command: "demo" })).rejects.toThrow("spawn failed");
  });

  it("preserves confirmation safe behavior", async () => {
    askMock.mockResolvedValue("safe");

    await expect(confirmation({ command: "ls" })).resolves.toBeUndefined();
  });
});
