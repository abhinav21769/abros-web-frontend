import { describe, expect, it } from "vitest";
import { passwordChangeErrors, personErrors, personForm, personFromForm } from "../../utils/accountForm";

const change = (extra) =>
  passwordChangeErrors({ currentPassword: "old-password", newPassword: "brand-new-one", repeated: "brand-new-one", ...extra });

describe("passwordChangeErrors", () => {
  it("accepts a long new password typed twice", () => {
    expect(change()).toEqual({});
  });
  it.each([
    ["currentPassword", { currentPassword: "" }],
    ["newPassword", { newPassword: "short", repeated: "short" }],
    ["newPassword", { newPassword: "old-password", repeated: "old-password" }],
    // 30 characters, but 90 bytes: more than the server can use.
    ["newPassword", { newPassword: "अ".repeat(30), repeated: "अ".repeat(30) }],
    ["repeated", { repeated: "brand-new-two" }],
  ])("marks %s for %o", (field, extra) => {
    expect(Object.keys(change(extra))).toEqual([field]);
  });
});

describe("a person's form", () => {
  const ravi = { id: "u2", name: "Ravi", username: "ravi", role: "viewer", isActive: true };

  it("needs a password for a new person only", () => {
    expect(Object.keys(personErrors({ ...personForm(), username: "ravi" }))).toEqual(["password"]);
    expect(personErrors(personForm(ravi), ravi)).toEqual({});
    expect(Object.keys(personErrors({ ...personForm(ravi), password: "short" }, ravi))).toEqual(["password"]);
  });

  it("starts a new person as a viewer", () => {
    expect(personForm().role).toBe("viewer");
  });

  it("sends a password only when one was typed, and never a changed username", () => {
    expect(personFromForm({ ...personForm(ravi), isActive: "false" }, ravi)).toEqual({ name: "Ravi", role: "viewer", isActive: false });
  });
});
