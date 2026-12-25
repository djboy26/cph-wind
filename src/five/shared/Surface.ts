import { Layer, project32, type LayerProps, type UpdateParameters } from '@deck.gl/core';
import { Geometry, Model } from '@luma.gl/engine';

/** A sheet of ground: longitude, latitude and height in metres per corner, with a colour already shaded. */
export interface Sheet { at: Float32Array; tint: Float32Array; index: Uint32Array }
const vs = `#version 300 es
in vec3 positions; in vec3 tints; out vec3 vTint;
void main() { geometry.worldPosition = positions; vTint = tints; gl_Position = project_position_to_clipspace(positions, vec3(0.0), vec3(0.0), geometry.position); }`;
const fs = `#version 300 es
precision highp float; in vec3 vTint; out vec4 fragColor;
void main() { fragColor = vec4(vTint, 1.0); }`;

export class Surface extends Layer<{ sheet: Sheet } & LayerProps> {
  static layerName = 'Surface';
  declare state: { model?: Model };
  getShaders() { return super.getShaders({ vs, fs, modules: [project32] }); }
  initializeState() { this.build(); }
  updateState(p: UpdateParameters<this>) { super.updateState(p); if (p.props.sheet !== p.oldProps.sheet && p.oldProps.sheet) this.build(); }
  finalizeState(c: Parameters<Layer['finalizeState']>[0]) { this.state.model?.destroy(); super.finalizeState(c); }
  draw() { this.state.model?.draw(this.context.renderPass); }
  private build() {
    const { sheet } = this.props as unknown as { sheet: Sheet };
    const geometry = new Geometry({ topology: 'triangle-list', attributes: { positions: { size: 3, value: sheet.at }, tints: { size: 3, value: sheet.tint } }, indices: { size: 1, value: sheet.index } });
    if (this.state.model) this.state.model.setGeometry(geometry);
    else this.setState({ model: new Model(this.context.device, { ...this.getShaders(), id: this.props.id, geometry, isInstanced: false, parameters: { depthWriteEnabled: true, depthCompare: 'less-equal' } }) });
  }
}
