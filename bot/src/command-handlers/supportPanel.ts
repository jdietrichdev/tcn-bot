import { APIChatInputApplicationCommandInteraction, ButtonStyle, ComponentType, PermissionFlagsBits } from "discord-api-types/v10";
import { sendMessage, updateResponse } from "../adapters/discord-adapter";
import { getConfig } from "../util/serverConfig";

export const handleSupportPanel = async (interaction: APIChatInputApplicationCommandInteraction) => {
  if (!interaction.guild_id || !interaction.member) throw new Error("Server only.");
  const config = getConfig(interaction.guild_id);
  if (!config.SUPPORT_PANEL_CHANNEL) throw new Error("Support is not configured in this server.");
  if (!interaction.member.roles.includes(config.ADMIN_ROLE) &&
      (BigInt(interaction.member.permissions) & PermissionFlagsBits.Administrator) === 0n) {
    await updateResponse(interaction.application_id, interaction.token, { content: "Only server admins can post the support panel." });
    return;
  }
  await sendMessage({
    embeds: [{
      title: "Support",
      description: "Need help? Open a support request and tell us your player tag and question or issue. Staff will review your request before opening a private ticket.",
    }],
    components: [{
      type: ComponentType.ActionRow,
      components: [{ type: ComponentType.Button, style: ButtonStyle.Primary, label: "Request Support", custom_id: "supportOpen" }],
    }],
  }, config.SUPPORT_PANEL_CHANNEL);
  await updateResponse(interaction.application_id, interaction.token, {
    content: `Support panel posted in <#${config.SUPPORT_PANEL_CHANNEL}>.`,
  });
};
