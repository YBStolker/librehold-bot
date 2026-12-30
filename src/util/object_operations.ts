export type NumericObject<K extends string = string> = Record<K, number>;
export type PartialNumericObject<K extends string = string> =
  Partial<Record<K, number>>;
export type NumericOperand<K extends string> =
  number | PartialNumericObject<K>;

type NumericOperation = (left: number, right: number) => number;
type ComparisonOperation = (left: number, right: number) => boolean;

function add(left: number, right: number): number {
  return left + right;
}
function sub(left: number, right: number): number {
  return left - right;
}
function mul(left: number, right: number): number {
  return left * right;
}
function div(left: number, right: number): number {
  return left / right;
}
function gt(left: number, right: number): boolean {
  return left > right;
}
function lt(left: number, right: number): boolean {
  return left < right;
}
function gte(left: number, right: number): boolean {
  return left >= right;
}
function lte(left: number, right: number): boolean {
  return left <= right;
}
function min(left: number, right: number): number {
  return Math.min(left, right);
}
function max(left: number, right: number): number {
  return Math.max(left, right);
}

function objectKeys<K extends string>(
  left: NumericOperand<K>,
  right: NumericOperand<K>,
): K[] {
  const keys = new Set<K>();

  if (typeof left !== "number") {
    for (const key of Object.keys(left)) keys.add(key as K);
  }

  if (typeof right !== "number") {
    for (const key of Object.keys(right)) keys.add(key as K);
  }

  return [...keys];
}

function valueAt<K extends string>(operand: NumericOperand<K>, key: K): number {
  return typeof operand === "number" ? operand : (operand[key] ?? 0);
}

function performNumeric<K extends string>(
  left: NumericOperand<K>,
  right: NumericOperand<K>,
  operation: NumericOperation,
): Partial<Record<K, number>> {
  const result: Partial<Record<K, number>> = {};

  for (const key of objectKeys(left, right)) {
    result[key] = operation(valueAt(left, key), valueAt(right, key));
  }

  return result;
}

function performComparison<K extends string>(
  left: NumericOperand<K>,
  right: NumericOperand<K>,
  operation: ComparisonOperation,
): Partial<Record<K, boolean>> {
  const result: Partial<Record<K, boolean>> = {};

  for (const key of objectKeys(left, right)) {
    result[key] = operation(valueAt(left, key), valueAt(right, key));
  }

  return result;
}

export function addObject(left: number, right: number): number;
export function addObject<K extends string>(
  left: NumericObject<K>,
  right: NumericOperand<K>,
): NumericObject<K>;
export function addObject<K extends string>(
  left: NumericOperand<K>,
  right: NumericObject<K>,
): NumericObject<K>;
export function addObject<K extends string>(
  left: NumericOperand<K>,
  right: NumericOperand<K>,
): PartialNumericObject<K>;
export function addObject(
  left: NumericOperand<string>,
  right: NumericOperand<string>,
): number | PartialNumericObject<string> {
  if (typeof left === "number" && typeof right === "number") return add(left, right);
  return performNumeric(left, right, add);
}

export function subObject(left: number, right: number): number;
export function subObject<K extends string>(
  left: NumericObject<K>,
  right: NumericOperand<K>,
): NumericObject<K>;
export function subObject<K extends string>(
  left: NumericOperand<K>,
  right: NumericObject<K>,
): NumericObject<K>;
export function subObject<K extends string>(
  left: NumericOperand<K>,
  right: NumericOperand<K>,
): PartialNumericObject<K>;
export function subObject(
  left: NumericOperand<string>,
  right: NumericOperand<string>,
): number | PartialNumericObject<string> {
  if (typeof left === "number" && typeof right === "number") return sub(left, right);
  return performNumeric(left, right, sub);
}

export function mulObject(left: number, right: number): number;
export function mulObject<K extends string>(
  left: NumericObject<K>,
  right: NumericOperand<K>,
): NumericObject<K>;
export function mulObject<K extends string>(
  left: NumericOperand<K>,
  right: NumericObject<K>,
): NumericObject<K>;
export function mulObject<K extends string>(
  left: NumericOperand<K>,
  right: NumericOperand<K>,
): PartialNumericObject<K>;
export function mulObject(
  left: NumericOperand<string>,
  right: NumericOperand<string>,
): number | PartialNumericObject<string> {
  if (typeof left === "number" && typeof right === "number") return mul(left, right);
  return performNumeric(left, right, mul);
}

export function divObject(left: number, right: number): number;
export function divObject<K extends string>(
  left: NumericObject<K>,
  right: NumericOperand<K>,
): NumericObject<K>;
export function divObject<K extends string>(
  left: NumericOperand<K>,
  right: NumericObject<K>,
): NumericObject<K>;
export function divObject<K extends string>(
  left: NumericOperand<K>,
  right: NumericOperand<K>,
): PartialNumericObject<K>;
export function divObject(
  left: NumericOperand<string>,
  right: NumericOperand<string>,
): number | PartialNumericObject<string> {
  if (typeof left === "number" && typeof right === "number") return div(left, right);
  return performNumeric(left, right, div);
}

export function gtObject(left: number, right: number): boolean;
export function gtObject<K extends string>(
  left: NumericObject<K>,
  right: NumericOperand<K>,
): Record<K, boolean>;
export function gtObject<K extends string>(
  left: NumericOperand<K>,
  right: NumericObject<K>,
): Record<K, boolean>;
export function gtObject<K extends string>(
  left: NumericOperand<K>,
  right: NumericOperand<K>,
): Partial<Record<K, boolean>>;
export function gtObject(
  left: NumericOperand<string>,
  right: NumericOperand<string>,
): boolean | Partial<Record<string, boolean>> {
  if (typeof left === "number" && typeof right === "number") return gt(left, right);
  return performComparison(left, right, gt);
}

export function ltObject(left: number, right: number): boolean;
export function ltObject<K extends string>(
  left: NumericObject<K>,
  right: NumericOperand<K>,
): Record<K, boolean>;
export function ltObject<K extends string>(
  left: NumericOperand<K>,
  right: NumericObject<K>,
): Record<K, boolean>;
export function ltObject<K extends string>(
  left: NumericOperand<K>,
  right: NumericOperand<K>,
): Partial<Record<K, boolean>>;
export function ltObject(
  left: NumericOperand<string>,
  right: NumericOperand<string>,
): boolean | Partial<Record<string, boolean>> {
  if (typeof left === "number" && typeof right === "number") return lt(left, right);
  return performComparison(left, right, lt);
}

export function gteObject(left: number, right: number): boolean;
export function gteObject<K extends string>(
  left: NumericObject<K>,
  right: NumericOperand<K>,
): Record<K, boolean>;
export function gteObject<K extends string>(
  left: NumericOperand<K>,
  right: NumericObject<K>,
): Record<K, boolean>;
export function gteObject<K extends string>(
  left: NumericOperand<K>,
  right: NumericOperand<K>,
): Partial<Record<K, boolean>>;
export function gteObject(
  left: NumericOperand<string>,
  right: NumericOperand<string>,
): boolean | Partial<Record<string, boolean>> {
  if (typeof left === "number" && typeof right === "number") return gte(left, right);
  return performComparison(left, right, gte);
}

export function lteObject(left: number, right: number): boolean;
export function lteObject<K extends string>(
  left: NumericObject<K>,
  right: NumericOperand<K>,
): Record<K, boolean>;
export function lteObject<K extends string>(
  left: NumericOperand<K>,
  right: NumericObject<K>,
): Record<K, boolean>;
export function lteObject<K extends string>(
  left: NumericOperand<K>,
  right: NumericOperand<K>,
): Partial<Record<K, boolean>>;
export function lteObject(
  left: NumericOperand<string>,
  right: NumericOperand<string>,
): boolean | Partial<Record<string, boolean>> {
  if (typeof left === "number" && typeof right === "number") return lte(left, right);
  return performComparison(left, right, lte);
}

export function minObject(left: number, right: number): number;
export function minObject<K extends string>(
  left: NumericObject<K>,
  right: NumericOperand<K>,
): NumericObject<K>;
export function minObject<K extends string>(
  left: NumericOperand<K>,
  right: NumericObject<K>,
): NumericObject<K>;
export function minObject<K extends string>(
  left: NumericOperand<K>,
  right: NumericOperand<K>,
): PartialNumericObject<K>;
export function minObject(
  left: NumericOperand<string>,
  right: NumericOperand<string>,
): number | PartialNumericObject<string> {
  if (typeof left === "number" && typeof right === "number") return min(left, right);
  return performNumeric(left, right, min);
}

export function maxObject(left: number, right: number): number;
export function maxObject<K extends string>(
  left: NumericObject<K>,
  right: NumericOperand<K>,
): NumericObject<K>;
export function maxObject<K extends string>(
  left: NumericOperand<K>,
  right: NumericObject<K>,
): NumericObject<K>;
export function maxObject<K extends string>(
  left: NumericOperand<K>,
  right: NumericOperand<K>,
): PartialNumericObject<K>;
export function maxObject(
  left: NumericOperand<string>,
  right: NumericOperand<string>,
): number | PartialNumericObject<string> {
  if (typeof left === "number" && typeof right === "number") return max(left, right);
  return performNumeric(left, right, max);
}
