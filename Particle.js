// 철가루 한 알.
// 자기장이 강한 쪽(자석)으로 끌려가고, 자석에 닿으면 표면에 붙는다.
// 일정 시간이 지나면 표면에서 떨어져 다시 자기장을 따라 움직인다.
class IronFiling {
  constructor(x = 0, y = 0) {
    this.pos = createVector(x, y);
    this.vel = createVector(0, 0);
    this.size = random(1.2, 2.4);
    this.alpha = random(0.55, 0.95);
    this.seed = random(1000);

    this.stuck = false;
    this.magnet = null;
    this.local = { x: 0, y: 0 };
    this.stickNormal = null;
    this.detachAt = 0;
    this.attachCooldown = 0;

    this._b = { x: 0, y: 0 };
    this._g = { x: 0, y: 0 };
  }

  update(system, dt = 1) {
    const g = system.fieldGradient(this.pos.x, this.pos.y, 3, this._g);
    const gm = Math.hypot(g.x, g.y);

    // 자기장이 강해지는 방향 = 자석 쪽
    let dx = 0;
    let dy = 0;
    if (gm > 1e-12) {
      dx = g.x / gm;
      dy = g.y / gm;
    }

    const b = system.fieldAt(this.pos.x, this.pos.y, this._b);
    const bm = Math.hypot(b.x, b.y);

    // 자기장에 수직인 아주 약한 회전 성분 — 궤적이 자연스럽게 휜다.
    if (bm > 1e-9) {
      dx += (-b.y / bm) * 0.35;
      dy += (b.x / bm) * 0.35;
    }

    const influence = Math.min(bm * 0.02, 1);
    const speed = 0.25 + 1.35 * influence;
    const dm = Math.hypot(dx, dy);
    if (dm > 1e-9) {
      dx = (dx / dm) * speed;
      dy = (dy / dm) * speed;
    }

    // 미세한 흔들림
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
