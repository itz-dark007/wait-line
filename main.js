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

// Chapter 2: One Line vs. Many Lines
const ch2Card = document.getElementById("chapter-2");
const ch2Canvas = ch2Card?.querySelector("canvas.sim");
const ch2Controls = ch2Card?.querySelector(".controls");
if (ch2Canvas && ch2Controls) {
  const group = document.createElement("div");
  group.className = "control-group";
  const toggle = document.createElement("div");
  toggle.className = "toggle-group";
  const sepBtn = document.createElement("button");
  sepBtn.type = "button"; sepBtn.className = "toggle-btn is-active"; sepBtn.textContent = "4 Separate Lines";
  const oneBtn = document.createElement("button");
  oneBtn.type = "button"; oneBtn.className = "toggle-btn"; oneBtn.textContent = "1 Shared Line";
  toggle.append(sepBtn, oneBtn);
  const slowBtn = document.createElement("button");
  slowBtn.type = "button"; slowBtn.textContent = "Drop Slow Customer";
  const reset2 = document.createElement("button");
  reset2.type = "button"; reset2.textContent = "Reset";
  group.append(toggle, slowBtn, reset2);

  const readouts2 = document.createElement("div");
  readouts2.className = "control-readouts";
  readouts2.innerHTML =
    '<span class="metric">Avg Wait <output class="readout readout-wide" data-role="avg">—</output></span>' +
    '<span class="metric">Max Wait <output class="readout readout-wide" data-role="max">—</output></span>';
  const avgOut = readouts2.querySelector('[data-role="avg"]');
  const maxOut = readouts2.querySelector('[data-role="max"]');
  ch2Controls.append(group, readouts2);

  const ch2Sim = new QueueSim(ch2Canvas, {
    lanes: 4,
    queueMode: "separate",
    onUpdate(s) {
      sepBtn.classList.toggle("is-active", s.queueMode === "separate");
      oneBtn.classList.toggle("is-active", s.queueMode === "single");
      avgOut.textContent = fmt(s.avgWait);
      maxOut.textContent = fmt(s.maxWait);
    },
  });
  sepBtn.addEventListener("click", () => ch2Sim.setQueueMode("separate"));
  oneBtn.addEventListener("click", () => ch2Sim.setQueueMode("single"));
  slowBtn.addEventListener("click", () => ch2Sim.triggerSlowCustomer());
  reset2.addEventListener("click", () => ch2Sim.reset());
  sims.push(ch2Sim);
}

// Chapter 3: The Lane-Hopper's Curse
const ch3Card = document.getElementById("chapter-3");
const ch3Canvas = ch3Card?.querySelector("canvas.sim");
const ch3Controls = ch3Card?.querySelector(".controls");
if (ch3Canvas && ch3Controls) {
  const reset3 = document.createElement("button");
  reset3.type = "button"; reset3.textContent = "Reset Run";
  const readouts3 = document.createElement("div");
  readouts3.className = "control-readouts";
  readouts3.innerHTML =
    '<span class="metric">Switches <output class="readout" data-role="sw">0</output></span>' +
    '<span class="metric">Your Wait <output class="readout readout-wide" data-role="wait">—</output></span>' +
    '<span class="metric">Old Lane Beat You <output class="readout readout-wide" data-role="lost">0 / 0</output></span>';
  const swOut = readouts3.querySelector('[data-role="sw"]');
  const waitOut = readouts3.querySelector('[data-role="wait"]');
  const lostOut = readouts3.querySelector('[data-role="lost"]');
  const takeaway = document.createElement("p");
  takeaway.className = "sim-takeaway is-visible";
  takeaway.setAttribute("role", "status");
  takeaway.setAttribute("aria-live", "polite");
  ch3Controls.append(reset3, readouts3);
  ch3Card.appendChild(takeaway);

  const ch3Sim = new QueueSim(ch3Canvas, {
    lanes: 3,
    hopperMode: true,
    onUpdate(s) {
      swOut.textContent = String(s.switches);
      waitOut.textContent = fmt(s.yourWait);
      lostOut.textContent = `${s.oldLaneWon} / ${s.switchChecks}`;
      takeaway.textContent = s.takeaway;
    },
  });
  reset3.addEventListener("click", () => ch3Sim.reset());
  sims.push(ch3Sim);
}

document.querySelectorAll(".chapter-card:not(#chapter-1):not(#chapter-2):not(#chapter-3) canvas.sim").forEach((canvas) => {
  sims.push(new QueueSim(canvas, { label: "Coming in next chapter" }));
});
window.waitlineSims = sims;
