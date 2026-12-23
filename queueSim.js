const FONT_SANS = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
const FONT_MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
const C = {
  surface: "#faf9f5", card: "#ffffff", border: "#e4e2da", borderStrong: "#d5d2c8",
  ink: "#18181b", inkMuted: "#52525b", inkSubtle: "#71717a",
  accent: "#b45309", accentSoft: "#fef3c7", accentTint: "rgba(180, 83, 9, 0.08)",
};
const rand = (min, max) => min + Math.random() * (max - min);

export class QueueSim {
  constructor(canvas, options = {}) {
    if (!(canvas instanceof HTMLCanvasElement)) throw new TypeError("QueueSim requires a canvas.");
    const mode = options.pickLaneMode ? "pick" : options.queueMode ? "queue" : options.hopperMode ? "hopper" : "placeholder";
    Object.assign(this, {
      canvas, ctx: canvas.getContext("2d"), mode,
      width: Number(canvas.getAttribute("width")) || canvas.width || 640,
      height: Number(canvas.getAttribute("height")) || canvas.height || 320,
      label: options.label ?? "Coming in next chapter",
      laneCount: Math.max(1, options.lanes ?? (mode === "queue" ? 4 : 3)),
      pickLaneMode: mode === "pick",
      queueMode: options.queueMode ?? "separate",
      hopperMode: mode === "hopper",
      timeScale: options.timeScale ?? (mode === "queue" ? 2.1 : 1.75),
      onUpdate: options.onUpdate ?? null, onComplete: options.onComplete ?? null,
      phase: "idle", nextId: 1, hoveredLane: -1, _raf: 0, _lastTime: 0, _lastEmit: 0,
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
      if (this.mode !== "queue") {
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

  reset() {
    if (this.mode === "queue") return this._resetQueue();
    if (this.mode === "hopper") return this._resetHopper();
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
    if (this.mode !== "queue" || (mode !== "single" && mode !== "separate")) return;
    this.queueMode = mode;
    this._resetQueue();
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
    const best = this._fastestOther();
    this.onUpdate({
      phase: this.phase, hoveredLane: this.hoveredLane, selectedLane: this.selectedLane,
      yourWait: this.phase === "pick" ? null : this.userWait,
      fastestOtherLane: best.lane, fastestOtherTime: best.time, userDone: this.userDone,
    });
  }

  _render() {
    if (this.mode === "queue") return this._renderQueue();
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
