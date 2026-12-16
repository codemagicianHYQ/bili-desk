export interface SpringState {
  value: number;
  velocity: number;
}

/** UIKit 风格弹簧：刚度/阻尼决定跟手和回弹，而不是 CSS 淡入淡出 */
export function stepSpring(
  state: SpringState,
  target: number,
  dt: number,
  stiffness: number,
  damping: number,
  mass = 1,
): SpringState {
  const force = -stiffness * (state.value - target);
  const dampForce = -damping * state.velocity;
  const acceleration = (force + dampForce) / mass;
  const velocity = state.velocity + acceleration * dt;
  const value = state.value + velocity * dt;
  return { value, velocity };
}

export function springSettled(
  state: SpringState,
  target: number,
  epsilon = 0.2,
): boolean {
  return (
    Math.abs(state.value - target) < epsilon &&
    Math.abs(state.velocity) < epsilon
  );
}
