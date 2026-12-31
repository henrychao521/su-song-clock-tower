// 即時時鐘：沿用 app.js 的模型，把模擬時間換成裝置的當地時間。一晝夜一百刻，一刻十四分二十四秒，樞輪放過十八斗，每斗四十八秒。
'use strict';
const STEP_MS = 86400000 / STEPS_PER_DAY;
const ACTION_MS = 7000;     // 每斗最後七秒：壺滿、撥開關舌、放過一格，最後一斗剛好在報時的那一刻放完
const SHOT_MS = 45000;      // 自動換視角的間隔
const FRAME_MS = 1000 / 31; // 待機畫面約三十格就夠，省電

const params = new URLSearchParams(location.search);
// ?at=2026-12-27T21:44:50 可以從指定時間開始，用來檢查
const startAt = Date.parse(params.get('at') || '');
const timeShift = Number.isNaN(startAt) ? 0 : startAt - Date.now();
const nowDate = () => new Date(Date.now() + timeShift);

const $ = id => document.getElementById(id);
// pos／look 是近拍機位；只有 key 的沿用互動頁的視角
const SHOTS = [
    { key: 'panorama', name: '全塔', sway: 0.16 },
    { key: 'escapement', name: '樞輪', sway: 0.16 },
    { key: 'strikers', name: '三門木人', sway: 0.1, pos: [0, 4.95, 4.6], look: [0, 4.72, 1.8] },
    { key: 'globe', name: '渾象', sway: 0.1 },
    { key: 'plaques', name: '報刻木人', sway: 0.05, pos: [0, 3.5, 4.7], look: [0, 3.42, 1.4] }
];
const DOORS = {
    handbell: { x: 0.4545, text: '東門緋衣木人搖鈴，報時初', act: '搖鈴' },
    drum: { x: 0, text: '中門綠衣木人擊鼓，報刻', act: '擊鼓' },
    bell: { x: -0.4545, text: '西門紫衣木人扣鐘，報時正', act: '扣鐘' }
};
// 報時的一場戲，秒數以整刻為零點
const PLAY_START = -11, STRIKE_CUT = -1.6, PLAQUE_CUT = 5.5, PLAY_END = 13;
let demoAt = null, playPart = '', extraStrikes = 0;
let shotIdx = 0, shotAt = 0, tour = true, lastTouch = -1e9;
let shownStep = null, shownStepRaw = null, sunDay = null, lastFrame = 0, swayPrev = 0;

// 太陽當天的赤經、赤緯（度），低精度公式，誤差遠小於畫面看得出來的程度
function sunPosition(date) {
    const r = Math.PI / 180, n = date.getTime() / 86400000 - 10957.5;
    const g = (357.528 + 0.9856003 * n) * r;
    const lon = (280.46 + 0.9856474 * n + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * r;
    const eps = 23.44 * r;
    return {
        ra: (Math.atan2(Math.cos(eps) * Math.sin(lon), Math.cos(lon)) / r + 360) % 360,
        dec: Math.asin(Math.sin(eps) * Math.sin(lon)) / r
    };
}

function setSkyForDate(date) {
    const sun = sunPosition(date), star = TARGET_STARS.sun;
    star.name = '太陽';
    star.raDeg = sun.ra;
    star.decDeg = sun.dec;
    [globeStarBeads.sun, skyStarBeads.sun].forEach(b => b.position.copy(celestialVec3(sun.ra, sun.dec, b.position.length())));
    // 讓太陽在當地正午十二點位於正南
    skyOffset = THREE.MathUtils.degToRad(sun.ra - 90);
    layoutNightTier(sun.dec); // 夜長隨季節變，第五層木人跟著換位置
}

// 望筒對準現在看得到的目標：白天看太陽，晚上找一顆在地平線上的亮星
function pickTarget(ke) {
    const sky = (ke / KE_PER_DAY) * Math.PI * 2 - Math.PI + skyOffset;
    activeStarKey = ['sun', 'vega', 'betelgeuse', 'antares'].find(k => targetAltitude(TARGET_STARS[k], sky) > 3) || 'sun';
}

function syncToClock() {
    const d = nowDate();
    const local = d.getTime() - d.getTimezoneOffset() * 60000;
    const steps = Math.floor(local / STEP_MS), part = local - steps * STEP_MS, fill = STEP_MS - ACTION_MS;
    // 上一次、下一次報時落在第幾斗（刻、時初、時正都算）
    const last = steps - keAt(steps).into, next = nextReport(steps);
    const into = local - last * STEP_MS, toNext = next * STEP_MS - local;

    stepCount = steps % STEPS_PER_DAY;  // 一晝夜樞輪剛好五十圈，跨午夜也不會跳
    shichenStepOffset = 0;
    cycleProgress = part < fill ? 0.48 * part / fill : 0.48 + 0.52 * (part - fill) / ACTION_MS;

    const day = Math.floor(local / 86400000);
    if (day !== sunDay) { sunDay = day; setSkyForDate(d); }
    if (last !== shownStep) {
        const live = shownStep !== null && last > shownStep && into < 3000;
        shownStep = last;
        pickTarget(mod(last, STEPS_PER_DAY) / STEPS_PER_KE);
        if (live) { demoAt = null; triggerBellDrumStrike(last, true); extraStrikes = 2; } // 剛好走到這一刻才報時，休眠醒來不補敲
        $('ck-ke').textContent = keLabel(last / STEPS_PER_KE);
    }
    if (steps !== shownStepRaw) { // 夜漏金鉦不一定落在整刻上
        if (shownStepRaw !== null && steps === shownStepRaw + 1 && part < 3000) strikeGong(steps);
        shownStepRaw = steps;
    }
    const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    if ($('ck-time').textContent !== hm) {
        $('ck-time').textContent = hm;
        $('ck-date').textContent = d.toLocaleDateString('zh-TW', { month: 'long', day: 'numeric', weekday: 'long' });
        // 文字每分鐘挪一點，避免長時間停在同一處留下殘影
        const m = d.getMinutes();
        $('clock-face').style.transform = `translate(${(m % 5) * 3 - 6}px, ${(m % 7) * 2 - 6}px)`;
    }
    if (!playPart || playPart === 'wheel') {
        const left = Math.ceil(toNext / 1000);
        setText('ck-next', left > 60 ? `${Math.ceil(left / 60)} 分鐘後木人報時` : `${left} 秒後木人報時`);
    }
    return [into, toNext];
}

function flyClose(pos, look) {
    orbitCtrl.flyTo(pos, look, 1);
    swayPrev = null;
}

function showShot(i) {
    shotIdx = (i + SHOTS.length) % SHOTS.length;
    shotAt = performance.now();
    const shot = SHOTS[shotIdx];
    if (shot.pos) flyClose(shot.pos, shot.look); else switchPreset(shot.key);
    swayPrev = 0;
}

// 現在演到哪裡（秒）；不在報時段落就回傳 null
function playTime([into, left]) {
    const sec = into / 1000;
    if (-left / 1000 > PLAY_START) { // 快到整刻：示範還在演就中止，讓給真的報時
        if (demoAt !== null) { demoAt = null; extraStrikes = 0; }
        return -left / 1000;
    }
    if (demoAt !== null) {
        const t = (performance.now() - demoAt) / 1000 + STRIKE_CUT;
        if (t < PLAY_END) return t;
        demoAt = null;
    }
    return sec < PLAY_END && playPart ? sec : null;
}

function startDemo() {
    lastTouch = -1e9;
    demoAt = performance.now();
    playPart = '';
    extraStrikes = 3;
}

function updatePlay(into) {
    const t = playTime(into);
    if (t === null) {
        if (playPart) { playPart = ''; if (tour) showShot(0); }
        return false;
    }
    // 整刻前的鏡頭要先對準「下一刻」會動的木人
    const step = demoAt === null && t < 0 ? nextReport(shownStep) : shownStep, k = keAt(step);
    const kind = strikeKind(step), door = DOORS[kind];
    const part = t < STRIKE_CUT ? 'wheel' : t < PLAQUE_CUT ? 'strike' : 'plaque';
    const follow = tour || demoAt !== null;
    if (part !== playPart) {
        playPart = part;
        if (part === 'wheel') { if (follow) showShot(1); }
        else if (part === 'strike') { if (follow) flyClose([door.x + 0.02, 4.93, 4.65], [door.x + 0.02, 4.8, 2.8]); }
        else {
            // 逢時初、時正看第二層的時辰牌，其餘看第三層的刻牌
            const hour = k.sub === 0;
            if (follow) hour ? flyClose([0, 4.06, 3.75], [0, 3.95, 1.4]) : flyClose([0, 3.1, 3.45], [0, 2.98, 1.45]);
            setText('ck-next', hour ? `第二層木人捧出「${SHICHEN_24[k.half]}」牌` : `第三層木人捧出「${k.half % 2 ? '初' : '正'}${KE_NAMES[k.sub]}」牌`);
        }
    }
    if (part === 'strike') setText('ck-next', t < 0 ? `木人準備${door.act}` : door.text);
    // 敲三下，讓人看清楚動作
    const due = 3 - extraStrikes;
    if (extraStrikes && t >= 0 && t >= due * 1.5) { extraStrikes--; triggerBellDrumStrike(step, true); }
    return follow;
}

function updateTour(into) {
    const t = performance.now();
    if (orbitCtrl.isDragging) { lastTouch = t; demoAt = null; }
    const touched = t - lastTouch < 60000;
    const playing = updatePlay(into);
    if (playing) { shotAt = t; return; }
    if (touched) { shotAt = t; swayPrev = null; return; }
    if (tour && t - shotAt > SHOT_MS) showShot(shotIdx + 1);
    // 緩慢左右擺動，畫面不會完全靜止
    const sway = Math.sin((t - shotAt) / 14000) * SHOTS[shotIdx].sway;
    if (swayPrev !== null) orbitCtrl.desiredTheta += sway - swayPrev;
    swayPrev = sway;
}

// ---- 接到 app.js 的主迴圈
const baseUpdate = updateMasterSimulation, baseAnimate = animateMaster;
updateMasterSimulation = dt => {
    const into = syncToClock();
    baseUpdate(dt);
    updateTour(into);
};
animateMaster = now => {
    if (now && now - lastFrame < FRAME_MS - 4) { requestAnimationFrame(animateMaster); return; }
    lastFrame = now || 0;
    baseAnimate();
};
// 直放把時間放下方，橫放把時間放左側，塔移到剩下的空間
updateViewInsets = () => {
    const w = window.innerWidth, h = window.innerHeight, face = $('clock-face');
    // 用縮放把塔變小，不把鏡頭拉遠：拉到星空球外面，星點會貼在鏡頭前
    camera.zoom = w > h ? 1 : 0.76;
    if (w > h) {
        viewFit = 1.12;
        camera.setViewOffset(w, h, -(face.offsetWidth + 24) / 2, 0, w, h);
    } else {
        viewFit = 1.1;
        camera.setViewOffset(w, h, 0, (h - face.offsetTop) / 2, w, h);
    }
};

// ---- 螢幕保持亮著
let wakeLock = null;
async function keepAwake() {
    if (!('wakeLock' in navigator)) { $('ck-awake').textContent = '這個瀏覽器不能讓螢幕保持亮著，請到系統設定調整自動鎖定。'; return; }
    if (wakeLock || document.visibilityState !== 'visible') return;
    try {
        wakeLock = await navigator.wakeLock.request('screen');
        $('ck-awake').textContent = '螢幕會保持亮著。長時間使用請接上電源。';
        wakeLock.addEventListener('release', () => { wakeLock = null; });
    } catch (e) {
        $('ck-awake').textContent = '點一下畫面，讓螢幕保持亮著；省電模式可能會擋住。';
    }
}

// ---- 點一下叫出按鈕，幾秒後收起
let hideTimer = 0;
function showControls() {
    document.body.classList.add('controls-on');
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
        if (!$('clock-bar').contains(document.activeElement) || !document.activeElement.matches(':focus-visible')) document.body.classList.remove('controls-on');
    }, 6000);
}

window.addEventListener('load', () => {
    if (stopped || !orbitCtrl) return;
    isPlaying = false;
    orbitCtrl.minRadius = 1.6; // 木人很小，近拍要能靠得更近
    if (!playPart) showShot(0); // 剛好在整刻前打開時，鏡頭已經在樞輪
    setTimeout(() => { if (!playPart && performance.now() - lastTouch > 60000) startDemo(); }, 4000); // 開場先演一次，不必等到整刻
    keepAwake();
    showControls();
    document.addEventListener('visibilitychange', keepAwake);
    document.addEventListener('pointerdown', () => { keepAwake(); showControls(); });
    document.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') showControls(); });
    document.addEventListener('focusin', showControls);
    renderer.domElement.addEventListener('wheel', () => { lastTouch = performance.now(); }, { passive: true });

    $('ck-sound').addEventListener('click', () => {
        audioSynth.enabled = !audioSynth.enabled;
        $('ck-sound').textContent = audioSynth.enabled ? '報時聲：開' : '報時聲：關';
        $('ck-sound').setAttribute('aria-pressed', audioSynth.enabled);
        audioSynth.playDrum();
    });
    $('ck-play').addEventListener('click', startDemo);
    $('ck-view').addEventListener('click', () => { demoAt = null; lastTouch = -1e9; tour = false; showShot(shotIdx + 1); syncTour(); });
    $('ck-tour').addEventListener('click', () => { lastTouch = -1e9; tour = !tour; shotAt = performance.now(); swayPrev = null; syncTour(); });
    const root = document.documentElement;
    if (!root.requestFullscreen) $('ck-full').hidden = true;
    else {
        $('ck-full').addEventListener('click', () => { document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen().catch(() => {}); });
        document.addEventListener('fullscreenchange', () => { $('ck-full').textContent = document.fullscreenElement ? '離開全螢幕' : '全螢幕'; });
    }
    function syncTour() {
        $('ck-tour').textContent = tour ? '自動換景：開' : '自動換景：關';
        $('ck-tour').setAttribute('aria-pressed', tour);
    }
    syncTour();
});
