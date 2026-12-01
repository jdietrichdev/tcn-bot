const DEFAULT_LEAGUE_EMOJI = "🏆";

export enum WAR_LEAGUE {
  "Champion League I" = "<:champI:1382362313423585280>",
  "Champion League II" = "<:champII:1382362340070260836>",
  "Champion League III" = "<:champIII:1382362351159873596>",
  "Master League I" = "<:masterI:1382362375877038110>",
  "Master League II" = "<:masterII:1382362388895891456>",
  "Master League III" = "<:masterIII:1382362408130973764>",
  "Crystal League I" = "<:crystalI:1382362420554633316>",
  "Crystal League II" = "<:crystalII:1382362430083960873>",
  "Crystal League III" = "<:crystalIII:1382362439223607296>",
  "Gold League I" = "<:goldI:1382362460941582428>",
  "Gold League II" = "<:goldII:1382362471775600753>",
  "Gold League III" = "<:goldIII:1382362486019457096>",
  "Silver League I" = "<:silverI:1382362503715225671>",
  "Silver League II" = "<:silverII:1382362532198617168>",
  "Silver League III" = "<:silverIII:1382362544055910410>",
  "Bronze League I" = "<:bronzeI:1382362560883589220>",
  "Bronze League II" = "<:bronzeII:1382362572031791305>",
  "Bronze League III" = "<:bronzeIII:1382362581284425809>",
  "Titan I CWL" = "<:Titan1:1513963806890524702>",
  "Titan II CWL" = "<:Titan2:1513963696500768808>",
  "Titan III CWL" = "<:Titan3:1513963587927019670>",
}

export const getCwlLeagueEmoji = (league: string): string =>
  Object.prototype.hasOwnProperty.call(WAR_LEAGUE, league)
    ? WAR_LEAGUE[league as keyof typeof WAR_LEAGUE]
    : DEFAULT_LEAGUE_EMOJI;
