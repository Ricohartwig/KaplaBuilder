'use client';

import { plotRadius, type PlotSize, type WorldId } from '@/lib/worlds';
import { CastleWorld } from './worlds/CastleWorld';
import { ForestWorld } from './worlds/ForestWorld';
import { IslandWorld } from './worlds/IslandWorld';
import { OpenView, WorldClock } from './worlds/parts';
import { PlayroomWorld } from './worlds/PlayroomWorld';
import { ReefWorld } from './worlds/ReefWorld';
import { SpaceWorld } from './worlds/SpaceWorld';
import { WinterWorld } from './worlds/WinterWorld';

const WORLD = { wald: ForestWorld, inseln: IslandWorld, riff: ReefWorld, burg: CastleWorld, winter: WinterWorld, weltraum: SpaceWorld, zimmer: PlayroomWorld };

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
