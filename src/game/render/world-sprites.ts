import { direction } from '../core/geometry'
import { PALETTE } from './palette'
import { bakeSprite, drawPixelDiamond, drawPixelLine, drawPixelSpark, stampSprite } from './pixel-art'
import type { BakedSprite } from './pixel-art'

// ============================================================
// 1. 失魂圣堂侍卫 (Acolyte Knight) — 22x26 Dark-Iron Cathedral Guard
// ============================================================

const knightPalette: Record<string, string> = {
  o: '#0a0712', // outline
  m: '#4a536b', // dark iron plate
  M: '#7582a1', // mid iron plate
  h: '#aebad4', // iron highlight
  d: '#272d3d', // armor shadow
  c: '#25263d', // tattered surcoat dark
  C: '#3a3d5e', // surcoat mid
  r: '#6e364c', // faded cathedral sash
  g: '#a68c5d', // tarnished brass trim
  e: '#8ec7f0', // faint hollow visor glint
  f: '#141521', // sabatons
}

const knightIdle0 = [
  '........oooooo........',
  '.......oMhhhhMo.......',
  '......oMMhhhhMMo......',
  '......oMmmmmmmMo......',
  '......omooeeoomo......',
  '......oMmmmmmmMo......',
  '.......oMdddmMo.......',
  '.....ooooggggoooo.....',
  '....oMhMMgCCgMMhMo....',
  '...oMhMMmCCCCmMMhMo...',
  '...oMmmmCCCCCCmmmMo...',
  '....oodmCCrrCCmdoo....',
  '.....omCCCrrCCCmo.....',
  '.....omCCrrrrCCmo.....',
  '....oCmmCCrrCCmmCo....',
  '....oCCmCCCCCCmCCo....',
  '....oCCdCCCCCCdCCo....',
  '....oCcdCCddCCdcCo....',
  '....oCcdCcoocCdcCo....',
  '.....oodmo..omdoo.....',
  '.....omMmo..omMmo.....',
  '.....odmmo..ommdo.....',
  '.....offfo..offfo.....',
  '.....oooo....oooo.....',
]

const knightIdle1 = [
  '......................',
  '........oooooo........',
  '.......oMhhhhMo.......',
  '......oMMhhhhMMo......',
  '......oMmmmmmmMo......',
  '......omooeeoomo......',
  '......oMmmmmmmMo......',
  '.....ooooggggoooo.....',
  '....oMhMMgCCgMMhMo....',
  '...oMhMMmCCCCmMMhMo...',
  '...oMmmmCCCCCCmmmMo...',
  '....oodmCCrrCCmdoo....',
  '.....omCCCrrCCCmo.....',
  '.....omCCrrrrCCmo.....',
  '....oCmmCCrrCCmmCo....',
  '....oCCmCCCCCCmCCo....',
  '....oCCdCCCCCCdCCo....',
  '....oCcdCCddCCdcCo....',
  '....oCcdCcoocCdcCo....',
  '.....oodmo..omdoo.....',
  '.....omMmo..omMmo.....',
  '.....odmmo..ommdo.....',
  '.....offfo..offfo.....',
  '.....oooo....oooo.....',
]

const knightWalk0 = [
  '.......oooooo.........',
  '......oMhhhhMo........',
  '.....oMMhhhhMMo.......',
  '.....oMmmmmmmMo.......',
  '.....omooeeoomo.......',
  '.....oMmmmmmmMo.......',
  '......oMdddmMo........',
  '....ooooggggoooo......',
  '...oMhMMgCCgMMhMo.....',
  '..oMhMMmCCCCmMMhMo....',
  '..oMmmmCCCCCCmmmMo....',
  '...oodmCCrrCCmdoo.....',
  '....omCCCrrCCCmo......',
  '....omCCrrrrCCmo......',
  '...oCmmCCrrCCmmCo.....',
  '...oCCmCCCCCCmCCo.....',
  '...oCcdCCddCCdcCo.....',
  '....oodmmo..ommdo.....',
  '...omMmdo....omMmo....',
  '...offfo......offo....',
  '...oooo........oo.....',
  '......................',
  '......................',
  '......................',
]

const knightWalk1 = [
  '.........oooooo.......',
  '........oMhhhhMo......',
  '.......oMMhhhhMMo.....',
  '.......oMmmmmmmMo.....',
  '.......omooeeoomo.....',
  '.......oMmmmmmmMo.....',
  '........oMdddmMo......',
  '......ooooggggoooo....',
  '.....oMhMMgCCgMMhMo...',
  '....oMhMMmCCCCmMMhMo..',
  '....oMmmmCCCCCCmmmMo..',
  '.....oodmCCrrCCmdoo...',
  '......omCCCrrCCCmo....',
  '......omCCrrrrCCmo....',
  '.....oCmmCCrrCCmmCo...',
  '.....oCCmCCCCCCmCCo...',
  '.....oCcdCCddCCdcCo...',
  '.....ommdo..oodmmo....',
  '....omMmo....omMmdo...',
  '.....offo....offfo....',
  '......oo......oooo....',
  '......................',
  '......................',
  '......................',
]

const knightWindup = [
  '......oooooo..........',
  '.....oMhhhhMo.........',
  '....oMMhhhhMMo........',
  '....oMmmmmmmMo........',
  '....omooeeoomo........',
  '....oMmmmmmmMo........',
  '....oooggggoooo.......',
  '...oMhMMgCCgMMhMo.....',
  '..oMhMMmCCCCmMMhMo....',
  '..oMmmmCCCCCCmmmMo....',
  '...oodmCCrrCCmdoo.....',
  '...oCmmCCrrCCmmCo.....',
  '..oCCmmCCrrCCmmCCo....',
  '..oCCdCCCCCCCCdCCo....',
  '..oCcdCCddddCCdcCo....',
  '...oodmmo...ommdo.....',
  '...omMmo.....omMmo....',
  '..odmmdo.....odmmdo...',
  '..offfo.......offfo...',
  '..oooo.........oooo...',
  '......................',
  '......................',
  '......................',
  '......................',
]

const knightAttack = [
  '......................',
  '.........oooooo.......',
  '........oMhhhhMo......',
  '.......oMMhhhhMMo.....',
  '.......oMmmmmmmMo.....',
  '.......omooeeoomo.....',
  '......oooggggoooo.....',
  '.....oMhMMgCCgMMhMo...',
  '....oMhMMmCCCCmMMhMo..',
  '...oMmmmCCCCCCmmmMMo..',
  '...oodmCCrrCCmdooMo...',
  '...oCmmCCrrCCmmCoo....',
  '..oCCmmCCrrCCmmCCo....',
  '..oCcdCCCCCCCCdcCo....',
  '...oodmCCddCCmdoo.....',
  '...omMmo....omMmo.....',
  '..odmmdo.....odmmdo...',
  '..offfo.......offfo...',
  '..oooo.........oooo...',
  '......................',
  '......................',
  '......................',
  '......................',
  '......................',
]

const knightParried = [
  '......................',
  '.....oooooo...........',
  '....oMhhhhMo..........',
  '...oMMhhhhMMo.........',
  '...oMmmmmmmMo.........',
  '...omooeeoomo.........',
  '....oMdddmMo..........',
  '...oooggggooo.........',
  '..oMhMMgCCgMMo........',
  '..oMmmmCCCCmMMo.......',
  '...oodmCCrrCCmo.......',
  '....omCCCrrCCCmo......',
  '....oCmmCCCCmmCo......',
  '....oCCdCCCCdCCo......',
  '.....oodmddmdoo.......',
  '.....omMmoomMmo.......',
  '....odmmo..ommdo......',
  '....offo....offo......',
  '....ooo......ooo......',
  '......................',
  '......................',
  '......................',
  '......................',
  '......................',
]

const knightVulnerable = [
  '......................',
  '......................',
  '......................',
  '......................',
  '......................',
  '......................',
  '......................',
  '........oooooo........',
  '.......oMhhhhMo.......',
  '......oMMhhhhMMo......',
  '......oMmmmmmmMo......',
  '.....oooggggoooo......',
  '....oMhMMgCCgMMhMo....',
  '...oMmmmCCCCCCmmmMo...',
  '...oodmCCrrrrCCmdoo...',
  '...oCCmCCrrrrCCmCCo...',
  '..oCccdCCCCCCCCdccCo..',
  '..oCccddCCCCCCddccCo..',
  '...oooodmddddmdoooo...',
  '....oomMmo..omMmoo....',
  '....offffo..offffo....',
  '.....oooo....oooo.....',
  '......................',
  '......................',
]

const knightDowned = [
  '......................',
  '......................',
  '......................',
  '......................',
  '......................',
  '......................',
  '......................',
  '......................',
  '......................',
  '......................',
  '......................',
  '......................',
  '......................',
  '......................',
  '....oooooo............',
  '...oMhhhhMo..ooooo....',
  '..oMMmmmmMMooCCCCCo...',
  '..oMmdggdmMCCrrCCCco..',
  '.oMhMMCCCCCCCrrrCCCco.',
  '.oMmmmCCCCCCrrrrCCCco.',
  '..ooooddmCCCCCCCddooo.',
  '.....ooooooooooooo....',
  '......................',
  '......................',
]

// ============================================================
// 2. 游荡烛火学徒 (Candle Mage) — 20x24 Hooded Robe & Cold-Blue Censer
// ============================================================

const magePalette: Record<string, string> = {
  o: '#0a0712',
  r: '#241a38', // dark plum robe
  R: '#3b2b59', // mid violet robe
  h: '#62488a', // robe rim light
  s: '#140f21', // deep hood shadow
  e: '#8ad8ff', // glowing pale-blue eyes
  g: '#c7a46b', // candle trim / gold clasp
  w: '#e8dfcc', // melted wax accents
  c: '#4e3c73', // mantle
  f: '#120d1c', // boots
}

const mageIdle0 = [
  '........oooo........',
  '.......oRhRRo.......',
  '......oRhRRrRo......',
  '.....oRhRRRrrRo.....',
  '.....oRrssssRrRo....',
  '....oRrsesesrRro....',
  '....oRrsssssrRro....',
  '.....ooRrrrrRoo.....',
  '....oRcggwwggcRo....',
  '...oRhRccggccRrRo...',
  '...oRRrccccccrRRo...',
  '..oRRrRccggccRrRRo..',
  '..oRrrRccccccRrrRo..',
  '..oRrrRccggccRrrRo..',
  '..oRrrRccccccRrrRo..',
  '..oRrrRccccccRrrRo..',
  '..oRrrrRccccRrrrRo..',
  '..oRrrrRccccRrrrRo..',
  '..oRrrrrRccRrrrrRo..',
  '...oRrrrRccRrrrRo...',
  '...ooRrrRrrRrrRoo...',
  '....oofo....ofoo....',
  '.....oo......oo.....',
  '....................',
]

const mageIdle1 = [
  '....................',
  '........oooo........',
  '.......oRhRRo.......',
  '......oRhRRrRo......',
  '.....oRhRRRrrRo.....',
  '.....oRrssssRrRo....',
  '....oRrsesesrRro....',
  '....oRrsssssrRro....',
  '.....ooRrrrrRoo.....',
  '....oRcggwwggcRo....',
  '...oRhRccggccRrRo...',
  '...oRRrccccccrRRo...',
  '..oRRrRccggccRrRRo..',
  '..oRrrRccccccRrrRo..',
  '..oRrrRccggccRrrRo..',
  '..oRrrRccccccRrrRo..',
  '..oRrrrRccccRrrrRo..',
  '..oRrrrRccccRrrrRo..',
  '..oRrrrrRccRrrrrRo..',
  '...oRrrrRccRrrrRo...',
  '...ooRrrRrrRrrRoo...',
  '....oofo....ofoo....',
  '.....oo......oo.....',
  '....................',
]

const mageWalk0 = [
  '.......oooo.........',
  '......oRhRRo........',
  '.....oRhRRrRo.......',
  '....oRhRRRrrRo......',
  '....oRrssssRrRo.....',
  '...oRrsesesrRro.....',
  '...oRrsssssrRro.....',
  '....ooRrrrrRoo......',
  '...oRcggwwggcRo.....',
  '..oRhRccggccRrRo....',
  '..oRRrccccccrRRo....',
  '.oRRrRccggccRrRRo...',
  '.oRrrRccccccRrrRo...',
  '.oRrrRccggccRrrRo...',
  '.oRrrrRccccRrrrRo...',
  '..oRrrrRccRrrrRRo...',
  '..oRrrrrRRrrrrRRo...',
  '...ooRrrRRrrRroo....',
  '...offo....offo.....',
  '....oo......oo......',
  '....................',
  '....................',
  '....................',
  '....................',
]

const mageWalk1 = [
  '.........oooo.......',
  '........oRhRRo......',
  '.......oRhRRrRo.....',
  '......oRhRRRrrRo....',
  '......oRrssssRrRo...',
  '.....oRrsesesrRro...',
  '.....oRrsssssrRro...',
  '......ooRrrrrRoo....',
  '.....oRcggwwggcRo...',
  '....oRhRccggccRrRo..',
  '....oRRrccccccrRRo..',
  '...oRRrRccggccRrRRo.',
  '...oRrrRccccccRrrRo.',
  '...oRrrRccggccRrrRo.',
  '...oRrrrRccccRrrrRo.',
  '..oRRrrrRccRrrrRo...',
  '..oRRrrrrRRrrrrRo...',
  '...ooRrrRRrrRroo....',
  '.....offo..offo.....',
  '......oo....oo......',
  '....................',
  '....................',
  '....................',
  '....................',
]

const mageWindup = [
  '........oooo........',
  '.......oRhRRo.......',
  '......oRhRRrRo......',
  '.....oRhRRRrrRo.....',
  '....oRrsssssRrRo....',
  '....oRrseeeseRro....',
  '....oRrsssssrRro....',
  '....ooRrrrrrRoo.....',
  '...oRhcggwwggchRo...',
  '..oRhRRccggccRRhRo..',
  '.oRRrRRccccccRRrRRo.',
  '.oRrrRRccggccRRrrRo.',
  '..oRrrRccccccRrrRo..',
  '..oRrrRccggccRrrRo..',
  '..oRrrrRccccRrrrRo..',
  '..oRrrrRccccRrrrRo..',
  '..oRrrrrRccRrrrrRo..',
  '...oRrrrRccRrrrRo...',
  '...ooRrrRrrRrrRoo...',
  '....oofo....ofoo....',
  '.....oo......oo.....',
  '....................',
  '....................',
  '....................',
]

const mageRetreat = [
  '....................',
  '......oooo..........',
  '.....oRhRRo.........',
  '....oRhRRrRo........',
  '...oRhRRRrrRo.......',
  '...oRrssssRrRo......',
  '...oRrsesesrRro.....',
  '....ooRrrrrRoo......',
  '...oRcggwwggcRo.....',
  '..oRhRccggccRrRo....',
  '..oRRrccccccrRRoo...',
  '..oRrrRccggccRrRRo..',
  '...oRrrRccccccRrRRo.',
  '...oRrrrRccccRRrrRo.',
  '....oRrrrRccRRrrrRo.',
  '.....ooRrrRRRrrrRoo.',
  '.....offo...ooRroo..',
  '......oo......ooo...',
  '....................',
  '....................',
  '....................',
  '....................',
  '....................',
  '....................',
]

const mageVulnerable = [
  '....................',
  '....................',
  '....................',
  '....................',
  '....................',
  '....................',
  '....................',
  '........oooo........',
  '.......oRhRRo.......',
  '......oRhRRrRo......',
  '.....oRrssssRrRo....',
  '....ooRrrrrrrRoo....',
  '...oRhcggwwggchRo...',
  '..oRRrrccggccrrRRo..',
  '..oRrrrccccccrrrRo..',
  '.oRrrrrccggccrrrrRo.',
  '.oRrrrrccccccrrrrRo.',
  '..oRrrrrccccrrrrRo..',
  '...ooRrrrccrrrRoo...',
  '.....oooooooooo.....',
  '....................',
  '....................',
  '....................',
  '....................',
]

const mageDowned = [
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
  '.....oooo...........',
  '....oRhRRo..ooooo...',
  '...oRhRRrRooRRRRRo..',
  '..oRrsssrRggccccccoo',
  '.oRrrrrrRRggccccccRo',
  '.ooRrrrrrRRRRrrrrRoo',
  '...ooooooooooooooo..',
  '....................',
  '....................',
  '....................',
  '....................',
]

// ============================================================
// 3. 断印守卫 (Seal Warden) — 30x32 Imposing Gilded-Bronze Elite
// ============================================================

const wardenPalette: Record<string, string> = {
  o: '#090610', // outline
  b: '#5c4132', // dark bronze plate
  B: '#946c4e', // mid antique gold-bronze
  g: '#d4ab74', // bright gilded trim
  G: '#f7dfa8', // crest/highlight specular
  k: '#261822', // armor inner dark
  c: '#4a1c30', // crimson-plum cloak dark
  C: '#7a2b48', // crimson-plum cloak mid
  s: '#e85d86', // cracked seal fissure glow
  e: '#ff96b5', // blazing elite visor eyes
  f: '#1a1118', // greaves
}

const wardenIdle0 = [
  '........oo..........oo........',
  '.......oGo..........oGo.......',
  '.......oGgo..oooo..ogGo.......',
  '........oBgooGGGGooBgo........',
  '.........oBggBBBBggBo.........',
  '........oBBbbbbbbbbBBo........',
  '........obkooeeeookbo.........',
  '........oBBbbbbbbbbBBo........',
  '......oooobkggggggkboooo......',
  '....ooGgBbbgCCCCCCgbBgGgoo....',
  '...oGgBBBbbCCCCCCCCbbBBBgGo...',
  '...oBbbbbCCCsCCCCsCCCbbbbBo...',
  '...oBbbbkCCssCCCCssCCkbbbBo...',
  '....oookbCCCssssssCCCbkooo....',
  '.....oCkbCCCCsGGsCCCCbkCo.....',
  '....oCCkbCCCCssssCCCCbkCCo....',
  '....oCCkbCCCssCCssCCCbkCCo....',
  '...oCCCkbCCsCCCCCCsCCbkCCCo...',
  '...oCCckbCCCCCCCCCCCCbkcCCo...',
  '...oCCckbggBBBBBBBBggbkcCCo...',
  '...oCcckbbBBbbbbbbBBbbkcCCo...',
  '...oCcckbbBbkkoookBbbbkccCo...',
  '....oockbBBbo....obBBbkcoo....',
  '.....ookbBbo......obBbkoo.....',
  '......obBBbo......obBBbo......',
  '......obggbo......obggbo......',
  '......okbbko......okbbko......',
  '......offffo......offffo......',
  '......oooooo......oooooo......',
  '..............................',
]

const wardenIdle1 = [
  '..............................',
  '........oo..........oo........',
  '.......oGo..........oGo.......',
  '.......oGgo..oooo..ogGo.......',
  '........oBgooGGGGooBgo........',
  '.........oBggBBBBggBo.........',
  '........oBBbbbbbbbbBBo........',
  '........obkooeeeookbo.........',
  '......oooobkggggggkboooo......',
  '....ooGgBbbgCCCCCCgbBgGgoo....',
  '...oGgBBBbbCCCCCCCCbbBBBgGo...',
  '...oBbbbbCCCsCCCCsCCCbbbbBo...',
  '...oBbbbkCCssCCCCssCCkbbbBo...',
  '....oookbCCCssssssCCCbkooo....',
  '.....oCkbCCCCsGGsCCCCbkCo.....',
  '....oCCkbCCCCssssCCCCbkCCo....',
  '....oCCkbCCCssCCssCCCbkCCo....',
  '...oCCCkbCCsCCCCCCsCCbkCCCo...',
  '...oCCckbCCCCCCCCCCCCbkcCCo...',
  '...oCCckbggBBBBBBBBggbkcCCo...',
  '...oCcckbbBBbbbbbbBBbbkcCCo...',
  '...oCcckbbBbkkoookBbbbkccCo...',
  '....oockbBBbo....obBBbkcoo....',
  '.....ookbBbo......obBbkoo.....',
  '......obBBbo......obBBbo......',
  '......obggbo......obggbo......',
  '......okbbko......okbbko......',
  '......offffo......offffo......',
  '......oooooo......oooooo......',
  '..............................',
]

const wardenWalk0 = [
  '.......oo..........oo.........',
  '......oGo..........oGo........',
  '......oGgo..oooo..ogGo........',
  '.......oBgooGGGGooBgo.........',
  '........oBggBBBBggBo..........',
  '.......oBBbbbbbbbbBBo.........',
  '.......obkooeeeookbo..........',
  '.....oooobkggggggkboooo.......',
  '...ooGgBbbgCCCCCCgbBgGgoo.....',
  '..oGgBBBbbCCCCCCCCbbBBBgGo....',
  '..oBbbbbCCCsCCCCsCCCbbbbBo....',
  '...oookbCCCssssssCCCbkooo.....',
  '....oCkbCCCCsGGsCCCCbkCo......',
  '...oCCkbCCCCssssCCCCbkCCo.....',
  '...oCCkbCCCssCCssCCCbkCCo.....',
  '..oCCCkbCCCCCCCCCCCCbkCCCo....',
  '..oCcckbggBBBBBBBBggbkccCo....',
  '...oockbBBbkk..kkbBBbkcoo.....',
  '....oobBBbo......obBBboo......',
  '...oobggbo........obggboo.....',
  '...offffo..........offffo.....',
  '...ooooo............ooooo.....',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
]

const wardenWalk1 = [
  '.........oo..........oo.......',
  '........oGo..........oGo......',
  '........oGgo..oooo..ogGo......',
  '.........oBgooGGGGooBgo.......',
  '..........oBggBBBBggBo........',
  '.........oBBbbbbbbbbBBo.......',
  '.........obkooeeeookbo........',
  '.......oooobkggggggkboooo.....',
  '.....ooGgBbbgCCCCCCgbBgGgoo...',
  '....oGgBBBbbCCCCCCCCbbBBBgGo..',
  '....oBbbbbCCCsCCCCsCCCbbbbBo..',
  '.....oookbCCCssssssCCCbkooo...',
  '......oCkbCCCCsGGsCCCCbkCo....',
  '.....oCCkbCCCCssssCCCCbkCCo...',
  '.....oCCkbCCCssCCssCCCbkCCo...',
  '....oCCCkbCCCCCCCCCCCCbkCCCo..',
  '....oCcckbggBBBBBBBBggbkccCo..',
  '.....oockbBBbkk..kkbBBbkcoo...',
  '......oobBBbo......obBBboo....',
  '.....oobggbo........obggboo...',
  '......offfo..........offfo....',
  '......oooo............oooo....',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
]

const wardenWindup = [
  '......oo............oo........',
  '.....oGo............oGo.......',
  '.....oGgo...oooo...ogGo.......',
  '......oBgoooGGGGoooBgo........',
  '.......oBggBBBBBBggBo.........',
  '......oBBbbbbbbbbbbBBo........',
  '......obkoooeeeeoookbo........',
  '....ooooobkggggggkbooooo......',
  '..ooGgBBbbgCCCCCCgbbBBgGoo....',
  '.oGgBBBBbbCCCCCCCCbbBBBBgGo...',
  '.oBbbbbbCCCsCCCCsCCCbbbbbBo...',
  '..oBbbbkCCssCCCCssCCkbbbBo....',
  '...oookbCCCssssssCCCbkooo.....',
  '...oCCkbCCCCsGGsCCCCbkCCo.....',
  '..oCCCkbCCCCssssCCCCbkCCCo....',
  '..oCCckbCCCssCCssCCCbkcCCo....',
  '..oCcckbggBBBBBBBBggbkccCo....',
  '...oockbBBbkkoookBBbkcoo......',
  '....oobBBbo......obBBboo......',
  '...oobggbo........obggboo.....',
  '...offffo..........offffo.....',
  '...ooooo............ooooo.....',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
]

const wardenAttack = [
  '..............................',
  '.........oo..........oo.......',
  '........oGo..........oGo......',
  '........oGgo..oooo..ogGo......',
  '.........oBgooGGGGooBgo.......',
  '........oBBbbbbbbbbbbBBo......',
  '........obkoooeeeeoookbo......',
  '......oooobkggggggkboooo......',
  '....ooGgBbbgCCCCCCgbBgGgoo....',
  '...oGgBBBbbCCCCCCCCbbBBBgGo...',
  '..oBbbbbbCCCsCCCCsCCCbbbbbBo..',
  '..oBbbbkCCssCCCCssCCkbbbBBo...',
  '...oookbCCCssssssCCCbkoooo....',
  '..oCCCkbCCCCsGGsCCCCbkCCo.....',
  '..oCCckbCCCCssssCCCCbkCCCo....',
  '...oCcckbgBBBBBBBBgbkcCCo.....',
  '....oockbBBbk..kbBBbkcoo......',
  '....oobBBbo......obBBboo......',
  '...oobggbo........obggboo.....',
  '...offffo..........offffo.....',
  '...ooooo............ooooo.....',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
]

const wardenParried = [
  '..............................',
  '..............................',
  '.....oo..........oo...........',
  '....oGo..........oGo..........',
  '....oGgo..oooo..ogGo..........',
  '.....oBgooGGGGooBgo...........',
  '.....oBBbbbbbbbbBBo...........',
  '.....obkooeeeookbo............',
  '....ooobkggggggkbooo..........',
  '...oGgBbbgCCCCCCgBBgo.........',
  '...oBbbbCCCCCCCCbbBBo.........',
  '....ookbCCCssssCCCboo.........',
  '....oCkbCCCCGGCCCCbko.........',
  '....oCCkbCCssssCCbkCo.........',
  '....oCcckbgBBBBgbkCCo.........',
  '.....oockbBBkkBBbkcoo.........',
  '.....oobBBbo..obBBboo.........',
  '.....obggbo....obggbo.........',
  '.....offfo......offfo.........',
  '.....oooo........oooo.........',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
]

const wardenVulnerable = [
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '.........oo........oo.........',
  '........oGo........oGo........',
  '........oBgooGGGGooBgo........',
  '........oBBbbbbbbbbBBo........',
  '......oooobkggggggkboooo......',
  '....ooGgBbbgCCCCCCgbBgGgoo....',
  '...oGgBBBbbCCCCCCCCbbBBBgGo...',
  '...oBbbbbCCCsCCCCsCCCbbbbBo...',
  '..oCCkbCCCCssGGGGssCCCCbkCCo..',
  '..oCCckbCCCCssssssCCCCbkcCCo..',
  '..oCcckbggBBBBBBBBBBggbkccCo..',
  '...oockbBBbbbbbbbbbbBBbkcoo...',
  '....ooobBBbbo....obbBBbooo....',
  '.....ooffffo......offffoo.....',
  '......ooooo........ooooo......',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
]

const wardenDowned = [
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '.....oo....oo.................',
  '....oGgoooogGo...ooooooo......',
  '...oBBbGGGGbBBoogCCCCCCgoo....',
  '..oBBbbbbbbbbBBgCCssssCCCco...',
  '.oGgBBbbggggbbBBCCsGGsCCCCco..',
  '.oBbbbbkBBBBkbbBCCssssCCCCco..',
  '..ooookbbbbbbkBBCCCCCCCCccoo..',
  '......oooooooooooooooooooo....',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
]

// ============================================================
// 4. Six Classes of Gothic Pixel Interactable Objects
// ============================================================

const sanctuarySpriteRows = [
  '......oooo......',
  '.....ogGGgo.....',
  '....ogGooGgo....',
  '...osssssssso...',
  '..osSSggggSSso..',
  '..osSggggggSso..',
  '...osssssssso...',
  '....osSSSSso....',
  '....osSggSso....',
  '...ossSggSsso...',
  '..osSSggggSSso..',
  '.osSSSSSSSSSSso.',
  '.osssssssssssso.',
  'oSSssssssssssSSo',
  'oooooooooooooooo',
]

const altarSpriteRows = [
  '.....oooooo.....',
  '....osSrrSso....',
  '...osSrrrrSso...',
  '..osSSrRRrSSso..',
  '..ossSrrrrSsso..',
  '...osSrrrrSso...',
  '....osSrrSso....',
  '....osSSSSso....',
  '...ossSrrSsso...',
  '..osSSrrrrSSso..',
  '.osSSSSSSSSSSso.',
  '.osssssssssssso.',
  'oSSssssssssssSSo',
  'oooooooooooooooo',
]

const pickupPedestalRows = [
  '....oooooo....',
  '...oSSggSSo...',
  '..osSggggSso..',
  '...osSSSSso...',
  '...osSggSso...',
  '..osSSSSSSso..',
  '.osssssssssso.',
  '.oooooooooooo.',
]

const lecternSpriteRows = [
  '...oooooooo...',
  '..oppppppppo..',
  '..opPrrPprpo..',
  '..opppPppppo..',
  '...oSSSSSSo...',
  '....osSSso....',
  '....osSSso....',
  '...ossSSsso...',
  '..osSSSSSSso..',
  '.osssssssssso.',
  '.oooooooooooo.',
]

const leverClosedRows = [
  'oo............',
  'oGo...........',
  '.omo..........',
  '..omo.........',
  '...omo........',
  '....omo.......',
  '...oMMMo......',
  '..oMmmmMo.....',
  '.ommmgggmo....',
  '.ooooooooo....',
]

const leverOpenRows = [
  '............oo',
  '...........oGo',
  '..........omo.',
  '.........omo..',
  '........omo...',
  '.......omo....',
  '......oMMMo...',
  '.....oMmmmMo..',
  '....ommmgggmo.',
  '....ooooooooo.',
]

const ferrySteleRows = [
  '......oooo......',
  '.....oMLLMoo....',
  '....oMLwwLMo....',
  '...oMLwLLwLMo...',
  '...oMLLwwLLMo...',
  '...oMLLwwLLMo...',
  '...oMLwLLwLMo...',
  '...oMLLwwLLMo...',
  '...oMLLLLLLMo...',
  '...oMLLwwLLMo...',
  '...oMLLwwLLMo...',
  '...oMLLLLLLMo...',
  '..oMMLLLLLLMMo..',
  '..oMbbbbbbbbMo..',
  '.oMMbbbbbbbbMMo.',
  '.oMbbbbbbbbbbMo.',
  'oMMbbbbbbbbbbMMo',
  'oooooooooooooooo',
]

export interface EnemySpriteSet {
  idle0: BakedSprite
  idle1: BakedSprite
  walk0: BakedSprite
  walk1: BakedSprite
  windup: BakedSprite
  attack: BakedSprite
  parried: BakedSprite
  vulnerable: BakedSprite
  downed: BakedSprite
}

export interface WorldSpriteBank {
  knight: EnemySpriteSet
  mage: EnemySpriteSet
  warden: EnemySpriteSet
  props: {
    sanctuary: BakedSprite
    altar: BakedSprite
    pedestal: BakedSprite
    lectern: BakedSprite
    leverClosed: BakedSprite
    leverOpen: BakedSprite
    ferryStele: BakedSprite
  }
}

let cachedWorldBank: WorldSpriteBank | null = null

export function getWorldSpriteBank(): WorldSpriteBank {
  if (cachedWorldBank) return cachedWorldBank

  const knight: EnemySpriteSet = {
    idle0: bakeSprite(knightIdle0, knightPalette, 11, 22),
    idle1: bakeSprite(knightIdle1, knightPalette, 11, 22),
    walk0: bakeSprite(knightWalk0, knightPalette, 11, 19),
    walk1: bakeSprite(knightWalk1, knightPalette, 11, 19),
    windup: bakeSprite(knightWindup, knightPalette, 11, 19),
    attack: bakeSprite(knightAttack, knightPalette, 11, 18),
    parried: bakeSprite(knightParried, knightPalette, 10, 18),
    vulnerable: bakeSprite(knightVulnerable, knightPalette, 11, 20),
    downed: bakeSprite(knightDowned, knightPalette, 11, 20),
  }

  const mage: EnemySpriteSet = {
    idle0: bakeSprite(mageIdle0, magePalette, 10, 21),
    idle1: bakeSprite(mageIdle1, magePalette, 10, 21),
    walk0: bakeSprite(mageWalk0, magePalette, 10, 19),
    walk1: bakeSprite(mageWalk1, magePalette, 10, 19),
    windup: bakeSprite(mageWindup, magePalette, 10, 19),
    attack: bakeSprite(mageRetreat, magePalette, 10, 17),
    parried: bakeSprite(mageRetreat, magePalette, 10, 17),
    vulnerable: bakeSprite(mageVulnerable, magePalette, 10, 19),
    downed: bakeSprite(mageDowned, magePalette, 10, 18),
  }

  const warden: EnemySpriteSet = {
    idle0: bakeSprite(wardenIdle0, wardenPalette, 15, 27),
    idle1: bakeSprite(wardenIdle1, wardenPalette, 15, 27),
    walk0: bakeSprite(wardenWalk0, wardenPalette, 15, 21),
    walk1: bakeSprite(wardenWalk1, wardenPalette, 15, 21),
    windup: bakeSprite(wardenWindup, wardenPalette, 15, 21),
    attack: bakeSprite(wardenAttack, wardenPalette, 15, 20),
    parried: bakeSprite(wardenParried, wardenPalette, 14, 19),
    vulnerable: bakeSprite(wardenVulnerable, wardenPalette, 15, 21),
    downed: bakeSprite(wardenDowned, wardenPalette, 15, 22),
  }

  const props = {
    sanctuary: bakeSprite(sanctuarySpriteRows, {
      o: '#0c0814',
      s: '#2b2338',
      S: '#4a3d61',
      g: '#c79f61',
      G: '#f7dfa8',
    }, 8, 12),
    altar: bakeSprite(altarSpriteRows, {
      o: '#0c0814',
      s: '#291c30',
      S: '#473152',
      r: '#9e2a4d',
      R: '#ff668c',
    }, 8, 11),
    pedestal: bakeSprite(pickupPedestalRows, {
      o: '#0c0814',
      s: '#231d30',
      S: '#413757',
      g: '#9b8359',
    }, 7, 5),
    lectern: bakeSprite(lecternSpriteRows, {
      o: '#0c0814',
      s: '#261f33',
      S: '#453a5c',
      p: '#c9b8a3',
      P: '#f0e4d0',
      r: '#8a68a6',
    }, 7, 9),
    leverClosed: bakeSprite(leverClosedRows, {
      o: '#0c0814',
      m: '#4e393f',
      M: '#7a5c5e',
      g: '#c97b6d',
      G: '#ff9685',
    }, 6, 8),
    leverOpen: bakeSprite(leverOpenRows, {
      o: '#0c0814',
      m: '#2c4c4a',
      M: '#4f7d78',
      g: '#7fd9c4',
      G: '#c8fff0',
    }, 8, 8),
    ferryStele: bakeSprite(ferrySteleRows, {
      o: '#081221',
      b: '#233b54',
      M: '#4a6e8f',
      L: '#88b3d4',
      w: '#e8f7ff',
    }, 8, 15),
  }

  cachedWorldBank = { knight, mage, warden, props }
  return cachedWorldBank
}

// ---- Dynamic Enemy Weapons / Implements ----

export function drawKnightWeapon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  facing: number,
  signal: 'blue' | 'red' | null,
  phase: string,
  time: number,
): void {
  const dir = direction(facing)
  const perp = { x: -dir.y, y: dir.x }
  const handX = x + dir.x * 6 + perp.x * 4
  const handY = y - 9 + dir.y * 4 + perp.y * 2

  const swing = phase === 'windup' ? -0.95 : phase === 'recovery' ? 0.65 : 0
  const wDir = direction(facing + swing)
  const wPerp = { x: -wDir.y, y: wDir.x }

  const hiltX = handX - wDir.x * 3
  const hiltY = handY - wDir.y * 3
  const tipX = handX + wDir.x * (signal === 'red' ? 14 : 15)
  const tipY = handY + wDir.y * (signal === 'red' ? 14 : 15)

  const bladeOuter = signal === 'blue' ? PALETTE.signalBlue
    : signal === 'red' ? PALETTE.signalRed : '#8795b3'
  const bladeCore = signal === 'blue' ? PALETTE.signalBlueCore
    : signal === 'red' ? PALETTE.signalRedCore : '#d8e2f5'

  drawPixelLine(ctx, hiltX, hiltY, tipX, tipY, '#0a0712', 4)
  drawPixelLine(ctx, handX, handY, tipX, tipY, bladeOuter, 2)
  drawPixelLine(ctx, handX + wDir.x * 2, handY + wDir.y * 2, tipX, tipY, bladeCore, 1)
  // Crossguard
  drawPixelLine(ctx, handX - wPerp.x * 3, handY - wPerp.y * 3, handX + wPerp.x * 3, handY + wPerp.y * 3, '#a68c5d', 1)

  if (signal) {
    const pulse = 2 + Math.floor(Math.sin(time * 20) + 1)
    drawPixelSpark(ctx, tipX, tipY, pulse, bladeOuter, '#ffffff')
  }
}

export function drawMageCenser(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  facing: number,
  winding: boolean,
  time: number,
): void {
  const dir = direction(facing)
  const perp = { x: -dir.y, y: dir.x }
  const bob = Math.sin(time * 5.2 + x * 0.1) * 1.8
  const ox = x + dir.x * 8 + perp.x * 5
  const oy = y - 13 + dir.y * 4 + bob

  // Hovering wax candle & brass ring
  ctx.fillStyle = '#0a0712'
  ctx.fillRect(Math.round(ox) - 2, Math.round(oy) - 1, 5, 6)
  ctx.fillStyle = '#e8dfcc'
  ctx.fillRect(Math.round(ox) - 1, Math.round(oy), 3, 4)
  ctx.fillStyle = '#c7a46b'
  ctx.fillRect(Math.round(ox) - 2, Math.round(oy) + 4, 5, 1)

  // Cold-blue candle flame
  const flameSize = winding ? 3 + (Math.sin(time * 24) > 0 ? 1 : 0) : 2
  drawPixelSpark(ctx, ox, oy - 2, flameSize, PALETTE.signalBlue, winding ? '#ffffff' : PALETTE.signalBlueCore)
  if (winding) {
    drawPixelDiamond(ctx, ox, oy - 2, 2, PALETTE.signalBlueCore, '#ffffff')
  }
}

export function drawWardenHalberd(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  facing: number,
  signal: 'blue' | 'red' | null,
  phase: string,
  time: number,
): void {
  const dir = direction(facing)
  const perp = { x: -dir.y, y: dir.x }
  const handX = x + dir.x * 7 + perp.x * 6
  const handY = y - 11 + dir.y * 5 + perp.y * 2

  const swing = phase === 'windup' ? (signal === 'red' ? -0.15 : -0.88)
    : phase === 'lunge' ? 0
      : phase === 'follow-up' ? 0.82
        : phase === 'recovery' ? 0.55 : -0.15
  const hDir = direction(facing + swing)
  const hPerp = { x: -hDir.y, y: hDir.x }

  const tailX = handX - hDir.x * 9
  const tailY = handY - hDir.y * 9
  const headX = handX + hDir.x * 16
  const headY = handY + hDir.y * 16

  const glow = signal === 'blue' ? PALETTE.signalBlue
    : signal === 'red' ? PALETTE.signalRed : '#d4ab74'
  const core = signal === 'blue' ? PALETTE.signalBlueCore
    : signal === 'red' ? PALETTE.signalRedCore : '#fff0cc'

  // Long heavy gilded polearm shaft
  drawPixelLine(ctx, tailX, tailY, headX, headY, '#090610', 3)
  drawPixelLine(ctx, tailX, tailY, headX, headY, '#75533e', 1)

  // Glaive/Halberd crescent head & spear tip
  const spearX = headX + hDir.x * 5
  const spearY = headY + hDir.y * 5
  const axeX = headX + hPerp.x * 5 - hDir.x * 2
  const axeY = headY + hPerp.y * 5 - hDir.y * 2

  drawPixelLine(ctx, headX, headY, spearX, spearY, '#090610', 4)
  drawPixelLine(ctx, headX, headY, axeX, axeY, '#090610', 4)
  drawPixelLine(ctx, headX, headY, spearX, spearY, glow, 2)
  drawPixelLine(ctx, headX, headY, axeX, axeY, glow, 2)
  drawPixelLine(ctx, headX, headY, spearX, spearY, core, 1)

  if (signal) {
    const spark = 3 + (Math.sin(time * 22) > 0 ? 1 : 0)
    drawPixelSpark(ctx, spearX, spearY, spark, glow, '#ffffff')
  } else {
    drawPixelSpark(ctx, headX, headY, 1, '#f7dfa8')
  }
}

export { stampSprite }
