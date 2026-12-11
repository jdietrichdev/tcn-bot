import { APIModalSubmitInteraction, ComponentType } from "discord-api-types/v10";
import { sendMessage, updateResponse } from "../../src/adapters/discord-adapter";
import { submitSupportModal } from "../../src/modal-handlers/support";
import { getConfig } from "../../src/util/serverConfig";

jest.mock("../../src/adapters/discord-adapter", () => ({
  sendMessage: jest.fn(), updateResponse: jest.fn(),
}));

const interaction = {
  guild_id: "1021786969077973022", application_id: "app", token: "token",
  member: { user: { id: "123" } },
  data: { components: [{ type: ComponentType.ActionRow, components: [
    { type: ComponentType.TextInput, custom_id: "playerTag", value: "#abc" },
    { type: ComponentType.TextInput, custom_id: "issue", value: "Need help" },
  ] }] },
} as unknown as APIModalSubmitInteraction;

describe("support questionnaire", () => {
  beforeEach(() => jest.clearAllMocks());

  it("sends the answers to the test server review channel", async () => {
    await submitSupportModal(interaction);
    expect(sendMessage).toHaveBeenCalledWith(expect.objectContaining({
      embeds: [expect.objectContaining({ fields: expect.arrayContaining([
        { name: "Player tag", value: "#ABC" },
        { name: "Question or issue", value: "Need help" },
        { name: "User ID", value: "123" },
      ]) })],
    }), getConfig(interaction.guild_id!).SUPPORT_REVIEW_CHANNEL);
    expect(updateResponse).toHaveBeenCalledWith("app", "token", {
      content: "Your ticket has been sent to the staff for review. We will get to it ASAP. You will be mentioned in a private channel after your ticket has been reviewed.",
    });
  });

  it("rejects tags that cannot safely identify a player", async () => {
    const invalid = {
      ...interaction,
      data: { ...interaction.data, components: [{ type: ComponentType.ActionRow, components: [
        { type: ComponentType.TextInput, custom_id: "playerTag", value: "tag:123" },
        { type: ComponentType.TextInput, custom_id: "issue", value: "Need help" },
      ] }] },
    } as APIModalSubmitInteraction;
    await submitSupportModal(invalid);
    expect(sendMessage).not.toHaveBeenCalled();
    expect(updateResponse).toHaveBeenCalledWith("app", "token", expect.objectContaining({ content: expect.stringContaining("valid player tag") }));
  });
});
