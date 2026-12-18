// 원형 자석 입자 두 개(e, i) + 철가루 파티클 시스템.
// e(노랑)는 i(파랑)를 끌어당기고, i는 e에게서 도망친다(비대칭 rule 호출).
// 자석 입자는 화면 경계를 넘어 계속 이어서 움직인다.
// 철가루도 두 부류로 나뉜다.
// - e 부류(노란 동그란 철가루): i 입자를 따라가 표면에 붙었다가 떨어진다.
// - i 부류(파란 사각 철가루): e 입자에게서 계속 멀어진다.

const FIELD_STRENGTH = 1e6; // 극의 세기
const FIELD_SOFTENING = 18; // 극 근처 특이점 완화

// rule()의 90px 범위를 실제 화면 크기에 맞게 늘리기 위한 좌표 스케일.
// 좌표를 줄여서 넣고 힘을 다시 키우는 방식이라 rule()은 그대로 쓴다.
const RULE_SCALE = 0.12;
const MAGNET_ATTRACT = -6; // e가 i를 끌어당김
const MAGNET_FLEE = 7; // i가 e에게서 도망침
const MAGNET_DAMPING = 0.95;
const MAGNET_MAX_SPEED = 2.4;
const MAGNET_MAX_ACCEL = 0.18;

const E_COLOR = '#eab308'; // e: 노랑
const I_COLOR = '#2563eb'; // i: 파랑

function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

class Magnet {
  constructor(x, y, type = 'e', size = 76) {
    this.pos = createVector(x, y);
    this.vel = createVector(0, 0);
    this.force = createVector(0, 0);
    this.type = type; // 'e' 또는 'i'
    this.polarity = type === 'i' ? -1 : 1;
    this.size = size;
    this.dragging = false;
  }

  get label() {
    return this.type;
  }

  get radius() {
    return this.size / 2;
  }

  poles() {
    return [
      {
        x: this.pos.x,
        y: this.pos.y,
        q: this.polarity,
        magnet: this,
      },
    ];
  }

  contains(x, y, pad = 0) {
    const r = this.radius + pad;
    const dx = x - this.pos.x;
    const dy = y - this.pos.y;
    return dx * dx + dy * dy <= r * r;
  }

  applyRuleForce(force) {
    this.force.add(force);
  }

  integrate(dt, width, height) {
    if (this.dragging) {
      this.force.set(0, 0);
      return;
    }

    if (this.force.magSq() > MAGNET_MAX_ACCEL * MAGNET_MAX_ACCEL) {
      this.force.setMag(MAGNET_MAX_ACCEL);
    }

    this.vel.add(this.force.copy().mult(dt));
    this.vel.mult(Math.pow(MAGNET_DAMPING, dt));

    if (this.vel.magSq() > MAGNET_MAX_SPEED * MAGNET_MAX_SPEED) {
      this.vel.setMag(MAGNET_MAX_SPEED);
    }

    this.pos.add(this.vel.copy().mult(dt));
    this.force.set(0, 0);

    // 화면 가장자리에서 멈추지 않고 반대편으로 이어서 움직인다.
    const margin = this.radius + 10;
    const spanX = width - margin * 2;
    const spanY = height - margin * 2;
    if (this.pos.x < margin) {
      this.pos.x += spanX;
    } else if (this.pos.x > width - margin) {
      this.pos.x -= spanX;
    }

    if (this.pos.y < margin) {
      this.pos.y += spanY;
    } else if (this.pos.y > height - margin) {
      this.pos.y -= spanY;
    }
  }

  draw(ctx) {
    const r = this.radius;
    const isE = this.type === 'e';
    const fill = isE ? E_COLOR : I_COLOR;
    const ink = isE ? '#111111' : '#ffffff';

    ctx.save();
    ctx.translate(this.pos.x, this.pos.y);

    // 바닥 그림자
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.22)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 6;
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 노란 e 입자 / 파란 i 입자
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    // e / i
    ctx.fillStyle = ink;
    ctx.font = `600 ${Math.round(this.size * 0.56)}px ui-serif, Georgia, "Times New Roman", serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.label, 0, this.size * 0.02);

    ctx.restore();
  }
}

class ParticleSystem {
  constructor(width, height, count = 1600) {
    this.width = width;
    this.height = height;
    this.count = count;
    this.magnets = [];
    this.particles = [];
    this.poles = [];
    this.time = 0;

    this._fieldScratch = { x: 0, y: 0 };
    this._gradScratch = { x: 0, y: 0 };
    this._magScratch = { x: 0, y: 0 };
  }

  addMagnet(magnet) {
    this.magnets.push(magnet);
  }

  hitMagnet(x, y) {
    for (let i = this.magnets.length - 1; i >= 0; i--) {
      if (this.magnets[i].contains(x, y, 8)) return this.magnets[i];
    }
    return null;
  }

  populate() {
    this.particles = [];
    for (let i = 0; i < this.count; i++) {
      // 두 부류가 정확히 반반이 되게 번갈아 만든다.
      const p = new IronFiling(i % 2 === 0 ? 'e' : 'i');
      this.spawn(p);
      this.particles.push(p);
    }
  }

  setCount(n) {
    while (this.particles.length < n) {
      const p = new IronFiling(this.particles.length % 2 === 0 ? 'e' : 'i');
      this.spawn(p);
      this.particles.push(p);
    }
    if (this.particles.length > n) this.particles.length = n;
    this.count = n;
  }

  scatter() {
    for (const p of this.particles) this.spawn(p);
  }

  spawn(p) {
    p.stuck = false;
    p.magnet = null;
    p.stickNormal = null;
    p.detachAt = 0;
    p.attachCooldown = 0;
    p.local.x = 0;
    p.local.y = 0;

    // 자석 주변에 조금 더 자주 뿌려서 붙는 모습이 잘 보이게 한다.
    if (this.magnets.length && Math.random() < 0.55) {
      for (let attempt = 0; attempt < 24; attempt++) {
        const m = this.magnets[Math.floor(Math.random() * this.magnets.length)];
        const angle = Math.random() * Math.PI * 2;
        const dist = m.radius + 26 + Math.random() * 190;
        const x = m.pos.x + Math.cos(angle) * dist;
        const y = m.pos.y + Math.sin(angle) * dist;
        if (
          x >= 14 &&
          x <= this.width - 14 &&
          y >= 14 &&
          y <= this.height - 14 &&
          !this.insideAnyMagnet(x, y, 10)
        ) {
          p.pos.set(x, y);
          p.vel.set(0, 0);
          return;
        }
      }
    }

    for (let attempt = 0; attempt < 30; attempt++) {
      const x = random(14, this.width - 14);
      const y = random(14, this.height - 14);
      if (!this.insideAnyMagnet(x, y, 10)) {
        p.pos.set(x, y);
        p.vel.set(0, 0);
        return;
      }
    }

    p.pos.set(random(this.width), random(this.height));
    p.vel.set(0, 0);
  }

  updatePoles() {
    this.poles.length = 0;
    for (const m of this.magnets) {
      this.poles.push(...m.poles());
    }
  }

  fieldAt(x, y, out = this._fieldScratch) {
    let bx = 0;
    let by = 0;
    for (let i = 0; i < this.poles.length; i++) {
      const pole = this.poles[i];
      const dx = x - pole.x;
      const dy = y - pole.y;
      const r2 = dx * dx + dy * dy + FIELD_SOFTENING * FIELD_SOFTENING;
      const inv = (FIELD_STRENGTH * pole.q) / (r2 * Math.sqrt(r2));
      bx += dx * inv;
      by += dy * inv;
    }
    out.x = bx;
    out.y = by;
    return out;
  }

  fieldMagSq(x, y) {
    const b = this.fieldAt(x, y, this._magScratch);
    return b.x * b.x + b.y * b.y;
  }

  fieldGradient(x, y, h = 3, out = this._gradScratch) {
    const h2 = h * 2;
    out.x = (this.fieldMagSq(x + h, y) - this.fieldMagSq(x - h, y)) / h2;
    out.y = (this.fieldMagSq(x, y + h) - this.fieldMagSq(x, y - h)) / h2;
    return out;
  }

  // rule()은 화면 좌표를 그대로 쓰면 90px 밖에서는 힘이 0이 된다.
  // 좌표를 RULE_SCALE만큼 줄여 넣고, 돌아온 힘을 다시 키워서
  // 실제 화면에서는 훨씬 넓은 범위에서 상호작용하게 한다.
  ruleProxyAt(m, x, y) {
    return {
      pos: createVector(x * RULE_SCALE, y * RULE_SCALE),
      addForce: (force) => m.applyRuleForce(force.mult(RULE_SCALE)),
    };
  }

  // 경계를 넘어 이어진 화면(토러스)에서의 최단 변위.
  wrapDelta(d, period) {
    if (period <= 0) return d;
    return d - period * Math.round(d / period);
  }

  update(dt = 1) {
    if (dt > 0) this.time += dt;

    for (const m of this.magnets) m.force.set(0, 0);

    if (dt > 0) {
      const eMagnets = this.magnets.filter((m) => m.type === 'e');
      const iMagnets = this.magnets.filter((m) => m.type === 'i');

      for (const e of eMagnets) {
        for (const i of iMagnets) {
          const margin = (e.radius + i.radius) / 2 + 10;
          const periodX = this.width - margin * 2;
          const periodY = this.height - margin * 2;
          const dx = this.wrapDelta(i.pos.x - e.pos.x, periodX);
          const dy = this.wrapDelta(i.pos.y - e.pos.y, periodY);

          // e는 i를 잡아당기고, i는 e에게서 도망친다.
          // 경계 너머에 있어도 최단 거리 방향으로 힘이 작용한다.
          rule(
            [this.ruleProxyAt(e, e.pos.x, e.pos.y)],
            [this.ruleProxyAt(i, e.pos.x + dx, e.pos.y + dy)],
            MAGNET_ATTRACT
          );
          rule(
            [this.ruleProxyAt(i, i.pos.x, i.pos.y)],
            [this.ruleProxyAt(e, i.pos.x - dx, i.pos.y - dy)],
            MAGNET_FLEE
          );
        }
      }
    }

    for (const m of this.magnets) {
      m.integrate(dt, this.width, this.height);
    }
    this.resolveMagnetCollisions();
    this.updatePoles();

    for (const p of this.particles) {
      if (p.stuck) {
        // 붙은 철가루는 자석을 따라 움직이고, 시간이 지나면 떨어진다.
        if (p.magnet) {
          p.pos.x = p.magnet.pos.x + p.local.x;
          p.pos.y = p.magnet.pos.y + p.local.y;
        }
        if (dt > 0 && this.time >= p.detachAt) {
          this.detach(p);
        }
        continue;
      }

      p.update(this, dt);

      const magnet = this.magnetAt(p.pos.x, p.pos.y);
      if (
        magnet &&
        this.time >= p.attachCooldown &&
        this.canAttach(p, magnet)
      ) {
        this.attach(p, magnet);
      } else {
        this.bounceAtEdges(p);
      }
    }
  }

  // 자석 입자끼리 겹치지 않게 분리한다.
  resolveMagnetCollisions() {
    for (let i = 0; i < this.magnets.length; i++) {
      for (let j = i + 1; j < this.magnets.length; j++) {
        const a = this.magnets[i];
        const b = this.magnets[j];
        let dx = b.pos.x - a.pos.x;
        let dy = b.pos.y - a.pos.y;
        let dist = Math.hypot(dx, dy);
        const minDist = a.radius + b.radius + 2;

        if (dist >= minDist) continue;
        if (dist < 1e-6) {
          dx = 1;
          dy = 0;
          dist = 1e-6;
        }

        const nx = dx / dist;
        const ny = dy / dist;
        const push = (minDist - dist) / 2;

        if (!a.dragging) {
          a.pos.x -= nx * push;
          a.pos.y -= ny * push;
        }
        if (!b.dragging) {
          b.pos.x += nx * push;
          b.pos.y += ny * push;
        }

        const rvx = b.vel.x - a.vel.x;
        const rvy = b.vel.y - a.vel.y;
        const vn = rvx * nx + rvy * ny;
        if (vn < 0) {
          if (!a.dragging) {
            a.vel.x += nx * vn * 0.6;
            a.vel.y += ny * vn * 0.6;
          }
          if (!b.dragging) {
            b.vel.x -= nx * vn * 0.6;
            b.vel.y -= ny * vn * 0.6;
          }
        }
      }
    }
  }

  magnetAt(x, y) {
    for (const m of this.magnets) {
      if (m.contains(x, y)) return m;
    }
    return null;
  }

  nearestMagnetOfType(x, y, type) {
    let best = null;
    let bestDistSq = Infinity;
    for (const m of this.magnets) {
      if (m.type !== type) continue;
      const dx = m.pos.x - x;
      const dy = m.pos.y - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        best = m;
      }
    }
    return best;
  }

  // e 부류 철가루만 i 입자에 달라붙는다. i 부류는 붙지 않고 계속 도망친다.
  canAttach(p, m) {
    return p.kind === 'e' && m.type === 'i';
  }

  // 원형 자석 입자의 표면에 철가루를 붙인다.
  attach(p, m) {
    const dx = p.pos.x - m.pos.x;
    const dy = p.pos.y - m.pos.y;

    // 표면에 닿은 각도 주변으로 살짝 흩뿌려 한 점에만 뭉치지 않게 한다.
    const angle =
      Math.atan2(dy, dx) + random(-m.radius * 0.1, m.radius * 0.1) / m.radius;
    const nx = Math.cos(angle);
    const ny = Math.sin(angle);

    const out = random(1.5, 7.5);
    p.local.x = nx * (m.radius + out);
    p.local.y = ny * (m.radius + out);
    p.stickNormal = { x: nx, y: ny };
    p.stuck = true;
    p.magnet = m;
    p.pos.x = m.pos.x + p.local.x;
    p.pos.y = m.pos.y + p.local.y;
    p.vel.set(0, 0);
    p.detachAt = this.time + random(90, 280);
  }

  // 붙어 있던 철가루가 표면에서 떨어진다.
  detach(p) {
    const m = p.magnet;
    const n = p.stickNormal || { x: 0, y: -1 };

    p.stuck = false;
    p.magnet = null;
    p.stickNormal = null;
    p.detachAt = 0;

    let x = p.pos.x + n.x * 4;
    let y = p.pos.y + n.y * 4;

    if (m) {
      for (let i = 0; i < 12 && m.contains(x, y, 4); i++) {
        x += n.x * 6;
        y += n.y * 6;
      }
    }

    p.pos.set(x, y);

    const tx = -n.y;
    const ty = n.x;
    const outSpeed = random(1.1, 2.2);
    const sideSpeed = random(-0.8, 0.8);
    p.vel.set(
      n.x * outSpeed + tx * sideSpeed,
      n.y * outSpeed + ty * sideSpeed
    );
    // 잠깐은 다시 달라붙지 않게 해서 떨어지는 모습이 보이게 한다.
    p.attachCooldown = this.time + random(30, 80);
  }

  bounceAtEdges(p) {
    const pad = 8;
    if (p.pos.x < pad) {
      p.pos.x = pad;
      p.vel.x = Math.abs(p.vel.x) * 0.65;
    } else if (p.pos.x > this.width - pad) {
      p.pos.x = this.width - pad;
      p.vel.x = -Math.abs(p.vel.x) * 0.65;
    }

    if (p.pos.y < pad) {
      p.pos.y = pad;
      p.vel.y = Math.abs(p.vel.y) * 0.65;
    } else if (p.pos.y > this.height - pad) {
      p.pos.y = this.height - pad;
      p.vel.y = -Math.abs(p.vel.y) * 0.65;
    }
  }

  insideAnyMagnet(x, y, pad = 0) {
    for (const m of this.magnets) {
      if (m.contains(x, y, pad)) return true;
    }
    return false;
  }

  drawParticles(ctx) {
    ctx.save();
    for (const p of this.particles) {
      ctx.fillStyle = p.kind === 'e' ? E_COLOR : I_COLOR;
      ctx.globalAlpha = p.stuck ? 0.95 : 0.7 + 0.25 * p.alpha;
      if (p.kind === 'i') {
        // i 부류는 작은 파란 사각 철가루
        const s = p.size;
        ctx.fillRect(p.pos.x - s / 2, p.pos.y - s / 2, s, s);
      } else {
        // e 부류는 작은 노란 둥근 철가루
        ctx.beginPath();
        ctx.arc(p.pos.x, p.pos.y, p.size * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  drawFieldLines(ctx) {
    this.updatePoles();
    ctx.save();
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.10)';
    ctx.lineWidth = 1;
    ctx.beginPath();

    for (const pole of this.poles) {
      const m = pole.magnet;
      const sign = pole.q > 0 ? 1 : -1;
      const seedRadius = m.radius + 6;
      for (let i = 0; i < 16; i++) {
        const angle = (i / 16) * Math.PI * 2 + 0.18;
        const sx = pole.x + Math.cos(angle) * seedRadius;
        const sy = pole.y + Math.sin(angle) * seedRadius;
        if (this.insideAnyMagnet(sx, sy, 2)) continue;
        this.traceFieldLine(ctx, sx, sy, sign);
      }
    }

    ctx.stroke();
    ctx.restore();
  }

  traceFieldLine(ctx, x0, y0, sign) {
    let x = x0;
    let y = y0;
    ctx.moveTo(x, y);

    for (let i = 0; i < 280; i++) {
      const b = this.fieldAt(x, y, this._fieldScratch);
      const mag = Math.hypot(b.x, b.y);
      if (mag < 1e-9) break;

      x += (b.x / mag) * 4.5 * sign;
      y += (b.y / mag) * 4.5 * sign;

      if (
        x < -20 ||
        x > this.width + 20 ||
        y < -20 ||
        y > this.height + 20
      ) {
        break;
      }
      if (this.insideAnyMagnet(x, y, 2)) break;

      ctx.lineTo(x, y);
    }
  }

  drawMagnets(ctx) {
    for (const m of this.magnets) m.draw(ctx);
  }

  resize(w, h) {
    const sx = w / this.width;
    const sy = h / this.height;
    this.width = w;
    this.height = h;

    for (const m of this.magnets) {
      m.pos.x *= sx;
      m.pos.y *= sy;
      const margin = m.radius + 10;
      m.pos.x = constrain(m.pos.x, margin, w - margin);
      m.pos.y = constrain(m.pos.y, margin, h - margin);
    }

    for (const p of this.particles) {
      if (p.stuck) continue;
      p.pos.x = constrain(p.pos.x * sx, 8, w - 8);
      p.pos.y = constrain(p.pos.y * sy, 8, h - 8);
    }

    this.updatePoles();
  }
}
