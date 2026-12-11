import {
  APIMessageComponentInteraction,
  APITextChannel,
  ComponentType,
  OverwriteType,
} from "discord-api-types/v10";
import { ServerConfig } from "../util/serverConfig";
import {
  deleteResponse,
  moveChannel,
  sendMessage,
  updateChannelPermissions,
  updateMessage,
  updateResponse,
} from "../adapters/discord-adapter";
import { determineRolesButton, isActorAdmin, isActorRecruiter } from "./utils";
import { BUTTONS } from "./buttons";
import { deleteTicketChannel, ensureArchiveCapacity } from "../util/ticketDeletion";
import { isSupportStaff } from "./supportTicket";

export const closeTicket = async (
  interaction: APIMessageComponentInteraction,
  config: ServerConfig
) => {
  try {
    const channelTopic = (interaction.channel as APITextChannel).topic;
    const hasCwlTryoutStaffRole =
      typeof channelTopic === "string" &&
      channelTopic.startsWith("CWL tryout for ") &&
      (config.CWL_TRYOUT_STAFF_ROLES?.some((roleId) =>
        interaction.member?.roles.includes(roleId)
      ) ??
        false);
    if (
      hasCwlTryoutStaffRole ||
      (typeof channelTopic === "string" && channelTopic.startsWith("Support ticket for ") &&
        !!interaction.member && isSupportStaff(interaction.member.roles, interaction.member.permissions, config)) ||
      (await isActorRecruiter(
        interaction.guild_id!,
        interaction.member!.user.id,
        config
      )) ||
      (await isActorAdmin(
        interaction.guild_id!,
        interaction.member!.user.id,
        config
      ))
    ) {
      const channelId = interaction.message.channel_id;
      if (typeof channelTopic !== "string") {
        throw new Error("Could not identify the ticket owner.");
      }
      const userId = channelTopic.split(":")[1];
      if (!userId) {
        throw new Error("Could not identify the ticket owner.");
      }
      if (channelTopic.startsWith("CWL tryout for ") || channelTopic.startsWith("Support ticket for ")) {
        const isSupport = channelTopic.startsWith("Support ticket for ");
        if (isSupport && !config.SUPPORT_ARCHIVE_CHANNEL) {
          throw new Error("No support transcript channel is configured.");
        }
        await deleteTicketChannel({
          guildId: interaction.guild_id!,
          channelId,
          config,
          deletedById: interaction.member!.user.id,
          deletedByUsername: interaction.member!.user.username,
          deletionReason: isSupport ? "Support ticket closed." : "CWL tryout ticket closed.",
          transcriptChannelId: isSupport ? config.SUPPORT_ARCHIVE_CHANNEL : undefined,
        });
        return;
      }
      if (config.ARCHIVE_CATEGORY) {
        await ensureArchiveCapacity(interaction.guild_id!, config, {
          triggeredById: interaction.member?.user.id,
        });
        await moveChannel(channelId, config.ARCHIVE_CATEGORY);
      } else {
        throw new Error("No archive category is configured for this server.");
      }
      await updateChannelPermissions(channelId, userId, {
        type: OverwriteType.Member,
        allow: "0",
        deny: "0",
      });
      await sendMessage(
        {
          content: `${interaction.member?.user.username} has closed the ticket`,
        },
        channelId
      );
      await updateMessage(interaction.channel.id, interaction.message.id, {
        components: [
          {
            type: ComponentType.ActionRow,
            components: [
              BUTTONS.REOPEN_TICKET,
              BUTTONS.DELETE_TICKET,
              await determineRolesButton(
                interaction.guild_id!,
                userId,
                config
              ),
            ],
          },
        ],
      });
      if (config.ARCHIVE_CATEGORY) {
        await ensureArchiveCapacity(interaction.guild_id!, config, {
          triggeredById: interaction.member?.user.id,
        });
      }
    } else {
      await sendMessage(
        {
          content: `You do not have permission to close this ticket <@${interaction.member?.user.id}>`,
        },
        interaction.channel.id
      );
    }
    await deleteResponse(interaction.application_id, interaction.token);
  } catch (err) {
    console.error("Failed to close ticket:", err);
    await updateResponse(interaction.application_id, interaction.token, {
      content:
        "There was an issue closing this ticket, please try again or reach out to admins",
    });
  }
};
