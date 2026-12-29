// 畫質分級：精緻（high）、標準（mid）、流暢（low）。跑不動時自動往下降，不會自己往上跳，避免來回閃。
'use strict';
const Quality = (() => {
    const STEPS = [['high', 0], ['mid', 1], ['low', 1], ['low', .75], ['low', .55]]; // 級別、解析度倍率（0＝照原本）
    const store = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* 無痕模式存不了就算了 */ } } };
    const gpu = (() => {
        try {
            const gl = document.createElement('canvas').getContext('webgl');
            const ext = gl.getExtension('WEBGL_debug_renderer_info');
            const name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
            const lose = gl.getExtension('WEBGL_lose_context');
            if (lose) lose.loseContext();
            return name;
        } catch (e) { return ''; }
    })();
    const software = /basic render|swiftshader|llvmpipe|softpipe|software/i.test(gpu);
    const asked = (/[?&]q=(high|mid|low|auto)\b/.exec(location.search) || [])[1];
    const choice = asked || store.get('quality') || 'auto';
    const remembered = (() => { // 上次在同一張顯示卡上降到哪一級，七天內直接沿用
        try { const r = JSON.parse(store.get('qualityStep')); return r && r.gpu === gpu && Date.now() - r.at < 6048e5 ? r.step : 0; } catch (e) { return 0; }
    })();
    let step = choice === 'auto' ? Math.max(software ? 3 : 0, STEPS[remembered] ? remembered : 0) : STEPS.findIndex(s => s[0] === choice);
    const q = {
        gpu, software, choice, auto: choice === 'auto', onChange: null,
        get tier() { return STEPS[step][0]; }, get step() { return step; },
        pixelRatio: normal => STEPS[step][1] ? Math.min(STEPS[step][1], normal) : normal,
        choose(next) { store.set('quality', next); const u = new URL(location.href); u.searchParams.delete('q'); location.href === u.href ? location.reload() : location.replace(u.href); }
    };
    let n = 0, sum = 0, slow = 0, wait = 2, resumed = false;
    document.addEventListener('visibilitychange', () => { resumed = true; });
    q.frame = seconds => { // 每格呼叫一次；連續兩段都低於每秒 28 格才降級
        if (!q.auto || step >= STEPS.length - 1) return;
        if (document.hidden || resumed) { resumed = false; n = sum = 0; return; } // 剛切回分頁的那一格不算
        if (wait > 0) { wait -= Math.min(seconds, .25); return; }
        n++; sum += seconds;
        if (sum < 1.5) return;
        slow = sum / n > 1 / 28 ? slow + 1 : 0;
        q.fps = n / sum; n = sum = 0;
        if (slow < 2) return;
        slow = 0; wait = 2;
        const from = STEPS[step][0];
        step++;
        store.set('qualityStep', JSON.stringify({ gpu, step, at: Date.now() }));
        if (q.onChange) q.onChange(from, STEPS[step][0]);
    };
    return q;
})();

// 流暢級：不需要反光的材質換成便宜的算法。金屬靠環境反射才有質感，維持原樣
function cheapMaterial(m) {
    if (!m.isMeshStandardMaterial || m.metalness > .3) return m;
    if (m.userData.cheap) return m.userData.cheap;
    const c = new THREE.MeshLambertMaterial({
        color: m.color, map: m.map, emissive: m.emissive, emissiveMap: m.emissiveMap, emissiveIntensity: m.emissiveIntensity, transparent: m.transparent,
        opacity: m.opacity, side: m.side, vertexColors: m.vertexColors, depthWrite: m.depthWrite, alphaTest: m.alphaTest
    });
    c.onBeforeCompile = m.onBeforeCompile;
    c.customProgramCacheKey = () => m.onBeforeCompile.toString();
    c.userData.linear = true;
    return m.userData.cheap = c;
}

const FLOOR_LOW = 'rgb(11,12,13)';
function applyLowMaterials() {
    renderer.shadowMap.enabled = false;
    if (!scene.userData.lowFill) scene.add(scene.userData.lowFill = new THREE.AmbientLight(0xe8ecf5, .75)); // 省力材質沒有環境反射，補一點底光
    scene.traverse(o => {
        if (o.isLight) { o.castShadow = false; if (o.isPointLight) o.visible = false; }
        if (o.isMesh && !o.userData.baked) o.material = Array.isArray(o.material) ? o.material.map(cheapMaterial) : cheapMaterial(o.material);
    });
    const floor = scene.getObjectByName('floor'); // 地面原本靠反光變亮，改成直接給定亮度
    if (floor) floor.material = Object.assign(new THREE.MeshBasicMaterial({ color: new THREE.Color(FLOOR_LOW) }), { userData: { linear: true } });
    Object.keys(MAT).forEach(k => { MAT[k] = cheapMaterial(MAT[k]); }); // 之後改透明度的程式都從 MAT 取
}

// 瀏覽器沒用到顯示卡時，提示怎麼打開（關掉後就不再出現）
if (Quality.software) document.addEventListener('DOMContentLoaded', () => {
    try { if (localStorage.getItem('gpuTipClosed')) return; } catch (e) { /* 讀不到就照常提示 */ }
    const tip = document.createElement('div');
    tip.className = 'gpu-tip'; tip.setAttribute('role', 'status');
    tip.innerHTML = '<span>瀏覽器沒有使用顯示卡，畫面會比較慢，已先改用流暢畫質。請到瀏覽器「設定 → 系統」打開「圖形加速」，再重新啟動瀏覽器。</span><button type="button">知道了</button>';
    tip.querySelector('button').onclick = () => { tip.remove(); try { localStorage.setItem('gpuTipClosed', '1'); } catch (e) { /* 無痕模式 */ } };
    document.body.appendChild(tip);
});
