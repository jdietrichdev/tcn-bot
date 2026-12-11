import { DeleteCommand, GetCommand, PutCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
import {
  APIChatInputApplicationCommandInteraction,
  ChannelType,
  PermissionFlagsBits,
} from "discord-api-types/v10";
import {
  deleteChannel,
  deleteMessage,
  getGuildChannels,
  getServerUser,
  grantRole,
  removeRole,
  updateResponse,
} from "../adapters/discord-adapter";
import { dynamoDbClient } from "../clients/dynamodb-client";
import { isCwlSignupRecord } from "../util/cwlSignup";
import { DiscordError } from "../util/errors";
import { getConfig, getCwlClanRoleId } from "../util/serverConfig";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const listRecords = async (guildId: string, prefix: string) => {
  const items: Array<Record<string, unknown> & { sk: string }> = [];
  let lastKey: Record<string, unknown> | undefined;
  do {
    const response = await dynamoDbClient.send(new QueryCommand({
      TableName: "BotTable",
      KeyConditionExpression: "pk = :pk AND begins_with(sk, :prefix)",
      ConsistentRead: true,
      ExpressionAttributeValues: { ":pk": guildId, ":prefix": prefix },
      ExclusiveStartKey: lastKey,
    }));
    for (const item of response.Items ?? []) {
      if (!isRecord(item) || typeof item.sk !== "string") {
        throw new Error(`Invalid ${prefix} record; cleanup was stopped.`);
      }
      items.push({ ...item, sk: item.sk });
    }
    lastKey = response.LastEvaluatedKey;
  } while (lastKey);
  return items;
};

const ignoreMissing = async (operation: () => Promise<unknown>) => {
  try {
    await operation();
  } catch (error) {
    if (!(error instanceof DiscordError) || error.statusCode !== 404) throw error;
  }
};

export const handleCwlClose = async (
  interaction: APIChatInputApplicationCommandInteraction
) => {
  const guildId = interaction.guild_id;
  if (!guildId || !interaction.member) {
    throw new Error("CWL signups can only be closed in a server.");
  }
  const config = getConfig(guildId);
  const isAdmin =
    interaction.member.roles.includes(config.ADMIN_ROLE) ||
    (BigInt(interaction.member.permissions) & PermissionFlagsBits.Administrator) !== 0n;
  if (!isAdmin) {
    await updateResponse(interaction.application_id, interaction.token, {
      content: "Only server admins can close CWL signups.",
    });
    return;
  }

  try {
    const [signups, activeTickets, ticketResponse, channels] = await Promise.all([
      listRecords(guildId, "signup#"),
      listRecords(guildId, "cwlTryout#"),
      dynamoDbClient.send(new GetCommand({
        TableName: "BotTable",
        Key: { pk: guildId, sk: "tickets" },
        ConsistentRead: true,
      })),
      getGuildChannels(guildId),
    ]);

    const users = new Set<string>();
    const roles = new Set<string>([
      ...Object.values(config.CWL_CLAN_ROLES ?? {}),
      config.CWL_GENERAL_ROLE,
      config.CWL_READY_ROLE ?? "",
      config.CWL_TRYOUT_PENDING_ROLE ?? "",
    ].filter(Boolean));
    const messages = new Map<string, { channelId: string; messageId: string }>();
    const addMessage = (channelId: string, messageId: string) =>
      messages.set(`${channelId}:${messageId}`, { channelId, messageId });

    for (const signup of signups) {
      if (isCwlSignupRecord(signup)) {
        for (const clan of signup.clans) {
          for (const account of clan.accounts ?? []) users.add(account.userId);
          const roleId = getCwlClanRoleId(config, clan);
          if (roleId) roles.add(roleId);
          for (const role of clan.bulkRoleIds ?? []) roles.add(role);
          if (clan.messageId) {
            if (!signup.channelId) throw new Error("A CWL roster message has no channel.");
            addMessage(signup.channelId, clan.messageId);
          }
        }
        if (signup.dashboardMessageId) {
          if (!signup.dashboardChannelId) throw new Error("A CWL dashboard message has no channel.");
          addMessage(signup.dashboardChannelId, signup.dashboardMessageId);
        }
      } else if (!Array.isArray(signup.accounts)) {
        throw new Error(`Unrecognized CWL signup ${signup.sk}; cleanup was stopped.`);
      }
      if (signup.accounts !== undefined) {
        if (!Array.isArray(signup.accounts)) throw new Error("Invalid legacy CWL accounts.");
        for (const account of signup.accounts) {
          if (!isRecord(account) || typeof account.id !== "string") {
            throw new Error("Invalid legacy CWL account.");
          }
          users.add(account.id);
        }
      }
      if (signup.message !== undefined) {
        if (typeof signup.message !== "string" || !config.CWL_SIGNUP_CHANNEL) {
          throw new Error("A legacy CWL signup message has no channel or message ID.");
        }
        addMessage(config.CWL_SIGNUP_CHANNEL, signup.message);
      }
    }
    const statusRolesMissing = !config.CWL_PENDING_ROLE && !config.CWL_READY_ROLE;
    if (users.size && (!config.CWL_PENDING_ROLE || !config.CWL_READY_ROLE) &&
        !(statusRolesMissing && config.CWL_CLOSE_ALLOW_MISSING_STATUS_ROLES)) {
      throw new Error("CWL Pending and CWL Ready roles must be configured before closing signups.");
    }
    if (config.CWL_PENDING_ROLE) roles.delete(config.CWL_PENDING_ROLE);

    const ticketData: unknown = ticketResponse.Item;
    if (ticketData !== undefined && (!isRecord(ticketData) || !Array.isArray(ticketData.tickets))) {
      throw new Error("Invalid ticket index; cleanup was stopped.");
    }
    const tickets: unknown[] = isRecord(ticketData) && Array.isArray(ticketData.tickets)
      ? ticketData.tickets : [];
    const ticketChannels = new Set<string>();
    const tryoutUsers = new Set<string>();
    for (const ticket of tickets) {
      if (!isRecord(ticket) || ticket.type !== "cwl-tryout") continue;
      if (typeof ticket.ticketChannel !== "string" || typeof ticket.userId !== "string") {
        throw new Error("Invalid CWL tryout ticket index entry.");
      }
      ticketChannels.add(ticket.ticketChannel);
      tryoutUsers.add(ticket.userId);
    }
    for (const ticket of activeTickets) {
      if (typeof ticket.channelId !== "string" || typeof ticket.sk !== "string") {
        throw new Error("Invalid active CWL tryout ticket.");
      }
      ticketChannels.add(ticket.channelId);
      const userId = ticket.sk.split("#")[1];
      if (!userId) throw new Error("Invalid active CWL tryout ticket user.");
      tryoutUsers.add(userId);
    }
    for (const channel of channels) {
      if (channel.type !== ChannelType.GuildText || !("topic" in channel) ||
          typeof channel.topic !== "string") continue;
      const match = /^CWL tryout for #?[A-Z0-9]+:(\d+)$/i.exec(channel.topic);
      if (match) {
        ticketChannels.add(channel.id);
        tryoutUsers.add(match[1]);
      }
    }

    for (const { channelId, messageId } of messages.values()) {
      await ignoreMissing(() => deleteMessage(channelId, messageId));
    }
    for (const userId of new Set([...users, ...tryoutUsers])) {
      let member;
      try {
        member = await getServerUser(guildId, userId);
      } catch (error) {
        if (error instanceof DiscordError && error.statusCode === 404) continue;
        throw error;
      }
      const rolesToRemove = users.has(userId)
        ? roles
        : new Set(config.CWL_TRYOUT_PENDING_ROLE ? [config.CWL_TRYOUT_PENDING_ROLE] : []);
      for (const roleId of rolesToRemove) {
        if (member.roles.includes(roleId)) await removeRole(guildId, userId, roleId, true);
      }
      if (users.has(userId) && config.CWL_PENDING_ROLE && !member.roles.includes(config.CWL_PENDING_ROLE)) {
        await grantRole(guildId, userId, config.CWL_PENDING_ROLE, true);
      }
    }
    for (const channelId of ticketChannels) {
      await ignoreMissing(() => deleteChannel(channelId));
    }
    if (isRecord(ticketData) && tickets.some((ticket) => isRecord(ticket) && ticket.type === "cwl-tryout")) {
      await dynamoDbClient.send(new PutCommand({
        TableName: "BotTable",
        Item: { ...ticketData, tickets: tickets.filter((ticket) => !isRecord(ticket) || ticket.type !== "cwl-tryout") },
        ConditionExpression: "#tickets = :previous",
        ExpressionAttributeNames: { "#tickets": "tickets" },
        ExpressionAttributeValues: { ":previous": tickets },
      }));
    }
    for (const record of [...activeTickets, ...signups]) {
      await dynamoDbClient.send(new DeleteCommand({
        TableName: "BotTable",
        Key: { pk: guildId, sk: record.sk },
      }));
    }
    await updateResponse(interaction.application_id, interaction.token, {
      content: `Closed ${signups.length} CWL signup(s), removed ${ticketChannels.size} tryout ticket(s), and cleaned roles for ${users.size} signed-up member(s).` +
        (users.size && statusRolesMissing ? " CWL Pending and Ready roles are not configured in this server, so status roles were not changed." : ""),
    });
  } catch (error) {
    console.error("Failed to close CWL signups", error);
    await updateResponse(interaction.application_id, interaction.token, {
      content: "CWL cleanup did not complete. Some resources may already have been removed; fix the error and run /cwl-close again.",
    });
  }
};
