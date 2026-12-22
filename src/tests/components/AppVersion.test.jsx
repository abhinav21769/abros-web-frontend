import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import AppVersion from '../../components/AppVersion';
import { systemApi } from '../../api/client';
import { version } from '../../../package.json';

vi.mock('../../api/client', () => ({ systemApi: { version: vi.fn() } }));

describe('AppVersion', () => {
  it('shows the app and API versions', async () => {
    systemApi.version.mockResolvedValue({ data: { version: '1.2.3', commit: 'abc1234' } });
    render(<AppVersion />);
    expect(screen.getByText(new RegExp(`^App v${version} \\(\\w+\\)$`))).toBeInTheDocument();
    expect(await screen.findByText('API v1.2.3 (abc1234)')).toBeInTheDocument();
  });

  it('still shows the app version when the API cannot answer', async () => {
    systemApi.version.mockRejectedValue(new Error('down'));
    render(<AppVersion />);
    expect(screen.getByText(/^App v/)).toBeInTheDocument();
    expect(screen.queryByText(/^API/)).not.toBeInTheDocument();
  });
});
