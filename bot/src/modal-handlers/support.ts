import {
  APIApplicationCommandInteraction,
  APIInteractionResponse,
  APIMessageComponentInteraction,
  APIModalSubmitInteraction,
  ButtonStyle,
  ComponentType,
  InteractionResponseType,
  TextInputStyle,
} from "discord-api-types/v10";
import { sendMessage, updateResponse } from "../adapters/discord-adapter";
import { getModalTextInputs } from "../util/modalComponents";
import { getConfig } from "../util/serverConfig";

export const createSupportModal = (
  interaction: APIMessageComponentInteraction | APIApplicationCommandInteraction
): APIInteractionResponse => {
  if (!interaction.guild_id || !getConfig(interaction.guild_id).SUPPORT_REVIEW_CHANNEL) {
    throw new Error("Support is not configured in this server.");
  }
  return {
    type: InteractionResponseType.Modal,
    data: {
      custom_id: "supportModal",
      title: "Request Support",
      components: [
        { type: ComponentType.ActionRow, components: [{
          type: ComponentType.TextInput, custom_id: "playerTag", label: "Clash of Clans player tag",
          style: TextInputStyle.Short, required: true, max_length: 20,
        }] },
        { type: ComponentType.ActionRow, components: [{
          type: ComponentType.TextInput, custom_id: "issue", label: "What question or issue do you have?",
          style: TextInputStyle.Paragraph, required: true, max_length: 1000,
        }] },
      ],
    },
  };
};

export const submitSupportModal = async (interaction: APIModalSubmitInteraction) => {
  if (!interaction.guild_id || !interaction.member) throw new Error("Server only.");
  const config = getConfig(interaction.guild_id);
  if (!config.SUPPORT_REVIEW_CHANNEL) throw new Error("Support is not configured in this server.");
  const inputs = getModalTextInputs(interaction);
  const playerTag = inputs.find((input) => input.custom_id === "playerTag")?.value.trim().toUpperCase();
  const issue = inputs.find((input) => input.custom_id === "issue")?.value.trim();
  if (!playerTag || !issue) {
    await updateResponse(interaction.application_id, interaction.token, { content: "Please provide both your player tag and your question or issue." });
    return;
  }
  if (!/^#?[A-Z0-9]{3,15}$/.test(playerTag)) {
    await updateResponse(interaction.application_id, interaction.token, { content: "Please provide a valid player tag (letters and numbers, optionally starting with #)." });
    return;
  }
  try {
    await sendMessage({
      content: `<@&${config.RECRUITER_ROLE}>`,
      allowed_mentions: { parse: [], roles: [config.RECRUITER_ROLE] },
      embeds: [{
        title: "Support request",
        fields: [
          { name: "Player tag", value: playerTag },
          { name: "Question or issue", value: issue },
          { name: "User ID", value: interaction.member.user.id },
        ],
      }],
      components: [{
        type: ComponentType.ActionRow,
        components: [{ type: ComponentType.Button, style: ButtonStyle.Success, label: "Accept", custom_id: "supportAccept" }],
      }],
    }, config.SUPPORT_REVIEW_CHANNEL);
    await updateResponse(interaction.application_id, interaction.token, {
      content: "Your ticket has been sent to the staff for review. We will get to it ASAP. You will be mentioned in a private channel after your ticket has been reviewed.",
    });
  } catch (error) {
    console.error("Failed to submit support request", error);
    await updateResponse(interaction.application_id, interaction.token, {
      content: "Could not submit your support request. Please try again or contact staff.",
    });
  }
};
