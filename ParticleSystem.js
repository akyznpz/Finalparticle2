// 막대 자석 하나 + 철가루 파티클 시스템.
// 왼쪽 끝이 N극, 오른쪽 끝이 S극인 막대 자석을 하나만 둔다.
// 철가루는 자기장을 따라 자석으로 끌려가 표면에 붙었다가,
// 일정 시간이 지나면 다시 떨어져 자기장을 따라 움직인다.
// (이전에 쓰던 rule()은 Rules.js에 그대로 남겨 두었다.)

const FIELD_STRENGTH = 1e6; // 극의 세기
const FIELD_SOFTENING = 16; // 극 근처 특이점 완화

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
  constructor(x, y, length = 360, thickness = 68) {
    this.pos = createVector(x, y);
    this.length = length;
    this.thickness = thickness;
    this.dragging = false;
  }

  get halfW() {
    return this.length / 2;
  }

  get halfH() {
    return this.thickness / 2;
  }

  // 막대 양 끝 가까이에 N극과 S극을 둔다.
  poles() {
    const offset = this.length * 0.4;
    return [
      {
        x: this.pos.x - offset,
        y: this.pos.y,
        q: 1,
        magnet: this,
      },
      {
        x: this.pos.x + offset,
        y: this.pos.y,
        q: -1,
        magnet: this,
      },
    ];
  }

  contains(x, y, pad = 0) {
    return (
      Math.abs(x - this.pos.x) <= this.halfW + pad &&
      Math.abs(y - this.pos.y) <= this.halfH + pad
    );
  }

  draw(ctx) {
    const hw = this.halfW;
    const hh = this.halfH;
    const radius = Math.min(hh * 0.28, 12);

    ctx.save();
    ctx.translate(this.pos.x, this.pos.y);

    // 바닥 그림자
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.22)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 7;
    ctx.fillStyle = '#0a0a0a';
    roundRectPath(ctx, -hw, -hh, this.length, this.thickness, radius);
    ctx.fill();
    ctx.restore();

    // 검은 막대 자석
    ctx.fillStyle = '#0a0a0a';
    roundRectPath(ctx, -hw, -hh, this.length, this.thickness, radius);
    ctx.fill();

    // 가운데 구분선
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, -hh + 6);
    ctx.lineTo(0, hh - 6);
    ctx.stroke();

    // N / S
    const fontSize = Math.round(
      Math.min(this.thickness * 0.5, this.length * 0.13)
    );
    ctx.fillStyle = '#ffffff';
    ctx.font = `600 ${fontSize}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', -hw * 0.52, this.thickness * 0.02);
    ctx.fillText('S', hw * 0.52, this.thickness * 0.02);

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
        const dist = m.length * 0.34 + 30 + Math.random() * 200;
        const x = m.pos.x + Math.cos(angle) * dist * 1.15;
        const y = m.pos.y + Math.sin(angle) * dist * 0.72;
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

  update(dt = 1) {
    if (dt > 0) this.time += dt;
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

  magnetAt(x, y) {
    for (const m of this.magnets) {
      if (m.contains(x, y)) return m;
    }
    return null;
  }

  // 막대 자석 표면(직사각형 가장자리)에 철가루를 붙인다.
  attach(p, m) {
    const hw = m.halfW;
    const hh = m.halfH;
    const dx = p.pos.x - m.pos.x;
    const dy = p.pos.y - m.pos.y;

    const dl = dx + hw;
    const dr = hw - dx;
    const dt = dy + hh;
    const db = hh - dy;
    const min = Math.min(dl, dr, dt, db);

    let cx = Math.max(-hw, Math.min(hw, dx));
    let cy = Math.max(-hh, Math.min(hh, dy));
    let nx = 0;
    let ny = 0;

    if (min === dl) {
      cx = -hw;
      nx = -1;
    } else if (min === dr) {
      cx = hw;
      nx = 1;
    } else if (min === dt) {
      cy = -hh;
      ny = -1;
    } else {
      cy = hh;
      ny = 1;
    }

    // 표면을 따라 흩뿌려서 한 점에만 뭉치지 않게 한다.
    if (nx !== 0) {
      cy = Math.max(-hh, Math.min(hh, cy + random(-hh * 0.9, hh * 0.9)));
    } else {
      cx = Math.max(-hw, Math.min(hw, cx + random(-m.length * 0.2, m.length * 0.2)));
    }

    const out = random(1.5, 7);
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
      const seedRadius = m.thickness * 0.75;
      for (let i = 0; i < 20; i++) {
        const angle = (i / 20) * Math.PI * 2 + 0.12;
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

    for (let i = 0; i < 300; i++) {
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
      const marginX = m.halfW + 10;
      const marginY = m.halfH + 10;
      m.pos.x = constrain(m.pos.x, marginX, w - marginX);
      m.pos.y = constrain(m.pos.y, marginY, h - marginY);
    }

    for (const p of this.particles) {
      if (p.stuck) continue;
      p.pos.x = constrain(p.pos.x * sx, 8, w - 8);
      p.pos.y = constrain(p.pos.y * sy, 8, h - 8);
    }

    this.updatePoles();
  }
}
