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
    Object.assign(this, {
      canvas, ctx: canvas.getContext("2d"),
      width: Number(canvas.getAttribute("width")) || canvas.width || 640,
      height: Number(canvas.getAttribute("height")) || canvas.height || 320,
      label: options.label ?? "Coming in next chapter",
      laneCount: Math.max(1, options.lanes ?? 3),
      pickLaneMode: Boolean(options.pickLaneMode),
      timeScale: options.timeScale ?? 1.75,
      onUpdate: options.onUpdate ?? null, onComplete: options.onComplete ?? null,
      phase: "idle", nextId: 1, _raf: 0, _lastTime: 0, _lastEmit: 0,
    });
    this._onMove = (e) => {
      if (this.phase !== "pick") return;
      const lane = this._hitTestLane(e);
      if (lane !== this.hoveredLane) { this.hoveredLane = lane; this._emit(true); }
    };
    this._onLeave = () => { if (this.hoveredLane !== -1) { this.hoveredLane = -1; this._emit(true); } };
    this._onDown = (e) => { if (this.phase === "pick") { const l = this._hitTestLane(e); if (l >= 0) this.selectLane(l); } };
    this._tick = (now) => {
      const dt = Math.min(Math.max((now - this._lastTime) / 1000, 0), 0.05);
      this._lastTime = now;
      this._update(dt);
      this._render();
      if (now - this._lastEmit >= 65) { this._emit(false); this._lastEmit = now; }
      this._raf = requestAnimationFrame(this._tick);
    };
    this._configureResolution();
    if (this.pickLaneMode) {
      canvas.classList.add("sim-interactive");
      canvas.addEventListener("pointermove", this._onMove);
      canvas.addEventListener("pointerleave", this._onLeave);
      canvas.addEventListener("pointerdown", this._onDown);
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
    const top = 46, gap = 12, left = 24, right = this.width - 24, counterX = right - 44;
    const rowH = (this.height - 20 - top - gap * (this.laneCount - 1)) / this.laneCount;
    return { top, gap, rowH, left, right, counterX, headX: counterX - 66, slotGap: 62 };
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
    const best = this._fastestOther();
    this.onUpdate({
      phase: this.phase, hoveredLane: this.hoveredLane, selectedLane: this.selectedLane,
      yourWait: this.phase === "pick" ? null : this.userWait,
      fastestOtherLane: best.lane, fastestOtherTime: best.time, userDone: this.userDone,
    });
  }

  _render() {
    const { ctx, width, height } = this;
    const g = this._geo();
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = C.surface; ctx.fillRect(0, 0, width, height);
    ctx.textBaseline = "middle"; ctx.textAlign = "left";
    ctx.font = `600 12px ${FONT_SANS}`; ctx.fillStyle = this.phase === "pick" ? C.accent : C.inkMuted;
    ctx.fillText(this.phase === "pick" ? "Click a lane below to join the line"
      : this.userDone ? "Done — hit Try Again to test another lane"
      : `You joined Lane ${this.selectedLane + 1} · watch the counters`, g.left + 2, 23);
    ctx.textAlign = "right"; ctx.font = `500 11px ${FONT_SANS}`; ctx.fillStyle = C.inkSubtle;
    ctx.fillText("COUNTER →", g.right - 2, 23);

    for (let i = 0; i < this.laneCount; i++) {
      const y0 = g.top + i * (g.rowH + g.gap), cy = y0 + g.rowH / 2;
      const isHover = this.phase === "pick" && this.hoveredLane === i;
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
        : isHover ? ["Join →", C.accent] : [`${ctr.served}/4`, C.inkSubtle];
      ctx.fillStyle = subColor; ctx.fillText(sub, g.left + 14, cy + 10);

      if (isHover) {
        const px = this._slotX(3);
        ctx.save(); ctx.setLineDash([4, 3]);
        this._circle(px, cy, 14, C.accentSoft, C.accent, 1.5);
        ctx.setLineDash([]); ctx.font = `700 8px ${FONT_SANS}`;
        ctx.textAlign = "center"; ctx.fillStyle = C.accent; ctx.fillText("YOU?", px, cy + 0.5);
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

  _drawCounter({ x, y, progress, current, finishTime }, isSel) {
    const { ctx } = this;
    ctx.beginPath(); ctx.roundRect(x - 24, y - 26, 48, 52, 9);
    ctx.fillStyle = C.surface; ctx.fill();
    ctx.lineWidth = 1; ctx.strokeStyle = isSel ? "rgba(180,83,9,0.4)" : C.border; ctx.stroke();
    this._circle(x, y, 19, null, C.borderStrong, 3.5);
    if (current && progress > 0) {
      ctx.beginPath(); ctx.arc(x, y, 19, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(progress, 1));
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
    const slow = c.isSlow && this.counters[c.lane]?.current?.id === c.id;
    this._circle(c.x, c.y, 12, slow ? "#78716c" : "#3f3f46", slow ? C.accent : C.ink, slow ? 2 : 1.5);
    if (slow) {
      ctx.font = `600 8.5px ${FONT_SANS}`; ctx.textAlign = "center"; ctx.fillStyle = "#ffffff";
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
