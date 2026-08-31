/**
 * 后期特效链：RenderPass → 自写柔和高斯 Bloom → 引力透镜(自定义) → OutputPass
 * 说明：UnrealBloomPass 的 mip 降采样会把超阈值高光扩散成方块，改用纯圆形高斯核的 Bloom
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

/**
 * 引力透镜：以黑洞在屏幕上的位置为中心，
 * 对背景画面做径向扭曲（光线偏折 ∝ 1/b），并加入光子环与色差。
 */
const LensShader = {
  uniforms: {
    tDiffuse: { value: null },
    uCenter: { value: new THREE.Vector2(0.5, 0.5) },
    uAspect: { value: 1 },
    uHorizon: { value: 0.05 },
    uEnabled: { value: 0 }
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uCenter;
    uniform float uAspect;
    uniform float uHorizon;
    uniform float uEnabled;
    varying vec2 vUv;

    void main() {
      vec2 p = vUv - uCenter;
      p.x *= uAspect;
      float d = length(p);
      vec3 col;

      if (uEnabled > 0.5 && d < uHorizon) {
        // 事件视界剪影：纯黑
        col = vec3(0.0);
      } else {
        vec2 dir = p / max(d, 1e-5);
        float def = 0.0;
        if (uEnabled > 0.5) {
          // 光线偏折量，靠近视界急剧增强
          def = min(0.028 / max(d - uHorizon * 0.85, 0.02), d * 0.85);
        }
        vec2 off = dir * def;
        off.x /= uAspect;
        float ca = clamp(def * 12.0, 0.0, 0.5); // 色差强度
        col.r = texture2D(tDiffuse, vUv - off * (1.0 - ca * 0.18)).r;
        col.g = texture2D(tDiffuse, vUv - off).g;
        col.b = texture2D(tDiffuse, vUv - off * (1.0 + ca * 0.18)).b;

        if (uEnabled > 0.5) {
          // 光子环 + 橙色内晕
          float ring = exp(-pow((d - uHorizon * 1.02) * 90.0, 2.0));
          col += vec3(0.75, 0.85, 1.0) * ring * 1.4;
          float halo = exp(-pow((d - uHorizon * 1.25) * 22.0, 2.0)) * 0.35;
          col += vec3(0.9, 0.6, 0.35) * halo;
        }
      }
      gl_FragColor = vec4(col, 1.0);
    }
  `
};

/**
 * 自写柔和高斯 Bloom（自定义 Pass）
 * UnrealBloomPass 的 mip 降采样会把高光扩散成方块，这里用固定分辨率 + 圆形高斯核替代。
 * needsSwap=false：readBuffer 始终保存原始场景画面，最后把 bloom 加法合成回去，
 * 保证行星等普通天体始终清晰可见，只有真正的高亮光源（吸积盘等）才会泛光。
 */
class SoftBloomPass extends Pass {
  constructor(resolution, { strength = 0.7, threshold = 3.8, knee = 1.5 } = {}) {
    super();
    this.strength = strength;
    this.threshold = threshold;
    this.needsSwap = false; // 关键：不交换缓冲，readBuffer 保持为原始画面

    const rtParams = { type: THREE.HalfFloatType, depthBuffer: false, stencilBuffer: false };
    this.rtA = new THREE.WebGLRenderTarget(1, 1, rtParams);
    this.rtB = new THREE.WebGLRenderTarget(1, 1, rtParams);

    this.extractMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        uThreshold: { value: threshold },
        uKnee: { value: knee }
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        uniform float uThreshold;
        uniform float uKnee;
        varying vec2 vUv;
        void main() {
          vec4 c = texture2D(tDiffuse, vUv);
          float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
          float k = smoothstep(uThreshold, uThreshold + uKnee, l);
          gl_FragColor = vec4(c.rgb * k, 1.0);
        }
      `
    });

    this.blurMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        uTexel: { value: new THREE.Vector2(1 / 1024, 1 / 1024) },
        uDir: { value: new THREE.Vector2(1, 0) }
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        uniform vec2 uTexel;
        uniform vec2 uDir;
        varying vec2 vUv;
        void main() {
          vec2 off = uDir * uTexel;
          vec3 sum = texture2D(tDiffuse, vUv).rgb * 0.227027;
          sum += (texture2D(tDiffuse, vUv + off * 1.3846).rgb + texture2D(tDiffuse, vUv - off * 1.3846).rgb) * 0.3162162;
          sum += (texture2D(tDiffuse, vUv + off * 3.2308).rgb + texture2D(tDiffuse, vUv - off * 3.2308).rgb) * 0.0702703;
          gl_FragColor = vec4(sum, 1.0);
        }
      `
    });

    this.compositeMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        tBloom: { value: null },
        uStrength: { value: strength }
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        uniform sampler2D tBloom;
        uniform float uStrength;
        varying vec2 vUv;
        void main() {
          vec3 base = texture2D(tDiffuse, vUv).rgb;
          vec3 glow = texture2D(tBloom, vUv).rgb;
          gl_FragColor = vec4(base + glow * uStrength, 1.0);
        }
      `,
      depthTest: false,
      depthWrite: false
    });

    this.fsQuad = new FullScreenQuad(this.extractMat);
    this.setSize(resolution.x, resolution.y);
  }

  setSize(w, h) {
    this.rtA.setSize(w, h);
    this.rtB.setSize(w, h);
    this.blurMat.uniforms.uTexel.value.set(1 / w, 1 / h);
  }

  render(renderer, writeBuffer, readBuffer) {
    const quad = this.fsQuad;

    // 1) 亮度提取：只保留超过阈值的高光
    this.extractMat.uniforms.tDiffuse.value = readBuffer.texture;
    quad.material = this.extractMat;
    renderer.setRenderTarget(this.rtA);
    quad.render(renderer);

    // 2) 两轮 H/V 高斯模糊（第二轮步长加倍，光晕扩散更远）
    quad.material = this.blurMat;
    this.blurMat.uniforms.tDiffuse.value = this.rtA.texture;
    this.blurMat.uniforms.uDir.value.set(1, 0);
    renderer.setRenderTarget(this.rtB);
    quad.render(renderer);

    this.blurMat.uniforms.tDiffuse.value = this.rtB.texture;
    this.blurMat.uniforms.uDir.value.set(0, 1);
    renderer.setRenderTarget(this.rtA);
    quad.render(renderer);

    this.blurMat.uniforms.uTexel.value.multiplyScalar(2);
    this.blurMat.uniforms.tDiffuse.value = this.rtA.texture;
    this.blurMat.uniforms.uDir.value.set(1, 0);
    renderer.setRenderTarget(this.rtB);
    quad.render(renderer);

    this.blurMat.uniforms.tDiffuse.value = this.rtB.texture;
    this.blurMat.uniforms.uDir.value.set(0, 1);
    renderer.setRenderTarget(this.rtA);
    quad.render(renderer);
    this.blurMat.uniforms.uTexel.value.multiplyScalar(0.5); // 还原步长

    // 3) 合成：原始画面 + bloom（readBuffer 未被交换，仍是场景渲染结果）
    this.compositeMat.uniforms.tDiffuse.value = readBuffer.texture;
    this.compositeMat.uniforms.tBloom.value = this.rtA.texture;
    this.compositeMat.uniforms.uStrength.value = this.strength;
    quad.material = this.compositeMat;
    renderer.setRenderTarget(this.renderToScreen ? null : readBuffer);
    quad.render(renderer);
  }

  dispose() {
    this.rtA.dispose();
    this.rtB.dispose();
    this.extractMat.dispose();
    this.blurMat.dispose();
    this.compositeMat.dispose();
    this.fsQuad.dispose();
  }
}

/**
 * 黑洞光线步进 Pass（史瓦西测地线）
 * 单位：史瓦西半径 rs = 1。对每个像素的光子做反向积分：
 * - 引力弯折 a = -1.5·h²·r̂/r⁵（h 为角动量）→ 盘的远端成像被弯到阴影上/下方（引力透镜拱环）
 * - 穿越赤道面时累积吸积盘辐射（多普勒集束 + 引力红移 + 差速湍流）
 * - r < 1 被捕获 → 黑色阴影；光子环由近临界光线多次穿盘自然涌现
 * needsSwap=false：直接合成到当前画面（星空透出）
 */
class BlackHolePass extends Pass {
  constructor(camera, steps = 110) {
    super();
    this.needsSwap = false;
    this.camera = camera;
    this.uniforms = {
      uTime: { value: 0 },
      uSteps: { value: steps },
      uCamPos: { value: new THREE.Vector3() },
      uCamRight: { value: new THREE.Vector3() },
      uCamUp: { value: new THREE.Vector3() },
      uCamFwd: { value: new THREE.Vector3() },
      uTanFov: { value: 0.6 },
      uAspect: { value: 1 },
      uDiskIn: { value: 3.0 },
      uDiskOut: { value: 12.0 }
    };
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform int uSteps;
        uniform vec3 uCamPos;
        uniform vec3 uCamRight;
        uniform vec3 uCamUp;
        uniform vec3 uCamFwd;
        uniform float uTanFov;
        uniform float uAspect;
        uniform float uDiskIn;
        uniform float uDiskOut;
        varying vec2 vUv;

        float hash3(vec3 p) {
          p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }
        float vnoise(vec3 x) {
          vec3 i = floor(x);
          vec3 f = fract(x);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x),
                mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
            mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x),
                mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y),
            f.z);
        }
        float fbm(vec3 p) {
          float s = 0.0;
          float a = 0.5;
          for (int i = 0; i < 5; i++) {
            s += a * vnoise(p);
            p = p * 2.03 + vec3(11.7);
            a *= 0.5;
          }
          return s;
        }

        // 单条光线的积分结果：rgb 辐射 + alpha（捕获=1，否则按盘透明度累积）
        vec4 trace(vec2 ndc, float seed) {
          vec3 rd = normalize(
            uCamRight * (ndc.x * uAspect * uTanFov) +
            uCamUp * (ndc.y * uTanFov) +
            uCamFwd
          );
          vec3 pos = uCamPos;
          vec3 vel = rd;
          vec3 hVec = cross(pos, vel);
          float h2 = dot(hVec, hVec);

          if (sqrt(h2) > uDiskOut * 1.7) return vec4(0.0);

          vec3 col = vec3(0.0);
          float trans = 1.0;
          bool captured = false;

          for (int i = 0; i < 260; i++) {
            if (i >= uSteps) break;
            float r2 = dot(pos, pos);
            float r = sqrt(r2);
            if (r < 1.0) { captured = true; break; }
            if (r > uDiskOut * 3.2 && dot(pos, vel) > 0.0) break;

            // 自适应步长：近视界/近盘面精细
            float dt = clamp(r * 0.055, 0.02, 0.8);
            vec3 acc = -1.5 * h2 * pos / (r2 * r2 * r);
            vel += acc * dt;
            vec3 newPos = pos + vel * dt;

            // 穿越赤道面 → 命中吸积盘
            if (pos.y * newPos.y < 0.0) {
              float f = pos.y / (pos.y - newPos.y);
              vec3 hit = mix(pos, newPos, f);
              float hr = length(hit.xz);
              if (hr > uDiskIn && hr < uDiskOut) {
                float t = (hr - uDiskIn) / (uDiskOut - uDiskIn);
                vec3 c = mix(vec3(1.0, 0.98, 0.93), vec3(1.0, 0.64, 0.18), smoothstep(0.0, 0.35, t));
                c = mix(c, vec3(0.92, 0.3, 0.05), smoothstep(0.35, 0.75, t));
                c = mix(c, vec3(0.26, 0.04, 0.01), smoothstep(0.75, 1.0, t));
                // 差速旋转湍流丝（高频细节）
                float omega = 0.9 / pow(hr, 1.5);
                float phase = uTime * omega * 2.2;
                float cs = cos(phase);
                float sn = sin(phase);
                vec2 rp = mat2(cs, -sn, sn, cs) * hit.xz;
                float n  = fbm(vec3(rp * 1.6, uTime * 0.05));
                float n2 = fbm(vec3(rp * 4.5, 7.7 - uTime * 0.03));
                float n3 = fbm(vec3(rp * 11.0, 3.3 + uTime * 0.02));
                c *= 0.62 + 0.5 * n + 0.22 * n2 + 0.12 * n3;
                float edge = smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.85, 1.0, t));
                // 相对论多普勒集束 + 引力红移
                vec3 vDir = normalize(vec3(-hit.z, 0.0, hit.x));
                float beta = clamp(sqrt(0.5 / max(hr, 0.75)), 0.0, 0.95);
                float cosT = dot(vDir, -normalize(vel));
                float dopp = sqrt(1.0 - beta * beta) / (1.0 - beta * cosT);
                float grav = sqrt(clamp(1.0 - 1.0 / hr, 0.04, 1.0));
                float shift = dopp * grav;
                c *= pow(shift, 3.0) * 3.4;
                c = mix(c, c.bgr * vec3(0.8, 0.92, 1.3), clamp((shift - 1.0) * 0.7, 0.0, 0.45));
                float a = edge * (0.5 + 0.5 * n);
                col += c * a * trans;
                trans *= (1.0 - a * 0.8);
                if (trans < 0.04) break;
              }
            }
            pos = newPos;
          }

          float alpha = captured ? 1.0 : clamp(1.0 - trans, 0.0, 1.0);
          return vec4(col, alpha);
        }

        void main() {
          vec2 ndc = vUv * 2.0 - 1.0;
          // 4×旋转超采样：消除光子环/盘边缘锯齿
          vec2 o1 = vec2(-0.25, -0.25) / 1.0;
          vec2 o2 = vec2( 0.25, -0.25) / 1.0;
          vec2 o3 = vec2(-0.25,  0.25) / 1.0;
          vec2 o4 = vec2( 0.25,  0.25) / 1.0;
          vec2 px = 1.0 / vec2(uAspect * 900.0, 900.0); // 归一化像素尺寸近似
          vec4 s = trace(ndc + o1 * px, 0.0);
          s += trace(ndc + o2 * px, 1.0);
          s += trace(ndc + o3 * px, 2.0);
          s += trace(ndc + o4 * px, 3.0);
          gl_FragColor = s * 0.25;
        }
      `,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NormalBlending
    });
    this.fsQuad = new FullScreenQuad(this.material);
  }

  setSize(w, h) {
    this.uniforms.uAspect.value = w / h;
  }

  render(renderer, writeBuffer, readBuffer) {
    const cam = this.camera;
    cam.updateWorldMatrix(true, false);
    const e = cam.matrixWorld.elements;
    this.uniforms.uCamPos.value.setFromMatrixPosition(cam.matrixWorld);
    this.uniforms.uCamRight.value.set(e[0], e[1], e[2]);
    this.uniforms.uCamUp.value.set(e[4], e[5], e[6]);
    this.uniforms.uCamFwd.value.set(-e[8], -e[9], -e[10]);
    this.uniforms.uTanFov.value = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    this.uniforms.uAspect.value = cam.aspect;
    renderer.setRenderTarget(this.renderToScreen ? null : readBuffer);
    this.fsQuad.render(renderer);
  }

  dispose() {
    this.material.dispose();
    this.fsQuad.dispose();
  }
}

export function createPostFX(renderer, scene, camera) {
  // MSAA 渲染目标（WebGL2）：让后期链也拥有抗锯齿；HalfFloat 保留 HDR 供 Bloom 使用
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const renderTarget = new THREE.WebGLRenderTarget(size.x, size.y, {
    type: THREE.HalfFloatType,
    samples: 4
  });
  const composer = new EffectComposer(renderer, renderTarget);
  composer.addPass(new RenderPass(scene, camera));

  // 黑洞测地线光线步进（仅黑洞场景启用；在 Bloom 之前使吸积盘参与泛光）
  const bh = new BlackHolePass(camera, 110);
  composer.addPass(bh);

  // 自写柔和高斯 Bloom：高阈值下只有吸积盘等真正的高亮光源泛光，
  // 行星与星点保持锐利（太阳光晕由其自带的圆形辉光精灵承担）
  const bloom = new SoftBloomPass(size, { strength: 0.7, threshold: 3.8, knee: 1.5 });
  composer.addPass(bloom);

  const lens = new ShaderPass(LensShader);
  composer.addPass(lens);

  composer.addPass(new OutputPass());

  return {
    composer,
    bloom,
    bh,
    lens,
    setSize(w, h) {
      composer.setSize(w, h);
      lens.uniforms.uAspect.value = w / h;
    },
    setPixelRatio(pr) {
      composer.setPixelRatio(pr);
    }
  };
}
