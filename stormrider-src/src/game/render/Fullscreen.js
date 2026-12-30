import * as THREE from 'three';

const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const geometry = new THREE.BufferGeometry();
geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
const mesh = new THREE.Mesh(geometry);
mesh.frustumCulled = false;
const scene = new THREE.Scene();
scene.add(mesh);

export const FULLSCREEN_VS = /* glsl */ `
varying vec2 vUv;
void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }
`;

export function makePass(fragmentShader, uniforms, opts = {}) {
  return new THREE.ShaderMaterial({
    vertexShader: opts.glslVersion === THREE.GLSL3
      ? 'out vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }'
      : FULLSCREEN_VS,
    fragmentShader,
    uniforms,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    ...opts,
  });
}

/** Draw a full-screen triangle with `material` into `target`. */
export function drawPass(renderer, material, target, layer = 0) {
  mesh.material = material;
  const auto = renderer.autoClear;
  const shadow = renderer.shadowMap.autoUpdate;
  renderer.autoClear = false;
  renderer.shadowMap.autoUpdate = false;
  renderer.setRenderTarget(target, layer);
  renderer.render(scene, camera);
  renderer.autoClear = auto;
  renderer.shadowMap.autoUpdate = shadow;
}
