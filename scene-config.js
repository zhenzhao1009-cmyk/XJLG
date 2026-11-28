// Versioned resource mapping. Publish these exact files to CDN before HTML switch.
export const SCENE_RELEASE = "20261015-r37-combat";
export const SCENE_ASSETS = Object.freeze({
 combatAnimations: './assets/cdn/20261015-r37-combat/combat-clips.json',
 woodenBridgeRaw: './assets/cdn/20261015-r36e-wooden-bridge/wooden-bridge-core.glb',
 woodenBridgePBR: './assets/cdn/20261015-r36e-wooden-bridge/wooden-bridge-pbr.glb',
 woodenBridgeContract: './assets/wooden-bridge-contract.json?v=20261015-r36e-wooden-bridge',
 exteriorGround: './assets/exterior-ground.json?v=20261015-r34-city-ground',
 lakesideWalkwayRaw: './assets/cdn/20261015-r32-lakeside-walkway/lakeside-walkway-core.glb',
 lakesideWalkwayPBR: './assets/cdn/20261015-r32-lakeside-walkway/lakeside-brick-pbr.glb',
 lakesideWalkwayContract: './assets/lakeside-walkway-contract.json?v=20261015-r32-lakeside-walkway',
 cityHorizon: './assets/cdn/city-horizon-v1/city-horizon.webp',
 perimeterFence: './assets/cdn/20261015-r33-tall-perimeter/campus-tall-perimeter.glb',
 perimeterContract: './assets/perimeter-contract.json?v=20261015-r33-tall-perimeter',
 perimeterNavigation: './assets/perimeter-navigation.json?v=20261015-r33-tall-perimeter',
 nationalFlagBase: './assets/cdn/20261015-r30b-flag-direction/national-flagpole.glb',
 nationalFlagContract: './assets/national-flag-contract.json?v=20261015-r30b-flag-direction',
 // Grounded fences follow four independent source parcels; all three cross paths stay open.
 lotusFence: './assets/cdn/20261015-r29-parcel-fences/lotus-parcel-fences.glb',
 lotusEnclosureNavigation: './assets/lotus-enclosure-navigation.json?v=20261015-r28-path-recovery',
 lotusEnclosureContract: './assets/lotus-enclosure-contract.json?v=20261015-r29-parcel-fences',
 fullViewGrass: "./assets/cdn/20261015-r25-fullviewgrass/grass-fullview-proxy-tiles.glb",
 volumeGrass: "./assets/cdn/20261015-r24-volumegrass/curved-grass-cover-lods-edgepad.glb",
 mapleTrees: './assets/cdn/20261015-r23-mapletrees/maple-author-lods-edgepad.glb',
 localShrubs: './assets/cdn/20261015-g39-r22-localshrubs/local-shrubs.glb',
 shrubCollision: './assets/shrub-navigation.json?v=20261015-g39-r22-localshrubs',
 nearGrass: './assets/cdn/20261015-g38-r21-neargrass/bermuda-green4-edgepad.glb',
 groundcoverPrototypes: './assets/cdn/20261015-g33-leaf-assets-v1/groundcover-prototypes.glb',
 groundcoverPlacements: './assets/cdn/20261015-g33-leaf-assets-v1/groundcover-placements.json',
 sportsFences: './assets/cdn/20261015-g37-r17-courts-rotation/sports-courts.glb',
 sportsFenceCollision: './assets/west-sports-navigation.json?v=20261015-g37-r17-courts-rotation',
 core: './assets/cdn/20261015-g38-r20-fullshore/campus-core.glb',
 goalsCollision: './assets/goals-collision.json?v=20261015-g36-r16-stadium',
 goals: './assets/cdn/20261015-g36-r16-stadium/stadium.glb',
 landscape: './assets/cdn/20261015-g38-r20-fullshore/landscape-textures.glb',
 flowers: './assets/cdn/20261015-g24-r8-scene/flower-details.glb',
 sky: './assets/cdn/20261015-g24-r8-scene/sky.jpg',
 avatar: './assets/cdn/20261015-rocketbox-adult09-v1/rocketbox-adult09.glb'
});
export const CORE_DECODED_BYTES = 34892088;
export const GOAL_GEOMETRY_SHA256 = "747fc8359f8e56f195673683f058b1faa9e60712ebfb25887d0f958c9c77d858";

export const SPORTS_FENCE_GEOMETRY_SHA256 = "ee2bd250ec95e1d74c8efa7bbed0dc5b7f504808a8d4b4103bc2cd924044c32c";

export const LOTUS_FENCE_GEOMETRY_SHA256 = "c6cebda0675fcea73683ee9626bd3b15a9c07b419c1eae843878c67f5853c1cb";

export const PERIMETER_GEOMETRY_SHA256 = "2397e931af23fdd0bce1cb56e92b68fb510ba388664c43af30b324ebce09e690";
export const PERIMETER_NAVIGATION_SHA256 = "737aedffcb55842132e756effd2ea7092c9d241ccb5ba04ea56474a5f871e19e";
