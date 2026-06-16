import { describe, expect, it } from "vitest";

import {
  buildGhosttyScript,
  buildItermScript,
  buildKittyScript,
  buildTerminalScript,
  buildWarpScript,
  escapeAppleScriptString,
} from "./macos";

describe("escapeAppleScriptString", () => {
  it("escapes backslashes quotes and newlines", () => {
    expect(escapeAppleScriptString('a\\b"c\nline\rreturn')).toBe('a\\\\b\\"c\\nline\\rreturn');
  });
});

describe("macOS launcher scripts", () => {
  const command = `python3 -c "print(\\"a\\\\b\\")"\nsecond line`;
  const escapedCommand = escapeAppleScriptString(command);

  it("escapes iTerm script command interpolation", () => {
    const script = buildItermScript(command);

    expect(script).toContain(`send_text("${escapedCommand}")`);
  });

  it("escapes Warp script command interpolation", () => {
    const script = buildWarpScript(command);

    expect(script).toContain(`send_text("${escapedCommand}")`);
    expect(script).toContain("set previous_clipboard to the clipboard");
    expect(script).toContain('keystroke "v" using command down');
  });

  it("escapes Ghostty script command interpolation", () => {
    const script = buildGhosttyScript(command);

    expect(script).toContain(`send_text("${escapedCommand}")`);
    expect(script).toContain("set previous_clipboard to the clipboard");
    expect(script).toContain('keystroke "v" using command down');
  });

  it("escapes Terminal script command interpolation", () => {
    const script = buildTerminalScript(command);

    expect(script).toContain(`do script "${escapedCommand}"`);
  });

  it("escapes kitty script command interpolation", () => {
    const script = buildKittyScript(command);

    expect(script).toContain(
      `/Applications/kitty.app/Contents/MacOS/kitty -1 kitten @ launch --hold ${escapedCommand}`
    );
  });
});
