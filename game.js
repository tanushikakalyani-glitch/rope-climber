(() => {
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const levelDisplay = document.getElementById("level-display");
  const scoreDisplay = document.getElementById("score-display");
  const timeDisplay = document.getElementById("time-display");
  const energyDisplay = document.getElementById("energy-display");
  const livesDisplay = document.getElementById("lives-display");

  const overlay = document.getElementById("overlay");
  const overlayTitle = document.getElementById("overlay-title");
  const overlaySubtitle = document.getElementById("overlay-subtitle");
  const startBtn = document.getElementById("start-btn");
  const hudStartBtn = document.getElementById("hud-start-btn");
  const hudPauseBtn = document.getElementById("hud-pause-btn");
  const hudRestartBtn = document.getElementById("hud-restart-btn");

  const W = canvas.width;
  const H = canvas.height;

  // Physics constants
  const GRAVITY = 1350;
  const MOVE_SPEED = 240;
  const CLIMB_SPEED = 185;
  const JUMP_FORCE = -520;
  const MAX_FALL_SPEED = 700;

  // Input state
  const keys = Object.create(null);
  let jumpPressed = false;

  // Game state
  let gameState = "menu"; // "menu" | "playing" | "levelClear" | "gameover" | "victory"
  let currentLevelIdx = 0;
  let score = 0;
  let lives = 3;
  let timeLeft = 90;
  let lastTime = 0;
  let particles = [];
  let levelGems = [];
  let hazards = [];
  let levelSwitches = [];
  let activePlatforms = [];

  const player = {
    x: 60,
    y: 500,
    w: 24,
    h: 34,
    vx: 0,
    vy: 0,
    onGround: false,
    onRope: false,
    activeRope: null,
    facing: 1,
    animTime: 0,
    coyoteTimer: 0,
    invulnTimer: 0
  };

  // Extendable grappling rope state
  const MAX_ROPE_RANGE = 280;
  const ROPE_EXTEND_SPEED = 820;
  const ROPE_RETRACT_SPEED = 210;
  const MAX_ROPE_ENERGY = 100;
  let ropeEnergy = MAX_ROPE_ENERGY;
  let ropeWarningTimer = 0;
  const grapple = {
    state: "idle", // "idle" | "extending" | "attached"
    tipX: 0,
    tipY: 0,
    dirX: 0,
    dirY: -1,
    anchorX: 0,
    anchorY: 0,
    length: 0
  };

  // 2 handcrafted single-screen levels
  const LEVELS = [
    {
      // Level 1: Guided beginner stage with 3 progressively higher ledges
      spawn: { x: 70, y: 520 },
      goal: { x: 800, y: 124, w: 34, h: 46 },
      platforms: [
        { x: 0, y: 568, w: 960, h: 32 },     // Ground
        { x: 180, y: 425, w: 230, h: 18 },   // Ledge 1
        { x: 430, y: 295, w: 230, h: 18 },   // Ledge 2
        { x: 670, y: 170, w: 220, h: 18 }    // Ledge 3 (Summit)
      ],
      ropes: [],
      gems: [
        { x: 295, y: 390 },
        { x: 545, y: 260 },
        { x: 740, y: 135 }
      ],
      spikes: []
    },
    {
      // Level 2: Challenging ledge positions, longer climbs & spike obstacles
      spawn: { x: 42, y: 520 },
      goal: { x: 860, y: 54, w: 34, h: 46 },
      platforms: [
        { x: 0, y: 568, w: 220, h: 32 },
        { x: 340, y: 568, w: 210, h: 32 },
        { x: 690, y: 568, w: 270, h: 32 },
        { x: 140, y: 410, w: 170, h: 18 },
        { x: 460, y: 390, w: 180, h: 18 },
        { x: 740, y: 310, w: 170, h: 18 },
        { x: 420, y: 215, w: 190, h: 18 },
        { x: 110, y: 195, w: 170, h: 18 },
        { x: 300, y: 95, w: 190, h: 18 },
        { x: 710, y: 100, w: 210, h: 18 }
      ],
      ropes: [
        { x: 200, y1: 410, y2: 568 },
        { x: 825, y1: 100, y2: 310 }
      ],
      gems: [
        { x: 445, y: 530 },
        { x: 225, y: 375 },
        { x: 550, y: 355 },
        { x: 825, y: 275 },
        { x: 515, y: 180 },
        { x: 195, y: 160 },
        { x: 395, y: 60 }
      ],
      spikes: [
        { x: 365, y: 554, w: 55, h: 14 },
        { x: 720, y: 554, w: 60, h: 14 },
        { x: 500, y: 376, w: 50, h: 14 },
        { x: 470, y: 201, w: 50, h: 14 },
        { x: 735, y: 86, w: 45, h: 14 }
      ],
      switches: [
        { x: 185, y: 175, w: 22, h: 20, targetPlatformIdx: 0 }
      ],
      conditionalPlatforms: [
        { x: 515, y: 98, w: 175, h: 18 }
      ]
    }
  ];

  function updateHUD() {
    levelDisplay.textContent = currentLevelIdx + 1;
    scoreDisplay.textContent = score;
    timeDisplay.textContent = `${Math.ceil(timeLeft)}s`;
    energyDisplay.textContent = `${Math.ceil(ropeEnergy)}%`;
    livesDisplay.textContent = lives;
  }

  function loadLevel(idx) {
    const lvl = LEVELS[idx];
    player.x = lvl.spawn.x;
    player.y = lvl.spawn.y;
    player.vx = 0;
    player.vy = 0;
    player.onGround = false;
    player.onRope = false;
    player.activeRope = null;
    player.invulnTimer = 0.6;
    grapple.state = "idle";
    ropeEnergy = MAX_ROPE_ENERGY;
    ropeWarningTimer = 0;
    timeLeft = 90;
    levelGems = lvl.gems.map((g) => ({ x: g.x, y: g.y, collected: false, bob: Math.random() * Math.PI * 2 }));
    hazards = lvl.spikes;
    levelSwitches = (lvl.switches || []).map((s) => ({ ...s, activated: false }));
    activePlatforms = (lvl.conditionalPlatforms || []).map((p) => ({ ...p, active: false }));
    for (const p of lvl.platforms) {
      p.visited = false;
    }
    particles = [];
    updateHUD();
  }

  function spawnParticles(x, y, color, count = 10) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 50 + Math.random() * 140;
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 40,
        life: 0.35 + Math.random() * 0.25,
        maxLife: 0.6,
        color,
        size: 2 + Math.random() * 3
      });
    }
  }

  function rectsOverlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  function hurtPlayer() {
    if (player.invulnTimer > 0) return;
    lives -= 1;
    spawnParticles(player.x + player.w / 2, player.y + player.h / 2, "#ef4444", 16);
    updateHUD();
    if (lives <= 0) {
      gameState = "gameover";
      showOverlay("Fell into a Hazard!", `Final Score: ${score}. Watch out for spikes and bottomless gaps!`, "Play Again");
    } else {
      loadLevel(currentLevelIdx);
    }
  }

  function showOverlay(title, subtitle, btnText) {
    overlayTitle.textContent = title;
    overlaySubtitle.textContent = subtitle;
    startBtn.textContent = btnText;
    overlay.classList.remove("hidden");
  }

  function hideOverlay() {
    overlay.classList.add("hidden");
  }

  function startGame() {
    score = 0;
    lives = 3;
    currentLevelIdx = 0;
    loadLevel(currentLevelIdx);
    gameState = "playing";
    hideOverlay();
  }

  startBtn.addEventListener("click", () => {
    if (gameState === "menu" || gameState === "gameover" || gameState === "victory") {
      startGame();
    } else if (gameState === "paused") {
      gameState = "playing";
      hideOverlay();
    } else if (gameState === "levelClear") {
      currentLevelIdx += 1;
      loadLevel(currentLevelIdx);
      gameState = "playing";
      hideOverlay();
    }
  });

  function togglePause() {
    if (gameState === "playing") {
      gameState = "paused";
      showOverlay("Game Paused", `Level ${currentLevelIdx + 1} • Score: ${score}`, "Resume Game");
    } else if (gameState === "paused") {
      gameState = "playing";
      hideOverlay();
    }
  }

  hudPauseBtn.addEventListener("click", togglePause);

  // On-screen touch / pointer controls
  document.querySelectorAll(".touch-btn").forEach((btn) => {
    const code = btn.dataset.key;
    const press = (e) => {
      e.preventDefault();
      btn.classList.add("active");
      if (!keys[code]) {
        if (code === "Space") jumpPressed = true;
        if (code === "KeyE" && gameState === "playing" && grapple.state === "idle") {
          const px = player.x + player.w / 2;
          const py = player.y + 8;
          launchGrapple(px + player.facing * 110, py - 220);
        }
        if (code === "KeyF" && gameState === "playing") {
          const px = player.x + player.w / 2;
          const py = player.y + player.h / 2;
          for (const sw of levelSwitches) {
            if (!sw.activated) {
              const sx = sw.x + sw.w / 2;
              const sy = sw.y + sw.h / 2;
              if (Math.hypot(px - sx, py - sy) < 52) {
                sw.activated = true;
                score += 150;
                if (activePlatforms[sw.targetPlatformIdx]) {
                  activePlatforms[sw.targetPlatformIdx].active = true;
                  const cp = activePlatforms[sw.targetPlatformIdx];
                  spawnParticles(cp.x + cp.w / 2, cp.y + cp.h / 2, "#22c55e", 16);
                }
                spawnParticles(sx, sy, "#22c55e", 12);
              }
            }
          }
        }
      }
      keys[code] = true;
    };
    const release = (e) => {
      e.preventDefault();
      btn.classList.remove("active");
      keys[code] = false;
    };
    btn.addEventListener("pointerdown", press);
    btn.addEventListener("pointerup", release);
    btn.addEventListener("pointerleave", release);
    btn.addEventListener("pointercancel", release);
  });

  hudStartBtn.addEventListener("click", () => {
    startGame();
  });

  hudRestartBtn.addEventListener("click", () => {
    if (gameState === "menu") {
      startGame();
    } else {
      score = 0;
      lives = 3;
      loadLevel(currentLevelIdx);
      gameState = "playing";
      hideOverlay();
    }
  });

  function launchGrapple(targetX, targetY) {
    if (gameState !== "playing") return;
    if (grapple.state !== "idle") {
      grapple.state = "idle";
      return;
    }
    if (currentLevelIdx === 1 && ropeEnergy <= 0) {
      ropeWarningTimer = 1.4;
      return;
    }
    if (currentLevelIdx === 1) {
      ropeEnergy = Math.max(0, ropeEnergy - 10);
    }
    const px = player.x + player.w / 2;
    const py = player.y + 8;
    let dx = targetX - px;
    let dy = targetY - py;
    const dist = Math.hypot(dx, dy);
    if (dist < 4) {
      dx = player.facing * 0.45;
      dy = -0.9;
    } else {
      dx /= dist;
      dy /= dist;
    }
    grapple.state = "extending";
    grapple.tipX = px;
    grapple.tipY = py;
    grapple.dirX = dx;
    grapple.dirY = dy;
    player.onRope = false;
    player.activeRope = null;
  }

  canvas.addEventListener("mousedown", (e) => {
    if (gameState !== "playing") return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = W / rect.width;
    const scaleY = H / rect.height;
    const mx = (e.clientX - rect.left) * scaleX;
    const my = (e.clientY - rect.top) * scaleY;
    launchGrapple(mx, my);
  });

  window.addEventListener("keydown", (e) => {
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) {
      e.preventDefault();
    }
    if (!keys[e.code]) {
      if (e.code === "Space" || e.code === "KeyW" || e.code === "ArrowUp") {
        jumpPressed = true;
      }
      if (e.code === "KeyP" || e.code === "Escape") {
        togglePause();
      }
      if (e.code === "KeyE" && gameState === "playing" && grapple.state === "idle") {
        const px = player.x + player.w / 2;
        const py = player.y + 8;
        launchGrapple(px + player.facing * 110, py - 220);
      }
      if (e.code === "KeyF" && gameState === "playing") {
        const px = player.x + player.w / 2;
        const py = player.y + player.h / 2;
        for (const sw of levelSwitches) {
          if (!sw.activated) {
            const sx = sw.x + sw.w / 2;
            const sy = sw.y + sw.h / 2;
            if (Math.hypot(px - sx, py - sy) < 52) {
              sw.activated = true;
              score += 150;
              if (activePlatforms[sw.targetPlatformIdx]) {
                activePlatforms[sw.targetPlatformIdx].active = true;
                const cp = activePlatforms[sw.targetPlatformIdx];
                spawnParticles(cp.x + cp.w / 2, cp.y + cp.h / 2, "#22c55e", 16);
              }
              spawnParticles(sx, sy, "#22c55e", 12);
            }
          }
        }
      }
    }
    keys[e.code] = true;
  });

  window.addEventListener("keyup", (e) => {
    keys[e.code] = false;
  });

  function update(dt) {
    if (gameState !== "playing") return;

    const lvl = LEVELS[currentLevelIdx];
    const allPlatforms = lvl.platforms.concat(activePlatforms.filter((p) => p.active));
    const moveLeft = keys["KeyA"] || keys["ArrowLeft"];
    const moveRight = keys["KeyD"] || keys["ArrowRight"];
    const moveUp = keys["KeyW"] || keys["ArrowUp"];
    const moveDown = keys["KeyS"] || keys["ArrowDown"];

    if (player.invulnTimer > 0) player.invulnTimer -= dt;
    if (ropeWarningTimer > 0) ropeWarningTimer -= dt;

    timeLeft = Math.max(0, timeLeft - dt);
    if (timeLeft <= 0) {
      gameState = "gameover";
      showOverlay("Time's Up!", `Final Score: ${score}. Better luck next climb!`, "Play Again");
      updateHUD();
      return;
    }
    updateHUD();

    const playerCenterX = player.x + player.w / 2;
    const playerCenterY = player.y + player.h / 2;

    // Update extendable grappling rope
    if (grapple.state === "extending") {
      if (currentLevelIdx === 1) {
        ropeEnergy = Math.max(0, ropeEnergy - 22 * dt);
        if (ropeEnergy <= 0) {
          grapple.state = "idle";
          ropeWarningTimer = 1.4;
        }
      }
      grapple.tipX += grapple.dirX * ROPE_EXTEND_SPEED * dt;
      grapple.tipY += grapple.dirY * ROPE_EXTEND_SPEED * dt;

      const distFromPlayer = Math.hypot(grapple.tipX - playerCenterX, grapple.tipY - (player.y + 8));
      if (distFromPlayer >= MAX_ROPE_RANGE || grapple.tipX < 0 || grapple.tipX > W || grapple.tipY < 0 || grapple.tipY > H) {
        grapple.state = "idle";
        score = Math.max(0, score - 10);
      } else {
        for (const p of allPlatforms) {
          if (
            grapple.tipX >= p.x &&
            grapple.tipX <= p.x + p.w &&
            grapple.tipY >= p.y &&
            grapple.tipY <= p.y + p.h
          ) {
            if (p.y >= 560) continue;
            grapple.state = "attached";
            grapple.anchorX = grapple.tipX;
            grapple.anchorY = grapple.tipY;
            grapple.length = Math.max(24, distFromPlayer);
            player.onRope = false;
            player.activeRope = null;
            spawnParticles(grapple.anchorX, grapple.anchorY, "#fbbf24", 8);
            break;
          }
        }
      }
    }

    if (grapple.state === "attached") {
      // Smoothly retract (R) or extend (E) only while attached to a valid ledge
      if (keys["KeyR"]) {
        if (currentLevelIdx === 1 && ropeEnergy <= 0) {
          ropeWarningTimer = 1.4;
        } else {
          if (currentLevelIdx === 1) ropeEnergy = Math.max(0, ropeEnergy - 26 * dt);
          grapple.length = Math.max(18, grapple.length - ROPE_RETRACT_SPEED * dt);
          player.animTime += dt * 10;
        }
      } else if (keys["KeyE"]) {
        if (currentLevelIdx === 1 && ropeEnergy <= 0) {
          ropeWarningTimer = 1.4;
        } else {
          if (currentLevelIdx === 1) ropeEnergy = Math.max(0, ropeEnergy - 20 * dt);
          grapple.length = Math.min(MAX_ROPE_RANGE, grapple.length + ROPE_RETRACT_SPEED * dt);
          player.animTime += dt * 8;
        }
      }

      // Release rope with Space
      if (jumpPressed && keys["Space"]) {
        grapple.state = "idle";
        player.vy = JUMP_FORCE * 0.85;
        if (moveLeft) player.vx = -MOVE_SPEED;
        else if (moveRight) player.vx = MOVE_SPEED;
        spawnParticles(playerCenterX, player.y + 8, "#cbd5e1", 6);
      } else {
        // Apply gravity and horizontal swing input
        player.vy = Math.min(player.vy + GRAVITY * 0.65 * dt, MAX_FALL_SPEED);
        if (moveLeft) {
          player.vx -= 420 * dt;
          player.facing = -1;
        } else if (moveRight) {
          player.vx += 420 * dt;
          player.facing = 1;
        } else {
          player.vx *= Math.pow(0.08, dt);
        }

        // Pull player toward anchor when rope is taut or retracting
        const dx = grapple.anchorX - playerCenterX;
        const dy = grapple.anchorY - (player.y + 8);
        const dist = Math.hypot(dx, dy) || 1;
        if (dist > grapple.length) {
          const nx = dx / dist;
          const ny = dy / dist;
          const pull = (dist - grapple.length) * 14;
          player.vx += nx * pull;
          player.vy += ny * pull;

          // Dampen outward velocity away from anchor
          const radialVel = player.vx * (-nx) + player.vy * (-ny);
          if (radialVel > 0) {
            player.vx += nx * radialVel * 0.85;
            player.vy += ny * radialVel * 0.85;
          }
        }

        // Separated X/Y movement & platform collision
        player.x += player.vx * dt;
        if (player.x < 0) {
          player.x = 0;
          player.vx = 0;
        } else if (player.x + player.w > W) {
          player.x = W - player.w;
          player.vx = 0;
        }
        for (const p of allPlatforms) {
          if (rectsOverlap(player, p)) {
            if (player.vx > 0) player.x = p.x - player.w;
            else if (player.vx < 0) player.x = p.x + p.w;
            player.vx = 0;
          }
        }

        player.y += player.vy * dt;
        player.onGround = false;
        for (const p of allPlatforms) {
          if (rectsOverlap(player, p)) {
            if (player.vy > 0) {
              player.y = p.y - player.h;
              player.vy = 0;
              player.onGround = true;
              if (p.y < 560 && !p.visited) {
                p.visited = true;
                score += 50;
              }
            } else if (player.vy < 0) {
              player.y = p.y + p.h;
              player.vy = 0;
            }
          }
        }
      }
      jumpPressed = false;
    } else {
      // Check static rope overlap
      let overlappingRope = null;
      for (const r of lvl.ropes) {
        if (
          Math.abs(playerCenterX - r.x) < 18 &&
          player.y + player.h >= r.y1 &&
          player.y <= r.y2
        ) {
          overlappingRope = r;
          break;
        }
      }

      // Grab rope when pressing up/down while overlapping
      if (!player.onRope && overlappingRope && (moveUp || moveDown)) {
        player.onRope = true;
        player.activeRope = overlappingRope;
        player.vx = 0;
        player.vy = 0;
        player.x = overlappingRope.x - player.w / 2;
      }

      if (player.onRope) {
        // Climbing movement
        let climbDir = 0;
        if (moveUp) climbDir -= 1;
        if (moveDown) climbDir += 1;

        player.vy = climbDir * CLIMB_SPEED;
        player.vx = 0;

        if (moveLeft) player.facing = -1;
        if (moveRight) player.facing = 1;

        player.y += player.vy * dt;

        // Clamp to rope bounds
        const r = player.activeRope;
        if (player.y + player.h < r.y1) {
          player.onRope = false;
          player.activeRope = null;
        } else if (player.y > r.y2 - 8) {
          player.onRope = false;
          player.activeRope = null;
        }

        // Jump off rope with Space or horizontal + jump
        if (jumpPressed && keys["Space"]) {
          player.onRope = false;
          player.activeRope = null;
          player.vy = JUMP_FORCE * 0.92;
          if (moveLeft) player.vx = -MOVE_SPEED;
          else if (moveRight) player.vx = MOVE_SPEED;
          spawnParticles(playerCenterX, player.y + player.h, "#cbd5e1", 6);
        }

        if (climbDir !== 0) player.animTime += dt * 8;
      } else {
        // Standard platformer movement with smooth acceleration & deceleration
        let dir = 0;
        if (moveLeft) dir -= 1;
        if (moveRight) dir += 1;

        if (dir !== 0) {
          player.facing = dir;
          player.animTime += dt * 10;
        }

        const targetVx = dir * MOVE_SPEED;
        const accel = player.onGround ? 18 : 12;
        player.vx += (targetVx - player.vx) * Math.min(1, accel * dt);
        if (Math.abs(player.vx) < 2 && dir === 0) player.vx = 0;
        player.vy = Math.min(player.vy + GRAVITY * dt, MAX_FALL_SPEED);

        if (player.onGround) {
          player.coyoteTimer = 0.09;
        } else {
          player.coyoteTimer -= dt;
        }

        if (jumpPressed && player.coyoteTimer > 0) {
          player.vy = JUMP_FORCE;
          player.onGround = false;
          player.coyoteTimer = 0;
          spawnParticles(playerCenterX, player.y + player.h, "#94a3b8", 6);
        }

        // Horizontal move & collision
        player.x += player.vx * dt;
        if (player.x < 0) player.x = 0;
        if (player.x + player.w > W) player.x = W - player.w;

        for (const p of allPlatforms) {
          if (rectsOverlap(player, p)) {
            if (player.vx > 0) player.x = p.x - player.w;
            else if (player.vx < 0) player.x = p.x + p.w;
          }
        }

        // Vertical move & collision
        player.y += player.vy * dt;
        player.onGround = false;
        for (const p of allPlatforms) {
          if (rectsOverlap(player, p)) {
            if (player.vy > 0) {
              player.y = p.y - player.h;
              player.vy = 0;
              player.onGround = true;
              if (p.y < 560 && !p.visited) {
                p.visited = true;
                score += 50;
              }
            } else if (player.vy < 0) {
              player.y = p.y + p.h;
              player.vy = 0;
            }
          }
        }

        // Pitfall check
        if (player.y > H + 20) {
          hurtPlayer();
        }
      }
    }

    jumpPressed = false;

    // Collect gems
    for (const g of levelGems) {
      g.bob += dt * 4;
      if (!g.collected) {
        const dx = playerCenterX - g.x;
        const dy = playerCenterY - g.y;
        if (dx * dx + dy * dy < 24 * 24) {
          g.collected = true;
          score += 100;
          updateHUD();
          spawnParticles(g.x, g.y, "#38bdf8", 12);
        }
      }
    }

    // Spike hazards
    for (const s of hazards) {
      if (rectsOverlap(player, s)) {
        hurtPlayer();
        break;
      }
    }

    // Lose if rope energy is exhausted in Level 2 and player cannot reach the summit
    if (
      currentLevelIdx === 1 &&
      ropeEnergy <= 0 &&
      grapple.state === "idle" &&
      !player.onRope &&
      player.y > 110
    ) {
      gameState = "gameover";
      showOverlay(
        "Resources Exhausted!",
        `Your rope energy ran out before you could reach the summit. Final Score: ${score}`,
        "Play Again"
      );
      return;
    }

    // Goal flag check
    if (rectsOverlap(player, lvl.goal)) {
      score += 250;
      updateHUD();
      spawnParticles(lvl.goal.x + lvl.goal.w / 2, lvl.goal.y + 10, "#f59e0b", 22);
      if (currentLevelIdx < LEVELS.length - 1) {
        gameState = "levelClear";
        showOverlay(
          `Level ${currentLevelIdx + 1} Complete!`,
          `Great climb! Current Score: ${score}`,
          "Next Level"
        );
      } else {
        gameState = "victory";
        showOverlay(
          "You Conquered the Summit!",
          `Both levels cleared! Final Score: ${score}`,
          "Play Again"
        );
      }
    }

    // Update particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 320 * dt;
      pt.life -= dt;
      if (pt.life <= 0) particles.splice(i, 1);
    }
  }

  function drawBackground() {
    // Twilight sky gradient
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, "#0b1120");
    grad.addColorStop(0.55, "#172554");
    grad.addColorStop(1, "#1e293b");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Stars
    ctx.fillStyle = "rgba(226, 232, 240, 0.35)";
    for (let i = 0; i < 36; i++) {
      const sx = (i * 173 + 29) % W;
      const sy = (i * 97 + 17) % (H * 0.55);
      const size = (i % 3 === 0) ? 2.5 : 1.5;
      ctx.fillRect(sx, sy, size, size);
    }

    // Moon
    ctx.fillStyle = "rgba(253, 230, 138, 0.14)";
    ctx.beginPath();
    ctx.arc(810, 95, 42, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fef3c7";
    ctx.beginPath();
    ctx.arc(810, 95, 24, 0, Math.PI * 2);
    ctx.fill();

    // Soft drifting clouds
    ctx.fillStyle = "rgba(148, 163, 184, 0.12)";
    const cloudPositions = [
      { x: 130, y: 85, w: 90 },
      { x: 420, y: 65, w: 120 },
      { x: 650, y: 115, w: 80 }
    ];
    for (const c of cloudPositions) {
      ctx.beginPath();
      ctx.roundRect(c.x, c.y, c.w, 22, 11);
      ctx.roundRect(c.x + 16, c.y - 10, c.w * 0.6, 18, 9);
      ctx.fill();
    }

    // Distant mountain silhouettes
    ctx.fillStyle = "#0f172a";
    ctx.beginPath();
    ctx.moveTo(0, H);
    ctx.lineTo(0, 390);
    ctx.lineTo(140, 290);
    ctx.lineTo(290, 380);
    ctx.lineTo(470, 250);
    ctx.lineTo(660, 370);
    ctx.lineTo(820, 280);
    ctx.lineTo(W, 350);
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();

    // Mid-ground hills
    ctx.fillStyle = "#162032";
    ctx.beginPath();
    ctx.moveTo(0, H);
    ctx.lineTo(0, 460);
    ctx.quadraticCurveTo(180, 405, 360, 465);
    ctx.quadraticCurveTo(560, 515, 740, 445);
    ctx.quadraticCurveTo(860, 405, W, 455);
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();
  }

  function draw() {
    drawBackground();
    const lvl = LEVELS[currentLevelIdx];
    const allPlatforms = lvl.platforms.concat(activePlatforms.filter((p) => p.active));

    // Draw static ropes
    for (const r of lvl.ropes) {
      ctx.strokeStyle = "#d97706";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(r.x, r.y1);
      ctx.lineTo(r.x, r.y2);
      ctx.stroke();

      // Rope knots
      ctx.fillStyle = "#fbbf24";
      for (let y = r.y1 + 14; y < r.y2; y += 22) {
        ctx.beginPath();
        ctx.arc(r.x, y, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Draw extendable grappling rope between player and attachment point
    if (grapple.state !== "idle") {
      const startX = player.x + player.w / 2;
      const startY = player.y + 10;
      const endX = grapple.state === "attached" ? grapple.anchorX : grapple.tipX;
      const endY = grapple.state === "attached" ? grapple.anchorY : grapple.tipY;

      ctx.strokeStyle = "#fbbf24";
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(endX, endY);
      ctx.stroke();

      // Grappling hook / attachment knot
      ctx.fillStyle = grapple.state === "attached" ? "#22c55e" : "#f59e0b";
      ctx.beginPath();
      ctx.arc(endX, endY, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Draw platforms (ground vs elevated ledges)
    for (const p of lvl.platforms) {
      const isGround = p.y >= 560;
      if (isGround) {
        ctx.fillStyle = "#292524";
        ctx.fillRect(p.x, p.y, p.w, p.h);
        ctx.fillStyle = "#15803d";
        ctx.fillRect(p.x, p.y, p.w, 7);
        ctx.fillStyle = "#22c55e";
        ctx.fillRect(p.x, p.y, p.w, 2);
      } else {
        ctx.fillStyle = "#334155";
        ctx.fillRect(p.x, p.y, p.w, p.h);
        ctx.fillStyle = "#64748b";
        ctx.fillRect(p.x, p.y, p.w, 4);
        ctx.fillStyle = "#1e293b";
        ctx.fillRect(p.x, p.y + p.h - 3, p.w, 3);
      }
    }

    // Draw conditional bridge platforms
    for (const cp of activePlatforms) {
      if (cp.active) {
        ctx.fillStyle = "#16a34a";
        ctx.fillRect(cp.x, cp.y, cp.w, cp.h);
        ctx.fillStyle = "#4ade80";
        ctx.fillRect(cp.x, cp.y, cp.w, 4);
      } else {
        ctx.save();
        ctx.setLineDash([6, 4]);
        ctx.strokeStyle = "rgba(148, 163, 184, 0.45)";
        ctx.lineWidth = 2;
        ctx.strokeRect(cp.x, cp.y, cp.w, cp.h);
        ctx.restore();
      }
    }

    // Draw interactive switches
    for (const sw of levelSwitches) {
      ctx.fillStyle = "#475569";
      ctx.fillRect(sw.x, sw.y + sw.h - 5, sw.w, 5);
      ctx.fillStyle = sw.activated ? "#22c55e" : "#ef4444";
      ctx.fillRect(sw.x + 5, sw.y + 3, sw.w - 10, sw.h - 8);

      if (!sw.activated) {
        const dist = Math.hypot(player.x + player.w / 2 - (sw.x + sw.w / 2), player.y + player.h / 2 - (sw.y + sw.h / 2));
        if (dist < 65) {
          ctx.fillStyle = "#fde68a";
          ctx.font = "bold 11px system-ui, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText("Press F", sw.x + sw.w / 2, sw.y - 6);
        }
      }
    }

    // Draw visible starting point marker
    const sp = lvl.spawn;
    const padX = sp.x - 6;
    const padY = sp.y + player.h;
    ctx.fillStyle = "#22c55e";
    ctx.fillRect(padX, padY - 4, 36, 4);
    ctx.fillStyle = "rgba(34, 197, 94, 0.18)";
    ctx.fillRect(padX, padY - 22, 36, 18);
    ctx.fillStyle = "#86efac";
    ctx.font = "bold 10px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("START", padX + 18, padY - 9);

    // Draw spikes
    ctx.fillStyle = "#ef4444";
    for (const s of hazards) {
      const count = Math.floor(s.w / 12);
      const step = s.w / count;
      for (let i = 0; i < count; i++) {
        const sx = s.x + i * step;
        ctx.beginPath();
        ctx.moveTo(sx, s.y + s.h);
        ctx.lineTo(sx + step / 2, s.y);
        ctx.lineTo(sx + step, s.y + s.h);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Draw gems
    for (const g of levelGems) {
      if (g.collected) continue;
      const gy = g.y + Math.sin(g.bob) * 4;
      ctx.fillStyle = "#38bdf8";
      ctx.beginPath();
      ctx.moveTo(g.x, gy - 9);
      ctx.lineTo(g.x + 8, gy);
      ctx.lineTo(g.x, gy + 9);
      ctx.lineTo(g.x - 8, gy);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "#bae6fd";
      ctx.beginPath();
      ctx.moveTo(g.x, gy - 5);
      ctx.lineTo(g.x + 4, gy);
      ctx.lineTo(g.x, gy + 5);
      ctx.lineTo(g.x - 4, gy);
      ctx.closePath();
      ctx.fill();
    }

    // Draw goal flag & visible GOAL marker
    const flag = lvl.goal;
    ctx.fillStyle = "rgba(245, 158, 11, 0.22)";
    ctx.beginPath();
    ctx.arc(flag.x + 12, flag.y + flag.h / 2, 28, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(flag.x + 4, flag.y, 4, flag.h);
    ctx.fillStyle = "#f59e0b";
    ctx.beginPath();
    ctx.moveTo(flag.x + 8, flag.y + 2);
    ctx.lineTo(flag.x + 34, flag.y + 12);
    ctx.lineTo(flag.x + 8, flag.y + 22);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#fde68a";
    ctx.font = "bold 10px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("GOAL", flag.x + 16, flag.y - 6);

    // Draw playable character sprite
    if (player.invulnTimer <= 0 || Math.floor(player.invulnTimer * 16) % 2 === 0) {
      const px = player.x;
      const py = player.y;
      const cx = px + player.w / 2;
      const legSwing = player.onRope || Math.abs(player.vx) > 10 ? Math.sin(player.animTime) * 3 : 0;
      const armSwing = player.onRope ? Math.cos(player.animTime) * 4 : -legSwing;

      // Subtle visibility outline around climber
      ctx.strokeStyle = "rgba(248, 250, 252, 0.35)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(px + 2, py, player.w - 4, player.h);

      // Climber backpack
      ctx.fillStyle = "#b45309";
      const packX = player.facing > 0 ? px + 1 : px + player.w - 7;
      ctx.fillRect(packX, py + 13, 6, 11);

      // Legs
      ctx.fillStyle = "#1d4ed8";
      ctx.fillRect(px + 5, py + 25, 5, 9 + legSwing * 0.4);
      ctx.fillRect(px + player.w - 10, py + 25, 5, 9 - legSwing * 0.4);

      // Boots
      ctx.fillStyle = "#78350f";
      ctx.fillRect(px + 4, py + 31 + legSwing * 0.3, 6, 3);
      ctx.fillRect(px + player.w - 10, py + 31 - legSwing * 0.3, 6, 3);

      // Torso
      ctx.fillStyle = "#22c55e";
      ctx.fillRect(px + 4, py + 12, player.w - 8, 14);

      // Arms
      ctx.fillStyle = "#fde68a";
      ctx.fillRect(px + 2, py + 14 + armSwing * 0.4, 4, 8);
      ctx.fillRect(px + player.w - 6, py + 14 - armSwing * 0.4, 4, 8);

      // Head
      ctx.fillStyle = "#fde68a";
      ctx.beginPath();
      ctx.arc(cx, py + 7, 7, 0, Math.PI * 2);
      ctx.fill();

      // Climber headband
      ctx.fillStyle = "#ef4444";
      ctx.fillRect(cx - 7, py + 2, 14, 3);

      // Eyes
      ctx.fillStyle = "#0f172a";
      const eyeOffset = player.facing > 0 ? 3 : -3;
      ctx.fillRect(cx + eyeOffset - 1, py + 6, 2.5, 2.5);
    }

    // Draw particles
    for (const pt of particles) {
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.fillRect(pt.x, pt.y, pt.size, pt.size);
    }
    ctx.globalAlpha = 1;

    // On-screen guided instructions for Level 1
    if (currentLevelIdx === 0 && gameState === "playing") {
      ctx.save();
      ctx.font = "bold 14px system-ui, sans-serif";
      ctx.textAlign = "center";

      let hint = "Step 1: Move near a ledge and press E to extend & attach your rope";
      if (grapple.state === "attached") {
        hint = "Step 2: Hold R to retract the rope & climb up! (Space to release)";
      } else if (player.y < 310) {
        hint = "Step 3: Extend (E) & retract (R) to reach the summit flag!";
      }

      const boxW = Math.min(560, ctx.measureText(hint).width + 32);
      ctx.fillStyle = "rgba(15, 23, 42, 0.82)";
      ctx.strokeStyle = "rgba(245, 158, 11, 0.6)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(W / 2 - boxW / 2, 16, boxW, 34, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#fde68a";
      ctx.fillText(hint, W / 2, 38);
      ctx.restore();
    }

    // Rope Energy bar & depletion warning in Level 2
    if (currentLevelIdx === 1 && gameState === "playing") {
      const barX = 16;
      const barY = 16;
      const barW = 180;
      const barH = 14;
      const ratio = ropeEnergy / MAX_ROPE_ENERGY;

      ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
      ctx.fillRect(barX - 4, barY - 4, barW + 8, barH + 22);
      ctx.strokeStyle = ropeEnergy <= 0 ? "#ef4444" : "#334155";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(barX - 4, barY - 4, barW + 8, barH + 22);

      ctx.fillStyle = "#1e293b";
      ctx.fillRect(barX, barY + 12, barW, barH - 4);
      ctx.fillStyle = ratio > 0.35 ? "#38bdf8" : ratio > 0 ? "#f59e0b" : "#ef4444";
      ctx.fillRect(barX, barY + 12, barW * ratio, barH - 4);

      ctx.fillStyle = "#e2e8f0";
      ctx.font = "bold 10px system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(`ROPE ENERGY: ${Math.ceil(ropeEnergy)}%`, barX, barY + 8);

      if (ropeWarningTimer > 0 && Math.floor(ropeWarningTimer * 8) % 2 === 0) {
        ctx.fillStyle = "#ef4444";
        ctx.font = "bold 14px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("ROPE ENERGY DEPLETED!", W / 2, 36);
      }
    }
  }

  function loop(timestamp) {
    const dt = Math.min((timestamp - lastTime) / 1000, 0.05);
    lastTime = timestamp;
    update(dt);
    draw();
    requestAnimationFrame(loop);
  }

  loadLevel(0);
  requestAnimationFrame((ts) => {
    lastTime = ts;
    loop(ts);
  });
})();
