/**
 * AssetManager
 * Pre-renders procedural 2D sprites onto offscreen canvases so the game
 * has crisp vector-style graphics with zero external network/CORS failures.
 */
export class AssetManager {
  constructor() {
    this.sprites = {};
  }

  async loadAll() {
    const tasks = [
      this.createSprite("ship", 64, 64, (ctx) => this.drawShipSprite(ctx)),
      this.createSprite("reef", 64, 64, (ctx) => this.drawReefSprite(ctx)),
      this.createSprite("beacon", 48, 48, (ctx) => this.drawBeaconSprite(ctx)),
    ];

    await Promise.all(tasks);
    return this.sprites;
  }

  createSprite(name, width, height, drawFn) {
    return new Promise((resolve) => {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      drawFn(ctx, width, height);
      this.sprites[name] = canvas;
      resolve(canvas);
    });
  }

  drawShipSprite(ctx) {
    ctx.save();
    ctx.translate(32, 32);

    // Hull shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
    ctx.beginPath();
    ctx.moveTo(0, -24);
    ctx.quadraticCurveTo(15, -4, 12, 20);
    ctx.lineTo(-12, 20);
    ctx.quadraticCurveTo(-15, -4, 0, -24);
    ctx.closePath();
    ctx.fill();

    // Main hull
    ctx.fillStyle = "#d97706";
    ctx.strokeStyle = "#fde68a";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -26);
    ctx.quadraticCurveTo(14, -6, 11, 18);
    ctx.lineTo(-11, 18);
    ctx.quadraticCurveTo(-14, -6, 0, -26);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Deck
    ctx.fillStyle = "#78350f";
    ctx.beginPath();
    ctx.moveTo(0, -18);
    ctx.quadraticCurveTo(9, -4, 7, 13);
    ctx.lineTo(-7, 13);
    ctx.quadraticCurveTo(-9, -4, 0, -18);
    ctx.closePath();
    ctx.fill();

    // Cabin / Mast
    ctx.fillStyle = "#f8fafc";
    ctx.beginPath();
    ctx.arc(0, 2, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // Bow lantern
    ctx.fillStyle = "#38bdf8";
    ctx.beginPath();
    ctx.arc(0, -20, 2.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  drawReefSprite(ctx) {
    ctx.save();
    ctx.translate(32, 32);

    // Foam ring
    ctx.strokeStyle = "rgba(186, 230, 253, 0.35)";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 25, 0, Math.PI * 2);
    ctx.stroke();

    // Jagged rock
    ctx.fillStyle = "#334155";
    ctx.strokeStyle = "#64748b";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-18, -6);
    ctx.lineTo(-8, -20);
    ctx.lineTo(10, -16);
    ctx.lineTo(20, -2);
    ctx.lineTo(14, 16);
    ctx.lineTo(-6, 20);
    ctx.lineTo(-20, 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Highlight ridge
    ctx.fillStyle = "#475569";
    ctx.beginPath();
    ctx.moveTo(-6, -12);
    ctx.lineTo(6, -10);
    ctx.lineTo(10, 2);
    ctx.lineTo(-4, 6);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  drawBeaconSprite(ctx) {
    ctx.save();
    ctx.translate(24, 24);

    // Outer glow
    const grad = ctx.createRadialGradient(0, 0, 3, 0, 0, 20);
    grad.addColorStop(0, "rgba(52, 211, 153, 0.8)");
    grad.addColorStop(1, "rgba(52, 211, 153, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, 20, 0, Math.PI * 2);
    ctx.fill();

    // Buoy body
    ctx.fillStyle = "#10b981";
    ctx.strokeStyle = "#d1fae5";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Core
    ctx.fillStyle = "#ecfdf5";
    ctx.beginPath();
    ctx.arc(0, 0, 3.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}
