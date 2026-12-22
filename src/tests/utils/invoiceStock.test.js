import { describe, it, expect } from 'vitest';
import {
  getLineUnits,
  getAvailableStockForLine,
  getMedicineStockLabel,
  getSellableQuantity,
  isBatchExpired,
  isBatchOnInvoice,
} from '../../utils/invoiceStock';

describe('Invoice Stock Utilities', () => {
  it('getLineUnits calculates quantity plus free', () => {
    expect(getLineUnits({ quantity: 10, free: 2 })).toBe(12);
    expect(getLineUnits({ quantity: 5 })).toBe(5);
    expect(getLineUnits(null)).toBe(0);
  });

  it('getAvailableStockForLine returns available stock for medicine and batch', () => {
    const medicines = [
      {
        _id: 'med-1',
        name: 'Paracetamol',
        quantity: 50,
        batches: [
          { batchNumber: 'B1', quantity: 30 },
          { batchNumber: 'B2', quantity: 20 },
        ],
      },
    ];

    const formItems = [
      { medicine: 'med-1', batchNumber: 'B1', quantity: 10 },
      { medicine: 'med-1', batchNumber: 'B1', quantity: 5 },
    ];

    // For line 0: total B1 is 30, minus line 1 (5 units) = 25 available
    const availableForLine0 = getAvailableStockForLine({
      formItems,
      medicines,
      lineIndex: 0,
    });
    expect(availableForLine0).toBe(25);

    // For line 1: total B1 is 30, minus line 0 (10 units) = 20 available
    const availableForLine1 = getAvailableStockForLine({
      formItems,
      medicines,
      lineIndex: 1,
    });
    expect(availableForLine1).toBe(20);
  });

  it('getMedicineStockLabel formats stock label', () => {
    const medicine = { _id: 'med-1', quantity: 100 };
    const label = getMedicineStockLabel(medicine, [medicine], [], null, 'pending');
    expect(label).toBe('Stock: 100');
  });

  describe('expired batches', () => {
    const DAY = 86400000;
    const inDays = (days) => new Date(Date.now() + days * DAY).toISOString();
    const medicine = {
      _id: 'med-1',
      quantity: 50,
      batches: [
        { batchNumber: 'OLD', quantity: 30, expiryDate: inDays(-10) },
        { batchNumber: 'NEW', quantity: 20, expiryDate: inDays(200) },
      ],
    };
    const available = (line, extra = {}) =>
      getAvailableStockForLine({
        formItems: [{ medicine: 'med-1', quantity: 1, ...line }],
        medicines: [medicine],
        lineIndex: 0,
        ...extra,
      });

    it('counts a batch as sellable through its expiry day in India', () => {
      const batch = { expiryDate: '2026-12-22T00:00:00.000Z' };
      expect(isBatchExpired(batch, new Date('2026-12-22T23:59:00+05:30'))).toBe(false);
      expect(isBatchExpired(batch, new Date('2026-12-23T00:01:00+05:30'))).toBe(true);
      expect(isBatchExpired({})).toBe(false);
    });

    it('leaves expired units out of what can be sold', () => {
      expect(getSellableQuantity(medicine)).toBe(20);
      expect(getSellableQuantity({ quantity: 7 })).toBe(7);
      expect(getSellableQuantity({ quantity: 7, expiryDate: inDays(-1) })).toBe(0);
      expect(available({ batchNumber: '' })).toBe(20);
      expect(available({ batchNumber: 'OLD' })).toBe(0);
      expect(available({ batchNumber: 'NEW' })).toBe(20);
    });

    it('lets a bill being edited keep the units it already has', () => {
      const editingInvoice = {
        status: 'pending',
        items: [{ medicine: { _id: 'med-1' }, batchNumber: 'OLD', quantity: 8, free: 1 }],
      };
      expect(available({ batchNumber: 'OLD' }, { editingInvoice, formStatus: 'pending' })).toBe(9);
      expect(isBatchOnInvoice(editingInvoice, 'med-1', 'old')).toBe(true);
      expect(isBatchOnInvoice(editingInvoice, 'med-1', 'NEW')).toBe(false);
      expect(isBatchOnInvoice(null, 'med-1', 'OLD')).toBe(false);
    });
  });
});
