function numberOrNull(value) {
  if (value === undefined || value === null || value === "-") {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseMetricsLine(line) {
  const fields = String(line).trim().split("\t");
  if (fields.length !== 8 || !fields[0]) {
    return null;
  }

  const metrics = {
    host: fields[0],
    cpuPercent: numberOrNull(fields[1]),
    ramUsedMiB: numberOrNull(fields[2]),
    ramTotalMiB: numberOrNull(fields[3]),
    gpuPercent: numberOrNull(fields[4]),
    vramUsedMiB: numberOrNull(fields[5]),
    vramTotalMiB: numberOrNull(fields[6]),
    gpuTemperatureC: numberOrNull(fields[7])
  };

  if ([metrics.cpuPercent, metrics.ramUsedMiB, metrics.ramTotalMiB].some(value => value === null)) {
    return null;
  }
  return metrics;
}

function formatGiB(mib) {
  const value = Number(mib) / 1024;
  if (!Number.isFinite(value)) {
    return "–";
  }
  return value >= 10 ? value.toFixed(0) : value.toFixed(1);
}

function hasGpu(metrics) {
  return [metrics.gpuPercent, metrics.vramUsedMiB, metrics.vramTotalMiB].every(value => value !== null);
}

function renderStatus(label, metrics) {
  const ram = `${formatGiB(metrics.ramUsedMiB)}/${formatGiB(metrics.ramTotalMiB)}G`;
  const gpu = hasGpu(metrics)
    ? ` · GPU ${metrics.gpuPercent}% ${formatGiB(metrics.vramUsedMiB)}/${formatGiB(metrics.vramTotalMiB)}G`
    : "";
  return `$(pulse) ${label} · CPU ${metrics.cpuPercent}% · RAM ${ram}${gpu}`;
}

function renderTooltip(label, metrics) {
  const lines = [
    `**${label} kernel host:** \`${metrics.host}\``,
    "",
    `- CPU utilization: **${metrics.cpuPercent}%**`,
    `- RAM: **${formatGiB(metrics.ramUsedMiB)} / ${formatGiB(metrics.ramTotalMiB)} GiB**`
  ];
  if (hasGpu(metrics)) {
    lines.push(`- GPU utilization: **${metrics.gpuPercent}%**`);
    lines.push(`- VRAM: **${formatGiB(metrics.vramUsedMiB)} / ${formatGiB(metrics.vramTotalMiB)} GiB**`);
    if (metrics.gpuTemperatureC !== null) {
      lines.push(`- GPU temperature: **${metrics.gpuTemperatureC} °C**`);
    }
  } else {
    lines.push("- GPU: unavailable");
  }
  lines.push("", "Click to select Auto, Local WSL, Remote 5090, or hidden mode.");
  return lines.join("\n");
}

function pressureLevel(metrics, warningThreshold, criticalThreshold) {
  const ratios = [metrics.ramUsedMiB / metrics.ramTotalMiB];
  if (hasGpu(metrics)) {
    ratios.push(metrics.vramUsedMiB / metrics.vramTotalMiB);
  }
  const percentage = Math.max(...ratios) * 100;
  return percentage >= criticalThreshold ? "critical" : percentage >= warningThreshold ? "warning" : "normal";
}

module.exports = { parseMetricsLine, formatGiB, renderStatus, renderTooltip, pressureLevel };
