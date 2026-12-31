// 北宋水運儀象臺 3D 互動模型。模擬核心與介面都在這個檔案；依賴 vendor/three.min.js (r128)。
'use strict';
// =========================================================================
// 1. 全域材質字典 MAT
// =========================================================================
const MAT = {};

// =========================================================================
// 2. Web Audio API 古樂器合成器（古銅鐘、清越金鉦、沉穩木鼓 — 零外部音檔依賴）
// =========================================================================
class SongPercussionAudio {
    constructor() {
        this.ctx = null;
        this.enabled = false;
    }
    unlock() {
        if (!this.enabled) return;
        try {
            if (!this.ctx) {
                const AC = window.AudioContext || window.webkitAudioContext;
                if (AC) this.ctx = new AC();
            }
            if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
        } catch (e) { /* 靜默容錯 */ }
    }
    playBell() {
        if (!this.enabled) return;
        this.unlock();
        if (!this.ctx) return;
        const t0 = this.ctx.currentTime;
        [293.66, 587.33, 880.0, 1244.5].forEach((freq, i) => {
            const osc = this.ctx.createOscillator();
            const g = this.ctx.createGain();
            osc.type = i === 0 ? 'sine' : 'triangle';
            osc.frequency.setValueAtTime(freq, t0);
            g.gain.setValueAtTime(0.001, t0);
            g.gain.exponentialRampToValueAtTime(0.28 / (i + 1), t0 + 0.015);
            g.gain.exponentialRampToValueAtTime(0.0008, t0 + 2.2 - i * 0.3);
            osc.connect(g).connect(this.ctx.destination);
            osc.start(t0);
            osc.stop(t0 + 2.3);
        });
    }
    playHandbell() { // 搖鈴：高頻短音連搖四下
        if (!this.enabled) return;
        this.unlock();
        if (!this.ctx) return;
        for (let n = 0; n < 4; n++) {
            const t0 = this.ctx.currentTime + n * 0.13;
            [2093, 3322, 4699].forEach((freq, i) => {
                const osc = this.ctx.createOscillator();
                const g = this.ctx.createGain();
                osc.frequency.value = freq;
                g.gain.setValueAtTime(0.0008, t0);
                g.gain.exponentialRampToValueAtTime(0.09 / (i + 1), t0 + 0.005);
                g.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.32);
                osc.connect(g).connect(this.ctx.destination);
                osc.start(t0);
                osc.stop(t0 + 0.34);
            });
        }
    }
    playGong() { // 金鉦：清亮、帶一點沙聲的銅鑼
        if (!this.enabled) return;
        this.unlock();
        if (!this.ctx) return;
        const t0 = this.ctx.currentTime;
        [523, 789, 1187, 1622].forEach((freq, i) => {
            const osc = this.ctx.createOscillator();
            const g = this.ctx.createGain();
            osc.type = 'triangle';
            osc.frequency.value = freq;
            g.gain.setValueAtTime(0.0008, t0);
            g.gain.exponentialRampToValueAtTime(0.16 / (i + 1), t0 + 0.008);
            g.gain.exponentialRampToValueAtTime(0.0008, t0 + 1.1 - i * 0.18);
            osc.connect(g).connect(this.ctx.destination);
            osc.start(t0);
            osc.stop(t0 + 1.15);
        });
    }
    playDrum() {
        if (!this.enabled) return;
        this.unlock();
        if (!this.ctx) return;
        const t0 = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(165, t0);
        osc.frequency.exponentialRampToValueAtTime(55, t0 + 0.28);
        g.gain.setValueAtTime(0.001, t0);
        g.gain.exponentialRampToValueAtTime(0.42, t0 + 0.008);
        g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.40);
        osc.connect(g).connect(this.ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.42);
    }
}
const audioSynth = new SongPercussionAudio();

// =========================================================================
// 3. 內建自製 SmoothOrbitController（支援滑鼠旋轉/平移/滾輪、手機單雙指捏合與平移）
// =========================================================================
let viewFit = 1; // 面板占掉畫面時，相機要退後的倍率

class SmoothOrbitController {
    constructor(camera, domElement) {
        this.camera = camera;
        this.domElement = domElement;

        this.target = new THREE.Vector3(0.0, 6.2, -0.4);
        this.desiredTarget = this.target.clone();

        const isMobile = window.innerWidth < 768;
        this.theta = 0.62;
        this.phi = 1.24;
        this.radius = isMobile ? 25.5 : 19.8;

        this.desiredTheta = this.theta;
        this.desiredPhi = this.phi;
        this.desiredRadius = this.radius;

        this.minRadius = 3.2;
        this.maxRadius = 46.0;
        this.minPhi = 0.15;
        this.maxPhi = 1.84; // 支援由下往上仰視角度

        this.isDragging = false;
        this.dragMode = 'rotate';
        this.prevX = 0;
        this.prevY = 0;
        this.prevPinchDist = 0;
        this.prevMidX = 0;
        this.prevMidY = 0;

        this._bindEvents();
        this.update(1.0);
    }

    flyTo(posArr, lookArr, mobileScale = 1.18) {
        const isMobile = window.innerWidth < 768;
        const pos = new THREE.Vector3(posArr[0], posArr[1], posArr[2]);
        const look = new THREE.Vector3(lookArr[0], lookArr[1], lookArr[2]);
        const offset = pos.clone().sub(look);
        const dist = Math.max(0.1, offset.length());
        const r = dist * (isMobile ? mobileScale : Math.min(1.3, viewFit));

        this.desiredTarget.copy(look);
        this.desiredRadius = Math.max(this.minRadius, Math.min(this.maxRadius, r));
        this.desiredPhi = Math.max(this.minPhi, Math.min(this.maxPhi, Math.acos(Math.max(-1, Math.min(1, offset.y / dist)))));
        this.desiredTheta = Math.atan2(offset.x, offset.z);
    }

    _bindEvents() {
        const el = this.domElement;
        el.addEventListener('contextmenu', e => e.preventDefault());

        el.addEventListener('mousedown', e => {
            audioSynth.unlock();
            if (e.target !== el) return;
            this.isDragging = true;
            this.dragMode = (e.button === 2 || e.shiftKey) ? 'pan' : 'rotate';
            this.prevX = e.clientX;
            this.prevY = e.clientY;
        });

        window.addEventListener('mousemove', e => {
            if (!this.isDragging) return;
            if (e.buttons === 0) { this.isDragging = false; return; }
            const dx = e.clientX - this.prevX;
            const dy = e.clientY - this.prevY;
            this.prevX = e.clientX;
            this.prevY = e.clientY;
            if (this.dragMode === 'rotate') {
                this.desiredTheta -= dx * 0.0068;
                this.desiredPhi = Math.max(this.minPhi, Math.min(this.maxPhi, this.desiredPhi - dy * 0.0068));
            } else {
                this._pan(dx, dy);
            }
        });

        window.addEventListener('mouseup', () => { this.isDragging = false; });

        el.addEventListener('wheel', e => {
            e.preventDefault();
            const factor = e.deltaY > 0 ? 1.08 : 0.92;
            this.desiredRadius = Math.max(this.minRadius, Math.min(this.maxRadius, this.desiredRadius * factor));
        }, { passive: false });

        el.addEventListener('touchstart', e => {
            audioSynth.unlock();
            if (e.target !== el) return;
            if (e.touches.length === 1) {
                this.isDragging = true;
                this.dragMode = 'rotate';
                this.prevX = e.touches[0].clientX;
                this.prevY = e.touches[0].clientY;
            } else if (e.touches.length === 2) {
                this.isDragging = true;
                this.dragMode = 'pinchPan';
                const t0 = e.touches[0], t1 = e.touches[1];
                this.prevPinchDist = Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY);
                this.prevMidX = (t0.clientX + t1.clientX) * 0.5;
                this.prevMidY = (t0.clientY + t1.clientY) * 0.5;
            }
        }, { passive: false });

        el.addEventListener('touchmove', e => {
            if (!this.isDragging) return;
            e.preventDefault();
            if (e.touches.length === 1 && this.dragMode === 'rotate') {
                const dx = e.touches[0].clientX - this.prevX;
                const dy = e.touches[0].clientY - this.prevY;
                this.prevX = e.touches[0].clientX;
                this.prevY = e.touches[0].clientY;
                this.desiredTheta -= dx * 0.0082;
                this.desiredPhi = Math.max(this.minPhi, Math.min(this.maxPhi, this.desiredPhi - dy * 0.0082));
            } else if (e.touches.length === 2) {
                const t0 = e.touches[0], t1 = e.touches[1];
                const dist = Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY);
                const midX = (t0.clientX + t1.clientX) * 0.5;
                const midY = (t0.clientY + t1.clientY) * 0.5;
                if (this.prevPinchDist > 4) {
                    const scale = this.prevPinchDist / Math.max(4, dist);
                    this.desiredRadius = Math.max(this.minRadius, Math.min(this.maxRadius, this.desiredRadius * scale));
                }
                this._pan(midX - this.prevMidX, midY - this.prevMidY);
                this.prevPinchDist = dist;
                this.prevMidX = midX;
                this.prevMidY = midY;
            }
        }, { passive: false });

        el.addEventListener('touchend', e => {
            if (e.touches.length === 0) {
                this.isDragging = false;
                this.prevPinchDist = 0;
            } else if (e.touches.length === 1) {
                this.dragMode = 'rotate';
                this.prevX = e.touches[0].clientX;
                this.prevY = e.touches[0].clientY;
            }
        });
    }

    _pan(dx, dy) {
        const panSpeed = this.radius * 0.00135;
        const forward = new THREE.Vector3();
        this.camera.getWorldDirection(forward);
        const right = new THREE.Vector3().crossVectors(forward, this.camera.up).normalize();
        const up = new THREE.Vector3().crossVectors(right, forward).normalize();
        this.desiredTarget.addScaledVector(right, -dx * panSpeed);
        this.desiredTarget.addScaledVector(up, dy * panSpeed);
    }

    update(dt) {
        const k = Math.min(1.0, dt * 7.5);
        let dTheta = this.desiredTheta - this.theta;
        while (dTheta > Math.PI) dTheta -= Math.PI * 2;
        while (dTheta < -Math.PI) dTheta += Math.PI * 2;

        this.theta += dTheta * k;
        this.phi += (this.desiredPhi - this.phi) * k;
        this.radius += (this.desiredRadius - this.radius) * k;
        this.target.lerp(this.desiredTarget, k);

        const sinPhi = Math.sin(this.phi);
        this.camera.position.set(
            this.target.x + this.radius * sinPhi * Math.sin(this.theta),
            this.target.y + this.radius * Math.cos(this.phi),
            this.target.z + this.radius * sinPhi * Math.cos(this.theta)
        );
        this.camera.lookAt(this.target);
    }
}

// =========================================================================
// 4. 歷史解說、古天文目標星與時辰名目資料庫
// =========================================================================
const SHICHEN_24 = [
    '子正','丑初','丑正','寅初','寅正','卯初','卯正','辰初','辰正','巳初','巳正','午初',
    '午正','未初','未正','申初','申正','酉初','酉正','戌初','戌正','亥初','亥正','子初'
];
const KE_NAMES = ['初刻', '一刻', '二刻', '三刻', '四刻'];

const TARGET_STARS = {
    antares:    { name: '心宿二(大火)', raDeg: 245, decDeg: -26.0, color: 0xff6b4a },
    vega:       { name: '織女星',       raDeg: 279, decDeg: 38.8,  color: 0xa7ffeb },
    betelgeuse: { name: '參宿四',       raDeg: 88,  decDeg: 7.4,   color: 0xffab40 },
    sun:        { name: '太陽(夏至)', raDeg: 90,  decDeg: 23.57,  color: 0xffe566 }
};

const PRESET_INFO = {
    panorama: { title: '一個水輪，帶動三件事', desc: '塔後的樞輪被水推著一格一格轉，動力先傳到天柱，再分成兩路：一路往上帶動渾儀，一路推動機輪。機輪讓木人報時，軸頂的天輪再帶動渾象。蘇頌在元祐元年（1086）受命籌劃，和韓公廉一起完成。' },
    lowAngle: { title: '從左前方抬頭看', desc: '站在塔前往上看，五層木閣的出簷一層疊一層，門窗後面是一圈圈舉著牌子的報時木人。' },
    escapement: { title: '水怎麼變成「一格一格」', desc: '格叉托住受水壺，等水裝滿。水夠重了，格叉落下，壺側的鐵撥牙擊開關舌，拉動天條；天衡抬起天關和左天鎖，樞輪放過一斗。右天鎖防止輪子倒轉。按「走一斗」慢慢看。' },
    lift: { title: '昇水：用過的水再送上去', desc: '水從受水壺倒進退水壺，流到昇水下壺。人在北邊的木閣上轉動河車，下輪把水舀到上壺，上輪再舀到最高的天河，往東流進天池，經渴烏到平水壺。平水壺的水面固定，注入受水壺的快慢才會一致。' },
    tianzhu: { title: '天柱：把動力送上三層樓', desc: '樞輪軸南端的地轂撥動天柱下輪。天柱中輪推動機輪，機輪軸頂的天輪再帶動渾象；天柱上輪經過天轂帶動渾儀。樞輪轉五十圈，木人輪、渾象和渾儀剛好各轉一圈。' },
    pagoda: { title: '五層木閣：看得到也聽得到的鐘', desc: '第一層三個門，時初東門搖鈴、刻至中門擊鼓、時正西門扣鐘。第二層木人報時初與時正，第三層九十六人報刻，第四層夜裡擊金鉦，第五層報更籌，所以第五層的木人只排在日落到日出這一段。' },
    globe: { title: '渾象：放在室內的星空', desc: '球面畫了二十八宿、赤道和黃道，外圍那一圈木框代表地平線。原書把下半球藏在木櫃裡，這裡把櫃子畫成透明，方便看見整顆球。它和天空同步轉，陰天也能知道現在哪些星在天上。' },
    armillary: { title: '渾儀：瞄準天體的儀器', desc: '外層六合儀固定不動，中層三辰儀跟著天轉，內層四游儀夾著望筒，可以對準目標。屋頂木板能拆開，觀測時才不會擋住天空。' }
};

// =========================================================================
// 5. 全塔總裝三維空間對位常數
// =========================================================================
let scene, camera, renderer, orbitCtrl;
const clock = new THREE.Clock();

// 塔身建築樓層高度基準
const PLINTH_H = 0.42;        // 底部石木台基高度
const MID_SLAB_Y = 5.20;      // 中層渾象密室樓板 Y (底層 Y = 0.42 .. 5.20)
const UPPER_SLAB_Y = 9.00;    // 上層渾儀露臺樓板 Y (中層 Y = 5.20 .. 9.00)
const ROOF_EAVE_Y = 11.55;    // 頂部活動板屋簷口軌道 Y (露臺屋頂 Y = 9.00 .. 13.20)
const TOWER_HALF_W = 2.85;    // 塔身柱網半寬 X = ±2.85
const TOWER_HALF_D = 2.55;    // 塔身柱網半深 Z = ±2.55

// 北宋開封地理緯度 34.8°（北極出地高度）與黃赤交角 23.57°
const LAT_DEG = 34.8;
const LAT_RAD = THREE.MathUtils.degToRad(LAT_DEG);
const POLAR_TILT_X = -(Math.PI / 2 - LAT_RAD); // -55.2°（使局部 +Y 指向北天極：+Y, -Z）
const OBLIQUITY_RAD = THREE.MathUtils.degToRad(23.57);
const POLAR_AXIS_DIR = new THREE.Vector3(0, Math.sin(LAT_RAD), -Math.cos(LAT_RAD)).normalize();

// 系統二：後側樞輪與天衡擒縱室座標（Z = -3.95）
const WHEEL_X = -0.35;        // 微偏左使主軸向前直通左側天柱正交齒輪組
const WHEEL_Y = 3.15;
const WHEEL_Z = -3.95;
const WHEEL_R = 2.22;
const BUCKET_COUNT = 36;
const STEP_ANGLE = (Math.PI * 2) / BUCKET_COUNT; // 每次開鎖 10°

// 系統三：左側貫穿三層的木製「天柱」與三級分支座標
// 天柱立在樞輪正南：樞輪軸南端的地轂直接撥天柱下輪（《新儀象法要》卷下）
const TIANZHU_X = WHEEL_X;
const DAY_NIGHT_Y = 4.87;     // 撥牙機輪在五層木人輪之上、木閣屋頂之下
const GEAR = { jiR: 1.655, midR: 1.655 / 12, lowR: 0.38, diguR: 0.38 * 12 / 50 }; // 機輪 144 牙、天柱中輪 12、天柱下輪 50、地轂 12
const TIANZHU_Z = -Math.sqrt((GEAR.jiR + GEAR.midR) ** 2 - WHEEL_X ** 2);
// 一晝夜一百刻，機輪六百牙：六牙一刻、二十五牙是半個時辰（時初到時正），都是原書的數字。
// 樞輪每刻放過幾斗原書沒有明寫，採土屋榮夫 1993 年的復原設計值 18 斗：一牙三斗、一晝夜 1800 斗、樞輪 50 圈。
const STEPS_PER_KE = 18, KE_PER_DAY = 100, STEPS_PER_HALF = 75, STEPS_PER_DAY = 1800;
const mod = (a, n) => ((a % n) + n) % n;
// 某一斗落在哪個時初／時正（half）、之後第幾刻（sub，0 是時初或時正本身）、那一刻已經過幾斗（into）
function keAt(step) {
    const n = mod(step, STEPS_PER_DAY), half = Math.floor(n / STEPS_PER_HALF), r = n % STEPS_PER_HALF, sub = Math.floor(r / STEPS_PER_KE);
    return { half, sub, into: r % STEPS_PER_KE, len: sub === 4 ? STEPS_PER_HALF - 4 * STEPS_PER_KE : STEPS_PER_KE };
}
const isReport = step => keAt(step).into === 0;
const nextReport = step => { const k = keAt(step); return step - k.into + k.len; };
const strikeKind = step => { const k = keAt(step); return k.sub ? 'drum' : k.half % 2 ? 'handbell' : 'bell'; };

// 系統四：下層五層報時輪閣座標（中央立軸 X=0, Z=0；正面五層斗拱木閣 Z = +2.38）
const PAGODA_LEVELS_Y = [0.95, 1.82, 2.75, 3.65, 4.48]; // F5(底) -> F4 -> F3(密集綠衣環) -> F2 -> F1(頂層三門鐘鼓鉦)
const PAGODA_WHEEL_R = 1.52;
// 各層木輪直徑（由下往上）：夜漏司辰輪八尺、金鉦輪六尺七寸、報刻輪七尺二寸、初正輪七尺三寸、鐘鼓輪六尺七寸
const TIER_R = [8.0, 6.7, 7.2, 7.3, 6.7].map(d => d / 2 * 0.40);
const DOOR_X = 0.4545, DOOR_Z = 1.80; // 頂層三門的間距與木人站位
const FACADE_Z = 1.78;         // 木閣正面牆的位置，緊貼在木輪前方

// 系統五：中層渾象 (Y = 6.95) 與 上層渾儀 (Y = 10.62) 及外圍天穹
const GLOBE_Y = 6.95;
const GLOBE_R = 1.08;
const ARMILLARY_Y = 10.62;
const R_LIUHE = 1.12;
const R_SANCHEN = 0.94;
const R_SIYOU = 0.75;
const SKY_DOME_R = 29.0;

// 互動與模擬狀態變數
let isPlaying = true;
let singleStepActive = false;
let waterSpeed = 1.2;
let shellMode = 0;            // 0: 半剖透視(預設), 1: 全外觀復原, 2: 純骨架機構
let roofOpen = true;
let roofLerp = 1.0;
let showFlowAndLabels = true;
let explodeTarget = 0;
let explodeCurrent = 0;

let cycleProgress = 0;
let stepCount = 0;            // 累計步進次數
let shichenStepOffset = 50;   // 單位是刻，預設午正（一百刻的第五十刻）
let targetJumpOffset = null;
let skyOffset = 0;             // 時鐘頁依日期設定，互動頁維持夏至
let torquePulse = 0;

let activeStarKey = 'sun';
let currentAimRA = 90;
let currentAimPD = 66.43;

// 擊樂揮臂計時器
const strikeTimers = { handbell: 0, drum: 0, bell: 0, gong: 0 };
let f4GongArm;

// 總裝模組化群組（支援全塔立體 CAD 爆炸分解）
const groups = {
    towerCoreFrame: new THREE.Group(),    // 通天方柱、樓板、V字叉手斜撐、台基與斜坡踏道
    shellLeftWall: new THREE.Group(),     // 左側十字海棠格眼木障外牆 (-X)
    shellRightWall: new THREE.Group(),    // 右側十字海棠格眼木障外牆 (+X)
    shellFrontWings: new THREE.Group(),   // 正面左右兩翼十字格眼木障牆 (+Z 兩翼，還原《新儀象法要》原圖)
    shellRearWall: new THREE.Group(),     // 後側格眼隔牆 (-Z)
    slidingRoof: new THREE.Group(),       // 頂層九段式活動板屋 (+Y 分解)
    waterLift: new THREE.Group(),         // 昇水上下輪、河車、天河
    rearWaterwheel: new THREE.Group(),    // 後側樞輪、天池平水壺與天衡擒縱架 (-Z 分解)
    leftTianZhu: new THREE.Group(),       // 左側木製天柱與三層實齒傳動系 (-X 分解)
    pagodaWheels: new THREE.Group(),      // 下層中央五層司辰木人輪
    pagodaFacade: new THREE.Group(),      // 正面五層宋式斗拱飛簷木閣門樓 (+Z 分解)
    midGlobeBox: new THREE.Group(),       // 中層渾象地平水跌木櫃
    midGlobeSphere: new THREE.Group(),    // 中層渾象星官球與72齒赤道牙輪 (+Y 分解)
    upperDragonsLiuHe: new THREE.Group(), // 上層四龍柱雲座與外層六合儀
    upperSanChen: new THREE.Group(),      // 上層中層三辰儀 (沿 34.8° 極軸抽離)
    upperSiYou: new THREE.Group(),        // 上層內層四游儀與青銅窺管 (沿 34.8° 極軸抽離)
    skyAndBeams: new THREE.Group(),       // 天穹星野、追星視線光束與雙層同步連線
    powerFlow: new THREE.Group(),         // 五色動力流光粒子
    cadGuides: new THREE.Group()          // 金色 CAD 爆炸分解裝配導引虛線
};

// 動態機械組件參考
let wheelRotor, bucketWaterInstanced;
const bucketDummy = new THREE.Object3D();
let shuHengPivot, guanShePivot, tianHengPivot, tianTiaoRod, leftLockPivot, rightLockPivot, tianGuanHang;
let shuQuanHang, tianQuanHang, lockChain; // 配重的吊索，與天衡提起左天鎖的鐵鏈
let waterDropPoints, splashPoints;

let horizDriveShaft, tianZhuRotor, tianAxisShaft, upperSlantShaft;
let pagodaCentralRotor;
let f1HandbellArm, f1DrumArm, f1BellArm;
const strikeInst = {};         // 會擺動的鐘與鈴
const soundWaveRings = [];

let globeRotor, sanChenRotor, siYouRotor, sightTubePivot, skyDomeRotor;
const globeStarBeads = {};
const skyStarBeads = {};
const roofPanelsL = [];
const roofPanelsR = [];
let roofRidgeCap;

let sightBeamLine, sightBeamCone, targetReticle, dualSyncLine;
const flowPaths = [];
const cadLineList = [];

// 3D 空間互動標註點（Hotspots）
const HOTSPOTS = [
    { id: 'armillary',  label: '活動屋頂', color: '#f3cf82', pos: new THREE.Vector3(2.2, 12.2, 1.2),  grp: 'slidingRoof' },
    { id: 'armillary',  label: '渾儀', color: '#4db6ac', pos: new THREE.Vector3(1.15, 10.7, 0.8), grp: 'upperSanChen' },
    { id: 'globe',      label: '渾象', color: '#c084fc', pos: new THREE.Vector3(1.05, 7.2, 0.9),  grp: 'midGlobeSphere' },
    { id: 'tianzhu',    label: '天柱', color: '#38bdf8', pos: new THREE.Vector3(TIANZHU_X, 4.2, TIANZHU_Z), grp: 'leftTianZhu' },
    { id: 'pagoda',     label: '報時木閣', color: '#10b981', pos: new THREE.Vector3(0.0, 2.95, 2.0), grp: 'pagodaFacade' },
    { id: 'lift',       label: '昇水', color: '#60a5fa', pos: new THREE.Vector3(2.3, 5.0, WHEEL_Z - 1.4), grp: 'rearWaterwheel' },
    { id: 'escapement', label: '樞輪與擒縱', color: '#f97316', pos: new THREE.Vector3(1.85, 4.6, WHEEL_Z), grp: 'rearWaterwheel' }
];
const hotspotDOMs = [];

// =========================================================================
// 6. 程式化 Canvas 紋理生成與集中式 MAT 材質庫
// =========================================================================
function genWoodTexture(baseHex, grainHex) {
    const c = document.createElement('canvas');
    c.width = 512 * 2; c.height = 512 * 2;
    const ctx = c.getContext('2d');
    ctx.scale(2, 2);
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 95; i++) {
        const y = Math.random() * 512;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(170, y + (Math.random() - 0.5) * 14, 340, y + (Math.random() - 0.5) * 14, 512, y);
        ctx.strokeStyle = grainHex;
        ctx.globalAlpha = 0.22;
        ctx.lineWidth = 1 + Math.random() * 2.4;
        ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    return tex;
}

// 《新儀象法要》「十字海棠格眼木障板」貼圖
function genCrossLatticePanelTexture() {
    const c = document.createElement('canvas');
    c.width = 512 * 2; c.height = 512 * 2;
    const ctx = c.getContext('2d');
    ctx.scale(2, 2);

    // 深胡桃木邊框底色
    ctx.fillStyle = '#4a2c16';
    ctx.fillRect(0, 0, 512, 512);

    const cols = 2, rows = 2;
    const cw = 512 / cols, ch = 512 / rows;
    for (let r = 0; r < rows; r++) {
        for (let k = 0; k < cols; k++) {
            const x = k * cw, y = r * ch;
            // 內凹框線
            ctx.fillStyle = '#381f0e';
            ctx.fillRect(x + 12, y + 12, cw - 24, ch - 24);

            // 宋式海棠十字白木雕花格心
            ctx.fillStyle = '#5c361b';
            ctx.fillRect(x + 22, y + 22, cw - 44, ch - 44);

            const cx = x + cw * 0.5, cy = y + ch * 0.5;
            ctx.fillStyle = '#dfd2bc';
            // 繪製優雅十字海棠紋
            ctx.beginPath();
            ctx.roundRect ? ctx.roundRect(cx - 18, cy - 76, 36, 152, 12) : ctx.fillRect(cx - 18, cy - 76, 36, 152);
            ctx.fill();
            ctx.beginPath();
            ctx.roundRect ? ctx.roundRect(cx - 76, cy - 18, 152, 36, 12) : ctx.fillRect(cx - 76, cy - 18, 152, 36);
            ctx.fill();

            // 中央海棠銅釘花心
            ctx.fillStyle = '#b88940';
            ctx.beginPath();
            ctx.arc(cx, cy, 11, 0, Math.PI * 2);
            ctx.fill();

            // 金色細內線框
            ctx.strokeStyle = '#9e7339';
            ctx.lineWidth = 3;
            ctx.strokeRect(x + 20, y + 20, cw - 40, ch - 40);
        }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    return tex;
}

// 右下角「斜坡磚紋木台基」貼圖 (512x512)
function genSlopedBrickTexture() {
    const c = document.createElement('canvas');
    c.width = 512 * 2; c.height = 512 * 2;
    const ctx = c.getContext('2d');
    ctx.scale(2, 2);
    ctx.fillStyle = '#b98552';
    ctx.fillRect(0, 0, 512, 512);
    const rows = 10, cols = 4;
    const rh = 512 / rows, cw = 512 / cols;
    for (let r = 0; r < rows; r++) {
        const off = (r % 2) * (cw * 0.5);
        for (let k = -1; k <= cols; k++) {
            const x = k * cw + off, y = r * rh;
            const s = 172 + Math.floor(Math.random() * 28);
            ctx.fillStyle = `rgb(${s}, ${Math.floor(s * 0.68)}, ${Math.floor(s * 0.40)})`;
            ctx.fillRect(x + 2, y + 2, cw - 4, rh - 4);
            ctx.strokeStyle = '#593719';
            ctx.lineWidth = 3;
            ctx.strokeRect(x + 1.5, y + 1.5, cw - 3, rh - 3);
        }
    }
    return new THREE.CanvasTexture(c);
}

// 司辰木人黃底朱頂黑字書法木牌圖集 (512x512, 8x4 = 32 格精選時辰與刻更牌，極省行動端記憶體)
const PLAQUE_COLS = 8, PLAQUE_ROWS = 6, PLAQUE_COUNT = 42;
function genPlaqueAtlasTexture() {
    const c = document.createElement('canvas');
    c.width = 512 * 2; c.height = 768 * 2;
    const ctx = c.getContext('2d');
    ctx.scale(2, 2);
    ctx.fillStyle = '#a9693c';
    ctx.fillRect(0, 0, 512, 768);

    const cw = 512 / PLAQUE_COLS, ch = 768 / PLAQUE_ROWS;
    const texts = [
        ...SHICHEN_24,
        '初一刻','初二刻','初三刻','初四刻','正一刻','正二刻','正三刻','正四刻',
        '一更','二更','三更','四更','五更','日入','昏','待旦','曉','日出'
    ];

    for (let i = 0; i < PLAQUE_COUNT; i++) {
        const col = i % PLAQUE_COLS, row = Math.floor(i / PLAQUE_COLS);
        const x = col * cw, y = row * ch;

        // 原木牌面：直向木紋、深色邊框
        ctx.fillStyle = '#c07a48';
        ctx.fillRect(x, y, cw, ch);
        for (let g = 0; g < 9; g++) {
            ctx.fillStyle = g % 2 ? 'rgba(90,45,18,.16)' : 'rgba(240,185,130,.18)';
            ctx.fillRect(x + ((g * 37 + i * 11) % 60), y, 1 + (g % 3), ch);
        }
        ctx.strokeStyle = '#7a4522';
        ctx.lineWidth = 3;
        ctx.strokeRect(x + 4, y + 4, cw - 8, ch - 8);

        const chars = texts[i].split('');
        ctx.fillStyle = '#080504';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const fs = chars.length <= 2 ? 40 : 33;
        ctx.font = `bold ${fs}px "Songti TC", "Noto Serif TC", serif`;
        const availH = ch - 22;
        chars.forEach((chStr, ci) => {
            ctx.fillText(chStr, x + cw * 0.5, y + 11 + (availH / chars.length) * (ci + 0.5));
        });
    }
    return new THREE.CanvasTexture(c);
}

// 中層渾象 1024×512 三垣二十八宿古星圖貼圖
function genCelestialStarMapTexture() {
    const W = 1024, H = 512, K = 4; // 4096×2048
    const c = document.createElement('canvas');
    c.width = W * K; c.height = H * K;
    const ctx = c.getContext('2d');
    ctx.scale(K, K);
    const X = ra => ra / 360 * W, Y = dec => (90 - dec) / 180 * H;
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#0c1d2c'); grad.addColorStop(0.5, '#14324a'); grad.addColorStop(1, '#0c1d2c');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // 銀河：以銀道面換算赤經赤緯，疊出柔和的光帶
    const D = Math.PI / 180, pole = [192.86 * D, 27.13 * D];
    for (let l = 0; l < 360; l += 1.5) {
        const a = (l - 32.93) * D;
        const dec = Math.asin(Math.cos(pole[1]) * Math.sin(a));
        const ra = Math.atan2(Math.cos(a), -Math.sin(a) * Math.sin(pole[1])) + pole[0];
        const x = X(((ra / D) % 360 + 360) % 360), y = Y(dec / D), w = Math.min(4, 1 / Math.cos(dec));
        for (const dx of [-W, 0, W]) {
            const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 24);
            g.addColorStop(0, `rgba(150,195,220,${(0.010 + 0.012 * Math.abs(Math.sin(l * 0.21) * Math.sin(l * 0.083 + 1))).toFixed(4)})`); g.addColorStop(1, 'rgba(170,215,235,0)');
            ctx.save(); ctx.translate(x + dx, y); ctx.scale(w, 1); ctx.fillStyle = g; ctx.fillRect(-24, -24, 48, 48); ctx.restore();
        }
    }
    const path = (pts, color, width) => {
        ctx.strokeStyle = color; ctx.lineWidth = width;
        for (const dx of [-W, 0, W]) {
            ctx.beginPath();
            let prev = null;
            for (let i = 0; i < pts.length; i += 2) {
                let ra = pts[i];
                if (prev !== null) { while (ra - prev > 180) ra -= 360; while (ra - prev < -180) ra += 360; }
                prev = ra;
                if (i) ctx.lineTo(X(ra) + dx, Y(pts[i + 1])); else ctx.moveTo(X(ra) + dx, Y(pts[i + 1]));
            }
            ctx.stroke();
        }
    };
    ctx.lineJoin = 'round';
    // 赤道與黃道
    path([0, 0, 180, 0, 359.9, 0], 'rgba(212,168,83,.8)', 1);
    const ecl = [];
    for (let l = 0; l <= 360; l += 3) ecl.push(Math.atan2(Math.sin(l * D) * Math.cos(OBLIQUITY_RAD), Math.cos(l * D)) / D, Math.asin(Math.sin(l * D) * Math.sin(OBLIQUITY_RAD)) / D);
    path(ecl, 'rgba(255,168,68,.85)', 1);
    // 其他星官淡線；二十八宿、三垣、北斗亮線
    SKY_LINES.forEach(l => path(l, 'rgba(160,200,215,.42)', 0.55));
    SKY_MAIN.forEach(l => path(l, 'rgba(255,214,120,.95)', 1.1));
    for (let i = 0; i < SKY_STARS.length; i += 3) {
        const dec = SKY_STARS[i + 1], m = SKY_STARS[i + 2], r = Math.max(0.4, 2.3 - m * 0.36);
        ctx.fillStyle = m < 3 ? '#fff6d8' : 'rgba(240,226,190,.85)';
        ctx.beginPath();
        ctx.ellipse(X(SKY_STARS[i]), Y(dec), r / Math.max(0.15, Math.cos(dec * D)), r, 0, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    SKY_LABELS.forEach(([name, ra, dec]) => {
        ctx.save();
        ctx.translate(X(ra), Y(dec) - 9);
        ctx.scale(1 / Math.max(0.3, Math.cos(dec * D)), 1);
        ctx.font = `bold ${name.length > 1 ? 11 : 13}px "Songti TC", "Noto Serif TC", serif`;
        ctx.strokeStyle = '#0c1d2c'; ctx.lineWidth = 3; ctx.strokeText(name, 0, 0);
        ctx.fillStyle = name.length === 3 ? '#8fe3ee' : '#fff2cc'; ctx.fillText(name, 0, 0);
        ctx.restore();
    });
    return new THREE.CanvasTexture(c);
}

function initMaterials() {
    const woodDarkTex = genWoodTexture('#5e3a1e', '#291508');
    const latticeWallTex = genCrossLatticePanelTexture();
    latticeWallTex.repeat.set(2, 3);
    const wingLatticeTex = genCrossLatticePanelTexture();
    wingLatticeTex.repeat.set(1, 3);
    const brickRampTex = genSlopedBrickTexture();
    const plaqueAtlasTex = genPlaqueAtlasTexture();
    const starGlobeTex = genCelestialStarMapTexture();

    // 建築木構與十字格眼木障材質
    const teak = realWood();
    MAT.timberWarm = teak(REAL_TINT.panel);
    MAT.timberDark = teak(REAL_TINT.frame);
    MAT.latticeSide = new THREE.MeshStandardMaterial({
        map: latticeWallTex, roughness: 0.65, metalness: 0.05, transparent: true, opacity: 0.24
    });
    MAT.latticeWing = new THREE.MeshStandardMaterial({
        map: wingLatticeTex, roughness: 0.65, metalness: 0.05
    });
    MAT.brickSlope = new THREE.MeshStandardMaterial({ map: brickRampTex, roughness: 0.60, metalness: 0.05 });
    MAT.roofTile = new THREE.MeshStandardMaterial({ color: 0x32363c, roughness: 0.60, metalness: 0.18 });
    MAT.redLacquer = teak(REAL_TINT.dark);

    // 金屬、青銅、鍛鐵與鎏金材質
    MAT.forgedIron = new THREE.MeshStandardMaterial({ color: 0x8d9196, roughness: 0.42, metalness: 0.95 });
    MAT.rope = new THREE.MeshStandardMaterial({ color: 0xa8895a, roughness: 0.9, metalness: 0 });
    MAT.castIron = new THREE.MeshStandardMaterial({ color: 0x4b4d50, roughness: 0.55, metalness: 0.9 });
    MAT.agedBronze = new THREE.MeshStandardMaterial({ color: 0xb08a4c, roughness: 0.38, metalness: 1 });
    MAT.patinaBronze = new THREE.MeshStandardMaterial({ color: 0x8f7a48, roughness: 0.42, metalness: 1 });
    MAT.gildedGold = new THREE.MeshStandardMaterial({ color: 0xd9b063, roughness: 0.30, metalness: 1 });

    // 司辰木人彩繪與書法木牌圖集材質
    MAT.robeGreen = new THREE.MeshStandardMaterial({ color: 0x256347, roughness: 0.55, metalness: 0.05 });
    MAT.baseBronze = new THREE.MeshStandardMaterial({ color: 0x6b5534, roughness: 0.48, metalness: 0.9 });
    MAT.collar = new THREE.MeshStandardMaterial({ color: 0xf0e6d2, roughness: 0.7 });
    MAT.roofRidge = new THREE.MeshStandardMaterial({ color: 0x4a4f55, roughness: 0.55, metalness: 0.12 });
    MAT.figurePaint = new THREE.MeshStandardMaterial({ map: loadPaintTexture(), vertexColors: true, roughness: 0.62, metalness: 0.03 });
    MAT.robeRed = new THREE.MeshStandardMaterial({ color: 0xb83b2b, roughness: 0.54, metalness: 0.05 });
    MAT.robePurple = new THREE.MeshStandardMaterial({ color: 0x6b3f86, roughness: 0.54, metalness: 0.05 });
    MAT.futouBlack = new THREE.MeshStandardMaterial({ color: 0x1b1a19, roughness: 0.48, metalness: 0.10 });
    MAT.skinWood = new THREE.MeshStandardMaterial({ color: 0xe3be98, roughness: 0.52, metalness: 0.03 });
    MAT.plaqueAtlas = new THREE.MeshStandardMaterial({ map: plaqueAtlasTex, roughness: 0.42, metalness: 0.06 });

    // 水體與中上層天文儀器材質
    MAT.water = new THREE.MeshStandardMaterial({
        color: 0x4cc9f0, transparent: true, opacity: 0.78, roughness: 0.12, metalness: 0.08
    });
    MAT.globeCabinet = new THREE.MeshStandardMaterial({
        map: woodDarkTex, transparent: true, opacity: 0.28, roughness: 0.62, metalness: 0.06
    });
    MAT.celestialGlobe = new THREE.MeshStandardMaterial({
        map: starGlobeTex, roughness: 0.55, metalness: 0.08
    });
}

// =========================================================================
// 7. 共用參數化實齒齒輪生成函式 createExtrudedGear
// =========================================================================
function createExtrudedGear({
    teeth = 20, module = 0.048, thickness = 0.13, boreR = 0.10,
    spokeCount = 5, isCrown = false, crownDir = 1, hollowR = 0, material = null
}) {
    const mat = material || MAT.agedBronze;
    const pitchR = 0.5 * module * teeth;
    const outerR = isCrown ? (pitchR + module * 0.55) : (pitchR + module * 0.90);
    const rootR = isCrown ? (pitchR - module * 0.55) : Math.max(boreR + 0.04, pitchR - module * 1.10);
    const step = (Math.PI * 2) / teeth;

    const grp = new THREE.Group();
    const shape = new THREE.Shape();

    if (isCrown) {
        shape.absarc(0, 0, outerR, 0, Math.PI * 2, false);
    } else {
        for (let i = 0; i < teeth; i++) {
            const a = i * step;
            const pts = [
                [a - step * 0.36, rootR],
                [a - step * 0.22, pitchR],
                [a - step * 0.12, outerR],
                [a + step * 0.12, outerR],
                [a + step * 0.22, pitchR],
                [a + step * 0.36, rootR]
            ];
            pts.forEach(([ang, rad], idx) => {
                const x = Math.cos(ang) * rad, y = Math.sin(ang) * rad;
                if (i === 0 && idx === 0) shape.moveTo(x, y);
                else shape.lineTo(x, y);
            });
        }
        shape.closePath();
    }

    if (hollowR > boreR) {
        const h = new THREE.Path();
        h.absarc(0, 0, hollowR, 0, Math.PI * 2, true);
        shape.holes.push(h);
    } else {
        const bh = new THREE.Path();
        bh.absarc(0, 0, boreR, 0, Math.PI * 2, true);
        shape.holes.push(bh);

        const hubR = boreR * 1.85;
        const rimIn = rootR - module * 1.3;
        if (spokeCount >= 3 && rimIn - hubR > 0.08) {
            const ws = (Math.PI * 2) / spokeCount;
            for (let s = 0; s < spokeCount; s++) {
                const a0 = s * ws + 0.18, a1 = (s + 1) * ws - 0.18;
                if (a1 - a0 > 0.12) {
                    const wh = new THREE.Path();
                    wh.moveTo(Math.cos(a0) * hubR, Math.sin(a0) * hubR);
                    wh.absarc(0, 0, rimIn, a0, a1, false);
                    wh.absarc(0, 0, hubR, a1, a0, true);
                    shape.holes.push(wh);
                }
            }
        }
    }

    const geo = new THREE.ExtrudeGeometry(shape, {
        depth: thickness, bevelEnabled: true,
        bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 1, curveSegments: 12
    });
    geo.translate(0, 0, -thickness * 0.5);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    grp.add(mesh);

    if (isCrown) {
        const pegGeo = bevelBox(module * 1.35, module * 1.15, module * 1.85);
        for (let i = 0; i < teeth; i++) {
            const a = i * step;
            const peg = new THREE.Mesh(pegGeo, MAT.gildedGold);
            peg.position.set(Math.cos(a) * pitchR, Math.sin(a) * pitchR, crownDir * (thickness * 0.5 + module * 0.8));
            peg.rotation.z = a;
            grp.add(peg);
        }
    }

    if (hollowR <= boreR) {
        const hubBoss = new THREE.Mesh(
            new THREE.CylinderGeometry(boreR * 1.6, boreR * 1.7, thickness * 1.45, 16),
            MAT.castIron
        );
        hubBoss.rotation.x = Math.PI / 2;
        grp.add(hubBoss);
    }
    return grp;
}

// =========================================================================
// 8. 五大總裝子系統建構函式
// =========================================================================

// -------------------------------------------------------------------------
// 系統一：宋代重簷木構塔樓、斜坡磚紋台基、十字海棠格眼木障與九段活動板屋
// -------------------------------------------------------------------------
function buildSystem1_SongTowerAndRoof() {
    scene.add(
        groups.towerCoreFrame,
        groups.shellLeftWall,
        groups.shellRightWall,
        groups.shellFrontWings,
        groups.shellRearWall,
        groups.slidingRoof
    );

    // 塔身、門板、欄杆、屋板的外形在 real/tower.glb，這裡只建立會動的群組
    for (let s = 0; s < 4; s++) {
        [[-1, roofPanelsL], [1, roofPanelsR]].forEach(([side, list]) => {
            const grp = new THREE.Group();
            grp.position.set(side * 0.04, ROOF_EAVE_Y + 0.76, 0);
            groups.slidingRoof.add(grp);
            list.push({ grp, idx: s });
        });
    }
    roofRidgeCap = new THREE.Group();
    roofRidgeCap.position.set(0, ROOF_EAVE_Y + 0.85, 0);
    groups.slidingRoof.add(roofRidgeCap);
}

// -------------------------------------------------------------------------
// 系統二：後側 36 輻樞輪受水壺與「天衡」四階段擒縱機構（採用 InstancedMesh 渲染）
// -------------------------------------------------------------------------
// 開口木斗：底板加四片側板，看得到裡面的水
function openBucketGeometry(w, h, d, t) {
    const parts = [
        [w, t, d, 0, -(h - t) / 2, 0], [t, h - t, d, -(w - t) / 2, t / 2, 0], [t, h - t, d, (w - t) / 2, t / 2, 0],
        [w - 2 * t, h - t, t, 0, t / 2, -(d - t) / 2], [w - 2 * t, h - t, t, 0, t / 2, (d - t) / 2]
    ].map(([a, b, c, x, y, z]) => bevelBox(a, b, c).toNonIndexed().translate(x, y, z));
    const geo = new THREE.BufferGeometry();
    ['position', 'normal', 'uv'].forEach(k => geo.setAttribute(k, new THREE.BufferAttribute(
        Float32Array.from(parts.flatMap(g => Array.from(g.attributes[k].array))), parts[0].attributes[k].itemSize)));
    return geo;
}

// 用吊索把鐵權掛在槓桿下：掛點在群組原點，擺動時吊索保持垂直
function hangWeight(lever, x, drop, r0, r1, h) {
    const g = new THREE.Group();
    g.position.set(x, 0, 0);
    const strap = new THREE.Mesh(bevelBox(0.05, 0.135, 0.135), MAT.forgedIron);
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, drop, 8), MAT.rope);
    rope.position.y = -drop / 2;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.011, 8, 20), MAT.forgedIron);
    ring.position.y = -drop;
    const w = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, 28), MAT.castIron);
    w.position.y = -drop - 0.03 - h / 2;
    w.castShadow = true;
    g.add(strap, rope, ring, w);
    lever.add(g);
    return g;
}

// 擒縱各軸的位置，都以樞輪軸心為原點
const ESC = {
    fork: [2.77, 0.10], she: [2.82, -0.16], tiao: [-0.20, 0.027],
    heng: [1.75, 2.80], tiaoArm: 0.87, guanArm: 1.575, chainArm: 0.75,
    lock: [1.978, 2.121], lockTip: [0.926, 2.203]
};
// 一斗的動作：回傳樞輪轉過的比例、格叉、關舌的角度（弧度）與右天鎖抬起的角度
function escapementPose(p) {
    const ease = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
    const creep = 0.25;                                   // 格叉落下時，樞輪先沉 2.5°，被天關擋住
    let wheel = 0, fork, she;
    if (p < 0.48) { fork = 0.03 * p / 0.48; she = 0; }
    else if (p < 0.56) { const t = ease((p - 0.48) / 0.08); wheel = creep * t; fork = 0.03 + 0.20 * t; she = 0.12 * t; }
    else if (p < 0.63) { const t = ease((p - 0.56) / 0.07); wheel = creep; fork = 0.23; she = 0.12 + 0.63 * t; }
    else {
        const t = (p - 0.63) / 0.22;
        wheel = t < 1 ? creep + (1 - creep) * (1 - Math.pow(1 - t, 2.6)) : 1;
        fork = t < 0.45 ? 0.23 + 0.39 * ease(t / 0.25) : 0.62 * (1 - ease((t - 0.45) / 0.40));
        she = 0.75 * (1 - ease((t - 0.55) / 0.75));
    }
    const pawl = 0.14 * ease((wheel - 0.45) / 0.22) * (1 - ease((wheel - 0.84) / 0.08));
    const drop = ESC.tiao[1] - (ESC.tiao[1] * Math.cos(she) - ESC.tiao[0] * -Math.sin(she));
    return { wheel, fork, she, pawl, drop, heng: Math.asin(drop / ESC.tiaoArm) };
}

// 水從哪裡來：退水壺→昇水下壺→昇水下輪→昇水上壺→昇水上輪→天河→天池→渴烏→平水壺→渴烏→受水壺
// 天池、平水壺在樞輪東側，平水壺在天池之南；昇水上輪和河車同軸，河車的撥牙推下輪的距，兩輪轉向相反
const LIFT = { upX: 1.50, upY: 3.80, lowX: 2.89, lowY: 1.65, upZ: WHEEL_Z - 1.22, cheZ: WHEEL_Z - 1.72, lowZ: WHEEL_Z - 1.96, r: 1.22, pitch: Math.hypot(1.39, 2.15) / 2, flatX: 3.78, poolX: 3.62, poolZ: WHEEL_Z - 0.98 };
let liftUpper, liftLower;
// 河車在接觸方向 δ 上，下輪的距要落在牙縫中：下輪相位＝δ＋π＋半齒－（牙相位）
const LIFT_PHASE = (() => { const d = Math.atan2(LIFT.lowY - LIFT.upY, LIFT.lowX - LIFT.upX), p = Math.PI / 8; return mod(d + Math.PI + p / 2 + (d % p), p); })();
function buildWaterLift() {
    let part = ''; // 零件歸屬，檢查有沒有互相穿過時用
    const add = (parent, geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.name = part; m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
    // 開口水槽：底板加四片側板，水面在邊緣下方
    // open 是接水的缺口：{ E: true } 整面不做；{ N: [中心, 寬] } 只在那一段開口
    const tank = (parent, x, y0, z, w, h, d, level, mat = MAT.timberWarm, open = {}) => {
        const t = 0.05, wy = y0 + h * level;
        add(parent, bevelBox(w, t, d), mat, x, y0 + t / 2, z);
        const wall = (side, len, put) => { // put(沿牆位置, 長度, 高, 材質, y)
            const o = open[side], mid = side === 'E' || side === 'W' ? z : x;
            if (o === undefined) put(mid, len, h, mat, y0 + h / 2);
            else {
                const lo = o === true ? mid - len / 2 : o[0] - o[1] / 2, hi = o === true ? mid + len / 2 : o[0] + o[1] / 2;
                [[mid - len / 2, lo], [hi, mid + len / 2]].forEach(([p, q]) => { if (q - p > 0.015) put((p + q) / 2, q - p, h, mat, y0 + h / 2); });
                put((lo + hi) / 2, hi - lo, 0.02, MAT.water, wy);
            }
        };
        [['W', -1], ['E', 1]].forEach(([s, k]) => wall(s, d - 2 * t, (p, l, hh, m, y) => add(parent, m === MAT.water ? new THREE.BoxGeometry(t, hh, l) : bevelBox(t, hh, l), m, x + k * (w - t) / 2, y, p)));
        [['N', -1], ['S', 1]].forEach(([s, k]) => wall(s, w - 2 * t, (p, l, hh, m, y) => add(parent, m === MAT.water ? new THREE.BoxGeometry(l, hh, t) : bevelBox(l, hh, t), m, p, y, z + k * (d - t) / 2)));
        [-1, 1].forEach(a => [-1, 1].forEach(b => add(parent, bevelBox(t, h, t), mat, x + a * (w - t) / 2, y0 + h / 2, z + b * (d - t) / 2)));
        add(parent, new THREE.BoxGeometry(w - 2 * t, 0.02, d - 2 * t), MAT.water, x, wy, z);
    };
    const legs = (parent, x, z, w, d, top, n = 2) => {
        [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => add(parent, bevelBox(0.13, top, 0.13), MAT.timberDark, x + a * w / 2, top / 2, z + b * d / 2));
        for (let q = 1; q <= n; q++) [-1, 1].forEach(k => {
            add(parent, bevelBox(w, 0.09, 0.08), MAT.timberWarm, x, top * q / n - 0.05, z + k * d / 2);
            add(parent, bevelBox(0.08, 0.09, d), MAT.timberWarm, x + k * w / 2, top * q / n - 0.05, z);
        });
    };
    const pipe = (parent, pts, r) => { const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), 24, r, 10), MAT.agedBronze); m.castShadow = true; parent.add(m); };
    const W = groups.rearWaterwheel, L = groups.waterLift, k = LIFT;
    W.add(L);

    // 平水壺：在樞輪正東，水面固定，渴烏往西注入受水壺
    part = '平水壺';
    legs(W, k.flatX, WHEEL_Z, 0.74, 0.74, 3.50);
    tank(W, k.flatX, 3.50, WHEEL_Z, 0.90, 0.60, 0.90, 0.78);
    pipe(W, [[k.flatX - 0.30, 3.80, WHEEL_Z], [k.flatX - 0.52, 3.86, WHEEL_Z], [2.6, 3.78, WHEEL_Z], [2.06, 3.70, WHEEL_Z], [1.99, 3.60, WHEEL_Z]], 0.045);
    // 天池：在平水壺北側、位置較高
    part = '天池';
    legs(W, k.poolX, k.poolZ, 0.94, 0.76, 4.15);
    tank(W, k.poolX, 4.15, k.poolZ, 1.10, 0.80, 0.98, 0.82);
    pipe(W, [[k.poolX, 4.50, k.poolZ + 0.34], [k.poolX, 5.02, k.poolZ + 0.42], [k.poolX, 4.95, k.poolZ + 0.62], [k.poolX, 4.30, k.poolZ + 0.88], [k.poolX, 3.90, k.poolZ + 0.92]], 0.045);

    // 受水的水柱
    const dropGeo = new THREE.BufferGeometry(), dropPos = new Float32Array(28 * 3);
    for (let i = 0; i < 28; i++) { dropPos[i * 3] = 1.98; dropPos[i * 3 + 1] = 3.58 - i / 28 * 0.36; dropPos[i * 3 + 2] = WHEEL_Z; }
    dropGeo.setAttribute('position', new THREE.BufferAttribute(dropPos, 3));
    waterDropPoints = new THREE.Points(dropGeo, new THREE.PointsMaterial({ color: 0x8be9ff, size: 0.08, transparent: true, opacity: 0.88 }));
    W.add(waterDropPoints);

    // 退水壺在樞輪下，北邊開竅，水流進昇水下壺
    part = '退水壺';
    tank(W, WHEEL_X + 0.2, 0.05, WHEEL_Z, 4.4, 0.52, 0.80, 0.70, MAT.timberDark, { N: [1.62, 0.20] });
    tank(L, 1.62, 0.05, (WHEEL_Z - 0.40 + k.lowZ + 0.39) / 2, 0.30, 0.42, Math.abs(k.lowZ + 0.39 - (WHEEL_Z - 0.40)), 0.86, MAT.timberDark, { N: true, S: true });
    part = '昇水下壺';
    tank(L, k.lowX - 0.28, 0.05, k.lowZ, 3.30, 0.80, 0.78, 0.46, MAT.timberDark, { S: [1.62, 0.20] });
    // 昇水上壺
    part = '昇水上壺';
    tank(L, k.upX, 2.20, k.upZ, 2.70, 0.50, 0.42, 0.80, MAT.timberDark);
    [-1.05, 1.05].forEach(d => add(L, bevelBox(0.13, 2.20, 0.30), MAT.timberDark, k.upX + d, 1.10, k.upZ));
    // 下輪把水送到西邊，經斜槽流進上壺
    part = '斜槽';
    const chute = add(L, bevelBox(0.30, 0.04, 0.36), MAT.timberWarm, k.lowX - 0.31, 2.722, k.upZ - 0.24);
    chute.rotation.x = 0.06;
    [-0.14, 0.14].forEach(d => { add(L, bevelBox(0.02, 0.09, 0.36), MAT.timberWarm, k.lowX - 0.31 + d, 2.755, k.upZ - 0.24).rotation.x = 0.06; });
    part = '天河';
    add(L, bevelBox(0.50, 0.07, 0.08), MAT.timberDark, 2.50, 2.672, k.upZ - 0.28); // 托住斜槽
    // 天河：在上輪頂旁邊，往東再折向南，流進天池
    tank(L, 2.12, 4.96, k.upZ - 0.31, 2.20, 0.20, 0.24, 0.62, MAT.timberWarm, { E: true });
    tank(L, 3.34, 4.96, k.upZ - 0.205, 0.24, 0.20, 0.45, 0.62, MAT.timberWarm, { W: [k.upZ - 0.31, 0.14], S: true });
    add(L, new THREE.BoxGeometry(0.14, 0.30, 0.02), MAT.water, 3.34, 4.944, k.upZ + 0.03);
    [1.10, 2.3].forEach(x => add(L, bevelBox(0.08, 4.96, 0.10), MAT.timberDark, x, 2.48, k.upZ - 0.28));

    // 斜安戽斗的水輪
    const wheel = (buckets, z) => {
        const g = new THREE.Group();
        [-0.10, 0.10].forEach(dz => { const rim = new THREE.Mesh(new THREE.TorusGeometry(k.r - 0.03, 0.035, 10, 72), MAT.timberWarm); rim.position.z = z + dz; rim.castShadow = true; g.add(rim); });
        add(g, new THREE.CylinderGeometry(0.13, 0.13, 0.30, 18).rotateX(Math.PI / 2), MAT.timberDark, 0, 0, z);
        for (let i = 0; i < 16; i++) {
            const a = i / 16 * Math.PI * 2;
            const sp = add(g, bevelBox(k.r - 0.12, 0.035, 0.045), MAT.timberDark, Math.cos(a) * k.r / 2, Math.sin(a) * k.r / 2, z);
            sp.rotation.z = a;
        }
        for (let i = 0; i < buckets; i++) {
            const a = i / buckets * Math.PI * 2, b = add(g, openBucketGeometry(0.17, 0.15, 0.24, 0.018), MAT.timberWarm, Math.cos(a) * (k.r + 0.06), Math.sin(a) * (k.r + 0.06), z);
            b.rotation.z = a + (buckets === 8 ? Math.PI : 0) + 0.35 * (buckets === 8 ? -1 : 1);
        }
        return g;
    };
    liftUpper = wheel(16, 0);
    liftUpper.position.set(k.upX, k.upY, k.upZ);
    L.add(liftUpper);
    liftLower = wheel(8, 0);
    liftLower.position.set(k.lowX, k.lowY, k.lowZ);
    L.add(liftLower);
    const cheZ = k.cheZ - k.upZ;
    // 河車：和上輪同軸，外出十六撥牙，北邊有八個手把
    const che = new THREE.Mesh(new THREE.TorusGeometry(0.98, 0.045, 10, 64), MAT.timberWarm);
    che.position.z = cheZ;
    liftUpper.add(che);
    add(liftUpper, new THREE.CylinderGeometry(0.055, 0.055, 1.78, 14).rotateX(Math.PI / 2), MAT.forgedIron, 0, 0, -0.49);
    for (let i = 0; i < 16; i++) {
        const a = i / 16 * Math.PI * 2;
        add(liftUpper, bevelBox(0.96, 0.035, 0.04), MAT.timberDark, Math.cos(a) * 0.48, Math.sin(a) * 0.48, cheZ).rotation.z = a;
        add(liftUpper, bevelBox(0.40, 0.05, 0.06), MAT.agedBronze, Math.cos(a) * (k.pitch - 0.13), Math.sin(a) * (k.pitch - 0.13), cheZ).rotation.z = a;
        const b = a + LIFT_PHASE;
        add(liftLower, new THREE.CylinderGeometry(0.028, 0.028, 0.30, 10).rotateX(Math.PI / 2), MAT.forgedIron, Math.cos(b) * (k.pitch - 0.05), Math.sin(b) * (k.pitch - 0.05), (k.cheZ - k.lowZ) / 2 + 0.02);
        if (i % 2 === 0) add(liftUpper, new THREE.CylinderGeometry(0.024, 0.024, 0.30, 10).rotateX(Math.PI / 2), MAT.timberWarm, Math.cos(a) * 0.62, Math.sin(a) * 0.62, cheZ - 0.17);
    }
    add(liftLower, new THREE.CylinderGeometry(0.05, 0.05, 1.10, 14).rotateX(Math.PI / 2), MAT.forgedIron, 0, 0, 0.005);
    // 軸架
    part = '上輪軸架';
    [k.upZ + 0.30, k.upZ - 1.28].forEach(z => [-1, 1].forEach(d => {
        const leg = add(L, bevelBox(0.11, 3.86, 0.10), MAT.timberDark, k.upX + d * 0.34, 1.90, z);
        leg.rotation.z = d * 0.16;
    }));
    part = '下輪軸架';
    [k.lowZ - 0.47, k.lowZ + 0.48].forEach(z => [-1, 1].forEach(d => { const leg = add(L, bevelBox(0.11, 1.72, 0.10), MAT.timberDark, k.lowX + d * 0.22, 0.84, z); leg.rotation.z = d * 0.22; }));
    // 打水的人站的木閣，在最北邊
    part = '木閣';
    const deckZ = k.upZ - 1.95, deckX = k.upX - 0.35;
    add(L, bevelBox(2.30, 0.08, 1.05), MAT.timberWarm, k.upX - 0.35, 2.72, deckZ);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => add(L, bevelBox(0.12, 2.70, 0.12), MAT.timberDark, k.upX - 0.35 + a * 1.05, 1.35, deckZ + b * 0.44));
    // 三面欄杆，朝河車的一面留空；西邊是上下的梯子
    [[-1.09, -0.46], [0, -0.46], [1.09, -0.46], [-1.09, 0.46], [1.09, 0.46]].forEach(([a, b]) => add(L, bevelBox(0.07, 0.62, 0.07), MAT.timberDark, deckX + a, 3.06, deckZ + b));
    [3.05, 3.35].forEach(y => { add(L, bevelBox(2.25, 0.05, 0.05), MAT.timberWarm, deckX, y, deckZ - 0.46); add(L, bevelBox(0.05, 0.05, 0.92), MAT.timberWarm, deckX + 1.09, y, deckZ); });
    [-0.22, 0.22].forEach(d => { add(L, bevelBox(0.07, 2.95, 0.09), MAT.timberDark, deckX - 1.50, 1.38, deckZ + d).rotation.z = -0.24; });
    for (let i = 1; i <= 8; i++) { const y = i * 0.31; add(L, bevelBox(0.10, 0.035, 0.44), MAT.timberWarm, deckX - 1.50 + (y - 1.38) * Math.tan(0.24), y, deckZ); }
}

function buildSystem2_WaterwheelAndEscapement() {
    scene.add(groups.rearWaterwheel);

    // 1. 後側樞輪室重型 A 字承重木架 (Z = WHEEL_Z ± 0.75)
    [-0.72, 0.72].forEach(zOff => {
        const zPos = WHEEL_Z + zOff;
        [-1, 1].forEach(dir => {
            const leg = new THREE.Mesh(bevelBox(0.22, 3.64, 0.22), MAT.timberDark);
            leg.position.set(WHEEL_X + dir * 0.89, 1.737, zPos);
            leg.rotation.z = dir * 0.34;
            groups.rearWaterwheel.add(leg);
        });
        const pillowBeam = new THREE.Mesh(bevelBox(2.4, 0.22, 0.24), MAT.timberDark);
        pillowBeam.position.set(WHEEL_X, WHEEL_Y - 0.22, zPos);
        groups.rearWaterwheel.add(pillowBeam);

        const bearing = new THREE.Mesh(bevelBox(0.44, 0.20, 0.28), MAT.agedBronze);
        bearing.position.set(WHEEL_X, WHEEL_Y - 0.04, zPos);
        groups.rearWaterwheel.add(bearing);
    });

    // 2. 36 輻宏偉樞輪（雙層木輪輞 + InstancedMesh 72 輻條、36 鐵撥牙、36 受水壺 + 動態水體）
    wheelRotor = new THREE.Group();
    wheelRotor.position.set(WHEEL_X, WHEEL_Y, WHEEL_Z);
    groups.rearWaterwheel.add(wheelRotor);

    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.76, 20), MAT.timberDark);
    hub.rotation.x = Math.PI / 2;
    wheelRotor.add(hub);

    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.9, 16), MAT.forgedIron);
    axle.rotation.x = Math.PI / 2;
    wheelRotor.add(axle);

    [-0.26, 0.26].forEach(rz => {
        const rim = new THREE.Mesh(new THREE.TorusGeometry(WHEEL_R, 0.085, 14, 120), MAT.timberWarm);
        rim.position.z = rz;
        rim.castShadow = true;
        wheelRotor.add(rim);
    });

    // 三輞：外輞之外，再加中輞與內輞
    [0.71, 0.35].forEach(k => [-0.18, 0.18].forEach(rz => {
        const rim = new THREE.Mesh(new THREE.TorusGeometry(WHEEL_R * k, 0.05, 12, 96), MAT.timberWarm);
        rim.position.z = rz;
        rim.castShadow = true;
        rim.name = '輞';
        wheelRotor.add(rim);
    }));

    // 使用 InstancedMesh 批量繪製 36 根輻條、36 根鐵撥牙、36 只梯形木斗（僅 3 個 Draw Calls）
    const spokeInst = new THREE.InstancedMesh(
        bevelBox(WHEEL_R - 0.34, 0.05, 0.05), MAT.timberDark, BUCKET_COUNT * 2
    );
    const pinInst = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(0.022, 0.028, 0.20, 8), MAT.forgedIron, BUCKET_COUNT
    );
    const bucketInst = new THREE.InstancedMesh(
        openBucketGeometry(0.24, 0.20, 0.42, 0.022), MAT.timberWarm, BUCKET_COUNT
    );
    bucketWaterInstanced = new THREE.InstancedMesh(
        bevelBox(0.19, 0.15, 0.37).translate(0, 0.075, 0), MAT.water, BUCKET_COUNT
    );

    const d = new THREE.Object3D();
    for (let i = 0; i < BUCKET_COUNT; i++) {
        const ang = i * STEP_ANGLE;
        const ca = Math.cos(ang), sa = Math.sin(ang);

        // 輻條
        d.position.set(ca * (WHEEL_R * 0.5 + 0.16), sa * (WHEEL_R * 0.5 + 0.16), 0.18);
        d.rotation.set(0, 0, ang);
        d.scale.set(1, 1, 1);
        d.updateMatrix();
        spokeInst.setMatrixAt(i * 2, d.matrix);
        d.position.z = -0.18;
        d.updateMatrix();
        spokeInst.setMatrixAt(i * 2 + 1, d.matrix);

        // 壺側鐵撥牙：壺落下時擊開關舌
        d.position.set(ca * (WHEEL_R + 0.14), sa * (WHEEL_R + 0.14), 0);
        d.rotation.set(0, 0, ang - Math.PI / 2);
        d.updateMatrix();
        pinInst.setMatrixAt(i, d.matrix);

        // 受水壺木斗
        d.position.set(ca * (WHEEL_R - 0.02), sa * (WHEEL_R - 0.02), 0);
        d.rotation.set(0, 0, ang - 0.15);
        d.updateMatrix();
        bucketInst.setMatrixAt(i, d.matrix);

        // 初始隱藏水體
        d.scale.set(0.001, 0.001, 0.001);
        d.updateMatrix();
        bucketWaterInstanced.setMatrixAt(i, d.matrix);
    }
    wheelRotor.add(spokeInst, pinInst, bucketInst, bucketWaterInstanced);

    // 3. 天池、平水壺、退水壺與昇水系統
    buildWaterLift();

    const spGeo = new THREE.BufferGeometry();
    const spPos = new Float32Array(24 * 3);
    for (let i = 0; i < 24; i++) {
        spPos[i * 3] = WHEEL_X; spPos[i * 3 + 1] = 0.7; spPos[i * 3 + 2] = WHEEL_Z;
    }
    spGeo.setAttribute('position', new THREE.BufferAttribute(spPos, 3));
    splashPoints = new THREE.Points(spGeo, new THREE.PointsMaterial({ color: 0xa5f3fc, size: 0.10, transparent: true, opacity: 0 }));
    groups.rearWaterwheel.add(splashPoints);

    // 4. 擒縱：格叉、樞衡、樞權、關舌、天條、天衡、天關、天權、左右天鎖（《新儀象法要》卷下）
    //    格叉在西抵住受水壺，樞權在東；天衡頭掛天關、尾掛天權，天條接在天權內側。
    const cx = WHEEL_X, cy = WHEEL_Y, cz = WHEEL_Z, W = groups.rearWaterwheel;
    const bar = (parent, mat, x0, y0, x1, y1, z, t, w) => { // 兩點之間的方桿
        const m = new THREE.Mesh(bevelBox(Math.hypot(x1 - x0, y1 - y0), t, w), mat);
        m.position.set((x0 + x1) / 2, (y0 + y1) / 2, z);
        m.rotation.z = Math.atan2(y1 - y0, x1 - x0);
        m.castShadow = true;
        parent.add(m);
        return m;
    };
    const pinZ = (parent, x, y, z0, z1, r = 0.028) => { // 南北向的關軸
        const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, z1 - z0, 14), MAT.forgedIron);
        m.rotation.x = Math.PI / 2;
        m.position.set(x, y, (z0 + z1) / 2);
        parent.add(m);
    };
    const pivot = (x, y) => { const g = new THREE.Group(); g.position.set(cx + x, cy + y, cz); W.add(g); return g; };

    // 平水壺架上的橫桄與兩頰，樞衡和關舌的軸都裝在這裡
    const guang = new THREE.Mesh(bevelBox(0.10, 0.10, 0.84), MAT.timberDark);
    guang.position.set(cx + 2.95, cy, cz);
    [-0.37, 0.37].forEach(z => { const m = new THREE.Mesh(bevelBox(0.776, 0.10, 0.09), MAT.timberDark); m.position.set(2.957, cy, cz + z); m.castShadow = true; W.add(m); });
    W.add(guang);
    [-0.14, 0.14].forEach(z => {
        const cheek = new THREE.Mesh(bevelBox(0.24, 0.44, 0.045), MAT.timberDark);
        cheek.position.set(cx + 2.82, cy - 0.04, cz + z);
        W.add(cheek);
    });
    pinZ(W, cx + ESC.fork[0], cy + ESC.fork[1], cz - 0.18, cz + 0.18);
    pinZ(W, cx + ESC.she[0], cy + ESC.she[1], cz - 0.18, cz + 0.18);

    // 樞衡：西端是格叉，托住受水壺；東端掛樞權
    shuHengPivot = pivot(...ESC.fork);
    [-0.09, 0.09].forEach(z => bar(shuHengPivot, MAT.gildedGold, -0.55, -0.23, -0.22, -0.09, z, 0.04, 0.04));
    const forkTie = new THREE.Mesh(bevelBox(0.05, 0.05, 0.24), MAT.gildedGold);
    forkTie.position.set(-0.22, -0.09, 0);
    shuHengPivot.add(forkTie);
    bar(shuHengPivot, MAT.agedBronze, -0.22, -0.09, 0.02, 0, 0, 0.07, 0.07);
    bar(shuHengPivot, MAT.agedBronze, -0.02, 0, 0.66, 0, 0, 0.08, 0.08);
    shuQuanHang = hangWeight(shuHengPivot, 0.60, 0.20, 0.12, 0.16, 0.28);

    // 關舌：在樞衡下方，穿過格叉兩股之間，被鐵撥牙往下擊開
    guanShePivot = pivot(...ESC.she);
    bar(guanShePivot, MAT.gildedGold, -0.44, 0.06, 0, 0, 0, 0.04, 0.07);
    const sheEar = new THREE.Mesh(bevelBox(0.05, 0.035, 0.20), MAT.gildedGold);
    sheEar.position.set(ESC.tiao[0], ESC.tiao[1], 0.09);
    guanShePivot.add(sheEar);

    // 天條（鐵鶴膝）：關舌往下，就把天衡尾端往下拉
    const tiaoY0 = cy + ESC.she[1] + ESC.tiao[1], tiaoLen = cy + ESC.heng[1] - tiaoY0;
    tianTiaoRod = new THREE.Group();
    tianTiaoRod.position.set(cx + ESC.she[0] + ESC.tiao[0], tiaoY0, cz + 0.17);
    W.add(tianTiaoRod);
    const links = 22;
    for (let i = 0; i < links; i++) {
        const link = new THREE.Mesh(new THREE.TorusGeometry(0.030, 0.0095, 6, 14), MAT.forgedIron);
        link.scale.y = tiaoLen / links / 0.06 * 1.12;
        link.position.y = (i + 0.5) * tiaoLen / links;
        link.rotation.y = i % 2 ? Math.PI / 2 : 0;
        tianTiaoRod.add(link);
    }

    // 天衡：樞輪上方的長桿
    tianHengPivot = pivot(...ESC.heng);
    bar(tianHengPivot, MAT.agedBronze, -ESC.guanArm - 0.08, 0, 1.20, 0, 0, 0.10, 0.10);
    const tiaoEar = new THREE.Mesh(bevelBox(0.05, 0.05, 0.22), MAT.agedBronze);
    tiaoEar.position.set(ESC.tiaoArm, 0, 0.10);
    tianHengPivot.add(tiaoEar);
    tianQuanHang = hangWeight(tianHengPivot, 1.12, 0.20, 0.12, 0.15, 0.26);

    // 天關：掛在天衡頭，落在兩根撥牙之間擋住樞輪
    tianGuanHang = new THREE.Group();
    tianGuanHang.position.set(-ESC.guanArm, 0, 0);
    tianHengPivot.add(tianGuanHang);
    const stem = new THREE.Mesh(bevelBox(0.045, 0.30, 0.045), MAT.forgedIron);
    stem.position.y = -0.15;
    const guanBlock = new THREE.Mesh(bevelBox(0.08, 0.17, 0.17), MAT.gildedGold);
    guanBlock.position.y = -0.335;
    tianGuanHang.add(stem, guanBlock);

    // 樞輪兩側的立柱與橫桄，承住天衡和左右天鎖的關軸
    [-1, 1].forEach(side => {
        const post = new THREE.Mesh(bevelBox(0.15, PLINTH_H + 5.42, 0.15), MAT.timberDark);
        post.position.set(cx + side * ESC.lock[0], (PLINTH_H + 5.42) / 2, cz + 0.49);
        post.castShadow = true;
        W.add(post);
        pinZ(W, cx + side * ESC.lock[0], cy + ESC.lock[1], cz - 0.08, cz + 0.46);
    });
    const topBeam = new THREE.Mesh(bevelBox(4.30, 0.13, 0.15), MAT.timberDark);
    topBeam.position.set(cx, cy + ESC.heng[1] - 0.17, cz + 0.46);
    topBeam.castShadow = true;
    const saddle = new THREE.Mesh(bevelBox(0.20, 0.20, 0.13), MAT.timberDark);
    saddle.position.set(cx + ESC.heng[0], cy + ESC.heng[1] - 0.03, cz + 0.46);
    W.add(topBeam, saddle);
    pinZ(W, cx + ESC.heng[0], cy + ESC.heng[1], cz - 0.10, cz + 0.55, 0.034);

    // 左天鎖在東、右天鎖在西（面南而立，左手為東，和「樞輪左設天池」同一方向），東西相對
    const lockTip = [ESC.lockTip[0] - ESC.lock[0], ESC.lockTip[1] - ESC.lock[1]];
    leftLockPivot = pivot(ESC.lock[0], ESC.lock[1]);
    bar(leftLockPivot, MAT.gildedGold, lockTip[0], lockTip[1], 0, 0, 0, 0.05, 0.12);
    rightLockPivot = pivot(-ESC.lock[0], ESC.lock[1]);
    bar(rightLockPivot, MAT.agedBronze, 0, 0, -lockTip[0], lockTip[1], 0, 0.05, 0.12);
    lockChain = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 8), MAT.rope);
    lockChain.userData.keep = true;
    W.add(lockChain);
}

// -------------------------------------------------------------------------
// 系統三：地轂→天柱下輪；天柱中輪→撥牙機輪→天輪→天軸→渾象；天柱上輪→天轂→天運環→渾儀
// -------------------------------------------------------------------------
// 極軸方向與赤道最低點方向，天軸、天轂都靠這兩個方向定位
const POLAR = new THREE.Vector3(0, Math.sin(LAT_RAD), -Math.cos(LAT_RAD));
const EQ_LOW = new THREE.Vector3(0, -Math.cos(LAT_RAD), -Math.sin(LAT_RAD));
const TIANYUN_R = 0.0166 * 27;                 // 天運環 54 牙的節圓半徑
// 天軸：前轂 10 牙咬渾象赤道牙 72，後轂 10 牙咬天輪 72，渾象和機輪轉速相同
const TIANAXIS = (() => {
    const front = new THREE.Vector3(0, GLOBE_Y, 0).addScaledVector(EQ_LOW, 0.0315 * 36 + 0.0315 * 5), len = 0.20;
    const back = front.clone().addScaledVector(POLAR, -len);
    const wheelR = -back.z / (1 + EQ_LOW.z / 7.2), backR = wheelR / 7.2;
    return { front, back, len, wheelR, backR, wheelY: back.y + EQ_LOW.y * backR };
})();

function buildSystem3_TianZhuAndGears() {
    scene.add(groups.leftTianZhu, groups.powerFlow);
    const flat = (parent, y, opt) => { const g = createExtrudedGear(opt); g.rotation.x = Math.PI / 2; g.position.y = y; parent.add(g); return g; };

    // 1. 樞輪軸往南伸，末端是地轂，直接撥天柱下輪
    horizDriveShaft = new THREE.Group();
    horizDriveShaft.position.set(WHEEL_X, WHEEL_Y, 0);
    groups.rearWaterwheel.add(horizDriveShaft);
    const diguZ = TIANZHU_Z - GEAR.lowR, rodFrom = WHEEL_Z + 0.90;
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, diguZ - rodFrom + 0.05, 16), MAT.forgedIron);
    rod.rotation.x = Math.PI / 2;
    rod.position.z = (diguZ + rodFrom) / 2;
    const digu = createExtrudedGear({ teeth: 12, module: GEAR.diguR / 6, thickness: 0.05, boreR: 0.03, spokeCount: 0, material: MAT.gildedGold });
    digu.position.z = diguZ;
    horizDriveShaft.add(rod, digu);

    // 2. 天柱：木柱，三段齒輪
    const thrustCup = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.32, 0.32, 18), MAT.castIron);
    thrustCup.position.set(TIANZHU_X, PLINTH_H + 0.16, TIANZHU_Z);
    groups.leftTianZhu.add(thrustCup);
    [[2.2, 0.14], [MID_SLAB_Y + 0.30, 0.18], [UPPER_SLAB_Y + 0.02, 0.12]].forEach(([y, h]) => {
        const pillow = new THREE.Mesh(bevelBox(0.36, h, 0.36), MAT.forgedIron);
        pillow.position.set(TIANZHU_X, y, TIANZHU_Z);
        groups.leftTianZhu.add(pillow);
    });

    // 天轂的位置：前轂頂住天運環最低點，後轂在天柱上輪上方
    const guFrontR = TIANYUN_R / 6, guBackR = 0.30, topR = 0.15;
    const low = new THREE.Vector3(0, ARMILLARY_Y, 0).addScaledVector(POLAR, -(R_LIUHE + 0.12)).addScaledVector(EQ_LOW, TIANYUN_R);
    const shaftY = low.y - guFrontR, topY = shaftY - guBackR;

    tianZhuRotor = new THREE.Group();
    tianZhuRotor.position.set(TIANZHU_X, 0, TIANZHU_Z);
    groups.leftTianZhu.add(tianZhuRotor);
    const post = (y0, y1, r, mat) => {
        const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, y1 - y0, 22), mat);
        m.position.y = (y0 + y1) / 2;
        m.castShadow = true;
        tianZhuRotor.add(m);
    };
    post(PLINTH_H + 0.05, DAY_NIGHT_Y - 0.12, 0.10, MAT.timberWarm);
    post(DAY_NIGHT_Y - 0.14, DAY_NIGHT_Y + 0.14, 0.06, MAT.forgedIron);
    post(DAY_NIGHT_Y + 0.12, topY - 0.10, 0.10, MAT.timberWarm);
    post(topY - 0.12, topY + 0.06, 0.06, MAT.forgedIron);
    flat(tianZhuRotor, WHEEL_Y + GEAR.diguR + 0.03, { teeth: 50, module: GEAR.lowR / 25, thickness: 0.05, boreR: 0.10, spokeCount: 6, isCrown: true, crownDir: 1, material: MAT.agedBronze });
    flat(tianZhuRotor, DAY_NIGHT_Y, { teeth: 12, module: GEAR.midR / 6, thickness: 0.14, boreR: 0.05, spokeCount: 0, material: MAT.forgedIron });
    flat(tianZhuRotor, topY - 0.03, { teeth: 10, module: topR / 5, thickness: 0.05, boreR: 0.05, spokeCount: 0, isCrown: true, crownDir: -1, material: MAT.gildedGold });

    // 3. 天軸：後轂靠在天輪上，前轂推渾象的赤道牙
    tianAxisShaft = new THREE.Group();
    const axisHolder = new THREE.Group();
    axisHolder.position.copy(TIANAXIS.front);
    axisHolder.quaternion.setFromUnitVectors(AXIS_Y, POLAR);
    axisHolder.add(tianAxisShaft);
    groups.midGlobeBox.add(axisHolder);
    const axisRod = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, TIANAXIS.len + 0.22, 14), MAT.forgedIron);
    axisRod.position.y = -TIANAXIS.len / 2;
    tianAxisShaft.add(axisRod);
    flat(tianAxisShaft, 0, { teeth: 10, module: 0.0315, thickness: 0.075, boreR: 0.028, spokeCount: 0, material: MAT.agedBronze });
    flat(tianAxisShaft, -TIANAXIS.len, { teeth: 10, module: TIANAXIS.backR / 5, thickness: 0.06, boreR: 0.026, spokeCount: 0, material: MAT.forgedIron });

    // 4. 天轂：天柱上輪→後轂→前轂→天運環
    const base = new THREE.Vector3(TIANZHU_X, shaftY, TIANZHU_Z), tip = new THREE.Vector3(0, shaftY, low.z);
    const dir = tip.clone().sub(base).normalize(), back = base.clone().addScaledVector(dir, topR), len = tip.distanceTo(back);
    const guHolder = new THREE.Group();
    guHolder.position.copy(back);
    guHolder.rotation.y = Math.atan2(dir.x, dir.z);
    groups.leftTianZhu.add(guHolder);
    upperSlantShaft = new THREE.Group();
    guHolder.add(upperSlantShaft);
    const guRod = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, len + 0.16, 14), MAT.forgedIron);
    guRod.rotation.x = Math.PI / 2;
    guRod.position.z = len / 2 + 0.02;
    const guBack = createExtrudedGear({ teeth: 20, module: guBackR / 10, thickness: 0.06, boreR: 0.034, spokeCount: 5, material: MAT.agedBronze });
    const guFront = createExtrudedGear({ teeth: 9, module: 0.0166, thickness: 0.09, boreR: 0.024, spokeCount: 0, material: MAT.forgedIron });
    guFront.position.z = len;
    upperSlantShaft.add(guRod, guBack, guFront);
    [0.28, len - 0.24].forEach(z => { // 仰月承：托住天轂軸的支座
        const h = shaftY - 0.034 - UPPER_SLAB_Y, stand = new THREE.Mesh(bevelBox(0.13, h, 0.09), MAT.baseBronze);
        stand.position.set(0, -0.034 - h / 2, z);
        guHolder.add(stand);
    });

    // 5. 動力流光：兩路——渾儀一路、機輪一路，渾象接在機輪之後
    const v = (x, y, z) => new THREE.Vector3(x, y, z);
    addFlowPath([v(WHEEL_X, WHEEL_Y, WHEEL_Z), v(TIANZHU_X, WHEEL_Y, TIANZHU_Z)], 0xf59e0b, 20);
    addFlowPath([v(TIANZHU_X, WHEEL_Y, TIANZHU_Z), v(TIANZHU_X, topY, TIANZHU_Z)], 0x22d3ee, 28);
    addFlowPath([v(TIANZHU_X, DAY_NIGHT_Y, TIANZHU_Z), v(0, DAY_NIGHT_Y, 0), v(0, 1.0, 0)], 0x10b981, 24);
    addFlowPath([v(0, DAY_NIGHT_Y, 0), v(0, TIANAXIS.wheelY, 0), TIANAXIS.back.clone(), TIANAXIS.front.clone()], 0xc084fc, 16);
    addFlowPath([base, back, tip, low], 0xfb7185, 20);
}

function addFlowPath(pts, colorHex, count) {
    const curve = new THREE.CatmullRomCurve3(pts);
    const geo = new THREE.BufferGeometry();
    const arr = new Float32Array(count * 3);
    const phases = new Float32Array(count);
    for (let i = 0; i < count; i++) {
        phases[i] = i / count;
        const p = curve.getPoint(phases[i]);
        arr[i * 3] = p.x; arr[i * 3 + 1] = p.y; arr[i * 3 + 2] = p.z;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    const mat = new THREE.PointsMaterial({
        color: colorHex, size: 0.18, transparent: true, opacity: 0.88,
        blending: THREE.AdditiveBlending, depthWrite: false
    });
    const points = new THREE.Points(geo, mat);
    groups.powerFlow.add(points);
    flowPaths.push({ curve, points, phases, mat });
}

// -------------------------------------------------------------------------
// 系統四：下層「五層報時輪閣」彩繪司辰木人環與正面宋式五層斗拱飛簷木閣
// -------------------------------------------------------------------------
// 第五層三十九位夜漏木人：只排在日入到日出這段，位置隨日出日落改變（原書用六十一支箭更換）
const nightTier = { meshes: {}, plaques: null, geos: null, ke: [] };
function nightKe(sunDecDeg) {
    const cosH = -Math.tan(LAT_RAD) * Math.tan(THREE.MathUtils.degToRad(sunDecDeg));
    const half = Math.acos(cosH) / (2 * Math.PI) * 100, sunset = 50 + half, sunrise = 150 - half;
    const dusk = sunset + 2.5, dawn = sunrise - 2.5, wait = dawn - 10; // 日入後二刻半為昏，日出前二刻半為曉，曉前十刻待旦
    const out = [{ ke: sunset, plaque: 37, robe: 'red' }, { ke: dusk, plaque: 38, robe: 'green' }];
    // 原書沒有寫每籌的木人站在哪個角度，這裡平均分布，不和昏、待旦重疊
    for (let i = 0; i < 25; i++) out.push({ ke: dusk + (i + 1) * (wait - dusk) / 25.5, plaque: 32 + Math.floor(i / 5), robe: i % 5 ? 'green' : 'red' });
    for (let i = 0; i < 10; i++) out.push({ ke: wait + (i + 0.5) * 10 / 10.5, plaque: 39, robe: 'green' });
    out.push({ ke: dawn, plaque: 40, robe: 'green' }, { ke: sunrise, plaque: 41, robe: 'red' });
    return out;
}
function buildNightTier(plaqueGeos) {
    nightTier.geos = plaqueGeos;
    const list = nightKe(0);
    ['red', 'green'].forEach(robe => {
        const mesh = new THREE.InstancedMesh(new THREE.BufferGeometry(), MAT.robeGreen, list.filter(f => f.robe === robe).length);
        mesh.frustumCulled = false;
        mesh.receiveShadow = true;
        pagodaCentralRotor.add(mesh);
        nightTier.meshes[robe] = mesh;
        wheelFigures.push({ mesh, robe, kind: 'fig_xs' });
    });
    nightTier.plaques = new THREE.Mesh(new THREE.BufferGeometry(), MAT.plaqueAtlas);
    nightTier.plaques.userData.keep = true;
    nightTier.plaques.frustumCulled = false;
    pagodaCentralRotor.add(nightTier.plaques);
    nightTier.pegs = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.012, 0.015, 0.10, 8), MAT.forgedIron, list.length);
    nightTier.pegs.frustumCulled = false;
    pagodaCentralRotor.add(nightTier.pegs);
    layoutNightTier(TARGET_STARS.sun.decDeg);
}
function layoutNightTier(sunDecDeg) {
    const list = nightTier.ke = nightKe(sunDecDeg), count = { red: 0, green: 0 }, fig = new THREE.Object3D(), plq = new THREE.Object3D();
    const pos = [], nor = [], uv = [], r = TIER_R[0] - 0.11;
    fig.add(plq);
    plq.scale.setScalar(0.7);
    plq.position.set(0, 0.208, 0.092);
    fig.scale.setScalar(0.6); // 夏天夜短，三十九位要擠得下
    // 第四層金鉦輪：每一次報夜漏，輪上就有一根撥牙
    list.forEach((f, i) => {
        const a = -f.ke / KE_PER_DAY * Math.PI * 2, pr = TIER_R[1] - 0.05;
        fig.position.set(Math.sin(a) * pr, PAGODA_LEVELS_Y[1] + 0.10, Math.cos(a) * pr);
        fig.scale.setScalar(1);
        fig.rotation.y = a;
        fig.updateMatrix();
        nightTier.pegs.setMatrixAt(i, fig.matrix);
    });
    nightTier.pegs.instanceMatrix.needsUpdate = true;
    fig.scale.setScalar(0.6);
    list.forEach(f => {
        const a = -f.ke / KE_PER_DAY * Math.PI * 2;
        fig.position.set(Math.sin(a) * r, PAGODA_LEVELS_Y[0] + 0.055, Math.cos(a) * r);
        fig.rotation.y = a;
        fig.updateMatrixWorld(true);
        nightTier.meshes[f.robe].setMatrixAt(count[f.robe]++, fig.matrix);
        const g = nightTier.geos[f.plaque].toNonIndexed().applyMatrix4(plq.matrixWorld);
        pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); uv.push(...g.attributes.uv.array);
    });
    Object.values(nightTier.meshes).forEach(m => { m.instanceMatrix.needsUpdate = true; });
    const geo = nightTier.plaques.geometry;
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
}

function buildSystem4_FiveTierTimekeepingPagoda() {
    scene.add(groups.pagodaWheels, groups.pagodaFacade);

    pagodaCentralRotor = new THREE.Group();
    groups.pagodaWheels.add(pagodaCentralRotor);

    // 中央八角粗木立軸
    const mainWoodPost = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 4.75, 8), MAT.timberDark);
    mainWoodPost.position.y = PLINTH_H + 2.38;
    pagodaCentralRotor.add(mainWoodPost);

    // 撥牙機輪：在五層木人輪上方，由天柱中輪推動
    const dayNightGear = createExtrudedGear({
        teeth: 144, module: GEAR.jiR / 72, thickness: 0.10, boreR: 0.24, hollowR: 1.48, material: MAT.agedBronze
    });
    dayNightGear.rotation.x = Math.PI / 2;
    dayNightGear.position.y = DAY_NIGHT_Y;
    pagodaCentralRotor.add(dayNightGear);
    for (let s = 0; s < 8; s++) {
        const arm = new THREE.Mesh(bevelBox(1.36, 0.07, 0.09), MAT.timberWarm);
        const a = s / 8 * Math.PI * 2;
        arm.position.set(Math.cos(a) * 0.88, DAY_NIGHT_Y, Math.sin(a) * 0.88);
        arm.rotation.y = -a;
        pagodaCentralRotor.add(arm);
    }
    // 機輪軸往上穿過樓板，頂端是天輪，帶動渾象
    const jiAxis = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, TIANAXIS.wheelY - 5.0, 18), MAT.forgedIron);
    jiAxis.position.y = (TIANAXIS.wheelY + 5.0) / 2;
    const tianLun = createExtrudedGear({ teeth: 72, module: TIANAXIS.wheelR / 36, thickness: 0.04, boreR: 0.06, spokeCount: 6, material: MAT.gildedGold });
    tianLun.rotation.x = Math.PI / 2;
    tianLun.position.y = TIANAXIS.wheelY - 0.012;
    pagodaCentralRotor.add(jiAxis, tianLun);

    // 建立獨立書法木牌 UV 幾何快取 (32 格)
    const plaqueGeos = [];
    for (let k = 0; k < PLAQUE_COUNT; k++) {
        const g = new THREE.BoxGeometry(0.105, 0.22, 0.016);
        const col = k % PLAQUE_COLS, row = Math.floor(k / PLAQUE_COLS);
        const u0 = (col + 0.04) / PLAQUE_COLS, u1 = (col + 0.96) / PLAQUE_COLS;
        const v1 = 1.0 - (row + 0.04) / PLAQUE_ROWS, v0 = 1.0 - (row + 0.96) / PLAQUE_ROWS;
        const uv = g.attributes.uv;
        for (let vi = 0; vi < 24; vi++) uv.setXY(vi, (col + 0.075) / PLAQUE_COLS, 1 - (row + 0.5) / PLAQUE_ROWS);
        for (let vi = 16; vi <= 19; vi++) {
            const lid = vi - 16;
            uv.setXY(vi, (lid === 1 || lid === 3) ? u1 : u0, (lid === 0 || lid === 1) ? v1 : v0);
        }
        plaqueGeos.push(g);
    }

    // 五層環形木輪廊道 + V 字叉手斜撐 + 彩繪司辰木人陣
    const figureSets = {};
    const tierCounts = [0, 0, 96, 24, 0]; // 由下往上：五層更籌（另外依日出日落排）、四層金鉦、三層報刻、二層初正、一層另設
    PAGODA_LEVELS_Y.forEach((fy, idx) => {
        const r = TIER_R[idx];

        // 環形木廊道輪盤
        const ringDeck = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.11, 96), MAT.timberWarm);
        ringDeck.position.y = fy;
        ringDeck.castShadow = true;
        pagodaCentralRotor.add(ringDeck);

        // 8 組放射斜撐與切向「V 字叉手斜撐」及廊柱
        for (let s = 0; s < 8; s++) {
            const sa = (s / 8) * Math.PI * 2;
            const holder = new THREE.Group();
            holder.position.y = fy;
            holder.rotation.y = sa;
            pagodaCentralRotor.add(holder);

            if (idx > 0) {
                [-1, 1].forEach(side => {
                    const vStrut = new THREE.Mesh(bevelBox(0.08, 0.78, 0.08), MAT.timberWarm);
                    vStrut.position.set(r - 0.18, -0.38, side * 0.22);
                    vStrut.rotation.x = side * 0.42;
                    holder.add(vStrut);
                });
            }
            if (idx < 4) {
                const col = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.046, 0.82, 8), MAT.timberWarm);
                col.position.set(PAGODA_WHEEL_R - 0.32, 0.44, 0.14); // 立在木人後面，轉到門口時才不會遮住牌子
                holder.add(col);
            }
        }

        // 排列該層司辰木人
        const cnt = tierCounts[idx];
        for (let m = 0; m < cnt; m++) {
            // 報刻的九十六人：每個時初、時正之後的一到四刻，間隔六、六、六、七牙
            const at = idx === 2 ? Math.floor(m / 4) * STEPS_PER_HALF + (m % 4 + 1) * STEPS_PER_KE : m * STEPS_PER_HALF;
            const ang = -(at / STEPS_PER_DAY) * Math.PI * 2; // 機輪由西往東轉（正面看是從左到右），後面的時刻排在左邊
            const fig = new THREE.Group();
            const fr = r - 0.11;
            fig.position.set(Math.sin(ang) * fr, fy + 0.055, Math.cos(ang) * fr);
            fig.rotation.y = ang;

            // 服色與牌面照《新儀象法要》卷下：時初緋、時正紫、報刻綠；更初緋、餘籌綠
            let robe = 'green', pIdx = 0;
            if (idx === 3) {
                robe = m % 2 === 0 ? 'purple' : 'red';
                pIdx = m;
            } else if (idx === 2) {
                pIdx = 24 + (Math.floor(m / 4) % 2 === 0 ? 4 : 0) + (m % 4);
                fig.scale.setScalar(0.7);
            }
            fig.updateMatrix();
            // 第二層人少又常拍近景，用細緻版；其餘兩層用簡化版
            const key = robe + (idx === 3 ? '1' : '0');
            (figureSets[key] = figureSets[key] || []).push(fig.matrix.clone());

            const plq = new THREE.Mesh(plaqueGeos[pIdx], MAT.plaqueAtlas);
            plq.scale.setScalar(0.7);
            plq.position.set(0, 0.208, 0.092); // 捧在胸前，不遮臉
            fig.add(plq);
            pagodaCentralRotor.add(fig);
        }
    });

    buildNightTier(plaqueGeos);

    // 第一層鐘鼓輪的撥牙：三圈分別撥動中門的鼓椎、左門的鈴竿、右門的撞竿
    const pegGeo = new THREE.CylinderGeometry(0.010, 0.013, 0.09, 8);
    const pegs = new THREE.InstancedMesh(pegGeo, MAT.forgedIron, 120), pegAt = new THREE.Object3D();
    for (let i = 0; i < 120; i++) {
        const sub = i % 5, half = Math.floor(i / 5), step = half * STEPS_PER_HALF + sub * STEPS_PER_KE;
        const pr = TIER_R[4] - (sub ? 0.05 : half % 2 ? 0.13 : 0.21), side = sub ? 0 : Math.asin(DOOR_X / pr) * (half % 2 ? 1 : -1);
        const a = side - step / STEPS_PER_DAY * Math.PI * 2;
        pegAt.position.set(Math.sin(a) * pr, PAGODA_LEVELS_Y[4] + 0.10, Math.cos(a) * pr);
        pegAt.updateMatrix();
        pegs.setMatrixAt(i, pegAt.matrix);
    }
    pegs.frustumCulled = false;
    pagodaCentralRotor.add(pegs);

    // 地極與樞臼承住機輪軸下端，天束在天輪下方扶住上端
    const still = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; groups.pagodaWheels.add(m); };
    still(bevelBox(3.3, 0.14, 0.30), MAT.timberDark, 0, PLINTH_H + 0.07, 0);
    still(new THREE.CylinderGeometry(0.30, 0.34, 0.10, 24), MAT.castIron, 0, PLINTH_H + 0.17, 0);
    [-1, 1].forEach(d => {
        still(bevelBox(0.16, 0.34, 0.44), MAT.timberDark, d * 1.62, PLINTH_H + 0.17, 0);
        still(bevelBox(2.3, 0.10, 0.09), MAT.timberDark, 0, TIANAXIS.wheelY - 0.16, d * 0.11);
        still(bevelBox(0.12, TIANAXIS.wheelY - 0.11 - MID_SLAB_Y, 0.34), MAT.timberDark, d * 1.1, (TIANAXIS.wheelY - 0.11 + MID_SLAB_Y) / 2, 0);
    });

    Object.keys(figureSets).forEach(key => {
        const list = figureSets[key], hi = key.endsWith('1');
        const mesh = new THREE.InstancedMesh(new THREE.BufferGeometry(), MAT.robeGreen, list.length);
        list.forEach((m, i) => mesh.setMatrixAt(i, m));
        mesh.frustumCulled = false;
        mesh.castShadow = hi;
        mesh.receiveShadow = true;
        pagodaCentralRotor.add(mesh);
        wheelFigures.push({ mesh, robe: key.slice(0, -1), kind: hi ? 'fig_lo' : 'fig_xs' });
    });

    // 頂層（F1, Y=4.48）三門：左（東）搖鈴、中擊鼓、右（西）扣鐘
    const topStage = new THREE.Group();
    topStage.position.set(0, PAGODA_LEVELS_Y[4], DOOR_Z);
    topStage.scale.setScalar(0.85);
    groups.pagodaFacade.add(topStage);

    function makeStriker(xOff, robe, type, parent = topStage) {
        const u = new THREE.Group();
        u.position.x = xOff;
        parent.add(u);
        const part = (geo, x, y, z) => {
            const mesh = new THREE.Mesh(geo, MAT.figurePaint);
            mesh.position.set(x, y, z);
            mesh.castShadow = mesh.receiveShadow = true;
            u.add(mesh);
            return mesh;
        };
        const striker = realStriker(u, robe, type);

        const inst = part(buildInstrument(type), ...{ drum: [0.170, 0.268, -0.034], bell: [0.172, 0.398, -0.012], handbell: [0.150, 0.376, -0.006], gong: [0.160, 0.350, -0.020] }[type]);
        if (type === 'drum') inst.rotation.y = 0.62; // 鼓面轉向木人和觀眾
        else strikeInst[type] = inst;
        if (type === 'bell' || type === 'handbell') { // 從橫梁伸出的吊架
            const hook = new THREE.Mesh(bevelBox(0.024, 0.020, 0.105), MAT.timberDark);
            hook.position.set(inst.position.x, inst.position.y + 0.010, -0.055);
            u.add(hook);
        }

        const wave = new THREE.Mesh(
            new THREE.RingGeometry(0.075, 0.083, 56),
            new THREE.MeshBasicMaterial({ color: 0xffe082, transparent: true, opacity: 0, side: THREE.DoubleSide })
        );
        wave.position.set(0.15, 0.30, 0.11);
        u.add(wave);
        soundWaveRings.push({ mesh: wave, timer: 0 });

        return striker;
    }
    // 原書的左右以面南為準：左門在東，就是觀眾看過去的右手邊
    f1HandbellArm = makeStriker(DOOR_X / 0.85, 'red', 'handbell');
    f1DrumArm = makeStriker(0.0, 'green', 'drum');
    f1BellArm = makeStriker(-DOOR_X / 0.85, 'purple', 'bell');

    // 第四層：夜漏擊金鉦的木人
    const gongStage = new THREE.Group();
    gongStage.position.set(0, PAGODA_LEVELS_Y[1], DOOR_Z); // 站在門廊地板上
    gongStage.scale.setScalar(0.85);
    groups.pagodaFacade.add(gongStage);
    f4GongArm = makeStriker(0, 'red', 'gong', gongStage);
}

// -------------------------------------------------------------------------
// 系統五：中層「渾象」立體星圖與上層四龍柱「渾儀」追星露臺 + 夜空天穹視線
// -------------------------------------------------------------------------
'use strict';

var _geoCache = {
  waDang: null,
  rafterOpen: null,
  rafterCapped: null,
  ludou: null,
  sandou: null,
  nidaoGong: null,
  huaGong: null,
  lingGong: null,
  eaveByDim: Object.create(null)
};

function _finalizeBufferGeometry(positions, normals, uvs, indices) {
  var geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  if (indices) {
    geom.setIndex(indices);
  }
  return geom;
}

function _pushTriWithNormal(pos, norm, uv, ax, ay, az, au, av, bx, by, bz, bu, bv, cx, cy, cz, cu, cv) {
  var abx = bx - ax, aby = by - ay, abz = bz - az;
  var acx = cx - ax, acy = cy - ay, acz = cz - az;
  var nx = aby * acz - abz * acy;
  var ny = abz * acx - abx * acz;
  var nz = abx * acy - aby * acx;
  var len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
  nx /= len;
  ny /= len;
  nz /= len;
  pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
  norm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
  uv.push(au, av, bu, bv, cu, cv);
}

function _pushQuadFlat(pos, norm, uv, ax, ay, az, au, av, bx, by, bz, bu, bv, cx, cy, cz, cu, cv, dx, dy, dz, du, dv) {
  _pushTriWithNormal(pos, norm, uv, ax, ay, az, au, av, bx, by, bz, bu, bv, dx, dy, dz, du, dv);
  _pushTriWithNormal(pos, norm, uv, bx, by, bz, bu, bv, cx, cy, cz, cu, cv, dx, dy, dz, du, dv);
}

function _roofHeight(x, z, width, depth) {
  var halfW = width * 0.5;
  var t = depth > 0 ? Math.max(0, Math.min(1, z / depth)) : 0;
  var drop = 0.26 * (depth / 0.9);
  var juzhe = t + 0.26 * t * (1 - t);
  var y = -drop * juzhe;

  var flareW = Math.min(0.4, halfW * 0.85);
  var ax = Math.abs(x);
  if (flareW > 1e-5 && ax > halfW - flareW) {
    var u = Math.min(1, (ax - (halfW - flareW)) / flareW);
    var tWing = t > 0 ? Math.pow(t, 0.9) : 0;
    y += 0.12 * (u * u) * tWing;
  }
  return y;
}

function _roofFrame(x, z, width, depth) {
  var eps = 0.004;
  var x0 = Math.max(-width * 0.5, x - eps);
  var x1 = Math.min(width * 0.5, x + eps);
  var z0 = Math.max(0, z - eps);
  var z1 = Math.min(depth, z + eps);
  var dydx = (_roofHeight(x1, z, width, depth) - _roofHeight(x0, z, width, depth)) / (x1 - x0 || 1);
  var dydz = (_roofHeight(x, z1, width, depth) - _roofHeight(x, z0, width, depth)) / (z1 - z0 || 1);

  var tz = new THREE.Vector3(0, dydz, 1).normalize();
  var txRaw = new THREE.Vector3(1, dydx, 0).normalize();
  var n = new THREE.Vector3().crossVectors(tz, txRaw).normalize();
  var tx = new THREE.Vector3().crossVectors(n, tz).normalize();
  return { n: n, tx: tx, tz: tz };
}

function _getWaDangGeometry() {
  if (_geoCache.waDang) return _geoCache.waDang;

  // Profile in (r, z) revolved around +Z so medallion faces forward
  var rings = [
    { r: 0.0195, z: -0.008 },
    { r: 0.0195, z: 0.006 },
    { r: 0.0165, z: 0.008 },
    { r: 0.0145, z: 0.005 },
    { r: 0.0065, z: 0.005 },
    { r: 0.0, z: 0.009 }
  ];
  var segs = 10;
  var pos = [];
  var norm = [];
  var uv = [];
  var idx = [];

  // Split rings at sharp profile breaks for crisp bevel highlights
  var bands = [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 4],
    [4, 5]
  ];

  var vOffset = 0;
  for (var b = 0; b < bands.length; b++) {
    var p0 = rings[bands[b][0]];
    var p1 = rings[bands[b][1]];
    var dr = p1.r - p0.r;
    var dz = p1.z - p0.z;
    var len = Math.sqrt(dr * dr + dz * dz) || 1;
    // Outward 2D profile normal in (r, z): (dz, -dr)
    var nr = dz / len;
    var nz = -dr / len;

    for (var s = 0; s <= segs; s++) {
      var theta = (s / segs) * Math.PI * 2;
      var ct = Math.cos(theta);
      var st = Math.sin(theta);

      pos.push(p0.r * ct, p0.r * st, p0.z);
      norm.push(nr * ct, nr * st, nz);
      uv.push(s / segs, b / bands.length);

      pos.push(p1.r * ct, p1.r * st, p1.z);
      norm.push(nr * ct, nr * st, nz);
      uv.push(s / segs, (b + 1) / bands.length);
    }

    for (var s2 = 0; s2 < segs; s2++) {
      var a = vOffset + s2 * 2;
      var bIdx = vOffset + (s2 + 1) * 2;
      var c = bIdx + 1;
      var d = a + 1;
      idx.push(a, bIdx, d);
      if (p1.r > 1e-6) {
        idx.push(bIdx, c, d);
      }
    }
    vOffset += (segs + 1) * 2;
  }

  _geoCache.waDang = _finalizeBufferGeometry(pos, norm, uv, idx);
  return _geoCache.waDang;
}

function _getRafterUnitGeometries() {
  if (!_geoCache.rafterOpen) {
    _geoCache.rafterOpen = new THREE.CylinderGeometry(0.014, 0.014, 1, 8, 1, true);
    _geoCache.rafterCapped = new THREE.CylinderGeometry(0.014, 0.014, 1, 8, 1, false);
  }
  return { open: _geoCache.rafterOpen, capped: _geoCache.rafterCapped };
}

function _buildTubeTileGeometry(x, width, depth) {
  var r = 0.018;
  var lenSegs = 7;
  var arcSegs = 6;
  var arcSpan = Math.PI * 1.08;
  var phiStart = -arcSpan * 0.5;
  var zStart = 0.012;

  var pos = [];
  var norm = [];
  var uv = [];
  var idx = [];

  for (var iz = 0; iz <= lenSegs; iz++) {
    var z = zStart + (depth - zStart) * (iz / lenSegs);
    var cy = _roofHeight(x, z, width, depth);
    var fr = _roofFrame(x, z, width, depth);

    for (var ia = 0; ia <= arcSegs; ia++) {
      var phi = phiStart + arcSpan * (ia / arcSegs);
      var sp = Math.sin(phi);
      var cp = Math.cos(phi);
      var nx = fr.tx.x * sp + fr.n.x * cp;
      var ny = fr.tx.y * sp + fr.n.y * cp;
      var nz = fr.tx.z * sp + fr.n.z * cp;

      pos.push(x + nx * r, cy + ny * r, z + nz * r);
      norm.push(nx, ny, nz);
      uv.push(ia / arcSegs, iz / lenSegs);
    }
  }

  var rowStride = arcSegs + 1;
  for (var jz = 0; jz < lenSegs; jz++) {
    for (var ja = 0; ja < arcSegs; ja++) {
      var a = jz * rowStride + ja;
      var b = a + 1;
      var d = (jz + 1) * rowStride + ja;
      var c = d + 1;
      idx.push(a, d, b);
      idx.push(d, c, b);
    }
  }

  return _finalizeBufferGeometry(pos, norm, uv, idx);
}

function _buildPanTileBedGeometry(tileXs, width, depth) {
  var halfW = width * 0.5;
  var xs = [-halfW];
  var channelPos = [0];

  for (var i = 0; i < tileXs.length; i++) {
    xs.push(tileXs[i]);
    channelPos.push(0);
    if (i < tileXs.length - 1) {
      var x0 = tileXs[i];
      var x1 = tileXs[i + 1];
      xs.push(x0 + (x1 - x0) / 3);
      channelPos.push(1 / 3);
      xs.push(x0 + (2 * (x1 - x0)) / 3);
      channelPos.push(2 / 3);
    }
  }
  xs.push(halfW);
  channelPos.push(0);

  var nxCount = xs.length;
  var nzSegs = 6;
  var pos = [];
  var norm = [];
  var uv = [];
  var idx = [];

  var topGrid = [];
  var botEdgeFront = [];

  for (var iz = 0; iz <= nzSegs; iz++) {
    var t = iz / nzSegs;
    var z = depth * t;
    var row = [];
    for (var ix = 0; ix < nxCount; ix++) {
      var x = xs[ix];
      var s = channelPos[ix];
      var flute = s > 0 ? -0.0055 * Math.sin(Math.PI * s) : 0;
      var drip = s > 0 && t > 0.88 ? -0.008 * ((t - 0.88) / 0.12) * Math.sin(Math.PI * s) : 0;
      var y = _roofHeight(x, z, width, depth) + flute + drip;
      var fr = _roofFrame(x, z, width, depth);
      row.push({ x: x, y: y, z: z, u: (x + halfW) / width, v: t, n: fr.n });
    }
    topGrid.push(row);
  }

  for (var jx = 0; jx < nxCount; jx++) {
    var xF = xs[jx];
    var sF = channelPos[jx];
    var dripF = sF > 0 ? -0.008 * Math.sin(Math.PI * sF) : 0;
    var yFBot = _roofHeight(xF, depth, width, depth) - 0.008 + dripF;
    botEdgeFront.push({ x: xF, y: yFBot, z: depth + 0.002, u: (xF + halfW) / width, v: 0 });
    topGrid[nzSegs][jx].z = depth + 0.002;
  }

  // Top fluted surface (indexed smooth)
  for (var rz = 0; rz <= nzSegs; rz++) {
    for (var rx = 0; rx < nxCount; rx++) {
      var pt = topGrid[rz][rx];
      pos.push(pt.x, pt.y, pt.z);
      norm.push(pt.n.x, pt.n.y, pt.n.z);
      uv.push(pt.u, pt.v);
    }
  }
  for (var fz = 0; fz < nzSegs; fz++) {
    for (var fx = 0; fx < nxCount - 1; fx++) {
      var a = fz * nxCount + fx;
      var b = a + 1;
      var d = (fz + 1) * nxCount + fx;
      var c = d + 1;
      idx.push(a, d, b);
      idx.push(d, c, b);
    }
  }

  // Sharp-creased front drip lip and side edges appended as flat triangles
  var flatPos = [];
  var flatNorm = [];
  var flatUv = [];
  for (var sx = 0; sx < nxCount - 1; sx++) {
    var t0 = topGrid[nzSegs][sx];
    var t1 = topGrid[nzSegs][sx + 1];
    var b0 = botEdgeFront[sx];
    var b1 = botEdgeFront[sx + 1];
    _pushQuadFlat(
      flatPos, flatNorm, flatUv,
      b0.x, b0.y, b0.z, b0.u, 0,
      b1.x, b1.y, b1.z, b1.u, 0,
      t1.x, t1.y, t1.z, t1.u, 1,
      t0.x, t0.y, t0.z, t0.u, 1
    );
  }

  // Left & right side caps for the tile bed
  for (var sz = 0; sz < nzSegs; sz++) {
    var lt0 = topGrid[sz][0];
    var lt1 = topGrid[sz + 1][0];
    var lb0y = _roofHeight(lt0.x, lt0.z, width, depth) - 0.008;
    var lb1y = _roofHeight(lt1.x, lt1.z, width, depth) - 0.008;
    _pushQuadFlat(
      flatPos, flatNorm, flatUv,
      lt0.x, lb0y, lt0.z, lt0.v, 0,
      lt0.x, lt0.y, lt0.z, lt0.v, 1,
      lt1.x, lt1.y, lt1.z, lt1.v, 1,
      lt1.x, lb1y, lt1.z, lt1.v, 0
    );

    var rt0 = topGrid[sz][nxCount - 1];
    var rt1 = topGrid[sz + 1][nxCount - 1];
    var rb0y = _roofHeight(rt0.x, rt0.z, width, depth) - 0.008;
    var rb1y = _roofHeight(rt1.x, rt1.z, width, depth) - 0.008;
    _pushQuadFlat(
      flatPos, flatNorm, flatUv,
      rt0.x, rb0y, rt0.z, rt0.v, 0,
      rt1.x, rb1y, rt1.z, rt1.v, 0,
      rt1.x, rt1.y, rt1.z, rt1.v, 1,
      rt0.x, rt0.y, rt0.z, rt0.v, 1
    );
  }

  var baseIdx = pos.length / 3;
  var flatVerts = flatPos.length / 3;
  for (var fv = 0; fv < flatVerts; fv++) {
    pos.push(flatPos[fv * 3], flatPos[fv * 3 + 1], flatPos[fv * 3 + 2]);
    norm.push(flatNorm[fv * 3], flatNorm[fv * 3 + 1], flatNorm[fv * 3 + 2]);
    uv.push(flatUv[fv * 2], flatUv[fv * 2 + 1]);
    idx.push(baseIdx + fv);
  }

  return _finalizeBufferGeometry(pos, norm, uv, idx);
}

function _buildWoodDeckGeometry(width, depth) {
  var halfW = width * 0.5;
  var nx = 28;
  var nz = 6;
  var topOff = -0.028;
  var botOff = -0.044;

  var pos = [];
  var norm = [];
  var uv = [];

  var topPts = [];
  var botPts = [];
  for (var iz = 0; iz <= nz; iz++) {
    var t = iz / nz;
    var z = depth * t;
    var rowT = [];
    var rowB = [];
    for (var ix = 0; ix <= nx; ix++) {
      var u = ix / nx;
      var x = -halfW + width * u;
      var yBase = _roofHeight(x, z, width, depth);
      var fr = _roofFrame(x, z, width, depth);
      rowT.push({ x: x, y: yBase + topOff, z: z, u: u, v: t, n: fr.n });
      rowB.push({ x: x, y: yBase + botOff, z: z, u: u, v: t, n: fr.n });
    }
    topPts.push(rowT);
    botPts.push(rowB);
  }

  // Top & bottom curved slabs
  for (var jz = 0; jz < nz; jz++) {
    for (var jx = 0; jx < nx; jx++) {
      var ta = topPts[jz][jx], tb = topPts[jz][jx + 1], tc = topPts[jz + 1][jx + 1], td = topPts[jz + 1][jx];
      pos.push(ta.x, ta.y, ta.z, td.x, td.y, td.z, tb.x, tb.y, tb.z);
      norm.push(ta.n.x, ta.n.y, ta.n.z, td.n.x, td.n.y, td.n.z, tb.n.x, tb.n.y, tb.n.z);
      uv.push(ta.u, ta.v, td.u, td.v, tb.u, tb.v);

      pos.push(td.x, td.y, td.z, tc.x, tc.y, tc.z, tb.x, tb.y, tb.z);
      norm.push(td.n.x, td.n.y, td.n.z, tc.n.x, tc.n.y, tc.n.z, tb.n.x, tb.n.y, tb.n.z);
      uv.push(td.u, td.v, tc.u, tc.v, tb.u, tb.v);

      var ba = botPts[jz][jx], bb = botPts[jz][jx + 1], bc = botPts[jz + 1][jx + 1], bd = botPts[jz + 1][jx];
      pos.push(ba.x, ba.y, ba.z, bb.x, bb.y, bb.z, bd.x, bd.y, bd.z);
      norm.push(-ba.n.x, -ba.n.y, -ba.n.z, -bb.n.x, -bb.n.y, -bb.n.z, -bd.n.x, -bd.n.y, -bd.n.z);
      uv.push(ba.u, ba.v, bb.u, bb.v, bd.u, bd.v);

      pos.push(bb.x, bb.y, bb.z, bc.x, bc.y, bc.z, bd.x, bd.y, bd.z);
      norm.push(-bb.n.x, -bb.n.y, -bb.n.z, -bc.n.x, -bc.n.y, -bc.n.z, -bd.n.x, -bd.n.y, -bd.n.z);
      uv.push(bb.u, bb.v, bc.u, bc.v, bd.u, bd.v);
    }
  }

  // Front & back walls
  for (var wx = 0; wx < nx; wx++) {
    var ft0 = topPts[nz][wx], ft1 = topPts[nz][wx + 1];
    var fb0 = botPts[nz][wx], fb1 = botPts[nz][wx + 1];
    _pushQuadFlat(pos, norm, uv, fb0.x, fb0.y, fb0.z, fb0.u, 0, fb1.x, fb1.y, fb1.z, fb1.u, 0, ft1.x, ft1.y, ft1.z, ft1.u, 1, ft0.x, ft0.y, ft0.z, ft0.u, 1);

    var bt0 = topPts[0][wx], bt1 = topPts[0][wx + 1];
    var bb0 = botPts[0][wx], bb1 = botPts[0][wx + 1];
    _pushQuadFlat(pos, norm, uv, bb0.x, bb0.y, bb0.z, bb0.u, 0, bt0.x, bt0.y, bt0.z, bt0.u, 1, bt1.x, bt1.y, bt1.z, bt1.u, 1, bb1.x, bb1.y, bb1.z, bb1.u, 0);
  }

  // Left & right walls
  for (var wz = 0; wz < nz; wz++) {
    var lt0 = topPts[wz][0], lt1 = topPts[wz + 1][0];
    var lb0 = botPts[wz][0], lb1 = botPts[wz + 1][0];
    _pushQuadFlat(pos, norm, uv, lb0.x, lb0.y, lb0.z, lb0.v, 0, lt0.x, lt0.y, lt0.z, lt0.v, 1, lt1.x, lt1.y, lt1.z, lt1.v, 1, lb1.x, lb1.y, lb1.z, lb1.v, 0);

    var rt0 = topPts[wz][nx], rt1 = topPts[wz + 1][nx];
    var rb0 = botPts[wz][nx], rb1 = botPts[wz + 1][nx];
    _pushQuadFlat(pos, norm, uv, rb0.x, rb0.y, rb0.z, rb0.v, 0, rb1.x, rb1.y, rb1.z, rb1.v, 0, rt1.x, rt1.y, rt1.z, rt1.v, 1, rt0.x, rt0.y, rt0.z, rt0.v, 1);
  }

  return _finalizeBufferGeometry(pos, norm, uv, null);
}

// Sweeps a closed CCW 2D profile in (z, y) along X following baseFn(x) -> { y, z }
function _buildSweptProfileAlongX(xMin, xMax, segsX, profileZY, baseFn) {
  var np = profileZY.length;
  var pos = [];
  var norm = [];
  var uv = [];

  var rings = [];
  for (var ix = 0; ix <= segsX; ix++) {
    var u = ix / segsX;
    var x = xMin + (xMax - xMin) * u;
    var base = baseFn(x);
    var ring = [];
    for (var ip = 0; ip < np; ip++) {
      ring.push({
        x: x,
        y: base.y + profileZY[ip][1],
        z: base.z + profileZY[ip][0],
        u: u
      });
    }
    rings.push(ring);
  }

  // Side faces along X
  for (var sx = 0; sx < segsX; sx++) {
    var r0 = rings[sx];
    var r1 = rings[sx + 1];
    for (var sp = 0; sp < np; sp++) {
      var spNext = (sp + 1) % np;
      var a = r0[sp];
      var b = r1[sp];
      var c = r1[spNext];
      var d = r0[spNext];
      // CCW in (z, y) swept in +X: (a, b, c, d) faces outward
      _pushQuadFlat(
        pos, norm, uv,
        a.x, a.y, a.z, a.u, sp / np,
        b.x, b.y, b.z, b.u, sp / np,
        c.x, c.y, c.z, c.u, (sp + 1) / np,
        d.x, d.y, d.z, d.u, (sp + 1) / np
      );
    }
  }

  // End caps using centroid fan
  var cyOff = 0;
  var czOff = 0;
  for (var k = 0; k < np; k++) {
    czOff += profileZY[k][0];
    cyOff += profileZY[k][1];
  }
  czOff /= np;
  cyOff /= np;

  var rLeft = rings[0];
  var baseL = baseFn(xMin);
  var cxL = xMin, cyL = baseL.y + cyOff, czL = baseL.z + czOff;
  for (var lp = 0; lp < np; lp++) {
    var lpNext = (lp + 1) % np;
    var pL0 = rLeft[lp];
    var pL1 = rLeft[lpNext];
    _pushTriWithNormal(
      pos, norm, uv,
      cxL, cyL, czL, 0.5, 0.5,
      pL0.x, pL0.y, pL0.z, 0.5 + profileZY[lp][0] * 8, 0.5 + profileZY[lp][1] * 8,
      pL1.x, pL1.y, pL1.z, 0.5 + profileZY[lpNext][0] * 8, 0.5 + profileZY[lpNext][1] * 8
    );
  }

  var rRight = rings[segsX];
  var baseR = baseFn(xMax);
  var cxR = xMax, cyR = baseR.y + cyOff, czR = baseR.z + czOff;
  for (var rp = 0; rp < np; rp++) {
    var rpNext = (rp + 1) % np;
    var pR0 = rRight[rp];
    var pR1 = rRight[rpNext];
    _pushTriWithNormal(
      pos, norm, uv,
      cxR, cyR, czR, 0.5, 0.5,
      pR1.x, pR1.y, pR1.z, 0.5 + profileZY[rpNext][0] * 8, 0.5 + profileZY[rpNext][1] * 8,
      pR0.x, pR0.y, pR0.z, 0.5 + profileZY[rp][0] * 8, 0.5 + profileZY[rp][1] * 8
    );
  }

  return _finalizeBufferGeometry(pos, norm, uv, null);
}

function _getEaveGeometries(width, depth) {
  var key = width.toFixed(4) + '_' + depth.toFixed(4);
  if (_geoCache.eaveByDim[key]) return _geoCache.eaveByDim[key];

  var halfW = width * 0.5;
  var margin = 0.02;
  var span = Math.max(0.1, width - margin * 2);
  var numTiles = Math.max(2, Math.round(span / 0.075) + 1);
  var tileXs = [];
  for (var i = 0; i < numTiles; i++) {
    tileXs.push(-halfW + margin + span * (i / (numTiles - 1)));
  }

  var flareW = Math.min(0.4, halfW * 0.85);
  var centerBoundary = halfW - flareW;
  var centerTubeGeom = null;
  var wingTubeGeoms = Object.create(null);
  var tubeGeomPerTile = [];

  for (var ti = 0; ti < tileXs.length; ti++) {
    var tx = tileXs[ti];
    var ax = Math.abs(tx);
    if (ax <= centerBoundary + 1e-5) {
      if (!centerTubeGeom) {
        centerTubeGeom = _buildTubeTileGeometry(0, width, depth);
      }
      tubeGeomPerTile.push({ geom: centerTubeGeom, offsetX: tx });
    } else {
      var aKey = ax.toFixed(5);
      if (!wingTubeGeoms[aKey]) {
        wingTubeGeoms[aKey] = _buildTubeTileGeometry(ax, width, depth);
      }
      // Left and right wing curves have identical Y(z); only mirrored in X via rotation/offset?
      // Wait: wing curve tilts upward on +X and -X oppositely in dY/dX, so build separate for sign if asymmetric
      var sKey = tx.toFixed(5);
      if (!wingTubeGeoms[sKey]) {
        wingTubeGeoms[sKey] = _buildTubeTileGeometry(tx, width, depth);
      }
      tubeGeomPerTile.push({ geom: wingTubeGeoms[sKey], offsetX: 0 });
    }
  }

  var panTileGeom = _buildPanTileBedGeometry(tileXs, width, depth);
  var woodDeckGeom = _buildWoodDeckGeometry(width, depth);

  // Song-style molded back ridge (博脊) at z ~ 0.025
  var ridgeProfile = [
    [-0.026, -0.002],
    [0.026, -0.002],
    [0.026, 0.012],
    [0.016, 0.020],
    [0.019, 0.036],
    [0.011, 0.048],
    [-0.011, 0.048],
    [-0.019, 0.036],
    [-0.016, 0.020],
    [-0.026, 0.012]
  ];
  var ridgeGeom = _buildSweptProfileAlongX(-halfW, halfW, 24, ridgeProfile, function (x) {
    return { y: _roofHeight(x, 0.025, width, depth), z: 0.025 };
  });

  // Front chamfered eave purlin (前緣木枋) supporting the rafters near the eaves
  var beamZ = Math.max(0.15, depth - 0.13);
  var beamProfile = [
    [-0.013, -0.042],
    [0.013, -0.042],
    [0.018, -0.034],
    [0.018, 0.0],
    [-0.018, 0.0],
    [-0.018, -0.034]
  ];
  var eaveBeamGeom = _buildSweptProfileAlongX(-halfW + 0.01, halfW - 0.01, 24, beamProfile, function (x) {
    return { y: _roofHeight(x, beamZ, width, depth) - 0.068, z: beamZ };
  });

  var entry = {
    tileXs: tileXs,
    tubeGeomPerTile: tubeGeomPerTile,
    panTileGeom: panTileGeom,
    woodDeckGeom: woodDeckGeom,
    ridgeGeom: ridgeGeom,
    eaveBeamGeom: eaveBeamGeom
  };
  _geoCache.eaveByDim[key] = entry;
  return entry;
}

function makeTiledEave(width, depth, mats) {
  var group = new THREE.Group();
  var geos = _getEaveGeometries(width, depth);
  var waDangGeom = _getWaDangGeometry();
  var rafterGeos = _getRafterUnitGeometries();

  // Pan-tile roof bed + front drip edge
  var panMesh = new THREE.Mesh(geos.panTileGeom, mats.tile);
  group.add(panMesh);

  // Wooden roof sheathing
  var deckMesh = new THREE.Mesh(geos.woodDeckGeom, mats.wood);
  group.add(deckMesh);

  // Back ridge (博脊)
  var ridgeMesh = new THREE.Mesh(geos.ridgeGeom, mats.ridge);
  group.add(ridgeMesh);

  // Front eave purlin (前緣木枋)
  var beamMesh = new THREE.Mesh(geos.eaveBeamGeom, mats.wood);
  group.add(beamMesh);

  // Tube tiles (筒瓦) and front eave-end medallions (圓瓦當)
  var m4 = new THREE.Matrix4();
  for (var i = 0; i < geos.tileXs.length; i++) {
    var tx = geos.tileXs[i];
    var tInfo = geos.tubeGeomPerTile[i];
    var tubeMesh = new THREE.Mesh(tInfo.geom, mats.tile);
    if (tInfo.offsetX !== 0) {
      tubeMesh.position.x = tInfo.offsetX;
    }
    group.add(tubeMesh);

    var fr = _roofFrame(tx, depth, width, depth);
    var yEnd = _roofHeight(tx, depth, width, depth);
    m4.makeBasis(fr.tx, fr.n, fr.tz);
    var capMesh = new THREE.Mesh(waDangGeom, mats.tile);
    capMesh.position.set(tx, yEnd + 0.002, depth);
    capMesh.quaternion.setFromRotationMatrix(m4);
    group.add(capMesh);
  }

  // Round rafters (簷下圓椽) in 2 segments following concave juzhe profile
  var halfW = width * 0.5;
  var rSpan = Math.max(0.1, width - 0.08);
  var numRafters = Math.max(2, Math.round(rSpan / 0.12) + 1);
  var zMid = depth * 0.52;
  var zFront = Math.max(zMid + 0.05, depth - 0.014);
  var upAxis = new THREE.Vector3(0, 1, 0);
  var p0 = new THREE.Vector3();
  var p1 = new THREE.Vector3();
  var p2 = new THREE.Vector3();
  var dir = new THREE.Vector3();

  for (var ri = 0; ri < numRafters; ri++) {
    var rx = -halfW + 0.04 + rSpan * (ri / (numRafters - 1));
    var yR0 = _roofHeight(rx, 0.01, width, depth) - 0.057;
    var yR1 = _roofHeight(rx, zMid, width, depth) - 0.057;
    var yR2 = _roofHeight(rx, zFront, width, depth) - 0.057;

    p0.set(rx, yR0, 0.01);
    p1.set(rx, yR1, zMid);
    p2.set(rx, yR2, zFront);

    dir.subVectors(p1, p0);
    var len1 = dir.length();
    var seg1 = new THREE.Mesh(rafterGeos.open, mats.wood);
    seg1.position.copy(p0).addScaledVector(dir, 0.5);
    seg1.quaternion.setFromUnitVectors(upAxis, dir.normalize());
    seg1.scale.set(1, len1, 1);
    group.add(seg1);

    dir.subVectors(p2, p1);
    var len2 = dir.length();
    var seg2 = new THREE.Mesh(rafterGeos.capped, mats.wood);
    seg2.position.copy(p1).addScaledVector(dir, 0.5);
    seg2.quaternion.setFromUnitVectors(upAxis, dir.normalize());
    seg2.scale.set(1, len2, 1);
    group.add(seg2);
  }

  return group;
}

function _appendBoxFrustum(pos, norm, uv, cx, cz, y0, y1, w0, d0, w1, d1, capTop, capBot) {
  var hx0 = w0 * 0.5, hz0 = d0 * 0.5;
  var hx1 = w1 * 0.5, hz1 = d1 * 0.5;

  var b = [
    [cx - hx0, y0, cz + hz0],
    [cx + hx0, y0, cz + hz0],
    [cx + hx0, y0, cz - hz0],
    [cx - hx0, y0, cz - hz0]
  ];
  var t = [
    [cx - hx1, y1, cz + hz1],
    [cx + hx1, y1, cz + hz1],
    [cx + hx1, y1, cz - hz1],
    [cx - hx1, y1, cz - hz1]
  ];

  for (var i = 0; i < 4; i++) {
    var next = (i + 1) & 3;
    _pushQuadFlat(
      pos, norm, uv,
      b[i][0], b[i][1], b[i][2], 0, 0,
      b[next][0], b[next][1], b[next][2], 1, 0,
      t[next][0], t[next][1], t[next][2], 1, 1,
      t[i][0], t[i][1], t[i][2], 0, 1
    );
  }

  if (capTop) {
    _pushQuadFlat(
      pos, norm, uv,
      t[0][0], t[0][1], t[0][2], 0, 0,
      t[1][0], t[1][1], t[1][2], 1, 0,
      t[2][0], t[2][1], t[2][2], 1, 1,
      t[3][0], t[3][1], t[3][2], 0, 1
    );
  }
  if (capBot) {
    _pushQuadFlat(
      pos, norm, uv,
      b[0][0], b[0][1], b[0][2], 0, 0,
      b[3][0], b[3][1], b[3][2], 0, 1,
      b[2][0], b[2][1], b[2][2], 1, 1,
      b[1][0], b[1][1], b[1][2], 1, 0
    );
  }
}

function _getLudouGeometry() {
  if (_geoCache.ludou) return _geoCache.ludou;

  var pos = [];
  var norm = [];
  var uv = [];

  // Tapered lower douqi (上大下小) + vertical douping + 4 corner ears forming cross-slot
  _appendBoxFrustum(pos, norm, uv, 0, 0, 0.0, 0.025, 0.064, 0.064, 0.092, 0.092, false, true);
  _appendBoxFrustum(pos, norm, uv, 0, 0, 0.025, 0.036, 0.092, 0.092, 0.092, 0.092, true, false);

  var earW = 0.030;
  var earOff = 0.031;
  _appendBoxFrustum(pos, norm, uv, -earOff, earOff, 0.036, 0.046, earW, earW, earW, earW, true, false);
  _appendBoxFrustum(pos, norm, uv, earOff, earOff, 0.036, 0.046, earW, earW, earW, earW, true, false);
  _appendBoxFrustum(pos, norm, uv, earOff, -earOff, 0.036, 0.046, earW, earW, earW, earW, true, false);
  _appendBoxFrustum(pos, norm, uv, -earOff, -earOff, 0.036, 0.046, earW, earW, earW, earW, true, false);

  _geoCache.ludou = _finalizeBufferGeometry(pos, norm, uv, null);
  return _geoCache.ludou;
}

function _getSandouGeometry() {
  if (_geoCache.sandou) return _geoCache.sandou;

  var pos = [];
  var norm = [];
  var uv = [];

  // Small bearing block with tapered lower body and 2 ears along +-Z (slot along X)
  _appendBoxFrustum(pos, norm, uv, 0, 0, 0.0, 0.017, 0.034, 0.034, 0.048, 0.048, false, true);
  _appendBoxFrustum(pos, norm, uv, 0, 0, 0.017, 0.025, 0.048, 0.048, 0.048, 0.048, true, false);
  _appendBoxFrustum(pos, norm, uv, 0, 0.0185, 0.025, 0.032, 0.048, 0.011, 0.048, 0.011, true, false);
  _appendBoxFrustum(pos, norm, uv, 0, -0.0185, 0.025, 0.032, 0.048, 0.011, 0.048, 0.011, true, false);

  _geoCache.sandou = _finalizeBufferGeometry(pos, norm, uv, null);
  return _geoCache.sandou;
}

// Builds a Song-style bracket arm with curved juansha ends
function _buildGongGeometry(lenNeg, lenPos, height, thick, curveLenNeg, curveLenPos, segsNeg, segsPos, alongZ) {
  var hTop = height * 0.5;
  var hBot = -height * 0.5;

  // Build CCW 2D profile in (u, y)
  var pts = [];
  pts.push({ u: lenPos, y: hTop });
  pts.push({ u: -lenNeg, y: hTop });

  for (var i = 1; i <= segsNeg; i++) {
    var s = i / segsNeg;
    var ang = s * Math.PI * 0.5;
    pts.push({
      u: -lenNeg + curveLenNeg * (1 - Math.cos(ang)),
      y: hTop - height * Math.sin(ang)
    });
  }

  for (var j = 1; j <= segsPos; j++) {
    var t = j / segsPos;
    var ang2 = t * Math.PI * 0.5;
    pts.push({
      u: lenPos - curveLenPos * (1 - Math.sin(ang2)),
      y: hBot + height * (1 - Math.cos(ang2))
    });
  }
  // Remove duplicate end point closing onto pts[0]
  pts.pop();

  var nPts = pts.length;
  var halfT = thick * 0.5;
  var pos = [];
  var norm = [];
  var uv = [];

  var cu = (lenPos - lenNeg) * 0.5;
  var cy = 0;
  var spanU = lenNeg + lenPos || 1;

  function to3D(uVal, yVal, wVal) {
    return alongZ ? [wVal, yVal, uVal] : [uVal, yVal, wVal];
  }

  // Front (+w) and Back (-w) faces
  for (var k = 0; k < nPts; k++) {
    var p0 = pts[k];
    var p1 = pts[(k + 1) % nPts];
    var cf = to3D(cu, cy, halfT);
    var f0 = to3D(p0.u, p0.y, halfT);
    var f1 = to3D(p1.u, p1.y, halfT);
    _pushTriWithNormal(
      pos, norm, uv,
      cf[0], cf[1], cf[2], 0.5, 0.5,
      f0[0], f0[1], f0[2], (p0.u + lenNeg) / spanU, (p0.y - hBot) / height,
      f1[0], f1[1], f1[2], (p1.u + lenNeg) / spanU, (p1.y - hBot) / height
    );

    var cb = to3D(cu, cy, -halfT);
    var b0 = to3D(p0.u, p0.y, -halfT);
    var b1 = to3D(p1.u, p1.y, -halfT);
    _pushTriWithNormal(
      pos, norm, uv,
      cb[0], cb[1], cb[2], 0.5, 0.5,
      b1[0], b1[1], b1[2], (p1.u + lenNeg) / spanU, (p1.y - hBot) / height,
      b0[0], b0[1], b0[2], (p0.u + lenNeg) / spanU, (p0.y - hBot) / height
    );
  }

  // Smooth rim normals along the curved juansha underside, sharp on top/flat edges
  var rimNormals = [];
  for (var e = 0; e < nPts; e++) {
    var e0 = pts[e];
    var e1 = pts[(e + 1) % nPts];
    var du = e1.u - e0.u;
    var dy = e1.y - e0.y;
    var el = Math.sqrt(du * du + dy * dy) || 1;
    rimNormals.push({ nu: dy / el, ny: -du / el });
  }

  for (var r = 0; r < nPts; r++) {
    var r0 = pts[r];
    var r1 = pts[(r + 1) % nPts];
    var nEdge = rimNormals[r];
    var nPrev = rimNormals[(r - 1 + nPts) % nPts];
    var nNext = rimNormals[(r + 1) % nPts];

    var smoothStart = r > 1 && r !== 1 + segsNeg;
    var smoothEnd = r >= 1 && r < nPts - 1 && r !== segsNeg;

    var nu0 = nEdge.nu, ny0 = nEdge.ny;
    if (smoothStart) {
      nu0 += nPrev.nu;
      ny0 += nPrev.ny;
      var l0 = Math.sqrt(nu0 * nu0 + ny0 * ny0) || 1;
      nu0 /= l0;
      ny0 /= l0;
    }

    var nu1 = nEdge.nu, ny1 = nEdge.ny;
    if (smoothEnd) {
      nu1 += nNext.nu;
      ny1 += nNext.ny;
      var l1 = Math.sqrt(nu1 * nu1 + ny1 * ny1) || 1;
      nu1 /= l1;
      ny1 /= l1;
    }

    var vA = to3D(r0.u, r0.y, -halfT);
    var vB = to3D(r1.u, r1.y, -halfT);
    var vC = to3D(r1.u, r1.y, halfT);
    var vD = to3D(r0.u, r0.y, halfT);
    var nA = to3D(nu0, ny0, 0);
    var nB = to3D(nu1, ny1, 0);
    var u0 = r / nPts;
    var u1 = (r + 1) / nPts;

    pos.push(vA[0], vA[1], vA[2], vB[0], vB[1], vB[2], vD[0], vD[1], vD[2]);
    norm.push(nA[0], nA[1], nA[2], nB[0], nB[1], nB[2], nA[0], nA[1], nA[2]);
    uv.push(u0, 0, u1, 0, u0, 1);

    pos.push(vB[0], vB[1], vB[2], vC[0], vC[1], vC[2], vD[0], vD[1], vD[2]);
    norm.push(nB[0], nB[1], nB[2], nB[0], nB[1], nB[2], nA[0], nA[1], nA[2]);
    uv.push(u1, 0, u1, 1, u0, 1);
  }

  return _finalizeBufferGeometry(pos, norm, uv, null);
}

function _getDougongGeometries() {
  if (!_geoCache.nidaoGong) {
    _geoCache.nidaoGong = _buildGongGeometry(0.12, 0.12, 0.042, 0.030, 0.055, 0.055, 7, 7, false);
    _geoCache.huaGong = _buildGongGeometry(0.06, 0.258, 0.044, 0.030, 0.035, 0.085, 5, 9, true);
    _geoCache.lingGong = _buildGongGeometry(0.15, 0.15, 0.042, 0.030, 0.060, 0.060, 7, 7, false);
  }
  return {
    ludou: _getLudouGeometry(),
    sandou: _getSandouGeometry(),
    nidaoGong: _geoCache.nidaoGong,
    huaGong: _geoCache.huaGong,
    lingGong: _geoCache.lingGong
  };
}

function makeDougong(mats) {
  var group = new THREE.Group();
  var geos = _getDougongGeometries();

  // 1. 櫨斗 (origin at bottom center)
  var ludou = new THREE.Mesh(geos.ludou, mats.accent);
  group.add(ludou);

  // 2. 泥道拱 (along X, seated in ludou slot)
  var nidao = new THREE.Mesh(geos.nidaoGong, mats.wood);
  nidao.position.set(0, 0.057, 0);
  group.add(nidao);

  // 3. 華拱 (projecting +Z with curved juansha ends)
  var hua = new THREE.Mesh(geos.huaGong, mats.wood);
  hua.position.set(0, 0.058, 0);
  group.add(hua);

  // 4. 交互斗 (散斗 #1) on front tip of 華拱 supporting 令拱
  var jiaohuDou = new THREE.Mesh(geos.sandou, mats.accent);
  jiaohuDou.position.set(0, 0.076, 0.215);
  group.add(jiaohuDou);

  // 5. 令拱 (along X, total width 0.30, seated on 交互斗)
  var ling = new THREE.Mesh(geos.lingGong, mats.wood);
  ling.position.set(0, 0.119, 0.215);
  group.add(ling);

  // 6. Three upper 散斗 (#2, #3, #4) crowning 令拱 (total height ~0.17)
  var leftDou = new THREE.Mesh(geos.sandou, mats.accent);
  leftDou.position.set(-0.118, 0.138, 0.215);
  group.add(leftDou);

  var rightDou = new THREE.Mesh(geos.sandou, mats.accent);
  rightDou.position.set(0.118, 0.138, 0.215);
  group.add(rightDou);

  var centerDou = new THREE.Mesh(geos.sandou, mats.accent);
  centerDou.position.set(0, 0.138, 0.215);
  group.add(centerDou);

  return group;
}

// -------------------------------------------------------------------------
// 報時木人：造型參考國立自然科學博物館 1:1 復原品，服色與執物依《新儀象法要》卷下
// 所有零件用頂點顏色上彩，合成一個網格；同款木人以 InstancedMesh 共用
// -------------------------------------------------------------------------
const FIG = {
    red: 0x5e1d1c, purple: 0x33285f, green: 0x124a30, skin: 0xde9f6d, black: 0x121115, gold: 0xb87f1a,
    jade: 0x1f7a50, skinDark: 0xa0724e, lip: 0x8a3328, base: 0xa87a1c, wood: 0x84502a, tassel: 0xb98a86, white: 0xe6dcc8
};
// 彩繪圖集：上半左右兩張臉（AI 生成的木偶臉彩繪），下半是舊漆面；下半乘上頂點顏色
const PAINT_URL = new URL('figures.webp', document.currentScript ? document.currentScript.src : location.href).href;
function loadPaintTexture() {
    const c = document.createElement('canvas'), x = c.getContext('2d');
    c.width = c.height = 8;
    x.fillStyle = '#eaae7c'; x.fillRect(0, 0, 8, 4);
    x.fillStyle = '#e4e4e4'; x.fillRect(0, 4, 8, 4);
    const tex = new THREE.CanvasTexture(c), img = new Image();
    tex.anisotropy = 4;
    img.onload = () => { tex.image = img; tex.needsUpdate = true; };
    img.src = PAINT_URL;
    return tex;
}
const mirror = t => { t = Math.abs(t) % 2; return t > 1 ? 2 - t : t; };
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

class PaintedShape {
    constructor() { this.pos = []; this.nor = []; this.col = []; this.uv = []; }
    add(geo, hex, matrix, shade, faceUV) {
        const g = geo.index ? geo.toNonIndexed() : geo;
        if (matrix) g.applyMatrix4(matrix);
        const p = g.attributes.position, n = g.attributes.normal, c = new THREE.Color(hex).convertSRGBToLinear();
        for (let i = 0; i < p.count; i++) {
            const s = shade ? shade[geo.index ? geo.index.array[i] : i] : 1;
            this.pos.push(p.getX(i), p.getY(i), p.getZ(i));
            this.nor.push(n.getX(i), n.getY(i), n.getZ(i));
            this.col.push(c.r * s, c.g * s, c.b * s);
            const k = geo.index ? geo.index.array[i] : i;
            if (faceUV) this.uv.push(faceUV[k * 2], faceUV[k * 2 + 1]);
            else this.uv.push(0.01 + 0.98 * mirror(0.5 + (p.getX(i) + p.getZ(i) * 0.7) * 2.6), 0.01 + 0.47 * mirror(p.getY(i) / 0.45));
        }
        return this;
    }
    // 橢球：中心、三軸半徑、旋轉
    ball(hex, c, r, rot = [0, 0, 0], seg = 10) {
        const m = new THREE.Matrix4().compose(v3(...c), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), v3(...r));
        return this.add(new THREE.SphereGeometry(1, seg, Math.max(5, Math.round(seg * 0.7))), hex, m);
    }
    box(hex, c, s, rot = [0, 0, 0]) {
        const m = new THREE.Matrix4().compose(v3(...c), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), v3(1, 1, 1));
        return this.add(bevelBox(...s), hex, m);
    }
    // 兩點之間的圓桿
    rod(hex, a, b, r0, r1 = r0, seg = 8) {
        const A = v3(...a), B = v3(...b), d = B.clone().sub(A), len = d.length();
        const m = new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), d.normalize()), v3(1, 1, 1));
        return this.add(new THREE.CylinderGeometry(r1, r0, len, seg), hex, m);
    }
    // 沿一串截面放樣：每個截面有中心 c、左右半徑 a、前後半徑 b、衣褶深度 f
    loft(hex, rings, seg, folds = 0, path = false, startV = null) {
        const pos = [], idx = [], shade = [], n = rings.length;
        let V = startV ? v3(...startV) : v3(0, 0, 1);
        rings.forEach((r, i) => {
            const C = v3(...r.c);
            let U = v3(1, 0, 0);
            if (path) {
                const D = v3(...rings[Math.min(n - 1, i + 1)].c).sub(v3(...rings[Math.max(0, i - 1)].c)).normalize();
                V = V.clone().addScaledVector(D, -V.dot(D)).normalize();
                U = D.clone().cross(V);
            }
            for (let j = 0; j <= seg; j++) {
                const t = Math.PI + (j / seg) * Math.PI * 2, w = (r.f || 0) * Math.cos(folds * t + (r.p || 0));
                const q = C.clone().addScaledVector(U, r.a * Math.sin(t) * (1 + w)).addScaledVector(V, r.b * Math.cos(t) * (1 + w) + (r.s || 0));
                pos.push(q.x, q.y, q.z);
                shade.push((r.k || 1) * (1 + 2.6 * Math.min(0, w) + 0.8 * Math.max(0, w)));
                if (i < n - 1 && j < seg) {
                    const o = i * (seg + 1) + j, k = o + seg + 1;
                    idx.push(o, o + 1, k + 1, o, k + 1, k);
                }
            }
        });
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setIndex(idx);
        g.computeVertexNormals();
        // 接縫兩側法線取平均，背後才不會有一條線
        const N = g.attributes.normal;
        for (let i = 0; i < n; i++) {
            const a = i * (seg + 1), b = a + seg, m = v3(N.getX(a) + N.getX(b), N.getY(a) + N.getY(b), N.getZ(a) + N.getZ(b)).normalize();
            N.setXYZ(a, m.x, m.y, m.z); N.setXYZ(b, m.x, m.y, m.z);
        }
        return this.add(g, hex, null, shade);
    }
    // 把另一組零件縮放、轉向後併進來（頭和帽子一起調整比例）
    merge(o, matrix) {
        const p = v3(), nm = new THREE.Matrix3().getNormalMatrix(matrix);
        for (let i = 0; i < o.pos.length; i += 3) {
            p.fromArray(o.pos, i).applyMatrix4(matrix); this.pos.push(p.x, p.y, p.z);
            p.fromArray(o.nor, i).applyMatrix3(nm).normalize(); this.nor.push(p.x, p.y, p.z);
        }
        for (const v of o.col) this.col.push(v);
        for (const v of o.uv) this.uv.push(v);
    }
    // 握拳：四指沿握桿方向排開並包住桿子，拇指壓在外側。axis 是桿子方向，out 是指節朝外的方向
    fist(c, axis, out, k = 1) {
        const Y = v3(...axis).normalize(), Z = v3(...out), X = v3();
        Z.addScaledVector(Y, -Z.dot(Y)).normalize(); X.crossVectors(Y, Z);
        const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z)), C = v3(...c);
        const blob = (x, y, z, rx, ry, rz) => this.add(new THREE.SphereGeometry(1, 10, 7), FIG.skin,
            new THREE.Matrix4().compose(v3(x, y, z).multiplyScalar(k).applyQuaternion(q).add(C), q, v3(rx, ry, rz).multiplyScalar(k)));
        blob(0, 0, -0.0035, 0.0088, 0.0105, 0.0065);
        for (let i = 0; i < 4; i++) blob(0.0008, (i - 1.5) * 0.0050, 0.0040, 0.0082 - Math.abs(i - 1.4) * 0.0006, 0.0028, 0.0046);
        blob(-0.0062, 0.0066, 0.0035, 0.0036, 0.0062, 0.0036);
    }
    geometry() {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
        return g;
    }
}

// 寬袖：起點到袖口，袖口往下垂；最後兩圈收進袖內形成深色開口
function smoothRings(pts, sub) {
    const out = [], n = pts.length, cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < sub; j++) {
        const q = [pts[Math.max(0, i - 1)], pts[i], pts[i + 1], pts[Math.min(n - 1, i + 2)]], t = j / sub, r = {};
        r.c = [0, 1, 2].map(k => cr(...q.map(o => o.c[k]), t));
        for (const k of ['a', 'b', 'f', 's']) r[k] = cr(...q.map(o => o[k] || 0), t);
        out.push(r);
    }
    return [...out, pts[n - 1]];
}
function addSleeve(P, hex, pts, seg, startV) {
    if (seg >= 14) pts = smoothRings(pts, 2);
    const last = pts[pts.length - 1], prev = pts[pts.length - 2];
    const inner = last.c.map((x, i) => x + (prev.c[i] - x) * 0.35);
    P.loft(hex, [...pts, { ...last, c: inner, a: last.a * 0.72, b: last.b * 0.78, k: 0.45, f: 0 }, { ...last, c: inner, a: 0, b: 0, k: 0.3, f: 0 }], seg, 5, true, startV);
}

// kind：'plaque' 雙手執長柄牌；'strike' 一手叉腰、另一手另外做成可動的手臂
function buildWoodenFigure(robeHex, kind, hi) {
    const P = new PaintedShape(), S = hi ? 0.9 : 0.3, seg = Math.round(40 * S), Y = 0.016;
    const st = kind === 'strike', fat = st ? 1.06 : 1;
    const y = v => v + Y;

    P.box(FIG.base, [hi ? 0.006 : 0, 0.008, 0.014], [hi ? 0.142 : 0.108, 0.016, 0.118]);
    [-1, 1].forEach(s => P.ball(FIG.black, [s * 0.023, y(0.009), 0.056], [0.0125, 0.0095, 0.022], [0, s * 0.18, 0], hi ? 10 : 6));

    // 長袍：下襬有褶、腰部收起、胸口微挺
    P.loft(robeHex, [
        { c: [0, y(0.006), 0], a: 0, b: 0, k: 0.5 },
        { c: [0, y(0.006), 0.002], a: 0.063 * fat, b: 0.053, f: 0.085 },
        { c: [0, y(0.014), 0.002], a: 0.065 * fat, b: 0.055, f: 0.085 },
        { c: [0, y(0.070), 0.002], a: 0.057 * fat, b: 0.049, f: 0.065, p: 0.3 },
        { c: [0, y(0.130), 0.003], a: 0.051 * fat, b: 0.045 * fat, f: 0.040, p: 0.5 },
        { c: [0, y(0.180), 0.005], a: 0.050 * fat, b: 0.044 * fat, f: 0.015 },
        { c: [0, y(0.215), 0.006], a: 0.051 * fat, b: 0.044 * fat, f: 0.008 },
        { c: [0, y(0.255), 0.004], a: 0.053 * fat, b: 0.041 * fat },
        { c: [0, y(0.285), 0], a: 0.054 * fat, b: 0.036 },
        { c: [0, y(0.305), -0.001], a: 0.045 * fat, b: 0.030 },
        { c: [0, y(0.318), 0], a: 0.028, b: 0.024 },
        { c: [0, y(0.324), 0], a: 0.016, b: 0.016 }
    ], seg, 9);

    // 黑色圓領與白色內領
    P.loft(FIG.black, [
        { c: [0, y(0.3105), 0.001], a: 0.0385 * fat, b: 0.0285 },
        { c: [0, y(0.3135), 0.001], a: 0.0385 * fat, b: 0.0300 },
        { c: [0, y(0.3200), 0.001], a: 0.0275, b: 0.0250 },
        { c: [0, y(0.3265), 0.001], a: 0.0205, b: 0.0200 }
    ], Math.round(26 * S));
    P.loft(FIG.white, [{ c: [0, y(0.323), 0.001], a: 0.0212, b: 0.0208 }, { c: [0, y(0.3305), 0.001], a: 0.0172, b: 0.0172 }], Math.round(18 * S));

    // 金腰帶、綠色帶飾
    const bz = 0.006 + 0.047 * fat;
    P.loft(FIG.gold, [
        { c: [0, y(0.189), 0.006], a: 0.050 * fat, b: 0.044 * fat, k: 0.7 },
        { c: [0, y(0.191), 0.006], a: 0.0535 * fat, b: 0.0475 * fat },
        { c: [0, y(0.205), 0.006], a: 0.0535 * fat, b: 0.0475 * fat },
        { c: [0, y(0.207), 0.006], a: 0.050 * fat, b: 0.044 * fat, k: 0.7 }
    ], Math.round(28 * S));
    if (hi) for (let i = -3; i <= 3; i++) {
        const t = i * 0.42, px = 0.0535 * fat * Math.sin(t), pz = 0.006 + 0.0475 * fat * Math.cos(t);
        P.box(0x8a5c12, [px, y(0.198), pz], [0.0135, 0.0125, 0.0036], [0, t, 0]);
        P.ball(i ? FIG.gold : FIG.jade, [px + Math.sin(t) * 0.0016, y(0.198), pz + Math.cos(t) * 0.0016], [0.0044, 0.0038, 0.0017], [0, t, 0], 8);
    }

    // 頭：正面把彩繪臉投影上去，鼻樑、眼窩、嘴唇做出起伏
    P.loft(FIG.skin, [{ c: [0, y(0.316), 0.001], a: 0.0140, b: 0.0140 }, { c: [0, y(0.340), 0.002], a: 0.0140, b: 0.0145 }], hi ? 14 : 8);
    const H = new PaintedShape(), q = hi ? 10 : 5;
    // 頭骨輪廓：由下巴（-1）到頭頂（1），分別控制寬度、正面深度、後腦深度
    const HW = 0.0248, HH = 0.0400, HF = 0.0290, HB = 0.0330, HY = 0.3665, HZ = 0.001;
    const curve = (T, v) => { let k = 0; while (k < T.length - 2 && v > T[k + 1][0]) k++; const [a, b] = [T[k], T[k + 1]], t = Math.max(0, Math.min(1, (v - a[0]) / (b[0] - a[0]))); return a[1] + (b[1] - a[1]) * t * t * (3 - 2 * t) * 0.5 + (b[1] - a[1]) * t * 0.5; };
    const WT = [[-1, 0], [-0.97, 0.34], [-0.88, 0.53], [-0.70, 0.74], [-0.45, 0.90], [-0.15, 0.98], [0.10, 1], [0.45, 0.98], [0.75, 0.78], [0.93, 0.44], [1, 0]];
    const FT = [[-1, 0.30], [-0.97, 0.74], [-0.86, 0.93], [-0.68, 0.95], [-0.45, 0.97], [0.02, 0.96], [0.25, 1], [0.50, 0.95], [0.75, 0.74], [0.93, 0.42], [1, 0]];
    const BT = [[-1, 0], [-0.90, 0.12], [-0.70, 0.36], [-0.40, 0.66], [-0.05, 0.90], [0.30, 1], [0.60, 0.92], [0.80, 0.70], [0.93, 0.42], [1, 0]];
    const bump = (v, c, w) => Math.exp(-(((v - c) / w) ** 2)), pw = v => Math.sign(v) * Math.pow(Math.abs(v), 0.88);
    const surf = (ang, dy, out = 0) => { // 方位角（0＝正前方）、高度、往外長的厚度
        const sx = pw(Math.sin(ang)), cz = pw(Math.cos(ang)), front = cz > 0;
        const w = curve(WT, dy), x = sx * HW * w;
        let z = cz * (front ? HF * curve(FT, dy) : HB * curve(BT, dy));
        if (front) {
            const u = x / HW, nose = dy > -0.43 ? Math.max(0, Math.min(1, (0.12 - dy) / 0.48)) : Math.max(0, 1 + (dy + 0.43) / 0.08);
            z += cz * (0.0066 * nose * bump(u, 0, 0.17) - 0.0016 * (bump(u, 0.52, 0.22) + bump(u, -0.52, 0.22)) * bump(dy, 0.03, 0.11) + 0.0013 * bump(u, 0, 0.34) * bump(dy, -0.66, 0.08));
        }
        return [x + Math.sin(ang) * out, HY + dy * HH, HZ + z + Math.cos(ang) * out];
    };
    // 貼著頭皮的一片（頭髮、鬍鬚），中間厚、邊緣薄
    const patch = (hex, a0, a1, lo, hi2, thick, nA, nS, streak) => {
        const bp = [], bi = [], bs = [];
        for (let i = 0; i <= nA; i++) for (let j = 0; j <= nS; j++) {
            const a = a0 + (a1 - a0) * i / nA, t = j / nS, e = hi2(a) + (lo(a) - hi2(a)) * t;
            const edge = Math.min(1, Math.min(t, 1 - t) * 4 + 0.12) * Math.min(1, Math.min(i, nA - i) / nA * 8 + 0.12);
            bp.push(...surf(a, e, thick * edge + 0.0002)); bs.push(streak && i % 2 ? 1.6 : 0.9);
            if (i < nA && j < nS) { const o = i * (nS + 1) + j; bi.push(o, o + 1, o + nS + 2, o, o + nS + 2, o + nS + 1); }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3)); g.setIndex(bi); g.computeVertexNormals();
        H.add(g, hex, null, bs);
    };
    const head = new THREE.SphereGeometry(1, hi ? 44 : 16, hi ? 34 : 11), hp = head.attributes.position, huv = [];
    for (let i = 0; i < hp.count; i++) {
        const dx = hp.getX(i), dy = Math.max(-1, Math.min(1, hp.getY(i))), dz = hp.getZ(i), ang = Math.atan2(dx, dz), P0 = surf(ang, dy);
        hp.setXYZ(i, ...P0);
        const u = P0[0] / HW, back = Math.max(0, Math.min(1, -dz * 6)); // 後腦取額頭的素色，不會出現第二張臉
        huv.push((st ? 0 : 0.5) + 0.5 * (0.5 + 0.37 * u), 1 - 0.5 * (Math.max(0.02, 0.965 - (dy + 1) / 1.79) * (1 - back) + 0.05 * back));
    }
    head.computeVertexNormals();
    H.add(head, 0xd8d0c8, null, null, huv);
    // 頭髮：耳前留短鬢角，耳後往下到髮際
    const ease = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
    patch(FIG.black, 1.22, Math.PI * 2 - 1.22, a => { const k = Math.min(a, Math.PI * 2 - a); return 0.30 - 0.26 * ease((k - 1.22) / 0.22) - 0.50 * ease((k - 1.55) / 0.35); }, () => 0.62, 0.0011, hi ? 44 : 12, hi ? 8 : 3, false);
    if (hi) [-1, 1].forEach(s => {
        H.ball(FIG.skin, [s * 0.0256, HY - 0.0035, HZ - 0.0045], [0.0022, 0.0084, 0.0044], [0.20, -s * 0.42, s * 0.10], 14);
        H.ball(FIG.skinDark, [s * 0.0272, HY - 0.0025, HZ - 0.0035], [0.0010, 0.0050, 0.0022], [0.20, -s * 0.42, s * 0.10], 8);
    });
    if (hi) [-1, 1].forEach(s => { // 八字鬍：兩撇
        const m = [[0.05, -0.535], [0.17, -0.535], [0.30, -0.585], [0.40, -0.66], [0.45, -0.74]].map(([u, e]) => surf(s * Math.asin(u), e, 0.0004));
        for (let i = 0; i < 4; i++) { const r = [0.0013, 0.0015, 0.0012, 0.0008, 0.0002].map(v => v * (st ? 1.25 : 0.7)); H.rod(FIG.black, m[i], m[i + 1], r[i], r[i + 1], 8); }
    });
    if (st) {
        // 鬍鬚：包住下顎和下巴，再往下收成一束
        patch(FIG.black, -1.25, 1.25, a => -0.985 + 0.72 * Math.pow(Math.abs(a) / 1.25, 4.5), a => -0.79 + 0.54 * Math.pow(Math.abs(a) / 1.25, 1.5), 0.0024, hi ? 36 : 14, hi ? 8 : 4, false);
        H.loft(FIG.black, smoothRings([
            { c: [0, HY - 0.0320, 0.0190], a: 0.0125, b: 0.0095 },
            { c: [0, HY - 0.0410, 0.0235], a: 0.0130, b: 0.0095, f: 0.06 },
            { c: [0, HY - 0.0540, 0.0300], a: 0.0100, b: 0.0068, f: 0.12 },
            { c: [0, HY - 0.0660, 0.0350], a: 0.0055, b: 0.0040, f: 0.14 },
            { c: [0, HY - 0.0700, 0.0362], a: 0.0002, b: 0.0002 }
        ].reverse(), 2), 30, 7); // 由下往上放樣，面才會朝外
    }

    // 幞頭：前低後高，帽翅是從腦後伸出、往下垂的薄圓葉
    const hs = hi ? 34 : 12, hr = r => hi ? smoothRings(r, 2) : r;
    H.loft(FIG.black, hr([
        { c: [0, 0.3800, -0.001], a: 0.0262, b: 0.0330 },
        { c: [0, 0.3812, -0.001], a: 0.0280, b: 0.0350 },
        { c: [0, 0.3940, -0.001], a: 0.0284, b: 0.0348 },
        { c: [0, 0.4040, -0.002], a: 0.0268, b: 0.0318 },
        { c: [0, 0.4110, -0.004], a: 0.0205, b: 0.0240 },
        { c: [0, 0.4135, -0.005], a: 0.0004, b: 0.0004 }
    ]), hs);
    H.loft(FIG.black, hr([
        { c: [0, 0.3920, -0.0190], a: 0.0245, b: 0.0160 },
        { c: [0, 0.4110, -0.0205], a: 0.0236, b: 0.0145 },
        { c: [0, 0.4260, -0.0215], a: 0.0215, b: 0.0120 },
        { c: [0, 0.4345, -0.0215], a: 0.0155, b: 0.0085 },
        { c: [0, 0.4375, -0.0215], a: 0.0004, b: 0.0004 }
    ]), hs);
    if (hi) {
        H.loft(0x2a2830, [{ c: [0, 0.3802, -0.001], a: 0.0285, b: 0.0355 }, { c: [0, 0.3838, -0.001], a: 0.0287, b: 0.0357 }], 34);
        H.ball(FIG.gold, [0, 0.3955, 0.0337], [0.0044, 0.0038, 0.0016], [-0.08, 0, 0], 12);
        H.ball(FIG.jade, [0, 0.3955, 0.0348], [0.0023, 0.0020, 0.0012], [-0.08, 0, 0], 8);
    }
    const wx = hi ? 0.0475 : 0.0420, wl = hi ? 0.0205 : 0.0155;
    [-1, 1].forEach(s => {
        H.rod(FIG.black, [s * 0.020, 0.3920, -0.022], [s * (wx - wl * 0.75), 0.3905, -0.024], 0.0024, 0.0024, 6);
        H.ball(FIG.black, [s * wx, 0.3840, -0.025], [wl, 0.0092, 0.0020], [0, s * 0.18, -s * 0.36], hi ? 18 : 8);
    });
    // 頭比身體略小，敲擊的木人微微轉向樂器
    P.merge(H, new THREE.Matrix4().compose(v3(0, y(0.326) - 0.326 * 0.94, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, st ? 0.16 : 0, 0)), v3(0.94, 0.94, 0.94)));

    if (st) {
        // 不動的那隻手收在腰前
        addSleeve(P, robeHex, [
            { c: [-0.040, y(0.292), 0], a: 0.014, b: 0.016 },
            { c: [-0.060, y(0.276), 0.002], a: 0.020, b: 0.022 },
            { c: [-0.073, y(0.246), 0.008], a: 0.021, b: 0.024, f: 0.04 },
            { c: [-0.071, y(0.222), 0.026], a: 0.020, b: 0.030, f: 0.06, s: -0.006 },
            { c: [-0.054, y(0.214), 0.046], a: 0.016, b: 0.038, f: 0.035, s: -0.016 },
            { c: [-0.040, y(0.214), 0.055], a: 0.013, b: 0.042, f: 0.035, s: -0.022 }
        ], Math.round(20 * S), [0, 0, 1]);
        P.fist([-0.031, y(0.216), 0.061], [0.1, 1, 0.1], [0.75, 0, 0.7]);
    } else {
        // 雙手一上一下握住牌柄，牌子舉在身體左前方，不遮臉
        const px = 0.046, pz = 0.080, W = Math.round(18 * S);
        addSleeve(P, robeHex, [
            { c: [-0.038, y(0.292), 0], a: 0.013, b: 0.015 },
            { c: [-0.056, y(0.274), 0.004], a: 0.018, b: 0.020 },
            { c: [-0.062, y(0.242), 0.018], a: 0.019, b: 0.023, f: 0.04 },
            { c: [-0.044, y(0.216), 0.046], a: 0.017, b: 0.029, f: 0.06, s: -0.006 },
            { c: [-0.012, y(0.203), 0.066], a: 0.013, b: 0.036, f: 0.035, s: -0.016 },
            { c: [0.016, y(0.200), 0.072], a: 0.011, b: 0.040, f: 0.035, s: -0.021 }
        ], W, [0, 0, 1]);
        addSleeve(P, robeHex, [
            { c: [0.038, y(0.292), 0], a: 0.013, b: 0.015 },
            { c: [0.058, y(0.270), 0.004], a: 0.018, b: 0.020 },
            { c: [0.066, y(0.234), 0.016], a: 0.019, b: 0.023, f: 0.04 },
            { c: [0.064, y(0.200), 0.040], a: 0.017, b: 0.027, f: 0.06, s: -0.005 },
            { c: [0.054, y(0.182), 0.062], a: 0.013, b: 0.032, f: 0.035, s: -0.012 }
        ], W, [0, 0, 1]);
        P.rod(FIG.wood, [px, y(0.004), pz], [px, y(0.24), pz], 0.0046, 0.0046, 8);
        if (hi) {
            P.fist([px - 0.001, y(0.201), pz], [0, 1, 0], [0.25, 0, 1], 0.95);
            P.fist([px + 0.001, y(0.178), pz], [0, 1, 0], [-0.25, 0, 1], 0.95);
        } else P.ball(FIG.skin, [px, y(0.190), pz], [0.0095, 0.0190, 0.0085], [0, 0, 0], q);
        // 腰間流蘇
        P.rod(FIG.tassel, [-0.033, y(0.192), 0.043], [-0.035, y(0.150), 0.049], 0.0014, 0.0014, 5);
        P.ball(FIG.jade, [-0.035, y(0.150), 0.050], [0.0042, 0.0042, 0.0042], [0, 0, 0], q);
        P.rod(FIG.tassel, [-0.036, y(0.120), 0.054], [-0.035, y(0.147), 0.051], 0.0044, 0.0028, 8);
    }
    return P.geometry();
}

// 敲擊的手臂：原點在肩膀，手往 +X 伸；手上的東西依原書：左執鈴竿、中執椎、右執撞竿
function buildStrikeArm(robeHex, type) {
    const P = new PaintedShape();
    P.ball(robeHex, [-0.006, -0.004, -0.002], [0.021, 0.0200, 0.0215], [0, 0, 0], 16); // 肩頭，蓋住手臂和身體的接縫
    addSleeve(P, robeHex, [
        { c: [-0.012, 0, -0.002], a: 0.014, b: 0.015 },
        { c: [0.012, 0.001, 0.006], a: 0.018, b: 0.020 },
        { c: [0.034, -0.003, 0.014], a: 0.018, b: 0.027, f: 0.05, s: -0.007 },
        { c: [0.054, -0.004, 0.021], a: 0.016, b: 0.036, f: 0.035, s: -0.018 },
        { c: [0.068, -0.003, 0.025], a: 0.014, b: 0.042, f: 0.035, s: -0.026 }
    ], 20, [0, 1, 0]);
    P.fist([0.077, 0.001, 0.031], type === 'gong' ? [0.75, 0.6, 0.15] : [1, 0, -0.1], [0, 0.35, 1]);
    if (type === 'drum') {
        P.rod(FIG.wood, [0.070, 0.004, 0.030], [0.138, -0.004, 0.036], 0.0036, 0.0032);
        P.ball(0xe6d3ae, [0.141, -0.004, 0.036], [0.0105, 0.0095, 0.0095], [0, 0, 0], 12);
    } else if (type === 'gong') {
        P.rod(FIG.wood, [0.072, -0.004, 0.032], [0.128, 0.040, 0.044], 0.0036, 0.0032);
        P.ball(0xe6d3ae, [0.130, 0.042, 0.045], [0.0100, 0.0100, 0.0090], [0, 0, 0], 12);
    } else {
        const tip = type === 'bell' ? 0.142 : 0.150;
        P.rod(FIG.wood, [0.050, -0.006, 0.037], [tip, type === 'bell' ? 0.004 : 0.016, 0.012], type === 'bell' ? 0.0058 : 0.0034);
        if (type === 'bell') P.rod(0x6d3d1f, [tip - 0.014, 0.004, 0.014], [tip + 0.004, 0.004, 0.011], 0.0076);
    }
    return P.geometry();
}

// 樂器：鼓與架、懸掛的鐘與鈴、金鉦。鐘鈴的原點在懸掛點，才能擺動
function buildInstrument(type) {
    const P = new PaintedShape();
    if (type === 'drum') {
        const A = new THREE.Matrix4().makeRotationZ(Math.PI / 2), L = 0.066, R = 0.083;
        const pts = [[0.074, -L], [0.079, -L * 0.7], [R + 0.006, -L * 0.3], [R + 0.008, 0], [R + 0.006, L * 0.3], [0.079, L * 0.7], [0.074, L]];
        P.add(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), 40), 0x8c1f1a, A);
        [-1, 1].forEach(s => {
            P.rod(0xb8935c, [s * (L - 0.004), 0, 0], [s * (L + 0.002), 0, 0], 0.0765, 0.0765, 40);
            for (let i = 0; i < 28; i++) {
                const a = (i / 28) * Math.PI * 2;
                P.ball(FIG.gold, [s * (L - 0.010), Math.cos(a) * 0.0775, Math.sin(a) * 0.0775], [0.0032, 0.0032, 0.0032], [0, 0, 0], 6);
            }
        });
        // 木架
        [-1, 1].forEach(sx => [-1, 1].forEach(sz => P.rod(FIG.wood, [sx * 0.045, -0.262, sz * 0.062], [sx * 0.045, -0.045, sz * 0.074], 0.0088)));
        [-1, 1].forEach(sx => P.box(FIG.wood, [sx * 0.045, -0.100, 0], [0.015, 0.018, 0.150]));
        [-1, 1].forEach(sz => P.box(FIG.wood, [0, -0.225, sz * 0.064], [0.100, 0.015, 0.013]));
    } else if (type === 'gong') {
        P.add(new THREE.LatheGeometry([[0, 0.004], [0.018, 0.010], [0.024, 0.004], [0.056, 0.003], [0.064, -0.002], [0.066, -0.012], [0.062, -0.012], [0.058, -0.004], [0, -0.003]].map(p => new THREE.Vector2(p[0], p[1])), 36), 0xb98a32, new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(0, -0.075, 0));
        [-1, 1].forEach(s => P.rod(FIG.wood, [s * 0.034, -0.022, -0.004], [s * 0.016, 0.03, -0.004], 0.0022));
    } else {
        const k = type === 'bell' ? 1 : 0.62, top = -0.034;
        const prof = [[0, 0], [0.018, -0.002], [0.031, -0.010], [0.036, -0.022], [0.0385, -0.024], [0.0385, -0.030], [0.037, -0.032], [0.041, -0.066], [0.0435, -0.068], [0.0435, -0.074], [0.042, -0.076], [0.047, -0.104], [0.052, -0.112], [0.049, -0.114], [0.041, -0.100], [0.033, -0.030], [0, -0.014]];
        P.add(new THREE.LatheGeometry(prof.map(p => new THREE.Vector2(p[0] * k, p[1] * k + top)).reverse(), 36), type === 'bell' ? 0x6b5a34 : 0xb08a3a);
        if (type === 'bell') for (let r = 0; r < 2; r++) for (let i = 0; i < 16; i++) {
            const a = (i / 16) * Math.PI * 2;
            P.ball(0x7d6a3e, [Math.sin(a) * (0.0382 + r * 0.0012), top - 0.041 - r * 0.012, Math.cos(a) * (0.0382 + r * 0.0012)], [0.0028, 0.0028, 0.0028], [0, 0, 0], 6);
        }
        P.rod(0x3a2a1c, [0, top - 0.002, 0], [0, 0.002, 0], 0.0040, 0.0040, 8);
        P.add(new THREE.TorusGeometry(0.0085, 0.0026, 8, 16), 0x6b5a34, new THREE.Matrix4().makeTranslation(0, top + 0.006, 0));
    }
    return P.geometry();
}

function celestialVec3(raDeg, decDeg, rad) {
    const ra = THREE.MathUtils.degToRad(raDeg);
    const dec = THREE.MathUtils.degToRad(decDeg);
    return new THREE.Vector3(
        -rad * Math.cos(dec) * Math.cos(ra),
        rad * Math.sin(dec),
        rad * Math.cos(dec) * Math.sin(ra)
    );
}

function buildSystem5_GlobeAndArmillary() {
    scene.add(
        groups.midGlobeBox,
        groups.midGlobeSphere,
        groups.upperDragonsLiuHe,
        groups.upperSanChen,
        groups.upperSiYou,
        groups.skyAndBeams,
        groups.cadGuides
    );

    // 1. 中層密室「渾象」：半透明剖視地平水跌木櫃 + 1024x512 三垣二十八宿球體 + 72 齒赤道大牙輪
    const cabH = GLOBE_Y - MID_SLAB_Y;
    const cabBox = new THREE.Mesh(bevelBox(2.65, cabH, 2.65), MAT.globeCabinet);
    cabBox.position.set(0, MID_SLAB_Y + cabH * 0.5, 0);
    groups.midGlobeBox.add(cabBox);

    const horizonRim = new THREE.Mesh(new THREE.TorusGeometry(GLOBE_R + 0.16, 0.05, 14, 112), MAT.redLacquer);
    horizonRim.rotation.x = Math.PI / 2;
    horizonRim.position.y = GLOBE_Y;
    groups.midGlobeBox.add(horizonRim);

    [0.25, 0.75, 1.25, 1.75].forEach(q => {
        const a = q * Math.PI, leg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, cabH, 14), MAT.redLacquer);
        leg.position.set(Math.cos(a) * (GLOBE_R + 0.16), MID_SLAB_Y + cabH * 0.5, Math.sin(a) * (GLOBE_R + 0.16));
        groups.midGlobeBox.add(leg);
    });

    const globePolarFrame = new THREE.Group();
    globePolarFrame.position.set(0, GLOBE_Y, 0);
    globePolarFrame.rotation.x = POLAR_TILT_X;
    groups.midGlobeSphere.add(globePolarFrame);

    globeRotor = new THREE.Group();
    globePolarFrame.add(globeRotor);

    const gSphere = new THREE.Mesh(new THREE.SphereGeometry(GLOBE_R, 72, 48), MAT.celestialGlobe);
    gSphere.castShadow = true;
    globeRotor.add(gSphere);

    // 72 齒赤道大牙輪箍於球腰
    const gEqGear = createExtrudedGear({
        teeth: 72, module: 0.0315, thickness: 0.075, boreR: 0.1,
        hollowR: GLOBE_R - 0.005, material: MAT.gildedGold
    });
    gEqGear.rotation.x = Math.PI / 2;
    globeRotor.add(gEqGear);

    // 23.57° 黃道金環與重點目標星發光星珠
    const gEcRing = new THREE.Mesh(new THREE.TorusGeometry(GLOBE_R + 0.02, 0.016, 14, 112), MAT.gildedGold);
    gEcRing.rotation.x = Math.PI / 2 - OBLIQUITY_RAD;
    globeRotor.add(gEcRing);

    Object.keys(TARGET_STARS).forEach(k => {
        const st = TARGET_STARS[k];
        const pos = celestialVec3(st.raDeg, st.decDeg, GLOBE_R + 0.03);
        const bead = new THREE.Mesh(
            new THREE.SphereGeometry(k === 'sun' ? 0.055 : 0.042, 24, 16),
            new THREE.MeshBasicMaterial({ color: st.color })
        );
        bead.position.copy(pos);
        globeRotor.add(bead);
        globeStarBeads[k] = bead;
    });

    // 2. 上層露臺「渾儀」：十字水跌基座 + 四角螺旋青銅盤龍柱 + 六合・三辰・四游三層同心環 + 窺管
    const baseCrossY = UPPER_SLAB_Y + 0.08;
    [Math.PI / 4, -Math.PI / 4].forEach(ry => { // 四臂對準四根龍柱，柱腳站在水趺上
        const cross = new THREE.Mesh(bevelBox(R_LIUHE * 1.92 + 0.5, 0.16, 0.34), MAT.baseBronze);
        cross.position.set(0, baseCrossY, 0);
        cross.rotation.y = ry;
        groups.upperDragonsLiuHe.add(cross);
    });

    // 四角螺旋盤龍青銅柱托起地平單環
    const colH = ARMILLARY_Y - baseCrossY - 0.06;
    for (let d = 0; d < 4; d++) {
        const da = (d / 4) * Math.PI * 2 + Math.PI / 4;
        const dx = Math.cos(da) * (R_LIUHE * 0.96);
        const dz = Math.sin(da) * (R_LIUHE * 0.96);

        const dGrp = new THREE.Group();
        dGrp.position.set(dx, baseCrossY + 0.08, dz);
        dGrp.rotation.y = -da;
        groups.upperDragonsLiuHe.add(dGrp);

        dGrp.add(realDragon(colH, d % 2));
    }

    // 外層固定【六合儀】（地平單環 + 子午天經雙環 + 天常赤道環）
    const liuHeCenter = new THREE.Group();
    liuHeCenter.position.set(0, ARMILLARY_Y, 0);
    groups.upperDragonsLiuHe.add(liuHeCenter);

    const lhHorizon = new THREE.Mesh(new THREE.TorusGeometry(R_LIUHE + 0.04, 0.042, 14, 112), MAT.agedBronze);
    lhHorizon.rotation.x = Math.PI / 2;
    liuHeCenter.add(lhHorizon);

    const lhMeridian = new THREE.Mesh(new THREE.TorusGeometry(R_LIUHE, 0.036, 14, 112), MAT.patinaBronze);
    lhMeridian.rotation.y = Math.PI / 2;
    liuHeCenter.add(lhMeridian);

    // 中層自動追星【三辰儀】（璿璣環 + 赤道環 + 23.57° 黃道環 + 南極底端「天轂」實齒輪）
    groups.upperSanChen.position.set(0, ARMILLARY_Y, 0);
    const scPolar = new THREE.Group();
    scPolar.rotation.x = POLAR_TILT_X;
    groups.upperSanChen.add(scPolar);

    sanChenRotor = new THREE.Group();
    scPolar.add(sanChenRotor);

    sanChenRotor.add(new THREE.Mesh(new THREE.TorusGeometry(R_SANCHEN, 0.028, 14, 112), MAT.gildedGold));
    const scEq = new THREE.Mesh(new THREE.TorusGeometry(R_SANCHEN, 0.028, 14, 112), MAT.gildedGold);
    scEq.rotation.x = Math.PI / 2;
    sanChenRotor.add(scEq);

    const scEc = new THREE.Mesh(new THREE.TorusGeometry(R_SANCHEN - 0.02, 0.024, 14, 112), MAT.agedBronze);
    scEc.rotation.x = Math.PI / 2 - OBLIQUITY_RAD;
    sanChenRotor.add(scEc);

    const tianGuGear = createExtrudedGear({
        teeth: 54, module: 0.0166, thickness: 0.075, boreR: 0.06, spokeCount: 5, material: MAT.gildedGold
    });
    tianGuGear.rotation.x = Math.PI / 2;
    tianGuGear.position.y = -(R_LIUHE + 0.12);
    sanChenRotor.add(tianGuGear);

    // 內層【四游儀】與青銅【窺管（望筒）】
    groups.upperSiYou.position.set(0, ARMILLARY_Y, 0);
    const syPolar = new THREE.Group();
    syPolar.rotation.x = POLAR_TILT_X;
    groups.upperSiYou.add(syPolar);

    siYouRotor = new THREE.Group();
    syPolar.add(siYouRotor);

    siYouRotor.add(new THREE.Mesh(new THREE.TorusGeometry(R_SIYOU, 0.025, 14, 112), MAT.patinaBronze));
    siYouRotor.add(new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, R_LIUHE * 2.1, 12), MAT.forgedIron));

    sightTubePivot = new THREE.Group();
    siYouRotor.add(sightTubePivot);
    const sightTube = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, R_SIYOU * 2.08, 14), MAT.gildedGold);
    sightTubePivot.add(sightTube);

    // 3. 外圍夜空天穹星野 + 窺管金色準直追星光束 + 渾儀⇔渾象雙層同步虛線
    const skyPolar = new THREE.Group();
    skyPolar.position.set(0, ARMILLARY_Y, 0);
    skyPolar.rotation.x = POLAR_TILT_X;
    groups.skyAndBeams.add(skyPolar);

    skyDomeRotor = new THREE.Group();
    skyPolar.add(skyDomeRotor);

    // 天空也用同一份真實恆星，亮星較大
    [[-2, 2, 0.5], [2, 3.4, 0.32], [3.4, 4.8, 0.19]].forEach(([lo, hi, size]) => {
        const arr = [];
        for (let i = 0; i < SKY_STARS.length; i += 3) {
            if (SKY_STARS[i + 2] >= lo && SKY_STARS[i + 2] < hi) arr.push(...celestialVec3(SKY_STARS[i], SKY_STARS[i + 1], SKY_DOME_R).toArray());
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
        skyDomeRotor.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xe6eefc, size, transparent: true, opacity: 0.85, fog: false })));
    });

    Object.keys(TARGET_STARS).forEach(k => {
        const st = TARGET_STARS[k];
        const v = celestialVec3(st.raDeg, st.decDeg, SKY_DOME_R);
        const sMesh = new THREE.Mesh(
            new THREE.SphereGeometry(k === 'sun' ? 0.50 : 0.35, 28, 20),
            new THREE.MeshBasicMaterial({ color: st.color })
        );
        sMesh.position.copy(v);
        skyDomeRotor.add(sMesh);
        skyStarBeads[k] = sMesh;
    });

    // 窺管金色準直追星光束與鎖定準星環
    sightBeamLine = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 1, 0)]),
        new THREE.LineBasicMaterial({ color: 0xffe082, transparent: true, opacity: 0.90 })
    );
    const coneGeo = new THREE.CylinderGeometry(0.03, 0.13, 1.0, 10, 1, true);
    coneGeo.translate(0, 0.5, 0);
    sightBeamCone = new THREE.Mesh(
        coneGeo,
        new THREE.MeshBasicMaterial({ color: 0xffd54f, transparent: true, opacity: 0.20, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false })
    );
    targetReticle = new THREE.Mesh(
        new THREE.RingGeometry(0.70, 0.92, 28),
        new THREE.MeshBasicMaterial({ color: 0x4db6ac, transparent: true, opacity: 0.9, side: THREE.DoubleSide })
    );
    dualSyncLine = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, -1, 0)]),
        new THREE.LineDashedMaterial({ color: 0x4db6ac, dashSize: 0.22, gapSize: 0.14, transparent: true, opacity: 0.85 })
    );
    groups.skyAndBeams.add(sightBeamLine, sightBeamCone, targetReticle, dualSyncLine);

    // 初始化 6 條全塔 CAD 爆炸分解導引虛線
    for (let i = 0; i < 6; i++) {
        const l = new THREE.Line(
            new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
            new THREE.LineDashedMaterial({ color: 0xd4a853, dashSize: 0.24, gapSize: 0.15, transparent: true, opacity: 0.88 })
        );
        l.visible = false;
        groups.cadGuides.add(l);
        cadLineList.push(l);
    }
}

// =========================================================================
// 9. 全塔物理模擬、四階段擒縱連動與立體 CAD 爆炸分解更新迴圈
// =========================================================================
const AXIS_X = new THREE.Vector3(1, 0, 0), AXIS_Y = new THREE.Vector3(0, 1, 0);
let liftAngle = 0, showLift = true;
let prevPhase = -1;
let lastAnnouncedStep = -1;
const SHORT_PHASES = ['蓄水', '擊關舌', '開鎖', '鎖定'];

// 只在內容改變時才寫入 DOM
const domCache = {};
function setText(id, text) {
    const c = domCache[id] || (domCache[id] = { el: document.getElementById(id), v: null });
    if (c.v !== text) { c.v = text; c.el.textContent = text; }
}

function keLabel(ke) {
    const k = keAt(Math.floor(ke * STEPS_PER_KE + 1e-4));
    return SHICHEN_24[k.half] + KE_NAMES[k.sub];
}

function triggerBellDrumStrike(step, withAudio = true) {
    setText('compact-shichen', keLabel(step / STEPS_PER_KE));

    // 時正扣鐘、時初搖鈴、刻至擊鼓
    const kind = strikeKind(step);
    strikeTimers[kind] = 1.0;
    soundWaveRings[{ handbell: 0, drum: 1, bell: 2 }[kind]].timer = 1.0;
    if (withAudio) audioSynth[{ handbell: 'playHandbell', drum: 'playDrum', bell: 'playBell' }[kind]]();
    setText('strike-toast', { handbell: '搖鈴', drum: '擊鼓', bell: '扣鐘' }[kind]);
}

// 夜漏金鉦：走到日入、昏、各更籌、待旦、曉、日出，第四層木人就擊鉦
function nightEvent(step) {
    const n = mod(step, STEPS_PER_DAY);
    return nightTier.ke.find(f => mod(Math.round(f.ke * STEPS_PER_KE), STEPS_PER_DAY) === n);
}
function strikeGong(step, withAudio = true) {
    if (!nightEvent(step)) return false;
    strikeTimers.gong = 1.0;
    soundWaveRings[3].timer = 1.0;
    if (withAudio) audioSynth.playGong();
    return true;
}

// 到目前為止放過幾斗（從子正起算）
const totalSteps = () => Math.round(shichenStepOffset * STEPS_PER_KE) + stepCount;
const currentKe = () => totalSteps() / STEPS_PER_KE;

// 跳到某一刻：以「目前已走格數」換算，走環上較短的方向
function jumpToKe(ke) {
    if (cycleProgress >= 0.63) stepCount++;
    cycleProgress = 0;
    singleStepActive = false;
    let diff = (ke - currentKe()) % KE_PER_DAY;
    if (diff > 50) diff -= KE_PER_DAY;
    if (diff < -50) diff += KE_PER_DAY;
    targetJumpOffset = Math.round((shichenStepOffset + diff) * STEPS_PER_KE) / STEPS_PER_KE;
}

const tmpV = new THREE.Vector3();
// 目標星的地平高度（度）
function targetAltitude(star, skyAngle) {
    const v = celestialVec3(star.raDeg, star.decDeg, 1).applyAxisAngle(AXIS_Y, -skyAngle).applyAxisAngle(AXIS_X, POLAR_TILT_X);
    return THREE.MathUtils.radToDeg(Math.asin(v.y));
}

function setLinePts(line, pA, pB) {
    const attr = line.geometry.attributes.position;
    attr.setXYZ(0, pA.x, pA.y, pA.z);
    attr.setXYZ(1, pB.x, pB.y, pB.z);
    attr.needsUpdate = true;
    if (line.material && line.material.isLineDashedMaterial) line.computeLineDistances();
}

const chainTop = new THREE.Vector3(), chainEnd = new THREE.Vector3(), chainAxis = new THREE.Vector3();
function updateMasterSimulation(dt) {
    // 1. 頂部九段式活動板屋平滑推開／闔上
    roofLerp += ((roofOpen ? 1.0 : 0.0) - roofLerp) * Math.min(1, dt * 5.5);
    roofPanelsL.forEach(({ grp, idx }) => {
        const stg = 1 + (idx % 2) * 0.06;
        grp.position.x = -0.04 - roofLerp * 2.35 * stg;
        grp.position.y = ROOF_EAVE_Y + 0.76 + roofLerp * 0.16;
        grp.rotation.z = -roofLerp * 0.22;
    });
    roofPanelsR.forEach(({ grp, idx }) => {
        const stg = 1 + (idx % 2) * 0.06;
        grp.position.x = 0.04 + roofLerp * 2.35 * stg;
        grp.position.y = ROOF_EAVE_Y + 0.76 + roofLerp * 0.16;
        grp.rotation.z = roofLerp * 0.22;
    });
    if (roofRidgeCap) {
        roofRidgeCap.position.x = -roofLerp * 2.65;
        roofRidgeCap.position.y = ROOF_EAVE_Y + 0.85 + roofLerp * 0.20;
    }

    // 2. 全塔五大系統立體 CAD 爆炸分解（0% ~ 100%）+ 金色裝配導引虛線
    explodeCurrent += (explodeTarget - explodeCurrent) * Math.min(1, dt * 7.0);
    const ex = explodeCurrent;

    groups.slidingRoof.position.y = ex * 3.0;                         // 活動板屋向上升起 (+Y)
    groups.shellLeftWall.position.x = -ex * 3.2;                      // 左格眼木障向左退開 (-X)
    groups.shellRightWall.position.x = ex * 3.2;                      // 右格眼木障向右退開 (+X)
    groups.shellFrontWings.position.z = ex * 2.4;                     // 正面兩翼格眼牆向前退開 (+Z)
    groups.shellRearWall.position.z = -ex * 2.0;                      // 後格眼牆退開 (-Z)
    groups.rearWaterwheel.position.z = -ex * 3.6;                     // 後側樞輪與天衡擒縱架向後拉出 (-Z)
    groups.leftTianZhu.position.x = -ex * 2.4;                        // 左側木製天柱與三級齒輪向左移出 (-X)
    groups.powerFlow.position.x = -ex * 2.4;
    groups.pagodaFacade.position.z = ex * 3.3;                        // 正面五層斗拱木閣門樓向前滑出 (+Z)
    groups.midGlobeSphere.position.y = ex * 0.7;                      // 中層渾象自木櫃垂直升起 (+Y)
    groups.upperSanChen.position.set(                                 // 上層渾儀三辰儀沿 34.8° 極軸抽離
        0, ARMILLARY_Y + POLAR_AXIS_DIR.y * ex * 2.8, POLAR_AXIS_DIR.z * ex * 2.8
    );
    groups.upperSiYou.position.set(                                   // 上層四游儀與窺管沿 34.8° 極軸抽離
        0, ARMILLARY_Y + POLAR_AXIS_DIR.y * ex * 4.6, POLAR_AXIS_DIR.z * ex * 4.6
    );

    const showCad = ex > 0.02;
    cadLineList.forEach(l => { l.visible = showCad; });
    if (showCad) {
        setLinePts(cadLineList[0], new THREE.Vector3(0, ROOF_EAVE_Y, 0), new THREE.Vector3(0, ROOF_EAVE_Y + groups.slidingRoof.position.y, 0));
        setLinePts(cadLineList[1], new THREE.Vector3(WHEEL_X, WHEEL_Y, -2.5), new THREE.Vector3(WHEEL_X, WHEEL_Y, WHEEL_Z + groups.rearWaterwheel.position.z));
        setLinePts(cadLineList[2], new THREE.Vector3(TIANZHU_X, DAY_NIGHT_Y, TIANZHU_Z), new THREE.Vector3(TIANZHU_X + groups.leftTianZhu.position.x, DAY_NIGHT_Y, TIANZHU_Z));
        setLinePts(cadLineList[3], new THREE.Vector3(0, 2.75, PAGODA_WHEEL_R), new THREE.Vector3(0, 2.75, FACADE_Z + groups.pagodaFacade.position.z));
        setLinePts(cadLineList[4], new THREE.Vector3(0, GLOBE_Y, 0), new THREE.Vector3(0, GLOBE_Y + groups.midGlobeSphere.position.y, 0));
        setLinePts(cadLineList[5], new THREE.Vector3(0, ARMILLARY_Y, 0), groups.upperSiYou.position.clone());
    }

    // 3. 平水壺注水水滴動畫
    const dAttr = waterDropPoints.geometry.attributes.position;
    const flowRate = (isPlaying || singleStepActive) ? waterSpeed : 0.18;
    for (let i = 0; i < dAttr.count; i++) {
        let y = dAttr.getY(i) - dt * 2.5 * flowRate;
        if (y < WHEEL_Y + 0.07) y = 3.58;
        dAttr.setXYZ(i, 1.98 - (3.58 - y) * 0.12, y, WHEEL_Z);
    }
    dAttr.needsUpdate = true;

    // 4. 時辰快速跳轉平滑過渡
    if (targetJumpOffset !== null) {
        const diff = targetJumpOffset - shichenStepOffset;
        if (Math.abs(diff) < 0.04) {
            shichenStepOffset = targetJumpOffset;
            targetJumpOffset = null;
            triggerBellDrumStrike(totalSteps(), true);
        } else {
            // 用實際經過時間，慢的裝置也在約一秒內到達；途中時辰文字跟著走
            shichenStepOffset += diff * (1 - Math.exp(-8 * frameSeconds));
            setText('compact-shichen', keLabel(currentKe()));
        }
    }

    // 5. 四階段水力擒縱步進物理狀態機（①注水蓄重 -> ②壓下樞衡 -> ③開鎖步進10° -> ④復位鎖定）
    if ((isPlaying || singleStepActive) && targetJumpOffset === null) {
        cycleProgress += dt * 0.32 * waterSpeed;
        if (cycleProgress >= 1.0) {
            cycleProgress -= 1.0;
            stepCount++;
            const total = totalSteps();
            if (total !== lastAnnouncedStep) {
                if (isReport(total)) triggerBellDrumStrike(total, true);
                strikeGong(total);
                lastAnnouncedStep = total;
            }
            if (singleStepActive) {
                singleStepActive = false;
                cycleProgress = 0;
                syncPlayBtn();
            }
        }
    }

    const phaseIdx = cycleProgress < 0.48 ? 0 : cycleProgress < 0.63 ? 1 : cycleProgress < 0.85 ? 2 : 3;
    const pose = escapementPose(cycleProgress), stepLerp = pose.wheel;
    const waterFill = phaseIdx === 0 ? cycleProgress / 0.48 : phaseIdx === 3 ? 0 : 1;
    const splashOp = phaseIdx === 2 ? Math.sin((cycleProgress - 0.63) / 0.22 * Math.PI) * 0.85 : 0;
    if (phaseIdx === 2) torquePulse = Math.max(torquePulse, splashOp / 0.85);
    torquePulse = Math.max(0, torquePulse - dt * 2.2);

    // 6. 套用後側樞輪、36 受水壺水位與天衡連桿變換
    const continuousSteps = shichenStepOffset * STEPS_PER_KE + stepCount + stepLerp;
    const absWheelAngle = continuousSteps * STEP_ANGLE, curWheelAngle = -absWheelAngle;
    wheelRotor.rotation.z = curWheelAngle;

    shuHengPivot.rotation.z = pose.fork;
    shuQuanHang.rotation.z = -pose.fork;
    guanShePivot.rotation.z = pose.she;
    tianTiaoRod.position.y = WHEEL_Y + ESC.she[1] + ESC.tiao[1] - pose.drop;
    tianHengPivot.rotation.z = -pose.heng;
    tianQuanHang.rotation.z = tianGuanHang.rotation.z = pose.heng;
    const lift = ESC.chainArm * Math.sin(pose.heng), lockArm = ESC.lock[0] - ESC.heng[0] + ESC.chainArm;
    leftLockPivot.rotation.z = -Math.asin(lift / lockArm);
    rightLockPivot.rotation.z = pose.pawl;
    // 天衡提起左天鎖的繩子，兩端各自跟著動
    const slope = (ESC.lockTip[1] - ESC.lock[1]) / (ESC.lock[0] - ESC.lockTip[0]);
    chainTop.set(WHEEL_X + ESC.heng[0] - ESC.chainArm, WHEEL_Y + ESC.heng[1] + lift, WHEEL_Z);
    chainEnd.set(chainTop.x, WHEEL_Y + ESC.lock[1] + slope * lockArm + lift, WHEEL_Z);
    lockChain.position.copy(chainTop).add(chainEnd).multiplyScalar(0.5);
    lockChain.scale.y = chainTop.y - chainEnd.y;

    // 更新 InstancedMesh 36 只受水壺動態水體
    for (let i = 0; i < BUCKET_COUNT; i++) {
        const baseA = i * STEP_ANGLE;
        let wAng = (baseA + curWheelAngle) % (Math.PI * 2);
        if (wAng > Math.PI) wAng -= Math.PI * 2;
        if (wAng < -Math.PI) wAng += Math.PI * 2;

        let lvl = 0;
        if (wAng > -0.18 * stepLerp - 0.02 && wAng < 0.09 && i === ((Math.round(continuousSteps - stepLerp) % 36) + 36) % 36) lvl = stepLerp < 1 ? Math.max(waterFill, stepLerp > 0 ? 1 : 0) : 0.9;
        else if (wAng < -0.02 && wAng > -1.80) lvl = 0.90;
        else if (wAng <= -1.80 && wAng > -2.35) lvl = Math.max(0, (wAng + 2.35) / 0.55) * 0.90;

        const ca = Math.cos(baseA), sa = Math.sin(baseA);
        bucketDummy.position.set(ca * (WHEEL_R - 0.02), sa * (WHEEL_R - 0.02), 0);
        bucketDummy.rotation.set(0, 0, baseA - 0.15);
        bucketDummy.translateY(-0.078); // 水從斗底往上漲
        if (lvl > 0.02) {
            bucketDummy.scale.set(1, lvl, 1);
        } else {
            bucketDummy.scale.set(0.001, 0.001, 0.001);
        }
        bucketDummy.updateMatrix();
        bucketWaterInstanced.setMatrixAt(i, bucketDummy.matrix);
    }
    bucketWaterInstanced.instanceMatrix.needsUpdate = true;

    splashPoints.material.opacity = splashOp;
    if (splashOp > 0.05) {
        const spA = splashPoints.geometry.attributes.position;
        for (let i = 0; i < spA.count; i++) {
            spA.setXYZ(i, WHEEL_X - 0.3 + Math.sin(i * 3.7) * 0.35, 1.15 - (i / spA.count) * 0.75, WHEEL_Z + Math.cos(i * 4.1) * 0.18);
        }
        spA.needsUpdate = true;
    }

    // 7. 全塔三層齒輪傳動鏈、五層報時輪閣、中層渾象、上層渾儀與天穹同步運動
    horizDriveShaft.rotation.z = curWheelAngle;
    // 昇水靠人力轉河車，不受樞輪節制：上輪往東轉，下輪被撥牙推著往西轉
    if (isPlaying || singleStepActive) liftAngle += dt * 0.42 * waterSpeed;
    liftUpper.rotation.z = -liftAngle;
    liftLower.rotation.z = liftAngle;
    groups.waterLift.visible = showLift;

    // 下層五層報時輪閣與上中兩層星象周日角（結合時辰跳轉偏移 shichenStepOffset + 擒縱累計步進）
    const diurnalAngle = continuousSteps / STEPS_PER_DAY * Math.PI * 2;
    // 地轂 12：天柱下輪 50、天柱中輪 12：機輪 144 → 樞輪五十圈，機輪一圈（一晝夜）
    // 天輪 72：後轂 10、前轂 10：赤道牙 72；天柱上輪 10：後轂 20、前轂 9：天運環 54 → 渾象、渾儀都和機輪同速
    tianZhuRotor.rotation.y = -diurnalAngle * 12;
    tianAxisShaft.rotation.y = diurnalAngle * 7.2;
    upperSlantShaft.rotation.z = -diurnalAngle * 6;
    // 夏至太陽（赤經 90°）在午正時位於正南中天
    const skyAngle = diurnalAngle - Math.PI + skyOffset;

    pagodaCentralRotor.rotation.y = diurnalAngle;
    globeRotor.rotation.y = -skyAngle;
    sanChenRotor.rotation.y = -skyAngle;
    skyDomeRotor.rotation.y = -skyAngle;

    // 8. 頂層三門司辰擊鐘鼓鉦揮臂與金色音波擴散光環
    ['handbell', 'drum', 'bell', 'gong'].forEach(k => {
        if (strikeTimers[k] > 0) strikeTimers[k] = Math.max(0, strikeTimers[k] - dt * 2.4);
    });
    const hit = k => Math.sin(strikeTimers[k] * Math.PI);
    f1DrumArm.swing.value = hit('drum');                          // 槌子平時立著，敲擊時落下
    f1HandbellArm.swing.value = hit('handbell');
    f1BellArm.swing.value = hit('bell');
    f4GongArm.swing.value = hit('gong');
    strikeInst.gong.rotation.z = Math.sin(strikeTimers.gong * Math.PI * 3) * 0.10;
    strikeInst.handbell.rotation.z = Math.sin(strikeTimers.handbell * Math.PI * 4) * 0.36;
    strikeInst.bell.rotation.z = Math.sin(strikeTimers.bell * Math.PI * 2) * 0.05;

    soundWaveRings.forEach(sw => {
        if (sw.timer > 0) {
            sw.timer = Math.max(0, sw.timer - dt * 1.5);
            const sc = 1 + (1 - sw.timer) * 3.8;
            sw.mesh.scale.set(sc, sc, 1);
            sw.mesh.material.opacity = sw.timer * 0.85;
        } else {
            sw.mesh.material.opacity = 0;
        }
    });

    // 9. 上層渾儀四游儀與青銅窺管自動追星鎖定 + 準直視線光束 + 雙層同步虛線
    const targetStar = TARGET_STARS[activeStarKey] || TARGET_STARS.antares;
    const desiredRA = targetStar.raDeg;
    const desiredPD = 90 - targetStar.decDeg;

    let dRA = desiredRA - currentAimRA;
    while (dRA > 180) dRA -= 360;
    while (dRA < -180) dRA += 360;
    currentAimRA = (currentAimRA + dRA * Math.min(1, dt * 7.5) + 360) % 360;
    currentAimPD += (desiredPD - currentAimPD) * Math.min(1, dt * 7.5);

    siYouRotor.rotation.y = THREE.MathUtils.degToRad(currentAimRA) - skyAngle;
    const altDeg = targetAltitude(targetStar, skyAngle);
    const starUp = altDeg > 0;
    sightTubePivot.rotation.z = THREE.MathUtils.degToRad(currentAimPD);

    const pulseS = 1.0 + Math.sin(clock.elapsedTime * 5.0) * 0.25;
    Object.keys(globeStarBeads).forEach(k => {
        const sel = (k === activeStarKey);
        globeStarBeads[k].scale.setScalar(sel ? pulseS * 1.35 : 1.0);
        skyStarBeads[k].scale.setScalar(sel ? pulseS * 1.35 : 1.0);
    });

    // 當板屋開啟且顯示流光/視線時，繪製金色追星光束與渾儀⇔渾象同步線
    const beamVisible = showFlowAndLabels && roofLerp > 0.25 && starUp;
    sightBeamLine.visible = sightBeamCone.visible = targetReticle.visible = dualSyncLine.visible = beamVisible;
    if (beamVisible) {
        sightTubePivot.updateWorldMatrix(true, false);
        globeRotor.updateWorldMatrix(true, false);
        const pStart = sightTubePivot.localToWorld(new THREE.Vector3(0, R_SIYOU, 0));
        const pEnd = sightTubePivot.localToWorld(new THREE.Vector3(0, SKY_DOME_R, 0));
        setLinePts(sightBeamLine, pStart, pEnd);

        const bVec = pEnd.clone().sub(pStart);
        sightBeamCone.position.copy(pStart);
        sightBeamCone.scale.set(1, bVec.length(), 1);
        sightBeamCone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), bVec.clone().normalize());

        targetReticle.position.copy(pEnd.clone().lerp(pStart, 0.02));
        targetReticle.lookAt(pStart);
        targetReticle.rotation.z = clock.elapsedTime * 0.8;

        const worldGlobePt = globeRotor.localToWorld(celestialVec3(currentAimRA, 90 - currentAimPD, GLOBE_R + 0.04));
        setLinePts(dualSyncLine, groups.upperSiYou.position.clone(), worldGlobePt);
    }

    // 10. 動力流光粒子動畫
    groups.powerFlow.visible = showFlowAndLabels;
    if (showFlowAndLabels) {
        const vel = (0.28 + torquePulse * 1.15) * (isPlaying ? waterSpeed : 0.3);
        flowPaths.forEach(fp => {
            fp.mat.size = 0.16 + torquePulse * 0.15;
            fp.mat.opacity = 0.62 + torquePulse * 0.38;
            const attr = fp.points.geometry.attributes.position;
            for (let i = 0; i < fp.phases.length; i++) {
                fp.phases[i] = (fp.phases[i] + dt * vel) % 1.0;
                const pt = fp.curve.getPoint(fp.phases[i], tmpV);
                attr.setXYZ(i, pt.x, pt.y, pt.z);
            }
            attr.needsUpdate = true;
        });
    }

    // 11. 更新狀態列與解說面板
    miniWaterBar.style.transform = `scaleX(${waterFill.toFixed(2)})`;
    if (phaseIdx !== prevPhase) {
        prevPhase = phaseIdx;
        setText('compact-phase', SHORT_PHASES[phaseIdx]);
        for (let i = 0; i < 4; i++) document.getElementById(`phase-${i}`).classList.toggle('on', i === phaseIdx);
    }
    const nowK = keAt(totalSteps());
    setText('tele-steps', `${nowK.into} / ${nowK.len}`);
    setText('tele-wheel', `${Math.round(THREE.MathUtils.radToDeg(absWheelAngle)) % 360}°`);
    setText('tele-alt', `${Math.round(altDeg)}°`);
    const starName = targetStar.name.replace(/\(.*/, '');
    setText('star-note', starUp ? `${starName}在地平線上，望筒正對著它。` : `${starName}目前在地平線下，看不到。換個時辰試試。`);
}

// =========================================================================
// 10. 7 大導覽視角、外殼三態剖視切換與 UI 互動控制
// =========================================================================
const CAMERA_PRESETS = {
    panorama:   { pos: [12.5, 9.8, 15.6],  look: [0.0, 6.2, -0.4], scale: 1.22 },
    lowAngle:   { pos: [-2.65, 2.35, 8.35], look: [0.25, 3.25, 1.15], scale: 1.14 },
    escapement: { pos: [-4.4, 5.6, -10.0], look: [WHEEL_X + 0.5, 3.5, WHEEL_Z], scale: 1.20 },
    lift:       { pos: [5.4, 5.6, -13.2], look: [1.5, 2.75, -5.0], scale: 1.16 },
    tianzhu:    { pos: [-8.6, 5.7, -1.5],   look: [TIANZHU_X, 5.3, -1.3], scale: 1.18 },
    pagoda:     { pos: [0.0, 3.3, 8.6],    look: [0.0, 2.9, 1.8], scale: 1.42 },
    globe:      { pos: [0.75, 7.75, 4.5],  look: [0.0, GLOBE_Y, 0.0], scale: 1.18 },
    armillary:  { pos: [1.9, 14.3, 4.9],   look: [0.0, ARMILLARY_Y - 0.1, 0.0], scale: 1.12 }
};

function switchPreset(key) {
    const p = CAMERA_PRESETS[key] || CAMERA_PRESETS.panorama;
    showLift = key !== 'escapement'; // 看擒縱時先收起前面的昇水架，才不會擋住格叉
    orbitCtrl.flyTo(p.pos, p.look, p.scale);

    // 若切換至渾儀視角且板屋關閉，自動滑開板屋方便觀察追星
    if (key === 'armillary' && !roofOpen) {
        roofOpen = true;
        syncRoofBtn();
    }

    document.querySelectorAll('.preset-btn').forEach(btn => {
        const active = btn.dataset.preset === key;
        btn.setAttribute('aria-current', active);
        if (active) btn.parentElement.scrollTo({ left: btn.offsetLeft - 40, behavior: 'smooth' });
    });
    setText('info-title', p === CAMERA_PRESETS[key] ? PRESET_INFO[key].title : PRESET_INFO.panorama.title);
    setText('info-desc', (PRESET_INFO[key] || PRESET_INFO.panorama).desc);
}

function applyShellMode() {
    
    if (shellMode === 0) {
        // 半剖透視（預設：《新儀象法要》經典構型——正面保留五層木閣與左右十字格眼翼牆，側面高透視露出內部全套機械）
        groups.shellFrontWings.visible = true;
        groups.shellLeftWall.visible = true;
        groups.shellRightWall.visible = true;
        groups.shellRearWall.visible = false;
        setSideWalls(0.22);
        MAT.globeCabinet.opacity = 0.28;
        setState('shell-btn', '外牆', '半透');
    } else if (shellMode === 1) {
        // 全外觀復原（完整閉合四面宋代十字海棠格眼木障外牆）
        groups.shellFrontWings.visible = true;
        groups.shellLeftWall.visible = true;
        groups.shellRightWall.visible = true;
        groups.shellRearWall.visible = true;
        setSideWalls(1);
        MAT.globeCabinet.opacity = 0.85;
        setState('shell-btn', '外牆', '完整');
    } else {
        // 純骨架機構（隱藏所有外牆格眼障板，無遮擋檢視內部大木作叉手斜撐與五層機械連動）
        groups.shellFrontWings.visible = false;
        groups.shellLeftWall.visible = false;
        groups.shellRightWall.visible = false;
        groups.shellRearWall.visible = false;
        MAT.globeCabinet.opacity = 0.18;
        setState('shell-btn', '外牆', '隱藏');
    }
}

// 按鈕文字分成名稱與狀態；手機上只留名稱，狀態由顏色與朗讀文字表達
function setState(id, name, state) {
    const b = document.getElementById(id);
    b.innerHTML = `${name}<span class="st">：${state}</span>`;
    b.setAttribute('aria-label', `${name}：${state}`);
}
const pressed = (id, on) => document.getElementById(id).setAttribute('aria-pressed', on);

function syncPlayBtn() {
    setText('play-btn', isPlaying ? '暫停' : '運轉');
}

function syncRoofBtn() {
    setState('roof-btn', '屋頂', roofOpen ? '開' : '關');
    pressed('roof-btn', roofOpen);
}

// 面板會蓋住部分畫面：把塔移到剩餘空間的中央
let uiRects = [];
function updateViewInsets() {
    const w = window.innerWidth, h = window.innerHeight;
    const top = document.getElementById('top-ui').getBoundingClientRect();
    const bottom = document.getElementById('bottom-ui').getBoundingClientRect();
    uiRects = [top, bottom];
    const side = top.right < w * 0.6;          // 面板在左側（桌機、橫放）
    const insetL = side ? top.right : 0;
    const insetT = side ? 0 : top.bottom;
    const insetB = h - bottom.top;
    viewFit = Math.min(1.7, h / Math.max(160, h - insetT - insetB));
    camera.setViewOffset(w, h, -insetL / 2, (insetB - insetT) / 2, w, h);
}

function initHotspots() {
    const layer = document.getElementById('hotspots-layer');
    HOTSPOTS.forEach(item => {
        const el = document.createElement('button');
        el.type = 'button';
        el.className = 'hotspot';
        el.style.setProperty('--c', item.color);
        el.textContent = item.label;
        el.addEventListener('click', () => switchPreset(item.id));
        layer.appendChild(el);
        hotspotDOMs.push({ item, el, w: el.offsetWidth, h: el.offsetHeight, shown: true });
    });
}

const hotspotBase = new THREE.Vector3(0, ARMILLARY_Y, 0);
function updateHotspots() {
    const w = window.innerWidth, h = window.innerHeight;
    const placed = [];
    // 標籤用來從全景選零件；近看時會指到被遮住的東西，所以收起來
    hotspotDOMs.forEach(hs => {
        let show = showFlowAndLabels && orbitCtrl.radius > 14, x = 0, y = 0;
        if (show) {
            const g = groups[hs.item.grp];
            tmpV.copy(hs.item.pos).add(g.position);
            if (hs.item.grp === 'upperSanChen') tmpV.sub(hotspotBase);
            tmpV.project(camera);
            x = (tmpV.x * 0.5 + 0.5) * w - 14;
            y = (-tmpV.y * 0.5 + 0.5) * h - hs.h / 2;
            const hit = r => x < r.right + 4 && x + hs.w > r.left - 4 && y < r.bottom + 4 && y + hs.h > r.top - 4;
            // 不壓到面板、不互相重疊、不超出畫面
            show = tmpV.z < 1 && x > 0 && x + hs.w < w && !uiRects.some(hit) && !placed.some(hit);
        }
        if (show) {
            placed.push({ left: x, right: x + hs.w, top: y, bottom: y + hs.h });
            hs.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
        }
        if (show !== hs.shown) { hs.shown = show; hs.el.style.visibility = show ? 'visible' : 'hidden'; }
    });
}

function bindUIEvents() {
    const on = (id, fn, type = 'click') => document.getElementById(id).addEventListener(type, fn);
    // 瀏覽器規定要有操作才能出聲
    document.addEventListener('pointerdown', () => audioSynth.unlock());

    const drawer = document.getElementById('hud-drawer');
    const setDrawer = open => {
        drawer.hidden = !open;
        setText('drawer-toggle-btn', open ? '收合' : '解說');
        document.getElementById('drawer-toggle-btn').setAttribute('aria-expanded', open);
    };
    setDrawer(window.innerWidth >= 900 && window.innerHeight > 480);
    on('drawer-toggle-btn', () => setDrawer(drawer.hidden));

    document.querySelectorAll('.preset-btn').forEach(b => b.addEventListener('click', () => switchPreset(b.dataset.preset)));
    document.querySelectorAll('.star-btn').forEach(b => b.addEventListener('click', () => {
        activeStarKey = b.dataset.star;
        document.querySelectorAll('.star-btn').forEach(o => o.setAttribute('aria-pressed', o === b));
        if (!roofOpen) { roofOpen = true; syncRoofBtn(); }
    }));
    document.querySelectorAll('.jump-btn').forEach(b => b.addEventListener('click', () => jumpToKe(Number(b.dataset.shichen) * STEPS_PER_HALF / STEPS_PER_KE)));

    on('play-btn', () => { isPlaying = !isPlaying; singleStepActive = false; syncPlayBtn(); });
    on('step-btn', () => {
        isPlaying = false;
        singleStepActive = true;
        cycleProgress = Math.max(cycleProgress, 0.46); // 從快滿水開始；已在開鎖途中就讓它走完，不倒退
        syncPlayBtn();
    });
    on('strike-btn', () => jumpToKe(nextReport(totalSteps() + (cycleProgress >= 0.63 ? 1 : 0)) / STEPS_PER_KE));
    on('audio-btn', () => {
        audioSynth.enabled = !audioSynth.enabled;
        setState('audio-btn', '聲音', audioSynth.enabled ? '開' : '關');
        pressed('audio-btn', audioSynth.enabled);
        audioSynth.playDrum();
    });
    on('shell-btn', () => { shellMode = (shellMode + 1) % 3; applyShellMode(); });
    on('roof-btn', () => { roofOpen = !roofOpen; syncRoofBtn(); });
    if (document.getElementById('quality-btn')) {
        setState('quality-btn', '畫質', { low: '流暢', mid: '標準', high: '精緻' }[Quality.choice] || '自動');
        on('quality-btn', () => Quality.choose({ auto: 'low', low: 'high' }[Quality.choice] || 'auto'));
    }
    on('flow-btn', () => {
        showFlowAndLabels = !showFlowAndLabels;
        setState('flow-btn', '標示', showFlowAndLabels ? '開' : '關');
        pressed('flow-btn', showFlowAndLabels);
    });
    on('explode-slider', e => { explodeTarget = e.target.value / 100; setText('explode-val', `${e.target.value}%`); }, 'input');
    on('speed-slider', e => { waterSpeed = Number(e.target.value); setText('speed-val', `${waterSpeed.toFixed(1)}×`); }, 'input');
    on('about-btn', () => {
        const d = document.getElementById('about');
        d.showModal();
        d.scrollTop = 0;
    });

    // 還有內容可捲動時，邊緣淡出提示
    [[drawer, 'y'], [document.querySelector('.presets'), 'x']].forEach(([el, axis]) => {
        const mark = () => el.classList.toggle('more', axis === 'y'
            ? el.scrollHeight - el.scrollTop - el.clientHeight > 4
            : el.scrollWidth - el.scrollLeft - el.clientWidth > 4);
        el.addEventListener('scroll', mark, { passive: true });
        new ResizeObserver(mark).observe(el);
        mark();
    });

    // 系統設定「減少動態效果」時，先停著等使用者按
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) isPlaying = false;
    syncPlayBtn();
    syncRoofBtn();
    setState('audio-btn', '聲音', '關');
    setState('flow-btn', '標示', '開');
}
const miniWaterBar = document.getElementById('mini-water-bar');

// =========================================================================
// 合併靜態網格：同一個剛體內、相同材質的零件併成一個，減少繪製次數
// =========================================================================
// 水滴、星點與動力流的點畫成圓形
function roundPoints() {
    const c = document.createElement('canvas'), g = c.getContext('2d');
    c.width = c.height = 64;
    g.fillStyle = '#fff'; g.beginPath(); g.arc(32, 32, 30, 0, Math.PI * 2); g.fill();
    const map = new THREE.CanvasTexture(c);
    scene.traverse(o => {
        if (!o.isPoints || o.material.map) return;
        o.material.map = map; o.material.alphaTest = 0.4; o.material.needsUpdate = true;
    });
}

function bakeStaticMeshes() {
    const roots = new Set([
        ...Object.values(groups), liftUpper, liftLower, wheelRotor, shuHengPivot, tianTiaoRod, tianHengPivot, shuQuanHang, tianQuanHang, leftLockPivot, rightLockPivot,
        horizDriveShaft, tianZhuRotor, tianAxisShaft, upperSlantShaft, pagodaCentralRotor, guanShePivot, tianGuanHang,
        globeRotor, sanChenRotor, siYouRotor, sightTubePivot, roofRidgeCap,
        ...roofPanelsL.map(p => p.grp), ...roofPanelsR.map(p => p.grp)
    ]);
    scene.updateMatrixWorld(true);
    roundPoints();
    const m = new THREE.Matrix4(), inv = new THREE.Matrix4();
    roots.forEach(root => {
        inv.copy(root.matrixWorld).invert();
        const buckets = new Map();
        const walk = node => node.children.forEach(c => {
            if (roots.has(c)) return;
            if (c.isMesh && !c.isInstancedMesh && !c.userData.keep && c.material.isMeshStandardMaterial && !c.material.vertexColors) {
                const key = [c.material.uuid, c.castShadow, c.receiveShadow].join();
                if (!buckets.has(key)) buckets.set(key, []);
                buckets.get(key).push(c);
            }
            walk(c);
        });
        walk(root);
        buckets.forEach(list => {
            if (list.length < 2) return;
            const wood = [MAT.timberWarm, MAT.timberDark, MAT.redLacquer].includes(list[0].material);
            const parts = list.map((mesh, k) => {
                if (wood && /^(Box|Cylinder)Geometry$/.test(mesh.geometry.type)) woodGrainUV(mesh.geometry, k);
                const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
                return g.applyMatrix4(m.multiplyMatrices(inv, mesh.matrixWorld));
            });
            const total = parts.reduce((n, g) => n + g.attributes.position.count, 0);
            const merged = new THREE.BufferGeometry();
            [['position', 3], ['normal', 3], ['uv', 2]].forEach(([name, size]) => {
                const arr = new Float32Array(total * size);
                let at = 0;
                parts.forEach(g => { arr.set(g.attributes[name].array, at); at += g.attributes[name].array.length; });
                merged.setAttribute(name, new THREE.BufferAttribute(arr, size));
            });
            const mesh = new THREE.Mesh(merged, list[0].material);
            mesh.castShadow = list[0].castShadow;
            mesh.receiveShadow = list[0].receiveShadow;
            list.forEach(o => o.parent.remove(o));
            root.add(mesh);
        });
    });
}

// 木料依實際尺寸貼木紋，紋路順著長邊走；否則長柱的紋理會被拉糊
function woodGrainUV(geo, seed) {
    if (geo.type === 'CylinderGeometry') { // 圓料：紋路順著軸，頂面用平面座標
        const { radiusTop, height, radialSegments } = geo.parameters, p = geo.attributes.position, uv = geo.attributes.uv, side = (radialSegments + 1) * 2;
        for (let i = 0; i < p.count; i++) {
            if (i < side) uv.setXY(i, uv.getY(i) * height / 2.4 + seed * 0.37, uv.getX(i) * Math.max(1, Math.round(2 * Math.PI * radiusTop / 0.6)) * 0.5);
            else uv.setXY(i, p.getX(i) / 2.4 + seed * 0.37, p.getZ(i) / 0.8 + seed * 0.61);
        }
        return;
    }
    const { width, height, depth } = geo.parameters, size = [width, height, depth];
    const pos = geo.attributes.position, nor = geo.attributes.normal, uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
        const n = [nor.getX(i), nor.getY(i), nor.getZ(i)].map(Math.abs), p = [pos.getX(i), pos.getY(i), pos.getZ(i)];
        const face = n.indexOf(Math.max(...n));
        const [a, b] = [0, 1, 2].filter(k => k !== face).sort((x, y) => size[y] - size[x]);
        uv.setXY(i, p[a] / 2.4 + seed * 0.37, p[b] / 1.2 + seed * 0.61 + face * 0.23);
    }
}

// 貼圖斜看時保持清楚
function setupTextureQuality() {
    const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    Object.values(MAT).forEach(m => { if (m.map) m.map.anisotropy = aniso; });
}

// 給金屬一個可反射的環境（暖色天光、冷色側光），不然青銅和鐵只會是黑的
function setupEnvironment() {
    const tex = realTexture('env.webp', true, false, () => {
        tex.mapping = THREE.EquirectangularReflectionMapping;
        const pmrem = new THREE.PMREMGenerator(renderer);
        scene.environment = pmrem.fromEquirectangular(tex).texture;
        pmrem.dispose();
    });
    Object.values(MAT).forEach(m => { m.envMapIntensity = m.metalness > 0.5 ? 1.15 : 0.35; });
}

// =========================================================================
// 11. 總裝場景初始化與博物館級夜景暖光佈局（try-catch 安全防護）
// =========================================================================
function initMasterApp() {
    if (typeof THREE === 'undefined') {
        throw new Error('Three.js r128 核心未能載入，請檢查網路狀態。');
    }

    // 1. 優先集中建立所有材質於 MAT
    initMaterials();

    // 2. 初始化場景、相機與 WebGLRenderer (pixelRatio <= 2)
    const container = document.getElementById('canvas-container');
    const w = Math.max(1, container.clientWidth || window.innerWidth);
    const h = Math.max(1, container.clientHeight || window.innerHeight);

    scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x090c12, 0.0088);

    camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 150);

    renderer = new THREE.WebGLRenderer({ antialias: !Quality.software, alpha: true, powerPreference: 'high-performance' });
    renderer.setSize(w, h);
    // 手機螢幕小，用到 3 倍；大螢幕 2 倍就夠
    const dpr = Math.max(1.5, window.devicePixelRatio || 1); // 一般螢幕也多取樣，邊緣較細
    const fullRatio = Math.min(dpr, w * h * dpr * dpr < 6e6 ? 3 : 2);
    renderer.setPixelRatio(Quality.pixelRatio(fullRatio));
    setupTextureQuality();
    renderer.shadowMap.enabled = Quality.tier !== 'low';
    renderer.shadowMap.autoUpdate = Quality.tier === 'high';
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.outputEncoding = THREE.sRGBEncoding;
    container.appendChild(renderer.domElement);
    renderer.domElement.addEventListener('webglcontextlost', e => {
        e.preventDefault();
        stopped = true;
        showDiagnostic(new Error('瀏覽器收回了 3D 繪圖資源，請重新載入頁面。'));
    });

    orbitCtrl = new SmoothOrbitController(camera, renderer.domElement);

    // 3. 博物館深空星夜與古建暖金立體打光
    setupEnvironment();
    scene.add(new THREE.AmbientLight(0xe4ebf5, 0.22));
    scene.add(new THREE.HemisphereLight(0xfff1d6, 0x2a2018, 0.34));

    const mainKeyLight = new THREE.DirectionalLight(0xffeed4, 1.25);
    mainKeyLight.position.set(12, 22, 15);
    mainKeyLight.castShadow = true;
    mainKeyLight.shadow.mapSize.width = 2048;
    mainKeyLight.shadow.mapSize.height = 2048;
    mainKeyLight.shadow.camera.near = 2;
    mainKeyLight.shadow.camera.far = 52;
    const sd = 11.5;
    mainKeyLight.shadow.camera.left = -sd;
    mainKeyLight.shadow.camera.right = sd;
    mainKeyLight.shadow.camera.top = sd;
    mainKeyLight.shadow.camera.bottom = -sd;
    mainKeyLight.shadow.bias = -0.0005;
    scene.add(mainKeyLight);

    // 後側樞輪室青藍冷色背輪廓光 + 塔內五層司辰輪與渾象暖琥珀展櫃內燈
    const rearRimLight = new THREE.DirectionalLight(0xbfd8ee, 0.42);
    rearRimLight.position.set(-12, 12, -14);
    scene.add(rearRimLight);

    const pagodaInnerWarm = new THREE.PointLight(0xffc98a, 0.55, 12);
    pagodaInnerWarm.position.set(-0.6, 3.2, 3.4);
    scene.add(pagodaInnerWarm);

    const globeInnerGlow = new THREE.PointLight(0xffd28a, 0.95, 10);
    globeInnerGlow.position.set(1.2, 7.4, 1.8);
    scene.add(globeInnerGlow);

    // 博物館星象方位石質圓形台座地面
    const floor = new THREE.Mesh(
        new THREE.CircleGeometry(28, 64),
        new THREE.MeshStandardMaterial({ color: 0x0d1118, roughness: 0.80, metalness: 0.10, envMapIntensity: 0.05 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    floor.name = 'floor';
    scene.add(floor);

    const compassRing = new THREE.Mesh(
        new THREE.RingGeometry(6.8, 6.95, 64),
        new THREE.MeshBasicMaterial({ color: 0xd4a853, transparent: true, opacity: 0.30, side: THREE.DoubleSide })
    );
    compassRing.rotation.x = -Math.PI / 2;
    compassRing.position.y = 0.015;
    scene.add(compassRing);

    // 4. 依序總裝全塔五大系統
    buildSystem1_SongTowerAndRoof();
    buildSystem2_WaterwheelAndEscapement();
    buildSystem3_TianZhuAndGears();
    buildSystem4_FiveTierTimekeepingPagoda();
    buildSystem5_GlobeAndArmillary();

    bakeStaticMeshes();
    linearizeColors();
    if (Quality.tier === 'low') applyLowMaterials();
    Quality.onChange = (from, to) => {
        renderer.setPixelRatio(Quality.pixelRatio(fullRatio));
        renderer.shadowMap.autoUpdate = false;
        if (to === 'low' && from !== 'low') { applyLowMaterials(); loadRealTower(); }
    };
    loadRealTower();
    applyShellMode();
    initHotspots();
    bindUIEvents();
    triggerBellDrumStrike(totalSteps(), false);

    const onResize = () => {
        const cw = Math.max(1, container.clientWidth), ch = Math.max(1, container.clientHeight);
        camera.aspect = cw / ch;
        renderer.setSize(cw, ch);
        updateViewInsets();
    };
    new ResizeObserver(onResize).observe(container);
    new ResizeObserver(updateViewInsets).observe(document.getElementById('top-ui'));
    new ResizeObserver(updateViewInsets).observe(document.getElementById('bottom-ui'));
    updateViewInsets();
    switchPreset('panorama');

    // 5. 啟動主渲染迴圈
    animateMaster();
}

let stopped = false;
let frameSeconds = 0;
let shadowTick = 0;
function animateMaster() {
    if (stopped) return;
    try {
        const raw = clock.getDelta();
        const dt = Math.min(raw, 0.05);
        frameSeconds = Math.min(raw, 0.5);
        orbitCtrl.update(dt);
        updateMasterSimulation(dt);
        updateHotspots();
        // 標準級每三格才重畫一次陰影
        if (Quality.tier === 'mid' && ++shadowTick % 3 === 0) renderer.shadowMap.needsUpdate = true;
        renderer.render(scene, camera);
        if (realReady.done) Quality.frame(raw);
        requestAnimationFrame(animateMaster);
    } catch (err) {
        stopped = true;
        console.error(err);
        showDiagnostic(err);
    }
}

function showDiagnostic(err) {
    document.getElementById('webgl-error-msg').textContent = '請確認瀏覽器支援 WebGL，並已開啟硬體加速。（' + (err && err.message ? err.message : err) + '）';
    document.getElementById('webgl-error').hidden = false;
}

window.addEventListener('load', () => {
    try {
        initMasterApp();
    } catch (err) {
        console.error(err);
        showDiagnostic(err);
    }
});
