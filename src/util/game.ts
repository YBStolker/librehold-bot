import type { Resources } from "../types/common.js";
import type { Village } from "../types/game.js";

export function getTotalResources(resources: Resources): number {
  return resources.wood + resources.clay + resources.iron;
}

export function hashCoordinates(x: number, y: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

export function isDefenseVillage(village: Village): boolean {
  return hashCoordinates(village.x, village.y) % 3 === 0;
}
