'use client';

import { Html } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import type { Group } from 'three';
import { boundsOf, cachedBox } from '@/lib/geometry';
import type { KaplaPlank } from '@/lib/kaplaConstants';
import type { BatchStyle } from '@/lib/three/PlankBatch';
import { PEER_COLORS, type Hand, type Peer, type Walk } from '@/lib/together/room';
import { useTogether } from '@/store/together';
import { useKaplaStore } from '@/store/useKaplaStore';
import { PlankInstances } from './PlankMesh';

/** Je Farbe ein fester Stil, denn ein neuer baut Material und Puffer neu auf. */
const STYLES = PEER_COLORS.map((color): BatchStyle => ({ surface: 'wood', opacity: 0.72, solid: true, glow: 0.1, edges: { color, width: 2.6 } }));
/** Kurz genug, um nicht nachzuhinken, lang genug, um die Lücken zwischen zwei Meldungen zu glätten */
const TAU = 0.09;

function NameTag({ name, color }: { name: string; color: string }) {
  return (
    <span className="block rounded-full px-2 py-0.5 text-[11px] font-bold whitespace-nowrap text-white shadow-md" style={{ backgroundColor: color }}>
      {name}
    </span>
  );
}

function PeerHand({ hand, name, color }: { hand: Hand; name: string; color: number }) {
  const invalidate = useThree((s) => s.invalidate);
  const group = useRef<Group>(null);
  const shown = useRef<[number, number, number] | null>(null);
  const lead = hand.poses[0]!.position;
  // Die Steine liegen um den ersten herum. So gleitet die Gruppe als Ganzes.
  const planks = useMemo(
    () =>
      hand.poses.map(
        (pose, i): KaplaPlank => ({ ...pose, position: [pose.position[0] - lead[0], pose.position[1] - lead[1], pose.position[2] - lead[2]], id: `hand-${name}-${i}`, color: hand.color, step: 1, layer: 1 }),
      ),
    [hand, lead, name],
  );
  const top = useMemo(() => (boundsOf(planks.map(cachedBox))?.max[1] ?? 0) + 2.2, [planks]);
  useFrame((_, dt) => {
    const at = (shown.current ??= [...lead]);
    const k = 1 - Math.exp(-Math.min(dt, 0.1) / TAU);
    let rest = 0;
    for (let i = 0; i < 3; i++) {
      const gap = lead[i]! - at[i]!;
      at[i]! += gap * k;
      rest += Math.abs(gap);
    }
    group.current?.position.set(...at);
    if (rest > 0.01) invalidate();
  });
  return (
    <group ref={group} position={lead}>
      <PlankInstances planks={planks} style={STYLES[color]!} helper />
      <Html position={[0, top, 0]} center zIndexRange={[15, 0]} style={{ pointerEvents: 'none' }}>
        <NameTag name={name} color={PEER_COLORS[color]!} />
      </Html>
    </group>
  );
}

/** Läuft ein Mitbauer durch die Welt, erscheint er als kleine Holzfigur. */
function PeerFigure({ walk, name, color }: { walk: Walk; name: string; color: number }) {
  const invalidate = useThree((s) => s.invalidate);
  const group = useRef<Group>(null);
  const body = useRef<Group>(null);
  const shown = useRef<Walk | null>(null);
  const stride = useRef(0);
  useFrame((_, dt) => {
    const at = (shown.current ??= [...walk]);
    const k = 1 - Math.exp(-Math.min(dt, 0.1) / 0.12);
    const [dx, dy, dz] = [walk[0] - at[0], walk[1] - at[1], walk[2] - at[2]];
    const turn = Math.atan2(Math.sin(walk[3] - at[3]), Math.cos(walk[3] - at[3]));
    at[0] += dx * k;
    at[1] += dy * k;
    at[2] += dz * k;
    at[3] += turn * k;
    const moved = Math.hypot(dx, dz) * k;
    stride.current += moved * 0.5;
    group.current?.position.set(at[0], at[1], at[2]);
    if (group.current) group.current.rotation.y = at[3];
    if (body.current) {
      body.current.position.y = moved > 0.005 ? Math.abs(Math.sin(stride.current)) * 0.5 : 0;
      body.current.rotation.z = moved > 0.005 ? Math.sin(stride.current) * 0.09 : 0;
    }
    if (moved > 0.002 || Math.abs(turn) > 0.01) invalidate();
  });
  const paint = PEER_COLORS[color]!;
  return (
    <group ref={group} position={[walk[0], walk[1], walk[2]]}>
      <group ref={body}>
        <mesh position-y={4.4} castShadow>
          <cylinderGeometry args={[1.5, 2.1, 8.8, 20]} />
          <meshStandardMaterial color={paint} roughness={0.55} />
        </mesh>
        <mesh position-y={11.4} castShadow>
          <sphereGeometry args={[2.7, 24, 18]} />
          <meshStandardMaterial color="#e3c396" roughness={0.6} />
        </mesh>
        {[-0.9, 0.9].map((x) => (
          <mesh key={x} position={[x, 11.8, -2.5]}>
            <sphereGeometry args={[0.36, 10, 8]} />
            <meshStandardMaterial color="#2b1b10" />
          </mesh>
        ))}
      </group>
      <Html position={[0, 17, 0]} center zIndexRange={[15, 0]} style={{ pointerEvents: 'none' }}>
        <NameTag name={name} color={paint} />
      </Html>
    </group>
  );
}

/** Alle, die gerade mitbauen: ihr Stein in der Hand oder sie selbst als Figur. */
export function Peers() {
  const peers = useTogether((s) => s.peers);
  const picture = useKaplaStore((s) => s.imageOpen);
  if (picture) return null;
  return (
    <>
      {peers.map((peer: Peer) => {
        if (peer.lobby) return null;
        if (peer.walk) return <PeerFigure key={peer.id} walk={peer.walk} name={peer.name} color={peer.color} />;
        return peer.hand && <PeerHand key={`${peer.id}-${peer.hand.poses.length}`} hand={peer.hand} name={peer.name} color={peer.color} />;
      })}
    </>
  );
}
