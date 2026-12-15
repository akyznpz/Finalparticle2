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
  frameRate(60);

  fieldToggle = document.getElementById('fieldLines');
  countSlider = document.getElementById('count');
  countLabel = document.getElementById('countValue');

  system = new ParticleSystem(windowWidth, windowHeight, Number(countSlider.value));

  const size = constrain(Math.min(windowWidth, windowHeight) * 0.12, 70, 100);
  system.addMagnet(
    new Magnet(windowWidth * 0.32, windowHeight * 0.32, 1, size) // N
  );
  system.addMagnet(
    new Magnet(windowWidth * 0.68, windowHeight * 0.32, -1, size) // S
  );
  system.addMagnet(
    new Magnet(windowWidth * 0.32, windowHeight * 0.68, 1, size) // N
  );
  system.addMagnet(
    new Magnet(windowWidth * 0.68, windowHeight * 0.68, -1, size) // S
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

  // 흰 캔버스
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  if (fieldToggle.checked) system.drawFieldLines(ctx);

  system.update(paused ? 0 : 1);
  system.drawMagnets(ctx);
  system.drawParticles(ctx);

  if (paused) drawPausedBadge(ctx);
}

function drawPausedBadge(ctx) {
  ctx.save();
  ctx.font = '600 12px ui-sans-serif, system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const text = '일시정지 — Space';
  const w = ctx.measureText(text).width + 24;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
  roundRectPath(ctx, width / 2 - w / 2, 22, w, 30, 15);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.12)';
  ctx.stroke();
  ctx.fillStyle = '#333333';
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
    lastX: mouseX,
    lastY: mouseY,
  };
  magnet.dragging = true;
  magnet.vel.set(0, 0);
  cursor('grabbing');
  return false;
}

function mouseDragged() {
  if (!dragging) return;
  const m = dragging.magnet;
  const margin = m.size / 2 + 12;
  m.pos.x = constrain(mouseX + dragging.offsetX, margin, width - margin);
  m.pos.y = constrain(mouseY + dragging.offsetY, margin, height - margin);

  // 던졌을 때 이어지는 움직임을 위해 드래그 속도를 기록한다.
  m.vel.set((mouseX - dragging.lastX) * 0.35, (mouseY - dragging.lastY) * 0.35);
  dragging.lastX = mouseX;
  dragging.lastY = mouseY;
  return false;
}

function mouseReleased() {
  if (dragging) {
    dragging.magnet.dragging = false;
    dragging = null;
    cursor('grab');
  }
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
