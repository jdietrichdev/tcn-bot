import {
  APIApplicationCommandInteractionDataStringOption,
  APIChatInputApplicationCommandInteraction,
} from "discord-api-types/v10";
import { sendMessage, updateResponse } from "../adapters/discord-adapter";
import { canManageCwlDashboard } from "../component-handlers/cwlSignupDashboard";
import { CwlSignupClan } from "../util/cwlSignup";
import { refreshCwlRosterAccounts } from "../util/cwlRosterRefresh";
import { getCommandOptionData } from "../util/interaction-util";
import { findCwlSignupByName, saveCwlSignup } from "../util/cwlSignupStore";

const MAX_MENTION_CONTENT_LENGTH = 1800;

export const getCwlPlayersOutOfClan = (clan: CwlSignupClan) => {
  const userIds = new Set<string>();
  for (const account of clan.accounts ?? []) {
    if (account.clanName !== clan.name) {
      userIds.add(account.userId);
    }
  }
  return [...userIds];
};

export const buildCwlPingMessages = (clanName: string, userIds: string[]) => {
  const messages: { content: string; userIds: string[] }[] = [];
  let mentions: string[] = [];
  const flush = () => {
    if (mentions.length === 0) return;
    messages.push({
      content: `Please join **${clanName}** in-game for CWL: ${mentions.join(" ")}`,
      userIds: mentions.map((mention) => mention.slice(2, -1)),
    });
    mentions = [];
  };
  let length = 0;
  for (const userId of userIds) {
    const mention = `<@${userId}>`;
    if (length + mention.length + 1 > MAX_MENTION_CONTENT_LENGTH) {
      flush();
      length = 0;
    }
    mentions.push(mention);
    length += mention.length + 1;
  }
  flush();
  return messages;
};

export const handleCwlPing = async (
  interaction: APIChatInputApplicationCommandInteraction
) => {
  if (!interaction.guild_id || !interaction.channel_id) {
    throw new Error("CWL pings can only be sent from a server channel.");
  }
  if (!canManageCwlDashboard(interaction.guild_id, interaction.member)) {
    await updateResponse(interaction.application_id, interaction.token, {
      content: "Only server admins can ping CWL rosters.",
    });
    return;
  }
  const guildId = interaction.guild_id;
  const signupName =
    getCommandOptionData<APIApplicationCommandInteractionDataStringOption>(
      interaction,
      "signup-name"
    ).value;
  const signup = await findCwlSignupByName(guildId, signupName);
  if (!signup || signup.clans.length === 0) {
    throw new Error(`No clans are configured for "${signupName}".`);
  }

  for (const clan of signup.clans) {
    await refreshCwlRosterAccounts(guildId, clan);
  }
  await saveCwlSignup(signup);

  let pingCount = 0;
  for (const clan of signup.clans) {
    const messages = buildCwlPingMessages(
      clan.name,
      getCwlPlayersOutOfClan(clan)
    );
    for (const message of messages) {
      await sendMessage(
        {
          content: message.content,
          allowed_mentions: { parse: [], users: message.userIds },
        },
        interaction.channel_id
      );
      pingCount += message.userIds.length;
    }
  }

  await updateResponse(interaction.application_id, interaction.token, {
    content:
      pingCount === 0
        ? `Everyone on the **${signup.signupName}** rosters is in their CWL clan.`
        : `Pinged ${pingCount} player(s) who are not in their CWL clan.`,
  });
};
