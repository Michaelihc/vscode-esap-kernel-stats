const assert = require("node:assert/strict");
const { parseMetricsLine, formatGiB, renderStatus, renderTooltip, pressureLevel } = require("../metrics");

const metrics = parseMetricsLine("gpu-host\t74\t18432\t98304\t81\t12288\t32768\t63");
assert.deepEqual(metrics, {
  host: "gpu-host",
  cpuPercent: 74,
  ramUsedMiB: 18432,
  ramTotalMiB: 98304,
  gpuPercent: 81,
  vramUsedMiB: 12288,
  vramTotalMiB: 32768,
  gpuTemperatureC: 63
});
assert.equal(formatGiB(18432), "18");
assert.equal(renderStatus("5090", metrics), "$(pulse) 5090 · CPU 74% · RAM 18/96G · GPU 81% 12/32G");
assert.match(renderTooltip("5090", metrics), /GPU temperature: \*\*63 °C\*\*/);
assert.equal(pressureLevel(metrics, 75, 90), "normal");
assert.equal(pressureLevel({ ...metrics, vramUsedMiB: 28672 }, 75, 90), "warning");
assert.equal(pressureLevel({ ...metrics, vramUsedMiB: 31744 }, 75, 90), "critical");

const cpuOnly = parseMetricsLine("cpu-host\t5\t1024\t8192\t-\t-\t-\t-");
assert.equal(renderStatus("WSL", cpuOnly), "$(pulse) WSL · CPU 5% · RAM 1.0/8.0G");
assert.match(renderTooltip("WSL", cpuOnly), /GPU: unavailable/);
assert.equal(pressureLevel(cpuOnly, 75, 90), "normal");

assert.equal(parseMetricsLine("bad input"), null);
assert.equal(parseMetricsLine("host\tbad\t1\t2\t-\t-\t-\t-"), null);

console.log("metrics tests passed");
