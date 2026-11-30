import { APIChatInputApplicationCommandInteraction, APIMessageComponentInteraction } from "discord-api-types/v10";
import { QueryCommand, PutCommand, GetCommand } from "@aws-sdk/lib-dynamodb";
import { handlePendingCwlCommand, handlePendingCwlPagination } from "../../src/command-handlers/pendingCwl";
import { dynamoDbClient } from "../../src/clients/dynamodb-client";
import { getServerMembers, updateResponse } from "../../src/adapters/discord-adapter";
import { getPlayer } from "../../src/adapters/coc-api-adapter";
import { getPlayerCwlHistoryStats, getPlayerCwlDefenseStats } from "../../src/adapters/clashking-adapter";
import { listCwlSignups } from "../../src/util/cwlSignupStore";

jest.mock("../../src/clients/dynamodb-client", () => ({ dynamoDbClient: { send: jest.fn() } }));
jest.mock("../../src/adapters/discord-adapter", () => ({ getServerMembers: jest.fn(), updateResponse: jest.fn() }));
jest.mock("../../src/adapters/coc-api-adapter", () => ({ getPlayer: jest.fn() }));
jest.mock("../../src/adapters/clashking-adapter", () => ({ getPlayerCwlHistoryStats: jest.fn(), getPlayerCwlDefenseStats: jest.fn() }));
jest.mock("../../src/util/cwlSignupStore", () => ({ listCwlSignups: jest.fn() }));

const interaction = {
  id: "request", guild_id: "1310007885656363068", application_id: "app", token: "token",
} as APIChatInputApplicationCommandInteraction;

describe("pending CWL command", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getServerMembers).mockResolvedValue([
      { user: { id: "pending" }, roles: ["1494010991963410502"] },
      { user: { id: "signed-user" }, roles: ["1494010991963410502"] },
      { user: { id: "other" }, roles: [] },
    ] as never);
    jest.mocked(listCwlSignups).mockResolvedValue([{
      pk: interaction.guild_id!, sk: "signup#current", signupName: "Current", status: "open",
      clans: [{ name: "Clan", tag: "CLAN", league: "Master League I", link: "", accounts: [{ userId: "signed-user", playerTag: "#SIGNED" }] }],
    }]);
    jest.mocked(dynamoDbClient.send).mockImplementation(async (command) => {
      if (command instanceof PutCommand) return {} as never;
      if (command instanceof QueryCommand && command.input.ExpressionAttributeValues?.[":prefix"] === "roster#") {
        return { Items: [{ players: [{ playerName: "Old roster", playerTag: "#OLD" }] }] } as never;
      }
      if (command instanceof QueryCommand) {
        return { Items: ["#ONE", "#TWO", "#THREE", "#FOUR", "#FIVE", "#SIGNED", "#OLD"].map((tag) => ({ tag })) } as never;
      }
      throw new Error("Unexpected query");
    });
    jest.mocked(getPlayer).mockImplementation(async (tag) => ({ name: `Player ${tag}` }));
    jest.mocked(getPlayerCwlHistoryStats).mockResolvedValue({
      season: "2026-10", league: "Champion League I", attackCount: 2, totalStars: 5, averageStars: 2.5, totalDestruction: 185,
    });
    jest.mocked(getPlayerCwlDefenseStats).mockResolvedValue({
      count: 1, totalStars: 2, averageStars: 2, totalDestruction: 75,
    });
  });

  it("shows only pending linked, unrostered accounts with CWL stats and paginates", async () => {
    await handlePendingCwlCommand(interaction);
    expect(getPlayer).toHaveBeenCalledTimes(5);
    const response = jest.mocked(updateResponse).mock.calls[0][2];
    expect(response.embeds?.[0]?.description).toContain("2 attacks • 5 stars • 2.50 avg • 185% total destruction");
    expect(response.embeds?.[0]?.description).toContain("1 attacks • 2 stars • 2.00 avg • 75% total destruction");
    expect(response.embeds?.[0]?.description).not.toContain("#SIGNED");
    expect(response.embeds?.[0]?.footer?.text).toContain("Page 1 of 2");
    const put = jest.mocked(dynamoDbClient.send).mock.calls.find(([cmd]) => cmd instanceof PutCommand)?.[0] as PutCommand;
    expect(put.input.Item?.players).toHaveLength(5);
    jest.mocked(dynamoDbClient.send).mockResolvedValueOnce({ Item: put.input.Item } as never);
    const page = await handlePendingCwlPagination({
      guild_id: interaction.guild_id, data: { custom_id: "pending_cwl:request:1" },
    } as APIMessageComponentInteraction);
    expect(JSON.stringify(page)).toContain("Page 2 of 2");
    expect(JSON.stringify(page)).toContain("#FIVE");
  });

  it("rejects expired cached pages", async () => {
    jest.mocked(dynamoDbClient.send).mockImplementationOnce(async (command) => {
      expect(command).toBeInstanceOf(GetCommand);
      return { Item: { guildId: interaction.guild_id, expiresAt: 0, players: [] } } as never;
    });
    const page = await handlePendingCwlPagination({
      guild_id: interaction.guild_id, data: { custom_id: "pending_cwl:request:1" },
    } as APIMessageComponentInteraction);
    expect(JSON.stringify(page)).toContain("expired");
  });

  it("reports history errors instead of showing an incomplete list", async () => {
    jest.mocked(getPlayerCwlHistoryStats).mockRejectedValueOnce(new Error("ClashKing unavailable"));
    await expect(handlePendingCwlCommand(interaction)).rejects.toThrow("ClashKing unavailable");
    expect(updateResponse).not.toHaveBeenCalled();
  });
});
