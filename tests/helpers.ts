import { boxFromPose, type Box, type Ray } from '@/lib/geometry';
import type { PlankOrientation, PlankPose, Tilt, Vec3 } from '@/lib/kaplaConstants';
import { makeRig, placedPosition, type Placement, type Rig, type SnapSettings } from '@/lib/snapping';

export function pose(position: Vec3, orientation: PlankOrientation = 'flat', rotationY = 0, tilt: Tilt = [0, 0]): PlankPose {
  return { position, orientation, rotationY, tilt };
}

export function box(position: Vec3, orientation: PlankOrientation = 'flat', rotationY = 0, tilt: Tilt = [0, 0]): Box {
  return boxFromPose(pose(position, orientation, rotationY, tilt));
}

export function held(orientation: PlankOrientation = 'flat', rotationY = 0, tilt: Tilt = [0, 0]): Rig {
  return makeRig([pose([0, 0, 0], orientation, rotationY, tilt)]);
}

export const SNAP: SnapSettings = { grid: 1, magnet: true, free: false };

/** Strahl aus typischer Kamerarichtung auf einen Zielpunkt. */
export function rayTo(target: Vec3, dir: Vec3 = [-0.5, -0.62, -0.6]): Ray {
  const len = Math.hypot(...dir);
  const d: Vec3 = [dir[0] / len, dir[1] / len, dir[2] / len];
  return { origin: [target[0] - d[0] * 80, target[1] - d[1] * 80, target[2] - d[2] * 80], dir: d };
}

export function landed(rig: Rig, placement: Placement): Vec3 {
  return placedPosition(rig.boxes[0]!, placement.offset);
}
