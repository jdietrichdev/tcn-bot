import { APIMessageComponentInteraction, ComponentType, PermissionFlagsBits } from "discord-api-types/v10";
import { handleCwlSignupDashboard } from "../../src/component-handlers/cwlSignupDashboard";
import { getGuildRoleContext, getServerUser, grantRole, removeRole, updateResponse } from "../../src/adapters/discord-adapter";
import { getCwlSignupById, listCwlSignups, saveCwlSignup } from "../../src/util/cwlSignupStore";
import { CwlSignupRecord } from "../../src/util/cwlSignup";

jest.mock("../../src/adapters/discord-adapter", () => ({
  getGuildRoleContext: jest.fn(), getServerUser: jest.fn(), grantRole: jest.fn(),
  removeRole: jest.fn(), updateResponse: jest.fn(), updateMessage: jest.fn(),
}));
jest.mock("../../src/util/cwlSignupStore", () => ({
  getCwlSignupById: jest.fn(), listCwlSignups: jest.fn(), saveCwlSignup: jest.fn(),
}));
jest.mock("../../src/util/serverConfig", () => ({
  getConfig: jest.fn(() => ({ ADMIN_ROLE: "admin-role" })),
  getCwlClanRoleId: jest.fn((_config, clan) => clan.roleId),
}));

const roleId = "123456789012345678";
const actorRoleId = "123456789012345679";
const signup = (): CwlSignupRecord => ({
  pk: "guild", sk: "signup#current", signupName: "CWL", status: "open",
  clans: [
    { name: "One", tag: "CLAN1", league: "Master League I", link: "", accounts: [
      { userId: "user1", playerTag: "#P1" }, { userId: "user1", playerTag: "#P2" },
      { userId: "user2", playerTag: "#P3" },
    ], bulkRoleIds: [roleId] },
    { name: "Two", tag: "CLAN2", league: "Master League I", link: "", roleId,
      accounts: [{ userId: "user2", playerTag: "#P4" }] },
  ],
});
const interaction = (action: string, permissions = PermissionFlagsBits.ManageRoles) => ({
  application_id: "app", token: "token", guild_id: "guild",
  member: { user: { id: "actor" }, roles: ["admin-role", actorRoleId], permissions: permissions.toString() },
  data: { custom_id: `cwl_dashboard_${action}:current:CLAN1`, component_type: ComponentType.Button },
}) as unknown as APIMessageComponentInteraction;

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(getCwlSignupById).mockResolvedValue(signup());
  jest.mocked(getGuildRoleContext).mockResolvedValue({
    ownerId: "owner",
    roles: [
      { id: roleId, position: 1, managed: false },
      { id: actorRoleId, position: 2, managed: false },
    ] as never,
  });
  jest.mocked(getServerUser).mockResolvedValue({ roles: [], user: { id: "user1" } } as never);
});

test("requires role-management permission before opening the role picker", async () => {
  const log = jest.spyOn(console, "error").mockImplementation(() => undefined);
  await handleCwlSignupDashboard(interaction("role_add", 0n));
  expect(updateResponse).toHaveBeenCalledWith("app", "token", {
    content: expect.stringContaining("Manage Roles"),
  });
  log.mockRestore();
});

test("opens a role selector and requests confirmation before changes", async () => {
  await handleCwlSignupDashboard(interaction("role_add"));
  const picker = jest.mocked(updateResponse).mock.calls[0][2];
  expect(JSON.stringify(picker.components)).toContain("cwl_dashboard_role_select_add:current:CLAN1");
  expect(grantRole).not.toHaveBeenCalled();
  const selection = interaction("role_select_add");
  selection.data = {
    custom_id: "cwl_dashboard_role_select_add:current:CLAN1",
    component_type: ComponentType.RoleSelect,
    values: [roleId],
    resolved: { roles: {} },
  };
  await handleCwlSignupDashboard(selection);
  const confirmation = jest.mocked(updateResponse).mock.calls[1][2];
  expect(JSON.stringify(confirmation.components)).toContain(`cwl_dashboard_role_confirm_add:current:CLAN1:${roleId}`);
  expect(grantRole).not.toHaveBeenCalled();
});

test("deduplicates users and preserves a role needed by another roster", async () => {
  const current = signup();
  jest.mocked(getCwlSignupById).mockResolvedValue(current);
  jest.mocked(listCwlSignups).mockResolvedValue([current]);
  const command = interaction("role_confirm_remove");
  command.data.custom_id += `:${roleId}`;
  await handleCwlSignupDashboard(command);
  expect(removeRole).toHaveBeenCalledTimes(1);
  expect(removeRole).toHaveBeenCalledWith("guild", "user1", roleId, true);
  expect(updateResponse).toHaveBeenCalledWith("app", "token", expect.objectContaining({
    content: expect.stringContaining("Kept for 1 member(s)"),
  }));
  expect(current.clans[0].bulkRoleIds).toEqual([]);
});

test("records an added role and reports individual failures", async () => {
  const current = signup();
  current.clans[0].bulkRoleIds = [];
  jest.mocked(getCwlSignupById).mockResolvedValue(current);
  jest.mocked(grantRole).mockRejectedValueOnce(new Error("Missing access"));
  const log = jest.spyOn(console, "error").mockImplementation(() => undefined);
  const command = interaction("role_confirm_add");
  command.data.custom_id += `:${roleId}`;
  await handleCwlSignupDashboard(command);
  expect(saveCwlSignup).toHaveBeenCalled();
  expect(current.clans[0].bulkRoleIds).toEqual([roleId]);
  expect(grantRole).toHaveBeenCalledTimes(2);
  expect(updateResponse).toHaveBeenCalledWith("app", "token", expect.objectContaining({
    content: expect.stringContaining("Failed for 1: `user1`"),
  }));
  log.mockRestore();
});

test("refuses roles above the operator", async () => {
  jest.mocked(getGuildRoleContext).mockResolvedValue({
    ownerId: "owner",
    roles: [{ id: roleId, position: 3, managed: false }, { id: actorRoleId, position: 2, managed: false }] as never,
  });
  const log = jest.spyOn(console, "error").mockImplementation(() => undefined);
  const command = interaction("role_confirm_add");
  command.data.custom_id += `:${roleId}`;
  await handleCwlSignupDashboard(command);
  expect(grantRole).not.toHaveBeenCalled();
  expect(updateResponse).toHaveBeenCalledWith("app", "token", { content: expect.stringContaining("below your highest role") });
  log.mockRestore();
});

test("does not change roles for members above the operator", async () => {
  const higherRoleId = "123456789012345680";
  jest.mocked(getGuildRoleContext).mockResolvedValue({
    ownerId: "owner",
    roles: [
      { id: roleId, position: 1, managed: false },
      { id: actorRoleId, position: 2, managed: false },
      { id: higherRoleId, position: 3, managed: false },
    ] as never,
  });
  jest.mocked(getServerUser)
    .mockResolvedValueOnce({ roles: [higherRoleId], user: { id: "user1" } } as never)
    .mockResolvedValueOnce({ roles: [], user: { id: "user2" } } as never);
  const log = jest.spyOn(console, "error").mockImplementation(() => undefined);
  const command = interaction("role_confirm_add");
  command.data.custom_id += `:${roleId}`;
  await handleCwlSignupDashboard(command);
  expect(grantRole).toHaveBeenCalledTimes(1);
  expect(grantRole).toHaveBeenCalledWith("guild", "user2", roleId, true);
  expect(updateResponse).toHaveBeenCalledWith("app", "token", expect.objectContaining({
    content: expect.stringContaining("Failed for 1: `user1`"),
  }));
  log.mockRestore();
});
