import type { SpellId, WeaponId } from '../config/arsenal'
import { direction } from '../core/geometry'
import { PALETTE } from './palette'
import { bakeSprite, drawPixelDiamond, drawPixelLine, drawPixelSpark, stampSprite, tintSprite } from './pixel-art'
import type { BakedSprite } from './pixel-art'

const playerPalette: Record<string, string> = {
  o: '#0c0814', // crisp outline
  h: '#251c36', // hat dark
  H: '#3d2f57', // hat mid
  l: '#69538c', // hat highlight
  b: '#b99bd6', // hat band / silver trim
  g: '#e6d3f7', // bright silver clasp / pin
  s: '#ebe1f2', // pale skin / hair
  S: '#bfaecd', // hair shadow
  e: '#c8f0ff', // bright eyes
  c: '#1d182b', // cloak dark
  C: '#33294a', // cloak mid
  v: '#514170', // cloak light
  r: '#8c3b5e', // inner lining / crimson accent
  p: '#ff5c82', // potion liquid
  P: '#ffd6e2', // potion glint
  f: '#120e1c', // boots
}

const playerIdle0 = [
  '.........oo.........',
  '........oHlo........',
  '.......oHHlo........',
  '......oHHhHo........',
  '.....oHHhhhHo.......',
  '....oHbbgbbHho......',
  '..ooolHHHHHHhloo....',
  '.olHHHHHHHHHHhhoo...',
  '..ooohhhhhhhhooo....',
  '....oSssessssSo.....',
  '....oSssessssSo.....',
  '.....oSsssssSo......',
  '....oocvbgbvcCo.....',
  '...oCvCCrCrCCCvo....',
  '...oCvCCrCrCCCco....',
  '..oCvCCCrrrCCCCco...',
  '..oCccCCrCrCCccco...',
  '..oCccCCCCCCCccco...',
  '..oocCCCCCCCCccoo...',
  '...ocCCcCCcCCcco....',
  '...oocccCCcccoo.....',
  '.....offoooffo......',
  '.....oo....oo.......',
]

const playerIdle1 = [
  '....................',
  '.........oo.........',
  '........oHlo........',
  '.......oHHlo........',
  '......oHHhHo........',
  '.....oHHhhhHo.......',
  '....oHbbgbbHho......',
  '..ooolHHHHHHhloo....',
  '.olHHHHHHHHHHhhoo...',
  '..ooohhhhhhhhooo....',
  '....oSssessssSo.....',
  '....oSssessssSo.....',
  '.....oSsssssSo......',
  '....oocvbgbvcCo.....',
  '...oCvCCrCrCCCvo....',
  '..oCvCCCrrrCCCCco...',
  '..oCccCCrCrCCccco...',
  '..oCccCCCCCCCccco...',
  '..oocCCCCCCCCccoo...',
  '...ocCCcCCcCCcco....',
  '...oocccCCcccoo.....',
  '.....offoooffo......',
  '.....oo....oo.......',
]

const playerWalk0 = [
  '........oo..........',
  '.......oHlo.........',
  '......oHHlo.........',
  '.....oHHhHo.........',
  '....oHHhhhHo........',
  '...oHbbgbbHho.......',
  '.ooolHHHHHHhloo.....',
  'olHHHHHHHHHHhhoo....',
  '.ooohhhhhhhhooo.....',
  '....oSssessssSo.....',
  '....oSssessssSo.....',
  '.....oSsssssSo......',
  '....oocvbgbvcCo.....',
  '...oCvCCrCrCCCvo....',
  '..oCvCCCrrrCCCCco...',
  '..oCccCCrCrCCccco...',
  '.oCcccCCCCCCCccco...',
  '.oocccCCCCCCcccoo...',
  '..oocCCcCCcCCco.....',
  '....offo..ooffo.....',
  '...ooffo....oo......',
  '....ooo.............',
  '....................',
]

const playerWalk1 = [
  '..........oo........',
  '.........oHlo.......',
  '........oHHlo.......',
  '.......oHHhHo.......',
  '......oHHhhhHo......',
  '.....oHbbgbbHho.....',
  '...ooolHHHHHHhloo...',
  '..olHHHHHHHHHHhhoo..',
  '...ooohhhhhhhhooo...',
  '....oSssessssSo.....',
  '....oSssessssSo.....',
  '.....oSsssssSo......',
  '....oocvbgbvcCo.....',
  '...oCvCCrCrCCCvo....',
  '..oCvCCCrrrCCCCco...',
  '..oCccCCrCrCCccco...',
  '..oCccCCCCCCCccco...',
  '...oocCCCCCCcccoo...',
  '....oocCCcCCcco.....',
  '.....offo.offo......',
  '......oo..ooffo.....',
  '...........ooo......',
  '....................',
]

const playerAttack = [
  '....................',
  '..........oo........',
  '.........oHlo.......',
  '........oHHlo.......',
  '.......oHHhHo.......',
  '......oHHhhhHo......',
  '.....oHbbgbbHho.....',
  '...ooolHHHHHHhloo...',
  '..olHHHHHHHHHHhhoo..',
  '...ooohhhhhhhhooo...',
  '.....oSssessssSo....',
  '.....oSssessssSo....',
  '....oocvbgbvcCvo....',
  '...oCvCCrCrCCCvvo...',
  '..oCvCCCrrrCCCCcvo..',
  '.oCccCCCrrCCCCccco..',
  '.oocccCCCCCCCcccoo..',
  '..oocCCcCCcCCccoo...',
  '....oocCCCCccoo.....',
  '....offo...offo.....',
  '...ooffo....offo....',
  '....ooo......oo.....',
  '....................',
]

const playerDodge = [
  '....................',
  '....................',
  '....................',
  '....................',
  '.........oo.........',
  '.......ooHlo........',
  '.....ooHHHlo........',
  '....oHHbbgbHho......',
  '..ooolHHHHHHhloo....',
  '.ooohhhhhhhhhooo....',
  '....oSssessssSo.....',
  '...oocvbgbvcCCvo....',
  '..oCvCCrrCCCCCcvo...',
  '.oCcccCCCCCCCCccvo..',
  'oCccccCCCCCCCCcccoo.',
  'oocccccCCCCCCcccoo..',
  '..ooocccCCCCccoo....',
  '....offoo..ooffo....',
  '.....oo......oo.....',
  '....................',
  '....................',
  '....................',
  '....................',
]

const playerParry = [
  '....................',
  '.........oo.........',
  '........oHlo........',
  '.......oHHlo........',
  '......oHHhHo........',
  '.....oHHhhhHo.......',
  '....oHbbgbbHho......',
  '..ooolHHHHHHhloo....',
  '.olHHHHHHHHHHhhoo...',
  '..ooohhhhhhhhooo....',
  '....oSssessssSo.....',
  '....oSssessssSo.....',
  '...oocvvbgbvvCco....',
  '..oCvCCCrrrCCCvCo...',
  '..oCvCCrCrCrCCvCo...',
  '..oCccCCrrrCCccCo...',
  '..oCccCCCCCCCccCo...',
  '..oocCCCCCCCCCcoo...',
  '...oocCCcCcCCcoo....',
  '....offo...offo.....',
  '....offo...offo.....',
  '.....oo.....oo......',
  '....................',
]

const playerPotion = [
  '.........oo.........',
  '........oHlo........',
  '.......oHHlo........',
  '......oHHhHo........',
  '.....oHHhhhHo.......',
  '....oHbbgbbHho......',
  '..ooolHHHHHHhloo....',
  '.olHHHHHHHHHHhhoo...',
  '..ooohhhhhhhhooo....',
  '....oSssessssSo.oo..',
  '....oSssessssSooPpo.',
  '.....oSsssssSoopppo.',
  '....oocvbgbvcCopppo.',
  '...oCvCCrCrCCCvooo..',
  '...oCvCCrCrCCCco....',
  '..oCvCCCrrrCCCCco...',
  '..oCccCCrCrCCccco...',
  '..oCccCCCCCCCccco...',
  '..oocCCCCCCCCccoo...',
  '...ocCCcCCcCCcco....',
  '...oocccCCcccoo.....',
  '.....offoooffo......',
  '.....oo....oo.......',
]

const playerDowned = [
  '....................',
  '....................',
  '....................',
  '....................',
  '....................',
  '....................',
  '....................',
  '....................',
  '....................',
  '....................',
  '....................',
  '....................',
  '....................',
  '......oooo..........',
  '....ooHHHloo........',
  '...oHHbbgbHho.oooo..',
  '..ooolHHHHHHhoCCCCo.',
  '..oCccchhhhoCCrCCCco',
  '.oCccccCCcCCrrCCCCco',
  '.oocccccCCCCCCCCccoo',
  '..ooooocccccccccloo.',
  '......ooooooooooo...',
  '....................',
]

const bossP1Palette: Record<string, string> = {
  o: '#0a0712', // crisp outline
  k: '#1c142a', // darkest robe
  r: '#2e1f45', // mid robe plum
  R: '#4b336e', // light robe violet
  h: '#75539e', // rim highlight
  m: '#d7c2e8', // silver embroidery / pale mask
  M: '#f5ebff', // brightest mask/horn tip
  g: '#c8a46c', // antique gold filigree
  e: '#e2a3ff', // eyes (Phase 1)
  c: '#643a78', // inner cloak lining
  s: '#9e579b', // scar sash
  a: '#b58be6', // crown/halo glow
}

const bossP2Palette: Record<string, string> = {
  o: '#0c0512',
  k: '#1c0f24',
  r: '#34163c',
  R: '#5b2259',
  h: '#943c7a',
  m: '#f2cde0',
  M: '#fff0f7',
  g: '#e3986b',
  e: '#ff5286', // blazing crimson eyes
  c: '#7a1f4a',
  s: '#ff5c93', // blazing scar fissures
  a: '#ff70a8', // glowing cracked halo
}

const bossIdle0 = [
  '.........oo..........oo.........',
  '........oMo..........oMo........',
  '.......oMmo...oooo...omMo.......',
  '.......oMmo..oaMMao..omMo.......',
  '........oMmooaaooaaoomMo........',
  '.........oMmoo....oomMo.........',
  '........ooRhMmooooomMRoo........',
  '.......oRRhggmMMMMmgghRRo.......',
  '......oRrrRhmmMeeMmmmhrrRo......',
  '......oRrrRhmMeMMeMmhRrrRo......',
  '.......oRrrRmmMMMMmmRrrRo.......',
  '......ooRRrrRmmggmmRrrRRoo......',
  '.....oRhRrrrRRggggRRrrrRhRo.....',
  '....oRhRrrrrRccssccRrrrrRhRo....',
  '....oRrRrrrRRcsMMscRRrrrRrRo....',
  '...oRrRrrrrRccssssccRrrrrRrRo...',
  '...oRrRrrrRRcccsscccRRrrrRrRo...',
  '..oRrkrrrrRcccsssscccRrrrrkrRo..',
  '..oRrkrrrRRccgssssgccRRrrrkrRo..',
  '..oRkkrrrRcccssMMsssccRrrrkkRo..',
  '..oRkkrrrRcccsssssscccRrrrkkRo..',
  '..oRkkrrRRccggssssggccRRrrkkRo..',
  '..oRkkrrRccccssssssccccRrrkkRo..',
  '..okkkrrRcccsssssssscccRrrkkko..',
  '..okkkrrRcccssgMMgsscccRrrkkko..',
  '..okkkrrRcccsssssssscccRrrkkko..',
  '...okkrRRcccsssssssscccRRrkko...',
  '...okkrRcccccsssssscccccRrkko...',
  '...okkrRccccssssssssccccRrkko...',
  '...okkRRcccsssssssssscCcRRkko...',
  '....okkRcccsssccccssscCcRkko....',
  '....okkRccsscckrrkccsscCRkko....',
  '....oookkckkkkrRRrkkrkkckooo....',
  '......ooookkkrrrrrrkkkoooo......',
  '.........ooooookkoooooo.........',
  '................................',
]

const bossIdle1 = [
  '................................',
  '.........oo..........oo.........',
  '........oMo..........oMo........',
  '.......oMmo...oooo...omMo.......',
  '.......oMmo..oaMMao..omMo.......',
  '........oMmooaaooaaoomMo........',
  '.........oMmoo....oomMo.........',
  '........ooRhMmooooomMRoo........',
  '.......oRRhggmMMMMmgghRRo.......',
  '......oRrrRhmmMeeMmmmhrrRo......',
  '......oRrrRhmMeMMeMmhRrrRo......',
  '.......oRrrRmmMMMMmmRrrRo.......',
  '......ooRRrrRmmggmmRrrRRoo......',
  '.....oRhRrrrRRggggRRrrrRhRo.....',
  '....oRhRrrrrRccssccRrrrrRhRo....',
  '....oRrRrrrRRcsMMscRRrrrRrRo....',
  '...oRrRrrrrRccssssccRrrrrRrRo...',
  '..oRrRrrrrRRcccsscccRRrrrrRrRo..',
  '..oRrkrrrrRcccsssscccRrrrrkrRo..',
  '..oRrkrrrRRccgssssgccRRrrrkrRo..',
  '..oRkkrrrRcccssMMsssccRrrrkkRo..',
  '..oRkkrrrRcccsssssscccRrrrkkRo..',
  '..oRkkrrRRccggssssggccRRrrkkRo..',
  '..oRkkrrRccccssssssccccRrrkkRo..',
  '..okkkrrRcccsssssssscccRrrkkko..',
  '..okkkrrRcccssgMMgsscccRrrkkko..',
  '...okkrrRcccsssssssscccRrrkko...',
  '...okkrRRcccsssssssscccRRrkko...',
  '...okkrRcccccsssssscccccRrkko...',
  '...okkrRccccssssssssccccRrkko...',
  '....okRRcccsssssssssscCcRRko....',
  '....okkRcccsssccccssscCcRkko....',
  '....oookkckkkkrRRrkkrkkckooo....',
  '......ooookkkrrrrrrkkkoooo......',
  '.........ooooookkoooooo.........',
  '................................',
]

const bossWindup = [
  '........oo............oo........',
  '.......oMo....oooo....oMo.......',
  '......oMmo...oaMMao...omMo......',
  '.......oMmo.oaaooaao.omMo.......',
  '........oMmoo......oomMo........',
  '.......ooRhMmooooooomMRoo.......',
  '......oRRhggmMMMMMMmgghRRo......',
  '.....oRrrRhmmMeeeeMmmmhrrRo.....',
  '.....oRrrRhmMeMMMMMeMmhRrrRo....',
  '....ooRrrRmmMMMMMMMMmmRrrRoo....',
  '...oRhRRrrRRmmggggmmRRrrRRhRo...',
  '..oRhRrrrrRRRggggggRRRrrrrRhRo..',
  '.oRhRrrrrRRcccsssscccRRrrrrRhRo.',
  '.oRrRrrrRRccssMMMMssccRRrrrRrRo.',
  'oRrRrrrrRcccsssssssscccRrrrrRrRo',
  'oRrkrrrrRccgssssssssgccRrrrrkrRo',
  'oRkkrrrRRcccsssssssscccRRrrrkkRo',
  '.oRkkrrRcccssssMMsssscccRrrkkRo.',
  '..oRkkrrRccggssssssggccRrrkkRo..',
  '..oRkkrrRccccssssssccccRrrkkRo..',
  '..okkkrrRcccsssssssscccRrrkkko..',
  '..okkkrrRcccssgMMgsscccRrrkkko..',
  '...okkrrRcccsssssssscccRrrkko...',
  '...okkrRRcccsssssssscccRRrkko...',
  '...okkrRcccccsssssscccccRrkko...',
  '...okkrRccccssssssssccccRrkko...',
  '...okkRRcccsssssssssscCcRRkko...',
  '....okkRcccsssccccssscCcRkko....',
  '....okkRccsscckrrkccsscCRkko....',
  '....oookkckkkkrRRrkkrkkckooo....',
  '......ooookkkrrrrrrkkkoooo......',
  '.........ooooookkoooooo.........',
  '................................',
  '................................',
  '................................',
  '................................',
]

const bossImpact = [
  '................................',
  '..........oo..........oo........',
  '.........oMo..........oMo.......',
  '........oMmo...oooo...omMo......',
  '.........oMmo.oaMMao.omMo.......',
  '..........oMmooooooooomMo.......',
  '........ooRhMmooooooomMRoo......',
  '.......oRRhggmMMMMMMmgghRRo.....',
  '......oRrrRhmmMeeeeMmmmhrrRo....',
  '......oRrrRmmMMMMMMMMmmRrrRo....',
  '.....ooRRrrRRmmggggmmRRrrRRoo...',
  '....oRhRrrrrRRggggggRRrrrrRhRo..',
  '...oRhRrrrrRcccsssscccRrrrrRhRo.',
  '..oRrRrrrrRRccssMMssccRRrrrrRrRo',
  '.oRrRrrrrRRccssssssssccRRrrrrrRo',
  'oRrkrrrrRRccgssssssssgccRRrrrrRo',
  'oRkkrrrrRcccsssssssssscCRrrrkRo.',
  '.oRkkrrRRcccssssMMssssccRRrkkRo.',
  '..oRkkrrRccggssssssssggcRrrkko..',
  '...okkrrRccccsssssssscccRrrkko..',
  '...okkkrrRcccsssssssscccRrkko...',
  '...okkkrrRcccssgMMgsscccRrkko...',
  '....okkrrRcccsssssssscccRrkko...',
  '....okkrRRcccsssssssscccRRko....',
  '....okkrRcccccssssssccccRrko....',
  '....okkRRccccsssssssscccRRko....',
  '.....okkRcccsssssssssscCRko.....',
  '.....okkRcccssccccssscCRkko.....',
  '.....oookkckkkrRRrkkrkkkooo.....',
  '.......ooookkrrrrrrkkkooo.......',
  '..........ooooookkooooo.........',
  '................................',
  '................................',
  '................................',
  '................................',
  '................................',
]

const bossParried = [
  '................................',
  '................................',
  '......oo..........oo............',
  '.....oMo..........oMo...........',
  '.....oMmo...oooo..omMo..........',
  '......oMmo.oaMMaoomMo...........',
  '.......oMmoooooooMmo............',
  '......ooRhMmooooomMRoo..........',
  '.....oRRhggmMMMMmgghRRo.........',
  '....oRrrRhmmMeeMmmmhrrRo........',
  '.....oRrrRmmMMMMmmRrrRo.........',
  '.....ooRRrrRmmggmmRrrRRoo.......',
  '....oRhRrrrRRggggRRrrrRhRo......',
  '....oRrRrrrrRccssccRrrrrRhRo....',
  '...oRrRrrrRRccssssccRRrrrRrRo...',
  '...oRrkrrrrRcccsscccRrrrrRrRo...',
  '..oRkkrrrrRRccssssccRRrrrrkrRo..',
  '..oRkkrrrRcccssMMsssccRrrrkkRo..',
  '..oRkkrrrRcccsssssscccRrrrkkRo..',
  '...okkkrrRccggssssggccRrrrkkRo..',
  '...okkkrrRccccssssccccRrrrkkko..',
  '....okkrRRcccsssssscccRRrrkkko..',
  '....okkrRccccssssssccccRrrkko...',
  '....okkrRcccsssssssscccRrrkko...',
  '.....okkRRcccssssssscccRRrkko...',
  '.....okkRcccssccccsscccRrkko....',
  '.....oookkckkkrRRrkkrkkckooo....',
  '.......ooookkkrrrrrrkkkooo......',
  '..........ooooookkoooooo........',
  '................................',
  '................................',
  '................................',
  '................................',
  '................................',
  '................................',
  '................................',
]

// Kneeling / posture broken pose: unmistakably staggered & vulnerable!
const bossVulnerable = [
  '................................',
  '................................',
  '................................',
  '................................',
  '................................',
  '................................',
  '................................',
  '................................',
  '................................',
  '................................',
  '................................',
  '................................',
  '...........oo......oo...........',
  '..........oMo......oMo..........',
  '..........oMmooooooomMo.........',
  '.........ooRhggmmgghMRoo........',
  '........oRRhmmmMMmmmhRRo........',
  '.......oRrrRmmMggMmmRrrRo.......',
  '......ooRRrrRRmmmmRRrrRRoo......',
  '.....oRhRrrrrRRggRRrrrrRhRo.....',
  '....oRrRrrrrRccssccRrrrrRrRo....',
  '...oRrRrrrrRRccssccRRrrrrRrRo...',
  '..oRrkrrrrRRccssssccRRrrrrkrRo..',
  '..oRkkrrrRRccgssssgccRRrrrkkRo..',
  '.oRkkkrrrRcccssMMsssccRrrrkkkRo.',
  '.oRkkkrrRRcccsssssscccRRrrkkkRo.',
  '.okkkkrrRccggssssssggccRrrkkkko.',
  '.okkkkrrRccccssssssccccRrrkkkko.',
  '..okkkrrRcccsssssssscccRrrkkko..',
  '..oookkrRRcccsssssscccRRrkkooo..',
  '....oookkRccccssssccccRkkooo....',
  '......oookkkcckrrkcckkkooo......',
  '........ooookkrrrrkkoooo........',
  '...........oooooooooo...........',
  '................................',
  '................................',
]

const bossDowned = [
  '................................',
  '................................',
  '................................',
  '................................',
  '................................',
  '................................',
  '................................',
  '................................',
  '................................',
  '................................',
  '................................',
  '................................',
  '................................',
  '................................',
  '................................',
  '................................',
  '................................',
  '................................',
  '................................',
  '................................',
  '................................',
  '................................',
  '......oooo......................',
  '.....oMmooo...ooooooo...........',
  '....oMMhRRhooRRRRrrrrroo........',
  '...oRmmggggRRrrcccssssccroo.....',
  '..oRrrRRmmRRcccssssMMssssccro...',
  '.oRkkkrrRRcccsssssssssssscccRo..',
  '.okkkkrrrRccggssssssssssggccRko.',
  '.oookkkrrRRccccssssssssccccRkko.',
  '...ooookkrrRccccssssssccccRkkoo.',
  '......oooookkrrrccccccrrrkkooo..',
  '..........ooooooooooooooo.......',
  '................................',
  '................................',
  '................................',
]

const fireEmblem = [
  '.....o.....',
  '....oyo....',
  '....oyyo...',
  '...oycyo...',
  '..ooycyoo..',
  '.odoyccydo.',
  '.odyyccydo.',
  '.odyyccydo.',
  '..odyyydo..',
  '..odddydo..',
  '...ooddo...',
  '....ooo....',
]

const frostEmblem = [
  '.....o.....',
  '....oco....',
  '..o.oio.o..',
  '.oioocioio.',
  '..oicicio..',
  'oocicccicoo',
  '..oicicio..',
  '.oioocioio.',
  '..o.oio.o..',
  '....oco....',
  '.....o.....',
  '...........',
]

const lightningEmblem = [
  '......ooo..',
  '.....occo..',
  '....ocico..',
  '...ocico...',
  '..ocicco...',
  '.ocicccco..',
  '.oooiicco..',
  '....ocico..',
  '...ocico...',
  '..ocico....',
  '..oico.....',
  '...oo......',
]

export interface SpriteBank {
  player: Record<'idle0' | 'idle1' | 'walk0' | 'walk1' | 'attack' | 'dodge' | 'parry' | 'potion' | 'downed', BakedSprite>
  playerDodgeGhost: HTMLCanvasElement
  playerDodgeGhostFlip: HTMLCanvasElement
  playerShadowGhost: HTMLCanvasElement
  bossP1: Record<'idle0' | 'idle1' | 'windup' | 'impact' | 'parried' | 'vulnerable' | 'downed', BakedSprite>
  bossP2: Record<'idle0' | 'idle1' | 'windup' | 'impact' | 'parried' | 'vulnerable' | 'downed', BakedSprite>
  bossShadow: HTMLCanvasElement
  bossShadowFlip: HTMLCanvasElement
  emblems: Record<SpellId, BakedSprite>
}

let cachedBank: SpriteBank | null = null

export function getSpriteBank(): SpriteBank {
  if (cachedBank) return cachedBank

  const player = {
    idle0: bakeSprite(playerIdle0, playerPalette, 10, 20),
    idle1: bakeSprite(playerIdle1, playerPalette, 10, 20),
    walk0: bakeSprite(playerWalk0, playerPalette, 10, 20),
    walk1: bakeSprite(playerWalk1, playerPalette, 10, 20),
    attack: bakeSprite(playerAttack, playerPalette, 10, 20),
    dodge: bakeSprite(playerDodge, playerPalette, 10, 17),
    parry: bakeSprite(playerParry, playerPalette, 10, 20),
    potion: bakeSprite(playerPotion, playerPalette, 10, 20),
    downed: bakeSprite(playerDowned, playerPalette, 10, 19),
  }

  const makeBossSet = (pal: Record<string, string>) => ({
    idle0: bakeSprite(bossIdle0, pal, 16, 31),
    idle1: bakeSprite(bossIdle1, pal, 16, 31),
    windup: bakeSprite(bossWindup, pal, 16, 29),
    impact: bakeSprite(bossImpact, pal, 16, 29),
    parried: bakeSprite(bossParried, pal, 16, 27),
    vulnerable: bakeSprite(bossVulnerable, pal, 16, 31),
    downed: bakeSprite(bossDowned, pal, 16, 30),
  })

  const bossP1 = makeBossSet(bossP1Palette)
  const bossP2 = makeBossSet(bossP2Palette)

  const emblems: Record<SpellId, BakedSprite> = {
    fire: bakeSprite(fireEmblem, {
      o: '#1a090d',
      d: PALETTE.elements.fire.deep,
      y: PALETTE.elements.fire.main,
      c: PALETTE.elements.fire.core,
    }, 5, 6),
    frost: bakeSprite(frostEmblem, {
      o: '#0d1929',
      i: PALETTE.elements.frost.main,
      c: PALETTE.elements.frost.core,
    }, 5, 5),
    lightning: bakeSprite(lightningEmblem, {
      o: '#170c29',
      i: PALETTE.elements.lightning.deep,
      c: PALETTE.elements.lightning.main,
    }, 5, 6),
  }

  cachedBank = {
    player,
    playerDodgeGhost: tintSprite(player.dodge.canvas, PALETTE.dodgeCyan),
    playerDodgeGhostFlip: tintSprite(player.dodge.flipped, PALETTE.dodgeCyan),
    playerShadowGhost: tintSprite(player.attack.canvas, PALETTE.shadowViolet),
    bossP1,
    bossP2,
    bossShadow: tintSprite(bossImpact.length ? bossP2.impact.canvas : bossP2.idle0.canvas, PALETTE.bossShadowRim),
    bossShadowFlip: tintSprite(bossP2.impact.flipped, PALETTE.bossShadowRim),
    emblems,
  }
  return cachedBank
}

export function drawPlayerWeapon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  facing: number,
  weapon: WeaponId,
  mode: 'idle' | 'windup' | 'active' | 'chargeReady' | 'parry' | 'magic',
  time: number,
  spellColor?: string,
): void {
  const dir = direction(facing)
  const perp = { x: -dir.y, y: dir.x }

  // Hand offset near player torso (3/4 perspective: chest is ~6px above feet)
  const handX = x + dir.x * 5 + perp.x * 3
  const handY = y - 6 + dir.y * 4 + perp.y * 2

  if (weapon === 'sword') {
    // Eclipse Greatsword: moon-silver blade with dark fuller & crescent guard
    let angle = facing
    if (mode === 'windup') angle = facing - 0.85
    else if (mode === 'active') angle = facing + 0.65
    else if (mode === 'parry') angle = facing + Math.PI * 0.42
    else if (mode === 'chargeReady') angle = facing - 0.95

    const bDir = direction(angle)
    const bPerp = { x: -bDir.y, y: bDir.x }
    const hiltX = handX - bDir.x * 2
    const hiltY = handY - bDir.y * 2
    const guardX = handX + bDir.x * 2
    const guardY = handY + bDir.y * 2
    const tipX = handX + bDir.x * (mode === 'chargeReady' ? 16 : 14)
    const tipY = handY + bDir.y * (mode === 'chargeReady' ? 16 : 14)

    // Hilt & dark outline
    drawPixelLine(ctx, hiltX, hiltY, tipX, tipY, '#0d0914', 3)
    // Blade body
    const edgeColor = mode === 'chargeReady' ? PALETTE.chargeAura : mode === 'parry' ? PALETTE.parryPerfect : PALETTE.swordMain
    const coreColor = mode === 'chargeReady' ? '#ffffff' : PALETTE.swordCore
    drawPixelLine(ctx, guardX, guardY, tipX, tipY, edgeColor, 2)
    drawPixelLine(ctx, guardX + bDir.x * 2, guardY + bDir.y * 2, tipX, tipY, coreColor, 1)
    // Crescent crossguard
    drawPixelLine(
      ctx,
      guardX - bPerp.x * 3,
      guardY - bPerp.y * 3,
      guardX + bPerp.x * 3,
      guardY + bPerp.y * 3,
      PALETTE.antiqueGold,
      1,
    )
    // Pommel gem
    ctx.fillStyle = PALETTE.swordDeep
    ctx.fillRect(Math.round(hiltX), Math.round(hiltY), 2, 2)

    if (mode === 'chargeReady') {
      const pulse = 2 + Math.floor(Math.sin(time * 18) + 1)
      drawPixelSpark(ctx, tipX, tipY, pulse, PALETTE.chargeAura, '#ffffff')
    }
  } else {
    // Starlight Staff: gothic obsidian staff with crescent finial & pulsing star crystal
    const angle = mode === 'parry' ? facing + 0.15 : facing
    const sDir = direction(angle)
    const tailX = handX - sDir.x * 5
    const tailY = handY - sDir.y * 5
    const tipX = handX + sDir.x * 11
    const tipY = handY + sDir.y * 11

    // Staff shaft
    drawPixelLine(ctx, tailX, tailY, tipX, tipY, '#0c0814', 3)
    drawPixelLine(ctx, tailX, tailY, tipX, tipY, '#4d3a6b', 1)

    // Gold collar below crystal
    const collarX = handX + sDir.x * 8
    const collarY = handY + sDir.y * 8
    ctx.fillStyle = PALETTE.antiqueGold
    ctx.fillRect(Math.round(collarX) - 1, Math.round(collarY) - 1, 2, 2)

    // Starlight crystal orb at tip
    const orbColor = mode === 'chargeReady' ? PALETTE.chargeAura
      : mode === 'magic' && spellColor ? spellColor
        : mode === 'parry' ? PALETTE.parryPerfect
          : PALETTE.staffMain
    const pulse = (Math.sin(time * 9) > 0.3 || mode === 'chargeReady' || mode === 'active') ? 2 : 1
    drawPixelDiamond(ctx, tipX, tipY, 2, orbColor, PALETTE.staffCore)
    drawPixelSpark(ctx, tipX, tipY, pulse + 1, orbColor, '#ffffff')
  }
}

export function drawBossRelic(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  facing: number,
  stage: 1 | 2,
  signal: 'blue' | 'red' | null,
  phase: string,
  time: number,
): void {
  if (phase === 'vulnerable') return
  const dir = direction(facing)
  const perp = { x: -dir.y, y: dir.x }
  const handX = x + dir.x * 8 + perp.x * 6
  const handY = y - 13 + dir.y * 5 + perp.y * 2

  const swingOffset = phase === 'windup' ? -0.7 : phase === 'impact' ? 0.55 : 0
  const sDir = direction(facing + swingOffset)
  const sPerp = { x: -sDir.y, y: sDir.x }

  const tailX = handX - sDir.x * 10
  const tailY = handY - sDir.y * 10
  const headX = handX + sDir.x * 13
  const headY = handY + sDir.y * 13

  const glowColor = signal === 'blue' ? PALETTE.signalBlue
    : signal === 'red' ? PALETTE.signalRed
      : stage === 2 ? PALETTE.bossPhase2Glow : PALETTE.swordMain
  const coreColor = signal === 'blue' ? PALETTE.signalBlueCore
    : signal === 'red' ? PALETTE.signalRedCore
      : '#f7ecff'

  // Dark ornate halberd/scythe shaft
  drawPixelLine(ctx, tailX, tailY, headX, headY, '#0a0612', 3)
  drawPixelLine(ctx, tailX, tailY, headX, headY, stage === 2 ? '#592350' : '#4a3668', 1)

  // Crescent moon-scythe blade curving off the finial
  const bladeMidX = headX + sPerp.x * 6 - sDir.x * 2
  const bladeMidY = headY + sPerp.y * 6 - sDir.y * 2
  const bladeTipX = headX + sPerp.x * 9 - sDir.x * 7
  const bladeTipY = headY + sPerp.y * 9 - sDir.y * 7

  drawPixelLine(ctx, headX, headY, bladeMidX, bladeMidY, '#0a0612', 4)
  drawPixelLine(ctx, bladeMidX, bladeMidY, bladeTipX, bladeTipY, '#0a0612', 3)
  drawPixelLine(ctx, headX, headY, bladeMidX, bladeMidY, glowColor, 2)
  drawPixelLine(ctx, bladeMidX, bladeMidY, bladeTipX, bladeTipY, glowColor, 1)
  drawPixelLine(ctx, headX, headY, bladeMidX, bladeMidY, coreColor, 1)

  // Glowing relic core gem
  const spark = signal ? 3 : (Math.sin(time * 7) > 0.2 ? 2 : 1)
  drawPixelSpark(ctx, headX, headY, spark, glowColor, coreColor)
}

export function stampTintedCanvas(
  ctx: CanvasRenderingContext2D,
  image: HTMLCanvasElement,
  x: number,
  y: number,
  anchorX: number,
  anchorY: number,
  flipX: boolean,
  alpha: number,
): void {
  const drawX = Math.round(x) - (flipX ? image.width - 1 - anchorX : anchorX)
  const drawY = Math.round(y) - anchorY
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.drawImage(image, drawX, drawY)
  ctx.restore()
}

export { stampSprite }
