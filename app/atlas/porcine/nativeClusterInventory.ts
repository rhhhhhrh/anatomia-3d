import {nativeSolids} from "./nativeInventory";

// Audited disjoint, outward-facing closed shells only. Numbers are
// component count, original vertices, triangles and position/index revision.
export const nativeClusters:ReadonlyMap<string,readonly [number,number,number,number]>=new Map([
 ["bird-liver",[2,1292,2576,1153136940]],
 ["frog-kidneys",[2,6302,12596,4170817407]],
 ["bird-lungs",[2,4564,9120,1723724173]],
 ["worm-septa",[5,1350,2680,2678022849]],
 ["frog-eye",[2,4484,8960,4103764041]],
 ["frog-tympanum",[2,4484,8960,2648671537]],
 ["frog-nares",[2,524,1040,1275894887]],
 ["frog-forelimbs",[2,3868,7728,4142537540]],
 ["frog-ureters",[2,864,1720,68159793]],
 ["bird-leg",[2,854,1700,775048347]],
 ["locust-eyes",[2,8964,17920,1996310749]],
 ["locust-coxa",[2,424,840,3354549135]],
 ["locust-trochanter",[2,284,560,1989889575]],
 ["locust-tibia",[2,1796,3584,3091871901]],
 ["locust-forewing",[2,10556,21104,2803967977]],
 ["locust-hindwing",[2,13580,27152,663844173]],
 ["locust-ocelli",[3,567,1122,4128868749]],
 ["fish-barbels",[4,746,1476,872004279]],
 ["locust-spring",[4,584,1152,1622238097]],
 ["fish-gills",[8,2176,4320,969733185]],
 ["bird-claws",[8,576,1120,2388605783]],
 ["locust-airsacs",[8,4272,8512,1313113529]],
 ["worm-branches",[10,1140,2240,2344124172]],
 ["worm-ganglia",[21,2226,4368,1715671075]],
 ["fish-ribs",[40,3408,6656,611554073]],
]);

// Closed components with physical overlaps require a union on each plane.
// Keep them separate from the disjoint-shell path, even on a glancing cut.
export const nativeLayers:ReadonlyMap<string,readonly [number,number,number,number]>=new Map([
 ["fish-wall",[409,27438,53240,2170454461]]
]);
export const nativeIndividuals:ReadonlySet<string>=new Set([
 ...nativeSolids,...nativeClusters.keys(),...nativeLayers.keys()
]);
