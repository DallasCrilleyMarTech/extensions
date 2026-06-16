import { useEffect, useRef, useState } from "react";
import {
  Action,
  ActionPanel,
  closeMainWindow,
  Detail,
  getPreferenceValues,
  Icon,
  List,
  popToRoot,
  showHUD,
  showToast,
  Toast,
} from "@raycast/api";
import { shellHistory } from "shell-history";
import { usePersistentState } from "raycast-toolkit";

import { buildCommandSections } from "./lib/command-search";
import { runShellCommand } from "./lib/run-shell-command";
import { getAvailableActionTerminalOptions, getPreferredTerminalKey, selectTerminalOption } from "./terminals/registry";
import type { TerminalOption } from "./terminals/registry";

interface ShellArguments {
  command: string;
}

interface Preferences {
  arguments_terminal: boolean;
  arguments_terminal_type: string;
}

const isWindows = process.platform === "win32";
const renderCommandOutput = (command: string, output: string) => `\`\`\`\n$ ${command}\n${output}\n\`\`\``;

const Result = ({ cmd }: { cmd: string }) => {
  const [output, setOutput] = useState<string>("");
  const [isRunning, setIsRunning] = useState<boolean>(true);
  const [exitCode, setExitCode] = useState<number | null>(null);
  const [timedOut, setTimedOut] = useState<boolean>(false);

  useEffect(() => {
    const abortController = new AbortController();

    void (async () => {
      await showToast({
        style: Toast.Style.Animated,
        title: "Executing command...",
      });

      const result = await runShellCommand({
        command: cmd,
        signal: abortController.signal,
        onStdoutChunk: (chunk) => {
          setOutput((current) => current + chunk);
        },
        onStderrChunk: (chunk) => {
          setOutput((current) => current + chunk);
        },
      });

      if (abortController.signal.aborted) {
        setIsRunning(false);
        return;
      }

      let nextOutput = result.combinedOutput;
      if (!nextOutput.length && result.exitCode !== null && result.exitCode !== 0) {
        nextOutput = `Process exited with code ${result.exitCode}.`;
      }

      setOutput(nextOutput);
      setExitCode(result.exitCode);
      setTimedOut(result.timedOut);
      setIsRunning(false);

      if (result.exitCode === 0 && !result.timedOut) {
        await showToast({
          style: Toast.Style.Success,
          title: "Command execution complete",
        });
        return;
      }

      await showToast({
        style: Toast.Style.Failure,
        title: "Error executing command",
      });
    })();

    return () => {
      abortController.abort();
    };
  }, [cmd]);

  return (
    <Detail
      markdown={renderCommandOutput(cmd, output)}
      isLoading={isRunning}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard content={output} shortcut={{ modifiers: ["cmd"], key: "c" }} />
        </ActionPanel>
      }
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Exit code" text={exitCode === null ? "Running" : String(exitCode)} />
          <Detail.Metadata.Label title="Timed out" text={timedOut ? "Yes" : "No"} />
        </Detail.Metadata>
      }
    />
  );
};

export default function Command(props: { arguments?: ShellArguments }) {
  const [cmd, setCmd] = useState<string>("");
  const [history, setHistory] = useState<string[]>();
  const [recentlyUsed, setRecentlyUsed] = usePersistentState<string[]>("recently-used", []);
  const executedArgumentRef = useRef<string | null>(null);

  const addToRecentlyUsed = (command: string) => {
    setRecentlyUsed((list) => (list.find((item) => item === command) ? list : [command, ...list].slice(0, 10)));
  };

  useEffect(() => {
    try {
      const historyEntries = shellHistory().reverse();
      const uniqueHistory = Array.from(new Set(historyEntries)).filter((entry: string) => entry.trim().length > 0);
      setHistory(uniqueHistory as string[]);
    } catch (error) {
      console.error("Failed to load shell history", error);
      setHistory([]);
    }
  }, []);

  const { arguments_terminal_type: terminalType, arguments_terminal: openInTerminal } =
    getPreferenceValues<Preferences>();
  const preferredTerminalKey = getPreferredTerminalKey(terminalType, isWindows);

  const showRunHud = async (option: TerminalOption, fallbackFromPreference: boolean) => {
    if (fallbackFromPreference) {
      await showHUD(`Preferred terminal unavailable; ran command in ${option.label}`);
      return;
    }

    await showHUD(`Ran command in ${option.label}`);
  };

  const handleExternalRun = async (command: string, option: TerminalOption, fallbackFromPreference = false) => {
    closeMainWindow();
    popToRoot();
    addToRecentlyUsed(command);
    option.run(command);
    await showRunHud(option, fallbackFromPreference);
  };

  useEffect(() => {
    if (!props.arguments?.command || !openInTerminal) {
      return;
    }

    const commandArgument = props.arguments.command;
    const executionKey = `${preferredTerminalKey}:${commandArgument}`;
    if (executedArgumentRef.current === executionKey) {
      return;
    }
    executedArgumentRef.current = executionKey;

    void handleExternalRun(commandArgument, selectTerminalOption(preferredTerminalKey, isWindows), true);
  }, [openInTerminal, preferredTerminalKey, props.arguments?.command]);

  if (props.arguments?.command) {
    if (openInTerminal) {
      return null;
    }
    return <Result cmd={props.arguments.command} />;
  }

  const categories = buildCommandSections({
    query: cmd,
    recentlyUsed,
    history,
  });
  const terminalOptions = getAvailableActionTerminalOptions(isWindows);

  return (
    <List
      isLoading={history === undefined}
      onSearchTextChange={setCmd}
      searchText={cmd}
      navigationTitle="Shell command"
      searchBarPlaceholder="Enter shell-command"
    >
      {categories.map((category) => (
        <List.Section title={category.category} key={category.category}>
          {category.items.map((command) => (
            <List.Item
              icon={Icon.Terminal}
              title={command}
              key={`${category.category}:${command}`}
              actions={
                <ActionPanel>
                  <Action.Push
                    title="Execute"
                    icon={Icon.List}
                    onPush={() => addToRecentlyUsed(command)}
                    target={<Result cmd={command} />}
                  />
                  <Action
                    title="Edit executed command"
                    icon={Icon.Pencil}
                    onAction={() => {
                      setCmd(command);
                    }}
                  />
                  {terminalOptions.map((option) => (
                    <Action
                      key={option.key}
                      title={`Execute in ${option.label}`}
                      icon={option.fileIcon ? { fileIcon: option.fileIcon } : Icon.Terminal}
                      onAction={() => {
                        void handleExternalRun(command, option);
                      }}
                    />
                  ))}
                  <Action.CopyToClipboard
                    title="Copy to Clipboard"
                    content={command}
                    onCopy={() => {
                      addToRecentlyUsed(command);
                    }}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}
