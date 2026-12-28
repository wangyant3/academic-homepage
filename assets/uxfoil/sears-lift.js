(() => {
  const demo = document.querySelector(".sears-lift");
  const coefficients = JSON.parse(demo.dataset.coefficients);
  const slider = demo.querySelector("#sears-frequency");
  const readout = demo.querySelector("#sears-frequency-value");
  const namespace = "http://www.w3.org/2000/svg";
  const left = 34;
  const top = 12;
  const width = 310;
  const height = 146;
  const y = (lift) => top + height * (1 - lift) / 2;

  function add(svg, tag, attributes, label = "") {
    const element = document.createElementNS(namespace, tag);
    for (const [name, value] of Object.entries(attributes)) {
      element.setAttribute(name, value);
    }
    element.textContent = label;
    svg.append(element);
    return element;
  }

  for (const svg of demo.querySelectorAll("svg")) {
    for (const lift of [-1, -.5, 0, .5, 1]) {
      const row = y(lift);
      add(svg, "line", {
        x1: left, x2: left + width, y1: row, y2: row,
        class: lift === 0 ? "baseline" : "gridline",
      });
      add(svg, "text", { x: left - 7, y: row + 4, "text-anchor": "end" }, String(lift));
    }
    for (const degrees of [0, 90, 180, 270, 360]) {
      const column = left + width * degrees / 360;
      add(svg, "line", { x1: column, x2: column, y1: top, y2: top + height, class: "gridline" });
      add(svg, "text", { x: column, y: 176, "text-anchor": "middle" }, degrees + "°");
    }
    add(svg, "text", { x: left + width / 2, y: 195, "text-anchor": "middle" }, "ωt");
  }

  const components = demo.querySelector('[data-plot="components"]');
  const paths = ["quasi-steady", "added-mass", "wake-lift"].map((style) =>
    add(components, "path", { class: style })
  );
  const total = add(demo.querySelector('[data-plot="total"]'), "path", { class: "total-lift" });
  const samples = Array.from({ length: 121 }, (_, i) => {
    const phase = 2 * Math.PI * i / 120;
    return [left + width * i / 120, Math.cos(phase), Math.sin(phase)];
  });

  function draw() {
    const k = slider.valueAsNumber;
    const [qr, qi, ar, ai, wr, wi] = coefficients[Math.round(k * 100)];
    const traces = [[qr, qi], [ar, ai], [wr, wi], [qr + ar + wr, qi + ai + wi]];
    [...paths, total].forEach((path, curve) => {
      const [real, imag] = traces[curve];
      const points = samples.map(([x, cos, sin]) =>
        x.toFixed(2) + "," + y(real * cos - imag * sin).toFixed(2)
      );
      path.setAttribute("d", "M" + points.join(" L"));
    });
    readout.value = k.toFixed(2);
  }

  slider.addEventListener("input", draw);
  draw();
  demo.hidden = false;
})();
