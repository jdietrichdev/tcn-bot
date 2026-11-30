import {
  APIChatInputApplicationCommandInteraction,
  APIEmbed,
  APIInteractionResponse,
  APIMessageComponentInteraction,
  ButtonStyle,
  ComponentType,
  InteractionResponseType,
  RESTPostAPIWebhookWithTokenJSONBody,
} from "discord-api-types/v10";
import { GetCommand, PutCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
import { dynamoDbClient } from "../clients/dynamodb-client";
import { getServerMembers, updateResponse } from "../adapters/discord-adapter";
import { getPlayer } from "../adapters/coc-api-adapter";
import {
  getPlayerCwlDefenseStats,
  getPlayerCwlHistoryStats,
  PlayerCwlDefenseStats,
  PlayerCwlHistoryStats,
} from "../adapters/clashking-adapter";
import { getConfig } from "../util/serverConfig";
import { getCwlLeagueRank } from "../util/cwlSignupEligibility";
import { listCwlSignups } from "../util/cwlSignupStore";
import { WAR_LEAGUE } from "../constants/emojis/coc/cwlLeague";

interface PendingPlayer {
  name: string;
  tag: string;
  userId: string;
  history?: PlayerCwlHistoryStats;
  defense?: PlayerCwlDefenseStats;
}

interface PendingCache {
  guildId: string;
  players: PendingPlayer[];
  expiresAt: number;
}

const normalizeTag = (tag: string) => tag.trim().replace(/^#/, "").toUpperCase();
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const listRecords = async (pk: string, prefix: string) => {
  const items: Record<string, unknown>[] = [];
  let key: Record<string, unknown> | undefined;
  do {
    const response = await dynamoDbClient.send(new QueryCommand({
      TableName: "BotTable",
      KeyConditionExpression: "pk = :pk AND begins_with(sk, :prefix)",
      ExpressionAttributeValues: { ":pk": pk, ":prefix": prefix },
      ExclusiveStartKey: key,
    }));
    items.push(...(response.Items ?? []));
    key = response.LastEvaluatedKey;
  } while (key);
  return items;
};

const PAGE_SIZE = 4;
const pageMessage = (players: PendingPlayer[], page: number, id: string): RESTPostAPIWebhookWithTokenJSONBody => {
  const totalPages = Math.ceil(players.length / PAGE_SIZE);
  const number = (value: number | undefined, decimals = 0) =>
    value === undefined ? "Unavailable" : value.toFixed(decimals);
  const destruction = (value: number | undefined) =>
    value === undefined ? "Unavailable" : `${number(value)}%`;
  const embed: APIEmbed = {
    title: "📋 CWL Pending Players",
    description: players.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)
      .map((player, index) => {
        const history = player.history;
        const defense = player.defense;
        const league = history?.league ?? "Unavailable";
        const emoji = WAR_LEAGUE[league as keyof typeof WAR_LEAGUE] ?? "🏆";
        return [
          `### ${page * PAGE_SIZE + index + 1}. ${player.name.replace(/([\\*_`~|])/g, "\\$1")} (\`${player.tag}\`)`,
          `> **Discord:** <@${player.userId}>`,
          `> **Previous CWL:** ${emoji} ${league} (${history?.season ?? "Unavailable"})`,
          `> **Attack:** ${number(history?.attackCount)} attacks • ${number(history?.totalStars)} stars • ${number(history?.averageStars, 2)} avg • ${destruction(history?.totalDestruction)} total destruction`,
          `> **Defense:** ${number(defense?.count)} attacks • ${number(defense?.totalStars)} stars • ${number(defense?.averageStars, 2)} avg • ${destruction(defense?.totalDestruction)} total destruction`,
        ].join("\n");
      }).join("\n\n"),
    color: 0x5865f2,
    footer: { text: `Page ${page + 1} of ${totalPages} • ${players.length} pending linked accounts • Data: ClashKing` },
  };
  return {
    embeds: [embed],
    allowed_mentions: { parse: [] },
    components: totalPages <= 1 ? [] : [{
      type: ComponentType.ActionRow as const,
      components: [
        { type: ComponentType.Button as const, custom_id: `pending_cwl:${id}:${page - 1}`, label: "Previous", style: ButtonStyle.Primary, disabled: page === 0 },
        { type: ComponentType.Button as const, custom_id: `pending_cwl:${id}:${page + 1}`, label: "Next", style: ButtonStyle.Primary, disabled: page === totalPages - 1 },
      ],
    }],
  };
};

export const handlePendingCwlCommand = async (
  interaction: APIChatInputApplicationCommandInteraction
) => {
  const guildId = interaction.guild_id;
  if (!guildId) throw new Error("This command can only be used in a server.");
  const pendingRole = getConfig(guildId).CWL_PENDING_ROLE;
  if (!pendingRole) throw new Error("CWL Pending role is not configured.");
  const [members, rosters, signups] = await Promise.all([
    getServerMembers(guildId),
    listRecords(guildId, "roster#"),
    listCwlSignups(guildId),
  ]);
  const rosteredTags = new Set<string>();
  const rosteredNames = new Set<string>();
  const signedUpUsers = new Set<string>();
  const addRosterAccount = (account: unknown) => {
    if (!isRecord(account)) return;
    if (typeof account.playerTag === "string") rosteredTags.add(normalizeTag(account.playerTag));
    if (typeof account.playerName === "string") rosteredNames.add(account.playerName.trim().toLowerCase());
  };
  for (const roster of rosters) {
    if (Array.isArray(roster.players)) roster.players.forEach(addRosterAccount);
    if (Array.isArray(roster.roster)) {
      for (const clan of roster.roster) {
        if (isRecord(clan) && Array.isArray(clan.players)) clan.players.forEach(addRosterAccount);
      }
    }
  }
  for (const signup of signups.filter((item) => item.status === "open")) {
    for (const clan of signup.clans) {
      for (const account of clan.accounts ?? []) {
        addRosterAccount(account);
        signedUpUsers.add(account.userId);
      }
    }
  }

  const pendingMembers = members.filter((member) =>
    member.roles.includes(pendingRole) && !signedUpUsers.has(member.user.id)
  );
  const players: PendingPlayer[] = [];
  for (let i = 0; i < pendingMembers.length; i += 20) {
    const batch = pendingMembers.slice(i, i + 20);
    const accounts = await Promise.all(batch.map(async (member) => {
      const links = await listRecords(member.user.id, "player#");
      return links.map((link) => ({ userId: member.user.id, tag: link.tag }))
        .filter((link): link is { userId: string; tag: string } =>
          typeof link.tag === "string" && link.tag.trim().length > 0 &&
          !rosteredTags.has(normalizeTag(link.tag))
        );
    }));
    const entries = accounts.flat();
    for (let j = 0; j < entries.length; j += 20) {
      const results = await Promise.all(entries.slice(j, j + 20).map(async ({ userId, tag }): Promise<PendingPlayer | undefined> => {
        const [profile, history] = await Promise.all([
          Promise.resolve<unknown>(getPlayer(tag)),
          getPlayerCwlHistoryStats(tag),
        ]);
        if (!isRecord(profile) || typeof profile.name !== "string") {
          throw new Error(`Could not read the player profile for ${tag}.`);
        }
        if (rosteredNames.has(profile.name.trim().toLowerCase())) return undefined;
        const defense = history ? await getPlayerCwlDefenseStats(tag, history.season) : undefined;
        return { name: profile.name, tag, userId, history, defense };
      }));
      players.push(...results.filter((player): player is PendingPlayer => player !== undefined));
    }
  }
  players.sort((a, b) =>
    (getCwlLeagueRank(b.history?.league ?? "") ?? -1) -
      (getCwlLeagueRank(a.history?.league ?? "") ?? -1) ||
    (b.history?.averageStars ?? -1) - (a.history?.averageStars ?? -1)
  );
  if (!players.length) {
    await updateResponse(interaction.application_id, interaction.token, {
      content: "No unrostered linked accounts found for members with the CWL Pending role.",
    });
    return;
  }
  const expiresAt = Math.floor(Date.now() / 1000) + 15 * 60;
  await dynamoDbClient.send(new PutCommand({
    TableName: "BotTable",
    Item: { pk: "pending-cwl-cache", sk: interaction.id, guildId, players, expiresAt, ttl: expiresAt },
  }));
  await updateResponse(interaction.application_id, interaction.token, pageMessage(players, 0, interaction.id));
};

export const handlePendingCwlPagination = async (interaction: APIMessageComponentInteraction): Promise<APIInteractionResponse> => {
  const [, id, pageText] = interaction.data.custom_id.split(":");
  const page = Number(pageText);
  const response = await dynamoDbClient.send(new GetCommand({
    TableName: "BotTable", Key: { pk: "pending-cwl-cache", sk: id },
  }));
  const cache = response.Item as PendingCache | undefined;
  if (!cache || cache.guildId !== interaction.guild_id ||
      cache.expiresAt <= Math.floor(Date.now() / 1000)) {
    return { type: InteractionResponseType.ChannelMessageWithSource, data: { content: "This list has expired. Run `/unrostered` again.", flags: 64 } };
  }
  if (!Number.isInteger(page) || page < 0 || page >= Math.ceil(cache.players.length / PAGE_SIZE)) {
    return { type: InteractionResponseType.UpdateMessage, data: {} };
  }
  return { type: InteractionResponseType.UpdateMessage, data: pageMessage(cache.players, page, id) };
};
