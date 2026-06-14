const fs = require("fs");
const path = require("path");

function loadSharp() {
  try {
    return require("sharp");
  } catch {
    return require("/Users/xuanyuzhou/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/sharp");
  }
}

const sharp = loadSharp();
const outDir = path.join(__dirname, "..", "public", "assets");

const dishes = [
  ["dish-beef-noodle.png", "招牌牛肉面", "#b45309", "#fbbf24", "noodle"],
  ["dish-chicken-rice.png", "照烧鸡腿饭", "#92400e", "#fde68a", "rice"],
  ["dish-pork-set.png", "黑椒猪排套餐", "#7c2d12", "#fed7aa", "plate"],
  ["dish-salad.png", "牛油果鸡胸沙拉", "#15803d", "#bbf7d0", "salad"],
  ["dish-fries.png", "海盐薯条", "#ca8a04", "#fef08a", "fries"],
  ["dish-pudding.png", "焦糖布丁", "#a16207", "#fde68a", "pudding"],
  ["drink-lemon-tea.png", "手打柠檬茶", "#65a30d", "#d9f99d", "drink"],
  ["drink-latte.png", "燕麦拿铁", "#854d0e", "#f5e8d2", "coffee"]
];

function shape(kind, primary, secondary) {
  const commonShadow = `<ellipse cx="180" cy="232" rx="104" ry="18" fill="rgba(15,23,42,0.18)"/>`;
  if (kind === "noodle") {
    return `
      ${commonShadow}
      <ellipse cx="180" cy="190" rx="116" ry="62" fill="${primary}"/>
      <ellipse cx="180" cy="178" rx="94" ry="42" fill="${secondary}"/>
      <path d="M112 178c18 22 42 22 60 0s42-22 60 0" fill="none" stroke="#fff7ed" stroke-width="10" stroke-linecap="round"/>
      <circle cx="148" cy="166" r="16" fill="#991b1b"/>
      <circle cx="205" cy="170" r="14" fill="#166534"/>
    `;
  }
  if (kind === "rice") {
    return `
      ${commonShadow}
      <rect x="84" y="126" width="192" height="104" rx="34" fill="#f8fafc"/>
      <path d="M96 168h168v38c0 26-22 48-48 48h-72c-26 0-48-22-48-48z" fill="${secondary}"/>
      <rect x="138" y="108" width="86" height="50" rx="18" fill="${primary}" transform="rotate(-8 181 133)"/>
      <path d="M146 130h74" stroke="#fef3c7" stroke-width="8" stroke-linecap="round"/>
    `;
  }
  if (kind === "plate") {
    return `
      ${commonShadow}
      <ellipse cx="180" cy="188" rx="120" ry="70" fill="#fff7ed"/>
      <ellipse cx="180" cy="188" rx="84" ry="44" fill="${secondary}"/>
      <rect x="118" y="150" width="126" height="54" rx="22" fill="${primary}" transform="rotate(-8 181 177)"/>
      <circle cx="232" cy="160" r="22" fill="#facc15"/>
      <circle cx="232" cy="160" r="10" fill="#fefce8"/>
    `;
  }
  if (kind === "salad") {
    return `
      ${commonShadow}
      <ellipse cx="180" cy="192" rx="112" ry="62" fill="#f8fafc"/>
      <circle cx="136" cy="172" r="32" fill="${primary}"/>
      <circle cx="184" cy="162" r="34" fill="#84cc16"/>
      <circle cx="226" cy="184" r="30" fill="#22c55e"/>
      <rect x="142" y="188" width="78" height="28" rx="14" fill="#f8fafc" transform="rotate(-12 181 202)"/>
      <circle cx="205" cy="199" r="10" fill="#f97316"/>
    `;
  }
  if (kind === "fries") {
    return `
      ${commonShadow}
      <path d="M124 128h112l-16 116h-80z" fill="${primary}"/>
      <rect x="126" y="86" width="18" height="94" rx="8" fill="${secondary}" transform="rotate(-9 135 133)"/>
      <rect x="158" y="78" width="18" height="108" rx="8" fill="${secondary}" transform="rotate(4 167 132)"/>
      <rect x="192" y="88" width="18" height="96" rx="8" fill="${secondary}" transform="rotate(10 201 136)"/>
      <rect x="222" y="100" width="18" height="86" rx="8" fill="${secondary}" transform="rotate(15 231 143)"/>
    `;
  }
  if (kind === "pudding") {
    return `
      ${commonShadow}
      <path d="M112 164h136l-18 78H130z" fill="${secondary}"/>
      <ellipse cx="180" cy="162" rx="78" ry="30" fill="${primary}"/>
      <ellipse cx="180" cy="153" rx="56" ry="18" fill="#fef3c7"/>
      <path d="M130 172c26 18 74 18 100 0" fill="none" stroke="#92400e" stroke-width="8" stroke-linecap="round"/>
    `;
  }
  if (kind === "drink") {
    return `
      ${commonShadow}
      <path d="M128 96h104l-14 154h-76z" fill="${secondary}"/>
      <path d="M134 150h92l-9 96h-74z" fill="${primary}" opacity="0.9"/>
      <circle cx="164" cy="132" r="22" fill="#fef08a"/>
      <path d="M208 84l-28 96" stroke="#334155" stroke-width="8" stroke-linecap="round"/>
    `;
  }
  return `
    ${commonShadow}
    <rect x="128" y="92" width="104" height="154" rx="28" fill="${secondary}"/>
    <rect x="144" y="120" width="72" height="104" rx="18" fill="${primary}" opacity="0.92"/>
    <ellipse cx="180" cy="120" rx="44" ry="18" fill="#fff7ed"/>
    <path d="M160 116c10-14 28-14 40 0" fill="none" stroke="#92400e" stroke-width="7" stroke-linecap="round"/>
  `;
}

function svg(label, primary, secondary, kind) {
  return `
    <svg xmlns="http://www.w3.org/2000/svg" width="360" height="280" viewBox="0 0 360 280">
      <defs>
        <linearGradient id="bg" x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stop-color="#fff7ed"/>
          <stop offset="1" stop-color="#f8fafc"/>
        </linearGradient>
      </defs>
      <rect width="360" height="280" rx="32" fill="url(#bg)"/>
      <circle cx="306" cy="52" r="52" fill="${secondary}" opacity="0.58"/>
      ${shape(kind, primary, secondary)}
      <text x="180" y="44" text-anchor="middle" font-size="24" font-weight="800" font-family="Arial, sans-serif" fill="#111827">${label}</text>
    </svg>
  `;
}

async function main() {
  fs.mkdirSync(outDir, { recursive: true });
  await Promise.all(
    dishes.map(([filename, label, primary, secondary, kind]) =>
      sharp(Buffer.from(svg(label, primary, secondary, kind)))
        .png()
        .toFile(path.join(outDir, filename))
    )
  );
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
