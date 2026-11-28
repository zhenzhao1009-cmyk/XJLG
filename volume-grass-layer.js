/** r24 grass adapter, retaining the complete r23b all-tree/shrub chain. */
import * as THREE from './vendor/three.module.js?v=20261015-g22-r4';
import {MapleTreeOverlay} from './maple-trees.js?v=20261015-r23b-alltrees';
import {readGroundcoverBytes} from './near-groundcover.js?v=20261015-g38-r21-neargrass';
import {installLandscapeLighting} from './scene-details.js?v=20261015-g24-r8e-flora';
import {withVolumeGrassOverlay} from './volume-grass-overlay.js?v=20261015-r26-grassblend';
export const VolumeGrassOverlay=withVolumeGrassOverlay(MapleTreeOverlay,{THREE,readGroundcoverBytes,installLandscapeLighting});
// The approved full-18-leaf source/family constants are supplied separately.
// Do not import the rejected 18/6/3-leaf source contract.

export {VOLUME_GRASS_OPTIONS} from './volume-grass-lod.js?v=20261015-r26-grassblend';
export {VOLUME_GRASS_RESOURCE,VOLUME_GRASS_FAMILIES} from './volume-grass-source.js?v=20261015-r24-volumegrass';
