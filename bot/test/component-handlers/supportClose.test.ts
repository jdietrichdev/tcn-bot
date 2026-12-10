import { APIMessageComponentInteraction } from "discord-api-types/v10";
import { closeTicket } from "../../src/component-handlers/closeTicket";
import { deleteTicketChannel } from "../../src/util/ticketDeletion";
import { getConfig } from "../../src/util/serverConfig";

jest.mock("../../src/adapters/discord-adapter", () => ({
  deleteResponse: jest.fn(), moveChannel: jest.fn(), sendMessage: jest.fn(),
  updateChannelPermissions: jest.fn(), updateMessage: jest.fn(), updateResponse: jest.fn(),
}));
jest.mock("../../src/util/ticketDeletion", () => ({
  deleteTicketChannel: jest.fn(), ensureArchiveCapacity: jest.fn(),
}));
jest.mock("../../src/component-handlers/utils", () => ({
  determineRolesButton: jest.fn(), isActorAdmin: jest.fn(), isActorRecruiter: jest.fn(),
}));

test("co-leaders can close support tickets to the configured transcript channel", async () => {
  const config = getConfig("1310007885656363068");
  const interaction = {
    guild_id: "1310007885656363068", application_id: "app", token: "token",
    member: { user: { id: "staff", username: "Staff" }, roles: [config.CO_LEAD_ROLE], permissions: "0" },
    channel: { id: "ticket", topic: "Support ticket for #ABC:123" },
    message: { channel_id: "ticket" },
  } as unknown as APIMessageComponentInteraction;
  await closeTicket(interaction, config);
  expect(deleteTicketChannel).toHaveBeenCalledWith(expect.objectContaining({
    channelId: "ticket", transcriptChannelId: config.SUPPORT_ARCHIVE_CHANNEL,
    deletionReason: "Support ticket closed.",
  }));
});
