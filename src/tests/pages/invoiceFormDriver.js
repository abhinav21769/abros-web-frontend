import { expect } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";

// How the invoice tests find and fill the form, so that they can say what a bill
// should contain without knowing how the page is laid out.

const TITLES = { sale: "New sale", purchase: "New purchase", edit: /^Edit / };

export const lines = () => screen.getAllByRole("group", { name: /^Line \d+$/ });
export const ready = (kind) => screen.findByRole("heading", { level: 1, name: TITLES[kind] });
export const header = (name) => document.querySelector(`.bill-page [name="${name}"]`);
export const field = (index, name) => lines()[index].querySelector(`[name="${name}"]`);
export const medicine = (index) => within(lines()[index]).getByRole("combobox", { name: "Medicine" });
export const customer = () => screen.getByRole("combobox", { name: "Customer" });

export const pickCustomer = (user, text) => user.type(customer(), `${text}{Enter}`);
export const pickMedicine = (user, index, text) => user.type(medicine(index), `${text}{Enter}`);
export const fill = async (user, index, name, value) => {
  await user.clear(field(index, name));
  await user.type(field(index, name), value);
};
export const choose = (user, index, name, value) => user.selectOptions(field(index, name), value);
export const payBy = (user, type) =>
  user.click(screen.getByRole("radio", { name: type === "cash" ? "Cash" : "Credit" }));
export const save = async (user) => {
  await user.click(screen.getByRole("button", { name: /^(Create|Update) invoice/ }));
  await waitFor(() => expect(screen.queryByText("Saving...")).toBeNull());
};
