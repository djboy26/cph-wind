// src/layers/FlowLineLayer.ts
// Draws the arrow field of lattice.ts on the 2D map with deck.gl. The field's rules, and the
// reasons for them, are in that file.

import { IconLayer } from '@deck.gl/layers';
import type { Layer } from '@deck.gl/core';
import { offsetAlongBearing } from '../math';
import { WAVE_DEPTH, waveCycle, type FlowLine } from './lattice';

export * from './lattice';

/** The arrow's centre: the piece's midpoint, then along the road, then across it. */
function arrowPosition(d: Pick<FlowLine, 'lon' | 'lat' | 'bearingDeg' | 'baseAlongM' | 'baseCrossM'>): [number, number] {
  const along = offsetAlongBearing({ lon: d.lon, lat: d.lat }, d.bearingDeg, d.baseAlongM);
  const p = d.baseCrossM === 0 ? along : offsetAlongBearing(along, d.bearingDeg + 90, d.baseCrossM);
  return [p.lon, p.lat];
}

/** Seconds on one clock for every layer instance, so rebuilding the field never makes the wave jump. */
const CLOCK_T0 = typeof performance !== 'undefined' ? performance.now() : 0;
export function waveClockSeconds(): number {
  return ((typeof performance !== 'undefined' ? performance.now() : 0) - CLOCK_T0) / 1000;
}

const WAVE_UNIFORM_BLOCK = `\
layout(std140) uniform waveUniforms {
  float cycle;
  float depth;
} wave;
`;

/** luma.gl shader module carrying the wave's uniforms. */
const waveUniforms = {
  name: 'wave',
  vs: WAVE_UNIFORM_BLOCK,
  uniformTypes: { cycle: 'f32', depth: 'f32' },
} as const;

/** GLSL appended to the IconLayer vertex shader: scales the arrow's alpha by the wave factor. */
export const WAVE_GLSL =
  'vColor.a *= (1.0 - wave.depth) + wave.depth * sin(6.283185307179586 * (instancePhases - wave.cycle));';

interface WaveProps {
  /** Position along the ambient wind in wavelengths, 0..1 (FlowLine.phase). */
  getPhase?: (d: FlowLine) => number;
  /** false holds the wave still (prefers-reduced-motion): depth 0, base opacity only. */
  animate?: boolean;
}

/** IconLayer with the downwind brightness wave computed in the vertex shader. */
export class WaveIconLayer extends IconLayer<FlowLine, WaveProps> {
  static layerName = 'WaveIconLayer';
  static defaultProps = {
    ...IconLayer.defaultProps,
    getPhase: { type: 'accessor' as const, value: 0 },
    animate: true,
  };

  getShaders() {
    const shaders = super.getShaders();
    return {
      ...shaders,
      modules: [...(shaders.modules ?? []), waveUniforms],
      inject: {
        ...(shaders.inject ?? {}),
        'vs:#decl': 'in float instancePhases;',
        'vs:#main-end': WAVE_GLSL,
      },
    };
  }

  initializeState() {
    super.initializeState();
    this.getAttributeManager()?.addInstanced({
      instancePhases: { size: 1, accessor: 'getPhase', defaultValue: 0 },
    });
  }

  draw(opts: Parameters<IconLayer<FlowLine>['draw']>[0]) {
    this.state.model?.shaderInputs.setProps({
      wave: { cycle: waveCycle(waveClockSeconds()), depth: this.props.animate ? WAVE_DEPTH : 0 },
    });
    super.draw(opts);
  }
}

interface FlowLineLayerOpts {
  data: FlowLine[];
  /** false (reduced motion): the wave holds still. The caller drives redraws while true. */
  animate: boolean;
  /** Kept for the caller; the glyph size is decided in buildFlowField. */
  isMobile: boolean;
  onHover?: (info: { object?: FlowLine; x: number; y: number }) => void;
  onClick?: (info: { object?: FlowLine; x: number; y: number }) => boolean;
}

/** Static per-arrow colour: shelter colour, opacity from absolute speed. The wave is applied on the GPU. */
export function arrowColor(d: FlowLine): [number, number, number, number] {
  return [d.color[0], d.color[1], d.color[2], Math.round(255 * d.alpha)];
}

/** One layer: the arrow glyph, one size, rotated to the wind, wave in the shader. */
export function createFlowLineLayer({ data, animate, onHover, onClick }: FlowLineLayerOpts): Layer[] {
  return [
    new WaveIconLayer({
      id: 'wind-flow-arrows',
      data,
      getIcon: () => 'arrow',
      iconAtlas: '/arrow.svg',
      iconMapping: { arrow: { x: 0, y: 0, width: 64, height: 64, anchorX: 32, anchorY: 32, mask: true } },
      sizeUnits: 'pixels',
      getSize: (d) => d.sizePx,
      getPosition: (d) => arrowPosition(d),
      getAngle: (d) => 90 - d.flowDeg,
      getColor: arrowColor,
      getPhase: (d) => d.phase,
      animate,
      pickable: true,
      billboard: false,
      onHover,
      onClick,
    }),
  ];
}
