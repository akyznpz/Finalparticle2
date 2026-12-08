let system;
let paused = false;
let dragging = null;
let fieldToggle;
let countSlider;
let countLabel;

function setup() {
  const canvas = createCanvas(windowWidth, windowHeight);
  canvas.parent('stage');
  pixelDensity(Math.min(window.devicePixelRatio || 1, 2));

  fieldToggle = document.getElementById('fieldLines');
  countSlider = document.getElementById('count');
  countLabel = document.getElementById('countValue');

  system = new ParticleSystem(windowWidth, windowHeight, Number(countSlider.value));

  const size = constrain(Math.min(windowWidth, windowHeight) * 0.32, 120, 180);
  system.addMagnet(
    new Magnet(windowWidth * 0.37, windowHeight * 0.44, -0.34, size, size * 0.22)
  );
  system.addMagnet(
    new Magnet(windowWidth * 0.63, windowHeight * 0.58, Math.PI * 0.72, size, size * 0.22)
  );

  system.populate();

  countSlider.addEventListener('input', () => {
    const n = Number(countSlider.value);
    countLabel.textContent = n;
    system.setCount(n);
  });

  document.getElementById('scatter').addEventListener('click', () => {
    system.scatter();
  });

  cursor('default');
}

function draw() {
  const ctx = drawingContext;

  ctx.fillStyle = '#06080d';
  ctx.fillRect(0, 0, width, height);
  drawAmbience(ctx);

  if (fieldToggle.checked) system.drawFieldLines(ctx);

  system.update(paused ? 0 : 1);
  system.drawParticles(ctx);
  system.drawMagnets(ctx);

  if (paused) drawPausedBadge(ctx);
}

// 화면 중앙이 살짝 밝은, 은은한 배경
function drawAmbience(ctx) {
  const g = ctx.createRadialGradient(
    width / 2,
    height / 2,
    0,
    width / 2,
    height / 2,
    Math.max(width, height) * 0.75
  );
  g.addColorStop(0, 'rgba(26, 36, 56, 0.55)');
  g.addColorStop(1, 'rgba(6, 8, 13, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, width, height);
}

function drawPausedBadge(ctx) {
  ctx.save();
  ctx.font = '600 12px ui-sans-serif, system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const text = '일시정지 — Space';
  const w = ctx.measureText(text).width + 24;
  ctx.fillStyle = 'rgba(15, 20, 30, 0.8)';
  roundRectPath(ctx, width / 2 - w / 2, 22, w, 30, 15);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.stroke();
  ctx.fillStyle = '#aebbd0';
  ctx.fillText(text, width / 2, 37);
  ctx.restore();
}

function mousePressed() {
  const magnet = system.hitMagnet(mouseX, mouseY);
  if (!magnet) return;

  dragging = {
    magnet,
    offsetX: magnet.pos.x - mouseX,
    offsetY: magnet.pos.y - mouseY,
  };
  cursor('grabbing');
  return false;
}

function mouseDragged() {
  if (!dragging) return;
  const m = dragging.magnet;
  const margin = m.length / 2 + m.thickness;
  m.pos.x = constrain(mouseX + dragging.offsetX, margin, width - margin);
  m.pos.y = constrain(mouseY + dragging.offsetY, margin, height - margin);
  return false;
}

function mouseReleased() {
  if (dragging) {
    dragging = null;
    cursor('grab');
  }
}

function doubleClicked() {
  const magnet = system.hitMagnet(mouseX, mouseY);
  if (magnet) magnet.flip();
}

function mouseWheel(event) {
  const magnet = system.hitMagnet(mouseX, mouseY);
  if (!magnet) return;
  magnet.setAngle(magnet.angle + event.delta * 0.0015);
  return false;
}

function mouseMoved() {
  if (dragging) return;
  cursor(system.hitMagnet(mouseX, mouseY) ? 'grab' : 'default');
}

function keyPressed() {
  if (key === ' ') {
    paused = !paused;
    return false;
  }
  if (key === 'r' || key === 'R') {
    system.scatter();
  }
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
  system.resize(windowWidth, windowHeight);
}
