import { getFighterVisualProfile } from '../../shared/fighterVisualProfiles.js';

interface PortraitVisualProfile {
  id: string;
  gender: 'male' | 'female';
  skinColor: string;
  hairColor: string;
  hairStyle: string;
  outfitStyle: string;
  topColor: string;
  innerColor: string;
  accentColor: string;
  faceDetail: string;
  beastArchetype: string;
  furPrimary: string;
  furSecondary: string;
  pattern: string;
  eyeGlowColor: string;
}

const portraitCanvasCache = new Map<string, HTMLCanvasElement>();
const portraitUrlCache = new Map<string, string>();

const INK = '#13080a';

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function parseHex(hex: string): [number, number, number] {
  const clean = (hex || '#cccccc').replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.slice(0, 6);
  const val = Number.parseInt(full, 16);
  if (Number.isNaN(val)) return [200, 180, 170];
  return [(val >> 16) & 255, (val >> 8) & 255, val & 255];
}

function shadeColor(hex: string, mult: number, warmShift = 0): string {
  const [r, g, b] = parseHex(hex);
  return `rgb(${clampByte(r * mult + warmShift)}, ${clampByte(g * mult - warmShift * 0.25)}, ${clampByte(
    b * mult - warmShift * 0.15
  )})`;
}

function mixHex(hexA: string, hexB: string, t: number): string {
  const [r1, g1, b1] = parseHex(hexA);
  const [r2, g2, b2] = parseHex(hexB);
  return `rgb(${clampByte(r1 + (r2 - r1) * t)}, ${clampByte(g1 + (g2 - g1) * t)}, ${clampByte(
    b1 + (b2 - b1) * t
  )})`;
}

function fillAndInk(
  ctx: CanvasRenderingContext2D,
  fill: string,
  lineWidth = 3.2,
  stroke = INK
): void {
  ctx.fillStyle = fill;
  ctx.fill();
  if (lineWidth > 0) {
    ctx.lineWidth = lineWidth;
    ctx.strokeStyle = stroke;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
  }
}

function drawAnimeBackdrop(
  ctx: CanvasRenderingContext2D,
  p: PortraitVisualProfile,
  isBeast: boolean
): void {
  const w = 256;
  const h = 256;
  const auraCol = isBeast ? p.eyeGlowColor || '#f59e0b' : p.accentColor || '#c41e1a';

  // Deep arcade cel background gradient
  const bg = ctx.createRadialGradient(132, 116, 18, 128, 128, 175);
  bg.addColorStop(0, isBeast ? mixHex('#24080a', auraCol, 0.42) : mixHex('#1e1114', p.topColor, 0.28));
  bg.addColorStop(0.62, '#130b0d');
  bg.addColorStop(1, '#080506');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Classic 90s anime diagonal action speedlines
  ctx.save();
  ctx.translate(128, 128);
  ctx.rotate(-0.38);
  for (let i = -150; i <= 150; i += 14) {
    const thick = (Math.abs(i) % 28 === 0 ? 3.5 : 1.4) * (isBeast ? 1.35 : 0.85);
    ctx.fillStyle =
      Math.abs(i) % 42 === 0
        ? isBeast
          ? `${auraCol}44`
          : 'rgba(212, 161, 58, 0.14)'
        : 'rgba(255, 240, 220, 0.06)';
    ctx.fillRect(-190, i, 380, thick);
  }
  ctx.restore();

  // Faint Beast Spirit crest / claw slash behind character
  ctx.save();
  ctx.strokeStyle = isBeast ? `${auraCol}88` : `${auraCol}33`;
  ctx.lineWidth = isBeast ? 7 : 5;
  ctx.lineCap = 'round';
  for (let k = -1; k <= 1; k += 1) {
    ctx.beginPath();
    ctx.moveTo(42 + k * 24, 34);
    ctx.quadraticCurveTo(128 + k * 18, 120, 206 + k * 22, 226);
    ctx.stroke();
  }
  ctx.restore();
}

function drawAnimeShouldersAndCollar(
  ctx: CanvasRenderingContext2D,
  p: PortraitVisualProfile,
  isBeast: boolean
): void {
  const mainCol = isBeast ? p.furPrimary : p.topColor;
  const shadowCol = shadeColor(mainCol, 0.62, 14);
  const innerCol = isBeast ? p.furSecondary : p.innerColor;
  const skinBase = isBeast ? p.furPrimary : p.skinColor;
  const skinShadow = shadeColor(skinBase, 0.72, 24);

  // Broad 3/4 anime shoulders & jacket/fur bust
  ctx.beginPath();
  ctx.moveTo(18, 256);
  ctx.lineTo(30, 198);
  ctx.quadraticCurveTo(68, 174, 102, 172);
  ctx.lineTo(164, 174);
  ctx.quadraticCurveTo(208, 182, 234, 214);
  ctx.lineTo(244, 256);
  ctx.closePath();
  fillAndInk(ctx, mainCol, 3.8);

  // Left cel shadow block across shoulder
  ctx.beginPath();
  ctx.moveTo(18, 256);
  ctx.lineTo(30, 198);
  ctx.quadraticCurveTo(62, 178, 96, 174);
  ctx.lineTo(106, 256);
  ctx.closePath();
  ctx.fillStyle = shadowCol;
  ctx.fill();

  // Inner chest V-neck / undershirt / beast chest fur
  ctx.beginPath();
  ctx.moveTo(96, 172);
  ctx.lineTo(136, 238);
  ctx.lineTo(168, 174);
  ctx.closePath();
  fillAndInk(ctx, innerCol, 2.8);

  // Muscular anime neck (3/4 angle facing right)
  ctx.beginPath();
  ctx.moveTo(96, 142);
  ctx.lineTo(92, 184);
  ctx.quadraticCurveTo(128, 200, 156, 182);
  ctx.lineTo(150, 144);
  ctx.closePath();
  fillAndInk(ctx, skinBase, 3.2);

  // Cel cast-shadow under jaw onto neck
  ctx.beginPath();
  ctx.moveTo(95, 145);
  ctx.lineTo(93, 174);
  ctx.quadraticCurveTo(126, 178, 151, 160);
  ctx.lineTo(150, 145);
  ctx.closePath();
  ctx.fillStyle = skinShadow;
  ctx.fill();

  // Popped high anime fighter collar / lapels
  if (!isBeast) {
    ctx.beginPath();
    ctx.moveTo(76, 196);
    ctx.lineTo(84, 154);
    ctx.lineTo(104, 174);
    ctx.lineTo(116, 224);
    ctx.closePath();
    fillAndInk(ctx, shadeColor(p.topColor, 1.08), 3.0);

    ctx.beginPath();
    ctx.moveTo(182, 198);
    ctx.lineTo(170, 156);
    ctx.lineTo(152, 176);
    ctx.lineTo(144, 224);
    ctx.closePath();
    fillAndInk(ctx, p.topColor, 3.0);

    // Collar metallic trim / dogtag / accent stripe
    ctx.strokeStyle = p.accentColor;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(85, 160);
    ctx.lineTo(111, 214);
    ctx.moveTo(169, 162);
    ctx.lineTo(147, 214);
    ctx.stroke();
  } else {
    // Jagged beast shoulder ruff
    ctx.beginPath();
    ctx.moveTo(54, 196);
    ctx.lineTo(74, 158);
    ctx.lineTo(92, 178);
    ctx.lineTo(112, 166);
    ctx.lineTo(132, 192);
    ctx.lineTo(156, 166);
    ctx.lineTo(178, 180);
    ctx.lineTo(194, 158);
    ctx.lineTo(212, 204);
    ctx.closePath();
    fillAndInk(ctx, p.furSecondary, 2.8);
  }
}

function drawAnimeEye(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  irisColor: string,
  browColor: string,
  tilt: number,
  isFemale: boolean,
  isBeastEye = false
): void {
  ctx.save();
  ctx.translate(cx, cy);

  // Sclera (crisp angular 90s anime eye polygon)
  ctx.beginPath();
  ctx.moveTo(-rx, 1);
  ctx.quadraticCurveTo(-rx * 0.35, -ry * 1.15, rx, -1);
  ctx.quadraticCurveTo(rx * 0.45, ry * 1.05, -rx * 0.85, ry * 0.78);
  ctx.closePath();
  ctx.fillStyle = isBeastEye ? '#16090b' : '#f8f5f0';
  ctx.fill();

  // Upper eyelid cel shadow across sclera
  if (!isBeastEye) {
    ctx.fillStyle = 'rgba(92, 72, 86, 0.28)';
    ctx.fillRect(-rx, -ry, rx * 2, ry * 0.65);
  }

  // Multi-layered anime iris
  ctx.save();
  ctx.clip();
  const irisX = rx * 0.1;
  const irisR = ry * (isFemale ? 0.96 : 0.86);

  ctx.beginPath();
  ctx.arc(irisX, 0, irisR, 0, Math.PI * 2);
  ctx.fillStyle = shadeColor(irisColor, 0.55);
  ctx.fill();

  ctx.beginPath();
  ctx.arc(irisX, 1.5, irisR * 0.78, 0, Math.PI * 2);
  ctx.fillStyle = irisColor;
  ctx.fill();

  // Bright lower iris crescent
  ctx.beginPath();
  ctx.arc(irisX, irisR * 0.28, irisR * 0.48, 0, Math.PI);
  ctx.fillStyle = shadeColor(irisColor, 1.45, 25);
  ctx.fill();

  // Pupil (vertical predator slit for beast, deep ink circle for human)
  ctx.fillStyle = isBeastEye ? '#fff7d6' : '#0b0608';
  ctx.beginPath();
  if (isBeastEye) {
    ctx.ellipse(irisX, 0, Math.max(2, irisR * 0.24), irisR * 0.82, 0, 0, Math.PI * 2);
  } else {
    ctx.arc(irisX, 0, irisR * 0.42, 0, Math.PI * 2);
  }
  ctx.fill();

  // Dual crisp white cel catchlights
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(irisX - irisR * 0.36, -irisR * 0.32, Math.max(2.1, irisR * 0.26), 0, Math.PI * 2);
  ctx.arc(irisX + irisR * 0.28, irisR * 0.3, Math.max(1.2, irisR * 0.14), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Thick inked upper eyelash wing + subtle lower lash line
  ctx.strokeStyle = INK;
  ctx.lineWidth = isFemale ? 3.8 : 3.3;
  ctx.beginPath();
  ctx.moveTo(-rx - 2, 2);
  ctx.quadraticCurveTo(-rx * 0.3, -ry * 1.18, rx + 2, -1);
  ctx.stroke();

  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(-rx * 0.72, ry * 0.78);
  ctx.quadraticCurveTo(rx * 0.35, ry * 0.96, rx * 0.92, 0);
  ctx.stroke();

  // Upper eyelid crease line
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = 'rgba(20, 8, 10, 0.55)';
  ctx.beginPath();
  ctx.moveTo(-rx * 0.75, -ry * 1.18);
  ctx.quadraticCurveTo(0, -ry * 1.52, rx * 0.8, -ry * 0.98);
  ctx.stroke();

  // Fierce angled anime eyebrow
  ctx.save();
  ctx.rotate(tilt);
  ctx.beginPath();
  ctx.moveTo(-rx * 1.12, -ry * 1.65);
  ctx.lineTo(rx * 0.25, -ry * 1.98);
  ctx.lineTo(rx * 1.16, -ry * 1.42);
  ctx.lineTo(rx * 0.2, -ry * 1.56);
  ctx.closePath();
  fillAndInk(ctx, browColor, 1.8);
  ctx.restore();

  ctx.restore();
}

function drawHumanHairBack(ctx: CanvasRenderingContext2D, p: PortraitVisualProfile): void {
  const base = p.hairColor;
  const dark = shadeColor(base, 0.65);

  if (p.hairStyle === 'ponytails' || p.hairStyle === 'miko' || p.hairStyle === 'braid') {
    ctx.beginPath();
    ctx.moveTo(64, 72);
    ctx.quadraticCurveTo(22, 118, 30, 206);
    ctx.lineTo(64, 184);
    ctx.lineTo(86, 134);
    ctx.closePath();
    fillAndInk(ctx, dark, 3.2);
  }
  if (p.hairStyle === 'ponytails') {
    ctx.beginPath();
    ctx.moveTo(176, 78);
    ctx.quadraticCurveTo(222, 116, 218, 194);
    ctx.lineTo(188, 178);
    ctx.lineTo(168, 128);
    ctx.closePath();
    fillAndInk(ctx, dark, 3.2);
  }
}

function drawHumanHairFront(ctx: CanvasRenderingContext2D, p: PortraitVisualProfile): void {
  if (p.hairStyle === 'monk') return;

  const base = p.hairColor;
  const shadow = shadeColor(base, 0.68, 10);
  const hi = shadeColor(base, 1.42, 22);

  if (p.hairStyle === 'hood') {
    // Classic shinobi hood & brow plate (Bakuryu)
    ctx.beginPath();
    ctx.moveTo(58, 146);
    ctx.quadraticCurveTo(50, 40, 130, 34);
    ctx.quadraticCurveTo(204, 42, 194, 138);
    ctx.lineTo(176, 98);
    ctx.lineTo(84, 96);
    ctx.closePath();
    fillAndInk(ctx, p.topColor, 3.5);

    ctx.fillStyle = p.accentColor;
    ctx.fillRect(84, 84, 92, 13);
    ctx.strokeRect(84, 84, 92, 13);
    return;
  }

  // Main spiky/layered 90s anime hair silhouette
  ctx.beginPath();
  if (p.hairStyle === 'spiky' || p.hairStyle === 'mohawk') {
    ctx.moveTo(64, 122);
    ctx.lineTo(48, 86);
    ctx.lineTo(74, 76);
    ctx.lineTo(66, 38);
    ctx.lineTo(104, 52);
    ctx.lineTo(126, 18);
    ctx.lineTo(150, 48);
    ctx.lineTo(188, 26);
    ctx.lineTo(180, 64);
    ctx.lineTo(212, 62);
    ctx.lineTo(188, 98);
    ctx.lineTo(176, 86);
    // Bang spikes across forehead
    ctx.lineTo(164, 114);
    ctx.lineTo(150, 88);
    ctx.lineTo(132, 122);
    ctx.lineTo(118, 90);
    ctx.lineTo(98, 118);
    ctx.lineTo(86, 94);
    ctx.closePath();
  } else {
    // Sleek / wavy / bob / miko / slick / ponytail bangs
    ctx.moveTo(62, 134);
    ctx.quadraticCurveTo(54, 44, 128, 34);
    ctx.quadraticCurveTo(198, 42, 192, 124);
    ctx.lineTo(178, 92);
    ctx.lineTo(160, 116);
    ctx.lineTo(146, 88);
    ctx.lineTo(126, 118);
    ctx.lineTo(110, 88);
    ctx.lineTo(86, 116);
    ctx.closePath();
  }
  fillAndInk(ctx, base, 3.4);

  // Left hair shadow plane
  ctx.save();
  ctx.clip();
  ctx.fillStyle = shadow;
  ctx.fillRect(40, 14, 62, 130);

  // Iconic 90s anime zig-zag angel-ring hair specular band
  ctx.beginPath();
  ctx.moveTo(76, 68);
  ctx.lineTo(96, 56);
  ctx.lineTo(106, 70);
  ctx.lineTo(130, 54);
  ctx.lineTo(142, 68);
  ctx.lineTo(168, 56);
  ctx.lineTo(178, 68);
  ctx.lineTo(162, 74);
  ctx.lineTo(140, 62);
  ctx.lineTo(128, 76);
  ctx.lineTo(104, 64);
  ctx.lineTo(86, 76);
  ctx.closePath();
  ctx.fillStyle = hi;
  ctx.fill();
  ctx.restore();

  // Tophat for Greg
  if (p.hairStyle === 'tophat') {
    ctx.beginPath();
    ctx.ellipse(128, 48, 68, 13, -0.06, 0, Math.PI * 2);
    fillAndInk(ctx, '#1b1718', 3.0);
    ctx.beginPath();
    ctx.moveTo(84, 46);
    ctx.lineTo(90, 6);
    ctx.lineTo(166, 6);
    ctx.lineTo(172, 46);
    ctx.closePath();
    fillAndInk(ctx, '#241e20', 3.0);
    ctx.fillStyle = p.accentColor;
    ctx.fillRect(87, 34, 82, 10);
  }
}

function drawHumanAnimeHead(ctx: CanvasRenderingContext2D, p: PortraitVisualProfile): void {
  const isFem = p.gender === 'female';
  const skin = p.skinColor;
  const skinShadow = shadeColor(skin, 0.78, 22);
  const skinHi = shadeColor(skin, 1.12, 8);

  drawHumanHairBack(ctx, p);

  // Left visible anime ear (3/4 view facing right)
  ctx.beginPath();
  ctx.ellipse(76, 120, 10, 18, -0.16, 0, Math.PI * 2);
  fillAndInk(ctx, skinShadow, 2.8);

  // Sculpted 3/4 Seinen Anime Jaw & Cranium
  ctx.beginPath();
  ctx.moveTo(76, 84);
  ctx.quadraticCurveTo(74, 46, 130, 46);
  ctx.quadraticCurveTo(184, 48, 182, 98);
  ctx.lineTo(180, 128);
  ctx.quadraticCurveTo(176, 154, isFem ? 142 : 146, 174);
  ctx.lineTo(isFem ? 132 : 126, 176);
  ctx.quadraticCurveTo(92, 166, 80, 138);
  ctx.closePath();
  fillAndInk(ctx, skin, 3.3);

  // Crisp left-cheek & brow cel shadow plane
  ctx.beginPath();
  ctx.moveTo(77, 86);
  ctx.lineTo(104, 92);
  ctx.lineTo(98, 134);
  ctx.lineTo(128, 174);
  ctx.quadraticCurveTo(92, 165, 80, 138);
  ctx.closePath();
  ctx.fillStyle = skinShadow;
  ctx.fill();

  // Cheekbone & nose-bridge cel highlight
  ctx.fillStyle = skinHi;
  ctx.beginPath();
  ctx.ellipse(164, 126, 9, 5, -0.2, 0, Math.PI * 2);
  ctx.fill();

  // Sharp 90s anime nose wedge & shadow triangle
  ctx.beginPath();
  ctx.moveTo(146, 106);
  ctx.lineTo(156, 132);
  ctx.lineTo(142, 136);
  ctx.closePath();
  ctx.fillStyle = skinShadow;
  ctx.fill();

  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(147, 108);
  ctx.lineTo(156, 132);
  ctx.lineTo(145, 135);
  ctx.stroke();

  // Determined anime mouth / smirk
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(122, 153);
  ctx.quadraticCurveTo(139, 149, 154, 153);
  ctx.stroke();
  ctx.strokeStyle = shadeColor(skin, 0.65, 18);
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.moveTo(132, 160);
  ctx.lineTo(143, 160);
  ctx.stroke();

  // Anime Eyes (3/4 perspective: near left eye wider, far right eye slightly foreshortened)
  const irisColor =
    p.id === 'cronos'
      ? '#14b8a6'
      : p.id === 'xion' || p.id === 'shenlong'
      ? '#dc2626'
      : isFem
      ? '#2563eb'
      : '#b45309';
  drawAnimeEye(ctx, 114, 112, 16, isFem ? 10.5 : 8.8, irisColor, p.hairColor, 0.14, isFem, false);
  drawAnimeEye(ctx, 162, 112, 13, isFem ? 10.0 : 8.4, irisColor, p.hairColor, -0.14, isFem, false);

  // Canon facial markings
  if (p.faceDetail === 'xScar') {
    ctx.strokeStyle = '#b91c1c';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(100, 128);
    ctx.lineTo(118, 146);
    ctx.moveTo(118, 128);
    ctx.lineTo(100, 146);
    ctx.stroke();
  } else if (p.faceDetail === 'eyepatch') {
    ctx.fillStyle = '#181416';
    ctx.beginPath();
    ctx.ellipse(114, 112, 19, 13, 0.08, 0, Math.PI * 2);
    fillAndInk(ctx, '#181416', 2.4);
    ctx.strokeStyle = '#181416';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(76, 96);
    ctx.lineTo(182, 120);
    ctx.stroke();
  } else if (p.faceDetail === 'cyberVisor') {
    ctx.beginPath();
    ctx.moveTo(90, 100);
    ctx.lineTo(184, 100);
    ctx.lineTo(178, 124);
    ctx.lineTo(96, 124);
    ctx.closePath();
    fillAndInk(ctx, p.eyeGlowColor || '#2dd4bf', 2.8);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fillRect(98, 104, 76, 5);
  } else if (p.faceDetail === 'mask') {
    ctx.beginPath();
    ctx.moveTo(80, 126);
    ctx.lineTo(148, 122);
    ctx.lineTo(181, 128);
    ctx.lineTo(174, 156);
    ctx.lineTo(138, 178);
    ctx.lineTo(88, 156);
    ctx.closePath();
    fillAndInk(ctx, '#171e2e', 3.0);
  } else if (p.faceDetail === 'tattoos') {
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.arc(140, 86, 6, 0, Math.PI * 2);
    ctx.fill();
  }

  drawHumanHairFront(ctx, p);
}

function drawBeastAnimeHead(ctx: CanvasRenderingContext2D, p: PortraitVisualProfile): void {
  const fur = p.furPrimary;
  const furDark = shadeColor(fur, 0.58, 10);
  const furSec = p.furSecondary;
  const glow = p.eyeGlowColor || '#ef4444';
  const arch = p.beastArchetype;

  // Lion mane / dorsal fur halo behind head
  if (p.id === 'gado' || arch === 'lupine' || arch === 'feline' || arch === 'chimera') {
    ctx.beginPath();
    for (let i = 0; i < 16; i += 1) {
      const ang = (i / 16) * Math.PI * 2;
      const rad = (i % 2 === 0 ? 92 : 68) * (p.id === 'gado' ? 1.12 : 0.96);
      const px = 124 + Math.cos(ang) * rad;
      const py = 114 + Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    fillAndInk(ctx, p.id === 'gado' ? furSec : furDark, 3.2);
  }

  // Beast Ears / Horns
  if (arch === 'lagomorph') {
    for (const [ex, rot] of [
      [92, -0.22],
      [148, 0.16],
    ] as const) {
      ctx.save();
      ctx.translate(ex, 48);
      ctx.rotate(rot);
      ctx.beginPath();
      ctx.ellipse(0, 0, 16, 46, 0, 0, Math.PI * 2);
      fillAndInk(ctx, fur, 3.2);
      ctx.beginPath();
      ctx.ellipse(0, 4, 8, 32, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#fda4af';
      ctx.fill();
      ctx.restore();
    }
  } else if (arch === 'beetle') {
    // Giant Heracles Beetle Y-Horn
    ctx.beginPath();
    ctx.moveTo(118, 68);
    ctx.lineTo(146, 10);
    ctx.lineTo(166, 8);
    ctx.lineTo(154, 34);
    ctx.lineTo(178, 22);
    ctx.lineTo(144, 76);
    ctx.closePath();
    fillAndInk(ctx, furSec, 3.4);
  } else if (arch === 'dragon' || arch === 'chimera' || arch === 'unborn') {
    for (const [hx, tx] of [
      [88, 52],
      [152, 196],
    ] as const) {
      ctx.beginPath();
      ctx.moveTo(hx, 66);
      ctx.lineTo(tx, 14);
      ctx.lineTo(hx + 22, 62);
      ctx.closePath();
      fillAndInk(ctx, furSec, 3.2);
    }
  } else {
    // Sharp pointed predator / bat / wolf / tiger ears
    const earH = arch === 'chiroptera' ? 14 : 26;
    ctx.beginPath();
    ctx.moveTo(70, 82);
    ctx.lineTo(52, earH);
    ctx.lineTo(106, 62);
    ctx.closePath();
    fillAndInk(ctx, fur, 3.2);

    ctx.beginPath();
    ctx.moveTo(146, 62);
    ctx.lineTo(184, earH + 4);
    ctx.lineTo(176, 84);
    ctx.closePath();
    fillAndInk(ctx, fur, 3.2);
  }

  // Fierce 3/4 Beast Cranium & Snarling Muzzle
  ctx.beginPath();
  ctx.moveTo(64, 96);
  ctx.quadraticCurveTo(68, 46, 130, 48);
  ctx.quadraticCurveTo(178, 50, 184, 92);
  // Projecting predator snout / beak facing right
  ctx.lineTo(216, 114);
  ctx.lineTo(210, 138);
  ctx.lineTo(168, 144);
  // Open snarling lower jaw
  ctx.lineTo(198, 158);
  ctx.lineTo(184, 176);
  ctx.quadraticCurveTo(126, 184, 76, 152);
  ctx.closePath();
  fillAndInk(ctx, fur, 3.6);

  // Left cel shadow across beast skull
  ctx.beginPath();
  ctx.moveTo(64, 96);
  ctx.lineTo(112, 92);
  ctx.lineTo(104, 146);
  ctx.lineTo(138, 176);
  ctx.quadraticCurveTo(92, 172, 76, 152);
  ctx.closePath();
  ctx.fillStyle = furDark;
  ctx.fill();

  // Lighter muzzle bridge & jaw trim
  ctx.beginPath();
  ctx.moveTo(148, 112);
  ctx.lineTo(214, 115);
  ctx.lineTo(209, 137);
  ctx.lineTo(152, 140);
  ctx.closePath();
  ctx.fillStyle = furSec;
  ctx.fill();

  // Tiger stripes / Leopard spots on beast face
  if (p.pattern === 'tigerStripes') {
    ctx.fillStyle = '#141112';
    for (let sy = 72; sy <= 136; sy += 20) {
      ctx.beginPath();
      ctx.moveTo(68, sy);
      ctx.lineTo(108, sy + 7);
      ctx.lineTo(72, sy + 13);
      ctx.closePath();
      ctx.fill();
    }
  } else if (p.pattern === 'leopardRosettes') {
    ctx.strokeStyle = '#181314';
    ctx.lineWidth = 2.6;
    for (const [rx, ry] of [
      [86, 84],
      [96, 130],
      [130, 72],
    ]) {
      ctx.beginPath();
      ctx.arc(rx, ry, 7, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Snarling mouth interior & sharp white anime fangs
  ctx.beginPath();
  ctx.moveTo(142, 138);
  ctx.lineTo(206, 137);
  ctx.lineTo(194, 160);
  ctx.lineTo(144, 154);
  ctx.closePath();
  fillAndInk(ctx, '#2a070b', 2.4);

  ctx.fillStyle = '#fffdf7';
  for (const fx of [154, 172, 190]) {
    ctx.beginPath();
    ctx.moveTo(fx, 138);
    ctx.lineTo(fx + 6, 152);
    ctx.lineTo(fx + 11, 138);
    ctx.closePath();
    ctx.fill();
  }

  // Black predator nose tip
  if (arch !== 'avian' && arch !== 'beetle') {
    ctx.beginPath();
    ctx.moveTo(204, 113);
    ctx.lineTo(218, 115);
    ctx.lineTo(212, 126);
    ctx.closePath();
    ctx.fillStyle = '#120c0e';
    ctx.fill();
  }

  // Blazing Beast Eyes + Anime Energy Flare Trail
  drawAnimeEye(ctx, 120, 102, 16, 8.5, glow, furDark, 0.22, false, true);
  drawAnimeEye(ctx, 166, 101, 12, 7.8, glow, furDark, -0.18, false, true);

  // Glowing anime eye-streak flare
  ctx.save();
  ctx.strokeStyle = glow;
  ctx.lineWidth = 3.2;
  ctx.shadowColor = glow;
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.moveTo(92, 96);
  ctx.lineTo(122, 101);
  ctx.lineTo(74, 84);
  ctx.stroke();
  ctx.restore();
}

/**
 * Returns a cached 256x256 offscreen canvas containing the fighter's detailed Classic 90s Anime Portrait.
 */
export function getAnimePortraitCanvas(
  fighterId: string,
  isBeast: boolean
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const cleanId = fighterId === 'bakuryu2' ? 'bakuryu' : fighterId || 'yugo';
  const key = `${cleanId}:${isBeast ? 'beast' : 'human'}`;
  const cached = portraitCanvasCache.get(key);
  if (cached) return cached;

  const profile = getFighterVisualProfile(cleanId) as PortraitVisualProfile;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  drawAnimeBackdrop(ctx, profile, isBeast);
  drawAnimeShouldersAndCollar(ctx, profile, isBeast);
  if (isBeast) {
    drawBeastAnimeHead(ctx, profile);
  } else {
    drawHumanAnimeHead(ctx, profile);
  }

  // Crisp inner arcade cel frame border
  ctx.strokeStyle = isBeast ? profile.eyeGlowColor || '#f59e0b' : 'rgba(212, 161, 58, 0.55)';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 252, 252);

  portraitCanvasCache.set(key, canvas);
  return canvas;
}

/**
 * Returns a cached PNG data URL for React `<img>` avatars.
 */
export function getAnimePortraitDataUrl(fighterId: string, isBeast = false): string {
  const cleanId = fighterId === 'bakuryu2' ? 'bakuryu' : fighterId || 'yugo';
  const key = `${cleanId}:${isBeast ? 'beast' : 'human'}`;
  const existing = portraitUrlCache.get(key);
  if (existing) return existing;
  const canvas = getAnimePortraitCanvas(cleanId, isBeast);
  if (!canvas) return '';
  const url = canvas.toDataURL('image/png');
  portraitUrlCache.set(key, url);
  return url;
}
