import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import Invoices from '../../pages/Invoices';
import { ToastProvider } from '../../context/ToastContext';
import { invoicesApi, customersApi, medicinesApi } from '../../api/client';
import * as form from './invoiceFormDriver';

vi.mock('../../api/client', () => ({
  invoicesApi: {
    list: vi.fn(),
    listAll: vi.fn(),
    generateNumber: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    get: vi.fn(),
  },
  customersApi: { listAll: vi.fn() },
  medicinesApi: { listAll: vi.fn() },
}));

const medicines = [
  {
    _id: 'm1',
    name: 'PARACETAMOL 500',
    manufacturer: 'Cipla',
    hsn: '3004',
    quantity: 40,
    mrp: 30,
    rate: 20,
    ptr: 22,
    gstRate: 5,
    batches: [{ batchNumber: 'B-1', quantity: 40, rate: 20, mrp: 30, ptr: 22 }],
  },
  {
    _id: 'm2',
    name: 'PARACETAMOL SYRUP',
    manufacturer: 'Sun',
    hsn: '3004',
    quantity: 10,
    mrp: 60,
    rate: 45,
    ptr: 48,
    gstRate: 12,
    batches: [{ batchNumber: 'B-2', quantity: 10, rate: 45, mrp: 60, ptr: 48 }],
  },
  {
    _id: 'm3',
    name: 'AZITHROMYCIN 250',
    manufacturer: 'Alkem',
    hsn: '3005',
    quantity: 25,
    mrp: 120,
    rate: 90,
    ptr: 95,
    gstRate: 5,
    batches: [{ batchNumber: 'B-3', quantity: 25, rate: 90, mrp: 120, ptr: 95 }],
  },
];

const openInvoiceForm = async (user) => {
  render(
    <MemoryRouter initialEntries={['/invoices']}>
      <ToastProvider>
        <Invoices />
      </ToastProvider>
    </MemoryRouter>
  );

  await user.click(await screen.findByRole('button', { name: 'New sale' }));
  await form.ready('sale');
};

const lineRows = form.lines;
const medicineField = (row) => row.querySelector('[role="combobox"]');
const qtyInput = (row) => row.querySelector('[name="quantity"]');

beforeEach(() => {
  invoicesApi.list.mockResolvedValue({
    data: { items: [], pagination: { page: 1, pages: 1, total: 0 } },
  });
  invoicesApi.listAll.mockResolvedValue([]);
  invoicesApi.generateNumber.mockResolvedValue({
    data: { invoiceNumber: 'AH-2026-011' },
  });
  customersApi.listAll.mockResolvedValue([
    { _id: 'c1', name: 'ARNAV', contact: '8294786523' },
  ]);
  medicinesApi.listAll.mockResolvedValue(medicines);
});

describe('medicine picker', () => {
  it('filters and picks the top match on Enter', async () => {
    const user = userEvent.setup();
    await openInvoiceForm(user);

    await form.pickMedicine(user, 0, 'azithro');

    expect(form.medicine(0)).toHaveValue('AZITHROMYCIN 250');
  });

  it('matches on manufacturer as well as name', async () => {
    const user = userEvent.setup();
    await openInvoiceForm(user);

    await user.type(form.medicine(0), 'sun');

    const option = within(screen.getByRole('listbox')).getByRole('option');
    expect(option).toHaveTextContent('PARACETAMOL SYRUP');
    expect(option).toHaveAttribute('aria-selected', 'true');
  });

  it('moves the highlight with the arrow keys', async () => {
    const user = userEvent.setup();
    await openInvoiceForm(user);

    await user.type(form.medicine(0), 'paracetamol{ArrowDown}{Enter}');

    expect(form.medicine(0)).toHaveValue('PARACETAMOL SYRUP');
  });

  it('opens on Enter without a click, as the old picker did', async () => {
    const user = userEvent.setup();
    await openInvoiceForm(user);

    form.medicine(0).focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    await user.keyboard('azi{Enter}');

    expect(form.medicine(0)).toHaveValue('AZITHROMYCIN 250');
    expect(lineRows()).toHaveLength(1);
  });

  it('walks the line in the same order after a medicine is picked', async () => {
    const user = userEvent.setup();
    await openInvoiceForm(user);
    await form.pickMedicine(user, 0, 'azithro');

    // Quantities are typed after a known number of Tabs, so no stop may go missing.
    const stops = [];
    for (let i = 0; i < 7; i += 1) {
      await user.tab();
      stops.push(document.activeElement.name);
    }
    expect(stops).toEqual(['batchNumber', 'hsn', 'quantity', 'free', 'discount', 'gstRate', 'ptr']);

    await user.tab();
    expect(lineRows()).toHaveLength(2);
    expect(document.activeElement).toBe(form.medicine(1));
  });

  it('picks on Tab and carries on to the batch', async () => {
    const user = userEvent.setup();
    await openInvoiceForm(user);
    await user.type(form.medicine(0), 'azi');
    await user.tab();

    expect(form.medicine(0)).toHaveValue('AZITHROMYCIN 250');
    expect(document.activeElement).toBe(form.field(0, 'batchNumber'));
  });

  it('replaces the name when typing again', async () => {
    const user = userEvent.setup();
    await openInvoiceForm(user);
    await form.pickMedicine(user, 0, 'azithro');
    await user.keyboard('syrup{Enter}');

    expect(form.medicine(0)).toHaveValue('PARACETAMOL SYRUP');
  });
});

describe('opening the next line item', () => {
  const pickFirstMedicine = async (user) => {
    await form.pickMedicine(user, 0, 'azithro');
  };

  it('starts with a single empty line', async () => {
    const user = userEvent.setup();
    await openInvoiceForm(user);

    expect(lineRows()).toHaveLength(1);
  });

  it('adds a row on Enter once the line has a medicine', async () => {
    const user = userEvent.setup();
    await openInvoiceForm(user);
    await pickFirstMedicine(user);

    const qty = qtyInput(lineRows()[0]);
    await user.click(qty);
    await user.keyboard('{Enter}');

    await waitFor(() => expect(lineRows()).toHaveLength(2));
  });

  it('focuses the new row so typing continues', async () => {
    const user = userEvent.setup();
    await openInvoiceForm(user);
    await pickFirstMedicine(user);

    await user.click(qtyInput(lineRows()[0]));
    await user.keyboard('{Enter}');

    await waitFor(() =>
      expect(document.activeElement).toBe(medicineField(lineRows()[1]))
    );
  });

  it('adds a row on Tab from the last field of the line', async () => {
    const user = userEvent.setup();
    await openInvoiceForm(user);
    await pickFirstMedicine(user);

    await user.click(form.field(0, 'ptr'));
    await user.tab();

    await waitFor(() => expect(lineRows()).toHaveLength(2));
  });

  it('leaves Tab alone in the middle of the line', async () => {
    const user = userEvent.setup();
    await openInvoiceForm(user);
    await pickFirstMedicine(user);

    await user.click(qtyInput(lineRows()[0]));
    await user.tab();

    expect(lineRows()).toHaveLength(1);
  });

  it('does not add a row while the line has no medicine', async () => {
    const user = userEvent.setup();
    await openInvoiceForm(user);

    await user.click(qtyInput(lineRows()[0]));
    await user.keyboard('{Enter}');

    expect(lineRows()).toHaveLength(1);
  });

  it('only opens a row from the last line', async () => {
    const user = userEvent.setup();
    await openInvoiceForm(user);
    await pickFirstMedicine(user);

    await user.click(qtyInput(lineRows()[0]));
    await user.keyboard('{Enter}');
    await waitFor(() => expect(lineRows()).toHaveLength(2));

    // Enter on the now-middle line must not insert another.
    await user.click(qtyInput(lineRows()[0]));
    await user.keyboard('{Enter}');
    expect(lineRows()).toHaveLength(2);
  });

  it('does not submit the invoice when Enter opens a row', async () => {
    const user = userEvent.setup();
    await openInvoiceForm(user);
    await pickFirstMedicine(user);

    await user.click(qtyInput(lineRows()[0]));
    await user.keyboard('{Enter}');

    await waitFor(() => expect(lineRows()).toHaveLength(2));
    expect(invoicesApi.create).not.toHaveBeenCalled();
  });
});

describe('expired batches', () => {
  const inDays = (days) => new Date(Date.now() + days * 86400000).toISOString();

  it('starts on a batch in date and will not offer the expired one', async () => {
    medicinesApi.listAll.mockResolvedValue([
      {
        ...medicines[0],
        quantity: 70,
        batches: [
          { batchNumber: 'OLD', quantity: 50, rate: 18, mrp: 28, ptr: 19, expiryDate: inDays(-10) },
          { batchNumber: 'NEW', quantity: 20, rate: 20, mrp: 30, ptr: 22, expiryDate: inDays(200) },
        ],
      },
    ]);
    const user = userEvent.setup();
    await openInvoiceForm(user);

    await user.click(form.medicine(0));
    expect(screen.getByRole('option', { name: /PARACETAMOL/ })).toHaveTextContent('20 in stock');
    await user.type(form.medicine(0), 'paracetamol{Enter}');

    const row = lineRows()[0];
    expect(row).toHaveTextContent('20 available');

    const oldOption = screen.getByRole('option', { name: /^OLD \(Expired: / });
    const newOption = screen.getByRole('option', { name: /^NEW \(Exp: / });
    expect(oldOption).toBeDisabled();
    expect(newOption).toBeEnabled();
    expect(newOption.selected).toBe(true);
  });
});
