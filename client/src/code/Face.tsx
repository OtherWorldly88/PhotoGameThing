import type { Avatar } from '../../../shared/types.ts';
import { art } from '../ui.tsx';

/** Where each character's head is in its picture, measured from the art: left (share of width), top (share of height), size (share of width). */
const HEAD: Record<Avatar, [number, number, number]> = {
  fox: [0.242, 0.254, 0.56],
  cat: [0.252, 0.283, 0.537],
  witch: [0.217, 0.12, 0.556],
  traveller: [0.186, 0.17, 0.627],
  bear: [0.208, 0.209, 0.595],
  ghost: [0.198, 0.157, 0.637],
  moss: [0.229, 0.264, 0.552],
  owl: [0.212, 0.267, 0.55],
  frog: [0.226, 0.334, 0.497],
  raccoon: [0.253, 0.209, 0.598],
  bunny: [0.2, 0.19, 0.613],
  punk: [0.193, 0.19, 0.613],
  sloth: [0.205, 0.254, 0.56],
  tux: [0.218, 0.149, 0.537],
  dragon: [0.223, 0.277, 0.542],
  mushroom: [0.269, 0.38, 0.463],
  beanie: [0.233, 0.136, 0.546],
  sheep: [0.223, 0.296, 0.527],
  monkey: [0.268, 0.123, 0.554],
  dapper_monkey: [0.237, 0.069, 0.59],
  gorilla: [0.214, 0.053, 0.6],
  boss_gorilla: [0.18, 0.036, 0.61],
  diva_cat: [0.19, 0.091, 0.575],
  party_cat: [0.144, 0.024, 0.619],
  gent_raccoon: [0.178, 0.091, 0.575],
  cozy_bunny: [0.214, 0.091, 0.575],
  pig: [0.222, 0.142, 0.544],
  glam_cat: [0.213, 0.065, 0.592],
  glam_bunny: [0.186, 0.03, 0.615],
  glam_fox: [0.227, 0.069, 0.59],
  glam_witch: [0.19, 0.024, 0.619],
  glam_owl: [0.213, 0.107, 0.565],
  glam_raccoon: [0.193, 0.139, 0.544],
  glam_pig: [0.247, 0.126, 0.552],
  leather_fox: [0.229, 0.088, 0.579],
  harness_gorilla: [0.178, 0.004, 0.631],
  leather_raccoon: [0.168, 0.091, 0.577],
  leather_pig: [0.234, 0.133, 0.55],
  suit_man: [0.178, 0.017, 0.623],
  masked_wolf: [0.196, 0.084, 0.581],
  masked_pig: [0.23, 0.113, 0.563],
  fedora_gorilla: [0.209, 0.056, 0.598],
  denim_cat: [0.241, 0.264, 0.552],
  pink_pig: [0.224, 0.264, 0.552],
  sunny_bunny: [0.203, 0.069, 0.59],
  latex_wolf: [0.182, 0.145, 0.54],
  cozy_otter: [0.2, 0.15, 0.5],
  sailor_otter: [0.18, 0.15, 0.5],
  glam_otter: [0.26, 0.03, 0.42],
  tux_otter: [0.36, 0.05, 0.4],
  kangaroo: [0.28, 0.11, 0.5],
  autumn_witch: [0.22, 0.22, 0.5],
  moon_witch: [0.2, 0.25, 0.5],
  swamp_witch: [0.23, 0.2, 0.5],
  holiday_goblin: [0.21, 0.145, 0.56],
};
const HEIGHT = 4 / 3; // every character picture is 3 wide by 4 high

/** A player's avatar as a small round portrait, to sit next to their name. */
export function Face({ avatar, size = 24 }: { avatar: Avatar; size?: number }) {
  const [left, top, side] = HEAD[avatar];
  return (
    <span className="cc-face" style={{ width: size, height: size }}>
      <img
        src={art(`char_${avatar}`)}
        alt=""
        draggable={false}
        style={{ width: `${100 / side}%`, left: `${(-100 * left) / side}%`, top: `${(-100 * top * HEIGHT) / side}%` }}
      />
    </span>
  );
}
