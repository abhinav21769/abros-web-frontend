import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Settings from "../../pages/Settings";
import { AuthProvider } from "../../context/AuthContext";
import { ToastProvider } from "../../context/ToastContext";
import { activityApi, authApi, getAuthToken, setAuthToken, usersApi } from "../../api/client";

vi.mock("../../api/client", async (original) => ({
  ...(await original()),
  authApi: { me: vi.fn(), changePassword: vi.fn() },
  usersApi: { list: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
  activityApi: { list: vi.fn(), get: vi.fn() },
}));

const asha = { id: "u1", name: "Asha", username: "asha", role: "admin", isActive: true };
const ravi = { id: "u2", name: "Ravi", username: "ravi", role: "viewer", isActive: true };

const open = async (path, me = asha) => {
  authApi.me.mockResolvedValue({ data: { user: me } });
  setAuthToken("old-token");
  render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <ToastProvider>
          <Routes>
            <Route path="settings/*" element={<Settings />} />
          </Routes>
        </ToastProvider>
      </AuthProvider>
    </MemoryRouter>,
  );
  await screen.findByRole("heading", { name: "Settings" });
  await waitFor(() => expect(authApi.me).toHaveBeenCalled());
  return userEvent.setup();
};

beforeEach(() => {
  usersApi.list.mockResolvedValue({ data: { items: [asha, ravi] } });
  usersApi.create.mockResolvedValue({ message: "User created successfully." });
  usersApi.update.mockResolvedValue({ message: "User details saved." });
  usersApi.remove.mockResolvedValue({ message: "User removed successfully." });
});

describe("Password", () => {
  const fill = async (user, current, next, again = next) => {
    await user.type(screen.getByLabelText("Current password"), current);
    await user.type(screen.getByLabelText("New password"), next);
    await user.type(screen.getByLabelText("New password again"), again);
    await user.click(screen.getByRole("button", { name: "Change password" }));
  };

  it("keeps this device signed in with the new token", async () => {
    authApi.changePassword.mockResolvedValue({ message: "Password changed.", data: { token: "new-token", user: asha } });
    const user = await open("/settings");
    await fill(user, "old-password", "brand-new-one");
    expect(authApi.changePassword).toHaveBeenCalledWith({ currentPassword: "old-password", newPassword: "brand-new-one" });
    expect(await screen.findByText("Password changed.")).toBeInTheDocument();
    expect(getAuthToken()).toBe("new-token");
    expect(screen.getByLabelText("New password")).toHaveValue("");
  });

  it("sends nothing until the form is right", async () => {
    const user = await open("/settings");
    await fill(user, "old-password", "brand-new-one", "something-else");
    expect(screen.getByText("This is not the same as the new password.")).toBeInTheDocument();
    expect(authApi.changePassword).not.toHaveBeenCalled();
  });
});

describe("A viewer", () => {
  it("only finds their password, whatever address they open", async () => {
    await open("/settings/people", ravi);
    expect(await screen.findByRole("heading", { name: "Change your password" })).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Settings" })).toBeNull();
  });
});

describe("People", () => {
  it("lists everyone, without an edit button on your own row", async () => {
    await open("/settings/people");
    expect(await screen.findByRole("button", { name: "Edit Ravi" })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("button", { name: "Edit Asha" })).toBeNull());
  });

  it("adds a viewer by default", async () => {
    const user = await open("/settings/people");
    await user.click(await screen.findByRole("button", { name: "Add person" }));
    const form = within(screen.getByRole("form", { name: "New person" }));
    await user.type(form.getByLabelText("Name"), "Meena");
    await user.type(form.getByLabelText("Username, to sign in with"), "meena");
    await user.type(form.getByLabelText("Password"), "first-password");
    await user.click(form.getByRole("button", { name: "Add person" }));
    expect(usersApi.create).toHaveBeenCalledWith({ name: "Meena", username: "meena", role: "viewer", password: "first-password" });
    await waitFor(() => expect(usersApi.list).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole("form")).toBeNull();
  });

  it("asks before removing someone", async () => {
    const user = await open("/settings/people");
    await user.click(await screen.findByRole("button", { name: "Edit Ravi" }));
    await user.click(screen.getByRole("button", { name: "Remove this person" }));
    expect(usersApi.remove).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Remove person" }));
    expect(usersApi.remove).toHaveBeenCalledWith("u2");
  });
});

describe("History", () => {
  const entries = [
    { _id: "a1", subject: "bill", action: "deleted", label: "AH-2026-02", billType: "sale", actor: { name: "Asha" }, createdAt: "2026-12-25T05:00:00Z" },
    { _id: "a2", subject: "bill", action: "updated", label: "AH-2026-01", billType: "sale", actor: { name: "Ravi" }, createdAt: "2026-12-25T04:00:00Z", changes: [{ field: "total", from: 210, to: 315 }] },
    { _id: "a3", subject: "bill", action: "created", label: "AH-2026-01", billType: "sale", actor: { name: "Telegram bot" }, createdAt: "2026-12-25T03:00:00Z" },
  ];

  beforeEach(() => {
    activityApi.list.mockResolvedValue({ data: { items: entries, pagination: { totalItems: 3, totalPages: 1 } } });
    activityApi.get.mockResolvedValue({
      data: { ...entries[0], snapshot: { invoiceDate: "2026-12-24", status: "pending", total: 210, customerDetails: { name: "City Pharmacy" }, items: [{ medicineName: "Paracetamol", quantity: 2, rate: 100, gstRate: 5, amount: 200 }] } },
    });
  });

  it("says who did what, and shows what changed", async () => {
    const user = await open("/settings/history");
    expect((await screen.findByText("Telegram bot")).parentElement).toHaveTextContent("Telegram bot made sale bill AH-2026-01");
    await user.click(screen.getByRole("button", { name: /Ravi changed sale bill/ }));
    expect(screen.getByText("₹210.00")).toBeInTheDocument();
    expect(screen.getByText("₹315.00")).toBeInTheDocument();
  });

  it("opens the copy of a deleted bill", async () => {
    const user = await open("/settings/history");
    await user.click(await screen.findByRole("button", { name: /Asha deleted sale bill AH-2026-02/ }));
    expect(activityApi.get).toHaveBeenCalledWith("a1");
    expect(await screen.findByText(/City Pharmacy/)).toBeInTheDocument();
    expect(screen.getByText("Paracetamol")).toBeInTheDocument();
  });

  it("filters and searches on the server", async () => {
    const user = await open("/settings/history");
    await user.click(await screen.findByRole("button", { name: "Bills" }));
    await user.type(screen.getByRole("searchbox"), "asha");
    await waitFor(() =>
      expect(activityApi.list).toHaveBeenLastCalledWith({ page: 1, limit: 20, subject: "bill", search: "asha" }),
    );
  });
});
