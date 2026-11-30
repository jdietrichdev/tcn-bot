import axios from "axios";
import { getClan } from "./coc-api-adapter";

const CLASHKING_BASE_URL = "https://api.clashk.ing";

interface WarHit {
  war_data: {
    type: string;
    endTime: string;
    clan: {
      tag: string;
      name: string;
    };
  };
  member_data: {
    tag: string;
    name: string;
  };
  attacks: Array<{
    stars: number;
    destructionPercentage: number;
    fresh: boolean;
  }>;
}

interface WarHitsResponse {
  items: WarHit[];
}

interface PlayerCwlHistoryItem {
  season: string;
  clan?: {
    tag?: string;
    warLeague?: {
      name?: string;
    } | null;
  };
  attacks?: Array<{
    stars: number;
    destructionPercentage?: number;
  }>;
}

interface PlayerCwlHistoryResponse {
  items: PlayerCwlHistoryItem[];
}

export interface PlayerCwlHistoryStats {
  season: string;
  league?: string;
  averageStars?: number;
  totalStars?: number;
  totalDestruction?: number;
  attackCount: number;
}

export interface PlayerCwlDefenseStats {
  count: number;
  totalStars: number;
  averageStars?: number;
  totalDestruction?: number;
}

export const getPlayerCwlDefenseStats = async (
  playerTag: string,
  season: string
): Promise<PlayerCwlDefenseStats | undefined> => {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(season)) {
    throw new Error(`Invalid CWL season: ${season}`);
  }
  const [year, month] = season.split("-").map(Number);
  const start = new Date(Date.UTC(year, month - 1, 1));
  const end = new Date(Date.UTC(year, month, 1) - 1);
  const response = await axios.get<{
    items: Array<{
      defenses: Array<{ stars: number; destructionPercentage?: number }>;
    }>;
  }>(`${CLASHKING_BASE_URL}/v2/player/${encodeURIComponent(playerTag)}/war/stats`, {
    params: {
      type: "cwl",
      limit: 500,
      "time[after]": start.toISOString(),
      "time[before]": end.toISOString(),
    },
    timeout: 10000,
  });
  if (!Array.isArray(response.data.items)) {
    throw new Error("ClashKing returned invalid CWL defense history.");
  }
  if (response.data.items.length === 0) return undefined;
  const defenses = response.data.items.flatMap((war) => {
    if (!Array.isArray(war.defenses)) {
      throw new Error("ClashKing returned incomplete CWL defense history.");
    }
    return war.defenses;
  });
  if (defenses.some((defense) =>
    !Number.isFinite(defense.stars) || defense.stars < 0 || defense.stars > 3
  )) {
    throw new Error("ClashKing returned invalid CWL defense stars.");
  }
  const totalStars = defenses.reduce((sum, defense) => sum + defense.stars, 0);
  return {
    count: defenses.length,
    totalStars,
    averageStars: defenses.length ? totalStars / defenses.length : undefined,
    totalDestruction: defenses.every((defense) =>
      typeof defense.destructionPercentage === "number" &&
      Number.isFinite(defense.destructionPercentage)
    )
      ? defenses.reduce((sum, defense) => sum + (defense.destructionPercentage ?? 0), 0)
      : undefined,
  };
};

const CWL_LEAGUE_NAMES: Record<number, string> = {
  48000000: "Unranked",
  48000001: "Bronze League III",
  48000002: "Bronze League II",
  48000003: "Bronze League I",
  48000004: "Silver League III",
  48000005: "Silver League II",
  48000006: "Silver League I",
  48000007: "Gold League III",
  48000008: "Gold League II",
  48000009: "Gold League I",
  48000010: "Crystal League III",
  48000011: "Crystal League II",
  48000012: "Crystal League I",
  48000013: "Master League III",
  48000014: "Master League II",
  48000015: "Master League I",
  48000016: "Champion League III",
  48000017: "Champion League II",
  48000018: "Champion League I",
};

export const getPlayerCwlHistoryStats = async (
  playerTag: string
): Promise<PlayerCwlHistoryStats | undefined> => {
  const tag = encodeURIComponent(playerTag);
  const response = await axios.get<PlayerCwlHistoryResponse>(
    `${CLASHKING_BASE_URL}/v2/player/${tag}/cwl/history`,
    {
      params: { limit: 20 },
      timeout: 10000,
    }
  );
  const records = response.data.items.filter(
    (item) => item && typeof item.season === "string"
  );
  if (records.length === 0) {
    return undefined;
  }

  const latestSeason = records.reduce(
    (latest, record) => (record.season > latest ? record.season : latest),
    records[0].season
  );
  const seasonRecords = records.filter(
    (record) => record.season === latestSeason
  );
  const attackRecords = seasonRecords.flatMap((record) =>
    (record.attacks ?? []).filter(
      (attack) =>
        typeof attack.stars === "number" &&
        Number.isFinite(attack.stars) &&
        attack.stars >= 0 &&
        attack.stars <= 3
    )
  );
  const leagueRecord = seasonRecords
    .map((record) => ({
      league: record.clan?.warLeague?.name,
      attackCount: (record.attacks ?? []).length,
    }))
    .filter(
      (record): record is { league: string; attackCount: number } =>
        typeof record.league === "string"
    )
    .sort((left, right) => right.attackCount - left.attackCount)[0];

  const hasAllDestruction =
    attackRecords.length > 0 &&
    attackRecords.every(
      (attack) =>
        typeof attack.destructionPercentage === "number" &&
        Number.isFinite(attack.destructionPercentage)
    );

  return {
    season: latestSeason,
    league: leagueRecord?.league,
    averageStars:
      attackRecords.length > 0
        ? attackRecords.reduce((sum, attack) => sum + attack.stars, 0) /
          attackRecords.length
        : undefined,
    totalStars: attackRecords.reduce((sum, attack) => sum + attack.stars, 0),
    totalDestruction: hasAllDestruction
      ? attackRecords.reduce(
          (sum, attack) => sum + (attack.destructionPercentage ?? 0),
          0
        )
      : undefined,
    attackCount: attackRecords.length,
  };
};

export const getPlayerCWLLeague = async (
  playerTag: string
): Promise<string> => {
  try {
    const tag = encodeURIComponent(playerTag);
    const warHitsUrl = `${CLASHKING_BASE_URL}/player/${tag}/warhits`;

    console.log(`Fetching war hits for ${playerTag} from ${warHitsUrl}`);

    let warHitsResponse;
    try {
      warHitsResponse = await axios.get<WarHitsResponse>(warHitsUrl, {
        timeout: 10000,
      });
    } catch (apiError) {
      console.error(
        `ClashKing API request failed for ${playerTag}:`,
        apiError instanceof Error ? apiError.message : apiError
      );
      return "Unknown";
    }

    console.log(
      `Successfully fetched ${warHitsResponse.data.items?.length || 0} war hits`
    );

    const warHits = warHitsResponse.data.items;

    if (!warHits || warHits.length === 0) {
      console.log(`No war hits found for ${playerTag}`);
      return "Unknown";
    }

    const cwlStartDate = new Date("2025-10-01T00:00:00Z");
    const cwlEndDate = new Date("2025-10-10T23:59:59Z");

    console.log(`Total war hits: ${warHits.length}, checking for CWL between ${cwlStartDate.toISOString()} and ${cwlEndDate.toISOString()}`);
    
    if (warHits.length > 0) {
      console.log(`Sample war hit:`, JSON.stringify(warHits[0]));
    }

    const cwlAttacks = warHits.filter((hit) => {
      const dateStr = hit.war_data.endTime;
      const formattedDate = dateStr.replace(
        /(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})\.(\d{3})Z/,
        '$1-$2-$3T$4:$5:$6.$7Z'
      );
      const warDate = new Date(formattedDate);
      const warType = hit.war_data.type?.toLowerCase();
      const inDateRange = warDate >= cwlStartDate && warDate <= cwlEndDate;
      const isCWL = warType === "cwl";
      
      if (isCWL) {
        console.log(`CWL war found: ${dateStr} -> ${formattedDate} (${warDate.toISOString()}) in date range: ${inDateRange}, clan: ${hit.war_data.clan.tag}`);
      }
      
      return inDateRange && isCWL;
    });

    console.log(`Found ${cwlAttacks.length} CWL attacks for ${playerTag} between Oct 1-10`);
    
    if (cwlAttacks.length === 0) {
      console.log(
        `No CWL attacks found for ${playerTag} between Oct 1-10, 2025`
      );
      return "Unknown";
    }

    const clanAttackCounts = new Map<string, { count: number; name: string }>();
    cwlAttacks.forEach((hit) => {
      const tag = hit.war_data.clan.tag;
      const existing = clanAttackCounts.get(tag);
      if (existing) {
        existing.count++;
      } else {
        clanAttackCounts.set(tag, { count: 1, name: hit.war_data.clan.name });
      }
    });

    let mostAttacksClan = { tag: "", count: 0, name: "" };
    clanAttackCounts.forEach((value, tag) => {
      if (value.count > mostAttacksClan.count) {
        mostAttacksClan = { tag, count: value.count, name: value.name };
      }
    });

    const clanTag = mostAttacksClan.tag;
    console.log(
      `Player ${playerTag} attacked ${mostAttacksClan.count} times in CWL for clan ${clanTag} (${mostAttacksClan.name})`
    );
    
    if (clanAttackCounts.size > 1) {
      console.log(`Note: Player participated in CWL for ${clanAttackCounts.size} different clans`);
    }

    console.log(`Attempting to fetch clan data for ${clanTag}`);

    try {
      const clanData = await getClan(clanTag);
      
      if (!clanData) {
        console.log(`getClan returned null/undefined for ${clanTag}`);
        return "Unknown";
      }
      
      console.log(`Clan data for ${clanTag}:`, JSON.stringify({
        name: clanData?.name,
        warLeague: clanData?.warLeague,
        hasWarLeague: !!clanData?.warLeague,
        hasWarLeagueId: !!clanData?.warLeague?.id
      }));

      if (clanData && clanData.warLeague && clanData.warLeague.id) {
        const leagueName = CWL_LEAGUE_NAMES[clanData.warLeague.id];
        console.log(
          `Clan ${clanTag} war league: ${leagueName} (ID: ${clanData.warLeague.id})`
        );
        
        if (!leagueName) {
          console.log(`Warning: No league name found for ID ${clanData.warLeague.id}`);
        }
        
        return leagueName || "Unknown";
      }

      console.log(`Could not get war league for clan ${clanTag} - missing warLeague data`);
      return "Unknown";
    } catch (clanError) {
      console.error(`Error fetching clan ${clanTag}:`, clanError);
      if (axios.isAxiosError(clanError)) {
        console.error(`Response status:`, clanError.response?.status);
        console.error(`Response data:`, clanError.response?.data);
      }
      return "Unknown";
    }
  } catch (error) {
    if (axios.isAxiosError(error)) {
      console.error(
        `ClashKing API error for ${playerTag}:`,
        error.response?.status,
        error.message
      );
    } else {
      console.error(`Failed to get CWL league for player ${playerTag}:`, error);
    }
    return "Unknown";
  }
};

export const getPlayerWarHitRate = async (
  playerTag: string
): Promise<{ threeStars: number; totalAttacks: number; hitRate: number } | null> => {
  try {
    const tag = encodeURIComponent(playerTag);
    const warHitsUrl = `${CLASHKING_BASE_URL}/player/${tag}/warhits`;

    console.log(`Fetching war hits for hit rate calculation: ${playerTag}`);

    let warHitsResponse;
    try {
      warHitsResponse = await axios.get<WarHitsResponse>(warHitsUrl, {
        timeout: 10000,
      });
    } catch (apiError) {
      console.error(
        `ClashKing API request failed for ${playerTag}:`,
        apiError instanceof Error ? apiError.message : apiError
      );
      return null;
    }

    const warHits = warHitsResponse.data.items;

    if (!warHits || warHits.length === 0) {
      console.log(`No war hits found for ${playerTag}`);
      return null;
    }

    // Filter for October 2025 wars (all war types)
    const octoberStartDate = new Date("2025-10-01T00:00:00Z");
    const octoberEndDate = new Date("2025-10-31T23:59:59Z");

    const octoberAttacks = warHits.filter((hit) => {
      const dateStr = hit.war_data.endTime;
      const formattedDate = dateStr.replace(
        /(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})\.(\d{3})Z/,
        '$1-$2-$3T$4:$5:$6.$7Z'
      );
      const warDate = new Date(formattedDate);
      return warDate >= octoberStartDate && warDate <= octoberEndDate;
    });

    console.log(`Found ${octoberAttacks.length} October attacks for ${playerTag}`);

    if (octoberAttacks.length === 0) {
      return null;
    }

    // Count total attacks and 3-star attacks
    let totalAttacks = 0;
    let threeStarAttacks = 0;

    octoberAttacks.forEach((hit) => {
      if (hit.attacks && Array.isArray(hit.attacks)) {
        hit.attacks.forEach((attack) => {
          totalAttacks++;
          if (attack.stars === 3) {
            threeStarAttacks++;
          }
        });
      }
    });

    console.log(`${playerTag}: ${threeStarAttacks} three-stars out of ${totalAttacks} attacks`);

    const hitRate = totalAttacks > 0 ? (threeStarAttacks / totalAttacks) * 100 : 0;

    return {
      threeStars: threeStarAttacks,
      totalAttacks: totalAttacks,
      hitRate: Math.round(hitRate * 10) / 10, // Round to 1 decimal place
    };
  } catch (error) {
    console.error(`Failed to get war hit rate for player ${playerTag}:`, error);
    return null;
  }
};
