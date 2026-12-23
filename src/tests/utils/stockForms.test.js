import { describe, expect, it } from "vitest";
import {
  batchesToSave,
  batchForm,
  batchFromForm,
  findBatch,
  medicineForm,
  medicineFromForm,
  newBatchForm,
  ptrFromMrp,
  ptrNote,
} from "../../utils/stockForms";

const batch = { batchNumber: "B-1", expiryDate: "2028-03-01T00:00:00.000Z", quantity: 40, mrp: 100, rate: 60, ptr: 76.2 };

describe("PTR", () => {
  it("is 23.8% below MRP, to the paisa", () => {
    expect(ptrFromMrp(100)).toBe(76.2);
    expect(ptrFromMrp("19.44")).toBe(14.81);
    expect(ptrFromMrp("")).toBe(0);
    expect(ptrFromMrp(-5)).toBe(0);
  });

  it("says when saving would change the one stored", () => {
    expect(ptrNote("", 60)).toBe("Enter the MRP");
    expect(ptrNote("100", 76.2)).toBe("₹76.20");
    expect(ptrNote("100", undefined)).toBe("₹76.20");
    expect(ptrNote("100", 60)).toBe("₹76.20, was ₹60.00");
  });
});

describe("batches", () => {
  it("reads and writes the same batch", () => {
    expect(batchFromForm(batchForm(batch))).toEqual(batch);
  });

  it("starts a new batch at the medicine's prices", () => {
    expect(newBatchForm({ mrp: 100, rate: 60 })).toEqual({
      batchNumber: "",
      expiryDate: "",
      quantity: "",
      mrp: "100",
      rate: "60",
    });
  });

  it("keeps the stock of a medicine saved before batches existed", () => {
    expect(batchesToSave({ batches: [batch] })).toEqual([batch]);
    expect(batchesToSave({ ...batch, batches: [] })).toEqual([batch]);
    expect(batchesToSave({ name: "NOTHING YET" })).toEqual([]);
  });

  it("finds a batch by its number, whatever the case", () => {
    expect(findBatch([{ batchNumber: "A" }, batch], " b-1")).toBe(1);
    expect(findBatch([batch], "B-2")).toBe(-1);
  });
});

describe("medicines", () => {
  it("sends a new medicine with its first batch", () => {
    const form = { ...medicineForm(), name: " PARACETAMOL ", packagingType: "10x10", ...batchForm(batch) };
    expect(medicineFromForm(form)).toEqual({
      name: "PARACETAMOL",
      packagingType: "10x10",
      manufacturer: "",
      gstRate: 5,
      hsn: "",
      description: "",
      ...batch,
    });
  });

  it("never touches the batches when only the details are edited", () => {
    const sent = medicineFromForm(medicineForm({ name: "A", packagingType: "Strip", gstRate: 0, batches: [batch] }));
    expect(sent).toEqual({
      name: "A",
      packagingType: "Strip",
      manufacturer: "",
      gstRate: 0,
      hsn: "",
      description: "",
    });
  });
});
