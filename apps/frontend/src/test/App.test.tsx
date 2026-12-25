import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import * as healthService from '../services/healthService';

describe('Krikbuzz Live Frontend Foundation', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('renders the application name and icon-only WiFi signal status without Connected text', async () => {
    vi.spyOn(healthService, 'fetchBackendHealth').mockResolvedValueOnce({ status: 'ok' });

    render(<App />);

    expect(screen.getAllByText(/Krikbuzz Live/i).length).toBeGreaterThan(0);

    await waitFor(() => {
      const wifiBtn = screen.getByTestId('network-wifi-status');
      expect(wifiBtn).toHaveAttribute('data-connection-state', 'connected');
      expect(wifiBtn).toHaveAttribute('data-signal-level', '3');
    });

    expect(screen.queryByText('Connected')).not.toBeInTheDocument();
  });

  it('displays WiFi strike disconnected icon and retry functionality when the API fails', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi
      .spyOn(healthService, 'fetchBackendHealth')
      .mockRejectedValueOnce(new Error('Network Error'))
      .mockResolvedValueOnce({ status: 'ok' });

    render(<App />);

    await waitFor(() => {
      const wifiBtn = screen.getByTestId('network-wifi-status');
      expect(wifiBtn).toHaveAttribute('data-connection-state', 'disconnected');
      expect(wifiBtn).toHaveAttribute('data-signal-level', '0');
    });

    const retryBtn = screen.getByRole('button', { name: /network disconnected.*retry/i });
    await user.click(retryBtn);

    await waitFor(() => {
      const wifiBtn = screen.getByTestId('network-wifi-status');
      expect(wifiBtn).toHaveAttribute('data-connection-state', 'connected');
    });

    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });
});
