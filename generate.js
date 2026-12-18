// generate.js
// Builds an animated "F1 car races across your contribution graph" SVG.
// Usage: node generate.js <github_username> <output_path> [theme]
//   theme = "dark" | "light"   (default: dark)
//
// Requires env var GH_TOKEN (a PAT with read:user scope) to pull real
// contribution data from the GitHub GraphQL API. If GH_TOKEN is not set,
// falls back to deterministic mock data so the script can still be
// previewed/tested without a token.

const [, , usernameArg, outPathArg, themeArg] = process.argv;
const username = usernameArg || process.env.GH_USERNAME || "octocat";
const outPath = outPathArg || "dist/f1-track-dark.svg";
const theme = themeArg || "dark";

const CELL = 11;
const GAP = 4;
const STEP = CELL + GAP;
const MARGIN_LEFT = 42;
const MARGIN_TOP = 52;
const MARGIN_RIGHT = 30;
const MARGIN_BOTTOM = 26;
const ROWS = 7;
const LAP_SECONDS = 22;
const BAR_HEIGHT = 7;
const BAR_GAP = 17;

const PALETTES = {
  dark: {
    bg: "#080c16",
    grid: "#111a2b",
    levels: ["#111a2b", "#173d73", "#2454a6", "#653ee8", "#ff42c6"],
    halo: "#0c1220",
    text: "#a9bad4",
    accent: "#63e6ff",
    car: "#ff42c6",
    track: "#20314d",
  },
  light: {
    bg: "#f5f7ff",
    grid: "#e5e9f5",
    levels: ["#e5e9f5", "#c5d2ff", "#98aaff", "#7185f3", "#d82eb4"],
    halo: "#dce2f2",
    text: "#414c68",
    accent: "#5148d8",
    car: "#d82eb4",
    track: "#c8d0e5",
  },
};

async function fetchContributions(login) {
  const token = process.env.GH_TOKEN;
  if (!token) {
    return mockContributions();
  }
  const query = `
    query($login: String!) {
      user(login: $login) {
        contributionsCollection {
          contributionCalendar {
            weeks {
              contributionDays {
                contributionCount
                date
                weekday
              }
            }
          }
        }
      }
    }`;
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: {
      Authorization: `bearer ${token}`,
      "Content-Type": "application/json",
      "User-Agent": "f1-contribution-track",
    },
    body: JSON.stringify({ query, variables: { login } }),
  });
  if (!res.ok) {
    throw new Error(`GitHub API error: ${res.status} ${await res.text()}`);
  }
  const json = await res.json();
  if (json.errors) {
    throw new Error(`GitHub GraphQL error: ${JSON.stringify(json.errors)}`);
  }
  return json.data.user.contributionsCollection.contributionCalendar.weeks;
}

// Bold 5x7 dot-matrix bitmap font — classic proportions, wide enough to
// read clearly at 7 characters across a 53-column grid.
const FONT = {
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  8: ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
};
const LETTER_WIDTH = 5;

function mockContributions() {
  // Deterministic "BLAZEO8" pixel-art pattern in the mock/preview data, so
  // the placeholder (before a real GH_TOKEN is wired up) looks intentional
  // instead of random noise. Straight, upright letters — no slant.
  const word = "BLAZEO8".split("");
  const letterGap = 2;
  const totalLetterCols =
    word.length * LETTER_WIDTH + (word.length - 1) * letterGap;

  const totalWeeks = 53;
  const startCol = Math.floor((totalWeeks - totalLetterCols) / 2);

  // Build a lookup of every lit ("on") cell: col -> row -> true
  const lit = new Map();
  let col = startCol;
  for (const ch of word) {
    const rows = FONT[ch];
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < LETTER_WIDTH; c++) {
        if (rows[r][c] === "1") {
          lit.set(`${col + c}-${r}`, true);
        }
      }
    }
    col += LETTER_WIDTH + letterGap;
  }

  // A one-cell "halo" ring around the letters — every cell touching a lit
  // cell (including diagonally) that isn't itself lit gets flagged, so it
  // can be rendered darker than the rest of the grid. This is what makes
  // the letters pop against the busy background instead of any slanting.
  const halo = new Map();
  for (const key of lit.keys()) {
    const [c, r] = key.split("-").map(Number);
    for (let dc = -1; dc <= 1; dc++) {
      for (let dr = -1; dr <= 1; dr++) {
        if (dc === 0 && dr === 0) continue;
        const nc = c + dc;
        const nr = r + dr;
        if (nc < 0 || nc >= totalWeeks || nr < 0 || nr > 6) continue;
        const nkey = `${nc}-${nr}`;
        if (!lit.has(nkey)) halo.set(nkey, true);
      }
    }
  }

  const weeks = [];
  const firstDay = new Date(Date.UTC(2024, 11, 29));
  for (let w = 0; w < totalWeeks; w++) {
    const days = [];
    for (let d = 0; d < 7; d++) {
      const key = `${w}-${d}`;
      // Sentinel -1 marks a halo cell; handled specially in levelFor/render.
      const count = lit.has(key) ? 8 : halo.has(key) ? -1 : 0;
      const date = new Date(firstDay.getTime() + (w * 7 + d) * 86400000)
        .toISOString()
        .slice(0, 10);
      days.push({ contributionCount: count, weekday: d, date });
    }
    weeks.push({ contributionDays: days });
  }
  return weeks;
}

function levelFor(count) {
  if (count === -1) return "halo";
  if (count <= 0) return 0;
  if (count < 3) return 1;
  if (count < 6) return 2;
  if (count < 10) return 3;
  return 4;
}

function buildGrid(weeks) {
  const cols = weeks.length;
  const cells = [];
  const months = [];
  const monthNames = [
    "JAN",
    "FEB",
    "MAR",
    "APR",
    "MAY",
    "JUN",
    "JUL",
    "AUG",
    "SEP",
    "OCT",
    "NOV",
    "DEC",
  ];
  weeks.forEach((week, col) => {
    const firstOfMonth = week.contributionDays.find((day) =>
      day.date?.endsWith("-01")
    );
    if (firstOfMonth) {
      const month = Number(firstOfMonth.date.slice(5, 7)) - 1;
      months.push({ col, label: monthNames[month] });
    }
    week.contributionDays.forEach((day) => {
      const row = day.weekday;
      cells.push({
        col,
        row,
        level: levelFor(day.contributionCount),
      });
    });
  });
  return { cols, cells, months };
}

function cellX(col) {
  return MARGIN_LEFT + col * STEP;
}
function cellY(row) {
  return MARGIN_TOP + row * STEP;
}

// Boustrophedon path through the grid: down column 0, up column 1, down column 2, ...
// Returns both the raw [x,y] points (for the motion path) and an index
// lookup keyed by "col-row" so each cell can find its position along the
// route (used to time the "consumed as the car passes" fade effect).
function buildTrackPath(cols) {
  const points = [];
  const indexByCell = new Map();
  for (let col = 0; col < cols; col++) {
    const goingDown = col % 2 === 0;
    const rowOrder = goingDown
      ? [0, 1, 2, 3, 4, 5, 6]
      : [6, 5, 4, 3, 2, 1, 0];
    for (const row of rowOrder) {
      indexByCell.set(`${col}-${row}`, points.length);
      points.push([cellX(col) + CELL / 2, cellY(row) + CELL / 2]);
    }
  }

  const width = MARGIN_LEFT + cols * STEP + MARGIN_RIGHT;
  const height =
    MARGIN_TOP + ROWS * STEP + BAR_GAP + BAR_HEIGHT + MARGIN_BOTTOM;
  const returnRoute = [
    [width - MARGIN_RIGHT, points.at(-1)[1]],
    [width - MARGIN_RIGHT, height - 12],
    [MARGIN_LEFT / 2, height - 12],
    [MARGIN_LEFT / 2, points[0][1]],
    points[0],
  ];
  for (let i = 1; i < returnRoute.length; i++) {
    const from = returnRoute[i - 1];
    const to = returnRoute[i];
    const steps = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / STEP);
    for (let step = 1; step <= steps; step++) {
      const progress = step / steps;
      points.push([
        from[0] + (to[0] - from[0]) * progress,
        from[1] + (to[1] - from[1]) * progress,
      ]);
    }
  }
  return { points, indexByCell };
}

// Clamp + dedupe keyTimes so SMIL never receives a non-increasing sequence.
function safeKeyTimes(times) {
  const out = [];
  for (let i = 0; i < times.length; i++) {
    if (i === 0) {
      out.push(0);
      continue;
    }
    if (i === times.length - 1) {
      out.push(1);
      continue;
    }
    const min = out[i - 1] + 0.0005;
    const max = 1 - 0.0005 * (times.length - 1 - i);
    out.push(Math.min(max, Math.max(min, times[i])));
  }
  return out;
}

// By default <animateMotion> moves at constant *physical speed* along the
// path (SMIL "paced" mode). Our path has uneven segment lengths (short
// vertical steps within a column vs. long diagonal jumps between columns),
// so a paced car drifts out of sync with the per-cell "consumed" flashes
// and the progress bar, which both fire on constant *time* intervals per
// point index. Fix: force calcMode="linear" with keyTimes spaced evenly by
// index and keyPoints spaced by actual arc-length fraction. That tells the
// animation "at index-fraction T, be at arc-length-fraction K", which pins
// the car to the same point-by-point schedule the tiles and bar already use.
function buildMotionTiming(points) {
  const n = points.length;
  const dist = [0];
  let total = 0;
  for (let i = 1; i < n; i++) {
    const [x0, y0] = points[i - 1];
    const [x1, y1] = points[i];
    total += Math.hypot(x1 - x0, y1 - y0);
    dist.push(total);
  }
  const keyTimes = points
    .map((_, i) => (n > 1 ? i / (n - 1) : 0).toFixed(4))
    .join(";");
  const keyPoints = dist
    .map((d) => (total > 0 ? d / total : 0).toFixed(4))
    .join(";");
  return { keyTimes, keyPoints };
}

function pointsToPathD(points) {
  return points
    .map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`)
    .join(" ");
}

function carSprite(fill = "#E10600", cockpit = "#080c16", motion = "") {
  // Simple top-down F1 car silhouette, nose pointing along +x so that
  // rotate="auto" on animateMotion aligns it with the direction of travel.
  return `
    <g id="f1car">
      <ellipse cx="0" cy="0" rx="17" ry="8" fill="${fill}" opacity="0.35" filter="url(#carGlow)"/>
      <!-- rear wing -->
      <rect x="11" y="-9" width="3" height="18" rx="1" fill="#1a1a1a"/>
      <rect x="12.5" y="-9" width="1.5" height="18" fill="#1a1a1a"/>
      <!-- body -->
      <rect x="-14" y="-5.5" width="24" height="11" rx="4" fill="${fill}"/>
      <!-- cockpit / halo -->
      <ellipse cx="-1" cy="0" rx="3.2" ry="2.6" fill="${cockpit}"/>
      <!-- front wing -->
      <rect x="-18" y="-8" width="4" height="16" rx="1" fill="#1a1a1a"/>
      <!-- nose -->
      <path d="M -14 -2.5 L -20 0 L -14 2.5 Z" fill="${fill}"/>
      <!-- wheels -->
      <rect x="-9" y="-9" width="5" height="4" rx="1.5" fill="#111"/>
      <rect x="-9" y="5" width="5" height="4" rx="1.5" fill="#111"/>
      <rect x="6" y="-9" width="5" height="4" rx="1.5" fill="#111"/>
      <rect x="6" y="5" width="5" height="4" rx="1.5" fill="#111"/>
      ${motion}
    </g>`;
}

function buildSVG({ cols, cells, months }, palette) {
  const gridWidth = cols * STEP - GAP;
  const width = MARGIN_LEFT + cols * STEP + MARGIN_RIGHT;
  const height = MARGIN_TOP + ROWS * STEP + BAR_GAP + BAR_HEIGHT + MARGIN_BOTTOM;

  const { points: trackPoints, indexByCell } = buildTrackPath(cols);
  const trackD = pointsToPathD(trackPoints);
  const totalPoints = trackPoints.length;
  const motionTiming = buildMotionTiming(trackPoints);

  // Each cell fades down ("consumed") right as the car passes it, then
  // gradually recharges back to full brightness before the next lap.
  const cellRects = cells
    .map((c) => {
      const idx = indexByCell.get(`${c.col}-${c.row}`) ?? 0;
      const frac = totalPoints > 1 ? idx / totalPoints : 0;
      const keyTimes = safeKeyTimes([0, frac, frac + 0.015, 1]).join(";");
      const fill = c.level === "halo" ? palette.halo : palette.levels[c.level];
      return `<rect x="${cellX(c.col).toFixed(1)}" y="${cellY(c.row).toFixed(
        1
      )}" width="${CELL}" height="${CELL}" rx="2" fill="${fill}" stroke="${palette.bg}" stroke-width="0.6">
        <animate attributeName="opacity" keyTimes="${keyTimes}" values="1;1;0.18;1" dur="${LAP_SECONDS}s" repeatCount="indefinite"/>
      </rect>`;
    })
    .join("\n      ");

  // Two trailing "dust" particles that follow the same index-paced timing
  // as the car (see buildMotionTiming), just started a hair earlier so
  // they trail behind it instead of chasing at a different pace.
  const particles = [0.985, 0.965]
    .map(
      (frac, i) => `
      <circle r="${3 - i}" fill="${palette.accent}" opacity="${0.35 - i * 0.1}">
        <animateMotion dur="${LAP_SECONDS}s" begin="-${(
          (1 - frac) *
          LAP_SECONDS
        ).toFixed(2)}s" repeatCount="indefinite" rotate="auto" calcMode="linear" keyTimes="${motionTiming.keyTimes}" keyPoints="${motionTiming.keyPoints}" path="${trackD}"/>
      </circle>`
    )
    .join("");

  const barY = MARGIN_TOP + ROWS * STEP + BAR_GAP;
  const monthLabels = months
    .map(
      ({ col, label }) =>
        `<text x="${cellX(col)}" y="${MARGIN_TOP - 10}" font-family="'Courier New', monospace" font-size="8" fill="${palette.text}" letter-spacing="0.5">${label}</text>`
    )
    .join("");

  const { keyTimes: motionKeyTimes, keyPoints } = motionTiming;
  const carMotion = `<animateMotion dur="${LAP_SECONDS}s" repeatCount="indefinite" rotate="auto" calcMode="linear" keyTimes="${motionKeyTimes}" keyPoints="${keyPoints}" path="${trackD}"/>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
  <title>Contribution XP matrix - animated lap around your GitHub activity</title>
  <defs>
    <filter id="carGlow" x="-100%" y="-100%" width="300%" height="300%">
      <feGaussianBlur stdDeviation="3.2" result="blur"/>
      <feMerge>
        <feMergeNode in="blur"/>
        <feMergeNode in="blur"/>
      </feMerge>
    </filter>
  </defs>

  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="10" fill="${palette.bg}" stroke="${palette.track}" stroke-opacity="0.75"/>

  <text x="${MARGIN_LEFT}" y="22" font-family="'Courier New', monospace" font-size="13" font-weight="700" fill="${palette.accent}" letter-spacing="1.5">PLAYER // XP MATRIX</text>
  <text x="${width - MARGIN_RIGHT}" y="22" text-anchor="end" font-family="'Courier New', monospace" font-size="10" fill="${palette.text}" letter-spacing="0.8">LAST 12 MONTHS / DAILY XP</text>
  <path d="M${MARGIN_LEFT} 30H${width - MARGIN_RIGHT}" stroke="${palette.track}" stroke-width="1"/>

  ${monthLabels}

  <path d="${trackD}" fill="none" stroke="${palette.track}" stroke-width="1" stroke-dasharray="2 4" opacity="0.55"/>

  <!-- Activity tiles pulse as the car passes, then recharge for the next lap. -->
  ${cellRects}

  <!-- dust trail -->
  ${particles}

  ${carSprite(palette.car, palette.bg, carMotion)}

  <text x="${MARGIN_LEFT}" y="${barY - 5}" font-family="'Courier New', monospace" font-size="8" fill="${palette.text}" letter-spacing="1">LAP PROGRESS</text>
  <text x="${width - MARGIN_RIGHT - 110}" y="${barY - 5}" font-family="'Courier New', monospace" font-size="8" fill="${palette.text}">LESS</text>
  ${palette.levels
    .map(
      (level, i) =>
        `<rect x="${width - MARGIN_RIGHT - 86 + i * 11}" y="${barY - 12}" width="8" height="8" rx="1.5" fill="${level}" stroke="${palette.bg}" stroke-width="0.5"/>`
    )
    .join("")}
  <text x="${width - MARGIN_RIGHT - 24}" y="${barY - 5}" font-family="'Courier New', monospace" font-size="8" fill="${palette.text}">MORE</text>
  <rect x="${MARGIN_LEFT}" y="${barY}" width="${gridWidth}" height="${BAR_HEIGHT}" rx="${BAR_HEIGHT / 2}" fill="${palette.track}"/>
  <rect x="${MARGIN_LEFT}" y="${barY}" height="${BAR_HEIGHT}" rx="${BAR_HEIGHT / 2}" fill="${palette.accent}" width="0">
    <animate attributeName="width" values="0;${gridWidth};${gridWidth}" keyTimes="0;0.999;1" dur="${LAP_SECONDS}s" repeatCount="indefinite"/>
  </rect>

</svg>`;
}

async function main() {
  const weeks = await fetchContributions(username);
  const grid = buildGrid(weeks);
  const palette = PALETTES[theme] || PALETTES.dark;
  const svg = buildSVG(grid, palette);

  const fs = await import("node:fs");
  const path = await import("node:path");
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, svg, "utf8");
  console.log(`Wrote ${outPath} (${grid.cols} weeks, ${grid.cells.length} cells)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
