// 철가루 한 알.
// 두 부류로 나뉜다.
// - e 부류: i 자석 입자를 따라가 표면에 붙는다.
// - i 부류: e 자석 입자에게서 멀어진다.
class IronFiling {
  constructor(kind = Math.random() < 0.5 ? 'e' : 'i') {
    this.pos = createVector(0, 0);
    this.vel = createVector(0, 0);
    this.size = random(1.2, 2.4);
    this.alpha = random(0.55, 0.95);
    this.seed = random(1000);

    this.kind = kind; // 'e' | 'i'
    this.fleeRange = random(100, 260);
    this.stuck = false;
    this.magnet = null;
    this.local = { x: 0, y: 0 };
    this.stickNormal = null;
    this.detachAt = 0;
    this.attachCooldown = 0;
  }

  update(system, dt = 1) {
    let dx = 0;
    let dy = 0;
    let speed = 0.3;

    if (this.kind === 'e') {
      // e 부류는 i 입자를 쫓아간다.
      const target = system.nearestMagnetOfType(this.pos.x, this.pos.y, 'i');
      if (target) {
        const vx = target.pos.x - this.pos.x;
        const vy = target.pos.y - this.pos.y;
        const dist = Math.hypot(vx, vy) || 1;
        const ux = vx / dist;
        const uy = vy / dist;
        const influence = 1 / (1 + dist / 170);

        // 살짝 옆으로 휘어 들어가도록 수직 성분을 더한다.
        dx = ux - uy * 0.35;
        dy = uy + ux * 0.35;
        speed = 0.35 + 1.65 * influence;
      }
    } else {
      // i 부류는 e 입자에게서 멀어진다. 너무 멀리 있으면 힘이 약해져
      // 가장자리에 쌓이지 않고 e 주변에서만 비켜선다.
      const source = system.nearestMagnetOfType(this.pos.x, this.pos.y, 'e');
      if (source) {
        const vx = this.pos.x - source.pos.x;
        const vy = this.pos.y - source.pos.y;
        const dist = Math.hypot(vx, vy) || 1;
        const range = this.fleeRange;
        if (dist < range) {
          const ux = vx / dist;
          const uy = vy / dist;
          const influence = 1 - dist / range;

          // 멀어지면서 옆으로도 흩어지게 한다.
          dx = ux - uy * 0.5;
          dy = uy + ux * 0.5;
          speed = 1.9 * influence;
        }
      }
    }

    const dm = Math.hypot(dx, dy);
    if (dm > 1e-9) {
      dx = (dx / dm) * speed;
      dy = (dy / dm) * speed;
    } else {
      dx = 0;
      dy = 0;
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
