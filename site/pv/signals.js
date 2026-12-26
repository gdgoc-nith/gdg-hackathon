// State shared between the page and the 3D modules (mascot.js, trophy.js). It is
// a file of its own because tools/build.sh bundles the page but keeps those
// modules separate, and both sides must get the same objects.
//
// Written by sections.js, read by the runner and the trophy.
export const signals = { railV: 0, voidP: 0, voidRaw: 0, awardsP: 0, questP: 0, shake: 0, runnerIn: false, endReady: false, portalHanded: false };

// About's scroll entrance (about.js). The runner adds these offsets to its usual
// section position: x and y are relative to its standing height, z is in world units.
export const REST = { x: 0, y: 0, z: 0, yaw: 0, roll: 0, scale: 1, wave: 0 };
export const aboutEntrance = { ...REST };
