'use client';

import { plotRadius, type PlotSize, type WorldId } from '@/lib/worlds';
import { ForestWorld } from './worlds/ForestWorld';
import { IslandWorld } from './worlds/IslandWorld';
import { OpenView, WorldClock } from './worlds/parts';
import { ReefWorld } from './worlds/ReefWorld';

const WORLD = { wald: ForestWorld, inseln: IslandWorld, riff: ReefWorld };

/** Die gewählte Welt rund um den Bauplatz. Im dunklen Studio ist dort Nacht. */
export function BuildWorld({ world, size, night }: { world: WorldId; size: PlotSize; night: boolean }) {
  const World = WORLD[world];
  return (
    <group>
      <WorldClock />
      <OpenView radius={plotRadius(size)} />
      <World size={size} night={night} />
    </group>
  );
}
