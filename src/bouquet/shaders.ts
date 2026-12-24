export const LILY_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aBudPos;
  attribute vec3 aStartPos;
  attribute vec3 aColor;
  attribute vec4 aMeta;        // x: size, y: delay, z: phase, w: role
  attribute vec3 aBloomTiming; // x: uCoord, y: alpha, z: twinkle

  attribute vec3 aTint;        // x: deslocamento de cor, y: branco, z: brilho

  uniform float uTime;
  uniform float uColorTime;
  uniform float uProgress;
  uniform float uDissolve;
  uniform float uPixelRatio;
  uniform float uDrift;
  uniform float uReducedMotion;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vSparkle;

  float easeOutCubic(float t) {
    float f = 1.0 - clamp(t, 0.0, 1.0);
    return 1.0 - f * f * f;
  }

  float easeInOutCubic(float t) {
    float x = clamp(t, 0.0, 1.0);
    return x < 0.5 ? 4.0 * x * x * x : 1.0 - pow(-2.0 * x + 2.0, 3.0) / 2.0;
  }

  // Roda de cores das flores: carmim, rosa, coral, dourado, violeta, safira
  vec3 wheel(float i) {
    float k = mod(i, 6.0);
    if (k < 0.5) return vec3(0.80, 0.015, 0.09);
    if (k < 1.5) return vec3(0.95, 0.10, 0.42);
    if (k < 2.5) return vec3(1.00, 0.16, 0.05);
    if (k < 3.5) return vec3(1.00, 0.55, 0.02);
    if (k < 4.5) return vec3(0.38, 0.06, 0.95);
    return vec3(0.03, 0.26, 0.95);
  }

  void main() {
    float baseSize = aMeta.x;
    float delay = aMeta.y;
    float phase = aMeta.z;
    float role = aMeta.w;

    float uCoord = aBloomTiming.x;
    float baseAlpha = aBloomTiming.y;
    float twinkleAmp = aBloomTiming.z;

    float motionScale = mix(1.0, 0.18, uReducedMotion);

    vec3 pos;
    float birthGlow = 0.0;
    float visibility = 1.0;

    if (role > 5.5) {
      // Role 6: Ambient floating pollen & nocturnal conservatory motes
      float appear = smoothstep(delay, delay + 0.35, uProgress);
      visibility = appear;

      float driftSpeed = (0.12 + 0.14 * uCoord) * uDrift * motionScale;
      float ySpan = 7.8;
      float yRaw = position.y + uTime * driftSpeed;
      float yWrapped = mod(yRaw + 3.9, ySpan) - 3.9;

      // Soft vertical fade near top and bottom of wrap volume
      float edgeFade = smoothstep(-3.9, -2.5, yWrapped) * (1.0 - smoothstep(2.6, 3.9, yWrapped));
      visibility *= edgeFade;

      float orbitAmp = (0.14 + 0.22 * uCoord) * uDrift * motionScale;
      float ang = uTime * (0.24 + 0.16 * uCoord) * motionScale + phase;
      pos = vec3(
        position.x + cos(ang) * orbitAmp,
        yWrapped,
        position.z + sin(ang * 0.85) * orbitAmp
      );

      // Gentle entrance drift from wider halo
      pos = mix(aStartPos, pos, easeOutCubic(appear));
    } else {
      // Structural lily particles: stem (0), leaf (1), side bud (2), outer sepal (3), inner petal (4), stamen/pistil (5)
      float formDur = (role < 0.5) ? 0.24 : (role < 2.5 ? 0.26 : 0.24);
      float rawForm = clamp((uProgress - delay) / formDur, 0.0, 1.0);
      float tForm = easeOutCubic(rawForm);

      // Swirling creation trajectory: particles weave along helical currents into place
      vec3 travel = aBudPos - aStartPos;
      vec3 swirlAxis = normalize(vec3(-travel.z + 0.001, 0.35, travel.x + 0.001));
      float swirlMag = sin(rawForm * 3.14159265) * (0.38 + 0.24 * sin(phase));
      vec3 swirlOffset = swirlAxis * swirlMag * (1.0 - uReducedMotion);

      vec3 formedPos = mix(aStartPos, aBudPos, tForm) + swirlOffset;

      // Botanical blooming unfurl from closed bud (aBudPos) -> full bloom (position)
      if (role > 2.5) {
        float bloomStart = (role < 3.5)
          ? (0.44 + uCoord * 0.11)   // outer sepals begin opening first
          : (role < 4.5)
            ? (0.50 + uCoord * 0.11) // inner petals follow gracefully
            : (0.52 + uCoord * 0.10); // stamens & pistil extend inside opening flower
        float bloomDur = 0.34;
        float rawBloom = clamp((uProgress - bloomStart) / bloomDur, 0.0, 1.0);
        float tBloom = easeInOutCubic(rawBloom);

        // Subtle outward lift mid-unfurl gives organic curved sweep
        vec3 midArc = vec3(0.0, 0.08 * uCoord * sin(tBloom * 3.14159265), 0.0);
        vec3 bloomPos = mix(aBudPos, position, tBloom) + midArc;

        pos = mix(formedPos, bloomPos, tForm);
        // Subtle luminous pulse while petal tips unfurl
        birthGlow += sin(rawBloom * 3.14159265) * 0.22 * uCoord;
      } else {
        pos = formedPos;
      }

      // Leading-edge incandescent spark while particle locks into form
      birthGlow += sin(rawForm * 3.14159265) * 0.65 * (1.0 - uReducedMotion);
      visibility = smoothstep(0.0, 0.22, rawForm);

      // Living botanical breathing & serene breeze once assembled
      float swayTime = uTime * 0.65 * motionScale;
      float heightFactor = smoothstep(-2.8, 2.2, pos.y);

      float globalSwayX = sin(swayTime * 0.72 + pos.y * 0.35) * 0.042 * heightFactor * uDrift;
      float globalSwayZ = cos(swayTime * 0.58 + pos.y * 0.3) * 0.036 * heightFactor * uDrift;

      // Delicate micro-breathing on leaves, petal tips, and anthers
      float flexAmp = (role > 2.5 && role < 5.5) ? 0.045 : (role > 0.5 && role < 1.5 ? 0.035 : 0.01);
      float breathe = sin(swayTime * 1.15 + phase + uCoord * 2.2) * flexAmp * uCoord * uCoord * uDrift;
      vec3 radialHint = normalize(vec3(pos.x, 0.15, pos.z) + 0.0001);

      pos.x += globalSwayX + radialHint.x * breathe;
      pos.y += cos(swayTime * 0.9 + phase) * flexAmp * 0.45 * uCoord * uDrift;
      pos.z += globalSwayZ + radialHint.z * breathe;
    }

    // Graceful luminous stardust dissolve when switching to a new seed
    if (uDissolve > 0.001) {
      float d = uDissolve;
      float d2 = d * d;
      float spinAng = d * 1.35 + phase * 0.3;
      float spread = (0.7 + 0.8 * uCoord) * d2;
      pos.x += cos(spinAng) * spread;
      pos.y += (1.1 + 1.25 * fract(phase * 1.37)) * d2;
      pos.z += sin(spinAng) * spread;
      visibility *= 1.0 - smoothstep(0.15, 1.0, d);
      birthGlow += sin(d * 3.14159265) * 0.45;
    }

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    float dist = max(1.2, -mvPosition.z);

    // Subtle organic scintillation / shimmer
    float shimmer = 1.0 + twinkleAmp * sin(uTime * (1.8 + fract(phase) * 1.9) * motionScale + phase * 3.0);
    float sizeScale = 1.0 + 0.25 * birthGlow;

    gl_PointSize = clamp(baseSize * sizeScale * uPixelRatio * (9.5 / dist), 1.35, 42.0);
    gl_Position = projectionMatrix * mvPosition;

    vec3 base = aColor;
    if (aTint.z > 0.0) {
      // Troca suave de cor, em onda do miolo até a ponta da pétala
      float t = uColorTime + aTint.x - uCoord * 0.35;
      float i = floor(t);
      vec3 petal = mix(wheel(i), wheel(i + 1.0), smoothstep(0.62, 1.0, fract(t)));
      base = mix(petal, vec3(1.0, 0.9, 0.86), aTint.y) * aTint.z;
    }
    vColor = base * (shimmer + birthGlow * 0.65);
    vAlpha = baseAlpha * visibility;
    vSparkle = clamp(twinkleAmp + birthGlow * 0.5, 0.0, 1.0);
  }
`;

export const LILY_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  varying float vSparkle;

  void main() {
    if (vAlpha < 0.004) discard;

    vec2 uv = gl_PointCoord - vec2(0.5);
    float d2 = dot(uv, uv) * 4.0;
    if (d2 > 1.0) discard;


    // Crisp jewel-like pinpoint core + velvety luminous halo
    float core = exp(-d2 * 8.8);
    float halo = exp(-d2 * 2.65) * 0.34;
    float edgeMask = 1.0 - smoothstep(0.64, 1.0, d2);

    float intensity = (core * 0.96 + halo) * edgeMask;

    // Preserve saturated botanical pigment while letting sparks shimmer softly at their core
    vec3 col = vColor * (0.94 + core * (0.3 + 0.24 * vSparkle));
    float alpha = intensity * vAlpha;

    gl_FragColor = vec4(col, alpha);
  }
`;

export const BACKDROP_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.9999, 1.0);
  }
`;

export const BACKDROP_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uColorCenter;
  uniform vec3 uColorEdge;
  uniform vec3 uAuraColor;
  uniform float uBloomProgress;
  uniform float uAspect;

  varying vec2 vUv;

  void main() {
    vec2 centered = vUv - vec2(0.5, 0.48);
    centered.x *= max(0.75, uAspect * 0.72);
    float dist = length(centered);

    // Deep conservatory twilight vignette
    float radial = smoothstep(0.0, 0.92, dist);
    vec3 bg = mix(uColorCenter, uColorEdge, radial);

    // Subtle bioluminescent atmospheric aura radiating gently behind the blooming flower
    float auraFalloff = exp(-dist * dist * 5.8);
    bg += uAuraColor * auraFalloff * (0.032 * uBloomProgress);

    gl_FragColor = vec4(bg, 1.0);
  }
`;
