const vscode = require("vscode");
const childProcess = require("child_process");
const fs = require("fs");
const path = require("path");
const readline = require("readline");
const { parseMetricsLine, renderStatus, renderTooltip, pressureLevel } = require("./metrics");

let statusItem;
let metricsProcess;
let detectionTimer;
let restartTimer;
let currentTarget;
let disposed = false;
let detecting = false;

function configuration() {
  return vscode.workspace.getConfiguration("esapKernelStats");
}

function findMonitorScript() {
  const configured = configuration().get("monitorScript", "scripts/stream_kernel_stats.ps1");
  if (path.isAbsolute(configured) && fs.existsSync(configured)) {
    return configured;
  }
  for (const folder of vscode.workspace.workspaceFolders || []) {
    const candidate = path.join(folder.uri.fsPath, configured);
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

function stopMetricsProcess() {
  clearTimeout(restartTimer);
  restartTimer = undefined;
  if (!metricsProcess) {
    return;
  }

  const processToStop = metricsProcess;
  metricsProcess = undefined;
  processToStop.removeAllListeners();
  if (process.platform === "win32" && processToStop.pid) {
    childProcess.spawn("taskkill.exe", ["/F", "/T", "/PID", String(processToStop.pid)], {
      windowsHide: true,
      stdio: "ignore"
    });
  } else {
    processToStop.kill();
  }
}

function labelFor(target) {
  const key = target === "remote" ? "remoteLabel" : "localLabel";
  const fallback = target === "remote" ? "5090" : "WSL";
  return configuration().get(key, fallback);
}

function showMetrics(target, line) {
  if (target !== currentTarget) {
    return;
  }
  const metrics = parseMetricsLine(line);
  if (!metrics) {
    return;
  }

  const label = labelFor(target);
  statusItem.text = renderStatus(label, metrics);
  statusItem.tooltip = new vscode.MarkdownString(renderTooltip(label, metrics));

  const config = configuration();
  const level = pressureLevel(
    metrics,
    config.get("warningThresholdPercent", 75),
    config.get("criticalThresholdPercent", 90)
  );
  statusItem.backgroundColor = level === "critical"
    ? new vscode.ThemeColor("statusBarItem.errorBackground")
    : level === "warning"
      ? new vscode.ThemeColor("statusBarItem.warningBackground")
      : undefined;
}

function startMetrics(target) {
  stopMetricsProcess();
  currentTarget = target;
  statusItem.backgroundColor = undefined;

  if (!target) {
    statusItem.text = "$(pulse) Kernel stats · idle";
    statusItem.tooltip = "No local or remote notebook kernel launcher was detected. Click to choose a target.";
    return;
  }

  if (!vscode.workspace.isTrusted) {
    statusItem.text = "$(shield) Kernel stats · trust required";
    statusItem.tooltip = "Trust this workspace before running its metrics adapter.";
    return;
  }

  const script = findMonitorScript();
  if (!script) {
    statusItem.text = "$(warning) Kernel stats unavailable";
    statusItem.tooltip = `Metrics adapter not found: ${configuration().get("monitorScript")}`;
    return;
  }

  const label = labelFor(target);
  statusItem.text = `$(sync~spin) ${label} stats`;
  statusItem.tooltip = `Connecting to the ${label} metrics stream…`;

  const executable = configuration().get("powerShellExecutable", "powershell.exe");
  metricsProcess = childProcess.spawn(
    executable,
    ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script, "-Target", target === "remote" ? "Remote" : "Local"],
    { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] }
  );

  const processForStream = metricsProcess;
  const lines = readline.createInterface({ input: processForStream.stdout });
  lines.on("line", line => showMetrics(target, line));

  let stderr = "";
  processForStream.stderr.on("data", chunk => {
    stderr = (stderr + chunk.toString()).slice(-2000);
  });

  processForStream.on("error", error => {
    if (processForStream === metricsProcess) {
      statusItem.text = `$(warning) ${label} stats error`;
      statusItem.tooltip = error.message;
    }
  });

  processForStream.on("exit", () => {
    lines.close();
    if (disposed || processForStream !== metricsProcess) {
      return;
    }
    metricsProcess = undefined;
    statusItem.text = `$(warning) ${label} stats disconnected`;
    statusItem.tooltip = stderr.trim() || `The ${label} metrics stream ended.`;
    restartTimer = setTimeout(() => {
      if (!disposed && currentTarget === target) {
        startMetrics(target);
      }
    }, 5000);
  });
}

function detectRunningTarget() {
  if (process.platform !== "win32") {
    return Promise.resolve(undefined);
  }

  return new Promise(resolve => {
    const executable = configuration().get("powerShellExecutable", "powershell.exe");
    const command = "Get-CimInstance Win32_Process | Where-Object CommandLine | Select-Object -ExpandProperty CommandLine";
    childProcess.execFile(
      executable,
      ["-NoProfile", "-Command", command],
      { windowsHide: true, timeout: 4000, maxBuffer: 4 * 1024 * 1024 },
      (error, stdout) => {
        if (error) {
          resolve(undefined);
          return;
        }

        try {
          const remotePattern = new RegExp(configuration().get("remoteDetectionPattern", "remote_5090_ipykernel\\.ps1"), "i");
          const localPattern = new RegExp(configuration().get("localDetectionPattern", "wsl_ipykernel\\.ps1"), "i");
          resolve(remotePattern.test(stdout) ? "remote" : localPattern.test(stdout) ? "local" : undefined);
        } catch {
          resolve(undefined);
        }
      }
    );
  });
}

async function applyMode(context, force = false) {
  if (detecting) {
    return;
  }
  detecting = true;
  try {
    const mode = context.globalState.get("targetMode", "auto");
    const target = mode === "auto" ? await detectRunningTarget() : ["local", "remote"].includes(mode) ? mode : undefined;

    if (mode === "off") {
      stopMetricsProcess();
      currentTarget = undefined;
      statusItem.hide();
      return;
    }

    statusItem.show();
    if (force || target !== currentTarget || (!metricsProcess && target)) {
      startMetrics(target);
    }
  } finally {
    detecting = false;
  }
}

async function selectTarget(context) {
  const selected = await vscode.window.showQuickPick(
    [
      { label: "$(wand) Auto-detect", value: "auto", description: "Follow the running kernel launcher" },
      { label: "$(home) Local WSL", value: "local", description: "Monitor the local WSL/CUDA environment" },
      { label: "$(remote) Remote 5090", value: "remote", description: "Monitor the tunneled GPU workstation" },
      { label: "$(eye-closed) Hide", value: "off", description: "Hide the status item and stop sampling" }
    ],
    { title: "ESAP Kernel Stats target", placeHolder: "Choose which kernel host to monitor" }
  );

  if (selected) {
    await context.globalState.update("targetMode", selected.value);
    await applyMode(context, true);
  }
}

function resetDetectionTimer(context) {
  clearInterval(detectionTimer);
  const interval = configuration().get("detectionIntervalMs", 4000);
  detectionTimer = setInterval(() => applyMode(context), interval);
}

function activate(context) {
  statusItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 95);
  statusItem.name = "ESAP Kernel Stats";
  statusItem.command = "esapKernelStats.selectTarget";
  statusItem.text = "$(pulse) Kernel stats · idle";
  statusItem.show();

  context.subscriptions.push(
    statusItem,
    vscode.commands.registerCommand("esapKernelStats.selectTarget", () => selectTarget(context)),
    vscode.commands.registerCommand("esapKernelStats.refresh", () => applyMode(context, true)),
    vscode.workspace.onDidGrantWorkspaceTrust(() => applyMode(context, true)),
    vscode.workspace.onDidChangeConfiguration(event => {
      if (event.affectsConfiguration("esapKernelStats")) {
        resetDetectionTimer(context);
        applyMode(context, true);
      }
    })
  );

  applyMode(context, true);
  resetDetectionTimer(context);
}

function deactivate() {
  disposed = true;
  clearInterval(detectionTimer);
  clearTimeout(restartTimer);
  stopMetricsProcess();
}

module.exports = { activate, deactivate };
