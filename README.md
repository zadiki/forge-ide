# Forge

A VS Code-style desktop IDE for Ubuntu, built so that many files and many terminals can be open and visible at the same time.

- **Editor groups:** 1 editor, 2 side by side, or a 2×2 grid (Alt+1 / Alt+2 / Alt+4). Each group has its own tabs. Drag tabs between groups, or drag files in from the explorer or your file manager.
- **Terminal grid:** every terminal is visible at once (up to 16), arranged automatically (2 side by side, 4 as 2×2, 6 as 3×2 …). Each tile shows the running program and its current folder live. You can split, maximize, rename (double-click the name) or kill each one.
- **Terminal focus** (Alt+T) gives most of the window to the terminals. Drag the bar between editors and terminals to resize.
- Monaco editor (VS Code's editor): syntax highlighting for ~80 languages, find/replace, multi-cursor, minimap.
- Quick open (Ctrl+P), command palette (Ctrl+Shift+P), git branch and changed files, session restore per folder.
- **Several projects at once:** each open folder gets a tab in the project bar under the title bar, with its git branch and a badge for anything still running in it. Switching (click a tab, Ctrl+Alt+1…9, Ctrl+Alt+PgUp/PgDn, or Ctrl+Alt+P) swaps the editors, file tree, git status and sprint board, and only *hides* the other projects' terminals, so dev servers, builds and Claude sessions keep running. Open another project with Ctrl+O or the + in the project bar. All open projects come back after a restart, including their terminals and Claude sessions.
- **Sprint board (Jira-style):** a Kanban board, backlog with sprints, and a burndown report, built in. Open it with Ctrl+Alt+B or the board icon; it opens as a tab in any editor group, so it can sit beside your code. Tickets live in the project at `.forge/board.json`, so the board is versioned and shared through git, and Forge reloads it when the file changes (e.g. after `git pull`).
  - Drag tickets between columns and sprints, create them inline or with Ctrl+Alt+N, jump to any ticket with Ctrl+Alt+G.
  - Each ticket has type, priority, story points, assignee (defaults to your git user name), labels and a description.
  - **Create branch** makes and switches to a branch like `FRG-12-fix-login-bug` and moves the ticket to In Progress. When you're on a ticket's branch, the status bar shows the ticket.
  - **Hand to Claude** opens a terminal running Claude Code with the ticket as the task (on its branch if it has one) and links the session to the ticket.
  - Mention a ticket key in a commit message or code comment and it appears on the ticket; keys in the editor and terminal become links to the ticket.
  - **Dependencies:** in a ticket's panel, say what it comes after (depends on) and what it comes before (blocks). Blocked cards show what they're waiting on, Forge asks before you move a blocked ticket forward, and finishing a ticket tells you what it unblocked. The **Chains** view draws the dependency chains left to right and highlights the critical path (the chain with the most work left). Loops are refused.
  - Start and complete sprints (unfinished tickets move to the next sprint or the backlog); the burndown shows the ideal line, remaining points per day, scope changes and velocity across sprints.
- **Themes:** Forge Dark, Forge Light, Midnight Blue, Solarized Dark, Solarized Light, High Contrast, or follow your desktop's light/dark setting. Arrow keys preview a theme live in the picker (Ctrl+K Ctrl+T, the palette icon, or the theme name in the status bar). Add your own by dropping a `.json` file into `~/.config/Forge/themes/` (View → Open Custom Themes Folder has a README with the format).
- **Terminals survive restarts:** every terminal comes back after you quit Forge, log out or reboot, in the same folder with the same name, colour and recent output.
- **Claude Code sessions are remembered:** Forge notices Claude running in any terminal (started from Forge or by typing `claude`) and records which session it is. After a restart, sessions that were running reopen automatically with `claude --resume`. The **Claude Sessions** list in the sidebar (and Ctrl+Shift+J) shows sessions running now, sessions that were never ended (cut off by a restart or by closing their terminal) and the full history for the folder, so you can pick any of them to carry on. Ending a session with `/exit` marks it closed. Turn automatic reopening off under Claude → Reopen Claude Sessions on Startup.

## Install (Ubuntu 22.04 / 24.04, 64-bit)

```bash
sudo apt install ./forge-ide_1.3.1_amd64.deb
```

Launch from the app menu ("Forge"), or from a terminal: `forge` or `forge /path/to/project`.

Uninstall: `sudo apt remove forge-ide`

## Install on Windows (10 version 1809 or newer, 64-bit)

Run `Forge-Setup-1.3.1.exe`. It installs for your user only (no administrator rights needed), adds Forge to the Start menu, optionally a desktop shortcut and an **Open with Forge** entry when you right-click a folder in File Explorer. Uninstall from Settings → Apps, or with `Uninstall Forge.exe` in the install folder. Your settings, sessions and terminal history live in `%APPDATA%\Forge` and are kept.

The installer isn't code-signed, so Windows SmartScreen may say "Windows protected your PC": click **More info → Run anyway**. If you'd rather not install, unzip `Forge-1.3.1-win-x64-portable.zip` anywhere and run `Forge.exe`.

On Windows, terminals open in PowerShell 7 if it's installed, otherwise Windows PowerShell. Claude Code features need Claude Code installed for Windows (`claude` working in PowerShell).

## Keyboard shortcuts

| Action | Keys |
|---|---|
| Quick open file | Ctrl+P (Ctrl+Enter opens it in the next group) |
| Command palette | Ctrl+Shift+P |
| Save / Save as | Ctrl+S / Ctrl+Shift+S |
| New file / Open folder | Ctrl+N / Ctrl+O |
| Close editor | Ctrl+W |
| Open current file in next group | Ctrl+\ |
| Focus editor group 1–4 | Ctrl+1 … Ctrl+4 |
| Layout: 1 / 2 / 2×2 editors | Alt+1 / Alt+2 / Alt+4 |
| Terminal focus | Alt+T |
| New terminal | Ctrl+Shift+` |
| Split active terminal | Ctrl+Shift+5 |
| Focus terminal / next / previous | Ctrl+` / Ctrl+PgDn / Ctrl+PgUp |
| Copy / paste in terminal | Ctrl+Shift+C / Ctrl+Shift+V |
| Toggle sidebar | Ctrl+B |
| Switch project | Ctrl+Alt+P, Ctrl+Alt+1…9, Ctrl+Alt+PgUp/PgDn |
| Open another project | Ctrl+O |
| Color theme | Ctrl+K Ctrl+T |
| Sprint board | Ctrl+Alt+B |
| Create ticket | Ctrl+Alt+N |
| Go to ticket | Ctrl+Alt+G |
| New Claude session | Ctrl+Shift+A |
| Claude sessions (running, not closed, history) | Ctrl+Shift+J |
| Editor font bigger / smaller | Ctrl+= / Ctrl+- |

## Build from source

Needs Node.js 20+ and npm on Ubuntu.

```bash
npm install
npm start            # run in development
npm run dist         # Linux: dist/forge-ide_<version>_amd64.deb
npm run dist:win     # Windows installer + portable zip in dist/win (works on Linux, no Wine needed)
```

Project layout: `main.js` (window, file system, terminal processes), `preload.js` (safe bridge), `renderer/` (UI: `index.html`, `styles.css`, `app.js`), `build/` (icon and Debian install scripts, including the AppArmor profile Ubuntu 24.04 needs for Electron's sandbox).
