import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CustomerPicker } from '../../components/invoice/InvoiceEditor';

const customers = [
  { _id: 'c1', name: 'ARNAV', contact: '8294786523', gstin: '06AHTPG8438L1ZL' },
  { _id: 'c2', name: 'ARNAV MEDICOS', contact: '9000000000' },
  { _id: 'c3', name: 'BHARAT PHARMA', contact: '9111111111' },
];

const openDropdown = async (user, onSelect = vi.fn()) => {
  render(<CustomerPicker customers={customers} value="" onSelect={onSelect} />);
  const input = screen.getByRole('combobox', { name: 'Customer' });
  await user.click(input);
  return { onSelect, input };
};

describe('CustomerPicker keyboard selection', () => {
  it('highlights the first match while typing', async () => {
    const user = userEvent.setup();
    const { input } = await openDropdown(user);

    await user.type(input, 'arnav');

    const options = screen.getAllByRole('option', { name: /ARNAV/ });
    expect(options[0]).toHaveAttribute('aria-selected', 'true');
    expect(options[1]).toHaveAttribute('aria-selected', 'false');
  });

  it('picks the highlighted match on Enter', async () => {
    const user = userEvent.setup();
    const { onSelect, input } = await openDropdown(user);

    await user.type(input, 'arnav{Enter}');

    expect(onSelect).toHaveBeenCalledWith('c1');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('moves the highlight with the arrow keys', async () => {
    const user = userEvent.setup();
    const { onSelect, input } = await openDropdown(user);

    await user.type(input, 'arnav{ArrowDown}{Enter}');

    expect(onSelect).toHaveBeenCalledWith('c2');
  });

  it('wraps from the first match to the last on ArrowUp', async () => {
    const user = userEvent.setup();
    const { onSelect, input } = await openDropdown(user);

    await user.type(input, 'arnav{ArrowUp}{Enter}');

    expect(onSelect).toHaveBeenCalledWith('c2');
  });

  it('re-highlights the top row when the search changes', async () => {
    const user = userEvent.setup();
    const { onSelect, input } = await openDropdown(user);

    // Move off the first row, then narrow the list to a different customer.
    await user.type(input, 'arnav{ArrowDown}');
    await user.clear(input);
    await user.type(input, 'bharat{Enter}');

    expect(onSelect).toHaveBeenCalledWith('c3');
  });

  it('does nothing on Enter when nothing matches', async () => {
    const user = userEvent.setup();
    const { onSelect, input } = await openDropdown(user);

    await user.type(input, 'zzzz{Enter}');

    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.getByText(/No customer found/i)).toBeInTheDocument();
  });

  it('closes on Escape without selecting', async () => {
    const user = userEvent.setup();
    const { onSelect, input } = await openDropdown(user);

    await user.type(input, 'arnav{Escape}');

    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.queryByRole('listbox')).toBeNull();
  });
});
