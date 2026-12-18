import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const catalog = JSON.parse(readFileSync(path.join(__dirname, "data/catalog.json"), "utf8"));

export const SITE_BASE_URL = "https://gamehostchart.com";
export const GAMES = catalog.games;
export const HOSTS = catalog.hosts;
export const STANDARD_RAM_TIERS_GB = [2, 4, 6, 8, 10, 12, 16, 24, 32, 48, 64];
export const MAX_STANDARD_SHARED_RAM_GB = 32;

const GAME_LOOKUP = new Map();
for (const g of GAMES) {
  GAME_LOOKUP.set(g.slug.toLowerCase(), g);
  GAME_LOOKUP.set(g.shortSlug.toLowerCase(), g);
  GAME_LOOKUP.set(g.name.toLowerCase(), g);
}

export function formatUsd(amount) {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `$${safe.toFixed(2)}`;
}

export function findGame(query) {
  if (!query || typeof query !== "string") return null;
  const key = query.trim().toLowerCase();
  if (GAME_LOOKUP.has(key)) return GAME_LOOKUP.get(key);
  return (
    GAMES.find(
      (g) =>
        g.shortSlug.toLowerCase().includes(key) ||
        g.slug.toLowerCase().includes(key) ||
        g.name.toLowerCase().includes(key)
    ) || null
  );
}

export function getModMultiplier(game, modLoad = "vanilla") {
  if (modLoad === "light") return game.lightModMultiplier;
  if (modLoad === "heavy") return game.heavyModMultiplier;
  return 1.0;
}

export function snapToStandardRamTier(rawGb) {
  for (const tier of STANDARD_RAM_TIERS_GB) {
    if (rawGb <= tier) return tier;
  }
  return Math.ceil(rawGb / 16) * 16;
}

export function estimateGameRequirements({
  game,
  players,
  modLoad = "vanilla",
  dailyActiveHours = 6,
  worldAgeFactor = 1.0,
}) {
  const resolved = typeof game === "string" ? findGame(game) : game;
  if (!resolved) {
    throw new Error(`Unknown game "${game}". Run list command to see all ${GAMES.length} supported games.`);
  }
  const safePlayers = Math.max(
    1,
    Math.min(64, Math.round(Number.isFinite(Number(players)) ? Number(players) : resolved.defaultPlayers))
  );
  const safeMod = ["vanilla", "light", "heavy"].includes(modLoad) ? modLoad : "vanilla";
  const safeHours = Math.max(1, Math.min(24, Number(dailyActiveHours) || 6));
  const safeWorldAge = Math.max(0.8, Math.min(2.5, Number(worldAgeFactor) || 1.0));

  const modMultiplier = getModMultiplier(resolved, safeMod);
  const playerRamGb = (safePlayers * resolved.ramPerPlayerMb) / 1024;
  const rawRamGb = Number(((resolved.baseRamGb + playerRamGb) * modMultiplier * safeWorldAge).toFixed(2));
  const withHeadroom = rawRamGb * 1.15;
  const recommendedRamGb = snapToStandardRamTier(withHeadroom);
  const safeHeadroomGb = Number(Math.max(0, recommendedRamGb - rawRamGb).toFixed(2));
  const exceedsStandardSharedTier = recommendedRamGb > MAX_STANDARD_SHARED_RAM_GB;
  const highRamAdvisory = exceedsStandardSharedTier
    ? `Workload requires ${recommendedRamGb} GB RAM (${rawRamGb} GB raw + 15% GC/OS headroom), exceeding standard ${MAX_STANDARD_SHARED_RAM_GB} GB shared tiers. Provision a ${recommendedRamGb} GB dedicated node or split players across multiple shards.`
    : null;

  const peakUploadMbps = Number(((safePlayers * resolved.bandwidthPerPlayerKbps * 1.25) / 1000).toFixed(2));
  const avgActiveMbps = (safePlayers * 0.6 * resolved.bandwidthPerPlayerKbps) / 1000;
  const secondsPerMonth = safeHours * 3600 * 30;
  const estimatedMonthlyTransferGb = Math.round((avgActiveMbps * secondsPerMonth) / 8 / 1024);

  const cpuAdvisory =
    resolved.cpuSensitivity === "Extreme"
      ? `Single-thread bound (${resolved.recommendedCpuGhz}) — prioritize Ryzen 7000/5000 over older Xeon cores.`
      : resolved.cpuSensitivity === "High"
        ? `Multi-core & clock sensitive (${resolved.recommendedCpuGhz}) — avoid heavily oversubscribed budget cores.`
        : `Moderate CPU load (${resolved.recommendedCpuGhz}) — standard NVMe nodes handle this cleanly.`;

  return {
    game: {
      slug: resolved.slug,
      shortSlug: resolved.shortSlug,
      name: resolved.name,
      genre: resolved.genre,
      baseRamGb: resolved.baseRamGb,
      ramPerPlayerMb: resolved.ramPerPlayerMb,
      cpuSensitivity: resolved.cpuSensitivity,
      recommendedCpuGhz: resolved.recommendedCpuGhz,
      defaultPort: resolved.defaultPort,
    },
    inputs: {
      players: safePlayers,
      modLoad: safeMod,
      dailyActiveHours: safeHours,
      worldAgeFactor: safeWorldAge,
    },
    rawRamGb,
    recommendedRamGb,
    safeHeadroomGb,
    exceedsStandardSharedTier,
    highRamAdvisory,
    peakUploadMbps,
    estimatedMonthlyTransferGb,
    modMultiplier,
    cpuAdvisory,
    citationUrl: `${SITE_BASE_URL}/games/${resolved.slug}`,
    ramCalculatorUrl: `${SITE_BASE_URL}/ram-calculator`,
  };
}

function getCycleDiscountMultiplier(host, cycle) {
  if (cycle === "quarterly") return 1 - host.quarterlyDiscountPct / 100;
  if (cycle === "annual") return 1 - host.annualDiscountPct / 100;
  return 1.0;
}

function findMatchingRamTier(host, targetRamGb) {
  const sorted = [...host.ramTiers].sort((a, b) => a.ramGb - b.ramGb);
  for (const tier of sorted) {
    if (tier.ramGb >= targetRamGb) return tier;
  }
  return sorted[sorted.length - 1];
}

export function quoteHostForWorkload({
  host,
  players,
  recommendedRamGb,
  billingCycle = "monthly",
  includeDedicatedIp = false,
}) {
  const safePlayers = Math.max(2, Math.min(64, Math.round(players)));
  const matchedTier = findMatchingRamTier(host, recommendedRamGb);
  const requiresDedicatedNode = matchedTier.ramGb < recommendedRamGb;
  const cycleMult = getCycleDiscountMultiplier(host, billingCycle);
  const dedicatedIpUsd = includeDedicatedIp ? host.dedicatedIpMonthlyUsd : 0;

  let baseMonthly = matchedTier.monthlyUsd;
  let basePromo = matchedTier.firstMonthPromoUsd;
  let pricingBasis = "ram-tier";
  let pricingBasisNote = requiresDedicatedNode
    ? `Max standard tier: ${matchedTier.ramGb} GB (${recommendedRamGb} GB needs dedicated/custom node)`
    : `${matchedTier.ramGb} GB RAM tier (unlimited slots)`;
  let billedSlots;

  if (host.billingModel === "slot" && host.slotPriceUsd !== null) {
    billedSlots = Math.max(10, Math.ceil(safePlayers / 2) * 2);
    const slotCost = Number((billedSlots * host.slotPriceUsd).toFixed(2));
    if (host.slug === "dathost") {
      baseMonthly = matchedTier.monthlyUsd;
      basePromo = matchedTier.firstMonthPromoUsd;
      pricingBasis = "slot-bundle";
      pricingBasisNote = `Flat-rate ${matchedTier.ramGb} GB class server`;
    } else {
      baseMonthly = Number(Math.max(matchedTier.monthlyUsd * 0.85, slotCost).toFixed(2));
      basePromo = baseMonthly;
      pricingBasis = "slot-bundle";
      pricingBasisNote = `${billedSlots}-slot bundle (~${matchedTier.ramGb} GB equivalent)`;
    }
  } else if (host.billingModel === "hybrid" && host.slotPriceUsd !== null) {
    billedSlots = Math.max(10, Math.ceil(safePlayers / 2) * 2);
    const slotBlend = billedSlots * host.slotPriceUsd * 0.55 + matchedTier.monthlyUsd * 0.55;
    baseMonthly = Number(Math.max(matchedTier.monthlyUsd, slotBlend).toFixed(2));
    basePromo = baseMonthly;
    pricingBasis = "hybrid-config";
    pricingBasisNote = `${billedSlots} slots + ${matchedTier.ramGb} GB RAM config`;
  }

  const monthlyUsd = Number((baseMonthly * cycleMult).toFixed(2));
  const firstMonthPromoUsd = Number((basePromo * cycleMult).toFixed(2));
  const totalMonthlyUsd = Number((monthlyUsd + dedicatedIpUsd).toFixed(2));
  const effectivePerGbUsd = Number((totalMonthlyUsd / matchedTier.ramGb).toFixed(2));

  const annualTotalUsd =
    billingCycle === "monthly"
      ? Number((firstMonthPromoUsd + monthlyUsd * 11 + dedicatedIpUsd * 12).toFixed(2))
      : Number((totalMonthlyUsd * 12).toFixed(2));

  const hasPromoCliff = basePromo < baseMonthly * 0.92;
  const promoSavingsPct = hasPromoCliff
    ? Math.round(((baseMonthly - basePromo) / baseMonthly) * 100)
    : 0;

  return {
    hostSlug: host.slug,
    hostName: host.name,
    billingModel: host.billingModel,
    cpuSpec: host.cpuSpec,
    cpuClockScore: host.cpuClockScore,
    allocatedRamGb: matchedTier.ramGb,
    requiresDedicatedNode,
    pricingBasis,
    pricingBasisNote,
    billedSlots: billedSlots ?? null,
    monthlyUsd,
    firstMonthPromoUsd,
    dedicatedIpUsd,
    totalMonthlyUsd,
    effectivePerGbUsd,
    annualTotalUsd,
    hasPromoCliff,
    promoSavingsPct,
    hostUrl: `${SITE_BASE_URL}/hosts/${host.slug}`,
  };
}

export function compareHostsForGame({
  game,
  players,
  modLoad = "vanilla",
  dailyActiveHours = 6,
  worldAgeFactor = 1.0,
  billingCycle = "monthly",
  region = "all",
  includeDedicatedIp = false,
  sortBy = "monthly",
}) {
  const resolved = typeof game === "string" ? findGame(game) : game;
  if (!resolved) {
    throw new Error(`Unknown game "${game}". Run list command to see all ${GAMES.length} supported games.`);
  }
  const estimate = estimateGameRequirements({
    game: resolved,
    players,
    modLoad,
    dailyActiveHours,
    worldAgeFactor,
  });

  const safeRegion = ["all", "na", "eu", "apac"].includes(region) ? region : "all";
  const safeCycle = ["monthly", "quarterly", "annual"].includes(billingCycle) ? billingCycle : "monthly";
  const supportedSet = new Set(resolved.supportedHostSlugs);

  const quotes = HOSTS
    .filter((h) => supportedSet.has(h.slug) && (safeRegion === "all" || (h.regions[safeRegion]?.length ?? 0) > 0))
    .map((host) =>
      quoteHostForWorkload({
        host,
        players: estimate.inputs.players,
        recommendedRamGb: estimate.recommendedRamGb,
        billingCycle: safeCycle,
        includeDedicatedIp: Boolean(includeDedicatedIp),
      })
    );

  quotes.sort((a, b) => {
    if (sortBy === "perGb") return a.effectivePerGbUsd - b.effectivePerGbUsd || a.totalMonthlyUsd - b.totalMonthlyUsd;
    if (sortBy === "cpu") return b.cpuClockScore - a.cpuClockScore || a.totalMonthlyUsd - b.totalMonthlyUsd;
    return a.totalMonthlyUsd - b.totalMonthlyUsd || a.effectivePerGbUsd - b.effectivePerGbUsd;
  });

  return {
    estimate,
    billingCycle: safeCycle,
    region: safeRegion,
    quoteCount: quotes.length,
    quotes,
    citationUrl: `${SITE_BASE_URL}/games/${resolved.slug}`,
    compareUrl: `${SITE_BASE_URL}/compare`,
  };
}

export function listCatalog({ type = "all", genre = null, region = "all" } = {}) {
  let games = GAMES;
  if (genre) {
    const gq = genre.trim().toLowerCase();
    games = games.filter((g) => g.genre.toLowerCase().includes(gq));
  }
  let hosts = HOSTS;
  if (region && region !== "all") {
    hosts = hosts.filter((h) => (h.regions[region]?.length ?? 0) > 0);
  }
  return {
    gameCount: games.length,
    hostCount: hosts.length,
    games:
      type === "hosts"
        ? []
        : games.map((g) => ({
            shortSlug: g.shortSlug,
            slug: g.slug,
            name: g.name,
            genre: g.genre,
            baseRamGb: g.baseRamGb,
            ramPerPlayerMb: g.ramPerPlayerMb,
            cpuSensitivity: g.cpuSensitivity,
            url: `${SITE_BASE_URL}/games/${g.slug}`,
          })),
    hosts:
      type === "games"
        ? []
        : hosts.map((h) => ({
            slug: h.slug,
            name: h.name,
            billingModel: h.billingModel,
            referencePricePerGbUsd: h.referencePricePerGbUsd,
            cpuSpec: h.cpuSpec,
            cpuClockScore: h.cpuClockScore,
            url: `${SITE_BASE_URL}/hosts/${h.slug}`,
          })),
    citationUrl: `${SITE_BASE_URL}/games`,
  };
}
