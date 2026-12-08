// 사각 자석 + 철가루 파티클 시스템.
// 자석끼리는 제공된 rule()로 서로 끌고 밀며, 철가루는 자석에 붙었다가
// 일정 시간이 지나면 다시 떨어져 자기장을 따라 움직인다.

const FIELD_STRENGTH = 1e6; // 극의 세기
const FIELD_SOFTENING = 18; // 극 근처 특이점 완화

// rule()의 90px 범위를 실제 화면 크기에 맞게 늘리기 위한 좌표 스케일.
// 좌표를 줄여서 넣고 힘을 다시 키우는 방식이라 rule()은 그대로 쓴다.
const RULE_SCALE = 0.12;
const MAGNET_ATTRACT = -6;
const MAGNET_REPEL = 3;
const MAGNET_DAMPING = 0.95;
const MAGNET_MAX_SPEED = 2.4;
const MAGNET_MAX_ACCEL = 0.18;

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
  constructor(x, y, polarity = 1, size = 96) {
    this.pos = createVector(x, y);
    this.vel = createVector(0, 0);
    this.force = createVector(0, 0);
    this.polarity = polarity; // +1 = N, -1 = S
    this.size = size;
    this.dragging = false;
  }

  get label() {
    return this.polarity > 0 ? 'N' : 'S';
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
    const h = this.size / 2 + pad;
    return Math.abs(x - this.pos.x) <= h && Math.abs(y - this.pos.y) <= h;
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

    const margin = this.size / 2 + 10;
    if (this.pos.x < margin) {
      this.pos.x = margin;
      this.vel.x = Math.abs(this.vel.x) * 0.4;
    } else if (this.pos.x > width - margin) {
      this.pos.x = width - margin;
      this.vel.x = -Math.abs(this.vel.x) * 0.4;
    }

    if (this.pos.y < margin) {
      this.pos.y = margin;
      this.vel.y = Math.abs(this.vel.y) * 0.4;
    } else if (this.pos.y > height - margin) {
      this.pos.y = height - margin;
      this.vel.y = -Math.abs(this.vel.y) * 0.4;
    }
  }

  draw(ctx) {
    const h = this.size / 2;

    ctx.save();
    ctx.translate(this.pos.x, this.pos.y);

    // 바닥 그림자
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.22)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 6;
    ctx.fillStyle = '#0a0a0a';
    roundRectPath(ctx, -h, -h, this.size, this.size, 4);
    ctx.fill();
    ctx.restore();

    // 검은 사각 자석
    ctx.fillStyle = '#0a0a0a';
    roundRectPath(ctx, -h, -h, this.size, this.size, 4);
    ctx.fill();

    // N / S
    ctx.fillStyle = '#ffffff';
    ctx.font = `600 ${Math.round(this.size * 0.34)}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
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
      const p = new IronFiling();
      this.spawn(p);
      this.particles.push(p);
    }
  }

  setCount(n) {
    while (this.particles.length < n) {
      const p = new IronFiling();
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
        const dist = m.size * 0.9 + 24 + Math.random() * 190;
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
  ruleProxies(magnets) {
    return magnets.map((m) => ({
      pos: createVector(m.pos.x * RULE_SCALE, m.pos.y * RULE_SCALE),
      addForce: (force) => m.applyRuleForce(force.mult(RULE_SCALE)),
    }));
  }

  update(dt = 1) {
    if (dt > 0) this.time += dt;

    for (const m of this.magnets) m.force.set(0, 0);

    if (dt > 0) {
      const north = this.magnets.filter((m) => m.polarity > 0);
      const south = this.magnets.filter((m) => m.polarity < 0);
      const northPs = this.ruleProxies(north);
      const southPs = this.ruleProxies(south);

      // N-S는 서로 당기고, 같은 극끼리는 밀어낸다.
      rule(northPs, southPs, MAGNET_ATTRACT);
      rule(southPs, northPs, MAGNET_ATTRACT);
      rule(northPs, northPs, MAGNET_REPEL);
      rule(southPs, southPs, MAGNET_REPEL);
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
      if (magnet && this.time >= p.attachCooldown) {
        this.attach(p, magnet);
      } else {
        this.bounceAtEdges(p);
      }
    }
  }

  // 자석끼리 겹치지 않게 분리한다.
  resolveMagnetCollisions() {
    for (let i = 0; i < this.magnets.length; i++) {
      for (let j = i + 1; j < this.magnets.length; j++) {
        const a = this.magnets[i];
        const b = this.magnets[j];
        const dx = b.pos.x - a.pos.x;
        const dy = b.pos.y - a.pos.y;
        const half = (a.size + b.size) / 2 + 2;
        const ox = half - Math.abs(dx);
        const oy = half - Math.abs(dy);

        if (ox <= 0 || oy <= 0) continue;

        let nx = 0;
        let ny = 0;
        let push = 0;
        if (ox < oy) {
          nx = dx >= 0 ? 1 : -1;
          push = ox / 2;
        } else {
          ny = dy >= 0 ? 1 : -1;
          push = oy / 2;
        }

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

  // 자석 표면(정사각형 가장자리)에 철가루를 붙인다.
  attach(p, m) {
    const half = m.size / 2;
    const dx = p.pos.x - m.pos.x;
    const dy = p.pos.y - m.pos.y;

    const dl = dx + half;
    const dr = half - dx;
    const dt = dy + half;
    const db = half - dy;
    const min = Math.min(dl, dr, dt, db);

    let cx = Math.max(-half, Math.min(half, dx));
    let cy = Math.max(-half, Math.min(half, dy));
    let nx = 0;
    let ny = 0;

    if (min === dl) {
      cx = -half;
      nx = -1;
    } else if (min === dr) {
      cx = half;
      nx = 1;
    } else if (min === dt) {
      cy = -half;
      ny = -1;
    } else {
      cy = half;
      ny = 1;
    }

    // 가장자리를 따라 흩뿌려서 한 점에만 뭉치지 않게 한다.
    const jitter = random(-m.size * 0.34, m.size * 0.34);
    if (nx !== 0) {
      cy = Math.max(-half, Math.min(half, cy + jitter));
    } else {
      cx = Math.max(-half, Math.min(half, cx + jitter));
    }

    const out = random(1.5, 7.5);
    p.local.x = cx + nx * out;
    p.local.y = cy + ny * out;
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
    ctx.fillStyle = '#0a0a0a';
    for (const p of this.particles) {
      ctx.globalAlpha = p.stuck ? 0.95 : 0.5 + 0.4 * p.alpha;
      ctx.beginPath();
      ctx.arc(p.pos.x, p.pos.y, p.size * 0.5, 0, Math.PI * 2);
      ctx.fill();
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
      const seedRadius = m.size * 0.78;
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
      const margin = m.size / 2 + 10;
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
