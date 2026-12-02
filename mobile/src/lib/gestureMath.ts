/* The two small sums behind a drag that feels right. Both are worklets: they run on the UI thread while a finger is down. */

/** Where a finger would come to rest if it kept slowing down (Apple's decay form), in points, from a velocity in points per second. A quick short flick projects far; a slow long drag does not. */
export function project(velocity: number, decelerationRate = 0.998): number {
  'worklet';
  return ((velocity / 1000) * decelerationRate) / (1 - decelerationRate);
}

/** The further past an edge, the less the element follows the finger, so a boundary resists instead of stopping dead. */
export function rubberband(overshoot: number, dimension: number, constant = 0.55): number {
  'worklet';
  return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
}
