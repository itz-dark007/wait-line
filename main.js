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

// Chapter 4: The Invisible Spike
const ch4Card = document.getElementById("chapter-4");
const ch4Canvas = ch4Card?.querySelector("canvas.sim");
const ch4Controls = ch4Card?.querySelector(".controls");
if (ch4Canvas && ch4Controls) {
  const group4 = document.createElement("div");
  group4.className = "control-group";
  const label4 = document.createElement("label");
  label4.textContent = "Utilization ";
  const slider4 = document.createElement("input");
  slider4.type = "range"; slider4.min = "50"; slider4.max = "98"; slider4.step = "1"; slider4.value = "70";
  slider4.setAttribute("aria-label", "Utilization percentage");
  const val4 = document.createElement("output");
  val4.className = "slider-val"; val4.textContent = "70%";
  label4.append(slider4, val4);
  const reset4 = document.createElement("button");
  reset4.type = "button"; reset4.textContent = "Reset";
  group4.append(label4, reset4);

  const readouts4 = document.createElement("div");
  readouts4.className = "control-readouts";
  readouts4.innerHTML =
    '<span class="metric">Queue Depth <output class="readout" data-role="qlen">0</output></span>' +
    '<span class="metric">Avg Wait <output class="readout readout-wide" data-role="avg">—</output></span>';
  const qlenOut = readouts4.querySelector('[data-role="qlen"]');
  const avg4Out = readouts4.querySelector('[data-role="avg"]');

  const takeaway4 = document.createElement("p");
  takeaway4.className = "sim-takeaway is-visible";
  takeaway4.setAttribute("role", "status");
  takeaway4.setAttribute("aria-live", "polite");
  ch4Controls.append(group4, readouts4);
  ch4Card.appendChild(takeaway4);

  const ch4Sim = new QueueSim(ch4Canvas, {
    spikeMode: true,
    utilization: 0.7,
    onUpdate(s) {
      const pct = Math.round(s.utilization * 100);
      val4.textContent = `${pct}%`;
      if (document.activeElement !== slider4) slider4.value = String(pct);
      qlenOut.textContent = String(s.queueLength);
      avg4Out.textContent = fmt(s.avgWait || null);
      const alert = s.utilization >= 0.85;
      takeaway4.classList.toggle("is-alert", alert);
      takeaway4.textContent = alert
        ? "Past 85%, tiny hiccups stop clearing before the next wave arrives."
        : "Below 85%, the line has enough breathing room to drain between rushes.";
    },
  });
  slider4.addEventListener("input", () => ch4Sim.setUtilization(Number(slider4.value) / 100));
  reset4.addEventListener("click", () => { slider4.value = "70"; ch4Sim.setUtilization(0.7); ch4Sim.reset(); });
  sims.push(ch4Sim);
}

// Chapter 5: Burstiness: Clumps vs. Steady Flow
const ch5Card = document.getElementById("chapter-5");
const ch5Canvas = ch5Card?.querySelector("canvas.sim");
const ch5Controls = ch5Card?.querySelector(".controls");
if (ch5Canvas && ch5Controls) {
  const group5 = document.createElement("div");
  group5.className = "control-group";
  const label5 = document.createElement("label");
  label5.textContent = "Clumpiness ";
  const slider5 = document.createElement("input");
  slider5.type = "range"; slider5.min = "0"; slider5.max = "1"; slider5.step = "0.1"; slider5.value = "0";
  slider5.setAttribute("aria-label", "Clumpiness");
  const val5 = document.createElement("output");
  val5.className = "slider-val"; val5.textContent = "0.0";
  label5.append(slider5, val5);
  const steadyBtn = document.createElement("button");
  steadyBtn.type = "button"; steadyBtn.className = "preset-btn is-active"; steadyBtn.textContent = "Steady";
  const clumpBtn = document.createElement("button");
  clumpBtn.type = "button"; clumpBtn.className = "preset-btn"; clumpBtn.textContent = "Bus Clumps";
  const reset5 = document.createElement("button");
  reset5.type = "button"; reset5.textContent = "Reset";
  group5.append(label5, steadyBtn, clumpBtn, reset5);

  const readouts5 = document.createElement("div");
  readouts5.className = "control-readouts";
  readouts5.innerHTML =
    '<span class="metric">Avg Wait <output class="readout readout-wide" data-role="avg">—</output></span>' +
    '<span class="metric">Served <output class="readout" data-role="served">0</output></span>';
  const avg5Out = readouts5.querySelector('[data-role="avg"]');
  const servedOut = readouts5.querySelector('[data-role="served"]');
  ch5Controls.append(group5, readouts5);

  const ch5Sim = new QueueSim(ch5Canvas, {
    burstMode: true,
    clumpiness: 0,
    onUpdate(s) {
      val5.textContent = s.clumpiness.toFixed(1);
      if (document.activeElement !== slider5) slider5.value = String(s.clumpiness);
      steadyBtn.classList.toggle("is-active", s.clumpiness <= 0.05);
      clumpBtn.classList.toggle("is-active", s.clumpiness >= 0.95);
      avg5Out.textContent = fmt(s.avgWait || null);
      servedOut.textContent = String(s.servedCount);
    },
  });
  slider5.addEventListener("input", () => ch5Sim.setClumpiness(Number(slider5.value)));
  steadyBtn.addEventListener("click", () => { slider5.value = "0"; ch5Sim.setClumpiness(0); });
  clumpBtn.addEventListener("click", () => { slider5.value = "1"; ch5Sim.setClumpiness(1); });
  reset5.addEventListener("click", () => ch5Sim.reset());
  sims.push(ch5Sim);
}

// Chapter 6: The Illusion of "Almost There"
const ch6Card = document.getElementById("chapter-6");
const ch6Canvas = ch6Card?.querySelector("canvas.sim");
const ch6Controls = ch6Card?.querySelector(".controls");
if (ch6Canvas && ch6Controls) {
  const group6 = document.createElement("div");
  group6.className = "control-group";
  const toggle6 = document.createElement("div");
  toggle6.className = "toggle-group";
  const frozenBtn = document.createElement("button");
  frozenBtn.type = "button"; frozenBtn.className = "toggle-btn"; frozenBtn.textContent = "Blank Timer";
  const progBtn = document.createElement("button");
  progBtn.type = "button"; progBtn.className = "toggle-btn is-active"; progBtn.textContent = "Live Progress Bars";
  toggle6.append(frozenBtn, progBtn);
  const restart6 = document.createElement("button");
  restart6.type = "button"; restart6.textContent = "Restart";
  group6.append(toggle6, restart6);

  const readouts6 = document.createElement("div");
  readouts6.className = "control-readouts";
  readouts6.innerHTML =
    '<span class="metric">Actual Wait <output class="readout readout-wide" data-role="act">0.0s</output></span>' +
    '<span class="metric">Felt Wait <output class="readout readout-wide" data-role="felt">0.0s</output></span>';
  const actOut = readouts6.querySelector('[data-role="act"]');
  const feltOut = readouts6.querySelector('[data-role="felt"]');
  const note6 = document.createElement("p");
  note6.className = "sim-takeaway is-visible";
  ch6Controls.append(group6, readouts6);
  ch6Card.appendChild(note6);

  const ch6Sim = new QueueSim(ch6Canvas, {
    perceptionMode: "progress",
    onUpdate(s) {
      frozenBtn.classList.toggle("is-active", s.perceptionMode === "frozen");
      progBtn.classList.toggle("is-active", s.perceptionMode === "progress");
      actOut.textContent = fmt(s.actualWait);
      feltOut.textContent = fmt(s.perceivedWait);
      note6.classList.toggle("is-alert", s.perceptionMode === "frozen");
      note6.textContent = s.perceptionMode === "frozen"
        ? "With zero cues, an idle wait feels ~55% longer than the clock says."
        : "Clear steps turn the same wait into forward motion—feeling shorter.";
    },
  });
  frozenBtn.addEventListener("click", () => ch6Sim.setPerceptionMode("frozen"));
  progBtn.addEventListener("click", () => ch6Sim.setPerceptionMode("progress"));
  restart6.addEventListener("click", () => ch6Sim.reset());
  sims.push(ch6Sim);
}

// Chapter 7: Beat the Bottleneck
const ch7Card = document.getElementById("chapter-7");
const ch7Canvas = ch7Card?.querySelector("canvas.sim");
const ch7Controls = ch7Card?.querySelector(".controls");
if (ch7Canvas && ch7Controls) {
  const picked = new Set();
  const group7 = document.createElement("div");
  group7.className = "control-group";
  const budgetBadge = document.createElement("span");
  budgetBadge.className = "badge"; budgetBadge.textContent = "Budget: 2 / 2";
  const targetBadge = document.createElement("span");
  targetBadge.className = "badge badge-target"; targetBadge.textContent = "Target: < 8.0s";
  const upgrades = [
    ["counter", "+1 Counter"],
    ["speed", "Faster Shots"],
    ["single", "Single Shared Line"],
  ].map(([key, label]) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "preset-btn"; b.textContent = label; b.dataset.up = key;
    group7.appendChild(b);
    return b;
  });
  const reset7 = document.createElement("button");
  reset7.type = "button"; reset7.textContent = "Reset Wave";
  group7.append(budgetBadge, targetBadge, reset7);

  const readouts7 = document.createElement("div");
  readouts7.className = "control-readouts";
  readouts7.innerHTML = '<span class="metric">Avg Wait <output class="readout readout-wide" data-role="avg">—</output></span>';
  const avg7Out = readouts7.querySelector('[data-role="avg"]');
  const status7 = document.createElement("p");
  status7.className = "sim-status";
  ch7Controls.append(group7, readouts7);
  ch7Card.appendChild(status7);

  const ch7Sim = new QueueSim(ch7Canvas, {
    puzzleMode: true,
    onUpdate(s) {
      avg7Out.textContent = fmt(s.avgWait || null);
      const pass = s.servedCount >= 6 && s.avgWait < 8.0;
      const fail = s.servedCount >= 6 && s.avgWait >= 8.0;
      status7.classList.toggle("is-pass", pass);
      status7.classList.toggle("is-retry", fail);
      status7.textContent = pass
        ? `Pass — average wait is ${s.avgWait.toFixed(1)}s (under the 8.0s target).`
        : fail ? `Over target at ${s.avgWait.toFixed(1)}s — try a different upgrade pair.`
        : "Pick up to 2 upgrades to tame the morning rush.";
    },
  });
  const applyUpgrades = () => {
    budgetBadge.textContent = `Budget: ${2 - picked.size} / 2`;
    upgrades.forEach((b) => {
      const on = picked.has(b.dataset.up);
      b.classList.toggle("is-active", on);
      b.disabled = !on && picked.size >= 2;
    });
    ch7Sim.serviceSpeed = picked.has("speed") ? 1.5 : 1.0;
    ch7Sim.queueMode = picked.has("single") ? "single" : "separate";
    ch7Sim.laneCount = picked.has("counter") ? 3 : 2;
    ch7Sim.reset();
  };
  upgrades.forEach((b) => b.addEventListener("click", () => {
    const k = b.dataset.up;
    if (picked.has(k)) picked.delete(k);
    else if (picked.size < 2) picked.add(k);
    applyUpgrades();
  }));
  reset7.addEventListener("click", () => ch7Sim.reset());
  applyUpgrades();
  sims.push(ch7Sim);
}

// Chapter 8: The Cafe Sandbox
const ch8Card = document.getElementById("chapter-8");
const ch8Canvas = ch8Card?.querySelector("canvas.sim");
const ch8Controls = ch8Card?.querySelector(".controls");
if (ch8Canvas && ch8Controls) {
  ch8Controls.classList.add("sandbox-controls");
  const mkSlider = (label, min, max, step, val, fmtVal) => {
    const lbl = document.createElement("label");
    lbl.textContent = label;
    const inp = document.createElement("input");
    inp.type = "range"; inp.min = String(min); inp.max = String(max); inp.step = String(step); inp.value = String(val);
    inp.setAttribute("aria-label", label);
    const out = document.createElement("output");
    out.className = "slider-val"; out.textContent = fmtVal(val);
    lbl.append(inp, out);
    ch8Controls.appendChild(lbl);
    return { inp, out, fmtVal };
  };
  const sArr = mkSlider("Arrivals", 0.2, 1.5, 0.05, 0.75, (v) => `${Number(v).toFixed(2)}`);
  const sSpd = mkSlider("Service", 0.6, 2.2, 0.1, 1.0, (v) => `${Number(v).toFixed(1)}×`);
  const sClu = mkSlider("Clumps", 0, 1, 0.1, 0.1, (v) => `${Number(v).toFixed(1)}`);
  const sPat = mkSlider("Patience", 6, 35, 1, 18, (v) => `${Math.round(v)}s`);

  const row = document.createElement("div");
  row.className = "sandbox-row";
  const grp = document.createElement("div");
  grp.className = "control-group";
  const laneToggle = document.createElement("div");
  laneToggle.className = "toggle-group";
  const sSingle = document.createElement("button");
  sSingle.type = "button"; sSingle.className = "toggle-btn is-active"; sSingle.textContent = "Single";
  const sSep = document.createElement("button");
  sSep.type = "button"; sSep.className = "toggle-btn"; sSep.textContent = "Separate";
  laneToggle.append(sSingle, sSep);
  const spdBtns = [1, 4, 10].map((m) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = `preset-btn${m === 1 ? " is-active" : ""}`; b.textContent = `${m}x`;
    b.dataset.spd = String(m);
    return b;
  });
  const reset8 = document.createElement("button");
  reset8.type = "button"; reset8.textContent = "Reset";
  grp.append(laneToggle, ...spdBtns, reset8);

  const readouts8 = document.createElement("div");
  readouts8.className = "control-readouts";
  readouts8.innerHTML =
    '<span class="metric">Avg Wait <output class="readout readout-wide" data-role="avg">—</output></span>' +
    '<span class="metric">Served <output class="readout" data-role="served">0</output></span>' +
    '<span class="metric">Left <output class="readout" data-role="left">0</output></span>';
  row.append(grp, readouts8);
  ch8Controls.appendChild(row);

  const hist = document.createElement("div");
  hist.className = "histogram";
  const labels = ["0–5s", "5–10s", "10–20s", "20s+"];
  const histEls = labels.map((l) => {
    const col = document.createElement("div");
    col.className = "hist-col";
    col.innerHTML = `<div class="hist-track"><div class="hist-bar" style="height:2px"></div></div><div class="hist-meta"><span>${l}</span><span>0</span></div>`;
    hist.appendChild(col);
    return { bar: col.querySelector(".hist-bar"), cnt: col.querySelector(".hist-meta span:last-child") };
  });
  ch8Card.appendChild(hist);

  const avg8Out = readouts8.querySelector('[data-role="avg"]');
  const served8Out = readouts8.querySelector('[data-role="served"]');
  const left8Out = readouts8.querySelector('[data-role="left"]');
  const ch8Sim = new QueueSim(ch8Canvas, {
    sandboxMode: true, lanes: 3, queueMode: "single", arrivalRate: 0.75, serviceSpeed: 1.0, clumpiness: 0.1, patience: 18,
    onUpdate(s) {
      sSingle.classList.toggle("is-active", s.queueMode === "single");
      sSep.classList.toggle("is-active", s.queueMode === "separate");
      spdBtns.forEach((b) => b.classList.toggle("is-active", Number(b.dataset.spd) === s.speed));
      avg8Out.textContent = fmt(s.avgWait || null);
      served8Out.textContent = String(s.servedCount);
      left8Out.textContent = String(s.walkedCount);
      const maxC = Math.max(1, ...labels.map((l) => s.buckets[l] ?? 0));
      labels.forEach((l, i) => {
        const c = s.buckets[l] ?? 0;
        histEls[i].bar.style.height = `${Math.max(2, Math.round((c / maxC) * 32))}px`;
        histEls[i].cnt.textContent = String(c);
      });
    },
  });
  sArr.inp.addEventListener("input", () => { sArr.out.textContent = sArr.fmtVal(sArr.inp.value); ch8Sim.setArrivalRate(Number(sArr.inp.value)); });
  sSpd.inp.addEventListener("input", () => { sSpd.out.textContent = sSpd.fmtVal(sSpd.inp.value); ch8Sim.setServiceSpeed(Number(sSpd.inp.value)); });
  sClu.inp.addEventListener("input", () => { sClu.out.textContent = sClu.fmtVal(sClu.inp.value); ch8Sim.setClumpiness(Number(sClu.inp.value)); });
  sPat.inp.addEventListener("input", () => { sPat.out.textContent = sPat.fmtVal(sPat.inp.value); ch8Sim.setPatience(Number(sPat.inp.value)); });
  sSingle.addEventListener("click", () => ch8Sim.setQueueMode("single"));
  sSep.addEventListener("click", () => ch8Sim.setQueueMode("separate"));
  spdBtns.forEach((b) => b.addEventListener("click", () => ch8Sim.setSpeed(Number(b.dataset.spd))));
  reset8.addEventListener("click", () => ch8Sim.reset());
  sims.push(ch8Sim);
}

window.waitlineSims = sims;
