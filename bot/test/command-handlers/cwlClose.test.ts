import { DeleteCommand, GetCommand, PutCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
import { APIChatInputApplicationCommandInteraction, ChannelType } from "discord-api-types/v10";
import { deleteChannel, deleteMessage, getGuildChannels, getServerUser, grantRole, removeRole, updateResponse } from "../../src/adapters/discord-adapter";
import { dynamoDbClient } from "../../src/clients/dynamodb-client";
import { handleCwlClose } from "../../src/command-handlers/cwlClose";
import { getConfig } from "../../src/util/serverConfig";
import { DiscordError } from "../../src/util/errors";

jest.mock("../../src/adapters/discord-adapter", () => ({
  deleteChannel: jest.fn(), deleteMessage: jest.fn(), getGuildChannels: jest.fn(),
  getServerUser: jest.fn(), grantRole: jest.fn(), removeRole: jest.fn(), updateResponse: jest.fn(),
}));
jest.mock("../../src/clients/dynamodb-client", () => ({ dynamoDbClient: { send: jest.fn() } }));

const guildId = "1310007885656363068";
const config = getConfig(guildId);
const interaction = {
  guild_id: guildId, application_id: "app", token: "token",
  member: { roles: [config.ADMIN_ROLE], permissions: "0" },
} as unknown as APIChatInputApplicationCommandInteraction;

describe("CWL close", () => {
  beforeEach(() => {
    jest.resetAllMocks();
    jest.mocked(getGuildChannels).mockResolvedValue([
      { id: "orphan", type: ChannelType.GuildText, topic: "CWL tryout for #ABC:123" },
    ] as never);
    jest.mocked(getServerUser).mockResolvedValue({ roles: ["clan-role", config.CWL_READY_ROLE, config.CWL_TRYOUT_PENDING_ROLE] } as never);
    jest.mocked(dynamoDbClient.send).mockImplementation((async (command: QueryCommand | GetCommand | PutCommand | DeleteCommand) => {
      if (command instanceof QueryCommand) {
        return command.input.ExpressionAttributeValues?.[":prefix"] === "signup#"
          ? { Items: [{ pk: guildId, sk: "signup#one", signupName: "One", channelId: "rosters", clans: [
            { name: "Clan", tag: "ABC", league: "Gold", link: "url", roleId: "clan-role", messageId: "message", accounts: [{ userId: "123", playerTag: "#ABC" }, { userId: "123", playerTag: "#DEF" }] },
          ] }] }
          : { Items: [{ pk: guildId, sk: "cwlTryout#123#ABC#cat", channelId: "ticket" }] };
      }
      if (command instanceof GetCommand) return { Item: { pk: guildId, sk: "tickets", tickets: [
        { ticketChannel: "ticket", userId: "123", type: "cwl-tryout" },
        { ticketChannel: "application", userId: "456" },
      ] } };
      return {};
    }) as never);
  });

  it("only allows admins, not CWL staff", async () => {
    const staff = { ...interaction, member: { ...interaction.member!, roles: [config.CWL_TRYOUT_STAFF_ROLES![0]] } };
    await handleCwlClose(staff);
    expect(dynamoDbClient.send).not.toHaveBeenCalled();
    expect(updateResponse).toHaveBeenCalledWith("app", "token", expect.objectContaining({ content: expect.stringContaining("Only server admins") }));
  });

  it("cleans unique users, roster messages, indexed and orphan tryouts while preserving other tickets", async () => {
    await handleCwlClose(interaction);
    expect(deleteMessage).toHaveBeenCalledWith("rosters", "message");
    expect(removeRole).toHaveBeenCalledWith(guildId, "123", "clan-role", true);
    expect(removeRole).toHaveBeenCalledWith(guildId, "123", config.CWL_READY_ROLE, true);
    expect(grantRole).toHaveBeenCalledTimes(1);
    expect(grantRole).toHaveBeenCalledWith(guildId, "123", config.CWL_PENDING_ROLE, true);
    expect(deleteChannel).toHaveBeenCalledTimes(2);
    expect(deleteChannel).toHaveBeenCalledWith("ticket");
    expect(deleteChannel).toHaveBeenCalledWith("orphan");
    const commands = jest.mocked(dynamoDbClient.send).mock.calls.map(([command]) => command);
    const put = commands.find((command) => command instanceof PutCommand) as PutCommand;
    expect(put.input.Item?.tickets).toEqual([{ ticketChannel: "application", userId: "456" }]);
    expect(commands.filter((command) => command instanceof DeleteCommand)).toHaveLength(2);
  });

  it("retains indexes for retry when role cleanup fails", async () => {
    jest.mocked(removeRole).mockRejectedValueOnce(new Error("Missing permissions"));
    const log = jest.spyOn(console, "error").mockImplementation(() => undefined);
    await handleCwlClose(interaction);
    expect(jest.mocked(dynamoDbClient.send).mock.calls.some(([command]) => command instanceof DeleteCommand)).toBe(false);
    expect(updateResponse).toHaveBeenCalledWith("app", "token", expect.objectContaining({ content: expect.stringContaining("did not complete") }));
    log.mockRestore();
  });

  it("can retry when the roster message or ticket channel was already deleted", async () => {
    jest.mocked(deleteMessage).mockRejectedValueOnce(new DiscordError("Missing", "Unknown message", 404));
    jest.mocked(deleteChannel).mockRejectedValueOnce(new DiscordError("Missing", "Unknown channel", 404));
    await handleCwlClose(interaction);
    expect(jest.mocked(dynamoDbClient.send).mock.calls.filter(([command]) => command instanceof DeleteCommand)).toHaveLength(2);
    expect(updateResponse).toHaveBeenCalledWith("app", "token", expect.objectContaining({ content: expect.stringContaining("Closed 1") }));
  });

  it("cleans test-server signups and tryouts without configured status roles", async () => {
    const testGuildId = "1021786969077973022";
    const testInteraction = {
      ...interaction,
      guild_id: testGuildId,
      member: { ...interaction.member!, roles: [getConfig(testGuildId).ADMIN_ROLE] },
    };
    await handleCwlClose(testInteraction);
    expect(deleteMessage).toHaveBeenCalledWith("rosters", "message");
    expect(deleteChannel).toHaveBeenCalledWith("ticket");
    expect(removeRole).toHaveBeenCalledWith(testGuildId, "123", "clan-role", true);
    expect(grantRole).not.toHaveBeenCalled();
    expect(jest.mocked(dynamoDbClient.send).mock.calls.filter(([command]) => command instanceof DeleteCommand)).toHaveLength(2);
    expect(updateResponse).toHaveBeenCalledWith("app", "token", expect.objectContaining({
      content: expect.stringContaining("status roles were not changed"),
    }));
  });
});
