import * as THREE from 'three';
import { createRng, type Rng } from './prng';

/** Papéis usados pelo shader: 0 haste, 1 folha, 2 laço, 3 pétala externa, 4 interna, 5 estame, 6 pólen. */
type V = THREE.Vector3;
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2;
const TIE_Y = -0.75;

/** Dados de cor de uma pétala: o matiz é calculado no shader e muda com o tempo. */
interface Tint {
  flower: number; // deslocamento na roda de cores (0..6)
  white: number; // quanto puxa para o branco
}

interface P {
  target: V;
  bud?: V;
  color: THREE.Color;
  light?: number;
  size: number;
  delay: number;
  role: number;
  u: number;
  alpha: number;
  twinkle: number;
  tint?: Tint;
}

class Builder {
  private data: Record<string, number[]> = {
    position: [], aBudPos: [], aStartPos: [], aColor: [], aMeta: [], aBloomTiming: [], aTint: [],
  };
  constructor(private rng: Rng) {}

  push(p: P): void {
    const { rng, data } = this;
    const t = p.target;
    const b = p.bud ?? t;
    const a = rng.range(0, TAU);
    const r = rng.range(1.0, 3.2);
    data.position.push(t.x, t.y, t.z);
    data.aBudPos.push(b.x, b.y, b.z);
    data.aStartPos.push(b.x * 0.4 + Math.cos(a) * r, b.y - rng.range(0.6, 2.0), b.z * 0.4 + Math.sin(a) * r);
    const l = p.light ?? 1;
    data.aColor.push(p.color.r * l, p.color.g * l, p.color.b * l);
    data.aMeta.push(p.size, p.delay, rng.range(0, TAU), p.role);
    data.aBloomTiming.push(p.u, p.alpha, p.twinkle);
    // x: deslocamento de cor, y: branco, z: brilho (0 = não muda de cor)
    data.aTint.push(p.tint?.flower ?? 0, p.tint?.white ?? 0, p.tint ? l : 0);
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    for (const [name, arr] of Object.entries(this.data)) {
      g.setAttribute(name, new THREE.Float32BufferAttribute(arr, name === 'aMeta' ? 4 : 3));
    }
    return g;
  }
}

function basis(axis: V) {
  const ref = Math.abs(axis.y) < 0.9 ? v3(0, 1, 0) : v3(1, 0, 0);
  const right = v3().crossVectors(ref, axis).normalize();
  const fwd = v3().crossVectors(axis, right).normalize();
  return { right, fwd };
}

/** Ponto em coordenadas cilíndricas ao redor do eixo da flor. */
function around(c: V, axis: V, right: V, fwd: V, ang: number, r: number, h: number, lat = 0): V {
  const cs = Math.cos(ang);
  const sn = Math.sin(ang);
  return c
    .clone()
    .addScaledVector(right, cs * r - sn * lat)
    .addScaledVector(fwd, sn * r + cs * lat)
    .addScaledVector(axis, h);
}

function rose(b: Builder, rng: Rng, c: V, axis: V, radius: number, flower: number): void {
  const { right, fwd } = basis(axis);
  const petals = 17;
  const spin = rng.range(0, TAU);
  const color = new THREE.Color('#ffffff');

  for (let k = 0; k < petals; k++) {
    const t = k / (petals - 1); // 0 = miolo, 1 = pétala externa
    const ang = spin + k * 2.39996;
    const width = 1.9 + t * 0.35;
    const count = Math.round(420 + t * 900);
    const height = radius * (0.95 - 0.38 * t);

    for (let i = 0; i < count; i++) {
      const roll = rng.next();
      const isRim = roll < 0.24;
      const v = !isRim && roll < 0.3 ? (rng.chance(0.5) ? 1 : -1) : rng.range(-1, 1);
      const top = 1 - 0.3 * Math.pow(Math.abs(v), 2.4); // contorno arredondado
      const u = (isRim ? 1 - Math.abs(rng.gaussian()) * 0.012 : Math.sqrt(rng.next())) * top;

      const point = (open: number): V => {
        const base = radius * (0.1 + 0.72 * Math.pow(t, 1.15)) * open;
        const lip = radius * 0.3 * t * t * Math.pow(u, 4) * open;
        const r = base * Math.sin(u * Math.PI * 0.5) + lip + 0.02;
        const h = height * Math.pow(u, 1.15) - radius * 0.26 * t * t * Math.pow(u, 5) * open - radius * 0.1 * (1 - t);
        const a = ang + v * width * 0.5 * (0.45 + 0.55 * u);
        return around(c, axis, right, fwd, a, r * (1 - 0.06 * v * v), h);
      };

      b.push({
        target: point(1),
        bud: point(0.38),
        color,
        light: (isRim ? 1.45 : 0.22 + 0.7 * u * u) * (0.85 + 0.15 * t),
        size: rng.range(1.7, isRim ? 2.9 : 2.5),
        delay: 0.28 + t * 0.1 + u * 0.08,
        role: t < 0.5 ? 4 : 3,
        u,
        alpha: isRim ? 0.36 : 0.12,
        twinkle: isRim ? 0.2 : 0.07,
        tint: { flower, white: isRim ? 0.38 : 0.04 * u },
      });
    }
  }
}

function lily(b: Builder, rng: Rng, c: V, axis: V, length: number, flower: number): void {
  const { right, fwd } = basis(axis);
  const spin = rng.range(0, TAU);
  const color = new THREE.Color('#ffffff');
  const steps = 48;

  // Perfil longitudinal da tépala (mesma ideia do projeto original)
  const curve = (open: boolean, inner: boolean) => {
    const pts: Array<[number, number]> = [[0.04, 0]];
    for (let i = 1; i <= steps; i++) {
      const s = i / steps;
      const theta = open
        ? 0.28 + Math.min(1, s / 0.3) * (inner ? 0.62 : 0.75) + 0.75 * Math.pow(Math.max(0, s - 0.25) / 0.75, 1.6)
        : 0.45 * Math.sin(Math.PI * s) - 0.45 * Math.pow(s, 1.5);
      const [r, z] = pts[i - 1];
      pts.push([r + (Math.sin(theta) * length) / steps, z + (Math.cos(theta) * length) / steps]);
    }
    return pts;
  };

  for (let k = 0; k < 6; k++) {
    const inner = k % 2 === 1;
    const ang = spin + (k / 6) * TAU;
    const openCurve = curve(true, inner);
    const budCurve = curve(false, inner);
    const maxW = length * (inner ? 0.44 : 0.34);
    const spots = Array.from({ length: 16 }, () => [rng.range(0.1, 0.5), rng.gaussian() * 0.25]);

    for (let i = 0; i < 2600; i++) {
      const roll = rng.next();
      let u = Math.pow(rng.next(), 0.75);
      let v = rng.range(-1, 1);
      let kind: 'edge' | 'vein' | 'spot' | 'fill' = 'fill';
      if (roll < 0.17) {
        v = v < 0 ? -1 : 1;
        kind = 'edge';
      } else if (roll < 0.42) {
        v = (rng.int(-3, 3) / 4) * (0.86 + 0.14 * Math.sin(Math.PI * u)) + rng.gaussian() * 0.018;
        kind = 'vein';
      } else if (roll < 0.5) {
        const [su, sv] = rng.pick(spots);
        u = su + rng.gaussian() * 0.01;
        v = sv + rng.gaussian() * 0.03;
        kind = 'spot';
      }
      const halfW = maxW * 0.5 * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(u, 0.85))), 0.75) + 0.012;

      const point = (pts: Array<[number, number]>, bloom: number): V => {
        const [r, z] = pts[Math.round(u * steps)];
        const cup = 0.22 * halfW * v * v + 0.025 * Math.sin(7 * Math.PI * u) * v * v * v * v * bloom;
        return around(c, axis, right, fwd, ang, r - cup * 0.6, z + cup * 0.6, v * halfW * (0.6 + 0.4 * bloom));
      };

      const midrib = Math.abs(v) < 0.08;
      b.push({
        target: point(openCurve, 1),
        bud: point(budCurve, 0),
        color,
        light: kind === 'edge' ? 1.3 : kind === 'vein' ? 1.05 : kind === 'spot' ? 0.45 : 0.62 + 0.3 * u,
        size: rng.range(1.7, kind === 'edge' || kind === 'spot' ? 3.1 : 2.6),
        delay: (inner ? 0.34 : 0.28) + u * 0.14,
        role: inner ? 4 : 3,
        u,
        alpha: (kind === 'edge' ? 0.34 : kind === 'vein' ? 0.24 : kind === 'spot' ? 0.4 : 0.17) * (0.4 + 0.6 * Math.min(1, u * 4)),
        twinkle: kind === 'edge' ? 0.28 : 0.1,
        tint: { flower, white: kind === 'edge' ? 0.55 : midrib ? 0.45 : 0.3 * Math.pow(u, 3) },
      });
    }
  }

  // Estames com anteras douradas
  const filament = new THREE.Color('#d9f2b4');
  const anther = new THREE.Color('#ffb02e');
  for (let s = 0; s < 6; s++) {
    const ang = spin + ((s + 0.5) / 6) * TAU;
    const len = length * rng.range(0.66, 0.8);
    const point = (u: number, flare: number) => around(c, axis, right, fwd, ang, 0.04 + len * flare * u * u, len * u);
    for (let i = 0; i < 170; i++) {
      const u = rng.next();
      b.push({ target: point(u, 0.4), bud: point(u, 0.06), color: filament, size: rng.range(1.5, 2.3), delay: 0.44 + u * 0.14, role: 5, u, alpha: 0.3, twinkle: 0.15 });
    }
    for (let i = 0; i < 110; i++) {
      const j = v3(rng.gaussian(), rng.gaussian(), rng.gaussian()).multiplyScalar(0.025);
      b.push({ target: point(1, 0.4).add(j), bud: point(1, 0.06).add(j), color: anther, light: 1.25, size: rng.range(1.9, 3.0), delay: 0.56, role: 5, u: 1, alpha: 0.45, twinkle: 0.4 });
    }
  }
}

const LIGHT = new THREE.Vector3(-0.45, 0.55, 0.7).normalize();

/** Sombra simples: dá volume às partículas na superfície de um tubo. */
function shade(n: V): { diffuse: number; gloss: number } {
  const d = Math.max(0, n.dot(LIGHT));
  return { diffuse: 0.22 + 0.9 * d, gloss: Math.pow(d, 10) };
}

function stem(b: Builder, rng: Rng, curve: THREE.Curve<V>, count: number, delay0: number): void {
  const color = new THREE.Color();
  const low = new THREE.Color('#1d6344');
  const high = new THREE.Color('#62bd7e');
  const shine = new THREE.Color('#d8ffd9');
  const radius = 0.07;
  for (let i = 0; i < count; i++) {
    const t = rng.next();
    const tan = curve.getTangent(t);
    const { right, fwd } = basis(tan);
    const a = rng.range(0, TAU);
    const n = right.clone().multiplyScalar(Math.cos(a)).addScaledVector(fwd, Math.sin(a));
    const { diffuse, gloss } = shade(n);
    const target = curve.getPoint(t).addScaledVector(n, radius);
    color.copy(low).lerp(high, 0.2 + 0.55 * t).lerp(shine, gloss * 0.3);
    b.push({ target, color, light: diffuse, size: rng.range(1.7, 2.6), delay: delay0 + t * 0.18, role: 0, u: t, alpha: 0.44, twinkle: 0.06 });
  }
}

function leaf(b: Builder, rng: Rng, from: V, dir: V, length: number, width: number): void {
  const out = dir.clone().normalize();
  const { right } = basis(out);
  const up = v3().crossVectors(out, right).normalize();
  if (up.y < 0) up.negate();
  const dark = new THREE.Color('#1f6b4a');
  const light = new THREE.Color('#86d99a');
  const color = new THREE.Color();
  for (let i = 0; i < 950; i++) {
    const roll = rng.next();
    const u = Math.pow(rng.next(), 0.9);
    const v = roll < 0.2 ? rng.gaussian() * 0.04 : roll < 0.45 ? (rng.chance(0.5) ? 1 : -1) : rng.range(-1, 1);
    const half = width * 0.5 * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(u, 0.75))), 0.9);
    const target = from
      .clone()
      .addScaledVector(out, u * length)
      .addScaledVector(up, length * (0.18 * Math.sin(Math.PI * u) - 0.22 * u * u) + Math.abs(v) * half * 0.25)
      .addScaledVector(right, v * half);
    color.copy(dark).lerp(light, u);
    const bright = roll < 0.45;
    b.push({ target, color, light: bright ? 1.2 : 0.9, size: rng.range(1.7, 2.8), delay: 0.16 + u * 0.16, role: 1, u, alpha: bright ? 0.3 : 0.17, twinkle: 0.1 });
  }
}

/**
 * Fita acolchoada: tubo de seção oval ao longo de uma curva.
 * `side` é a direção da largura; a espessura fica perpendicular a ela.
 */
function ribbon(
  b: Builder,
  rng: Rng,
  path: THREE.Curve<V>,
  width: (t: number) => number,
  depth: (t: number) => number,
  side: (t: number) => V,
  count: number,
): void {
  const gold = new THREE.Color('#d99a3d');
  const pearl = new THREE.Color('#fff1cf');
  const color = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const t = rng.next();
    const tan = path.getTangent(t);
    const w = side(t);
    w.addScaledVector(tan, -w.dot(tan)).normalize();
    const d = v3().crossVectors(tan, w).normalize();
    if (d.z < 0) d.negate();

    const seam = rng.chance(0.14); // costura brilhante nas duas bordas
    const a = seam ? (rng.chance(0.5) ? 0 : Math.PI) : rng.range(0, TAU);
    const rw = width(t) * 0.5;
    const rd = depth(t) * 0.5;
    const target = path.getPoint(t).addScaledVector(w, Math.cos(a) * rw).addScaledVector(d, Math.sin(a) * rd);
    const n = w.clone().multiplyScalar(Math.cos(a) * rd).addScaledVector(d, Math.sin(a) * rw).normalize();
    const { diffuse, gloss } = shade(n);
    color.copy(gold).lerp(pearl, seam ? 0.4 : gloss * 0.5);
    b.push({ target, color, light: seam ? 1.2 : 0.2 + diffuse * 0.8, size: rng.range(1.8, 2.8), delay: 0.56 + t * 0.14, role: 2, u: t, alpha: seam ? 0.3 : 0.25, twinkle: seam ? 0.25 : 0.1 });
  }
}

function bow(b: Builder, rng: Rng): void {
  const R = 0.42;
  const knot = v3(0, TIE_Y, R + 0.12);
  const c = (...p: Array<[number, number, number]>) =>
    new THREE.CatmullRomCurve3(p.map(([x, y, z]) => v3(x, y, z).add(knot)));
  const across = (path: THREE.Curve<V>) => (t: number) => {
    const tan = path.getTangent(t);
    return v3(-tan.y, tan.x, 0.55).normalize();
  };

  // Faixa roliça em volta das hastes
  const band = new THREE.CatmullRomCurve3(
    Array.from({ length: 16 }, (_, i) => v3(Math.sin((i / 16) * TAU) * R, TIE_Y, Math.cos((i / 16) * TAU) * R)),
    true,
  );
  ribbon(b, rng, band, () => 0.36, () => 0.2, () => v3(0, 1, 0), 7500);

  for (const s of [-1, 1]) {
    // As voltas avançam e recuam em profundidade para parecerem almofadadas
    const loop = c([0, 0.02, 0], [s * 0.4, 0.42, 0.28], [s * 0.95, 0.46, 0.34], [s * 1.15, 0.02, 0.2], [s * 0.68, -0.2, 0.12], [0, -0.05, 0.02]);
    const puff = (t: number) => Math.sin(Math.PI * t);
    ribbon(b, rng, loop, (t) => 0.16 + 0.3 * puff(t), (t) => 0.11 + 0.17 * puff(t), across(loop), 8000);

    const tail = c([0, -0.05, 0.02], [s * 0.28, -0.55, 0.3], [s * 0.52, -1.05, 0.14], [s * 0.46, -1.5, 0.34], [s * 0.72, -1.95, 0.2]);
    const taper = (t: number) => Math.min(1, (1 - t) * 7 + 0.25);
    ribbon(b, rng, tail, (t) => (0.17 + 0.15 * t) * taper(t), (t) => (0.13 + 0.03 * t) * taper(t), across(tail), 4500);
  }

  // Nó redondo no centro
  const gold = new THREE.Color('#d99a3d');
  const pearl = new THREE.Color('#fff1cf');
  const color = new THREE.Color();
  for (let i = 0; i < 3200; i++) {
    const n = v3(rng.gaussian(), rng.gaussian(), rng.gaussian()).normalize();
    const target = knot.clone().add(v3(n.x * 0.23, n.y * 0.21, n.z * 0.19 + 0.08));
    const { diffuse, gloss } = shade(n);
    color.copy(gold).lerp(pearl, gloss * 0.5);
    b.push({ target, color, light: 0.2 + diffuse * 0.8, size: rng.range(1.8, 2.7), delay: 0.66, role: 2, u: 0.5, alpha: 0.24, twinkle: 0.12 });
  }
}

export interface Bouquet {
  geometry: THREE.BufferGeometry;
  boundingRadius: number;
}

export function generateBouquet(seed: number): Bouquet {
  const rng = createRng(seed ^ 0x51a7c9e3);
  const b = new Builder(rng);
  const tie = v3(0, TIE_Y, 0);
  const core = v3(0, -0.2, 0); // centro da cúpula de flores

  // Uma rosa no topo e um anel alternando lírios e rosas
  const spin = rng.range(-0.12, 0.12);
  const heads: Array<{ pos: V; rose: boolean }> = [{ pos: v3(0, 2.25, 0.1), rose: true }];
  for (let i = 0; i < 8; i++) {
    const a = spin + (i / 8) * TAU;
    const front = i % 2 === 0;
    const r = front ? 1.78 : 1.66;
    heads.push({
      pos: v3(Math.sin(a) * r + rng.range(-0.08, 0.08), (front ? 1.05 : 1.55) + rng.range(-0.12, 0.12), Math.cos(a) * r * 0.82),
      rose: i % 2 === 1,
    });
  }

  heads.forEach(({ pos, rose: isRose }, i) => {
    // Inclina a flor para a frente, para mostrar o miolo
    const axis = pos.clone().sub(core).normalize().add(isRose ? v3(0, 0.15, 0.85) : v3(0, 0.1, 0.35)).normalize();
    const flower = (i * 1.37 + rng.range(0, 0.4)) % 6;
    if (isRose) rose(b, rng, pos, axis, rng.range(0.74, 0.86), flower);
    else lily(b, rng, pos, axis, rng.range(1.18, 1.34), flower);

    const neck = pos.clone().addScaledVector(axis, -0.55);
    // Cada haste passa por um ponto próprio dentro do laço, formando um maço roliço
    const ang = i * 2.39996;
    const spread = i === 0 ? 0 : 0.25 * Math.sqrt(i / 8);
    const hold = tie.clone().add(v3(Math.cos(ang) * spread, 0, Math.sin(ang) * spread));
    stem(b, rng, new THREE.CatmullRomCurve3([hold, hold.clone().lerp(neck, 0.45).multiply(v3(0.7, 1, 0.7)), neck, pos.clone().addScaledVector(axis, -0.16)]), 3200, 0.02);

    // Cabos que saem por baixo do laço
    const end = v3(-pos.x * 0.42 + rng.range(-0.1, 0.1), -3.05 + rng.range(-0.2, 0.25), -pos.z * 0.3);
    stem(b, rng, new THREE.LineCurve3(end, hold), 1700, 0.0);
  });

  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * TAU + rng.range(-0.12, 0.12);
    const from = v3(Math.sin(a) * 0.25, TIE_Y + rng.range(0.25, 0.8), Math.cos(a) * 0.25);
    const dir = v3(Math.sin(a), rng.range(0.2, 0.9), Math.cos(a) * 0.8);
    leaf(b, rng, from, dir, rng.range(1.5, 2.3), rng.range(0.36, 0.52));
  }

  bow(b, rng);

  // Pólen flutuando
  const gold = new THREE.Color('#ffc766');
  const mint = new THREE.Color('#a8f0d4');
  for (let i = 0; i < 1800; i++) {
    const a = rng.range(0, TAU);
    const r = rng.range(1.2, 5.6);
    b.push({ target: v3(Math.cos(a) * r, rng.range(-3.6, 3.8), Math.sin(a) * r), color: rng.chance(0.6) ? gold : mint, light: rng.range(0.5, 1.1), size: rng.range(1.5, 3.6), delay: rng.range(0.05, 0.72), role: 6, u: rng.next(), alpha: rng.range(0.14, 0.4), twinkle: 0.55 });
  }

  return { geometry: b.build(), boundingRadius: 3.15 };
}
