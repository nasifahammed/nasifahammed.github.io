/** Graphics presets. "Auto" picks one from the GPU, then tunes resolution live. */
export const QUALITY = {
  low: {
    label: 'Low', fft: 128, mesh: { cell: 0.55, half: 44, levels: 9 }, planar: 0.25, refraction: 0.4, ripples: true,
    wake: { size: 240, resolution: 512 }, sky: { width: 2048, steps: 26 }, msaa: 2, ao: false, shaftSteps: 0, blurTaps: 0,
    shadow: 1024, spray: 1800, sprayAI: 500, rain: 3500, mistSteps: 4, pixelRatio: 1, terrain: 0.7,
  },
  high: {
    label: 'High', fft: 256, mesh: { cell: 0.32, half: 60, levels: 10 }, planar: 0.5, refraction: 0.5, ripples: true,
    wake: { size: 300, resolution: 1024 }, sky: { width: 3072, steps: 38 }, msaa: 4, ao: true, aoSlices: 2, aoSteps: 5, shaftSteps: 20, blurTaps: 8,
    shadow: 2048, spray: 4200, sprayAI: 1500, rain: 9000, mistSteps: 8, pixelRatio: 1.5, terrain: 1,
  },
  ultra: {
    label: 'Ultra', fft: 256, mesh: { cell: 0.22, half: 80, levels: 10 }, planar: 1, refraction: 0.75, ripples: true,
    wake: { size: 320, resolution: 1280 }, sky: { width: 4096, steps: 56 }, msaa: 4, ao: true, aoSlices: 4, aoSteps: 7, shaftSteps: 40, blurTaps: 16,
    shadow: 4096, spray: 7000, sprayAI: 2600, rain: 15000, mistSteps: 16, pixelRatio: 2, terrain: 1.25,
  },
};
export const TIERS = ['low', 'high', 'ultra'];

export function detectTier() {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return null;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)).toLowerCase();
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  if (matchMedia('(pointer: coarse)').matches) return 'low';
  if (/swiftshader|llvmpipe|software|basic render|intel|uhd|iris|mali|adreno|vega \d\b/.test(name)) return 'low';
  return 'high';
}
