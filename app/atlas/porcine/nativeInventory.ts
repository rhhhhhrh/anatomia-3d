// Whole, single-shell parts in their assembly frame. Explicit membership
// prevents newly added meshes or a different lobe of a model from opting in.
// Some shells have through-holes. The sectioner's nested rings preserve them.
export const nativeSolids:ReadonlySet<string>=new Set([
 "fish-operculum","fish-cord","fish-bladder","fish-duct","fish-esophagus",
 "frog-wall","frog-mouth","frog-atrium-r","frog-atrium-l","frog-ventricle","frog-gallbladder",
 "frog-esophagus","frog-stomach","frog-spleen","frog-rectum","frog-cloaca",
 "bird-frame","bird-trachea","bird-syrinx","bird-proventriculus","bird-duodenum",
 "bird-pancreas","bird-rectum","bird-radius",
 "locust-foregut","locust-crop","locust-proventriculus","locust-midgut",
 "locust-hindgut","locust-rectum","locust-dorsal",
 "worm-wall","worm-buccal","worm-pharynx","worm-esophagus","worm-crop","worm-gizzard",
 "worm-intestine","worm-dorsal","worm-ventral","worm-prostomium","worm-mouth","worm-first",
 "worm-anterior","worm-clitellum","worm-trunk","worm-anus","worm-epidermis","worm-circular",
 "worm-longitudinal","worm-coelom","worm-gut-wall","worm-typhlosole","worm-dorsal-section",
 "worm-ventral-section",
 "scaphoid-r","lunate-r","triquetral-r","pisiform-r","trapezium-r","trapezoid-r","capitate-r","hamate-r",
 "metacarpal-r1","finger-r1-distal",
 "metacarpal-r2","finger-r2-proximal","finger-r2-middle","finger-r2-distal",
 "metacarpal-r3","finger-r3-proximal","finger-r3-middle","finger-r3-distal",
 "metacarpal-r4","finger-r4-proximal","finger-r4-middle","finger-r4-distal",
 "metacarpal-r5","finger-r5-proximal","finger-r5-middle",
 "scaphoid-l","lunate-l","triquetral-l","pisiform-l","trapezium-l","trapezoid-l","capitate-l","hamate-l",
 "metacarpal-l1","finger-l1-proximal",
 "metacarpal-l2","finger-l2-proximal","finger-l2-middle","finger-l2-distal",
 "metacarpal-l3","finger-l3-proximal","finger-l3-middle","finger-l3-distal",
 "metacarpal-l4","finger-l4-proximal","finger-l4-middle","finger-l4-distal",
 "metacarpal-l5","finger-l5-proximal","finger-l5-middle","finger-l5-distal"
]);
