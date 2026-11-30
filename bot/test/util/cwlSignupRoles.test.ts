import { grantRole, removeRole } from "../../src/adapters/discord-adapter";
import { getConfig } from "../../src/util/serverConfig";
import { updateCwlSignupRoles } from "../../src/util/cwlSignupRoles";

jest.mock("../../src/adapters/discord-adapter", () => ({
  grantRole: jest.fn(),
  removeRole: jest.fn(),
}));

describe("CWL signup roles", () => {
  const config = getConfig("1310007885656363068");
  beforeEach(() => jest.clearAllMocks());

  it("grants ready before removing pending", async () => {
    await expect(updateCwlSignupRoles("guild", "user", config)).resolves.toBe("");
    expect(grantRole).toHaveBeenCalledWith("guild", "user", "1494011189120864316", true);
    expect(removeRole).toHaveBeenCalledWith("guild", "user", "1494010991963410502", true);
    expect(jest.mocked(grantRole).mock.invocationCallOrder[0]).toBeLessThan(
      jest.mocked(removeRole).mock.invocationCallOrder[0]
    );
  });

  it("keeps pending and warns if granting ready fails", async () => {
    jest.mocked(grantRole).mockRejectedValueOnce(new Error("Missing permissions"));
    const log = jest.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(updateCwlSignupRoles("guild", "user", config)).resolves.toContain("roster was saved");
    expect(removeRole).not.toHaveBeenCalled();
    log.mockRestore();
  });
});
