/**
 * Starter simulation class for Waitline chapter canvases.
 *
 * Responsibilities will expand in later chapters to manage simulation state,
 * animation loops, rendering, and pointer/control bindings. For now, it sets
 * up the canvas context and draws a subtle centered placeholder label so each
 * mounted canvas can be verified visually.
 */
export class QueueSim {
  /**
   * @param {HTMLCanvasElement} canvas - Target chapter canvas element.
   * @param {object} [options] - Optional configuration for future chapters.
   * @param {string} [options.label="Canvas ready"] - Placeholder text to render.
   */
  constructor(canvas, options = {}) {
    if (!(canvas instanceof HTMLCanvasElement)) {
      throw new TypeError("QueueSim requires an HTMLCanvasElement.");
    }

    /** @type {HTMLCanvasElement} */
    this.canvas = canvas;

    /** @type {CanvasRenderingContext2D} */
    this.ctx = canvas.getContext("2d");

    /** @type {number} Logical canvas width in CSS pixels. */
    this.width = Number(canvas.getAttribute("width")) || canvas.width || 640;

    /** @type {number} Logical canvas height in CSS pixels. */
    this.height = Number(canvas.getAttribute("height")) || canvas.height || 320;

    /** @type {string} Placeholder label shown until chapter logic is added. */
    this.label = options.label ?? "Canvas ready";

    this._configureResolution();
    this.drawPlaceholder();
  }

  /**
   * Scale the backing store for crisp rendering on high-DPI displays while
   * keeping drawing coordinates in the logical width x height space.
   * @private
   */
  _configureResolution() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.width * dpr);
    this.canvas.height = Math.round(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /**
   * Draw a subtle background grid and centered status label to confirm the
   * canvas has mounted and initialized properly.
   */
  drawPlaceholder() {
    const { ctx, width, height, label } = this;

    ctx.clearRect(0, 0, width, height);

    // Soft warm surface matching the essay palette
    ctx.fillStyle = "#faf9f5";
    ctx.fillRect(0, 0, width, height);

    // Subtle inset dashed frame
    ctx.save();
    ctx.strokeStyle = "#e4e2da";
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 6]);
    ctx.strokeRect(16.5, 16.5, width - 33, height - 33);
    ctx.restore();

    // Small amber status dot + centered label
    const font =
      '500 13px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.save();
    ctx.font = font;
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";

    const dotRadius = 3;
    const gap = 8;
    const textWidth = ctx.measureText(label).width;
    const totalWidth = dotRadius * 2 + gap + textWidth;
    const startX = (width - totalWidth) / 2;
    const centerY = height / 2;

    ctx.fillStyle = "#b45309";
    ctx.beginPath();
    ctx.arc(startX + dotRadius, centerY, dotRadius, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#71717a";
    ctx.fillText(label, startX + dotRadius * 2 + gap, centerY + 0.5);
    ctx.restore();
  }
}
