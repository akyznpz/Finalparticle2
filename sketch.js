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

  const length = constrain(
    Math.min(windowWidth * 0.56, windowHeight * 0.62),
    240,
    420
  );
  const thickness = constrain(length * 0.19, 52, 78);
  system.addMagnet(
    new Magnet(windowWidth * 0.5, windowHeight * 0.45, length, thickness)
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
  };
  magnet.dragging = true;
  cursor('grabbing');
  return false;
}

function mouseDragged() {
  if (!dragging) return;
  const m = dragging.magnet;
  const marginX = m.halfW + 12;
  const marginY = m.halfH + 12;
  m.pos.x = constrain(mouseX + dragging.offsetX, marginX, width - marginX);
  m.pos.y = constrain(mouseY + dragging.offsetY, marginY, height - marginY);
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
