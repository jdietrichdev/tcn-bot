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
      author: {
        name: "The Point Alliance",
        icon_url: "https://images-ext-1.discordapp.net/external/5TLPW34JveeRR-QrB_fzOLgEozW022Mfdy_gjvbsYMg/https/cdn.discordapp.com/icons/1310007885656363068/a_be409492334c99d7ae601a20db8d95b2.gif",
      },
      title: "Support Ticket",
      description: "Need help? Open a support request and tell us your player tag and question or issue. Staff will review your ticket request shortly. You will be mentioned in a private channel once it is reviewed.",
    }],
    components: [{
      type: ComponentType.ActionRow,
      components: [{ type: ComponentType.Button, style: ButtonStyle.Primary, emoji: { name: "⚙️" }, label: "Request ticket", custom_id: "supportOpen" }],
    }],
  }, config.SUPPORT_PANEL_CHANNEL);
  await updateResponse(interaction.application_id, interaction.token, {
    content: `Support panel posted in <#${config.SUPPORT_PANEL_CHANNEL}>.`,
  });
};
