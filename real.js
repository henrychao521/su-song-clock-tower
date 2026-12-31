// 寫實外觀：載入事先算好光影的木構模型，並提供木料材質。尺寸與動作仍由 app.js 決定。
'use strict';
const REAL_DIR = new URL('real/', document.currentScript.src).href;
const REAL_TINT = { frame: [.66, .48, .28], panel: [.96, .75, .47], dark: [.38, .255, .18], inner: [.95, .70, .43] };
const realTex = {};
const realReady = { done: false };

function realTexture(name, srgb, repeat = true, onLoad) {
    if (realTex[name]) return realTex[name];
    const t = new THREE.TextureLoader().load(REAL_DIR + name, onLoad);
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (srgb) t.encoding = THREE.sRGBEncoding;
    t.flipY = name === 'env.webp';
    t.anisotropy = 8;
    return realTex[name] = t;
}

// 原始木紋偏紅，降一點飽和度才接近實物的檜木色
const DESAT = `#include <map_fragment>
{ float g = dot(texelColor.rgb, vec3(.2126, .7152, .0722)); diffuseColor.rgb = diffuse * mix(vec3(g), texelColor.rgb, .78); }`;

function realWood() {
    return tint => {
        const m = new THREE.MeshStandardMaterial({
            color: new THREE.Color(...tint), map: realTexture('wood_diff.webp', true),
            normalMap: realTexture('wood_nor.webp'), normalScale: new THREE.Vector2(.5, -.5), roughness: .62, metalness: 0
        });
        m.onBeforeCompile = h => { h.fragmentShader = h.fragmentShader.replace('#include <map_fragment>', DESAT); };
        m.userData.linear = true;
        return m;
    };
}

// 方料倒小角：法線沿用各面方向，邊緣會像刨過一樣圓順，頂點數不變
function bevelBox(w, h, d) {
    const g = new THREE.BoxGeometry(w, h, d), p = g.attributes.position, n = g.attributes.normal, half = [w / 2, h / 2, d / 2];
    const r = Math.min(0.018, Math.min(w, h, d) * 0.12), at = {}, idx = Array.from(g.index.array);
    for (let i = 0; i < 24; i++) {
        const q = [p.getX(i), p.getY(i), p.getZ(i)], m = [n.getX(i), n.getY(i), n.getZ(i)], face = m.findIndex(v => Math.abs(v) > .5);
        at[q.map(v => v > 0 ? 1 : 0).join('') + face] = i;
        p.setXYZ(i, ...q.map((v, k) => k === face ? v : Math.sign(v) * (half[k] - r)));
    }
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    const tri = (i, j, k) => {
        [[a, i], [b, j], [c, k]].forEach(([v, t]) => v.fromBufferAttribute(p, t));
        const mid = a.clone().add(b).add(c), nor = b.sub(a).cross(c.sub(a));
        nor.dot(mid) > 0 ? idx.push(i, j, k) : idx.push(i, k, j);
    };
    for (let ax = 0; ax < 3; ax++) {
        const [u, v] = [0, 1, 2].filter(k => k !== ax);
        [0, 1].forEach(su => [0, 1].forEach(sv => {
            const key = s => { const q = []; q[ax] = s; q[u] = su; q[v] = sv; return q.join(''); };
            const [i0, i1, j0, j1] = [at[key(0) + u], at[key(1) + u], at[key(0) + v], at[key(1) + v]];
            tri(i0, i1, j0); tri(i1, j1, j0);
        }));
    }
    for (let q = 0; q < 8; q++) { const k = [q & 1, q >> 1 & 1, q >> 2 & 1].join(''); tri(at[k + 0], at[k + 1], at[k + 2]); }
    g.setIndex(idx);
    return g;
}

// 頂層報時木人：同一尊木雕依袍色上色，握槌的手由頂點著色器帶動
const ROBE = { red: [1.55, .50, .40], green: [.52, 1.05, .66], purple: [.98, .66, 1.45] };
const strikerMeshes = [];
const SWING_GLSL = `uniform float swing; varying vec3 vFig;
vec2 turn(vec2 p, vec2 o, float a) { float c = cos(a), s = sin(a); p -= o; return o + vec2(c * p.x - s * p.y, s * p.x + c * p.y); }`;
function realStriker(parent, robe, type) {
    const swing = { value: 0 };
    const m = new THREE.MeshStandardMaterial({ map: realTexture('striker.webp', true), roughness: .5, metalness: 0, envMapIntensity: .5 });
    m.userData.linear = true;
    m.onBeforeCompile = h => {
        h.uniforms.swing = swing;
        h.uniforms.robe = { value: new THREE.Vector3(...ROBE[robe]) };
        h.vertexShader = h.vertexShader.replace('#include <common>', '#include <common>\n' + SWING_GLSL)
            .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
vFig = position;
float wHand = smoothstep(.60, .68, -position.x) * smoothstep(2.10, 2.20, position.y);
float wArm = smoothstep(.28, .52, -position.x) * smoothstep(1.25, 1.45, position.y);
objectNormal.xy = turn(objectNormal.xy, vec2(0.), swing * (wHand * 1.05 + wArm * .12));`)
            .replace('#include <begin_vertex>', `#include <begin_vertex>
transformed.xy = turn(transformed.xy, vec2(-.76, 2.30), swing * wHand * 1.05);
transformed.xy = turn(transformed.xy, vec2(-.30, 2.50), swing * wArm * .12);`);
        h.fragmentShader = h.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 robe; varying vec3 vFig;')
            .replace('#include <map_fragment>', `#include <map_fragment>
{ vec3 q = diffuseColor.rgb; float hi = max(q.r, max(q.g, q.b)), lo = min(q.r, min(q.g, q.b)), sat = (hi - lo) / max(hi, .001);
  float hand = step(.60, -vFig.x) * step(2.12, vFig.y);
  float on = smoothstep(.26, .32, vFig.y) * (1. - smoothstep(2.62, 2.78, vFig.y)) * (1. - hand) * (1. - smoothstep(.72, .88, sat)) * (1. - smoothstep(.30, .42, hi));
  diffuseColor.rgb = mix(q, vec3(dot(q, vec3(.35, .55, .10))) * robe * .95, on); }`);
    };
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), m), k = 0.40 / 3.75;
    mesh.scale.set(-k, k, k); // 左右對調，讓槌子落在樂器那一側
    mesh.position.set({ drum: -0.014, bell: -0.012, handbell: -0.022, gong: -0.030 }[type], 0, 0);
    mesh.receiveShadow = true;
    parent.add(mesh);
    mesh.userData.keep = true;
    strikerMeshes.push(mesh);
    return { mesh, swing };
}

// 渾儀四角的青銅龍柱
const dragonMeshes = [];
function realDragon(height, flip) {
    if (!dragonMeshes.material) {
        dragonMeshes.material = new THREE.MeshStandardMaterial({
            map: realTexture('dragon_color.webp', true, false), normalMap: realTexture('dragon_normal.webp', false, false), normalScale: new THREE.Vector2(1, -1),
            roughness: .40, metalness: .92, envMapIntensity: 1.3
        });
        dragonMeshes.material.userData.linear = true;
    }
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), dragonMeshes.material);
    mesh.scale.set(height, height, flip ? -height : height); // 左右成對
    mesh.rotation.y = Math.PI; // 龍頭朝外
    mesh.castShadow = true;
    mesh.userData.keep = true; // 外形之後才載入，不能先合併
    dragonMeshes.push(mesh);
    return mesh;
}

// 光影已經算在光照圖裡，即時光只留一點反光
function bakedMaterial(name, lightMap, intensity) {
    const stone = name === 'stone';
    if (Quality.tier === 'low') { // 光照圖本來就算好了，直接貼上，不必再算燈光
        const b = new THREE.MeshBasicMaterial({
            color: stone ? new THREE.Color(1, 1, 1) : new THREE.Color(...REAL_TINT[name]),
            map: realTexture(stone ? 'stone.webp' : 'wood_diff.webp', true), vertexColors: true, lightMap, lightMapIntensity: intensity
        });
        if (!stone) b.onBeforeCompile = h => { h.fragmentShader = h.fragmentShader.replace('#include <map_fragment>', DESAT); };
        return b;
    }
    const m = new THREE.MeshStandardMaterial({
        color: stone ? new THREE.Color(1, 1, 1) : new THREE.Color(...REAL_TINT[name]),
        map: realTexture(stone ? 'stone.webp' : 'wood_diff.webp', true),
        normalMap: stone ? null : realTexture('wood_nor.webp'), normalScale: new THREE.Vector2(.55, -.55),
        roughness: stone ? .9 : .6, metalness: 0, vertexColors: true, lightMap, lightMapIntensity: intensity, envMapIntensity: .12
    });
    m.onBeforeCompile = h => {
        h.fragmentShader = h.fragmentShader
            .replace('#include <map_fragment>', stone ? '#include <map_fragment>' : DESAT)
            .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
reflectedLight.directDiffuse = vec3(0.); reflectedLight.directSpecular *= .12; irradiance = vec3(0.);`)
            .replace('#include <lights_fragment_end>', 'iblIrradiance = vec3(0.);\n#include <lights_fragment_end>');
    };
    return m;
}

// 舊材質的顏色是照螢幕色寫的，換成線性空間才能和光照圖一起算
function linearizeColors() {
    const seen = new Set(), done = new Set();
    scene.traverse(o => [].concat(o.material || []).forEach(m => {
        if (seen.has(m) || m.userData.linear) return;
        seen.add(m);
        if (m.color) m.color.convertSRGBToLinear();
        if (m.emissive) m.emissive.convertSRGBToLinear();
        if (m.map && !done.has(m.map)) { done.add(m.map); m.map.encoding = THREE.sRGBEncoding; m.map.needsUpdate = true; }
        m.needsUpdate = true;
    }));
}

const REAL_PARTS = {
    core: ['core', 'towerCoreFrame'], roofTrack: ['core', 'slidingRoof'], wings: ['walls', 'shellFrontWings'], left: ['walls', 'shellLeftWall'],
    right: ['walls', 'shellRightWall'], rear: ['walls', 'shellRearWall'], facade: ['facade', 'pagodaFacade']
};
const wheelFigures = [];
const FIG_COLOR = { red: [1.75, .95, .85], green: [.95, 1.75, 1.15], purple: [1.45, 1.05, 1.9] };
const FIG_HEIGHT = 0.40; // 木輪上小木人的高度
const sideMaterials = [];
let sideOpacity = 0.22;

function setSideWalls(opacity) {
    sideOpacity = opacity;
    sideMaterials.forEach(m => { m.transparent = opacity < 1; m.opacity = opacity; m.depthWrite = opacity === 1; m.needsUpdate = true; });
}

// 塔身內 z≈-0.85 的四根斜撐會撞到轉動的木人輪，把它們的三角面拿掉
function dropBraces(o) {
    const g = o.geometry, p = g.attributes.position, ix = g.index.array, keep = [], v = new THREE.Vector3();
    const hit = i => { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); return v.z > -0.94 && v.z < -0.76 && v.y > 2.45 && v.y < 5.05 && Math.abs(v.x) > 0.6 && Math.abs(v.x) < 2.5; };
    for (let i = 0; i < ix.length; i += 3) if (!(hit(ix[i]) && hit(ix[i + 1]) && hit(ix[i + 2]))) keep.push(ix[i], ix[i + 1], ix[i + 2]);
    o.userData.dropped = (ix.length - keep.length) / 3;
    g.setIndex(keep);
}

const placedNodes = []; // 換成精簡模型時要先拿掉舊的
async function loadRealTower() {
    try {
        const low = Quality.tier === 'low', dir = low ? 'lite/' : '';
        const lite = /[?&]lite\b/.test(location.search); // 記憶體不夠時用小貼圖
        const big = !lite && Quality.tier === 'high' && renderer.capabilities.maxTextureSize >= 8192 && window.devicePixelRatio > 1 ? '' : '_half';
        const load = f => new Promise((ok, no) => {
            const l = new THREE.GLTFLoader();
            l.setMeshoptDecoder(MeshoptDecoder);
            l.load(REAL_DIR + f, ok, undefined, no);
        });
        const [lmk, gltf, fig, figXs, striker, dragon] = await Promise.all([
            fetch(REAL_DIR + 'lmk.json').then(r => r.json()),
            load(dir + 'tower.glb'), load(dir + 'fig_lo.glb'), load(dir + 'fig_xs.glb'), load(dir + 'striker.glb'), load(dir + 'dragon.glb').catch(() => null)
        ]);
        const geometryOf = g => { let geo; g.scene.traverse(o => { if (o.isMesh) geo = o.geometry; }); return geo; };
        const figGeo = { fig_lo: geometryOf(fig), fig_xs: geometryOf(figXs) };
        Object.values(figGeo).forEach(g => g.scale(FIG_HEIGHT / 3.75, FIG_HEIGHT / 3.75, FIG_HEIGHT / 3.75));
        wheelFigures.forEach(({ mesh, robe, kind }) => {
            mesh.geometry = figGeo[kind];
            mesh.material = new THREE.MeshStandardMaterial({ map: realTexture(`${kind}_${robe}.webp`, true), color: new THREE.Color(...FIG_COLOR[robe]), roughness: .55, metalness: 0, envMapIntensity: .9 });
            // 木人站在閣內陰影裡，自己帶一點光才看得清楚
            mesh.material.emissiveMap = mesh.material.map; mesh.material.emissive.setRGB(...FIG_COLOR[robe]).multiplyScalar(.42);
            mesh.material.userData.linear = true;
            if (low) mesh.material = cheapMaterial(mesh.material);
        });
        strikerMeshes.forEach(m => { m.geometry = geometryOf(striker); });
        if (dragon) dragonMeshes.forEach(m => { m.geometry = geometryOf(dragon); });
        const cache = {};
        const material = (name, atlas, side) => cache[name + atlas + side] || (cache[name + atlas + side] = (() => {
            const m = bakedMaterial(name, realTexture(`lm_${atlas}${big}.webp`, true, false), lmk[atlas]);
            if (side) sideMaterials.push(m);
            return m;
        })());
        placedNodes.splice(0).forEach(o => { o.parent.remove(o); o.traverse(c => { if (c.isMesh) c.geometry.dispose(); }); });
        sideMaterials.length = 0;
        gltf.scene.updateMatrixWorld(true);
        gltf.scene.children.slice().forEach(node => {
            const name = node.name;
            let [atlas, group] = REAL_PARTS[name] || [];
            let parent = groups[group];
            const seg = /^roof([LR])(\d)$/.exec(name);
            if (seg) { atlas = 'roof'; parent = (seg[1] === 'L' ? roofPanelsL : roofPanelsR)[seg[2]].grp; }
            if (name === 'roofRidge') { atlas = 'roof'; parent = roofRidgeCap; }
            if (!parent) return;
            const side = name === 'left' || name === 'right';
            if (name === 'core') node.traverse(o => { if (o.isMesh) dropBraces(o); });
            node.traverse(o => {
                if (!o.isMesh) return;
                o.material = material(o.material.name.split('.')[0], atlas, side);
                o.userData.baked = true;
                o.castShadow = name === 'core';
                o.receiveShadow = false;
            });
            // 模型用塔的座標，換到各群組自己的原點
            if (seg) node.position.set(-(seg[1] === 'L' ? -1 : 1) * 0.04, -(ROOF_EAVE_Y + 0.76), 0);
            if (name === 'roofRidge') node.position.set(0, -(ROOF_EAVE_Y + 0.85), 0);
            parent.add(node);
            placedNodes.push(node);
        });
        setSideWalls(sideOpacity);
        realReady.done = true;
    } catch (err) {
        console.error(err);
        showDiagnostic(new Error('塔身模型沒有載入成功，請重新整理頁面。'));
    }
}
