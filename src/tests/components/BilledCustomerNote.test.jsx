import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import BilledCustomerNote from '../../components/BilledCustomerNote';

const billed = { _id: 'c1', name: 'ARNAV', address: 'Delhi', dlNo: 'DL-OLD' };

describe('BilledCustomerNote', () => {
  it('stays hidden when the bill matches the customer', () => {
    const { container } = render(
      <BilledCustomerNote billed={billed} current={{ ...billed, contact: '' }} />
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the change and lets the user opt in', async () => {
    const onRefreshChange = vi.fn();
    render(
      <BilledCustomerNote
        billed={billed}
        current={{ ...billed, dlNo: 'DL-NEW' }}
        refresh={false}
        onRefreshChange={onRefreshChange}
      />
    );
    expect(screen.getByText('DL-OLD')).toBeInTheDocument();
    expect(screen.getByText('DL-NEW')).toBeInTheDocument();

    await userEvent.click(
      screen.getByRole('button', { name: 'Update customer details on this bill' })
    );
    expect(onRefreshChange).toHaveBeenCalledWith(true);
  });
});
