# ESAP Kernel Stats

A compact VS Code status-bar monitor for local and tunneled Jupyter kernel hosts. It shows
whole-host CPU and RAM utilization plus NVIDIA GPU utilization, VRAM, and temperature—similar
to the resource indicator in Google Colab.

This extension is intended for the case that existing resource monitors do not cover: VS Code
remains local while Jupyter is connected to a kernel launched through a custom WSL or SSH bridge.

## Features

- One compact status-bar item; no separate dashboard.
- Auto-detects local and remote launchers from configurable process-name patterns.
- Manual Local WSL, Remote 5090, and hidden modes.
- Warning and critical colors based on RAM or VRAM pressure.
- Runs only in trusted workspaces.
- Has no runtime npm dependencies.

## Install

Package and install locally:

```powershell
npm test
npm run package
code --install-extension .\esap-kernel-stats-0.1.0.vsix --force
```

Reload VS Code after installation. Click the status item to choose a target.

## Metrics adapter

The extension runs `scripts/stream_kernel_stats.ps1` from the open workspace by default:

```powershell
stream_kernel_stats.ps1 -Target Local
stream_kernel_stats.ps1 -Target Remote
```

The adapter must continuously emit one tab-separated record per sample:

```text
host  cpu_percent  ram_used_mib  ram_total_mib  gpu_percent  vram_used_mib  vram_total_mib  gpu_temp_c
```

Use `-` for unavailable GPU fields. Keeping SSH and machine-specific configuration in the
workspace adapter prevents credentials and private infrastructure details from being embedded in
the extension.

## Settings

Search Settings for `ESAP Kernel Stats`. The adapter path, PowerShell executable, launcher
detection patterns, labels, detection interval, and pressure thresholds are configurable.

## Why not a general resource-monitor extension?

Extensions such as Monitor Pro work well when the entire VS Code extension host runs inside
Remote-SSH or WSL. They report the extension host's machine. ESAP Kernel Stats instead follows a
separately launched notebook kernel and delegates collection to the workspace's adapter.

## License

MIT
