import { Color } from 'molstar/lib/mol-util/color/index.js';
import { ParamDefinition as PD } from 'molstar/lib/mol-util/param-definition.js';
import { SsaoParams } from 'molstar/lib/mol-canvas3d/passes/ssao.js';
import { SmaaParams } from 'molstar/lib/mol-canvas3d/passes/smaa.js';

export const ligandColor = {
  color: 'element-symbol',
  colorParams: {
    carbonColor: { name: 'uniform', params: { value: Color(0xb69262) } },
  },
};

export function sceneStyle({ id = 'slate', background = 0x10161d } = {}) {
  return {
    renderer: {
      backgroundColor: Color(background),
      ambientIntensity: 0.55,
      light: [
        { inclination: 140, azimuth: 40, color: Color(0xe6f4ff), intensity: 0.85 },
        { inclination: 65, azimuth: 210, color: Color(0xa1c8dc), intensity: 0.35 },
      ],
      highlightColor: Color(0xffdc91),
      highlightStrength: 0.48,
      selectColor: Color(0xef936f),
      selectStrength: 0.78,
    },
    marking: {
      highlightEdgeColor: Color(0xffe4a8),
      selectEdgeColor: Color(id === 'porcelain' ? 0xac5b43 : 0xffc2a1),
      highlightEdgeStrength: 0.6,
      selectEdgeStrength: 0.85,
      edgeScale: 1,
    },
    postprocessing: {
      occlusion: { name: 'on', params: {
        ...PD.getDefaultValues(SsaoParams),
        samples: 32,
        radius: 5,
        bias: 0.8,
      } },
      outline: { name: 'off', params: {} },
      antialiasing: { name: 'smaa', params: PD.getDefaultValues(SmaaParams) },
      shadow: { name: 'off', params: {} },
    },
  };
}

export function polymerAppearance(type, large) {
  const appearance = {
    quality: large ? 'medium' : 'high',
    material: { metalness: 0.06, roughness: 0.42, bumpiness: 0 },
  };
  if (type === 'gaussian-surface') {
    // Keep grooves and inter-chain boundaries visible at residue scale.
    appearance.smoothness = large ? 1.2 : 1.45;
    appearance.radiusOffset = large ? 0.7 : 0.25;
    appearance.resolution = large ? 1.5 : 0.8;
  }
  return appearance;
}
