import { runAppleScript } from "run-applescript";

export const escapeAppleScriptString = (value: string) =>
  value.replaceAll("\\", "\\\\").replaceAll('"', '\\"').replaceAll("\r", "\\r").replaceAll("\n", "\\n");

export const buildKittyScript = (command: string) => `
    tell application "System Events"
      do shell script "/Applications/kitty.app/Contents/MacOS/kitty -1 kitten @ launch --hold ${escapeAppleScriptString(
        command
      )}"
    end tell
  `;

export const buildItermScript = (command: string) => `
    -- Set this property to true to open in a new window instead of a new tab
    property open_in_new_window : false

    on new_window()
    	tell application "iTerm" to create window with default profile
    end new_window

    on new_tab()
    	tell application "iTerm" to tell the first window to create tab with default profile
    end new_tab

    on call_forward()
    	tell application "iTerm" to activate
    end call_forward

    on is_running()
    	application "iTerm" is running
    end is_running

    on is_processing()
    	tell application "iTerm" to tell the first window to tell current session to get is processing
    end is_processing

    on has_windows()
    	if not is_running() then return false
    	if windows of application "iTerm" is {} then return false
    	true
    end has_windows

    on send_text(custom_text)
    	tell application "iTerm" to tell the first window to tell current session to write text custom_text
    end send_text

    -- Main
    if has_windows() then
      if open_in_new_window then
        new_window()
      else
        new_tab()
      end if
    else
    	-- If iTerm is not running and we tell it to create a new window, we get two
    	-- One from opening the application, and the other from the command
    	if is_running() then
    		new_window()
    	else
    		call_forward()
    	end if
    end if


    -- Make sure a window exists before we continue, or the write may fail
    repeat until has_windows()
    	delay 0.01
    end repeat

    send_text("${escapeAppleScriptString(command)}")
    call_forward()
  `;

const buildPasteScript = (appName: "Warp" | "Ghostty", command: string) => `
      -- Set this property to true to always open in a new window
      property open_in_new_window : true

      -- Set this property to true to always open in a new tab
      property open_in_new_tab : false

      -- Reset this property to false
      property opened_new_window : false

      -- Handlers
      on new_window()
          tell application "System Events" to tell process "${appName}"
              click menu item "New Window" of menu "File" of menu bar 1
              set frontmost to true
          end tell
      end new_window

      on new_tab()
          tell application "System Events" to tell process "${appName}"
              click menu item "New Tab" of menu "File" of menu bar 1
              set frontmost to true
          end tell
      end new_tab

      on call_forward()
          tell application "${appName}" to activate
      end call_forward

      on is_running()
          application "${appName}" is running
      end is_running

      on has_windows()
          if not is_running() then return false
          tell application "System Events"
              if windows of process "${appName}" is {} then return false
          end tell
          true
      end has_windows

      on send_text(custom_text)
          set previous_clipboard to the clipboard
          set the clipboard to custom_text
          tell application "System Events"
              keystroke "v" using command down
          end tell
          delay 0.1
          set the clipboard to previous_clipboard
      end send_text


      -- Main
      if not is_running() then
          call_forward()
          set opened_new_window to true
      else
          call_forward()
          set opened_new_window to false
      end if

      if has_windows() then
          if open_in_new_window and not opened_new_window then
              new_window()
          else if open_in_new_tab and not opened_new_window then
              new_tab()
          end if
      else
          new_window()
      end if


      -- Make sure a window exists before we continue, or the write may fail
      repeat until has_windows()
          delay 0.5
      end repeat
      delay 0.5

      send_text("${escapeAppleScriptString(command)}")
      call_forward()
  `;

export const buildWarpScript = (command: string) => `
      -- For the latest version:
      -- https://github.com/DavidMChan/custom-alfred-warp-scripts
${buildPasteScript("Warp", command)}`;

export const buildGhosttyScript = (command: string) => buildPasteScript("Ghostty", command);

export const buildTerminalScript = (command: string) => `
  tell application "Terminal"
    do script "${escapeAppleScriptString(command)}"
    activate
  end tell
  `;

export const runInKitty = (command: string) => {
  runAppleScript(buildKittyScript(command));
};

export const runInIterm = (command: string) => {
  runAppleScript(buildItermScript(command));
};

export const runInWarp = (command: string) => {
  runAppleScript(buildWarpScript(command));
};

export const runInGhostty = (command: string) => {
  runAppleScript(buildGhosttyScript(command));
};

export const runInTerminal = (command: string) => {
  runAppleScript(buildTerminalScript(command));
};
