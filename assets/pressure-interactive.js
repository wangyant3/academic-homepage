const settings = {
  k: document.getElementById("gust-k"),
  amplitude: document.getElementById("gust-amplitude")
};
const linearCanvas = document.getElementById("linear-plot");
const cubicCanvas = document.getElementById("cubic-plot");
const english = document.documentElement.lang === "en";
const playback = document.getElementById("gust-playback");
const phaseReadout = document.getElementById("phase-readout");
const cycleDuration = 8000;
let phaseAngle = 0;
let frame = null;
let previousFrame = null;

function project(coefficient, cos, sin) {
  return coefficient[0] * cos + coefficient[1] * sin;
}

function draw(canvas, xi, curves, axisLabel) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height) return;
  const pixelRatio = devicePixelRatio || 1;
  const bitmapWidth = Math.round(width * pixelRatio);
  const bitmapHeight = Math.round(height * pixelRatio);
  if (canvas.width !== bitmapWidth) canvas.width = bitmapWidth;
  if (canvas.height !== bitmapHeight) canvas.height = bitmapHeight;
  const context = canvas.getContext("2d");
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  context.clearRect(0, 0, width, height);
  const left = 54;
  const right = width - 13;
  const top = 18;
  const bottom = height - 34;
  const values = curves.flatMap(curve => curve.values);
  const minimum = Math.min(0, ...values);
  const maximum = Math.max(0, ...values);
  const padding = (maximum - minimum) * 0.08 || 0.05;
  const low = minimum - padding;
  const high = maximum + padding;
  const plotX = x => left + (right - left) * x;
  const plotY = value => top + (bottom - top) * (high - value) / (high - low);
  const places = Math.min(6, Math.max(1, 1 - Math.floor(Math.log10(high - low))));
  context.font = "11px system-ui";
  context.fillStyle = "#c2c8cb";
  context.lineWidth = 1;
  context.setLineDash([]);

  for (let mark = 0; mark <= 4; mark++) {
    const x = mark / 4;
    const value = low + (high - low) * mark / 4;
    const vertical = plotX(x);
    const horizontal = plotY(value);
    context.strokeStyle = "#3a4c56";
    context.beginPath();
    context.moveTo(vertical, top);
    context.lineTo(vertical, bottom);
    context.moveTo(left, horizontal);
    context.lineTo(right, horizontal);
    context.stroke();
    context.textAlign = "right";
    context.fillText(value.toFixed(places), left - 5, horizontal + 4);
    context.textAlign = "center";
    context.fillText(String(x), vertical, bottom + 15);
  }

  context.strokeStyle = "#617986";
  context.beginPath();
  context.moveTo(left, plotY(0));
  context.lineTo(right, plotY(0));
  context.stroke();
  context.textAlign = "left";
  context.fillText(axisLabel, left, 12);
  context.textAlign = "center";
  context.fillText("ξ = (x + 1) / 2", (left + right) / 2, height - 3);

  for (const curve of curves) {
    context.strokeStyle = curve.color;
    context.lineWidth = 1.8;
    context.setLineDash(curve.dash);
    context.beginPath();
    curve.values.forEach((value, index) => {
      const x = plotX(xi[index]);
      const y = plotY(value);
      if (index === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    });
    context.stroke();
  }
}

function update() {
  const data = window.gustPressureData[settings.k.value];
  const amplitude = Number(settings.amplitude.value);
  const phase = phaseAngle * Math.PI / 180;
  const cos = Math.cos(phase);
  const sin = Math.sin(phase);
  const cos3 = Math.cos(3 * phase);
  const sin3 = Math.sin(3 * phase);
  const linear = data.P1.map(value => 2 * amplitude * project(value, cos, sin));
  const cubic = data.F31.map((value, index) =>
    2 * amplitude ** 3 * (project(value, cos, sin) + project(data.F33[index], cos3, sin3))
  );
  const total = linear.map((value, index) => value + cubic[index]);
  const amber = "#f5bd76";
  draw(linearCanvas, data.xi, [
    {values: linear, color: "#a5d8cc", dash: []},
    {values: total, color: amber, dash: [5, 3]}
  ], "ΔCp");
  draw(cubicCanvas, data.xi, [{values: cubic, color: amber, dash: []}], "G³ ΔCp,3");
  document.getElementById("amplitude-readout").value = String(amplitude);
  phaseReadout.textContent = Math.floor(phaseAngle) + "°";
  const peakLinear = Math.max(...linear.map(Math.abs));
  const peakCubic = Math.max(...cubic.map(Math.abs));
  const ratio = peakLinear ? (100 * peakCubic / peakLinear).toFixed(2) + "%" : "—";
  document.getElementById("ratio").textContent = english
    ? " Sampled peak cubic / sampled peak linear: " + ratio
    : " 三阶项采样峰值／一阶项采样峰值：" + ratio;
}

function animate(timestamp) {
  if (previousFrame === null) previousFrame = timestamp;
  const elapsed = timestamp - previousFrame;
  if (elapsed >= 1000 / 30) {
    phaseAngle = (phaseAngle + 360 * elapsed / cycleDuration) % 360;
    previousFrame = timestamp;
    update();
  }
  frame = requestAnimationFrame(animate);
}

playback.addEventListener("click", () => {
  if (frame === null) {
    previousFrame = null;
    frame = requestAnimationFrame(animate);
    playback.textContent = english ? "Pause" : "暂停";
  } else {
    cancelAnimationFrame(frame);
    frame = null;
    playback.textContent = english ? "Play" : "播放";
  }
});

document.querySelector(".plot-controls").addEventListener("input", update);
document.querySelector(".plot-controls").addEventListener("submit", event => event.preventDefault());
new ResizeObserver(update).observe(document.querySelector(".plot-grid"));
update();
frame = requestAnimationFrame(animate);
