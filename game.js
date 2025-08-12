// Phish Goose — полный скрипт (спрайт гуся, анимация, звук, щит, точность, обучение, тренировка)

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

const UI = {
  score: document.getElementById("score"),
  lives: document.getElementById("lives"),
  acc: document.getElementById("acc"),
  shield: document.getElementById("shield"),
  btnStart: document.getElementById("btnStart"),
  btnPause: document.getElementById("btnPause"),
  btnRestart: document.getElementById("btnRestart"),
  btnTrain: document.getElementById("btnTrain"),
  overlay: document.getElementById("overlay"),
  learnOverlay: document.getElementById("learnOverlay"),
  learnTitle: document.getElementById("learnTitle"),
  learnText: document.getElementById("learnText"),
  learnOk: document.getElementById("learnOk"),
  toast: document.getElementById("toast"),
};

const STATE = {
  running: false,
  paused: false,
  score: 0,
  lives: 3,
  tick: 0,
  spawnEvery: 60,
  speed: 2.4,
  correct: 0,
  mistakes: 0,
  shield: 0,
  mode: "game", // 'tutorial' | 'game'
  tStart: 0,
  tNow: 0,
  tutIdx: 0,
  tutSchedule: [],
};

// --- Audio (WebAudio) ---
let AC = null;
function ensureAudio() {
  if (!AC) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    AC = new Ctx();
  }
}
function envGain(seconds = 0.2) {
  const g = AC.createGain();
  g.gain.setValueAtTime(0, AC.currentTime);
  g.gain.linearRampToValueAtTime(0.8, AC.currentTime + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, AC.currentTime + seconds);
  return g;
}
function quack() {
  if (!AC) ensureAudio();
  const noise = AC.createBufferSource();
  const buffer = AC.createBuffer(1, AC.sampleRate * 0.25, AC.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) {
    data[i] = (Math.random() * 2 - 1) * 0.35;
  }
  noise.buffer = buffer;
  const filter = AC.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = 800;
  filter.Q.value = 1.2;
  const g = envGain(0.25);
  noise.connect(filter).connect(g).connect(AC.destination);
  noise.start();

  const osc = AC.createOscillator();
  osc.type = "square";
  osc.frequency.setValueAtTime(540, AC.currentTime);
  osc.frequency.exponentialRampToValueAtTime(220, AC.currentTime + 0.18);
  const g2 = envGain(0.18);
  osc.connect(g2).connect(AC.destination);
  osc.start();
  osc.stop(AC.currentTime + 0.22);
  noise.stop(AC.currentTime + 0.25);
}
function sad() {
  if (!AC) ensureAudio();
  const osc = AC.createOscillator();
  osc.type = "sine";
  osc.frequency.setValueAtTime(220, AC.currentTime);
  osc.frequency.linearRampToValueAtTime(140, AC.currentTime + 0.35);
  const g = envGain(0.4);
  osc.connect(g).connect(AC.destination);
  osc.start();
  osc.stop(AC.currentTime + 0.4);
}
function shieldUp() {
  if (!AC) ensureAudio();
  const o1 = AC.createOscillator();
  o1.type = "triangle";
  o1.frequency.value = 660;
  const o2 = AC.createOscillator();
  o2.type = "triangle";
  o2.frequency.value = 990;
  const g = envGain(0.35);
  o1.connect(g);
  o2.connect(g);
  g.connect(AC.destination);
  o1.start();
  o2.start();
  o1.stop(AC.currentTime + 0.25);
  o2.stop(AC.currentTime + 0.25);
}
function shieldBlock() {
  if (!AC) ensureAudio();
  const o = AC.createOscillator();
  o.type = "sawtooth";
  o.frequency.value = 160;
  const g = envGain(0.18);
  const filt = AC.createBiquadFilter();
  filt.type = "lowpass";
  filt.frequency.value = 400;
  o.connect(filt).connect(g).connect(AC.destination);
  o.start();
  o.stop(AC.currentTime + 0.18);
}

function updateAccuracy() {
  const total = STATE.correct + STATE.mistakes;
  const acc = total ? Math.round((STATE.correct / total) * 100) : 100;
  UI.acc.textContent = acc + "%";
}

// --- Goose sprite (optional PNG) ---
const gooseImg = new Image();
gooseImg.src = "./asserts/goose.png"; // если файла нет — будет fallback-отрисовка
let gooseReady = false;
gooseImg.onload = () => {
  gooseReady = true;
};

// Player
const player = {
  x: canvas.width / 2 - 60,
  y: canvas.height - 150,
  w: 120,
  h: 140,
  vx: 0,
  speed: 5,
};

// Items and animation
const items = [];
const ANIM = { t: 0, blinkT: 0, blinkOpen: 1, wing: 0 };

// Content
const CATALOG = [
  {
    text: "Щит MFA — игнор 1 ошибки",
    type: "buff",
    why: "Даёт одну бесплатную защиту от фишинга.",
  },
  {
    text: "docs.google.com — доступ к документу",
    type: "safe",
    why: "Официальный домен Google и https.",
  },
  {
    text: "zoom.us/j/823... — встреча",
    type: "safe",
    why: "Домен zoom.us, привычный формат ссылки.",
  },
  {
    text: "no-reply@github.com — 2FA",
    type: "safe",
    why: "Официальная почта GitHub и 2FA.",
  },
  {
    text: "cdek.ru — трек посылки",
    type: "safe",
    why: "Официальный домен службы доставки.",
  },
  {
    text: "invoice.pdf.exe — двойное расширение",
    type: "phish",
    why: "Двойное расширение маскирует .exe под документ.",
  },
  {
    text: "paypaI.com — подмена символа",
    type: "phish",
    why: "I вместо L — другой домен.",
  },
  {
    text: "bit.ly/free — сокращатель",
    type: "phish",
    why: "Скрывает конечный адрес.",
  },
  {
    text: "post-russia.net — “доплатите 49₽”",
    type: "phish",
    why: "Фальшивый домен и давление срочностью.",
  },
  {
    text: "sharepoint-secure.com — документ",
    type: "phish",
    why: "Не microsoft.com.",
  },
  {
    text: "docs.google.com — c замочком",
    type: "safe",
    why: "Настоящий домен google.com.",
  },
];

// Input
const keys = {};
window.addEventListener("keydown", (e) => {
  keys[e.key] = true;
  if (e.key === "p" || e.key === "P") togglePause();
  if (e.key === "r" || e.key === "R") restart();
});
window.addEventListener("keyup", (e) => {
  keys[e.key] = false;
});
canvas.addEventListener("mousemove", (e) => {
  const rect = canvas.getBoundingClientRect();
  const mx = (e.clientX - rect.left) * (canvas.width / rect.width);
  player.x = mx - player.w / 2;
});

UI.btnStart.addEventListener("click", start);
UI.btnPause.addEventListener("click", togglePause);
UI.btnRestart.addEventListener("click", restart);
UI.btnTrain.addEventListener("click", () => {
  startTutorial();
});
UI.learnOk.addEventListener("click", () => {
  UI.learnOverlay.classList.add("hidden");
});

// Автопредложение тренировки 1 раз
setTimeout(() => {
  if (!maybeAutoRunTutorial()) {
    /* нормальный старт */
  }
}, 50);

function start() {
  ensureAudio();
  UI.overlay.classList.add("hidden");
  STATE.mode = "game";
  STATE.running = true;
  STATE.paused = false;
  updateAccuracy();
  loop();
}
function togglePause() {
  if (!STATE.running) return;
  STATE.paused = !STATE.paused;
  UI.btnPause.textContent = STATE.paused ? "▶" : "⏸";
}
function restart() {
  ensureAudio();
  STATE.score = 0;
  STATE.lives = 3;
  STATE.tick = 0;
  items.length = 0;
  STATE.correct = 0;
  STATE.mistakes = 0;
  STATE.shield = 0;
  UI.score.textContent = "0";
  UI.lives.textContent = "❤️❤️❤️";
  UI.shield.textContent = "0";
  updateAccuracy();
  STATE.running = true;
  STATE.paused = false;
  UI.overlay.classList.add("hidden");
}

function spawn() {
  const data = CATALOG[Math.floor(Math.random() * CATALOG.length)];
  const width = 56 + Math.min(260, data.text.length * 6);
  items.push({
    ...data,
    x: Math.random() * (canvas.width - width - 20) + 10,
    y: -40,
    w: width,
    h: 34,
    vy: STATE.speed + Math.random() * 2.2,
  });
}
function spawnSpecific(data) {
  const width = 56 + Math.min(260, data.text.length * 6);
  items.push({
    ...data,
    x: Math.random() * (canvas.width - width - 20) + 10,
    y: -40,
    w: width,
    h: 34,
    vy: STATE.speed + Math.random() * 2.0,
  });
}
function collide(a, b) {
  return !(
    a.x + a.w < b.x ||
    a.x > b.x + b.w ||
    a.y + a.h < b.y ||
    a.y > b.y + b.h
  );
}

function drawItem(it) {
  const isSafe = it.type === "safe",
    isBuff = it.type === "buff";
  ctx.fillStyle = isSafe
    ? "rgba(101,240,165,0.16)"
    : isBuff
      ? "rgba(255,215,64,0.16)"
      : "rgba(255,113,113,0.16)";
  ctx.strokeStyle = isSafe ? "#65f0a5" : isBuff ? "#FFD740" : "#ff7171";
  roundRect(ctx, it.x, it.y, it.w, it.h, 8);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#e6ecff";
  ctx.font = "12px Inter, system-ui, sans-serif";
  ctx.textBaseline = "middle";
  ctx.save();
  ctx.beginPath();
  ctx.rect(it.x + 8, it.y, it.w - 16, it.h);
  ctx.clip();
  ctx.fillText(it.text, it.x + 10, it.y + it.h / 2);
  ctx.restore();
  if (isBuff) {
    ctx.save();
    ctx.translate(it.x + it.w - 28, it.y + it.h / 2);
    ctx.scale(0.8, 0.8);
    ctx.fillStyle = "#FFD740";
    ctx.beginPath();
    ctx.moveTo(0, -12);
    ctx.bezierCurveTo(12, -12, 16, -6, 16, 0);
    ctx.bezierCurveTo(16, 10, 6, 16, 0, 20);
    ctx.bezierCurveTo(-6, 16, -16, 10, -16, 0);
    ctx.bezierCurveTo(-16, -6, -12, -12, 0, -12);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function drawBackground() {
  ctx.save();
  ctx.globalAlpha = 0.2;
  for (let i = 0; i < 50; i++) {
    const sx = (i * 97 + STATE.tick * 0.2) % canvas.width,
      sy = (i * 53) % canvas.height;
    ctx.fillStyle = "#9fb3ff";
    ctx.fillRect(sx, sy, 2, 2);
  }
  ctx.restore();
  ctx.strokeStyle = "#26345f";
  ctx.beginPath();
  ctx.moveTo(0, canvas.height - 6);
  ctx.lineTo(canvas.width, canvas.height - 6);
  ctx.stroke();
}

function update() {
  ANIM.t += 1;
  ANIM.blinkT += 1;
  if (ANIM.blinkT > 240 + Math.random() * 120) {
    ANIM.blinkOpen = 0;
    if (ANIM.blinkT > 250) {
      ANIM.blinkOpen = 1;
      ANIM.blinkT = 0;
    }
  }

  player.vx = 0;
  if (keys["ArrowLeft"] || keys["a"] || keys["A"]) player.vx = -player.speed;
  if (keys["ArrowRight"] || keys["d"] || keys["D"]) player.vx = player.speed;

  const moving =
    Math.abs(player.vx) > 0.1 ||
    keys["ArrowLeft"] ||
    keys["ArrowRight"] ||
    keys["a"] ||
    keys["A"] ||
    keys["d"] ||
    keys["D"];
  ANIM.wing += ((moving ? 1 : 0) - ANIM.wing) * 0.12;

  player.x += player.vx;
  player.x = Math.max(4, Math.min(canvas.width - player.w - 4, player.x));

  // Туториал vs обычный спавн
  if (STATE.mode === "tutorial") {
    STATE.tNow = performance.now() / 1000 - STATE.tStart;
    while (
      STATE.tutIdx < STATE.tutSchedule.length &&
      STATE.tNow >= STATE.tutSchedule[STATE.tutIdx].t
    ) {
      const step = STATE.tutSchedule[STATE.tutIdx++];
      spawnSpecific(step.obj);
      if (step.tip) showToast(step.tip, 1500);
    }
  } else {
    if (STATE.tick % STATE.spawnEvery === 0) spawn();
  }

  for (const it of items) {
    it.y += it.vy;
  }

  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    if (collide({ x: player.x, y: player.y, w: player.w, h: player.h }, it)) {
      if (it.type === "safe") {
        quack();
        STATE.score += 10;
        STATE.correct++;
      } else if (it.type === "buff") {
        shieldUp();
        STATE.shield = Math.min(3, STATE.shield + 1);
        STATE.score += 5;
      } else {
        if (STATE.shield > 0) {
          STATE.shield--;
          shieldBlock();
        } else {
          sad();
          STATE.lives -= 1;
          STATE.mistakes++;
          showLearn(it, "Пойман фишинг");
        }
      }
      items.splice(i, 1);
      UI.score.textContent = String(STATE.score);
      UI.lives.textContent = "❤️".repeat(Math.max(0, STATE.lives));
      UI.shield.textContent = String(STATE.shield);
      updateAccuracy();
      if (STATE.lives <= 0) {
        gameOver();
        return;
      }
    } else if (it.y > canvas.height + 40) {
      if (it.type === "safe") {
        STATE.score = Math.max(0, STATE.score - 5);
        UI.score.textContent = String(STATE.score);
        STATE.mistakes++;
        showLearn(it, "Пропущен безопасный объект");
      } else if (it.type === "phish") {
        STATE.correct++;
      }
      items.splice(i, 1);
      updateAccuracy();
    }
  }

  if (STATE.mode === "tutorial") {
    const doneAll =
      STATE.tutIdx >= STATE.tutSchedule.length && items.length === 0;
    if (doneAll) {
      endTutorial();
      return;
    }
  }

  if (STATE.tick % 600 === 0 && STATE.tick > 0) {
    STATE.spawnEvery = Math.max(26, STATE.spawnEvery - 4);
    STATE.speed += 0.25;
  }
}

function render() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawBackground();
  for (const it of items) {
    drawItem(it);
  }

  const idleAngle = Math.sin(ANIM.t * 0.06) * 0.03;
  const moveAngle =
    (player.vx > 0 ? 1 : player.vx < 0 ? -1 : 0) * ANIM.wing * 0.06;
  const angle = idleAngle + moveAngle;
  const bob = Math.sin(ANIM.t * 0.12) * 2;

  ctx.save();
  const pivotX = player.x + player.w * 0.5;
  const pivotY = player.y + player.h - 8;
  ctx.translate(pivotX, pivotY + bob);
  ctx.rotate(angle);
  const drawX = -player.w * 0.5;
  const drawY = -player.h + 8;

  if (gooseReady) {
    ctx.drawImage(gooseImg, drawX, drawY - 8, player.w, player.h + 16);
  } else {
    // простой запасной рисунок
    ctx.fillStyle = "#eaf2ff";
    ctx.fillRect(drawX, drawY, player.w, player.h);
  }

  if (STATE.shield > 0) {
    const r = Math.max(player.w, player.h) * 0.52;
    ctx.strokeStyle = "rgba(255,215,64,0.9)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = "rgba(255,215,64,0.35)";
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.92 + Math.sin(ANIM.t * 0.2) * 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  ctx.save();
  ctx.translate(-player.w * 0.1, -player.h * 0.25);
  ctx.rotate(-ANIM.wing * 0.6);
  ctx.fillStyle = "rgba(205,216,238,0.9)";
  ctx.beginPath();
  ctx.ellipse(0, 0, player.w * 0.22, player.h * 0.16, -0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  if (ANIM.blinkOpen === 0) {
    ctx.fillStyle = "rgba(11,18,33,0.85)";
    ctx.fillRect(
      player.w * 0.18,
      -player.h * 0.76,
      player.w * 0.22,
      player.h * 0.06,
    );
  }
  ctx.restore();
}

function loop() {
  if (!STATE.running) return;
  if (!STATE.paused) {
    STATE.tick++;
    update();
    render();
  }
  requestAnimationFrame(loop);
}

function gameOver() {
  STATE.running = false;
  const total = STATE.correct + STATE.mistakes;
  const acc = total ? Math.round((STATE.correct / total) * 100) : 100;
  UI.overlay.classList.remove("hidden");
  UI.overlay.querySelector(".panel").innerHTML = `
    <h2>Игра окончена</h2>
    <p>Очки: <b>${STATE.score}</b></p>
    <p>Точность: <b>${acc}%</b></p>
    <button id="btnAgain">Ещё раз</button>
  `;
  document.getElementById("btnAgain").addEventListener("click", () => {
    restart();
  });
}

function showLearn(item, title) {
  UI.learnTitle.textContent = title || "Почему это ошибка?";
  const text = item.why
    ? item.why
    : item.type === "phish"
      ? "Есть признаки фишинга."
      : "Это был безопасный объект.";
  UI.learnText.textContent = text;
  UI.learnOverlay.classList.remove("hidden");
}
function showToast(msg, ms = 1500) {
  if (!UI.toast) return;
  UI.toast.textContent = msg;
  UI.toast.classList.remove("hidden");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => UI.toast.classList.add("hidden"), ms);
}

// Тренировка (однократная автопредложение)
const LS_TUTORIAL_KEY = "pg_tutorial_done";
function buildTutorialSchedule() {
  const S = [];
  const push = (delay, obj, tip) => S.push({ t: delay, obj, tip });
  push(
    0.5,
    {
      text: "docs.google.com — доступ",
      type: "safe",
      why: "Официальный домен google.com",
    },
    "Поймай это — безопасно",
  );
  push(
    3.0,
    {
      text: "invoice.pdf.exe — двойное расширение",
      type: "phish",
      why: "Двойное расширение — исполняемый файл",
    },
    "Это фишинг — лучше пропустить",
  );
  push(
    6.0,
    { text: "Щит MFA — игнор 1 ошибки", type: "buff", why: "Даст одну защиту" },
    "Поймай щит — пригодится",
  );
  push(
    9.0,
    {
      text: "sharepoint-secure.com — документ",
      type: "phish",
      why: "Не настоящий домен Microsoft",
    },
    "Теперь поймай фишинг — щит защитит",
  );
  push(
    12.0,
    { text: "zoom.us/j/823...", type: "safe", why: "Официальный домен Zoom" },
    "Безопасно",
  );
  push(
    15.0,
    {
      text: "post-russia.net — “доплатите 49₽”",
      type: "phish",
      why: "Фальшивый домен и срочность",
    },
    "Фишинг — избегай",
  );
  push(
    18.5,
    {
      text: "no-reply@github.com — 2FA",
      type: "safe",
      why: "Ожидаемое письмо от GitHub",
    },
    "Безопасно",
  );
  push(
    22.0,
    {
      text: "paypaI.com — подмена символа",
      type: "phish",
      why: "I вместо L — чужой домен",
    },
    "Фишинг — избегай",
  );
  push(
    25.0,
    { text: "Щит MFA — игнор 1 ошибки", type: "buff", why: "Ещё один щит" },
    "Бонус",
  );
  return S;
}
function startTutorial() {
  STATE.mode = "tutorial";
  STATE.tStart = performance.now() / 1000;
  STATE.tNow = 0;
  STATE.tutIdx = 0;
  STATE.tutSchedule = buildTutorialSchedule();
  STATE.score = 0;
  STATE.lives = 3;
  STATE.correct = 0;
  STATE.mistakes = 0;
  STATE.shield = 0;
  items.length = 0;
  UI.score.textContent = "0";
  UI.lives.textContent = "❤️❤️❤️";
  UI.shield.textContent = "0";
  updateAccuracy();
  UI.overlay.classList.add("hidden");
  STATE.running = true;
  STATE.paused = false;
  showToast("Тренировка: следуй подсказкам", 1800);
  loop();
}
function maybeAutoRunTutorial() {
  try {
    const done = localStorage.getItem(LS_TUTORIAL_KEY) === "1";
    if (!done) {
      UI.overlay.classList.remove("hidden");
      UI.overlay.querySelector(".panel").innerHTML = `
        <h2>Тренировка</h2>
        <p>30 секунд — научимся отличать безопасное от фишинга.</p>
        <button id="btnTutGo">Начать тренировку</button>
      `;
      document.getElementById("btnTutGo").addEventListener("click", () => {
        startTutorial();
      });
      return true;
    }
  } catch (e) {}
  return false;
}
function endTutorial() {
  STATE.running = false;
  try {
    localStorage.setItem(LS_TUTORIAL_KEY, "1");
  } catch (e) {}
  const total = STATE.correct + STATE.mistakes;
  const acc = total ? Math.round((STATE.correct / total) * 100) : 100;
  UI.overlay.classList.remove("hidden");
  UI.overlay.querySelector(".panel").innerHTML = `
    <h2>Тренировка завершена</h2>
    <p>Очки: <b>${STATE.score}</b></p>
    <p>Точность: <b>${acc}%</b></p>
    <div style="display:flex;gap:8px;justify-content:center">
      <button id="btnPlay">Играть</button>
      <button id="btnTutAgain">Повторить</button>
    </div>
  `;
  document.getElementById("btnPlay").addEventListener("click", () => {
    STATE.mode = "game";
    restart();
  });
  document.getElementById("btnTutAgain").addEventListener("click", () => {
    startTutorial();
  });
}
