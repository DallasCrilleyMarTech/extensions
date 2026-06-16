import { spawn } from "child_process";
import type { ChildProcessWithoutNullStreams } from "child_process";
import path from "path";

import { getCachedEnv } from "./shell-environment";

const isWindows = process.platform === "win32";
const DEFAULT_MAX_OUTPUT_BYTES = Number.POSITIVE_INFINITY;
const KILL_AFTER_TERM_MS = 1000;

export interface RunShellCommandOptions {
  command: string;
  timeoutMs?: number;
  maxOutputBytes?: number;
  onStdoutChunk?: (chunk: string) => void;
  onStderrChunk?: (chunk: string) => void;
  signal?: AbortSignal;
}

export interface RunShellCommandResult {
  stdout: string;
  stderr: string;
  combinedOutput: string;
  exitCode: number | null;
  timedOut: boolean;
  truncated: boolean;
  terminationSignal: NodeJS.Signals | null;
}

interface PromiseWithResolvers<T> {
  promise: Promise<T>;
  resolve: (value: T | PromiseLike<T>) => void;
  reject: (reason?: unknown) => void;
}

const nativePromiseWithResolvers = (
  Promise as PromiseConstructor & { withResolvers?: <T>() => PromiseWithResolvers<T> }
).withResolvers;

const getPromiseWithResolvers = <T>(): PromiseWithResolvers<T> => {
  if (nativePromiseWithResolvers) {
    return nativePromiseWithResolvers.call(Promise) as PromiseWithResolvers<T>;
  }

  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((innerResolve, innerReject) => {
    resolve = innerResolve;
    reject = innerReject;
  });

  return { promise, resolve, reject };
};

type BufferName = "stdout" | "stderr";

const appendBounded = (
  current: string,
  chunk: string,
  maxBytes: number
): { next: string; truncated: boolean; appendedChunk: string } => {
  if (!Number.isFinite(maxBytes)) {
    return { next: current + chunk, truncated: false, appendedChunk: chunk };
  }

  const currentBytes = Buffer.byteLength(current);
  if (currentBytes >= maxBytes) {
    return { next: current, truncated: true, appendedChunk: "" };
  }

  const remainingBytes = maxBytes - currentBytes;
  const chunkBytes = Buffer.byteLength(chunk);
  if (chunkBytes <= remainingBytes) {
    return { next: current + chunk, truncated: false, appendedChunk: chunk };
  }

  let appendedChunk = "";
  let appendedBytes = 0;
  for (const character of chunk) {
    const characterBytes = Buffer.byteLength(character);
    if (appendedBytes + characterBytes > remainingBytes) {
      break;
    }
    appendedChunk += character;
    appendedBytes += characterBytes;
  }

  return {
    next: current + appendedChunk,
    truncated: true,
    appendedChunk,
  };
};

const getShellSpawnArgs = (shell: string, command: string) => {
  if (!isWindows) {
    return ["-i", "-c", command];
  }

  const shellName = path.basename(shell).toLowerCase();
  if (shellName === "cmd.exe") {
    return ["/d", "/s", "/c", command];
  }

  return ["-NoLogo", "-NoProfile", "-Command", command];
};

const getSpawnEnv = (env: Record<string, string>) => {
  if (isWindows) {
    return env;
  }

  return {
    ...env,
    TERM: env.TERM || "dumb",
    PAGER: env.PAGER || "cat",
    GIT_PAGER: env.GIT_PAGER || "cat",
  };
};

const terminateChild = (child: ChildProcessWithoutNullStreams) => {
  child.kill("SIGTERM");
  const killTimer = setTimeout(() => {
    child.kill("SIGKILL");
  }, KILL_AFTER_TERM_MS);
  killTimer.unref();
  return killTimer;
};

export async function runShellCommand(options: RunShellCommandOptions): Promise<RunShellCommandResult> {
  const execEnv = await getCachedEnv();
  const maxOutputBytes = options.maxOutputBytes ?? DEFAULT_MAX_OUTPUT_BYTES;
  const { promise, resolve } = getPromiseWithResolvers<RunShellCommandResult>();

  let stdout = "";
  let stderr = "";
  let combinedOutput = "";
  let truncated = false;
  let timedOut = false;
  let settled = false;
  let killTimer: NodeJS.Timeout | undefined;
  let timeoutHandle: NodeJS.Timeout | undefined;
  let child: ChildProcessWithoutNullStreams;

  const settle = (result: RunShellCommandResult) => {
    if (settled) {
      return;
    }
    settled = true;
    clearTimeout(timeoutHandle);
    clearTimeout(killTimer);
    options.signal?.removeEventListener("abort", abortListener);
    resolve(result);
  };

  const appendChunk = (target: BufferName, chunk: string) => {
    const targetBuffer = target === "stdout" ? stdout : stderr;
    const targetAppend = appendBounded(targetBuffer, chunk, maxOutputBytes);
    if (target === "stdout") {
      stdout = targetAppend.next;
      if (targetAppend.appendedChunk) {
        options.onStdoutChunk?.(targetAppend.appendedChunk);
      }
    } else {
      stderr = targetAppend.next;
      if (targetAppend.appendedChunk) {
        options.onStderrChunk?.(targetAppend.appendedChunk);
      }
    }

    const combinedAppend = appendBounded(combinedOutput, chunk, maxOutputBytes);
    combinedOutput = combinedAppend.next;
    truncated ||= targetAppend.truncated || combinedAppend.truncated;
  };

  const abortListener = () => {
    if (settled || !child) {
      return;
    }
    killTimer = terminateChild(child);
  };

  try {
    child = spawn(execEnv.shell, getShellSpawnArgs(execEnv.shell, options.command), {
      cwd: execEnv.cwd,
      env: getSpawnEnv(execEnv.env),
      stdio: "pipe",
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      stdout,
      stderr: stderr ? `${stderr}\n${message}` : message,
      combinedOutput: combinedOutput ? `${combinedOutput}\n${message}` : message,
      exitCode: null,
      timedOut: false,
      truncated,
      terminationSignal: null,
    };
  }

  if (options.signal?.aborted) {
    abortListener();
  } else {
    options.signal?.addEventListener("abort", abortListener, { once: true });
  }

  if (options.timeoutMs !== undefined) {
    timeoutHandle = setTimeout(() => {
      if (settled) {
        return;
      }
      timedOut = true;
      killTimer = terminateChild(child);
    }, options.timeoutMs);
    timeoutHandle.unref();
  }

  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  child.stdout.on("data", (chunk: string) => appendChunk("stdout", chunk));
  child.stderr.on("data", (chunk: string) => appendChunk("stderr", chunk));
  child.on("error", (error) => {
    appendChunk("stderr", error.message);
    settle({
      stdout,
      stderr,
      combinedOutput,
      exitCode: null,
      timedOut,
      truncated,
      terminationSignal: null,
    });
  });
  child.on("close", (exitCode, terminationSignal) => {
    settle({
      stdout,
      stderr,
      combinedOutput,
      exitCode,
      timedOut,
      truncated,
      terminationSignal,
    });
  });

  return promise;
}
