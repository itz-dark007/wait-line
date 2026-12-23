import { QueueSim } from "./queueSim.js";

const fmt = (t) => (t == null ? "—" : `${t.toFixed(1)}s`);
const ch1Card = document.getElementById("chapter-1");
const ch1Canvas = ch1Card?.querySelector("canvas.sim");
const ch1Controls = ch1Card?.querySelector(".controls");
const sims = [];

if (ch1Canvas && ch1Controls) {
  const group = document.createElement("div");
  group.className = "control-group";
  const laneBtns = [0, 1, 2].map((i) => {
    const b = document.createElement("button");
    b.type = "button"; b.textContent = `Lane ${i + 1}`; b.className = "lane-btn";
    b.addEventListener("click", () => ch1Sim.selectLane(i));
    group.appendChild(b);
    return b;
  });
  const resetBtn = document.createElement("button");
  resetBtn.type = "button"; resetBtn.textContent = "Reset";
  resetBtn.addEventListener("click", () => ch1Sim.reset());
  group.appendChild(resetBtn);

  const readouts = document.createElement("div");
  readouts.className = "control-readouts";
  readouts.innerHTML =
    '<span class="metric">Your wait <output class="readout readout-wide" data-role="you">—</output></span>' +
    '<span class="metric">Fastest other <output class="readout readout-wide" data-role="other">—</output></span>';
  const yourOut = readouts.querySelector('[data-role="you"]');
  const otherOut = readouts.querySelector('[data-role="other"]');

  const reaction = document.createElement("p");
  reaction.className = "sim-reaction";
  reaction.setAttribute("role", "status");
  reaction.setAttribute("aria-live", "polite");
  ch1Controls.append(group, readouts);
  ch1Card.appendChild(reaction);

  const ch1Sim = new QueueSim(ch1Canvas, {
    lanes: 3,
    pickLaneMode: true,
    onUpdate(s) {
      laneBtns.forEach((b, i) => {
        b.classList.toggle("is-active", s.selectedLane === i || s.hoveredLane === i);
        b.disabled = s.phase !== "pick" && s.selectedLane !== i;
      });
      resetBtn.textContent = s.phase === "pick" ? "Reset" : "Try Again";
      yourOut.textContent = fmt(s.yourWait);
      otherOut.textContent = fmt(s.fastestOtherTime);
      if (s.phase === "pick") { reaction.textContent = ""; reaction.classList.remove("is-visible"); }
    },
    onComplete({ yourWait, fastestOtherLane, fastestOtherTime }) {
      const other = fastestOtherLane >= 0 ? `Lane ${fastestOtherLane + 1}` : "Another lane";
      reaction.textContent = fastestOtherTime != null && fastestOtherTime < yourWait
        ? `You waited ${yourWait.toFixed(1)}s. ${other} finished in ${fastestOtherTime.toFixed(1)}s.`
        : `You waited ${yourWait.toFixed(1)}s. Try another lane to compare.`;
      reaction.classList.add("is-visible");
    },
  });
  sims.push(ch1Sim);
}

document.querySelectorAll(".chapter-card:not(#chapter-1) canvas.sim").forEach((canvas) => {
  sims.push(new QueueSim(canvas, { label: "Coming in next chapter" }));
});
window.waitlineSims = sims;
