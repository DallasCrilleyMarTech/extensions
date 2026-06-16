# shell

Execute shell commands from Raycast on macOS and Windows. Run commands inline or toggle the **Use External Terminal** preference to open them in iTerm/kitty/Warp/Ghostty on macOS or in PowerShell, PowerShell 7, or Command Prompt on Windows.

## Development

```bash
npm install
npm run dev      # Raycast develop mode
npm test         # Vitest regression suite
npm run lint     # ESLint + Prettier via ray lint
npm run build    # Production build to dist/
```

Shared execution logic lives under `src/lib/`; terminal launchers under `src/terminals/`. The AI tool entry point is `src/tools/execute-shell-command.ts`.
