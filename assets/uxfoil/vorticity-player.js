const flow = document.getElementById("flow");
const toggle = document.getElementById("toggle");

function updateToggle() {
  toggle.textContent = flow.paused ? toggle.dataset.resume : toggle.dataset.pause;
}

toggle.addEventListener("click", () => {
  if (flow.paused) {
    flow.play().catch(updateToggle);
  } else {
    flow.pause();
  }
});
flow.addEventListener("play", updateToggle);
flow.addEventListener("pause", updateToggle);
toggle.hidden = false;
updateToggle();
flow.play().catch(updateToggle);
