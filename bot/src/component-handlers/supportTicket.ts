import { PutCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import {
  APIMessageComponentInteraction,
  ChannelType,
  ComponentType,
  OverwriteType,
  PermissionFlagsBits,
} from "discord-api-types/v10";
import { createChannel, sendMessage, updateMessage, updateResponse } from "../adapters/discord-adapter";
import { dynamoDbClient } from "../clients/dynamodb-client";
import { getConfig, ServerConfig } from "../util/serverConfig";
import { BUTTONS } from "./buttons";

export const isSupportStaff = (roles: string[], permissions: string, config: ServerConfig) =>
  [config.ADMIN_ROLE, config.RECRUITER_ROLE, config.CO_LEAD_ROLE]
    .some((role) => !!role && roles.includes(role)) ||
  (BigInt(permissions) & PermissionFlagsBits.Administrator) !== 0n;

export const acceptSupportTicket = async (interaction: APIMessageComponentInteraction) => {
  if (!interaction.guild_id || !interaction.member) throw new Error("Server only.");
  const guildId = interaction.guild_id;
  const config = getConfig(guildId);
  if (!config.SUPPORT_CATEGORY || !config.SUPPORT_REVIEW_CHANNEL ||
      interaction.channel.id !== config.SUPPORT_REVIEW_CHANNEL) {
    throw new Error("Support is not configured for this review channel.");
  }
  if (!isSupportStaff(interaction.member.roles, interaction.member.permissions, config)) {
    await updateResponse(interaction.application_id, interaction.token, { content: "Only staff can accept support requests." });
    return;
  }
  const embed = interaction.message.embeds[0];
  const userId = embed?.fields?.find((field) => field.name === "User ID")?.value;
  const tag = embed?.fields?.find((field) => field.name === "Player tag")?.value;
  const issue = embed?.fields?.find((field) => field.name === "Question or issue")?.value;
  if (!userId || !/^\d+$/.test(userId) || !tag || !issue) throw new Error("Invalid support request.");

  try {
    await dynamoDbClient.send(new PutCommand({
      TableName: "BotTable",
      Item: { pk: guildId, sk: `supportRequest#${interaction.message.id}`, userId, status: "accepted" },
      ConditionExpression: "attribute_not_exists(pk)",
    }));
  } catch (error) {
    if (error instanceof Error && error.name === "ConditionalCheckFailedException") {
      await updateResponse(interaction.application_id, interaction.token, { content: "This support request has already been accepted." });
      return;
    }
    console.error("Failed to claim support request", error);
    await updateResponse(interaction.application_id, interaction.token, { content: "Could not accept this support request. Please try again or contact an admin." });
    return;
  }
  let createdChannelId: string | undefined;
  try {
    const channel = await createChannel({
      name: `support-${userId}`,
      type: ChannelType.GuildText,
      topic: `Support ticket for ${tag}:${userId}`,
      parent_id: config.SUPPORT_CATEGORY,
      permission_overwrites: [
        { id: guildId, type: OverwriteType.Role, allow: "0", deny: PermissionFlagsBits.ViewChannel.toString() },
        ...[...new Set([config.ADMIN_ROLE, config.RECRUITER_ROLE, config.CO_LEAD_ROLE].filter((role): role is string => !!role))]
          .map((id) => ({ id, type: OverwriteType.Role, allow: (PermissionFlagsBits.ViewChannel | PermissionFlagsBits.SendMessages | PermissionFlagsBits.ReadMessageHistory).toString(), deny: "0" })),
        ...[userId, config.BOT_ID].map((id) => ({
          id, type: OverwriteType.Member,
          allow: (PermissionFlagsBits.ViewChannel | PermissionFlagsBits.SendMessages | PermissionFlagsBits.ReadMessageHistory).toString(),
          deny: "0",
        })),
      ],
    }, guildId);
    createdChannelId = channel.id;
    await dynamoDbClient.send(new UpdateCommand({
      TableName: "BotTable",
      Key: { pk: guildId, sk: "tickets" },
      UpdateExpression: "SET #tickets = list_append(if_not_exists(#tickets, :empty), :new)",
      ExpressionAttributeNames: { "#tickets": "tickets" },
      ExpressionAttributeValues: { ":empty": [], ":new": [{ ticketChannel: channel.id, userId, type: "support" }] },
    }));
    await sendMessage({
      content: `<@${userId}> Your support request has been accepted.`,
      allowed_mentions: { parse: [], users: [userId] },
      embeds: [{ title: "Support request", fields: [{ name: "Player tag", value: tag }, { name: "Question or issue", value: issue }] }],
      components: [{ type: ComponentType.ActionRow, components: [BUTTONS.CLOSE_TICKET] }],
    }, channel.id);
    await updateMessage(interaction.channel.id, interaction.message.id, {
      content: `Accepted by <@${interaction.member.user.id}>: <#${channel.id}>`,
      components: [],
      allowed_mentions: { parse: [] },
    });
    await updateResponse(interaction.application_id, interaction.token, { content: `Support ticket opened: <#${channel.id}>.` });
  } catch (error) {
    console.error("Failed to open accepted support ticket", error);
    await updateResponse(interaction.application_id, interaction.token, {
      content: `Could not finish opening the ticket.${createdChannelId ? ` A channel was created: <#${createdChannelId}>.` : " Check for a partially created channel."} An admin must investigate and clear the request lock before retrying.`,
    });
  }
};
