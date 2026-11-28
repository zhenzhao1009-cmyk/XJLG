/** r25 adds far coverage; frozen r24 near/source/sampler/motion stay unchanged. */
import * as THREE from './vendor/three.module.js?v=20261015-g22-r4';
import {VolumeGrassOverlay} from './volume-grass-layer.js?v=20261015-r26-grassblend';
import {readGroundcoverBytes} from './near-groundcover.js?v=20261015-g38-r21-neargrass';
import {installLandscapeLighting} from './scene-details.js?v=20261015-g24-r8e-flora';
import {withFullViewGrassOverlay} from './fullview-grass-overlay.js?v=20261015-r26-grassblend';
export const FullViewGrassOverlay=withFullViewGrassOverlay(VolumeGrassOverlay,{THREE,readGroundcoverBytes,installLandscapeLighting});
export {FULLVIEW_GRASS_OPTIONS} from './fullview-grass-core.js?v=20261015-r26-grassblend';
export {FULLVIEW_GRASS_RESOURCE,FULLVIEW_GRASS_PROXY_CONTRACT} from './fullview-grass-source.js?v=20261015-r26-grassblend';
export {VOLUME_GRASS_RESOURCE,VOLUME_GRASS_OPTIONS,VOLUME_GRASS_FAMILIES} from './volume-grass-layer.js?v=20261015-r26-grassblend';
