import type { PuppetKind } from '../core/poses';
import { bird } from './bird';
import { dog } from './dog';
import { fox } from './fox';
import { rabbit } from './rabbit';
import { swan } from './swan';
import type { Puppet } from './types';

export const PUPPET_DRAWINGS: Readonly<Record<PuppetKind, Puppet>> = { rabbit, fox, dog, swan, bird };

/** Names for the stage and the screen reader. */
export const PUPPET_NAMES: Readonly<Record<PuppetKind | 'hand', string>> = {
  rabbit: 'Rabbit',
  fox: 'Fox',
  dog: 'Dog',
  swan: 'Swan',
  bird: 'Bird',
  hand: 'Hand',
};
