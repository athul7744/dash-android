// Draws every copy of Dash's icon: four outlined tiles that make a D, white on blue.
// Run after changing the glyph: `node scripts/generate-app-icon.mjs`
import { writeFileSync } from "node:fs";
import sharp from "sharp";

const FROM = "#3b69f2", TO = "#1f46c4";
// On a 24 grid, 3 to 21, stroke 2. The right-hand tiles' outer corners round the D.
const TILES = [
  "M4,3h5a1,1 0 0 1 1,1v7a1,1 0 0 1 -1,1h-5a1,1 0 0 1 -1,-1v-7a1,1 0 0 1 1,-1z",
  "M15,3h2a4,4 0 0 1 4,4a1,1 0 0 1 -1,1h-5a1,1 0 0 1 -1,-1v-3a1,1 0 0 1 1,-1z",
  "M15,12h5a1,1 0 0 1 1,1v3a5,5 0 0 1 -5,5h-1a1,1 0 0 1 -1,-1v-7a1,1 0 0 1 1,-1z",
  "M4,16h5a1,1 0 0 1 1,1v3a1,1 0 0 1 -1,1h-5a1,1 0 0 1 -1,-1v-3a1,1 0 0 1 1,-1z",
];
const GLYPH = TILES.join(" ");
const STROKE = 2.3;

const svg = (corner = 96, scale = 14.4) => {
  const at = +(256 - 12 * scale).toFixed(2);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="blue" x1="0" y1="0" x2="1" y2="1">
      <stop stop-color="${FROM}"/>
      <stop offset="1" stop-color="${TO}"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="${corner}" fill="url(#blue)"/>
  <path transform="translate(${at} ${at}) scale(${scale})" fill="none" stroke="#fff" stroke-width="${STROKE}" stroke-linejoin="round" d="${GLYPH}"/>
</svg>
`;
};
const png = (size, source = svg()) => sharp(Buffer.from(source), { density: Math.max(72, (size / 512) * 144) }).resize(size, size).png({ compressionLevel: 9 }).toBuffer();

const vector = (size, body) => `<?xml version="1.0" encoding="utf-8"?>
<!-- The glyph of Dash's icon. Written by web/scripts/generate-app-icon.mjs. -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="${size}dp"
    android:height="${size}dp"
    android:viewportWidth="${size}"
    android:viewportHeight="${size}">
${body}
</vector>
`;
const path = (stroke, pad) => `${pad}<path
${pad}    android:pathData="${GLYPH}"
${pad}    android:strokeColor="#FFFFFF"
${pad}    android:strokeLineCap="round"
${pad}    android:strokeLineJoin="round"
${pad}    android:strokeWidth="${stroke}" />`;

const RES = "../android/app/src/main/res";
// A launcher shows the middle 72 of 108dp, and cuts it to its own shape.
const SCALE = 2.025;
const move = +(54 - 12 * SCALE).toFixed(3);
writeFileSync(`${RES}/drawable/ic_launcher_foreground.xml`, vector(108, `    <group
        android:scaleX="${SCALE}"
        android:scaleY="${SCALE}"
        android:translateX="${move}"
        android:translateY="${move}">
${path(STROKE, "        ")}
    </group>`));
writeFileSync(`${RES}/drawable/ic_notification.xml`, vector(24, path(2, "    ")));
writeFileSync(`${RES}/drawable/ic_launcher_background.xml`, `<?xml version="1.0" encoding="utf-8"?>
<!-- Written by web/scripts/generate-app-icon.mjs. The full layer is 108dp and 72 of it show, so the ends lie outside. -->
<shape xmlns:android="http://schemas.android.com/apk/res/android">
    <gradient
        android:angle="315"
        android:startColor="${FROM}"
        android:endColor="${TO}" />
</shape>
`);
for (const [density, size] of Object.entries({ mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 })) {
  writeFileSync(`${RES}/mipmap-${density}/ic_launcher.png`, await png(size));
  writeFileSync(`${RES}/mipmap-${density}/ic_launcher_round.png`, await png(size, svg(256, 13)));
}

writeFileSync("public/icon.svg", svg());
writeFileSync("src/app/icon.svg", svg());
for (const size of [192, 512]) writeFileSync(`public/icon-${size}x${size}.png`, await png(size));

// An .ico is a short table, then the PNGs.
const sizes = [16, 32, 48];
const images = await Promise.all(sizes.map((size) => png(size)));
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(sizes.length, 4);
let offset = head.length;
sizes.forEach((size, i) => {
  const at = 6 + 16 * i;
  head[at] = head[at + 1] = size;
  head.writeUInt16LE(1, at + 4);
  head.writeUInt16LE(32, at + 6);
  head.writeUInt32LE(images[i].length, at + 8);
  head.writeUInt32LE(offset, at + 12);
  offset += images[i].length;
});
writeFileSync("src/app/favicon.ico", Buffer.concat([head, ...images]));
