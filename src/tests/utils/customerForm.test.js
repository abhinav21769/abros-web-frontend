import { describe, expect, it } from "vitest";
import { customerErrors, customerForm, customerFromForm } from "../../utils/customerForm";

const saved = {
  _id: "c1",
  name: "Apollo Pharmacy",
  address: "12 MG Road",
  contact: "9876543210",
  gstin: "06AAAAA0000A1Z5",
  dlNo: "20B-1, 21B-2",
};

describe("customerForm", () => {
  it("starts with one empty box for a licence", () => {
    expect(customerForm()).toEqual({ name: "", address: "", contact: "", gstin: "", dlNos: [""] });
    expect(customerForm({ name: "A", address: "B" }).dlNos).toEqual([""]);
  });

  it("sends back what it was given when nothing is changed", () => {
    const { _id, ...details } = saved;
    expect(_id).toBe("c1");
    expect(customerFromForm(customerForm(saved))).toEqual(details);
  });

  it("tidies what was typed", () => {
    expect(
      customerFromForm({
        name: " Apollo ",
        address: " 12 MG Road ",
        contact: "98765 43210",
        gstin: "06aaaaa0000a1z5 ",
        dlNos: ["20b-1", "", " 20B-1 "],
      }),
    ).toEqual({ name: "Apollo", address: "12 MG Road", contact: "9876543210", gstin: "06AAAAA0000A1Z5", dlNo: "20B-1" });
  });

  it("sends an empty licence, so that the last one can be removed", () => {
    const body = customerFromForm({ ...customerForm(saved), contact: "", gstin: "", dlNos: [""] });
    expect(body.dlNo).toBe("");
    expect(body.contact).toBeUndefined();
    expect(body.gstin).toBeUndefined();
  });
});

describe("customerErrors", () => {
  it("accepts a GSTIN in small letters and a phone number with a space", () => {
    expect(
      customerErrors({ ...customerForm(saved), contact: "98765 43210", gstin: "06aaaaa0000a1z5" }),
    ).toEqual({});
  });

  it("finds what is missing or wrong", () => {
    expect(Object.keys(customerErrors(customerForm()))).toEqual(["name", "address"]);
    expect(
      Object.keys(customerErrors({ ...customerForm(saved), contact: "12", gstin: "X", dlNos: ["1"] })),
    ).toEqual(["contact", "gstin", "dlNos"]);
  });

  it("does not pretend to remove a saved phone number or GSTIN", () => {
    const emptied = { ...customerForm(saved), contact: " ", gstin: "" };
    expect(Object.keys(customerErrors(emptied, saved))).toEqual(["contact", "gstin"]);
    expect(customerErrors(emptied, { ...saved, contact: "", gstin: undefined })).toEqual({});
  });
});
