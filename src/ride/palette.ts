// src/ride/palette.ts
// The only invented colours in the scene: the wind and the route. One blue for the arrows, light
// to dark, so strength reads as lightness. The route runs blue (pushed) through white to crimson
// (against), a pair that colour-blind riders can tell apart.

export interface Palette { /** Most sheltered street first. */ bands: string[]; air: string; /** Thin edge that lifts arrows off whatever is under them. */ casing: string; /** In the order of ROUTE_IMPACTS: strong tailwind … severe headwind. */ route: string[] }

const DAY: Palette = {
  bands: ['#8fb0d3', '#6c97c6', '#477db5', '#2a639f', '#154a85', '#082f63'], air: '#ffffff', casing: '#f4f7f9',
  route: ['#0c5f9e', '#3d93c9', '#f3f5f6', '#cf5d73', '#b02a47', '#7d1430'],
};
const NIGHT: Palette = {
  bands: ['#3f5670', '#56748f', '#7294b0', '#93b3cd', '#b4cfe4', '#d3e6f3'], air: '#dfeaf5', casing: '#0a1119',
  route: ['#3aa0e6', '#7cc3ef', '#eef3f7', '#e8a0ae', '#e0647c', '#d23a58'],
};
export const palette = (dark: boolean): Palette => (dark ? NIGHT : DAY);

/** Headwind in m/s at which the six colours of a way sit, from full tailwind to the worst. A fresh 8 m/s gives 4.8 on a bridge and about 2 in a street. */
export const HEAD_AT = [-2.4, -0.9, 0.25, 1.5, 3, 5] as const;
