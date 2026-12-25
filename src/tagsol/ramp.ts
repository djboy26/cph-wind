// src/tagsol/ramp.ts
// Little sun to much: slate blue through sea green to pale straw.
export const RAMP = ['#22344f', '#38688a', '#6fa8a8', '#b9d3ae', '#f5f0bd'];
export const rampCss = `linear-gradient(90deg, ${RAMP.join(', ')})`;
/** kWh a year per kW of panel at the two ends. A free south slope at 40 degrees gives about 1,035. */
export const LOW = 400, HIGH = 1050;
