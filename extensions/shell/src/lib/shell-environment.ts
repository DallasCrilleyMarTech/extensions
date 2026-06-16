import { shellEnv } from "shell-env";

const isWindows = process.platform === "win32";

export interface EnvType {
  env: Record<string, string>;
  cwd: string;
  shell: string;
}

let cachedEnv: EnvType | null = null;

const resolveShellExecutable = (env: Record<string, string>) => {
  if (isWindows) {
    return env.ComSpec || env.COMSPEC || "cmd.exe";
  }

  return env.SHELL || "/bin/zsh";
};

const resolveWorkingDirectory = (env: Record<string, string>) => {
  return (
    env.PWD ||
    env.HOME ||
    env.USERPROFILE ||
    process.env.PWD ||
    process.env.HOME ||
    process.env.USERPROFILE ||
    (isWindows ? process.cwd() : `/Users/${process.env.USER ?? "raycast"}`)
  );
};

export async function getCachedEnv(): Promise<EnvType> {
  if (cachedEnv) {
    return cachedEnv;
  }

  const env = await shellEnv();

  cachedEnv = {
    env,
    cwd: resolveWorkingDirectory(env),
    shell: resolveShellExecutable(env),
  };

  return cachedEnv;
}
