// --- STATE MANAGEMENT & CODES ---
const State = {
    intro: document.getElementById('intro-screen'),
    game: document.getElementById('game-screen'),
    goal: document.getElementById('goal-overlay'),
    trophy: document.getElementById('trophy-screen'),
    surprise: document.getElementById('surprise-screen'),
    ending: document.getElementById('ending-screen')
};

// Configuration & Dimensions
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
let animationFrameId;

const isMobile = window.innerWidth < 768;
canvas.width = isMobile ? window.innerWidth : 800;
canvas.height = isMobile ? window.innerHeight * 0.55 : 450;

// Game Systems Elements
let player, ball, goalkeeper, defenders = [], matchTimer, timeStart;
let scorePlayer = 0, scoreOpp = 0;
let shootingMode = false;
let powerMeterVal = 0;
let powerDirection = 1;
let shootPrompt = document.getElementById('shoot-prompt');
let powerBar = document.getElementById('power-bar');

// Control keys mappings
const keys = {};
window.addEventListener('keydown', e => keys[e.code] = true);
window.addEventListener('keyup', e => keys[e.code] = false);

// Joystick Context tracking
let touchStartPos = null;
let touchCurPos = null;
const joyKnob = document.getElementById('joystick-knob');

// SAFETY MOBILE AUDIO PLAYER
function playAudio(id) {
    const aud = document.getElementById(id);
    if (aud) {
        aud.currentTime = 0;
        // On mobile, we wrap this in a catch block so if the phone blocks it, 
        // the game keeps running smoothly instead of freezing!
        aud.play().catch(err => {
            console.log("Audio playback held until user interaction:", id);
        });
    }
}

// --- INITIAL CINEMATIC INTRO ROUTINE ---
window.addEventListener('DOMContentLoaded', () => {
    runIntroCinematics();
});

function runIntroCinematics() {
    const commentary = document.getElementById('commentary-box');
    const startBtn = document.getElementById('start-match-btn');
    const insText = document.getElementById('controls-text');
    
    // Insert the controls explanation dynamically right away
    if (insText) {
        if (isMobile) {
            insText.innerHTML = "• Use the <b>Joystick</b> on the bottom-left to move Chiku.<br>• Dribble past black defenders into the opponent's box.<br>• Tap the golden <b>SHOOT</b> button to hit a power shot!";
        } else {
            insText.innerHTML = "• Use <b>Arrow Keys</b> or <b>WASD</b> to move Chiku.<br>• Dribble past black defenders into the opponent's box.<br>• Press <b>SPACEBAR</b> to time your power shot and score!";
        }
    }

    // Run theatrical light delays and messages safely
    const sequence = [
        { delay: 400, action: () => { let l = document.getElementById('light-1'); if(l) l.classList.add('on'); } },
        { delay: 800, action: () => { let l = document.getElementById('light-2'); if(l) l.classList.add('on'); } },
        { delay: 1200, action: () => { let l = document.getElementById('light-3'); if(l) l.classList.add('on'); } },
        { delay: 1600, action: () => { let l = document.getElementById('light-4'); if(l) l.classList.add('on'); } },
        { delay: 1800, text: "Welcome everyone to the Birthday Cup Final 2026.", sound: "crowd-ambient" },
        { delay: 3500, text: "WELCOME CHIKU!" },
        { delay: 5000, text: "The Biggest Match Of Your Life." }
    ];

    sequence.forEach(step => {
        setTimeout(() => {
            if (step.action) step.action();
            if (step.text && commentary) commentary.innerText = step.text;
            if (step.sound) playAudio(step.sound);
        }, step.delay);
    });

    if (startBtn) {
        // Use 'click' handles to allow mobile touch access instantly
        startBtn.onclick = (e) => {
            e.preventDefault();
            
            // Unlocking audio tracks on mobile inside a direct user tap event
            ['crowd-ambient', 'crowd-cheer', 'crowd-oh', 'romantic-bgm'].forEach(id => {
                const a = document.getElementById(id);
                if(a) { a.play().then(() => a.pause()).catch(() => {}); }
            });

            if(State.intro) State.intro.classList.remove('active');
            if(State.game) State.game.classList.add('active');
            initGame();
        };
    }
}

// --- ENTITIES CLASS DEFINITIONS ---
class PlayerObject {
    constructor() {
        this.x = 80;
        this.y = canvas.height / 2;
        this.radius = 14;
        this.speed = 4;
        this.color = '#FFFFFF';
    }

    update() {
        let dx = 0, dy = 0;
        if (keys['ArrowUp'] || keys['KeyW']) dy = -1;
        if (keys['ArrowDown'] || keys['KeyS']) dy = 1;
        if (keys['ArrowLeft'] || keys['KeyA']) dx = -1;
        if (keys['ArrowRight'] || keys['KeyD']) dx = 1;

        if (touchStartPos && touchCurPos) {
            const mx = touchCurPos.x - touchStartPos.x;
            const my = touchCurPos.y - touchStartPos.y;
            const dist = Math.hypot(mx, my);
            if (dist > 5) { dx = mx / dist; dy = my / dist; }
        }

        this.x += dx * this.speed;
        this.y += dy * this.speed;

        if (this.x < this.radius) this.x = this.radius;
        if (this.x > canvas.width - this.radius) this.x = canvas.width - this.radius;
        if (this.y < this.radius) this.y = this.radius;
        if (this.y > canvas.height - this.radius) this.y = canvas.height - this.radius;
    }

    draw() {
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
        ctx.fillStyle = this.color;
        ctx.fill();
        ctx.strokeStyle = '#D4AF37';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.closePath();
    }
}

class BallObject {
    constructor() { this.reset(); }
    reset() {
        this.x = player ? player.x + 18 : 120;
        this.y = player ? player.y : canvas.height / 2;
        this.radius = 8;
        this.vx = 0; this.vy = 0;
        this.isShot = false;
    }
    update() {
        if (!this.isShot) { this.x = player.x + 14; this.y = player.y; }
        else { this.x += this.vx; this.y += this.vy; }
    }
    draw() {
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.closePath();
    }
}

class DefenderObject {
    constructor(x, y, range, pattern) {
        this.x = x; this.y = y; this.baseY = y;
        this.radius = 14; this.range = range; this.pattern = pattern;
        this.angle = Math.random() * Math.PI;
        this.speed = pattern === 0 ? 2 : 3;
    }
    update() {
        if (this.pattern === 0) {
            this.angle += 0.03;
            this.y = this.baseY + Math.sin(this.angle) * this.range;
        } else {
            if (this.y < player.y) this.y += this.speed * 0.6;
            else this.y -= this.speed * 0.6;
        }
    }
    draw() {
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
        ctx.fillStyle = '#000000';
        ctx.fill();
        ctx.strokeStyle = '#990000';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.closePath();
    }
}

class GoalkeeperObject {
    constructor() {
        this.x = canvas.width - 35; this.y = canvas.height / 2;
        this.radius = 15; this.baseY = canvas.height / 2;
        this.diveY = 0; this.state = 'idle';
    }
    update() {
        if (this.state === 'idle') {
            let targetY = ball.y;
            if (targetY < this.baseY - 50) targetY = this.baseY - 50;
            if (targetY > this.baseY + 50) targetY = this.baseY + 50;
            this.y += (targetY - this.y) * 0.1;
        } else if (this.state === 'diving') { this.y += this.diveY; }
    }
    draw() {
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
        ctx.fillStyle = '#D4AF37';
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.closePath();
    }
}

function initGame() {
    player = new PlayerObject();
    ball = new BallObject();
    goalkeeper = new GoalkeeperObject();
    defenders = [
        new DefenderObject(canvas.width * 0.35, canvas.height / 2 - 40, 70, 0),
        new DefenderObject(canvas.width * 0.55, canvas.height / 2 + 50, 90, 0),
        new DefenderObject(canvas.width * 0.72, canvas.height / 2, 40, 1)
    ];
    timeStart = Date.now();
    matchTimer = setInterval(updateTimerUI, 1000);
    initTouchControls();
    gameLoop();
}

function updateTimerUI() {
    let diff = Math.floor((Date.now() - timeStart) / 1000);
    let mins = String(Math.floor(diff / 60)).padStart(2, '0');
    let secs = String(diff % 60).padStart(2, '0');
    let tBox = document.getElementById('timer');
    if (tBox) tBox.innerText = `${mins}:${secs}`;
}

function gameLoop() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawPitchLines();
    player.update();
    ball.update();
    goalkeeper.update();
    defenders.forEach(def => def.update());
    checkDefendersCollisions();
    evaluateShootingZones();
    checkGoalOrSaveConditions();
    player.draw();
    defenders.forEach(def => def.draw());
    goalkeeper.draw();
    ball.draw();
    animationFrameId = requestAnimationFrame(gameLoop);
}

function drawPitchLines() {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.lineWidth = 3;
    ctx.strokeRect(5, 5, canvas.width - 10, canvas.height - 10);
    ctx.beginPath();
    ctx.moveTo(canvas.width / 2, 5);
    ctx.lineTo(canvas.width / 2, canvas.height - 5);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(canvas.width / 2, canvas.height / 2, 60, 0, Math.PI * 2);
    ctx.stroke();
    const penW = canvas.width * 0.22;
    const penH = canvas.height * 0.6;
    ctx.strokeRect(canvas.width - penW - 5, (canvas.height - penH) / 2, penW, penH);
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    const goalH = canvas.height * 0.35;
    const goalY = (canvas.height - goalH) / 2;
    ctx.fillRect(canvas.width - 12, goalY, 10, goalH);
    ctx.strokeRect(canvas.width - 12, goalY, 10, goalH);
}

function checkDefendersCollisions() {
    if (ball.isShot) return;
    defenders.forEach(def => {
        let dist = Math.hypot(player.x - def.x, player.y - def.y);
        if (dist < player.radius + def.radius) {
            playAudio('crowd-oh');
            player.x = 80; player.y = canvas.height / 2;
            ball.reset();
            cancelShootingSequence();
        }
    });
}

function evaluateShootingZones() {
    if (ball.isShot) return;
    const penaltyBoundaryX = canvas.width * 0.72;
    if (player.x >= penaltyBoundaryX) {
        if (!shootingMode) {
            shootingMode = true;
            if(shootPrompt) shootPrompt.classList.remove('hidden');
            let mBtn = document.getElementById('mobile-shoot-btn');
            if (isMobile && mBtn) mBtn.classList.remove('hidden');
            powerMeterVal = 0; powerDirection = 1;
        }
        powerMeterVal += powerDirection * 3;
        if (powerMeterVal >= 100 || powerMeterVal <= 0) powerDirection *= -1;
        if(powerBar) powerBar.style.width = powerMeterVal + '%';
        if (keys['Space']) { executeAttackingShot(); }
    } else { cancelShootingSequence(); }
}

function cancelShootingSequence() {
    shootingMode = false;
    if(shootPrompt) shootPrompt.classList.add('hidden');
    let mBtn = document.getElementById('mobile-shoot-btn');
    if(mBtn) mBtn.classList.add('hidden');
}

function executeAttackingShot() {
    if (!shootingMode || ball.isShot) return;
    ball.isShot = true;
    if(shootPrompt) shootPrompt.classList.add('hidden');
    let mBtn = document.getElementById('mobile-shoot-btn');
    if(mBtn) mBtn.classList.add('hidden');
    let shotPowerMultiplier = 5 + (powerMeterVal / 15);
    if (powerMeterVal > 85) shotPowerMultiplier = 4;
    const targetGoalY = canvas.height / 2 + (Math.random() * 40 - 20);
    const angleX = canvas.width - 5 - ball.x;
    const angleY = targetGoalY - ball.y;
    const distanceHyp = Math.hypot(angleX, angleY);
    ball.vx = (angleX / distanceHyp) * shotPowerMultiplier;
    ball.vy = (angleY / distanceHyp) * shotPowerMultiplier;
    goalkeeper.state = 'diving';
    const randomChoices = [-4.5, 0, 4.5];
    goalkeeper.diveY = randomChoices[Math.floor(Math.random() * randomChoices.length)];
}

function checkGoalOrSaveConditions() {
    if (!ball.isShot) return;
    const goalH = canvas.height * 0.35;
    const goalTop = (canvas.height - goalH) / 2;
    const goalBottom = goalTop + goalH;
    let distToKeeper = Math.hypot(ball.x - goalkeeper.x, ball.y - goalkeeper.y);
    if (distToKeeper < ball.radius + goalkeeper.radius) {
        playAudio('crowd-oh');
        ball.reset(); cancelShootingSequence(); goalkeeper.state = 'idle';
        return;
    }
    if (ball.x >= canvas.width - 15) {
        if (ball.y >= goalTop && ball.y <= goalBottom) { triggerGoalCelebrationSequence(); } 
        else { ball.reset(); cancelShootingSequence(); goalkeeper.state = 'idle'; }
    }
}

function initTouchControls() {
    const joyZone = document.getElementById('joystick-container');
    if (!isMobile) { if(joyZone) joyZone.parentElement.style.display = 'none'; return; }
    
    // Reset any old event listeners cleanly
    joyZone.addEventListener('touchstart', e => {
        const t = e.touches[0]; touchStartPos = { x: t.clientX, y: t.clientY };
    }, {passive: true});
    
    joyZone.addEventListener('touchmove', e => {
        if (!touchStartPos) return;
        const t = e.touches[0]; touchCurPos = { x: t.clientX, y: t.clientY };
        let dx = touchCurPos.x - touchStartPos.x;
        let dy = touchCurPos.y - touchStartPos.y;
        let dist = Math.hypot(dx, dy);
        if (dist > 30) { dx = (dx / dist) * 30; dy = (dy / dist) * 30; }
        if(joyKnob) joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
    }, {passive: true});
    
    joyZone.addEventListener('touchend', () => {
        touchStartPos = null; touchCurPos = null; if(joyKnob) joyKnob.style.transform = 'translate(0px, 0px)';
    }, {passive: true});
    
    let mBtn = document.getElementById('mobile-shoot-btn');
    if(mBtn) {
        mBtn.addEventListener('touchstart', (e) => {
            e.preventDefault(); executeAttackingShot();
        });
    }
}

function triggerGoalCelebrationSequence() {
    cancelAnimationFrame(animationFrameId); clearInterval(matchTimer);
    scorePlayer = 1; let sPlay = document.getElementById('score-player'); if(sPlay) sPlay.innerText = scorePlayer;
    playAudio('crowd-cheer');
    if(State.goal) State.goal.classList.remove('hidden');
    initEffectsCanvas();
    setTimeout(() => {
        if(State.goal) State.goal.classList.add('hidden'); 
        if(State.game) State.game.classList.remove('active'); 
        if(State.trophy) State.trophy.classList.add('active');
        setTimeout(() => { let tCont = document.getElementById('trophy-container'); if(tCont) tCont.classList.add('rise'); }, 500);
    }, 5000);
}

function initEffectsCanvas() {
    const effCanv = document.getElementById('effectsCanvas'); const eCtx = effCanv.getContext('2d');
    effCanv.width = window.innerWidth; effCanv.height = window.innerHeight;
    let particles = [];
    for (let i = 0; i < 120; i++) {
        particles.push({
            x: effCanv.width / 2, y: effCanv.height / 2,
            vx: (Math.random() - 0.5) * 12, vy: (Math.random() - 0.7) * 14 - 4,
            size: Math.random() * 6 + 4, color: `hsl(${Math.random() * 360}, 100%, 60%)`, gravity: 0.25
        });
    }
    function renderParticles() {
        if (State.goal.classList.contains('hidden')) return;
        eCtx.clearRect(0,0, effCanv.width, effCanv.height);
        particles.forEach(p => { p.vy += p.gravity; p.x += p.vx; p.y += p.vy; eCtx.fillStyle = p.color; eCtx.fillRect(p.x, p.y, p.size, p.size); });
        requestAnimationFrame(renderParticles);
    }
    renderParticles();
}

let lTroph = document.getElementById('lift-trophy-btn');
if(lTroph) {
    lTroph.addEventListener('click', (e) => {
        e.preventDefault();
        let tCont = document.getElementById('trophy-container');
        if(tCont) tCont.classList.add('open-box');
        playAudio('romantic-bgm');
        setTimeout(() => { 
            if(State.trophy) State.trophy.classList.remove('active'); 
            if(State.surprise) State.surprise.classList.add('active'); 
            runSurpriseLetterSequence(); 
        }, 1200);
    });
}

const letterLines = [
    "Happy 18th Birthday, Chiku ❤️", "The stadium is cheering...", "The fireworks are lighting up the sky...",
    "The crowd believes you just won a football match.", "But they don't know...", "The greatest victory wasn't this goal.",
    "It was the day our paths crossed.", "Today you're officially an adult, but to me you'll always be the boy who made my heart smile.",
    "We've laughed together.", "We've argued.", "We've had misunderstandings.", "Yet somehow love always found its way back to us.",
    "People say football is about scoring goals.", "I think life is about finding the right teammate.", "And I already found mine.",
    "No matter how many matches you win...", "No matter how many goals you score...", "You'll always be the Champion of My Heart.",
    "Happy 18th Birthday, Chiku.", "I love you forever."
];

function runSurpriseLetterSequence() {
    const container = document.getElementById('letter-text'); let dynamicIndex = 0;
    function displayNextLine() {
        if (dynamicIndex < letterLines.length) {
            const p = document.createElement('p'); p.className = 'letter-line'; p.innerText = letterLines[dynamicIndex];
            if(container) { container.appendChild(p); container.scrollTop = container.scrollHeight; }
            dynamicIndex++;
            setTimeout(displayNextLine, 3200);
        } else {
            setTimeout(() => { 
                if(State.surprise) State.surprise.classList.remove('active'); 
                if(State.ending) State.ending.classList.add('active'); 
                initBalloonsEngine(); 
            }, 2500);
        }
    }
    displayNextLine();
}

function initBalloonsEngine() {
    const bCanv = document.getElementById('balloonsCanvas'); const bCtx = bCanv.getContext('2d');
    bCanv.width = window.innerWidth; bCanv.height = window.innerHeight;
    let balloons = [];
    for (let i = 0; i < 35; i++) {
        balloons.push({
            x: Math.random() * bCanv.width, y: bCanv.height + Math.random() * 300,
            speed: Math.random() * 1.5 + 1, radius: Math.random() * 15 + 15, color: `hsl(${Math.random() * 360}, 85%, 65%)`
        });
    }
    function animateBalloons() {
        if (!State.ending.classList.contains('active')) return;
        bCtx.clearRect(0,0, bCanv.width, bCanv.height);
        balloons.forEach(b => {
            b.y -= b.speed; if (b.y < -50) b.y = bCanv.height + 100;
            bCtx.beginPath(); bCtx.arc(b.x, b.y, b.radius, 0, Math.PI * 2); bCtx.fillStyle = b.color; bCtx.fill();
            bCtx.beginPath(); bCtx.moveTo(b.x, b.y + b.radius); bCtx.lineTo(b.x, b.y + b.radius + 25); bCtx.strokeStyle = 'rgba(255,255,255,0.4)'; bCtx.stroke();
        });
        requestAnimationFrame(animateBalloons);
    }
    animateBalloons();
}