import { QueueSim } from "./queueSim.js";

const canvases = document.querySelectorAll("canvas.sim");

const sims = Array.from(canvases, (canvas) => new QueueSim(canvas));

// Expose mounted instances for quick inspection in DevTools while building chapters.
window.waitlineSims = sims;
