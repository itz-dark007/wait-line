const FONT_SANS = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
const FONT_MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
const C = {
  surface: "#faf9f5", card: "#ffffff", border: "#e4e2da", borderStrong: "#d5d2c8",
  ink: "#18181b", inkMuted: "#52525b", inkSubtle: "#71717a",
  accent: "#b45309", accentSoft: "#fef3c7", accentTint: "rgba(180, 83, 9, 0.08)",
};
const rand = (min, max) => min + Math.random() * (max - min);
const exp = (mean) => Math.min(mean * 6, -mean * Math.log(Math.max(1e-4, 1 - Math.random())));
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

export class QueueSim {
  constructor(canvas, options = {}) {
    if (!(canvas instanceof HTMLCanvasElement)) throw new TypeError("QueueSim requires a canvas.");
    const mode = options.pickLaneMode ? "pick" : options.perceptionMode ? "perception"
      : options.puzzleMode || options.sandboxMode ? "cafe" : options.queueMode ? "queue"
      : options.hopperMode ? "hopper" : options.spikeMode ? "spike" : options.burstMode ? "burst" : "placeholder";
    const isPuzzle = Boolean(options.puzzleMode);
    Object.assign(this, {
      canvas, ctx: canvas.getContext("2d"), mode, isPuzzle,
      width: Number(canvas.getAttribute("width")) || canvas.width || 640,
      height: Number(canvas.getAttribute("height")) || canvas.height || 320,
      label: options.label ?? "Coming in next chapter",
      laneCount: clamp(Math.round(options.lanes ?? (mode === "queue" ? 4 : mode === "cafe" ? (isPuzzle ? 2 : 3) : mode === "spike" || mode === "burst" ? 1 : 3)), 1, 6),
      pickLaneMode: mode === "pick",
      queueMode: options.queueMode ?? (isPuzzle ? "separate" : "single"),
      hopperMode: mode === "hopper",
      spikeMode: mode === "spike",
      burstMode: mode === "burst",
      perceptionMode: options.perceptionMode === "frozen" ? "frozen" : "progress",
      utilization: clamp(Number(options.utilization ?? 0.7), 0.5, 0.98),
      clumpiness: clamp(Number(options.clumpiness ?? (isPuzzle ? 0.25 : 0)), 0, 1),
      arrivalRate: clamp(Number(options.arrivalRate ?? (isPuzzle ? 0.56 : 0.75)), 0.15, 2.0),
      serviceSpeed: clamp(Number(options.serviceSpeed ?? 1), 0.5, 2.5),
      patience: Number(options.patience ?? (isPuzzle ? 999 : 18)),
      speed: clamp(Number(options.speed ?? 1), 0.5, 10),
      timeScale: options.timeScale ?? (mode === "queue" ? 2.1 : mode === "spike" || mode === "burst" ? 2.4 : mode === "cafe" ? 1.8 : mode === "perception" ? 1.4 : 1.75),
      onUpdate: options.onUpdate ?? null, onComplete: options.onComplete ?? null,
      phase: "idle", nextId: 1, hoveredLane: -1, servedCount: 0, walkedCount: 0, avgWait: 0, _raf: 0, _lastTime: 0, _lastEmit: 0,
    });
    this._onMove = (e) => {
      if (this.mode === "pick" && this.phase !== "pick") return;
      if (this.mode === "hopper" && this.phase !== "running") return;
      const lane = this._hitTestLane(e);
      if (lane !== this.hoveredLane) { this.hoveredLane = lane; this._emit(true); }
    };
    this._onLeave = () => { if (this.hoveredLane !== -1) { this.hoveredLane = -1; this._emit(true); } };
    this._onDown = (e) => {
      const l = this._hitTestLane(e);
      if (this.mode === "pick" && this.phase === "pick" && l >= 0) this.selectLane(l);
      else if (this.mode === "hopper") {
        if (this.phase === "running" && l >= 0) this.hopToLane(l);
        else if (this.phase === "between") this._startHopperRound();
      }
    };
    this._tick = (now) => {
      const dt = Math.min(Math.max((now - this._lastTime) / 1000, 0), 0.05);
      this._lastTime = now;
      this._update(dt);
      this._render();
      if (now - this._lastEmit >= 65) { this._emit(false); this._lastEmit = now; }
      this._raf = requestAnimationFrame(this._tick);
    };
    this._configureResolution();
    if (this.mode !== "placeholder") {
      if (this.mode === "pick" || this.mode === "hopper") {
        canvas.classList.add("sim-interactive");
        canvas.addEventListener("pointermove", this._onMove);
        canvas.addEventListener("pointerleave", this._onLeave);
        canvas.addEventListener("pointerdown", this._onDown);
      }
      this.reset();
      this._lastTime = performance.now();
      this._raf = requestAnimationFrame(this._tick);
    } else {
      this.drawPlaceholder();
    }
  }

  _configureResolution() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.width * dpr);
    this.canvas.height = Math.round(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  _geo() {
    const top = 46, gap = this.mode === "queue" ? 10 : 12, left = 24, right = this.width - 24, counterX = right - 44;
    const rowH = (this.height - 20 - top - gap * (this.laneCount - 1)) / this.laneCount;
    return { top, gap, rowH, left, right, counterX, headX: counterX - 66, slotGap: this.mode === "queue" ? 40 : 62 };
  }

  _laneY(lane) { const g = this._geo(); return g.top + lane * (g.rowH + g.gap) + g.rowH / 2; }
  _slotX(slot) { const g = this._geo(); return g.headX - slot * g.slotGap; }
  _laneQueue(lane) { return this.customers.filter((c) => c.lane === lane); }

  _hitTestLane(e) {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.height) return -1;
    const y = ((e.clientY - rect.top) / rect.height) * this.height;
    const g = this._geo();
    for (let i = 0; i < this.laneCount; i++) {
      const y0 = g.top + i * (g.rowH + g.gap);
      if (y >= y0 && y <= y0 + g.rowH) return i;
    }
    return -1;
  }

  _circle(x, y, r, fill, stroke, lw = 1) {
    const { ctx } = this;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
  }

  getQueueLength() {
    if (this.mode === "placeholder" || this.mode === "perception") return 0;
    if ((this.mode === "queue" || this.mode === "cafe") && this.queueMode === "single") return this.sharedQueue.length;
    const active = new Set(this.counters.map((c) => c.current?.id).filter(Boolean));
    return this.customers.filter((c) => !active.has(c.id)).length;
  }

  getWaitBuckets() {
    const b = { "0–5s": 0, "5–10s": 0, "10–20s": 0, "20s+": 0 };
    for (const w of this.waitSamples ?? []) {
      if (w < 5) b["0–5s"] += 1;
      else if (w < 10) b["5–10s"] += 1;
      else if (w < 20) b["10–20s"] += 1;
      else b["20s+"] += 1;
    }
    return b;
  }

  setPerceptionMode(mode) {
    if (this.mode !== "perception" || (mode !== "frozen" && mode !== "progress")) return;
    this.perceptionMode = mode;
    this._resetPerception();
  }

  setLanes(n) {
    if (this.mode !== "cafe") return;
    const next = clamp(Math.round(Number(n) || 1), 1, 6);
    if (next === this.laneCount) return;
    this.laneCount = next;
    this._resetCafe();
  }

  setServiceSpeed(mult) {
    if (this.mode !== "cafe") return;
    this.serviceSpeed = clamp(Number(mult) || 1, 0.5, 2.5);
    this._emit(true);
  }

  setArrivalRate(rate) {
    if (this.mode !== "cafe") return;
    this.arrivalRate = clamp(Number(rate) || 0.5, 0.15, 2.0);
    this._emit(true);
  }

  setPatience(sec) {
    if (this.mode !== "cafe") return;
    this.patience = clamp(Number(sec) || 20, 4, 999);
    this._emit(true);
  }

  setSpeed(mult) {
    if (this.mode !== "cafe") return;
    this.speed = clamp(Number(mult) || 1, 0.5, 10);
    this._emit(true);
  }

  setUtilization(value) {
    if (this.mode !== "spike") return;
    this.utilization = clamp(Number(value) || 0.7, 0.5, 0.98);
    this.spawnTimer = Math.min(this.spawnTimer, this._spikeMeanArrival());
    this._emit(true);
  }

  setClumpiness(value) {
    if (this.mode === "cafe") {
      this.clumpiness = clamp(Number(value) || 0, 0, 1);
      return this._emit(true);
    }
    if (this.mode !== "burst") return;
    this.clumpiness = clamp(Number(value) || 0, 0, 1);
    const interval = this._burstInterval();
    this.spawnTimer = Math.min(this.spawnTimer, interval * (0.35 + Math.random() * 0.3));
    this._emit(true);
  }

  _spikeMeanArrival() { return this.meanService / this.utilization; }
  _burstAvgBatch() { return 1 + this.clumpiness * 5; }
  _burstInterval() { return this._burstAvgBatch() * this.baseInterval; }

  reset() {
    if (this.mode === "queue") return this._resetQueue();
    if (this.mode === "hopper") return this._resetHopper();
    if (this.mode === "spike") return this._resetSpike();
    if (this.mode === "burst") return this._resetBurst();
    if (this.mode === "perception") return this._resetPerception();
    if (this.mode === "cafe") return this._resetCafe();
    Object.assign(this, {
      phase: "pick", elapsed: 0, hoveredLane: -1, selectedLane: -1, fastLane: -1,
      userDone: false, userWait: 0, completedNotified: false, customers: [], departing: [], counters: [],
    });
    const { counterX } = this._geo();
    for (let lane = 0; lane < this.laneCount; lane++) {
      const y = this._laneY(lane);
      this.counters.push({ lane, x: counterX, y, current: null, progress: 0, served: 0, finishTime: null });
      for (let slot = 0; slot < 3; slot++) {
        const x = this._slotX(slot);
        this.customers.push({ id: this.nextId++, lane, serviceTime: rand(1.9, 2.5), waitTime: 0, x, y, targetX: x, targetY: y, isUser: false, isSlow: false });
      }
    }
    this._emit(true);
  }

  setQueueMode(mode) {
    if ((this.mode !== "queue" && this.mode !== "cafe") || (mode !== "single" && mode !== "separate")) return;
    this.queueMode = mode;
    return this.mode === "cafe" ? this._resetCafe() : this._resetQueue();
  }

  _resetQueue() {
    Object.assign(this, {
      phase: "running", elapsed: 0, customers: [], sharedQueue: [], departing: [], counters: [],
      waits: [], avgWait: 0, maxWait: 0, spawnTimer: 0.7, flashLane: -1, flashTimer: 0,
    });
    const { counterX } = this._geo();
    for (let lane = 0; lane < this.laneCount; lane++) {
      this.counters.push({ lane, x: counterX, y: this._laneY(lane), current: null, progress: 0, served: 0, finishTime: null });
    }
    for (let i = 0; i < 8; i++) this._spawnQueueCustomer(false, false, true);
    this._syncQueueTargets(true);
    this._emit(true);
  }

  _snakePos(idx) {
    const cols = 8, row = Math.min(2, Math.floor(idx / cols)), col = idx % cols;
    const x = row % 2 === 0 ? 378 - col * 42 : 84 + col * 42;
    return { x, y: 100 + row * 68 };
  }

  _spawnQueueCustomer(isSlow = false, toFront = false, instant = false) {
    const serviceTime = isSlow ? 11.5 : rand(2.2, 3.8);
    let lane = -1;
    if (this.queueMode === "separate") {
      let best = Infinity;
      for (let i = 0; i < this.laneCount; i++) {
        const len = this._laneQueue(i).length;
        if (len < best) { best = len; lane = i; }
      }
      if (toFront) {
        // Pick a mid/active lane to stall visibly.
        lane = this.counters.reduce((b, c) => (this._laneQueue(c.lane).length >= this._laneQueue(b).length ? c.lane : b), 0);
        this.flashLane = lane; this.flashTimer = 1.6;
      }
    }
    const c = { id: this.nextId++, lane, serviceTime, waitTime: 0, x: toFront ? 392 : 48, y: toFront ? 82 : 240, targetX: 48, targetY: 240, isUser: false, isSlow };
    if (this.queueMode === "single") {
      if (toFront) this.sharedQueue.unshift(c);
      else this.sharedQueue.push(c);
      this.customers.push(c);
    } else {
      const ctr = this.counters[lane];
      if (toFront) { c.x = ctr.x - 112; c.y = ctr.y - 16; }
      if (toFront && ctr.current) {
        const pos = this.customers.findIndex((p) => p.id === ctr.current.id);
        this.customers.splice(pos + 1, 0, c);
      } else this.customers.push(c);
      if (!ctr.current) ctr.current = c;
    }
    this._syncQueueTargets(instant);
    return c;
  }

  triggerSlowCustomer() {
    if (this.mode !== "queue") return;
    if (this.customers.length > 26) return;
    this._spawnQueueCustomer(true, true, false);
    this._emit(true);
  }

  _syncQueueTargets(instant = false) {
    if (this.queueMode === "single") {
      this.sharedQueue.forEach((c, idx) => {
        const p = this._snakePos(idx);
        c.targetX = p.x; c.targetY = p.y;
        if (instant) { c.x = p.x; c.y = p.y; }
      });
      for (const ctr of this.counters) {
        if (ctr.current) {
          ctr.current.targetX = ctr.x - 52; ctr.current.targetY = ctr.y;
          if (instant) { ctr.current.x = ctr.current.targetX; ctr.current.y = ctr.current.targetY; }
        }
      }
    } else {
      const g = this._geo();
      for (let lane = 0; lane < this.laneCount; lane++) {
        const y = this._laneY(lane);
        this._laneQueue(lane).forEach((c, slot) => {
          c.targetX = Math.max(g.left + 84, g.counterX - 56 - slot * g.slotGap);
          c.targetY = y;
          if (instant) { c.x = c.targetX; c.y = c.targetY; }
        });
      }
    }
  }

  _resetHopper() {
    Object.assign(this, { switches: 0, oldLaneWon: 0, switchChecks: 0, rounds: 0, takeaway: "Pick another lane while moving—see if your old line wins." });
    this._startHopperRound();
  }

  _startHopperRound() {
    this.rounds += 1;
    Object.assign(this, {
      phase: "running", elapsed: 0, hoveredLane: -1, userWait: 0, userDone: false,
      customers: [], departing: [], counters: [], hopChecks: [], betweenTimer: 0, spawnTimer: 2.2,
    });
    const { counterX } = this._geo();
    const userLane = (this.rounds - 1) % this.laneCount;
    const lengths = [0, 1, 2].map((i) => (i === userLane ? 3 : i === (userLane + 1) % 3 ? 2 : 4));
    for (let lane = 0; lane < this.laneCount; lane++) {
      const y = this._laneY(lane);
      const ctr = { lane, x: counterX, y, current: null, progress: 0, served: 0, finishTime: null };
      this.counters.push(ctr);
      const count = lengths[lane];
      for (let slot = 0; slot < count; slot++) {
        const x = this._slotX(slot);
        const isSlow = lane === userLane && slot === 2;
        this.customers.push({
          id: this.nextId++, lane, serviceTime: isSlow ? rand(5.2, 6.2) : rand(1.9, 2.9),
          waitTime: 0, x, y, targetX: x, targetY: y, isUser: false, isSlow, isMarker: false,
        });
      }
      if (lane === userLane) {
        const tx = this._slotX(count);
        this.customers.push({ id: this.nextId++, lane, serviceTime: rand(1.5, 2.0), waitTime: 0, x: tx, y, targetX: tx, targetY: y, isUser: true, isSlow: false });
        // Always keep someone behind YOU so abandoning your lane leaves a real tracked spot.
        const bx = this._slotX(count + 1);
        this.customers.push({ id: this.nextId++, lane, serviceTime: rand(1.7, 2.3), waitTime: 0, x: bx, y, targetX: bx, targetY: y, isUser: false, isSlow: false });
      }
      ctr.current = this._laneQueue(lane)[0] ?? null;
    }
    this.selectedLane = userLane;
    this._syncTargets();
    this._emit(true);
  }

  hopToLane(lane) {
    if (this.mode !== "hopper" || this.phase !== "running" || lane < 0 || lane >= this.laneCount) return;
    const you = this.customers.find((c) => c.isUser);
    if (!you || you.lane === lane) return;
    const oldLane = you.lane;
    const oldQ = this._laneQueue(oldLane);
    const youIdx = oldQ.findIndex((c) => c.id === you.id);
    const marker = oldQ[youIdx + 1] ?? oldQ[youIdx - 1] ?? null;
    if (marker) {
      marker.isMarker = true;
      this.hopChecks.push({ oldLane, markerId: marker.id, resolved: false });
    }
    // Remove YOU from old spot and move to the back of the new lane.
    this.customers = this.customers.filter((c) => c.id !== you.id);
    you.lane = lane;
    this.customers.push(you);
    this.selectedLane = lane;
    this.hoveredLane = -1;
    this.switches += 1;
    // Slight realistic penalty: old lane stays brisk, new lane may catch a slower order.
    const newHead = this.counters[lane].current;
    if (newHead && !newHead.isSlow && Math.random() < 0.55) { newHead.serviceTime += 1.8; newHead.isSlow = true; }
    this.takeaway = `Switched from Lane ${oldLane + 1} to the back of Lane ${lane + 1}—watch the ringed spot you left.`;
    this._syncTargets();
    this._emit(true);
  }

  selectLane(lane) {
    if (this.phase !== "pick" || lane < 0 || lane >= this.laneCount) return;
    this.selectedLane = lane; this.hoveredLane = -1; this.phase = "running"; this.elapsed = 0;
    const others = [...Array(this.laneCount).keys()].filter((i) => i !== lane);
    this.fastLane = others[Math.floor(Math.random() * others.length)];
    for (let i = 0; i < this.laneCount; i++) {
      const q = this._laneQueue(i), isUser = i === lane, isFast = i === this.fastLane;
      q.forEach((c, idx) => {
        if (isUser && idx === 2) { c.serviceTime = rand(5.8, 6.8); c.isSlow = true; }
        else c.serviceTime = isUser ? rand(1.5, 2.0) : isFast ? rand(1.4, 1.85) : rand(2.1, 2.9);
      });
      const y = this._laneY(i), tx = this._slotX(q.length);
      this.customers.push({
        id: this.nextId++, lane: i, serviceTime: isUser ? rand(1.7, 2.1) : isFast ? rand(1.4, 1.8) : rand(2.0, 2.7),
        waitTime: 0, x: tx - (isUser ? 38 : 18), y, targetX: tx, targetY: y, isUser, isSlow: false,
      });
      this.counters[i].current = this._laneQueue(i)[0] ?? null;
      this.counters[i].progress = 0;
    }
    this._syncTargets();
    this._emit(true);
  }

  _syncTargets() {
    for (let lane = 0; lane < this.laneCount; lane++) {
      const y = this._laneY(lane);
      this._laneQueue(lane).forEach((c, slot) => { c.targetX = this._slotX(slot); c.targetY = y; });
    }
  }

  _update(dt) {
    const simDt = dt * this.timeScale, ease = 1 - Math.exp(-dt * 12);
    for (const c of this.customers) { c.x += (c.targetX - c.x) * ease; c.y += (c.targetY - c.y) * ease; }
    for (let i = this.departing.length - 1; i >= 0; i--) {
      const d = this.departing[i]; d.x += dt * 78; d.alpha -= dt * 1.45;
      if (d.alpha <= 0) this.departing.splice(i, 1);
    }
    if (this.mode === "queue") return this._updateQueue(simDt, dt);
    if (this.mode === "hopper") return this._updateHopper(simDt, dt);
    if (this.mode === "spike") return this._updateSingle(simDt);
    if (this.mode === "burst") return this._updateSingle(simDt);
    if (this.mode === "perception") return this._updatePerception(simDt);
    if (this.mode === "cafe") return this._updateCafe(simDt * this.speed);
    if (this.phase !== "running") return;
    this.elapsed += simDt;
    for (const c of this.customers) { c.waitTime += simDt; if (c.isUser) this.userWait = c.waitTime; }
    let allDone = true;
    for (const ctr of this.counters) {
      if (!ctr.current) { ctr.finishTime ??= this.elapsed; continue; }
      allDone = false;
      const head = ctr.current;
      ctr.progress += simDt / head.serviceTime;
      if (ctr.progress >= 1) {
        ctr.progress = 0; ctr.served += 1;
        this.customers = this.customers.filter((c) => c.id !== head.id);
        this.departing.push({ x: ctr.x + 18, y: ctr.y, isUser: head.isUser, alpha: 1 });
        if (head.isUser) { this.userDone = true; this.userWait = head.waitTime; ctr.finishTime = head.waitTime; }
        else if (ctr.served >= 4 && ctr.finishTime === null) ctr.finishTime = this.elapsed;
        ctr.current = this._laneQueue(ctr.lane)[0] ?? null;
        this._syncTargets();
      }
    }
    if (this.userDone && !this.completedNotified) {
      this.completedNotified = true;
      const best = this._fastestOther();
      this._emit(true);
      this.onComplete?.({ selectedLane: this.selectedLane, yourWait: this.userWait, fastestOtherLane: best.lane, fastestOtherTime: best.time });
    }
    if (allDone) { this.phase = "done"; this._emit(true); }
  }

  _updateQueue(simDt, dt) {
    this.elapsed += simDt;
    if (this.flashTimer > 0) this.flashTimer = Math.max(0, this.flashTimer - dt);
    this.spawnTimer -= simDt;
    if (this.spawnTimer <= 0 && this.customers.length < 24) {
      this._spawnQueueCustomer(Math.random() < 0.08, false, false);
      this.spawnTimer = rand(0.75, 1.05);
    }
    for (const c of this.customers) c.waitTime += simDt;
    for (const ctr of this.counters) {
      if (!ctr.current && this.queueMode === "single" && this.sharedQueue.length) {
        ctr.current = this.sharedQueue.shift();
        this._syncQueueTargets();
      }
      if (!ctr.current) continue;
      const head = ctr.current;
      ctr.progress += simDt / head.serviceTime;
      if (ctr.progress >= 1) {
        ctr.progress = 0; ctr.served += 1;
        this.waits.push(head.waitTime);
        if (this.waits.length > 20) this.waits.shift();
        this.customers = this.customers.filter((c) => c.id !== head.id);
        this.departing.push({ x: ctr.x + 18, y: ctr.y, isUser: false, alpha: 1 });
        ctr.current = this.queueMode === "single" ? (this.sharedQueue.shift() ?? null) : (this._laneQueue(ctr.lane)[0] ?? null);
        this._syncQueueTargets();
      }
    }
    const doneMax = this.waits.length ? Math.max(...this.waits) : 0;
    const liveMax = this.customers.reduce((m, c) => Math.max(m, c.waitTime), 0);
    this.avgWait = this.waits.length ? this.waits.reduce((a, b) => a + b, 0) / this.waits.length : liveMax * 0.6;
    this.maxWait = Math.max(doneMax, liveMax);
  }

  _updateHopper(simDt, dt) {
    if (this.phase === "between") {
      this.betweenTimer -= dt;
      if (this.betweenTimer <= 0) this._startHopperRound();
      return;
    }
    this.elapsed += simDt;
    this.spawnTimer -= simDt;
    if (this.spawnTimer <= 0) {
      const target = Math.floor(Math.random() * this.laneCount);
      if (this._laneQueue(target).length < 5) {
        const y = this._laneY(target), tx = this._slotX(this._laneQueue(target).length);
        this.customers.push({ id: this.nextId++, lane: target, serviceTime: rand(1.9, 2.8), waitTime: 0, x: tx - 24, y, targetX: tx, targetY: y, isUser: false, isSlow: false });
      }
      this.spawnTimer = rand(1.8, 2.6);
    }
    for (const c of this.customers) { c.waitTime += simDt; if (c.isUser) this.userWait = c.waitTime; }
    for (const ctr of this.counters) {
      if (!ctr.current) continue;
      const head = ctr.current;
      ctr.progress += simDt / head.serviceTime;
      if (ctr.progress >= 1) {
        ctr.progress = 0; ctr.served += 1;
        this.customers = this.customers.filter((c) => c.id !== head.id);
        this.departing.push({ x: ctr.x + 18, y: ctr.y, isUser: head.isUser, alpha: 1 });
        if (head.isMarker) {
          for (const h of this.hopChecks) {
            if (!h.resolved && h.markerId === head.id) {
              h.resolved = true; this.switchChecks += 1; this.oldLaneWon += 1;
              this.takeaway = `Your old spot in Lane ${h.oldLane + 1} got served before you.`;
              this._emit(true);
            }
          }
        }
        if (head.isUser) {
          this.userDone = true; this.userWait = head.waitTime;
          let beatAny = false;
          for (const h of this.hopChecks) {
            if (!h.resolved) { h.resolved = true; this.switchChecks += 1; beatAny = true; }
          }
          if (beatAny) this.takeaway = `Lucky hop—you finished in ${head.waitTime.toFixed(1)}s before your old spot.`;
          else if (!this.hopChecks.length) this.takeaway = `You stayed put and finished in ${head.waitTime.toFixed(1)}s. Click another lane next round to test hopping.`;
          this.phase = "between"; this.betweenTimer = 2.0; this._emit(true);
        }
        ctr.current = this._laneQueue(ctr.lane)[0] ?? null;
        this._syncTargets();
      }
    }
  }

  _resetSpike() {
    Object.assign(this, {
      phase: "running", elapsed: 0, meanService: 1.9, customers: [], departing: [],
      counters: [{ lane: 0, x: this.width - 68, y: 244, current: null, progress: 0, served: 0, finishTime: null }],
      waits: [], avgWait: 0, servedCount: 0, spawnTimer: 0.4, history: [], _histTimer: 0,
    });
    for (let i = 0; i < 2; i++) this._spawnSingleCustomer(1.9, true);
    this._syncSingleTargets(244, true);
    this._emit(true);
  }

  _resetBurst() {
    Object.assign(this, {
      phase: "running", elapsed: 0, meanService: 1.55, baseInterval: 2.0, customers: [], departing: [],
      counters: [{ lane: 0, x: this.width - 68, y: 176, current: null, progress: 0, served: 0, finishTime: null }],
      waits: [], avgWait: 0, servedCount: 0, spawnTimer: 0.35, arrivals: [], history: [], _histTimer: 0,
    });
    this._spawnSingleCustomer(1.55, true);
    this._syncSingleTargets(176, true);
    this._emit(true);
  }

  _spawnSingleCustomer(serviceTime, instant = false, offset = 0) {
    const laneY = this.mode === "spike" ? 244 : 176;
    const tx = Math.max(54, this.counters[0].x - 54 - this.customers.length * 32);
    const c = {
      id: this.nextId++, lane: 0, serviceTime, waitTime: 0,
      x: instant ? tx : Math.max(32, tx - 30 - offset * 14), y: laneY,
      targetX: tx, targetY: laneY, isUser: false, isSlow: serviceTime > 3.6,
    };
    this.customers.push(c);
    if (!this.counters[0].current) this.counters[0].current = c;
    return c;
  }

  _syncSingleTargets(laneY, instant = false) {
    const ctrX = this.counters[0].x;
    this.customers.forEach((c, idx) => {
      c.targetX = Math.max(54, ctrX - 54 - Math.min(idx, 14) * 32);
      c.targetY = laneY;
      if (instant) { c.x = c.targetX; c.y = c.targetY; }
    });
  }

  _updateSingle(simDt) {
    this.elapsed += simDt;
    this.spawnTimer -= simDt;
    const laneY = this.mode === "spike" ? 244 : 176;
    if (this.spawnTimer <= 0) {
      if (this.mode === "spike") {
        if (this.customers.length < 34) this._spawnSingleCustomer(Math.max(0.25, exp(this.meanService)));
        this.spawnTimer = exp(this._spikeMeanArrival());
      } else {
        const avgB = this._burstAvgBatch();
        const batch = Math.floor(avgB) + (Math.random() < avgB % 1 ? 1 : 0);
        const space = Math.max(0, 30 - this.customers.length);
        const n = Math.min(batch, space);
        for (let i = 0; i < n; i++) {
          this._spawnSingleCustomer(rand(this.meanService * 0.9, this.meanService * 1.1), false, i);
        }
        if (n > 0) this.arrivals.push({ t: this.elapsed, size: n });
        this.spawnTimer = this._burstInterval();
      }
      this._syncSingleTargets(laneY);
    }
    for (const c of this.customers) c.waitTime += simDt;
    const ctr = this.counters[0];
    if (ctr.current) {
      const head = ctr.current;
      ctr.progress += simDt / head.serviceTime;
      if (ctr.progress >= 1) {
        ctr.progress = 0; ctr.served += 1; this.servedCount += 1;
        this.waits.push(head.waitTime);
        if (this.waits.length > 24) this.waits.shift();
        this.customers = this.customers.filter((c) => c.id !== head.id);
        this.departing.push({ x: ctr.x + 18, y: ctr.y, isUser: false, alpha: 1 });
        ctr.current = this.customers[0] ?? null;
        this._syncSingleTargets(laneY);
      }
    }
    if (this.waits.length) {
      this.avgWait = this.waits.reduce((a, b) => a + b, 0) / this.waits.length;
    } else if (this.customers.length) {
      this.avgWait = this.customers.reduce((a, c) => a + c.waitTime, 0) / this.customers.length;
    }
    this._histTimer += simDt;
    if (this._histTimer >= 0.45) {
      this._histTimer = 0;
      this.history.push(this.getQueueLength());
      if (this.history.length > 64) this.history.shift();
    }
    if (this.mode === "burst") {
      const cutoff = this.elapsed - 32;
      while (this.arrivals.length && this.arrivals[0].t < cutoff) this.arrivals.shift();
    }
  }

  _resetPerception() {
    Object.assign(this, {
      phase: "running", elapsed: 0, targetDuration: 12, actualWait: 0, perceivedWait: 0,
      customers: [], departing: [], counters: [],
    });
    this._emit(true);
  }

  _updatePerception(simDt) {
    if (this.phase !== "running") return;
    this.elapsed = Math.min(this.targetDuration, this.elapsed + simDt);
    this.actualWait = this.elapsed;
    const mult = this.perceptionMode === "frozen" ? 1.55 : 0.85;
    this.perceivedWait = this.elapsed * mult;
    if (this.elapsed >= this.targetDuration) {
      this.phase = "done";
      this._emit(true);
    }
  }

  _resetCafe() {
    Object.assign(this, {
      phase: "running", elapsed: 0, customers: [], sharedQueue: [], departing: [], counters: [],
      waits: [], waitSamples: [], avgWait: 0, servedCount: 0, walkedCount: 0, spawnTimer: 0.25,
      meanService: this.isPuzzle ? 3.25 : 2.8,
    });
    const { counterX } = this._geo();
    for (let lane = 0; lane < this.laneCount; lane++) {
      this.counters.push({ lane, x: counterX, y: this._laneY(lane), current: null, progress: 0, served: 0, finishTime: null });
    }
    const seed = this.isPuzzle ? 6 : 4;
    for (let i = 0; i < seed; i++) this._spawnCafeCustomer(true);
    this._syncQueueTargets(true);
    this._emit(true);
  }

  _spawnCafeCustomer(instant = false) {
    const isSlow = Math.random() < (this.isPuzzle ? 0.14 : 0.1);
    const serviceTime = (isSlow ? this.meanService * 2.2 : rand(this.meanService * 0.75, this.meanService * 1.25));
    let lane = -1;
    if (this.queueMode === "separate") {
      let best = Infinity;
      for (let i = 0; i < this.laneCount; i++) {
        const len = this._laneQueue(i).length;
        if (len < best) { best = len; lane = i; }
      }
    }
    const c = { id: this.nextId++, lane, serviceTime, waitTime: 0, x: 48, y: 160, targetX: 48, targetY: 160, isUser: false, isSlow };
    if (this.queueMode === "single") {
      this.sharedQueue.push(c);
      this.customers.push(c);
    } else {
      this.customers.push(c);
      if (!this.counters[lane].current) this.counters[lane].current = c;
    }
    if (!instant) this._syncQueueTargets(false);
  }

  _updateCafe(simDt) {
    const maxStep = 0.25;
    let rem = simDt;
    while (rem > 0) {
      const step = Math.min(rem, maxStep);
      rem -= step;
      this.elapsed += step;
      this.spawnTimer -= step;
      if (this.spawnTimer <= 0) {
        const avgBatch = 1 + this.clumpiness * 3;
        const batch = Math.floor(avgBatch) + (Math.random() < avgBatch % 1 ? 1 : 0);
        const space = Math.max(0, 36 - this.customers.length);
        for (let i = 0; i < Math.min(batch, space); i++) this._spawnCafeCustomer(false);
        this.spawnTimer = exp(avgBatch / Math.max(0.15, this.arrivalRate));
      }
      const activeIds = new Set(this.counters.map((c) => c.current?.id).filter(Boolean));
      let changed = false;
      for (let i = this.customers.length - 1; i >= 0; i--) {
        const c = this.customers[i];
        c.waitTime += step;
        if (!activeIds.has(c.id) && c.waitTime >= this.patience) {
          this.customers.splice(i, 1);
          if (this.queueMode === "single") this.sharedQueue = this.sharedQueue.filter((q) => q.id !== c.id);
          this.walkedCount += 1;
          changed = true;
        }
      }
      for (const ctr of this.counters) {
        if (!ctr.current && this.queueMode === "single" && this.sharedQueue.length) {
          ctr.current = this.sharedQueue.shift();
          changed = true;
        }
        if (!ctr.current) continue;
        const head = ctr.current;
        ctr.progress += (step * this.serviceSpeed) / head.serviceTime;
        if (ctr.progress >= 1) {
          ctr.progress = 0; ctr.served += 1; this.servedCount += 1;
          this.waits.push(head.waitTime);
          if (this.waits.length > 30) this.waits.shift();
          this.waitSamples.push(head.waitTime);
          if (this.waitSamples.length > 400) this.waitSamples.shift();
          this.customers = this.customers.filter((c) => c.id !== head.id);
          this.departing.push({ x: ctr.x + 18, y: ctr.y, isUser: false, alpha: 1 });
          ctr.current = this.queueMode === "single" ? (this.sharedQueue.shift() ?? null) : (this._laneQueue(ctr.lane)[0] ?? null);
          changed = true;
        }
      }
      if (changed) this._syncQueueTargets(false);
    }
    if (this.waits.length) this.avgWait = this.waits.reduce((a, b) => a + b, 0) / this.waits.length;
    else if (this.customers.length) this.avgWait = this.customers.reduce((a, c) => a + c.waitTime, 0) / this.customers.length;
  }

  _fastestOther() {
    let lane = -1, time = Infinity;
    for (const c of this.counters) {
      if (c.lane === this.selectedLane) continue;
      const t = c.finishTime ?? (this.phase === "pick" ? null : this.elapsed);
      if (t !== null && t < time) { time = t; lane = c.lane; }
    }
    return { lane, time: Number.isFinite(time) ? time : null };
  }

  _emit(force) {
    if (!this.onUpdate || (!force && this.phase === "pick")) return;
    if (this.mode === "queue") {
      return this.onUpdate({ queueMode: this.queueMode, avgWait: this.avgWait, maxWait: this.maxWait });
    }
    if (this.mode === "hopper") {
      return this.onUpdate({
        phase: this.phase, switches: this.switches, yourWait: this.userWait,
        oldLaneWon: this.oldLaneWon, switchChecks: this.switchChecks, takeaway: this.takeaway,
      });
    }
    if (this.mode === "spike") {
      return this.onUpdate({
        utilization: this.utilization, queueLength: this.getQueueLength(),
        avgWait: this.avgWait, servedCount: this.servedCount,
      });
    }
    if (this.mode === "burst") {
      return this.onUpdate({
        clumpiness: this.clumpiness, avgWait: this.avgWait,
        servedCount: this.servedCount, queueLength: this.getQueueLength(),
      });
    }
    if (this.mode === "perception") {
      return this.onUpdate({
        perceptionMode: this.perceptionMode, actualWait: this.actualWait,
        perceivedWait: this.perceivedWait, phase: this.phase,
      });
    }
    if (this.mode === "cafe") {
      return this.onUpdate({
        lanes: this.laneCount, serviceSpeed: this.serviceSpeed, queueMode: this.queueMode,
        arrivalRate: this.arrivalRate, clumpiness: this.clumpiness, patience: this.patience,
        speed: this.speed, avgWait: this.avgWait, servedCount: this.servedCount,
        walkedCount: this.walkedCount, queueLength: this.getQueueLength(), buckets: this.getWaitBuckets(),
      });
    }
    const best = this._fastestOther();
    this.onUpdate({
      phase: this.phase, hoveredLane: this.hoveredLane, selectedLane: this.selectedLane,
      yourWait: this.phase === "pick" ? null : this.userWait,
      fastestOtherLane: best.lane, fastestOtherTime: best.time, userDone: this.userDone,
    });
  }

  _render() {
    if (this.mode === "queue") return this._renderQueue();
    if (this.mode === "spike") return this._renderSpike();
    if (this.mode === "burst") return this._renderBurst();
    if (this.mode === "perception") return this._renderPerception();
    if (this.mode === "cafe") return this._renderCafe();
    const { ctx, width, height } = this;
    const g = this._geo();
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = C.surface; ctx.fillRect(0, 0, width, height);
    ctx.textBaseline = "middle"; ctx.textAlign = "left";
    ctx.font = `600 12px ${FONT_SANS}`; ctx.fillStyle = this.phase === "pick" || (this.mode === "hopper" && this.phase === "running") ? C.accent : C.inkMuted;
    const prompt = this.mode === "hopper"
      ? (this.phase === "between" ? "Round complete — starting next round…" : "Click any other lane to jump across")
      : (this.phase === "pick" ? "Click a lane below to join the line"
        : this.userDone ? "Done — hit Try Again to test another lane"
        : `You joined Lane ${this.selectedLane + 1} · watch the counters`);
    ctx.fillText(prompt, g.left + 2, 23);
    ctx.textAlign = "right"; ctx.font = `500 11px ${FONT_SANS}`; ctx.fillStyle = C.inkSubtle;
    ctx.fillText("COUNTER →", g.right - 2, 23);

    for (let i = 0; i < this.laneCount; i++) {
      const y0 = g.top + i * (g.rowH + g.gap), cy = y0 + g.rowH / 2;
      const isHover = this.hoveredLane === i && ((this.mode === "pick" && this.phase === "pick") || (this.mode === "hopper" && this.phase === "running" && i !== this.selectedLane));
      const isSel = this.selectedLane === i, ctr = this.counters[i];
      ctx.beginPath(); ctx.roundRect(g.left, y0, g.right - g.left, g.rowH, 10);
      ctx.fillStyle = isSel || isHover ? C.accentTint : C.card; ctx.fill();
      ctx.lineWidth = isSel || isHover ? 1.5 : 1;
      ctx.strokeStyle = isSel || isHover ? C.accent : C.border; ctx.stroke();

      ctx.textAlign = "left"; ctx.font = `600 12px ${FONT_SANS}`;
      ctx.fillStyle = isSel || isHover ? C.accent : C.inkMuted;
      ctx.fillText(`Lane ${i + 1}`, g.left + 14, cy - 10);
      ctx.font = `500 11px ${FONT_MONO}`;
      const [sub, subColor] = ctr.finishTime !== null ? [`${ctr.finishTime.toFixed(1)}s`, isSel ? C.accent : C.ink]
        : isSel && ctr.current?.isSlow ? ["slow order…", C.accent]
        : isHover ? [this.mode === "hopper" ? "Hop →" : "Join →", C.accent]
        : this.mode === "hopper" ? [`${this._laneQueue(i).length} in line`, C.inkSubtle] : [`${ctr.served}/4`, C.inkSubtle];
      ctx.fillStyle = subColor; ctx.fillText(sub, g.left + 14, cy + 10);

      if (isHover) {
        const px = this._slotX(this.mode === "hopper" ? Math.min(4, this._laneQueue(i).length) : 3);
        ctx.save(); ctx.setLineDash([4, 3]);
        this._circle(px, cy, 14, C.accentSoft, C.accent, 1.5);
        ctx.setLineDash([]); ctx.font = `700 8px ${FONT_SANS}`;
        ctx.textAlign = "center"; ctx.fillStyle = C.accent; ctx.fillText(this.mode === "hopper" ? "HOP?" : "YOU?", px, cy + 0.5);
        ctx.restore();
      }
      this._drawCounter(ctr, isSel);
    }
    for (const d of this.departing) {
      ctx.save(); ctx.globalAlpha = Math.max(0, d.alpha);
      this._circle(d.x, d.y, d.isUser ? 12 : 9, d.isUser ? C.accent : C.inkMuted);
      ctx.restore();
    }
    for (const c of this.customers) this._drawCustomer(c);
  }

  _renderQueue() {
    const { ctx, width, height } = this;
    const g = this._geo();
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = C.surface; ctx.fillRect(0, 0, width, height);
    ctx.textBaseline = "middle"; ctx.textAlign = "left";
    ctx.font = `600 12px ${FONT_SANS}`; ctx.fillStyle = C.inkMuted;
    ctx.fillText(this.queueMode === "single" ? "1 shared line — next up takes any open counter" : "4 separate lines — locked once you join", g.left + 2, 23);
    ctx.textAlign = "right"; ctx.font = `500 11px ${FONT_SANS}`; ctx.fillStyle = C.inkSubtle;
    ctx.fillText("4 COUNTERS →", g.right - 2, 23);

    if (this.queueMode === "single") {
      ctx.beginPath(); ctx.roundRect(g.left, g.top, 396, height - 20 - g.top, 10);
      ctx.fillStyle = C.card; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = C.border; ctx.stroke();
      ctx.save(); ctx.strokeStyle = C.borderStrong; ctx.lineWidth = 1.5; ctx.setLineDash([4, 4]);
      ctx.beginPath();
      for (let i = 0; i < 24; i++) { const p = this._snakePos(i); i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y); }
      ctx.stroke(); ctx.restore();
      ctx.font = `600 11px ${FONT_SANS}`; ctx.textAlign = "left"; ctx.fillStyle = C.inkSubtle;
      ctx.fillText("SHARED QUEUE · FRONT ↗", g.left + 14, g.top + 18);
    }

    for (let i = 0; i < this.laneCount; i++) {
      const y0 = g.top + i * (g.rowH + g.gap), cy = y0 + g.rowH / 2;
      const isFlash = this.queueMode === "separate" && this.flashLane === i && this.flashTimer > 0;
      const x0 = this.queueMode === "single" ? 434 : g.left;
      ctx.beginPath(); ctx.roundRect(x0, y0, g.right - x0, g.rowH, 10);
      ctx.fillStyle = isFlash ? C.accentTint : C.card; ctx.fill();
      ctx.lineWidth = isFlash ? 1.5 : 1; ctx.strokeStyle = isFlash ? C.accent : C.border; ctx.stroke();
      if (this.queueMode === "separate") {
        ctx.font = `600 11px ${FONT_SANS}`; ctx.textAlign = "left";
        ctx.fillStyle = this.counters[i].current?.isSlow ? C.ink : C.inkMuted;
        ctx.fillText(`Lane ${i + 1}`, g.left + 12, cy - 8);
        ctx.font = `500 10.5px ${FONT_MONO}`; ctx.fillStyle = C.inkSubtle;
        ctx.fillText(`${this._laneQueue(i).length} waiting`, g.left + 12, cy + 9);
      } else {
        ctx.font = `600 11px ${FONT_SANS}`; ctx.textAlign = "left"; ctx.fillStyle = C.inkMuted;
        ctx.fillText(`C${i + 1}`, x0 + 12, cy);
      }
      this._drawCounter(this.counters[i], false, 20);
    }
    for (const d of this.departing) {
      ctx.save(); ctx.globalAlpha = Math.max(0, d.alpha);
      this._circle(d.x, d.y, 8, C.inkMuted); ctx.restore();
    }
    for (const c of this.customers) this._drawCustomer(c);
  }

  _drawSingleLane(y, label, maxVis = 14) {
    const { ctx, width } = this;
    const x0 = 24, x1 = width - 24, qLen = this.getQueueLength(), hot = qLen >= 8;
    ctx.beginPath(); ctx.roundRect(x0, y - 42, x1 - x0, 84, 10);
    ctx.fillStyle = hot ? C.accentTint : C.card; ctx.fill();
    ctx.lineWidth = hot ? 1.5 : 1; ctx.strokeStyle = hot ? C.accent : C.border; ctx.stroke();
    ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.font = `600 11px ${FONT_SANS}`; ctx.fillStyle = hot ? C.accent : C.inkSubtle;
    ctx.fillText(label, x0 + 14, y - 28);
    if (qLen > maxVis) {
      ctx.font = `600 11px ${FONT_MONO}`; ctx.fillStyle = C.accent;
      ctx.fillText(`+${qLen - maxVis} more`, x0 + 14, y);
    }
    this._drawCounter(this.counters[0], hot, 26);
    for (const d of this.departing) {
      ctx.save(); ctx.globalAlpha = Math.max(0, d.alpha);
      this._circle(d.x, d.y, 8, C.inkMuted); ctx.restore();
    }
    const visible = this.customers.slice(0, maxVis + 1);
    for (const c of visible) this._drawCustomer(c);
  }

  _renderSpike() {
    const { ctx, width, height } = this;
    const u = this.utilization, qLen = this.getQueueLength(), hot = u >= 0.85;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = C.surface; ctx.fillRect(0, 0, width, height);
    ctx.textBaseline = "middle"; ctx.textAlign = "left";
    ctx.font = `600 12px ${FONT_SANS}`; ctx.fillStyle = hot ? C.accent : C.inkMuted;
    ctx.fillText(hot ? "Past 85% utilization — recovery stalls" : "Utilization vs. expected queue depth", 26, 22);
    ctx.textAlign = "right"; ctx.font = `500 11px ${FONT_MONO}`; ctx.fillStyle = C.inkSubtle;
    ctx.fillText(`ρ = ${Math.round(u * 100)}%`, width - 26, 22);

    // Mini M/M/1 curve card
    const cx = 24, cy = 40, cw = width - 48, ch = 142;
    const px = cx + 44, py = cy + 16, pw = cw - 68, ph = ch - 42;
    const xOf = (r) => px + ((r - 0.5) / 0.48) * pw;
    const yMax = 20;
    const yOf = (q) => py + ph - (Math.min(q, yMax) / yMax) * ph;

    ctx.beginPath(); ctx.roundRect(cx, cy, cw, ch, 10);
    ctx.fillStyle = C.card; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = C.border; ctx.stroke();

    // Subtle gridlines and 85% threshold
    ctx.strokeStyle = C.border; ctx.lineWidth = 1;
    for (const tick of [0, 10, 20]) {
      const ty = yOf(tick);
      ctx.beginPath(); ctx.moveTo(px, ty); ctx.lineTo(px + pw, ty); ctx.stroke();
      ctx.font = `500 10px ${FONT_MONO}`; ctx.fillStyle = C.inkSubtle; ctx.textAlign = "right";
      ctx.fillText(tick === 20 ? "20+" : String(tick), px - 8, ty + 0.5);
    }
    ctx.save(); ctx.setLineDash([4, 4]); ctx.strokeStyle = hot ? C.accent : C.borderStrong;
    ctx.beginPath(); ctx.moveTo(xOf(0.85), py); ctx.lineTo(xOf(0.85), py + ph); ctx.stroke();
    ctx.restore();
    for (const r of [0.5, 0.7, 0.85, 0.98]) {
      ctx.font = `500 10px ${FONT_MONO}`; ctx.textAlign = "center";
      ctx.fillStyle = r === 0.85 && hot ? C.accent : C.inkSubtle;
      ctx.fillText(`${Math.round(r * 100)}%`, xOf(r), py + ph + 14);
    }

    // Theoretical queue curve: Lq = r^2 / (1 - r)
    ctx.beginPath();
    for (let i = 0; i <= 60; i++) {
      const r = 0.5 + (i / 60) * 0.48;
      const lq = (r * r) / (1 - r);
      const sx = xOf(r), sy = yOf(lq);
      i === 0 ? ctx.moveTo(sx, sy) : ctx.lineTo(sx, sy);
    }
    ctx.strokeStyle = C.ink; ctx.lineWidth = 2; ctx.stroke();

    // Current utilization marker & live queue dot
    const mx = xOf(u), expected = (u * u) / (1 - u), ey = yOf(expected), ly = yOf(qLen);
    ctx.save(); ctx.strokeStyle = C.accent; ctx.lineWidth = 1.25; ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.moveTo(mx, py + ph); ctx.lineTo(mx, Math.min(ey, ly)); ctx.stroke();
    ctx.restore();
    this._circle(mx, ey, 4.5, C.card, C.ink, 1.75);
    this._circle(mx, ly, 5.5, C.accent, C.card, 1.5);

    this._drawSingleLane(244, `LIVE QUEUE · ${qLen} waiting`, 14);
  }

  _renderBurst() {
    const { ctx, width, height } = this;
    const qLen = this.getQueueLength();
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = C.surface; ctx.fillRect(0, 0, width, height);
    ctx.textBaseline = "middle"; ctx.textAlign = "left";
    ctx.font = `600 12px ${FONT_SANS}`; ctx.fillStyle = this.clumpiness >= 0.6 ? C.accent : C.inkMuted;
    ctx.fillText(this.clumpiness < 0.15 ? "Steady flow — same average arrival rate" : this.clumpiness >= 0.6 ? "Bus clumps — same rate, bigger jams" : "Mixed arrivals — clumps starting to stack", 26, 22);
    ctx.textAlign = "right"; ctx.font = `500 11px ${FONT_MONO}`; ctx.fillStyle = C.inkSubtle;
    ctx.fillText(`avg batch ${this._burstAvgBatch().toFixed(1)}`, width - 26, 22);

    // Arrival rhythm strip
    const sx = 24, sy = 40, sw = width - 48, sh = 74;
    ctx.beginPath(); ctx.roundRect(sx, sy, sw, sh, 10);
    ctx.fillStyle = C.card; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = C.border; ctx.stroke();
    ctx.font = `600 10.5px ${FONT_SANS}`; ctx.textAlign = "left"; ctx.fillStyle = C.inkSubtle;
    ctx.fillText("ARRIVALS OVER LAST 32s (NOW →)", sx + 12, sy + 16);
    const baseLine = sy + sh - 14;
    ctx.strokeStyle = C.border; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(sx + 12, baseLine); ctx.lineTo(sx + sw - 12, baseLine); ctx.stroke();
    for (const a of this.arrivals) {
      const age = this.elapsed - a.t;
      if (age < 0 || age > 32) continue;
      const ax = sx + sw - 16 - (age / 32) * (sw - 32);
      const isClump = a.size >= 3;
      for (let i = 0; i < Math.min(a.size, 6); i++) {
        this._circle(ax, baseLine - 7 - i * 6.5, 2.4, isClump ? C.accent : C.ink);
      }
    }

    this._drawSingleLane(176, `COUNTER LINE · ${qLen} waiting`, 14);

    // Queue depth trace sparkline
    const gx = 24, gy = 236, gw = width - 48, gh = 64;
    ctx.beginPath(); ctx.roundRect(gx, gy, gw, gh, 10);
    ctx.fillStyle = C.card; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = C.border; ctx.stroke();
    ctx.font = `600 10.5px ${FONT_SANS}`; ctx.textAlign = "left"; ctx.fillStyle = C.inkSubtle;
    ctx.fillText("QUEUE DEPTH TRACE", gx + 12, gy + 15);
    if (this.history.length > 1) {
      const maxH = Math.max(8, ...this.history);
      ctx.beginPath();
      this.history.forEach((v, i) => {
        const tx = gx + 12 + (i / 63) * (gw - 24);
        const ty = gy + gh - 10 - (v / maxH) * (gh - 30);
        i === 0 ? ctx.moveTo(tx, ty) : ctx.lineTo(tx, ty);
      });
      ctx.strokeStyle = this.clumpiness >= 0.4 ? C.accent : C.ink; ctx.lineWidth = 1.75; ctx.stroke();
    }
  }

  _renderPerception() {
    const { ctx, width, height } = this;
    const p = this.targetDuration ? this.elapsed / this.targetDuration : 0;
    const steps = ["Order taken", "Beans ground", "Espresso pulled", "Ready"];
    const stepIdx = Math.min(3, Math.floor(p * 4));
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = C.surface; ctx.fillRect(0, 0, width, height);
    ctx.textBaseline = "middle"; ctx.textAlign = "left";
    ctx.font = `600 12px ${FONT_SANS}`; ctx.fillStyle = C.inkMuted;
    ctx.fillText("Identical 12.0s wait — two different feelings of time", 26, 22);
    ctx.textAlign = "right"; ctx.font = `500 11px ${FONT_MONO}`; ctx.fillStyle = C.inkSubtle;
    ctx.fillText(`${this.actualWait.toFixed(1)}s / ${this.targetDuration.toFixed(1)}s`, width - 26, 22);

    const drawPanel = (x, label, isProgress, active) => {
      const w = 286, h = 236, y = 48;
      ctx.beginPath(); ctx.roundRect(x, y, w, h, 10);
      ctx.fillStyle = active ? C.accentTint : C.card; ctx.fill();
      ctx.lineWidth = active ? 1.5 : 1; ctx.strokeStyle = active ? C.accent : C.border; ctx.stroke();
      ctx.textAlign = "left"; ctx.font = `600 12px ${FONT_SANS}`;
      ctx.fillStyle = active ? C.accent : C.ink; ctx.fillText(label, x + 16, y + 26);
      if (active) {
        ctx.textAlign = "right"; ctx.font = `600 10px ${FONT_SANS}`;
        ctx.fillText("VIEWING", x + w - 16, y + 26);
      }

      if (!isProgress) {
        ctx.textAlign = "center"; ctx.font = `500 13px ${FONT_SANS}`; ctx.fillStyle = C.inkSubtle;
        ctx.fillText(this.phase === "done" ? "Order ready." : "Please wait…", x + w / 2, y + 108);
        this._circle(x + w / 2, y + 142, 7, this.phase === "done" ? C.ink : C.borderStrong);
        ctx.font = `500 11px ${FONT_MONO}`; ctx.fillStyle = C.inkSubtle;
        ctx.fillText(this.phase === "done" ? `Felt like ${(this.targetDuration * 1.55).toFixed(1)}s` : "No ETA · no steps", x + w / 2, y + 188);
      } else {
        const bx = x + 20, bw = w - 40, by = y + 92;
        ctx.beginPath(); ctx.roundRect(bx, by, bw, 12, 6);
        ctx.fillStyle = C.border; ctx.fill();
        if (p > 0) {
          ctx.beginPath(); ctx.roundRect(bx, by, Math.max(10, bw * p), 12, 6);
          ctx.fillStyle = C.accent; ctx.fill();
        }
        for (let i = 0; i < 4; i++) {
          const tx = bx + (i / 3) * bw;
          this._circle(tx, by + 32, 4, i <= stepIdx ? C.accent : C.borderStrong);
        }
        ctx.textAlign = "left"; ctx.font = `600 12px ${FONT_SANS}`; ctx.fillStyle = C.ink;
        ctx.fillText(this.phase === "done" ? "Ready — enjoy!" : steps[stepIdx], bx, by - 18);
        ctx.textAlign = "right"; ctx.font = `600 11px ${FONT_MONO}`; ctx.fillStyle = C.accent;
        ctx.fillText(`${Math.round(p * 100)}%`, bx + bw, by - 18);
        ctx.textAlign = "center"; ctx.font = `500 11px ${FONT_MONO}`; ctx.fillStyle = C.inkSubtle;
        ctx.fillText(this.phase === "done" ? `Felt like ${(this.targetDuration * 0.85).toFixed(1)}s` : `~${Math.max(0, this.targetDuration - this.actualWait).toFixed(1)}s left`, x + w / 2, y + 188);
      }
    };
    drawPanel(24, "Blank Timer", false, this.perceptionMode === "frozen");
    drawPanel(330, "Live Progress Bars", true, this.perceptionMode === "progress");
  }

  _renderCafe() {
    const { ctx, width, height } = this;
    const g = this._geo();
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = C.surface; ctx.fillRect(0, 0, width, height);
    ctx.textBaseline = "middle"; ctx.textAlign = "left";
    ctx.font = `600 12px ${FONT_SANS}`; ctx.fillStyle = this.isPuzzle && this.avgWait < 8 ? C.ink : C.inkMuted;
    const modeLbl = this.queueMode === "single" ? "1 shared line" : `${this.laneCount} separate lines`;
    ctx.fillText(`${modeLbl} · ${this.laneCount} counter${this.laneCount === 1 ? "" : "s"} · ${this.serviceSpeed.toFixed(2)}× speed`, g.left + 2, 23);
    ctx.textAlign = "right"; ctx.font = `500 11px ${FONT_MONO}`; ctx.fillStyle = C.inkSubtle;
    ctx.fillText(`${this.getQueueLength()} waiting${this.walkedCount ? ` · ${this.walkedCount} left` : ""}`, g.right - 2, 23);

    if (this.queueMode === "single") {
      ctx.beginPath(); ctx.roundRect(g.left, g.top, 396, height - 20 - g.top, 10);
      ctx.fillStyle = C.card; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = C.border; ctx.stroke();
      ctx.save(); ctx.strokeStyle = C.borderStrong; ctx.lineWidth = 1.5; ctx.setLineDash([4, 4]);
      ctx.beginPath();
      for (let i = 0; i < 24; i++) { const p = this._snakePos(i); i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y); }
      ctx.stroke(); ctx.restore();
      ctx.font = `600 10.5px ${FONT_SANS}`; ctx.textAlign = "left"; ctx.fillStyle = C.inkSubtle;
      ctx.fillText("SHARED QUEUE · FRONT ↗", g.left + 14, g.top + 18);
    }
    const halfH = Math.min(24, Math.max(12, g.rowH / 2 - 4));
    for (let i = 0; i < this.laneCount; i++) {
      const y0 = g.top + i * (g.rowH + g.gap), cy = y0 + g.rowH / 2;
      const x0 = this.queueMode === "single" ? 434 : g.left;
      ctx.beginPath(); ctx.roundRect(x0, y0, g.right - x0, g.rowH, 9);
      ctx.fillStyle = C.card; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = C.border; ctx.stroke();
      ctx.font = `600 11px ${FONT_SANS}`; ctx.textAlign = "left"; ctx.fillStyle = C.inkMuted;
      ctx.fillText(this.queueMode === "single" ? `C${i + 1}` : `Lane ${i + 1}`, x0 + 12, cy);
      this._drawCounter(this.counters[i], false, halfH);
    }
    for (const d of this.departing) {
      ctx.save(); ctx.globalAlpha = Math.max(0, d.alpha);
      this._circle(d.x, d.y, 7, C.inkMuted); ctx.restore();
    }
    for (const c of this.customers) this._drawCustomer(c);
  }

  _drawCounter({ x, y, progress, current, finishTime }, isSel, halfH = 26) {
    const { ctx } = this;
    const r = halfH < 24 ? 15 : 19;
    ctx.beginPath(); ctx.roundRect(x - 24, y - halfH, 48, halfH * 2, 9);
    ctx.fillStyle = C.surface; ctx.fill();
    ctx.lineWidth = 1; ctx.strokeStyle = isSel ? "rgba(180,83,9,0.4)" : C.border; ctx.stroke();
    this._circle(x, y, r, null, C.borderStrong, 3.5);
    if (current && progress > 0) {
      ctx.beginPath(); ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(progress, 1));
      ctx.strokeStyle = isSel || current.isSlow ? C.accent : C.ink;
      ctx.lineWidth = 3.5; ctx.lineCap = "round"; ctx.stroke();
    }
    ctx.textAlign = "center";
    if (finishTime !== null && !current) {
      ctx.font = `700 13px ${FONT_SANS}`; ctx.fillStyle = isSel ? C.accent : C.ink; ctx.fillText("✓", x, y + 0.5);
    } else if (current) {
      ctx.font = `600 9px ${FONT_MONO}`; ctx.fillStyle = current.isSlow ? C.accent : C.inkMuted;
      ctx.fillText(Math.max(0, current.serviceTime * (1 - progress)).toFixed(1), x, y + 0.5);
    } else this._circle(x, y, 4, C.borderStrong);
  }

  _drawCustomer(c) {
    const { ctx } = this;
    if (c.isUser) {
      this._circle(c.x, c.y, 19, C.accentSoft);
      this._circle(c.x, c.y, 15, C.accent);
      ctx.font = `700 8.5px ${FONT_SANS}`; ctx.textAlign = "center"; ctx.fillStyle = "#ffffff";
      ctx.fillText("YOU", c.x, c.y + 0.5);
      return;
    }
    if (c.isMarker) {
      ctx.save(); ctx.setLineDash([3, 2]);
      this._circle(c.x, c.y, 16, null, C.accent, 1.5);
      ctx.restore();
    }
    const giant = c.isSlow && this.mode === "queue";
    const slow = c.isSlow && (giant || this.counters[c.lane]?.current?.id === c.id);
    this._circle(c.x, c.y, giant ? 13 : 12, slow ? "#78716c" : "#3f3f46", giant ? C.ink : slow ? C.accent : C.ink, giant ? 2.5 : slow ? 2 : 1.5);
    if (slow) {
      ctx.font = `700 8.5px ${FONT_SANS}`; ctx.textAlign = "center"; ctx.fillStyle = "#ffffff";
      ctx.fillText("!", c.x, c.y + 0.5);
    }
  }

  drawPlaceholder() {
    const { ctx, width, height, label } = this;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = C.surface; ctx.fillRect(0, 0, width, height);
    ctx.save(); ctx.strokeStyle = C.border; ctx.lineWidth = 1; ctx.setLineDash([4, 6]);
    ctx.strokeRect(16.5, 16.5, width - 33, height - 33); ctx.restore();
    ctx.font = `500 13px ${FONT_SANS}`; ctx.textBaseline = "middle"; ctx.textAlign = "left";
    const startX = (width - (14 + ctx.measureText(label).width)) / 2;
    this._circle(startX + 3, height / 2, 3, C.accent);
    ctx.fillStyle = C.inkSubtle; ctx.fillText(label, startX + 14, height / 2 + 0.5);
  }

  destroy() {
    cancelAnimationFrame(this._raf);
    this.canvas.removeEventListener("pointermove", this._onMove);
    this.canvas.removeEventListener("pointerleave", this._onLeave);
    this.canvas.removeEventListener("pointerdown", this._onDown);
  }
}
