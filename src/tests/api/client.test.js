import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  setAuthToken,
  getAuthToken,
  clearAuthToken,
  medicinesApi,
  customersApi,
  invoicesApi,
  purchasesApi,
  customerServicesApi,
} from '../../api/client';

describe('API Client', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('manages auth token in localStorage', () => {
    expect(getAuthToken()).toBeNull();
    setAuthToken('token-abc-123');
    expect(getAuthToken()).toBe('token-abc-123');
    clearAuthToken();
    expect(getAuthToken()).toBeNull();
  });

  it('attaches Authorization header to requests when token is present', async () => {
    setAuthToken('token-abc-123');

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: { items: [] } }),
    });
    global.fetch = mockFetch;

    await medicinesApi.list({ name: 'Paracetamol' });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, options] = mockFetch.mock.calls[0];
    expect(url).toContain('/api/medicines?name=Paracetamol');
    expect(options.headers.Authorization).toBe('Bearer token-abc-123');
  });

  it('reads every page of bills in an order no two bills share', async () => {
    const page = (items) => ({
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: { items, pagination: { totalPages: 2 } } }),
    });
    const fetched = vi
      .fn()
      .mockResolvedValueOnce(page([{ _id: 'b2' }]))
      .mockResolvedValueOnce(page([{ _id: 'b1' }]));
    vi.stubGlobal('fetch', fetched);

    const bills = await invoicesApi.listAll({ invoiceType: 'sale' });

    expect(bills.map((bill) => bill._id)).toEqual(['b2', 'b1']);
    const asked = fetched.mock.calls.map(([url]) => new URL(url, 'http://x').searchParams);
    expect(asked.map((query) => query.get('page'))).toEqual(['1', '2']);
    expect(asked.map((query) => query.get('sortBy'))).toEqual(['invoiceNumber', 'invoiceNumber']);
    expect(asked[0].get('invoiceType')).toBe('sale');
  });

  it('throws extracted error message on API failure', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({
        success: false,
        error: { message: 'Medicine name already exists' },
      }),
    });

    await expect(medicinesApi.create({ name: 'Duplicate' })).rejects.toThrow(
      'Medicine name already exists'
    );
  });

  it('keeps the Authorization header when a call adds its own headers', async () => {
    setAuthToken('token-abc-123');
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: { items: [] } }),
    });
    globalThis.fetch = mockFetch;

    await customerServicesApi.list('section-xyz', { search: 'gift' });

    const [url, options] = mockFetch.mock.calls[0];
    expect(url).toContain('/api/customer-services?search=gift');
    expect(options.headers.Authorization).toBe('Bearer token-abc-123');
    expect(options.headers['X-Section-Token']).toBe('section-xyz');
    expect(options.headers['Content-Type']).toBe('application/json');
  });

  it('exposes the backend error code on thrown errors', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({
        success: false,
        error: { code: 'SECTION_LOCKED', message: 'Customer Services is locked.' },
      }),
    });

    await expect(customerServicesApi.list('expired')).rejects.toMatchObject({
      message: 'Customer Services is locked.',
      code: 'SECTION_LOCKED',
      status: 403,
    });
    expect(window.location.pathname).not.toBe('/login');
  });
});
