import { PassThrough } from "stream";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ChildProcessWithoutNullStreams } from "child_process";

const { getCachedEnvMock, spawnMock } = vi.hoisted(() => ({
  getCachedEnvMock: vi.fn(),
  spawnMock: vi.fn(),
}));

vi.mock("./shell-environment", () => ({
  getCachedEnv: getCachedEnvMock,
}));

vi.mock("child_process", () => ({
  spawn: spawnMock,
}));

import { runShellCommand } from "./run-shell-command";

const flushMicrotasks = async () => {
  await Promise.resolve();
};

const createChild = () => {
  const stdout = new PassThrough();
  const stderr = new PassThrough();
  const listeners: Record<string, Array<(...args: unknown[]) => void>> = {};
  let onKill: ((signal?: NodeJS.Signals) => void) | undefined;

  const child = {
    stdout,
    stderr,
    killed: false,
    pid: 123,
    on(event: string, handler: (...args: unknown[]) => void) {
      listeners[event] ??= [];
      listeners[event].push(handler);
      return this;
    },
    emit(event: string, ...args: unknown[]) {
      for (const handler of listeners[event] ?? []) {
        handler(...args);
      }
    },
    kill(signal?: NodeJS.Signals) {
      (child as { killed: boolean }).killed = true;
      onKill?.(signal);
      return true;
    },
  } as unknown as ChildProcessWithoutNullStreams;

  return {
    child,
    stdout,
    stderr,
    emitClose(exitCode: number | null, signal: NodeJS.Signals | null = null) {
      child.emit("close", exitCode, signal);
    },
    setKillHandler(handler: (signal?: NodeJS.Signals) => void) {
      onKill = handler;
    },
  };
};

describe("runShellCommand", () => {
  beforeEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
    getCachedEnvMock.mockResolvedValue({
      env: { SHELL: "/bin/zsh" },
      cwd: "/tmp",
      shell: "/bin/zsh",
    });
  });

  it("accumulates stdout and stderr chunks in arrival order", async () => {
    const fakeChild = createChild();
    spawnMock.mockReturnValue(fakeChild.child);

    const stdoutChunks: string[] = [];
    const stderrChunks: string[] = [];
    const resultPromise = runShellCommand({
      command: "demo",
      onStdoutChunk: (chunk) => stdoutChunks.push(chunk),
      onStderrChunk: (chunk) => stderrChunks.push(chunk),
    });

    await flushMicrotasks();
    fakeChild.stdout.write("one\n");
    fakeChild.stderr.write("boom\n");
    fakeChild.stdout.write("two\n");
    fakeChild.emitClose(3);

    await expect(resultPromise).resolves.toMatchObject({
      stdout: "one\ntwo\n",
      stderr: "boom\n",
      combinedOutput: "one\nboom\ntwo\n",
      exitCode: 3,
      timedOut: false,
      truncated: false,
      terminationSignal: null,
    });
    expect(stdoutChunks).toEqual(["one\n", "two\n"]);
    expect(stderrChunks).toEqual(["boom\n"]);
  });

  it("streams only the bounded portion through chunk callbacks", async () => {
    const fakeChild = createChild();
    spawnMock.mockReturnValue(fakeChild.child);

    const stdoutChunks: string[] = [];
    const resultPromise = runShellCommand({
      command: "demo",
      maxOutputBytes: 3,
      onStdoutChunk: (chunk) => stdoutChunks.push(chunk),
    });

    await flushMicrotasks();
    fakeChild.stdout.write("hello");
    fakeChild.emitClose(0);

    await expect(resultPromise).resolves.toMatchObject({
      stdout: "hel",
      truncated: true,
    });
    expect(stdoutChunks).toEqual(["hel"]);
  });

  it("marks output truncated without hanging the process", async () => {
    const fakeChild = createChild();
    spawnMock.mockReturnValue(fakeChild.child);

    const resultPromise = runShellCommand({
      command: "demo",
      maxOutputBytes: 7,
    });

    await flushMicrotasks();
    fakeChild.stdout.write("hello");
    fakeChild.stderr.write("world");
    fakeChild.emitClose(0);

    await expect(resultPromise).resolves.toMatchObject({
      stdout: "hello",
      stderr: "world",
      combinedOutput: "hellowo",
      exitCode: 0,
      truncated: true,
    });
  });

  it("terminates on timeout and preserves captured output", async () => {
    vi.useFakeTimers();
    const fakeChild = createChild();
    spawnMock.mockReturnValue(fakeChild.child);
    fakeChild.setKillHandler((signal) => {
      if (signal === "SIGTERM") {
        fakeChild.emitClose(null, "SIGTERM");
      }
    });

    const resultPromise = runShellCommand({
      command: "sleep",
      timeoutMs: 50,
    });

    await flushMicrotasks();
    fakeChild.stdout.write("before-timeout\n");
    await vi.advanceTimersByTimeAsync(50);

    await expect(resultPromise).resolves.toMatchObject({
      stdout: "before-timeout\n",
      exitCode: null,
      timedOut: true,
      terminationSignal: "SIGTERM",
    });
  });

  it("escalates to SIGKILL if the process ignores SIGTERM", async () => {
    vi.useFakeTimers();
    const fakeChild = createChild();
    const killSignals: Array<NodeJS.Signals | undefined> = [];
    spawnMock.mockReturnValue(fakeChild.child);
    fakeChild.setKillHandler((signal) => {
      killSignals.push(signal);
      if (signal === "SIGKILL") {
        fakeChild.emitClose(null, "SIGKILL");
      }
    });

    const resultPromise = runShellCommand({
      command: "sleep",
      timeoutMs: 50,
    });

    await flushMicrotasks();
    await vi.advanceTimersByTimeAsync(50);
    await vi.advanceTimersByTimeAsync(1000);

    await expect(resultPromise).resolves.toMatchObject({
      exitCode: null,
      timedOut: true,
      terminationSignal: "SIGKILL",
    });
    expect(killSignals).toEqual(["SIGTERM", "SIGKILL"]);
  });

  it("kills aborted processes and does not mark them timed out", async () => {
    const fakeChild = createChild();
    spawnMock.mockReturnValue(fakeChild.child);
    fakeChild.setKillHandler((signal) => {
      if (signal === "SIGTERM") {
        fakeChild.emitClose(null, "SIGTERM");
      }
    });

    const abortController = new AbortController();
    const resultPromise = runShellCommand({
      command: "sleep",
      signal: abortController.signal,
    });

    await flushMicrotasks();
    abortController.abort();

    await expect(resultPromise).resolves.toMatchObject({
      exitCode: null,
      timedOut: false,
      terminationSignal: "SIGTERM",
    });
  });

  it("returns setup failures with a null exit code", async () => {
    spawnMock.mockImplementation(() => {
      throw new Error("spawn failed");
    });

    await expect(runShellCommand({ command: "demo" })).resolves.toMatchObject({
      exitCode: null,
      stderr: "spawn failed",
      combinedOutput: "spawn failed",
      terminationSignal: null,
    });
  });

  it("sets non-tty shell defaults when terminal env is missing", async () => {
    const fakeChild = createChild();
    spawnMock.mockReturnValue(fakeChild.child);
    getCachedEnvMock.mockResolvedValue({
      env: { SHELL: "/bin/zsh", PATH: "/usr/bin" },
      cwd: "/tmp",
      shell: "/bin/zsh",
    });

    const resultPromise = runShellCommand({ command: "ls" });

    await flushMicrotasks();
    expect(spawnMock).toHaveBeenCalledWith(
      "/bin/zsh",
      ["-i", "-c", "ls"],
      expect.objectContaining({
        env: expect.objectContaining({
          PATH: "/usr/bin",
          SHELL: "/bin/zsh",
          TERM: "dumb",
          PAGER: "cat",
          GIT_PAGER: "cat",
        }),
      })
    );

    fakeChild.emitClose(0);
    await expect(resultPromise).resolves.toMatchObject({ exitCode: 0 });
  });
});
