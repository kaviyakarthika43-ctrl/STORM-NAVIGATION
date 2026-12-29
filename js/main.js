import { AssetManager } from "./assets.js";
import { SoundManager } from "./audio.js";
import { StormNavigationGame } from "./game.js";

const canvas = document.getElementById("game-canvas");
const hud = document.getElementById("hud");
const startScreen = document.getElementById("start-screen");
const tutorialScreen = document.getElementById("tutorial-screen");
const settingsScreen = document.getElementById("settings-screen");
const exitScreen = document.getElementById("exit-screen");
const pauseScreen = document.getElementById("pause-screen");
const levelCompleteScreen = document.getElementById("level-complete-screen");
const gameoverScreen = document.getElementById("gameover-screen");

const playBtn = document.getElementById("play-btn");
const tutorialBtn = document.getElementById("tutorial-btn");
const settingsBtn = document.getElementById("settings-btn");
const exitBtn = document.getElementById("exit-btn");

const tutorialBackBtn = document.getElementById("tutorial-back-btn");
const settingsBackBtn = document.getElementById("settings-back-btn");
const exitReturnBtn = document.getElementById("exit-return-btn");
const pauseBtn = document.getElementById("pause-btn");
const resumeBtn = document.getElementById("resume-btn");
const pauseMenuBtn = document.getElementById("pause-menu-btn");
const nextLevelBtn = document.getElementById("next-level-btn");
const levelMenuBtn = document.getElementById("level-menu-btn");
const restartBtn = document.getElementById("restart-btn");
const gameoverMenuBtn = document.getElementById("gameover-menu-btn");

const settingStorm = document.getElementById("setting-storm");
const settingRain = document.getElementById("setting-rain");
const settingLightning = document.getElementById("setting-lightning");
const settingVolume = document.getElementById("setting-volume");
const settingMute = document.getElementById("setting-mute");
const resetProgressBtn = document.getElementById("reset-progress-btn");

const STORAGE_KEY = "g0639_storm_navigation_save";

function loadSaveData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        return {
          unlockedLevel: Number.isInteger(parsed.unlockedLevel)
            ? Math.max(1, Math.min(4, parsed.unlockedLevel))
            : 1,
          completedLevels: Array.isArray(parsed.completedLevels)
            ? parsed.completedLevels.filter((level) => Number.isInteger(level))
            : [],
          bestScore: Number.isFinite(parsed.bestScore) ? Math.max(0, parsed.bestScore) : 0,
          settings: parsed.settings && typeof parsed.settings === "object"
            ? parsed.settings
            : {},
        };
      }
    }
  } catch (_) {
    // Ignore storage parse errors
  }
  return {
    unlockedLevel: 1,
    completedLevels: [],
    bestScore: 0,
    settings: {
      stormIntensity: "normal",
      showRain: true,
      showLightning: true,
      volume: 70,
      muted: false,
    },
  };
}

function writeSaveData(data) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (_) {
    // Ignore storage quota errors
  }
}

let saveData = loadSaveData();

const levelEl = document.getElementById("level-value");
const scoreEl = document.getElementById("score-value");
const timerEl = document.getElementById("timer-value");
const weatherEl = document.getElementById("weather-value");
const shelterEl = document.getElementById("shelter-value");
const hullBarEl = document.getElementById("hull-bar");
const playerAssist = document.getElementById("player-assist");
const assistLevelEl = document.getElementById("assist-level");
const assistTitleEl = document.getElementById("assist-title");
const assistMessageEl = document.getElementById("assist-message");
const assistDirectionEl = document.getElementById("assist-direction");
const levelCompleteTitleEl = document.getElementById("level-complete-title");
const lcScoreEl = document.getElementById("lc-score");
const lcTimeEl = document.getElementById("lc-time");
const lcHullEl = document.getElementById("lc-hull");
const finalScoreEl = document.getElementById("final-score");
const finalDistanceEl = document.getElementById("final-distance");

let game = null;
const sound = new SoundManager();

function showOnlyScreen(screen) {
  [startScreen, tutorialScreen, settingsScreen, exitScreen, pauseScreen, levelCompleteScreen, gameoverScreen].forEach((el) => {
    el.classList.add("hidden");
    el.setAttribute("aria-hidden", "true");
  });
  if (screen) {
    screen.classList.remove("hidden");
    screen.setAttribute("aria-hidden", "false");
    canvas.setAttribute("aria-hidden", "true");
    const focusTarget = screen.querySelector("button, a[href], input, select");
    if (focusTarget) requestAnimationFrame(() => focusTarget.focus());
  } else {
    canvas.setAttribute("aria-hidden", "false");
  }
}

function formatTimer(seconds) {
  seconds = Math.max(0, seconds);
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function applySettings() {
  const settings = {
    stormIntensity: settingStorm.value,
    showRain: settingRain.checked,
    showLightning: settingLightning.checked,
    volume: Number(settingVolume.value),
    muted: settingMute.checked,
  };
  saveData.settings = settings;
  writeSaveData(saveData);

  sound.setVolume(settings.volume / 100);
  sound.setMuted(settings.muted);
  if (game) {
    game.setSettings({
      stormIntensity: settings.stormIntensity,
      showRain: settings.showRain,
      showLightning: settings.showLightning,
    });
  }
}

function restoreSettingsUI() {
  const s = saveData.settings || {};
  settingStorm.value = s.stormIntensity || "normal";
  settingRain.checked = s.showRain !== false;
  settingLightning.checked = s.showLightning !== false;
  settingVolume.value = s.volume !== undefined ? s.volume : 70;
  settingMute.checked = Boolean(s.muted);
}

async function init() {
  const assets = new AssetManager();
  const sprites = await assets.loadAll();

  game = new StormNavigationGame(canvas, sprites, {
    sound,
    onHudUpdate({ level, score, elapsedTime, weather, shelter, hull, assistance }) {
      levelEl.textContent = level;
      scoreEl.textContent = score;
      timerEl.textContent = formatTimer(elapsedTime);
      weatherEl.textContent = weather;
      shelterEl.textContent = shelter;
      shelterEl.style.color =
        shelter === "Sheltered"
          ? "#34d399"
          : shelter === "Beacon Near"
            ? "#fbbf24"
            : "#e6f1ff";
      hullBarEl.style.width = `${hull}%`;
      hullBarEl.style.background =
        hull > 50
          ? "linear-gradient(90deg, #34d399, #38bdf8)"
          : hull > 25
            ? "linear-gradient(90deg, #f59e0b, #fbbf24)"
            : "linear-gradient(90deg, #f43f5e, #fb7185)";
      assistLevelEl.textContent = `LEVEL ${assistance.level} GUIDE`;
      assistTitleEl.textContent = assistance.title;
      assistMessageEl.textContent = assistance.message;
      assistDirectionEl.textContent = assistance.direction;
    },
    onLevelComplete({ level, score, elapsedTime, hull }) {
      playerAssist.classList.add("hidden");
      saveData.unlockedLevel = Math.min(4, Math.max(saveData.unlockedLevel || 1, level + 1));
      if (!saveData.completedLevels.includes(level)) {
        saveData.completedLevels.push(level);
      }
      saveData.bestScore = Math.max(saveData.bestScore || 0, score);
      writeSaveData(saveData);

      if (level >= 4) {
        levelCompleteTitleEl.textContent = "MISSION COMPLETE";
        nextLevelBtn.textContent = "PLAY AGAIN";
      } else {
        levelCompleteTitleEl.textContent = `LEVEL ${level} COMPLETE`;
        nextLevelBtn.textContent = `NEXT LEVEL (LEVEL ${level + 1})`;
      }
      nextLevelBtn.dataset.final = level >= 4 ? "1" : "0";
      lcScoreEl.textContent = score;
      lcTimeEl.textContent = formatTimer(elapsedTime);
      lcHullEl.textContent = `${hull}%`;
      hud.classList.add("hidden");
      showOnlyScreen(levelCompleteScreen);
    },
    onGameOver(score, distance) {
      playerAssist.classList.add("hidden");
      saveData.bestScore = Math.max(saveData.bestScore || 0, score);
      writeSaveData(saveData);
      finalScoreEl.textContent = score;
      finalDistanceEl.textContent = `${distance} nm`;
      hud.classList.add("hidden");
      showOnlyScreen(gameoverScreen);
    },
  });

  restoreSettingsUI();
  applySettings();
  game.startMenuBackground();

  playBtn.disabled = false;
  playBtn.textContent = "PLAY";

  playBtn.addEventListener("click", startGame);
  restartBtn.addEventListener("click", startGame);

  tutorialBtn.addEventListener("click", () => {
    window.location.href = "tutorial.html";
  });
  tutorialBackBtn.addEventListener("click", () => showOnlyScreen(startScreen));

  settingsBtn.addEventListener("click", () => showOnlyScreen(settingsScreen));
  settingsBackBtn.addEventListener("click", () => {
    applySettings();
    showOnlyScreen(startScreen);
  });

  settingStorm.addEventListener("change", applySettings);
  settingRain.addEventListener("change", applySettings);
  settingLightning.addEventListener("change", applySettings);
  settingVolume.addEventListener("input", applySettings);
  settingMute.addEventListener("change", applySettings);

  resetProgressBtn.addEventListener("click", () => {
    if (window.confirm("Reset all unlocked levels, completed levels, and best scores?")) {
      saveData.unlockedLevel = 1;
      saveData.completedLevels = [];
      saveData.bestScore = 0;
      writeSaveData(saveData);
    }
  });

  exitBtn.addEventListener("click", () => {
    window.close();
    showOnlyScreen(exitScreen);
  });
  exitReturnBtn.addEventListener("click", () => showOnlyScreen(startScreen));

  pauseBtn.addEventListener("click", pauseGame);
  resumeBtn.addEventListener("click", resumeGame);
  pauseMenuBtn.addEventListener("click", () => {
    hud.classList.add("hidden");
    playerAssist.classList.add("hidden");
    showOnlyScreen(startScreen);
    game.returnToMenu();
  });

  nextLevelBtn.addEventListener("click", () => {
    showOnlyScreen(null);
    hud.classList.remove("hidden");
    playerAssist.classList.remove("hidden");
    if (nextLevelBtn.dataset.final === "1") {
      game.start();
    } else {
      game.startNextLevel();
    }
  });

  levelMenuBtn.addEventListener("click", () => {
    hud.classList.add("hidden");
    playerAssist.classList.add("hidden");
    showOnlyScreen(startScreen);
    game.returnToMenu();
  });

  gameoverMenuBtn.addEventListener("click", () => {
    hud.classList.add("hidden");
    playerAssist.classList.add("hidden");
    showOnlyScreen(startScreen);
    game.returnToMenu();
  });

  window.addEventListener("resize", () => game.handleResize());
  setupControls();

  const params = new URLSearchParams(window.location.search);
  if (params.get("autostart") === "1") {
    startGame();
  }
}

function pauseGame() {
  if (!game || game.state !== "running") return;
  game.pause();
  showOnlyScreen(pauseScreen);
}

function resumeGame() {
  if (!game || game.state !== "paused") return;
  showOnlyScreen(null);
  game.resume();
}

function startGame() {
  sound.init();
  showOnlyScreen(null);
  hud.classList.remove("hidden");
  playerAssist.classList.remove("hidden");
  game.start();
}

function setupControls() {
  const keyMap = {
    ArrowUp: "up",
    KeyW: "up",
    ArrowDown: "down",
    KeyS: "down",
    ArrowLeft: "left",
    KeyA: "left",
    ArrowRight: "right",
    KeyD: "right",
  };

  window.addEventListener("keydown", (e) => {
    if (e.code === "Escape" || e.code === "KeyP") {
      if (game && game.state === "running") {
        pauseGame();
        return;
      }
      if (game && game.state === "paused") {
        resumeGame();
        return;
      }
    }
    const action = keyMap[e.code];
    if (action && game) {
      if (e.code.startsWith("Arrow")) e.preventDefault();
      game.input[action] = true;
    }
  });

  window.addEventListener("keyup", (e) => {
    const action = keyMap[e.code];
    if (action && game) {
      game.input[action] = false;
    }
  });

  window.addEventListener("blur", () => {
    if (game) game.clearInputs();
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden && game) {
      game.clearInputs();
      if (game.state === "running") pauseGame();
    }
  });

  const setPointer = (e) => {
    if (!game) return;
    const rect = canvas.getBoundingClientRect();
    game.input.pointerActive = true;
    game.input.pointerX = e.clientX - rect.left;
    game.input.pointerY = e.clientY - rect.top;
  };

  canvas.addEventListener("pointerdown", setPointer);
  canvas.addEventListener("pointermove", (e) => {
    if (game && game.input.pointerActive) setPointer(e);
  });
  window.addEventListener("pointerup", () => {
    if (game) game.input.pointerActive = false;
  });
  window.addEventListener("pointercancel", () => {
    if (game) game.input.pointerActive = false;
  });
}

init();
