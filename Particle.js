// 철가루 한 알.
// 자기장 방향을 따라 흐르면서, 자기장이 강한 쪽(극)으로 조금씩 끌린다.
class IronFiling {
  constructor(x = 0, y = 0) {
    this.pos = createVector(x, y);
    this.vel = createVector(0, 0);
    this.size = random(1.1, 2.4);
    this.alpha = random(0.35, 0.85);
    this.seed = random(1000);
    this._b = { x: 0, y: 0 };
    this._g = { x: 0, y: 0 };
    this._a = { x: 0, y: 0 };
  }

  update(system, dt = 1) {
    const b = system.fieldAt(this.pos.x, this.pos.y, this._b);
    const mag = Math.hypot(b.x, b.y);
    const influence = Math.min(mag * 0.02, 1); // 자기장 세기 → 0..1

    // 1) 자기장 방향(흐름)
    let dx = 0;
    let dy = 0;
    if (mag > 1e-9) {
      dx = b.x / mag;
      dy = b.y / mag;
    }

    // 2) 자기장이 강해지는 방향(극 쪽으로 약하게 끌림)
    const g = system.fieldGradient(this.pos.x, this.pos.y, 3, this._g);
    const gm = Math.hypot(g.x, g.y);
    if (gm > 1e-12) {
      dx += (g.x / gm) * 0.55;
      dy += (g.y / gm) * 0.55;
    }

    // 3) 자석 몸체는 피해 흐른다 — 안으로 빨려 들어가지 않게
    const a = system.avoidMagnets(this.pos.x, this.pos.y, this._a);
    dx += a.x;
    dy += a.y;

    const speed = 0.2 + 1.4 * influence;
    const dm = Math.hypot(dx, dy);
    if (dm > 1e-9) {
      dx = (dx / dm) * speed;
      dy = (dy / dm) * speed;
    }

    // 4) 미세한 흔들림 — 점들이 살아 움직이게
    const t = system.time * 0.03 + this.seed * 6;
    dx += Math.sin(t * 1.7) * 0.05;
    dy += Math.cos(t * 1.3) * 0.05;

    const steer = 1 - Math.pow(0.9, dt);
    this.vel.x += (dx - this.vel.x) * steer;
    this.vel.y += (dy - this.vel.y) * steer;

    this.pos.x += this.vel.x * dt;
    this.pos.y += this.vel.y * dt;
  }

  speed() {
    return Math.hypot(this.vel.x, this.vel.y);
  }
}
