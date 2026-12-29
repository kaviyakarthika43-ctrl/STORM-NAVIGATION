/**
 * StormNavigationGame
 * Core 2D HTML5 Canvas game engine: responsive DPR-aware canvas,
 * delta-time game loop, ship physics, storm hazards, and particles.
 */
export class StormNavigationGame {
  constructor(canvas, sprites, uiCallbacks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.sprites = sprites;
    this.ui = uiCallbacks;
    this.sound = uiCallbacks.sound || null;
    this.footstepTimer = 0;

    this.width = 0;
    this.height = 0;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.state = "idle"; // idle | running | gameover
    this.rafId = null;
    this.lastTime = 0;

    this.settings = {
      stormIntensity: "normal",
      showRain: true,
      showLightning: true,
    };

    this.input = {
      up: false,
      down: false,
      left: false,
      right: false,
      pointerActive: false,
      pointerX: 0,
      pointerY: 0,
    };

    this.resetState();
    this.handleResize();
  }

  resetState() {
    this.score = 0;
    this.distance = 0;
    this.hull = 100;
    this.level = 1;
    this.elapsedTime = 0;
    this.shelterTimer = 0;
    this.shelterCountdown = 35;
    this.levelBannerTimer = 4.5;
    this.enteredClosedRoute = false;
    this.checkpoint = {
      x: (this.width || 800) * 0.5,
      y: (this.height || 600) * 0.52,
      radius: 26,
      collected: false,
    };
    this.weatherState = "calm"; // calm | rain | wind
    this.weatherTimer = 10;
    this.weatherWarning = null; // { nextState, timer }
    this.blockedLanes = []; // indices of blocked lanes (0, 1, 2)
    this.shelterZone = {
      x: (this.width || 800) * 0.5,
      y: (this.height || 600) * 0.35,
      radius: 56,
    };
    this.shelterZones = [this.shelterZone];
    this.inShelterZone = false;
    this.windAngle = Math.PI * 0.25;
    this.windSpeed = 7;
    this.stormTime = 0;
    this.lightningAlpha = 0;
    this.nextLightning = 4;

    this.ship = {
      x: this.width * 0.5 || 400,
      y: this.height * 0.72 || 450,
      vx: 0,
      vy: 0,
      angle: 0,
      angularVel: 0,
      radius: 16,
      invulnTimer: 0,
    };

    this.hazards = [];
    this.stageElements = [];
    this.slipperyZones = [];
    this.beacons = [
      {
        x: (this.width || 800) * 0.5,
        y: (this.height || 600) * 0.28,
        radius: 20,
        speed: 65,
        pulse: 0,
        isHarborShelter: true,
      },
    ];
    this.particles = [];
    this.rain = this.createRain(110);
    this.spawnTimer = 1.8;
    this.beaconTimer = 3.2;
  }

  createRain(count) {
    const drops = [];
    for (let i = 0; i < count; i++) {
      drops.push({
        x: Math.random() * (this.width || 800),
        y: Math.random() * (this.height || 600),
        len: 12 + Math.random() * 14,
        speed: 420 + Math.random() * 260,
      });
    }
    return drops;
  }

  handleResize() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    this.width = Math.max(1, rect.width);
    this.height = Math.max(1, rect.height);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    if (!this.rain || this.rain.length === 0) {
      this.rain = this.createRain(110);
    }

    if (this.state === "idle") {
      this.ship.x = this.width * 0.5;
      this.ship.y = this.height * 0.72;
    } else {
      const pad = 24;
      this.ship.x = Math.max(pad, Math.min(this.width - pad, this.ship.x));
      this.ship.y = Math.max(pad + 40, Math.min(this.height - pad, this.ship.y));
    }
  }

  clearInputs() {
    this.input.up = false;
    this.input.down = false;
    this.input.left = false;
    this.input.right = false;
    this.input.pointerActive = false;
  }

  pause() {
    if (this.state !== "running") return;
    this.state = "paused";
    this.clearInputs();
    this.stop();
    if (this.sound) this.sound.updateAmbience(this.weatherState, false);
  }

  resume() {
    if (this.state !== "paused") return;
    this.state = "running";
    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame((t) => this.loop(t));
  }

  setSettings(newSettings) {
    this.settings = { ...this.settings, ...newSettings };
  }

  startMenuBackground() {
    this.state = "idle";
    this.lastTime = performance.now();
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
    }
    this.rafId = requestAnimationFrame((t) => this.loop(t));
  }

  returnToMenu() {
    this.resetState();
    this.startMenuBackground();
  }

  getWeatherLabel() {
    if (this.weatherState === "wind") return "Strong Wind";
    if (this.weatherState === "rain") return "Rain";
    return "Calm";
  }

  advanceWeather(dt) {
    if (this.weatherWarning) {
      this.weatherWarning.timer -= dt;
      if (this.weatherWarning.timer <= 0) {
        this.weatherState = this.weatherWarning.nextState;
        this.blockedLanes = this.weatherWarning.pendingBlockedLanes || [];
        this.weatherWarning = null;
        this.weatherTimer =
          this.level >= 4 ? 5.5 + Math.random() * 2.5 : 11 + Math.random() * 5;
        this.syncStageElementsForWeather();
        if (this.weatherState === "wind") {
          this.windAngle = (Math.random() < 0.5 ? 0 : Math.PI) + (Math.random() - 0.5) * 0.6;
        }
      }
      return;
    }

    this.weatherTimer -= dt;
    if (this.weatherTimer <= 0) {
      const states = ["calm", "rain", "wind"];
      const others = states.filter((s) => s !== this.weatherState);
      const nextState = others[Math.floor(Math.random() * others.length)];
      const pendingBlockedLanes = this.computeBlockedLanes(nextState);
      const warningDuration = this.level >= 4 ? 2.2 : 3.0;
      this.weatherWarning = { nextState, pendingBlockedLanes, timer: warningDuration };
      if (this.sound) this.sound.playWarning();
    }
  }

  computeBlockedLanes(state) {
    const lanes = [0, 1, 2];
    if (state === "calm") return [];
    const safeLane = lanes[Math.floor(Math.random() * lanes.length)];
    const otherLanes = lanes.filter((l) => l !== safeLane);
    if (state === "rain") {
      return [otherLanes[Math.floor(Math.random() * otherLanes.length)]];
    }
    return otherLanes;
  }

  updateRoutesForWeather() {
    const lanes = [0, 1, 2];
    if (this.weatherState === "calm") {
      this.blockedLanes = [];
      this.syncStageElementsForWeather();
      return;
    }
    // Always keep at least one safe lane open
    const safeLane = lanes[Math.floor(Math.random() * lanes.length)];
    const otherLanes = lanes.filter((l) => l !== safeLane);
    if (this.weatherState === "rain") {
      this.blockedLanes = [otherLanes[Math.floor(Math.random() * otherLanes.length)]];
    } else {
      // Strong wind blocks 2 lanes, leaving 1 guaranteed safe route
      this.blockedLanes = otherLanes;
    }
    this.syncStageElementsForWeather();
  }

  syncStageElementsForWeather() {
    this.stageElements = [];
    this.slipperyZones = [];
    const laneW = this.width / 3;

    // Harbor gates across blocked lanes
    for (const lane of this.blockedLanes) {
      this.stageElements.push({
        kind: "gate",
        x: lane * laneW + 14,
        y: this.height * 0.48,
        w: laneW - 28,
        h: 16,
        vx: 0,
        vy: 0,
        isOpen: false,
      });
    }

    // Drifting fallen debris / barriers in rain or strong wind
    if (this.weatherState !== "calm") {
      const count = this.weatherState === "wind" ? 2 : 1;
      for (let i = 0; i < count; i++) {
        const lane = this.blockedLanes[i % this.blockedLanes.length] ?? 0;
        this.stageElements.push({
          kind: "barrier",
          x: lane * laneW + 24,
          y: -30 - i * 140,
          w: Math.max(48, laneW * 0.55),
          h: 18,
          vx: (Math.random() - 0.5) * 28,
          vy: 95 + (this.weatherState === "wind" ? 45 : 0),
          isOpen: false,
        });
      }

      // Slippery rapid/slick sections in open or transition lanes
      const safeLanes = this.getSafeLanes();
      const slipLane = safeLanes[0] ?? 1;
      this.slipperyZones.push({
        x: slipLane * laneW + laneW * 0.5,
        y: this.height * 0.56,
        radius: 44,
      });
    }
  }

  circleIntersectsRect(cx, cy, cr, rx, ry, rw, rh) {
    const closestX = Math.max(rx, Math.min(cx, rx + rw));
    const closestY = Math.max(ry, Math.min(cy, ry + rh));
    const dx = cx - closestX;
    const dy = cy - closestY;
    return dx * dx + dy * dy <= cr * cr;
  }

  getSafeLanes() {
    return [0, 1, 2].filter((l) => !this.blockedLanes.includes(l));
  }
  isInsideDesignatedShelter() {
    const zones = this.shelterZones && this.shelterZones.length ? this.shelterZones : [this.shelterZone];
    return zones.some((sz) => {
      if (!sz || !sz.isDesignated) return false;
      return Math.hypot(this.ship.x - sz.x, this.ship.y - sz.y) <= sz.radius;
    });
  }

  isInsideShelterZone() {
    const zones = this.shelterZones && this.shelterZones.length ? this.shelterZones : [this.shelterZone];
    return zones.some((sz) => {
      if (!sz) return false;
      return Math.hypot(this.ship.x - sz.x, this.ship.y - sz.y) <= sz.radius;
    });
  }

  getShelterStatus() {
    if (this.inShelterZone || this.shelterTimer > 0) return "Sheltered";
    const nearBeacon = this.beacons.some(
      (b) => Math.hypot(this.ship.x - b.x, this.ship.y - b.y) < 110
    );
    return nearBeacon ? "Beacon Near" : "Exposed";
  }

  emitHudUpdate() {
    this.ui.onHudUpdate({
      level: this.level,
      score: Math.floor(this.score),
      elapsedTime: this.elapsedTime,
      weather: this.getWeatherLabel(),
      shelter: this.getShelterStatus(),
      hull: Math.max(0, Math.round(this.hull)),
      assistance: this.getPlayerAssistance(),
    });
  }

  getPlayerAssistance() {
    const levelGuides = {
      1: {
        title: "Reach the safe harbor",
        message: "Training voyage: steer into the green harbor ring. Use W/Up to accelerate and A/D or ←/→ to turn.",
      },
      2: {
        title: "Find North Harbor",
        message: "The west cove and east inlet are rest stops. Finish at the marked NORTH HARBOR target.",
      },
      3: {
        title: "Navigate the mountain pass",
        message: "Thread between the gorge walls and bridges, then reach the marked INLAND REFUGE.",
      },
      4: {
        title: "Reach the research station",
        message: "Avoid the station wings and storm gates. Sail into the marked CENTRAL SHELTER to finish.",
      },
    };
    const guide = levelGuides[Math.min(4, Math.max(1, this.level))];
    const target = this.level === 1
      ? this.shelterZone
      : this.shelterZones.find((zone) => zone && zone.isDesignated) || this.shelterZone;
    const dx = target.x - this.ship.x;
    const dy = target.y - this.ship.y;
    const targetBearing = Math.atan2(dx, -dy);
    let angleDifference = targetBearing - this.ship.angle;
    while (angleDifference > Math.PI) angleDifference -= Math.PI * 2;
    while (angleDifference < -Math.PI) angleDifference += Math.PI * 2;

    let heading = "Hold your course";
    if (Math.abs(angleDifference) > 0.2) {
      heading = angleDifference > 0 ? "Turn right (D / →)" : "Turn left (A / ←)";
    }

    let message = guide.message;
    if (this.hull <= 35) {
      message = "Hull critical: avoid every hazard. Collect a green supply beacon to repair 10% hull.";
    } else if (this.shelterCountdown <= 12 && !this.inShelterZone) {
      message = "Time is running out! Follow the target direction now; a blue checkpoint adds 5 seconds.";
    } else if (this.weatherWarning) {
      message = `Storm shifting: avoid lanes marked CLOSED and follow the green SAFE ROUTE.`;
    } else if (this.hazards.some((hazard) =>
      Math.hypot(this.ship.x - hazard.x, this.ship.y - hazard.y) < 115
    )) {
      message = "Hazard nearby: steer clear of the reef or whirlpool, then continue toward the target.";
    }

    const direction = this.inShelterZone && this.level > 1
      ? "Rest stop reached — continue to the marked target shelter."
      : `${heading}. On touch, drag toward the target.`;
    return { level: this.level, title: guide.title, message, direction };
  }

  startNextLevel() {
    this.level += 1;
    this.score += 250;
    this.hazards = [];
    this.stageElements = [];
    this.slipperyZones = [];
    this.beacons = [];
    this.particles = [];
    this.blockedLanes = [];
    this.inShelterZone = false;
    this.shelterTimer = 0;
    this.shelterCountdown = 45;
    this.levelBannerTimer = 4.5;
    this.enteredClosedRoute = false;
    this.checkpoint = {
      x: this.width * 0.5,
      y: this.height * 0.52,
      radius: 26,
      collected: false,
    };
    if (this.level === 2) {
      this.shelterZones = [
        { x: this.width * 0.22, y: this.height * 0.25, radius: 46, label: "WEST COVE" },
        { x: this.width * 0.78, y: this.height * 0.32, radius: 46, label: "EAST INLET" },
        { x: this.width * 0.5, y: this.height * 0.16, radius: 48, label: "NORTH HARBOR (TARGET)", isDesignated: true },
      ];
    } else if (this.level === 3) {
      this.shelterCountdown = 50;
      this.shelterZones = [
        { x: this.width * 0.28, y: this.height * 0.42, radius: 44, label: "RIVER OUTPOST" },
        { x: this.width * 0.5, y: this.height * 0.14, radius: 48, label: "INLAND REFUGE (TARGET)", isDesignated: true },
      ];
    } else if (this.level >= 4) {
      this.shelterCountdown = 55;
      this.shelterZones = [
        { x: this.width * 0.5, y: this.height * 0.24, radius: 52, label: "CENTRAL SHELTER (TARGET)", isDesignated: true },
      ];
    } else {
      this.shelterZones = [this.shelterZone];
    }
    this.ship.x = this.width * 0.5;
    this.ship.y = this.height * 0.72;
    this.ship.vx = 0;
    this.ship.vy = 0;
    this.ship.angle = 0;
    this.ship.angularVel = 0;
    this.state = "running";
    this.lastTime = performance.now();
    this.emitHudUpdate();
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
    }
    this.rafId = requestAnimationFrame((t) => this.loop(t));
  }

  completeLevel() {
    this.state = "level_complete";
    this.clearInputs();
    this.stop();
    if (this.sound) this.sound.updateAmbience(this.weatherState, false);
    if (!this.enteredClosedRoute) {
      this.score += 300;
    }
    this.score += Math.round(this.shelterCountdown * 10);
    if (this.ui.onLevelComplete) {
      this.ui.onLevelComplete({
        level: this.level,
        score: Math.floor(this.score),
        elapsedTime: this.elapsedTime,
        hull: Math.max(0, Math.round(this.hull)),
      });
    }
  }

  start() {
    this.resetState();
    this.state = "running";
    this.lastTime = performance.now();
    this.emitHudUpdate();

    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
    }
    this.rafId = requestAnimationFrame((t) => this.loop(t));
  }

  stop() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  loop(timestamp) {
    const rawDt = (timestamp - this.lastTime) / 1000;
    this.lastTime = timestamp;
    const dt = Math.max(0, Math.min(rawDt, 0.05));

    if (this.state === "running") {
      this.update(dt);
    } else if (this.state === "idle") {
      this.updateAmbientStorm(dt);
    }
    this.render();

    if (this.state === "running" || this.state === "idle") {
      this.rafId = requestAnimationFrame((t) => this.loop(t));
    }
  }

  updateAmbientStorm(dt) {
    this.stormTime += dt;
    const intensityMult =
      this.settings.stormIntensity === "extreme"
        ? 1.5
        : this.settings.stormIntensity === "low"
          ? 0.6
          : 1;

    this.windAngle += Math.sin(this.stormTime * 0.35) * 0.25 * dt;
    this.windSpeed = (14 + Math.sin(this.stormTime * 0.2) * 6) * intensityMult;

    if (this.settings.showLightning) {
      this.nextLightning -= dt * intensityMult;
      if (this.nextLightning <= 0) {
        this.lightningAlpha = 0.55;
        this.nextLightning = 3.5 + Math.random() * 6;
      }
    } else {
      this.lightningAlpha = 0;
    }

    if (this.lightningAlpha > 0) {
      this.lightningAlpha = Math.max(0, this.lightningAlpha - dt * 2.2);
    }

    if (this.settings.showRain) {
      this.updateRain(dt);
    }
  }

  update(dt) {
    this.stormTime += dt;
    this.elapsedTime += dt;
    if (this.levelBannerTimer > 0) {
      this.levelBannerTimer = Math.max(0, this.levelBannerTimer - dt);
    }
    if (this.shelterTimer > 0) {
      this.shelterTimer = Math.max(0, this.shelterTimer - dt);
    }

    // Dynamic weather state machine & wind shifts
    this.advanceWeather(dt);
    const intensityMult =
      this.settings.stormIntensity === "extreme"
        ? 1.35
        : this.settings.stormIntensity === "low"
          ? 0.65
          : 1;
    const targetWind =
      (this.weatherState === "wind" ? 32 : this.weatherState === "rain" ? 16 : 6) * intensityMult;
    this.windSpeed += (targetWind - this.windSpeed) * Math.min(1, dt * 1.5);
    this.windAngle += Math.sin(this.stormTime * 0.35) * 0.15 * dt;

    // Lightning flashes (only in rain or strong wind)
    if (this.settings.showLightning && this.weatherState !== "calm") {
      this.nextLightning -= dt * (this.weatherState === "wind" ? 1.5 : 0.8);
      if (this.nextLightning <= 0) {
        this.lightningAlpha = 0.65;
        this.nextLightning = 4 + Math.random() * 7;
        if (this.sound) this.sound.playThunder();
      }
    } else {
      this.lightningAlpha = 0;
    }
    if (this.lightningAlpha > 0) {
      this.lightningAlpha = Math.max(0, this.lightningAlpha - dt * 2.2);
    }

    this.updateShip(dt);
    if (this.sound) {
      this.sound.updateAmbience(this.weatherState, true);
      if (Math.hypot(this.ship.vx, this.ship.vy) > 55) {
        this.footstepTimer -= dt;
        if (this.footstepTimer <= 0) {
          this.sound.playFootstep();
          this.footstepTimer = 0.35;
        }
      }
    }
    // Track safe-path decision challenge
    if (this.blockedLanes.length > 0) {
      const laneW = this.width / 3;
      const shipLane = Math.min(2, Math.max(0, Math.floor(this.ship.x / laneW)));
      if (this.blockedLanes.includes(shipLane)) {
        this.enteredClosedRoute = true;
      }
    }
    // Checkpoint collection
    if (this.checkpoint && !this.checkpoint.collected) {
      if (Math.hypot(this.ship.x - this.checkpoint.x, this.ship.y - this.checkpoint.y) <= this.ship.radius + this.checkpoint.radius) {
        this.checkpoint.collected = true;
        this.score += 75;
        this.shelterCountdown += 5;
        this.spawnSplash(this.checkpoint.x, this.checkpoint.y, "#38bdf8", 12);
      }
    }
    const wasInShelter = this.inShelterZone;
    this.inShelterZone = this.isInsideShelterZone();
    if (!wasInShelter && this.inShelterZone && this.sound) {
      this.sound.playShelterEntry();
    }
    if (
      (this.level === 1 && this.inShelterZone) ||
      (this.level >= 2 && this.isInsideDesignatedShelter())
    ) {
      this.completeLevel();
      return;
    }
    if (!this.inShelterZone) {
      this.shelterCountdown = Math.max(0, this.shelterCountdown - dt);
      if (this.shelterCountdown <= 0) {
        this.hull = 0;
        this.state = "gameover";
        this.stop();
        this.ui.onGameOver(Math.floor(this.score), this.distance.toFixed(1));
        return;
      }
    }
    this.updateSpawners(dt);
    this.updateEntities(dt);
    this.updateParticles(dt);
    this.updateRain(dt);

    // Distance, level & passive score
    const forwardSpeed = 120 + Math.max(0, -this.ship.vy * 0.4);
    this.distance += (forwardSpeed * dt) / 38;
    this.score += dt * 10;

    this.emitHudUpdate();
  }

  updateShip(dt) {
    const ship = this.ship;
    if (ship.invulnTimer > 0) {
      ship.invulnTimer = Math.max(0, ship.invulnTimer - dt);
    }

    const turnAccel = 14;
    const maxTurnRate = 3.2;
    const thrust = 360;

    if (this.input.left) ship.angularVel -= turnAccel * dt;
    if (this.input.right) ship.angularVel += turnAccel * dt;
    ship.angularVel *= Math.pow(0.08, dt);
    ship.angularVel = Math.max(-maxTurnRate, Math.min(maxTurnRate, ship.angularVel));
    ship.angle += ship.angularVel * dt;

    if (this.input.pointerActive) {
      const dx = this.input.pointerX - ship.x;
      const dy = this.input.pointerY - ship.y;
      if (Math.hypot(dx, dy) > 12) {
        const targetAngle = Math.atan2(dx, -dy);
        let diff = targetAngle - ship.angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        ship.angle += Math.max(-maxTurnRate * dt, Math.min(maxTurnRate * dt, diff * 5 * dt));
        ship.vx += Math.sin(ship.angle) * thrust * 0.85 * dt;
        ship.vy -= Math.cos(ship.angle) * thrust * 0.85 * dt;
      }
    }

    if (this.input.up) {
      ship.vx += Math.sin(ship.angle) * thrust * dt;
      ship.vy -= Math.cos(ship.angle) * thrust * dt;
    }
    if (this.input.down) {
      ship.vx -= Math.sin(ship.angle) * thrust * 0.55 * dt;
      ship.vy += Math.cos(ship.angle) * thrust * 0.55 * dt;
    }

    // Wind drift (blocked when inside Shelter Zone)
    if (!this.inShelterZone) {
      const windPush = this.windSpeed * 1.4;
      ship.vx += Math.cos(this.windAngle) * windPush * dt;
      ship.vy += Math.sin(this.windAngle) * windPush * dt;
    }

    // Water drag (reduced on slippery sections)
    const onSlippery =
      this.slipperyZones &&
      this.slipperyZones.some(
        (z) => Math.hypot(ship.x - z.x, ship.y - z.y) <= z.radius
      );
    const drag = Math.pow(onSlippery ? 0.65 : 0.22, dt);
    ship.vx *= drag;
    ship.vy *= drag;

    ship.x += ship.vx * dt;
    ship.y += ship.vy * dt;

    // Keep within viewport bounds
    const pad = 24;
    if (ship.x < pad) {
      ship.x = pad;
      ship.vx *= -0.3;
    } else if (ship.x > this.width - pad) {
      ship.x = this.width - pad;
      ship.vx *= -0.3;
    }
    if (ship.y < pad + 40) {
      ship.y = pad + 40;
      ship.vy *= -0.3;
    } else if (ship.y > this.height - pad) {
      ship.y = this.height - pad;
      ship.vy *= -0.3;
    }

    // Wake particles
    if (Math.random() < 0.6) {
      this.particles.push({
        x: ship.x - Math.sin(ship.angle) * 18,
        y: ship.y + Math.cos(ship.angle) * 18,
        vx: (Math.random() - 0.5) * 20,
        vy: 50 + Math.random() * 30,
        life: 0.55,
        maxLife: 0.55,
        size: 3 + Math.random() * 3,
        color: "rgba(186, 230, 253, 0.55)",
      });
    }
  }

  updateSpawners(dt) {
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      const isTraining = this.level === 1;
      const difficulty = isTraining ? 0.65 : Math.min(1.6, 1 + this.distance * 0.015);
      this.spawnTimer = isTraining ? 2.1 : Math.max(0.45, 1.35 / difficulty);

      const isWhirlpool = !isTraining && Math.random() < 0.3;
      const laneW = this.width / 3;
      const targetLane =
        this.blockedLanes.length > 0 && Math.random() < 0.75
          ? this.blockedLanes[Math.floor(Math.random() * this.blockedLanes.length)]
          : Math.floor(Math.random() * 3);
      const x = targetLane * laneW + 32 + Math.random() * Math.max(20, laneW - 64);

      this.hazards.push({
        type: isWhirlpool ? "whirlpool" : "reef",
        x,
        y: -40,
        radius: isWhirlpool ? 28 : 22,
        speed: (120 + Math.random() * 60) * difficulty,
        rot: Math.random() * Math.PI * 2,
      });
    }

    this.beaconTimer -= dt;
    if (this.beaconTimer <= 0) {
      this.beaconTimer = 2.6 + Math.random() * 2.2;
      const safeLanes = this.getSafeLanes();
      const lane = safeLanes[Math.floor(Math.random() * safeLanes.length)];
      const laneW = this.width / 3;
      const bx = lane * laneW + laneW * 0.5;
      this.beacons.push({
        x: bx,
        y: -30,
        radius: 16,
        speed: 145,
        pulse: 0,
      });
    }
  }

  updateEntities(dt) {
    const ship = this.ship;

    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const h = this.hazards[i];
      h.y += h.speed * dt;
      h.rot += (h.type === "whirlpool" ? 3.2 : 0.2) * dt;

      const dx = ship.x - h.x;
      const dy = ship.y - h.y;
      const dist = Math.hypot(dx, dy);

      // Whirlpool pull
      if (h.type === "whirlpool" && dist < 130 && dist > 1) {
        const pull = (1 - dist / 130) * 190 * dt;
        ship.vx += (dx / dist) * pull;
        ship.vy += (dy / dist) * pull;
      }

      if (dist < ship.radius + h.radius && ship.invulnTimer <= 0 && !this.inShelterZone) {
        this.hull -= h.type === "whirlpool" ? 22 : 28;
        ship.invulnTimer = 1.0;
        this.spawnSplash(ship.x, ship.y, "#f43f5e", 14);

        if (this.hull <= 0) {
          this.hull = 0;
          this.state = "gameover";
          this.stop();
          this.ui.onGameOver(Math.floor(this.score), this.distance.toFixed(1));
          return;
        }
      }

      if (h.y > this.height + 60) {
        this.hazards.splice(i, 1);
      }
    }

    // Update moving stage elements (gates & drifting barriers) with safe AABB collision
    for (let i = this.stageElements.length - 1; i >= 0; i--) {
      const el = this.stageElements[i];
      el.x += el.vx * dt;
      el.y += el.vy * dt;

      if (el.kind === "barrier") {
        if (el.x < 16 || el.x + el.w > this.width - 16) {
          el.vx *= -1;
        }
        if (el.y > this.height + 40) {
          this.stageElements.splice(i, 1);
          continue;
        }
      }

      if (
        !el.isOpen &&
        !this.inShelterZone &&
        this.circleIntersectsRect(ship.x, ship.y, ship.radius, el.x, el.y, el.w, el.h)
      ) {
        // Push ship safely out of the barrier/gate
        if (ship.y < el.y + el.h / 2) {
          ship.y = el.y - ship.radius - 1;
          ship.vy = Math.min(0, ship.vy);
        } else {
          ship.y = el.y + el.h + ship.radius + 1;
          ship.vy = Math.max(0, ship.vy);
        }
        if (ship.invulnTimer <= 0) {
          this.hull -= 15;
          ship.invulnTimer = 0.8;
          this.spawnSplash(ship.x, ship.y, "#f59e0b", 10);
          if (this.hull <= 0) {
            this.hull = 0;
            this.state = "gameover";
            this.stop();
            this.ui.onGameOver(Math.floor(this.score), this.distance.toFixed(1));
            return;
          }
        }
      }
    }

    for (let i = this.beacons.length - 1; i >= 0; i--) {
      const b = this.beacons[i];
      b.y += b.speed * dt;
      b.pulse += dt * 4;

      const dist = Math.hypot(ship.x - b.x, ship.y - b.y);
      if (dist < ship.radius + b.radius) {
        this.score += 100;
        this.hull = Math.min(100, this.hull + 10);
        this.shelterTimer = 3.0;
        this.spawnSplash(b.x, b.y, "#34d399", 12);
        this.beacons.splice(i, 1);
        continue;
      }

      if (b.y > this.height + 50) {
        this.beacons.splice(i, 1);
      }
    }
  }

  spawnSplash(x, y, color, count) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 40 + Math.random() * 120;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 0.45,
        maxLife: 0.45,
        size: 3 + Math.random() * 3,
        color,
      });
    }
  }

  updateParticles(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
      }
    }
  }

  updateRain(dt) {
    const windDx = Math.cos(this.windAngle) * this.windSpeed * 8;
    for (const r of this.rain) {
      r.x += windDx * dt;
      r.y += r.speed * dt;
      if (r.y > this.height) {
        r.y = -20;
        r.x = Math.random() * this.width;
      }
      if (r.x > this.width) r.x -= this.width;
      if (r.x < 0) r.x += this.width;
    }
  }

  render() {
    const ctx = this.ctx;

    // Deep ocean background
    const bg = ctx.createLinearGradient(0, 0, 0, this.height);
    bg.addColorStop(0, "#071426");
    bg.addColorStop(1, "#0b223d");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, this.width, this.height);

    // Subtle rolling wave lines
    ctx.strokeStyle = "rgba(56, 189, 248, 0.08)";
    ctx.lineWidth = 2;
    const waveOffset = (this.stormTime * 90) % 60;
    for (let y = -60 + waveOffset; y < this.height + 60; y += 60) {
      ctx.beginPath();
      for (let x = 0; x <= this.width; x += 40) {
        const wy = y + Math.sin(x * 0.02 + this.stormTime * 2.2) * 8;
        if (x === 0) ctx.moveTo(x, wy);
        else ctx.lineTo(x, wy);
      }
      ctx.stroke();
    }

    // Level 2 Coastal, Level 3 Mountain Pass, Level 4 Research Station Scenery
    if (this.state === "running" && this.level === 2) {
      this.renderCoastalScenery(ctx);
    } else if (this.state === "running" && this.level === 3) {
      this.renderMountainPassScenery(ctx);
    } else if (this.state === "running" && this.level >= 4) {
      this.renderResearchStationScenery(ctx);
    }

    // Pre-closure lane warning highlight (predictable & fair)
    if (this.state === "running" && this.weatherWarning && this.weatherWarning.pendingBlockedLanes.length > 0) {
      const laneW = this.width / 3;
      const pulse = 0.12 + Math.sin(this.stormTime * 12) * 0.08;
      for (const lane of this.weatherWarning.pendingBlockedLanes) {
        ctx.save();
        ctx.fillStyle = `rgba(251, 191, 36, ${pulse})`;
        ctx.fillRect(lane * laneW, 0, laneW, this.height);
        ctx.fillStyle = "#fbbf24";
        ctx.font = "bold 11px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("CLOSING SOON", lane * laneW + laneW / 2, this.height - 34);
        ctx.restore();
      }
    }

    // Safe and blocked route lanes
    if (this.state === "running" && this.blockedLanes.length > 0) {
      const laneW = this.width / 3;
      for (let lane = 0; lane < 3; lane++) {
        const lx = lane * laneW;
        const isBlocked = this.blockedLanes.includes(lane);
        ctx.save();
        ctx.fillStyle = isBlocked
          ? "rgba(244, 63, 94, 0.09)"
          : "rgba(52, 211, 153, 0.06)";
        ctx.fillRect(lx, 0, laneW, this.height);

        ctx.strokeStyle = isBlocked
          ? "rgba(244, 63, 94, 0.35)"
          : "rgba(52, 211, 153, 0.3)";
        ctx.setLineDash([8, 8]);
        ctx.lineWidth = 1.5;
        if (lane > 0) {
          ctx.beginPath();
          ctx.moveTo(lx, 0);
          ctx.lineTo(lx, this.height);
          ctx.stroke();
        }
        ctx.setLineDash([]);

        ctx.fillStyle = isBlocked ? "#fb7185" : "#34d399";
        ctx.font = "bold 11px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(isBlocked ? "BLOCKED" : "SAFE ROUTE", lx + laneW / 2, this.height - 16);
        // Route signpost at top of lane
        ctx.fillStyle = "rgba(8, 20, 38, 0.8)";
        ctx.fillRect(lx + laneW / 2 - 42, 64, 84, 22);
        ctx.strokeStyle = isBlocked ? "#fb7185" : "#34d399";
        ctx.lineWidth = 1.2;
        ctx.strokeRect(lx + laneW / 2 - 42, 64, 84, 22);
        ctx.fillStyle = isBlocked ? "#fb7185" : "#34d399";
        ctx.fillText(isBlocked ? "✕ CLOSED" : "▲ OPEN", lx + laneW / 2, 79);
        ctx.restore();
      }
    }

    // Checkpoint buoy
    if (this.state === "running" && this.checkpoint && !this.checkpoint.collected) {
      const cp = this.checkpoint;
      ctx.save();
      ctx.translate(cp.x, cp.y);
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, cp.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#bae6fd";
      ctx.font = "bold 10px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("CHECKPOINT (+5s)", 0, -cp.radius - 6);
      ctx.restore();
    }

    // Shelter Zones (protects player during dangerous weather)
    const zones = this.shelterZones && this.shelterZones.length ? this.shelterZones : [this.shelterZone];
    if (this.state === "running") {
      for (const sz of zones) {
        if (!sz) continue;
        const shipInThis = Math.hypot(this.ship.x - sz.x, this.ship.y - sz.y) <= sz.radius;
        ctx.save();
        ctx.translate(sz.x, sz.y);
        ctx.fillStyle = shipInThis
          ? "rgba(52, 211, 153, 0.22)"
          : "rgba(52, 211, 153, 0.1)";
        ctx.beginPath();
        ctx.arc(0, 0, sz.radius, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = shipInThis ? "#34d399" : "rgba(52, 211, 153, 0.55)";
        ctx.lineWidth = shipInThis ? 3 : 2;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.arc(0, 0, sz.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = "#d1fae5";
        ctx.font = "bold 11px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(
          shipInThis ? "SAFE — PROTECTED" : sz.label || "SHELTER ZONE",
          0,
          -sz.radius - 8
        );
        ctx.restore();
      }
    }

    // Beacons (Shelter)
    for (const b of this.beacons) {
      ctx.save();
      ctx.translate(b.x, b.y);
      const scale = 1 + Math.sin(b.pulse) * 0.1;
      ctx.scale(scale, scale);
      ctx.drawImage(this.sprites.beacon, -24, -24);
      if (b.isHarborShelter) {
        ctx.strokeStyle = "rgba(52, 211, 153, 0.55)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 30, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = "#d1fae5";
        ctx.font = "bold 11px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("SHELTER", 0, -34);
      }
      ctx.restore();
    }

    // Slippery sections
    if (this.state === "running" && this.slipperyZones) {
      for (const z of this.slipperyZones) {
        ctx.save();
        ctx.translate(z.x, z.y);
        ctx.fillStyle = "rgba(56, 189, 248, 0.16)";
        ctx.beginPath();
        ctx.arc(0, 0, z.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(125, 211, 252, 0.55)";
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = "#bae6fd";
        ctx.font = "bold 10px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("SLIPPERY", 0, 4);
        ctx.restore();
      }
    }

    // Moving stage elements (gates & drifting barriers)
    if (this.state === "running") {
      for (const el of this.stageElements) {
        ctx.save();
        if (el.kind === "gate") {
          ctx.fillStyle = "rgba(244, 63, 94, 0.35)";
          ctx.strokeStyle = "#fb7185";
          ctx.lineWidth = 2;
          ctx.fillRect(el.x, el.y, el.w, el.h);
          ctx.strokeRect(el.x, el.y, el.w, el.h);
          ctx.fillStyle = "#ffe4e6";
          ctx.font = "bold 10px Segoe UI, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText("STORM GATE CLOSED", el.x + el.w / 2, el.y + 12);
        } else {
          ctx.fillStyle = "#78350f";
          ctx.strokeStyle = "#f59e0b";
          ctx.lineWidth = 2;
          ctx.fillRect(el.x, el.y, el.w, el.h);
          ctx.strokeRect(el.x, el.y, el.w, el.h);
        }
        ctx.restore();
      }
    }

    // Hazards
    for (const h of this.hazards) {
      ctx.save();
      ctx.translate(h.x, h.y);
      ctx.rotate(h.rot);
      if (h.type === "whirlpool") {
        this.drawWhirlpool(ctx, h.radius);
      } else {
        ctx.drawImage(this.sprites.reef, -32, -32);
      }
      ctx.restore();
    }

    // Particles
    for (const p of this.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Player ship with movement animations
    this.renderShip(ctx);

    // Rain (active in rain & strong wind states)
    if (this.settings.showRain && this.weatherState !== "calm") {
      ctx.strokeStyle =
        this.weatherState === "wind"
          ? "rgba(186, 230, 253, 0.38)"
          : "rgba(186, 230, 253, 0.24)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      const wx = Math.cos(this.windAngle) * (this.weatherState === "wind" ? 12 : 5);
      for (const r of this.rain) {
        ctx.moveTo(r.x, r.y);
        ctx.lineTo(r.x + wx, r.y + r.len);
      }
      ctx.stroke();
    }

    // Lightning flash
    if (this.lightningAlpha > 0) {
      ctx.fillStyle = `rgba(224, 242, 254, ${this.lightningAlpha})`;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    // Level 1 & Level 2 training/intro banner
    if (this.state === "running" && this.levelBannerTimer > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, this.levelBannerTimer);
      ctx.fillStyle = "rgba(8, 20, 38, 0.78)";
      const bw = Math.min(460, this.width - 32);
      const bx = (this.width - bw) / 2;
      const by = this.height * 0.16;
      ctx.fillRect(bx, by, bw, 56);
      ctx.strokeStyle = this.level === 2 ? "rgba(56, 189, 248, 0.6)" : "rgba(52, 211, 153, 0.6)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(bx, by, bw, 56);
      ctx.fillStyle = this.level === 2 ? "#38bdf8" : "#34d399";
      ctx.font = "bold 13px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(
        this.level >= 4
          ? "LEVEL 4 : STORM RESEARCH STATION"
          : this.level === 3
            ? "LEVEL 3 : MOUNTAIN PASS"
            : this.level === 2
              ? "LEVEL 2 : WINDY COAST"
              : "LEVEL 1 : SAFE HARBOR",
        this.width / 2,
        by + 22
      );
      ctx.fillStyle = "#e6f1ff";
      ctx.font = "12px Segoe UI, sans-serif";
      ctx.fillText(
        this.level >= 4
          ? "Cross the outdoor approach and reach the Protected Central Shelter."
          : this.level === 3
            ? "Leave the coast behind. Navigate the winding gorge to INLAND REFUGE."
            : this.level === 2
              ? "Navigate the changing coast and reach NORTH HARBOR (TARGET)."
              : "Steer to the glowing SHELTER beacon and avoid reefs.",
        this.width / 2,
        by + 41
      );
      ctx.restore();
    }

    // Pre-change weather warning banner
    if (this.state === "running" && this.weatherWarning) {
      const nextLabel =
        this.weatherWarning.nextState === "wind"
          ? "STRONG WIND"
          : this.weatherWarning.nextState === "rain"
            ? "HEAVY RAIN"
            : "CALM SEAS";
      const pulse = 0.65 + Math.sin(this.stormTime * 10) * 0.35;
      ctx.save();
      ctx.globalAlpha = pulse;
      const bw = Math.min(360, this.width - 32);
      const bx = (this.width - bw) / 2;
      const by = 76;
      ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
      ctx.fillRect(bx, by, bw, 36);
      ctx.strokeStyle = "#fbbf24";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(bx, by, bw, 36);
      ctx.fillStyle = "#fbbf24";
      ctx.font = "bold 12px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(
        `WEATHER SHIFT: ${nextLabel} IN ${this.weatherWarning.timer.toFixed(1)}s`,
        this.width / 2,
        by + 22
      );
      ctx.restore();
    }

    // Shelter countdown objective feedback (bottom-right)
    if (this.state === "running") {
      ctx.save();
      const urgent = this.shelterCountdown <= 8 && !this.inShelterZone;
      const warn = this.shelterCountdown <= 15 && !this.inShelterZone;
      const boxW = 210;
      const boxH = 34;
      const bx = this.width - boxW - 16;
      const by = this.height - boxH - 16;

      ctx.fillStyle = "rgba(8, 20, 38, 0.82)";
      ctx.fillRect(bx, by, boxW, boxH);
      ctx.strokeStyle = this.inShelterZone
        ? "#34d399"
        : urgent
          ? "#f43f5e"
          : warn
            ? "#fbbf24"
            : "rgba(110, 185, 255, 0.35)";
      ctx.lineWidth = urgent ? 2 : 1.5;
      ctx.strokeRect(bx, by, boxW, boxH);

      ctx.fillStyle = this.inShelterZone
        ? "#34d399"
        : urgent
          ? "#fb7185"
          : warn
            ? "#fbbf24"
            : "#e6f1ff";
      ctx.font = "bold 12px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      const label = this.inShelterZone
        ? "SHELTERED — SAFE"
        : `REACH SHELTER: ${this.shelterCountdown.toFixed(1)}s`;
      ctx.fillText(label, bx + boxW / 2, by + 21);
      ctx.restore();
    }

    // Wind direction indicator (bottom-left)
    if (this.state === "running") {
      ctx.save();
      ctx.translate(36, this.height - 36);
      ctx.fillStyle = "rgba(8, 20, 38, 0.72)";
      ctx.beginPath();
      ctx.arc(0, 0, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(110, 185, 255, 0.35)";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.rotate(this.windAngle);
      ctx.strokeStyle = this.weatherState === "wind" ? "#fbbf24" : "#38bdf8";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-10, 0);
      ctx.lineTo(10, 0);
      ctx.lineTo(4, -5);
      ctx.moveTo(10, 0);
      ctx.lineTo(4, 5);
      ctx.stroke();
      ctx.restore();
    }
  }

  renderShip(ctx) {
    const ship = this.ship;
    const speed = Math.hypot(ship.vx, ship.vy);
    const bob = Math.sin(this.stormTime * 5) * 1.6;
    const bank = 1 - Math.min(0.14, Math.abs(ship.angularVel) * 0.04);

    ctx.save();
    ctx.translate(ship.x, ship.y + bob);
    ctx.rotate(ship.angle);
    ctx.scale(bank, 1);

    if (ship.invulnTimer > 0 && Math.floor(ship.invulnTimer * 12) % 2 === 0) {
      ctx.globalAlpha = 0.45;
    }

    // Animated stern thruster / wake foam when moving
    if (this.input.up || this.input.pointerActive || speed > 35) {
      const jetLen = 10 + Math.sin(this.stormTime * 28) * 4 + Math.min(10, speed * 0.04);
      ctx.fillStyle = "rgba(125, 211, 252, 0.55)";
      ctx.beginPath();
      ctx.moveTo(-5, 18);
      ctx.lineTo(5, 18);
      ctx.lineTo(0, 18 + jetLen);
      ctx.closePath();
      ctx.fill();
    }

    ctx.drawImage(this.sprites.ship, -32, -32);

    // Animated fluttering pennant on the mast
    const flutter = Math.sin(this.stormTime * 14 + speed * 0.05) * 4;
    ctx.strokeStyle = "#fbbf24";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 2);
    ctx.quadraticCurveTo(6, 5 + flutter * 0.5, 11, 8 + flutter);
    ctx.stroke();

    ctx.restore();
  }

  renderResearchStationScenery(ctx) {
    ctx.save();
    const wingW = Math.min(110, this.width * 0.22);
    const wingH = this.height * 0.34;
    const wingY = this.height * 0.08;

    // Left & Right Station Rooms
    const rooms = [
      { x: 16, y: wingY, label: "LAB WING A" },
      { x: this.width - wingW - 16, y: wingY, label: "RADAR BAY B" },
    ];

    for (const r of rooms) {
      ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
      ctx.strokeStyle = "#475569";
      ctx.lineWidth = 2;
      ctx.fillRect(r.x, r.y, wingW, wingH);
      ctx.strokeRect(r.x, r.y, wingW, wingH);

      ctx.fillStyle = "#94a3b8";
      ctx.font = "bold 10px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(r.label, r.x + wingW / 2, r.y + wingH / 2);

      // Pulsing emergency lights on station corners
      const pulse = 0.4 + Math.abs(Math.sin(this.stormTime * 6)) * 0.6;
      ctx.fillStyle = `rgba(244, 63, 94, ${pulse})`;
      ctx.beginPath();
      ctx.arc(r.x + 8, r.y + wingH - 8, 5, 0, Math.PI * 2);
      ctx.arc(r.x + wingW - 8, r.y + wingH - 8, 5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  renderMountainPassScenery(ctx) {
    ctx.save();
    // Winding mountain gorge walls
    ctx.fillStyle = "#1c1917";
    ctx.strokeStyle = "#57534e";
    ctx.lineWidth = 2;

    // Left mountain ridge
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(44, 0);
    ctx.lineTo(68, this.height * 0.28);
    ctx.lineTo(32, this.height * 0.58);
    ctx.lineTo(62, this.height * 0.85);
    ctx.lineTo(36, this.height);
    ctx.lineTo(0, this.height);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Right mountain ridge
    ctx.beginPath();
    ctx.moveTo(this.width, 0);
    ctx.lineTo(this.width - 44, 0);
    ctx.lineTo(this.width - 30, this.height * 0.32);
    ctx.lineTo(this.width - 66, this.height * 0.62);
    ctx.lineTo(this.width - 34, this.height * 0.88);
    ctx.lineTo(this.width - 48, this.height);
    ctx.lineTo(this.width, this.height);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Stone/timber bridges spanning the pass
    const bridgeYs = [this.height * 0.32, this.height * 0.68];
    for (const by of bridgeYs) {
      ctx.fillStyle = "rgba(120, 53, 15, 0.55)";
      ctx.fillRect(36, by, this.width - 72, 14);
      ctx.strokeStyle = "rgba(217, 119, 6, 0.5)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(36, by, this.width - 72, 14);
    }
    ctx.restore();
  }

  renderCoastalScenery(ctx) {
    ctx.save();
    // Left & right rocky coastal cliffs
    ctx.fillStyle = "#1e293b";
    ctx.strokeStyle = "#475569";
    ctx.lineWidth = 2;

    // Left headland
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(26, 0);
    ctx.lineTo(18, this.height * 0.35);
    ctx.lineTo(30, this.height * 0.7);
    ctx.lineTo(16, this.height);
    ctx.lineTo(0, this.height);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Right headland
    ctx.beginPath();
    ctx.moveTo(this.width, 0);
    ctx.lineTo(this.width - 26, 0);
    ctx.lineTo(this.width - 16, this.height * 0.4);
    ctx.lineTo(this.width - 28, this.height * 0.75);
    ctx.lineTo(this.width - 14, this.height);
    ctx.lineTo(this.width, this.height);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Coastal lighthouse beacon on left cliff
    const pulse = 0.5 + Math.sin(this.stormTime * 4) * 0.5;
    ctx.fillStyle = `rgba(251, 191, 36, ${0.4 + pulse * 0.5})`;
    ctx.beginPath();
    ctx.arc(16, this.height * 0.35, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawWhirlpool(ctx, radius) {
    ctx.strokeStyle = "rgba(125, 211, 252, 0.55)";
    ctx.lineWidth = 2;
    for (let r = radius; r >= 6; r -= 7) {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 1.45);
      ctx.stroke();
    }
  }
}
