import { APIChatInputApplicationCommandInteraction, ButtonStyle, ComponentType } from "discord-api-types/v10";
import { sendMessage } from "../../src/adapters/discord-adapter";
import { handleSupportPanel } from "../../src/command-handlers/supportPanel";
import { getConfig } from "../../src/util/serverConfig";

jest.mock("../../src/adapters/discord-adapter", () => ({
  sendMessage: jest.fn(), updateResponse: jest.fn(),
}));

test("posts the branded support panel and request button", async () => {
  const guildId = "1310007885656363068";
  const config = getConfig(guildId);
  const interaction = {
    guild_id: guildId, application_id: "app", token: "token",
    member: { roles: [config.ADMIN_ROLE], permissions: "0" },
  } as unknown as APIChatInputApplicationCommandInteraction;

  await handleSupportPanel(interaction);

  expect(sendMessage).toHaveBeenCalledWith({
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
      components: [{
        type: ComponentType.Button, style: ButtonStyle.Primary,
        emoji: { name: "⚙️" }, label: "Request ticket", custom_id: "supportOpen",
      }],
    }],
  }, config.SUPPORT_PANEL_CHANNEL);
});
