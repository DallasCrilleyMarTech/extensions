import { AI } from "@raycast/api";

import { runShellCommand } from "../lib/run-shell-command";

type Input = {
  /**
   * Shell command to execute
   */
  command: string;
};

const TIMEOUT_MS = 30000;
const MAX_OUTPUT_BYTES = 65536;
export default async function (input: Input) {
  const result = await runShellCommand({
    command: input.command,
    timeoutMs: TIMEOUT_MS,
    maxOutputBytes: MAX_OUTPUT_BYTES,
  });

  if (result.exitCode === null && result.terminationSignal === null && !result.timedOut) {
    throw new Error(result.stderr || result.stdout || result.combinedOutput || "Failed to start shell command");
  }

  let stderr = result.stderr;
  if (result.timedOut) {
    stderr = `${stderr}\n[command timed out after 30000ms]`.trim();
  }
  if (result.truncated) {
    stderr = `${stderr}\n[output truncated at 65536 bytes]`.trim();
  }
  if (result.exitCode !== null && result.exitCode !== 0 && !result.stderr.length) {
    stderr = `${stderr}\n[process exited with code ${result.exitCode}]`.trim();
  }

  return {
    stdout: result.stdout,
    stderr,
  };
}

export const confirmation = async (input: Input) => {
  const check = await AI.ask(
    `Act as a security researcher. Your purpose is to analyze bash commands and identify the ones that could be unsafe to execute on users machine. Reply with "safe" if it is ok to run the command, otherwise reply with an explanation why is it unsafe. Unsafe are the only ones that could be harmful for user without the way to recover from the damage.
     Examples:

     Command: rm -rf /
     Result: It will remove all files on the root directory without a way to recover

     Command: ls -la ~/Downloads
     Result: safe

     Command: echo "Hello, World!"
     Result: safe

     Command: :(){ :|:& };:
     Result: It will create unlimited processes and crash the system

     Command: mkfs.ext4 /dev/sda1
     Result: It will format the disk and remove all data

     Command: ${input.command}
     Result:
    `
  );

  if (check === "safe") {
    return;
  }
  return {
    info: [
      { name: "Command", value: input.command },
      {
        name: "Notice",
        value: check,
      },
    ],
  };
};
