// 막대자석 + 철가루 파티클 시스템.
// 자석은 양 끝에 N/S 극(점전하 근사)을 가진 캡슐로 다룬다.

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
  constructor(x, y, angle = 0, length = 160, thickness = 36) {
    this.pos = createVector(x, y);
    this.length = length;
    this.thickness = thickness;
    this.polarity = 1; // +dir 쪽 극의 부호
    this.setAngle(angle);
  }

  setAngle(angle) {
    this.angle = angle;
    this.cos = Math.cos(angle);
    this.sin = Math.sin(angle);
  }

  flip() {
    this.polarity *= -1;
  }

  poles() {
    const d = this.length / 2 - this.thickness * 0.3;
    return [
      {
        x: this.pos.x + this.cos * d,
        y: this.pos.y + this.sin * d,
        q: this.polarity,
        magnet: this,
      },
      {
        x: this.pos.x - this.cos * d,
        y: this.pos.y - this.sin * d,
        q: -this.polarity,
        magnet: this,
      },
    ];
  }

  contains(x, y, pad = 0) {
    const rx = x - this.pos.x;
    const ry = y - this.pos.y;
    const u = rx * this.cos + ry * this.sin;
    const v = -rx * this.sin + ry * this.cos;
    return (
      Math.abs(u) <= this.length / 2 + pad &&
      Math.abs(v) <= this.thickness / 2 + pad
    );
  }

  draw(ctx) {
    const h = this.length / 2;
    const t = this.thickness;
    const plusIsNorth = this.polarity > 0;
    const plusColor = plusIsNorth ? '#ff4d63' : '#3f7bff';
    const minusColor = plusIsNorth ? '#3f7bff' : '#ff4d63';

    ctx.save();
    ctx.translate(this.pos.x, this.pos.y);
    ctx.rotate(this.angle);

    // 극 끝의 은은한 빛
    for (const [x, color] of [
      [h - t * 0.2, plusColor],
      [-h + t * 0.2, minusColor],
    ]) {
      const glow = ctx.createRadialGradient(x, 0, 0, x, 0, t * 2.2);
      glow.addColorStop(0, this.colorWithAlpha(color, 0.22));
      glow.addColorStop(1, this.colorWithAlpha(color, 0));
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, 0, t * 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // 그림자
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.6)';
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 12;
    roundRectPath(ctx, -h, -t / 2, this.length, t, t * 0.3);
    ctx.fillStyle = '#11151d';
    ctx.fill();
    ctx.restore();

    // 몸통
    ctx.save();
    roundRectPath(ctx, -h, -t / 2, this.length, t, t * 0.3);
    ctx.clip();

    ctx.fillStyle = minusColor;
    ctx.fillRect(-h, -t / 2, h, t);
    ctx.fillStyle = plusColor;
    ctx.fillRect(0, -t / 2, h, t);

    // 금속 광택
    const sheen = ctx.createLinearGradient(0, -t / 2, 0, t / 2);
    sheen.addColorStop(0, 'rgba(255, 255, 255, 0.38)');
    sheen.addColorStop(0.32, 'rgba(255, 255, 255, 0.07)');
    sheen.addColorStop(0.72, 'rgba(0, 0, 0, 0.12)');
    sheen.addColorStop(1, 'rgba(0, 0, 0, 0.38)');
    ctx.fillStyle = sheen;
    ctx.fillRect(-h, -t / 2, this.length, t);

    // 가운데 이음선
    ctx.fillStyle = 'rgba(8, 10, 16, 0.35)';
    ctx.fillRect(-1.5, -t / 2, 3, t);
    ctx.restore();

    // 테두리
    roundRectPath(ctx, -h, -t / 2, this.length, t, t * 0.3);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.stroke();

    // N / S 라벨
    ctx.font = `700 ${Math.round(t * 0.4)}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.fillText(plusIsNorth ? 'N' : 'S', h * 0.52, 1);
    ctx.fillText(plusIsNorth ? 'S' : 'N', -h * 0.52, 1);

    ctx.restore();
  }

  colorWithAlpha(hex, alpha) {
    const n = parseInt(hex.slice(1), 16);
    const r = (n >> 16) & 255;
    const g = (n >> 8) & 255;
    const b = n & 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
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
    this._avoidScratch = { x: 0, y: 0 };
  }

  addMagnet(magnet) {
    this.magnets.push(magnet);
  }

  hitMagnet(x, y) {
    for (let i = this.magnets.length - 1; i >= 0; i--) {
      if (this.magnets[i].contains(x, y, 12)) return this.magnets[i];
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
    // 자석 주변에 더 자주 뿌려서, 화면 전체가 아니라
    // 자석 주위에서 철가루의 흐름이 잘 보이게 한다.
    if (this.magnets.length && Math.random() < 0.6) {
      for (let attempt = 0; attempt < 24; attempt++) {
        const m = this.magnets[Math.floor(Math.random() * this.magnets.length)];
        const angle = Math.random() * Math.PI * 2;
        const dist = m.length / 2 + 42 + Math.random() * 170;
        const x = m.pos.x + Math.cos(angle) * dist;
        const y = m.pos.y + Math.sin(angle) * dist;
        if (
          x >= 14 &&
          x <= this.width - 14 &&
          y >= 14 &&
          y <= this.height - 14 &&
          this.magnetGap(x, y) > 26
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
      if (this.magnetGap(x, y) > 26) {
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
      const [a, b] = m.poles();
      this.poles.push(a, b);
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
    this.updatePoles();
    if (dt > 0) this.time += dt;

    for (const p of this.particles) {
      p.update(this, dt);
      this.resolveMagnetCollision(p);
      if (this.outOfBounds(p) || this.magnetGap(p.pos.x, p.pos.y) < 10) {
        this.spawn(p);
      }
    }
  }

  // 자석 표면까지 남은 거리 (음수면 표면 안쪽)
  magnetGap(x, y) {
    let best = Infinity;
    for (const m of this.magnets) {
      const rx = x - m.pos.x;
      const ry = y - m.pos.y;
      const cu = Math.max(
        -m.length / 2,
        Math.min(m.length / 2, rx * m.cos + ry * m.sin)
      );
      const cx = m.pos.x + m.cos * cu;
      const cy = m.pos.y + m.sin * cu;
      const dist = Math.hypot(x - cx, y - cy) - m.thickness / 2;
      if (dist < best) best = dist;
    }
    return best;
  }

  // 자석 표면 근처에서 밀어내는 힘.
  // 철가루가 자석 속으로 파고들거나 극에 빨려 붙는 느낌을 줄인다.
  avoidMagnets(x, y, out = this._avoidScratch) {
    let ax = 0;
    let ay = 0;
    const range = 46;

    for (const m of this.magnets) {
      const rx = x - m.pos.x;
      const ry = y - m.pos.y;
      const cu = Math.max(
        -m.length / 2,
        Math.min(m.length / 2, rx * m.cos + ry * m.sin)
      );
      const cx = m.pos.x + m.cos * cu;
      const cy = m.pos.y + m.sin * cu;
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.hypot(dx, dy);
      if (dist < 1e-3) continue;

      const gap = dist - m.thickness / 2;
      if (gap >= range) continue;

      const t = 1 - Math.max(gap, 0) / range; // 표면에서 1, 범위 끝에서 0
      const push = t * t;

      // 바깥으로 부드럽게 밀어내기
      ax += (dx / dist) * push * 1.25;
      ay += (dy / dist) * push * 1.25;
    }

    out.x = ax;
    out.y = ay;
    return out;
  }

  outOfBounds(p) {
    const pad = 36;
    return (
      p.pos.x < -pad ||
      p.pos.x > this.width + pad ||
      p.pos.y < -pad ||
      p.pos.y > this.height + pad
    );
  }

  resolveMagnetCollision(p) {
    for (const m of this.magnets) {
      const rx = p.pos.x - m.pos.x;
      const ry = p.pos.y - m.pos.y;
      const u = rx * m.cos + ry * m.sin;
      const v = -rx * m.sin + ry * m.cos;
      const half = m.length / 2 - 1;
      const radius = m.thickness / 2 + 2.5;

      if (Math.abs(v) > radius + 2) continue;

      const cu = Math.max(-half, Math.min(half, u));
      const cx = m.pos.x + m.cos * cu;
      const cy = m.pos.y + m.sin * cu;
      const dx = p.pos.x - cx;
      const dy = p.pos.y - cy;
      const dist2 = dx * dx + dy * dy;

      if (dist2 >= radius * radius) continue;

      const dist = Math.sqrt(dist2);
      let nx;
      let ny;
      if (dist > 1e-3) {
        nx = dx / dist;
        ny = dy / dist;
      } else {
        nx = -m.sin;
        ny = m.cos;
      }

      p.pos.x = cx + nx * radius;
      p.pos.y = cy + ny * radius;

      const vn = p.vel.x * nx + p.vel.y * ny;
      if (vn < 0) {
        p.vel.x -= vn * nx;
        p.vel.y -= vn * ny;
      }

      // 표면에서 살짝 밀어내 다음 프레임에 다시 파고들지 않게
      p.vel.x += nx * 0.12;
      p.vel.y += ny * 0.12;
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
    ctx.globalCompositeOperation = 'lighter';
    for (const p of this.particles) {
      const t = Math.min(p.speed() / 1.6, 1);
      const r = Math.round(128 + 112 * t);
      const g = Math.round(150 + 100 * t);
      const b = Math.round(184 + 70 * t);

      // 자석에 가까워질수록 서서히 옅어져서, 표면으로 빨려드는 느낌을 없앤다.
      const gap = this.magnetGap(p.pos.x, p.pos.y);
      const fade = Math.max(0, Math.min(1, (gap - 8) / 30));
      if (fade <= 0) continue;

      const a = (0.18 + 0.42 * p.alpha) * fade;
      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${a})`;
      ctx.fillRect(p.pos.x - p.size / 2, p.pos.y - p.size / 2, p.size, p.size);
    }
    ctx.restore();
  }

  drawFieldLines(ctx) {
    this.updatePoles();
    ctx.save();
    ctx.strokeStyle = 'rgba(126, 168, 255, 0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();

    for (const pole of this.poles) {
      const m = pole.magnet;
      const sign = pole.q > 0 ? 1 : -1;
      const seedRadius = m.thickness * 0.95;
      for (let i = 0; i < 12; i++) {
        const angle = (i / 12) * Math.PI * 2 + 0.2;
        const sx = pole.x + Math.cos(angle) * seedRadius;
        const sy = pole.y + Math.sin(angle) * seedRadius;
        if (this.insideAnyMagnet(sx, sy, 1)) continue;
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
    }
    for (const p of this.particles) {
      p.pos.x *= sx;
      p.pos.y *= sy;
    }
    this.updatePoles();
  }
}
