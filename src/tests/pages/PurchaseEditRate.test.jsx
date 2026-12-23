import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import Invoices from '../../pages/Invoices';
import { ToastProvider } from '../../context/ToastContext';
import { invoicesApi, customersApi, medicinesApi } from '../../api/client';

vi.mock('../../api/client', () => ({
  invoicesApi: {
    list: vi.fn(),
    generateNumber: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    get: vi.fn(),
  },
  customersApi: { listAll: vi.fn() },
  medicinesApi: { listAll: vi.fn() },
}));

// The medicine's own rate is its first batch's. The bill bought another batch
// at another price.
const medicine = {
  _id: 'm1',
  name: 'PARACETAMOL 500',
  hsn: '3004',
  mrp: 200,
  rate: 100,
  ptr: 150,
  gstRate: 5,
  quantity: 10,
  batches: [{ batchNumber: 'B-1', quantity: 10, rate: 100, mrp: 200, ptr: 150 }],
};

const line = {
  medicine: 'm1',
  medicineName: 'PARACETAMOL 500',
  batchNumber: 'B-2',
  expiryDate: '2029-01-31T00:00:00.000Z',
  mrp: 200,
  hsn: '3004',
  gstRate: 5,
  discount: 0,
  quantity: 10,
  free: 0,
  rate: 120,
  amount: 1200,
};

const purchase = {
  _id: 'p1',
  invoiceNumber: 'PO-2026-023',
  invoiceType: 'purchase',
  supplier: 'EXAMPLE PHARMA',
  supplierAddress: '4 Sample Road',
  supplierContact: '9800000099',
  status: 'pending',
  paymentType: 'credit',
  invoiceDate: '2026-12-20T00:00:00.000Z',
  subtotal: 1200,
  total: 1260,
  items: [line],
};

const sale = {
  ...purchase,
  _id: 's1',
  invoiceNumber: 'AH-2026-010',
  invoiceType: 'sale',
  customer: { _id: 'c1', name: 'CITY CARE', contact: '9800000010' },
  items: [{ ...line, batchNumber: 'B-1', rate: 150, amount: 1500 }],
};

// A list row names the medicine by id; a bill opened by its address brings the
// whole medicine.
const withMedicine = (bill) => ({
  ...bill,
  items: bill.items.map((item) => ({ ...item, medicine })),
});

const open = (path) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <ToastProvider>
        <Routes>
          <Route path="invoices/*" element={<Invoices />} />
        </Routes>
      </ToastProvider>
    </MemoryRouter>
  );

const rateInput = () =>
  document.querySelector('.invoice-single-line-item .input-group-rate input');

beforeEach(() => {
  invoicesApi.list.mockResolvedValue({
    data: { items: [purchase], pagination: { page: 1, pages: 1, total: 1 } },
  });
  // The form asks for the next bill number even when it edits a bill.
  invoicesApi.generateNumber.mockResolvedValue({ data: { invoiceNumber: 'PO-2026-024' } });
  invoicesApi.update.mockResolvedValue({ message: 'Saved', data: purchase });
  customersApi.listAll.mockResolvedValue([sale.customer]);
  medicinesApi.listAll.mockResolvedValue([medicine]);
});

describe('editing a purchase', () => {
  it('opens from the list at the price on the bill, and saves it unchanged', async () => {
    const user = userEvent.setup();
    invoicesApi.get.mockResolvedValue({ data: withMedicine(purchase) });
    open('/invoices?type=purchase');
    await user.click(await screen.findByRole('button', { name: 'Edit' }));

    await waitFor(() => expect(rateInput()).toHaveValue(120));
    await user.click(screen.getByRole('button', { name: /Update Invoice/i }));

    await waitFor(() => expect(invoicesApi.update).toHaveBeenCalledTimes(1));
    const [id, body] = invoicesApi.update.mock.calls[0];
    expect(id).toBe('p1');
    expect(body.items[0]).toMatchObject({ batchNumber: 'B-2', quantity: 10, rate: 120 });
  });

  it('opens from its address at the price on the bill, not the medicine\'s', async () => {
    invoicesApi.get.mockResolvedValue({ data: withMedicine(purchase) });
    open('/invoices/p1/edit?type=purchase');

    await waitFor(() => expect(rateInput()).toHaveValue(120));
  });

  it('keeps the price when the medicine has since been deleted', async () => {
    invoicesApi.get.mockResolvedValue({
      data: { ...purchase, items: [{ ...line, medicine: null }] },
    });
    open('/invoices/p1/edit?type=purchase');

    await waitFor(() => expect(rateInput()).toHaveValue(120));
  });
});

describe('editing a sale', () => {
  it('still bills the PTR on the bill and shows what the medicine cost', async () => {
    invoicesApi.get.mockResolvedValue({ data: withMedicine(sale) });
    open('/invoices/s1/edit');

    await waitFor(() => {
      const values = [
        ...document.querySelectorAll('.invoice-single-line-item input'),
      ].map((input) => input.value);
      expect(values).toContain('150');
      expect(values).toContain('100');
    });
  });
});
