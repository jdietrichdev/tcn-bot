import { PutCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { APIMessageComponentInteraction, PermissionFlagsBits } from "discord-api-types/v10";
import { createChannel, sendMessage, updateMessage, updateResponse } from "../../src/adapters/discord-adapter";
import { dynamoDbClient } from "../../src/clients/dynamodb-client";
import { acceptSupportTicket } from "../../src/component-handlers/supportTicket";
import { getConfig } from "../../src/util/serverConfig";

jest.mock("../../src/adapters/discord-adapter", () => ({
  createChannel: jest.fn(), sendMessage: jest.fn(), updateMessage: jest.fn(), updateResponse: jest.fn(),
}));
jest.mock("../../src/clients/dynamodb-client", () => ({ dynamoDbClient: { send: jest.fn() } }));

const guildId = "1310007885656363068";
const config = getConfig(guildId);
const interaction = {
  guild_id: guildId, application_id: "app", token: "token",
  channel: { id: config.SUPPORT_REVIEW_CHANNEL },
  member: { user: { id: "staff" }, roles: [config.RECRUITER_ROLE], permissions: "0" },
  message: { id: "review", embeds: [{ fields: [
    { name: "User ID", value: "123" }, { name: "Player tag", value: "#ABC" },
    { name: "Question or issue", value: "Help" },
  ] }] },
} as unknown as APIMessageComponentInteraction;

describe("support ticket review", () => {
  beforeEach(() => {
    jest.resetAllMocks();
    jest.mocked(createChannel).mockResolvedValue({ id: "channel" } as never);
    jest.mocked(dynamoDbClient.send).mockResolvedValue({} as never);
  });

  it("rejects non-staff without creating a ticket", async () => {
    await acceptSupportTicket({ ...interaction, member: { ...interaction.member!, roles: [] } });
    expect(dynamoDbClient.send).not.toHaveBeenCalled();
    expect(createChannel).not.toHaveBeenCalled();
  });

  it("opens a private channel in the support category and records the ticket", async () => {
    await acceptSupportTicket(interaction);
    expect(createChannel).toHaveBeenCalledWith(expect.objectContaining({
      parent_id: config.SUPPORT_CATEGORY, topic: "Support ticket for #ABC:123",
      permission_overwrites: expect.arrayContaining([
        expect.objectContaining({ id: guildId, deny: PermissionFlagsBits.ViewChannel.toString() }),
        expect.objectContaining({ id: "123" }),
      ]),
    }), guildId);
    const commands = jest.mocked(dynamoDbClient.send).mock.calls.map(([command]) => command);
    expect(commands[0]).toBeInstanceOf(PutCommand);
    expect(commands[1]).toBeInstanceOf(UpdateCommand);
    expect(sendMessage).toHaveBeenCalledWith(expect.objectContaining({ embeds: expect.any(Array) }), "channel");
    expect(updateMessage).toHaveBeenCalled();
  });

  it("does not create another channel when the request was already accepted", async () => {
    const error = new Error("already accepted");
    error.name = "ConditionalCheckFailedException";
    jest.mocked(dynamoDbClient.send).mockRejectedValueOnce(error as never);
    await acceptSupportTicket(interaction);
    expect(createChannel).not.toHaveBeenCalled();
    expect(updateResponse).toHaveBeenCalledWith("app", "token", expect.objectContaining({ content: expect.stringContaining("already") }));
  });

  it("reports the created channel if opening the ticket fails partway through", async () => {
    jest.mocked(dynamoDbClient.send).mockResolvedValueOnce({} as never)
      .mockRejectedValueOnce(new Error("index failed") as never);
    const log = jest.spyOn(console, "error").mockImplementation(() => undefined);
    await acceptSupportTicket(interaction);
    expect(updateResponse).toHaveBeenCalledWith("app", "token",
      expect.objectContaining({ content: expect.stringContaining("<#channel>") }));
    expect(sendMessage).not.toHaveBeenCalled();
    log.mockRestore();
  });
});
