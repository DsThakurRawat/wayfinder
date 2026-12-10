/* eslint-disable no-restricted-syntax */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockEnv = vi.hoisted(() => ({
	PRIVATE_SIDECAR_API_BASE_URL: ''
}));

vi.mock('$env/dynamic/private', () => ({
	get env() {
		return mockEnv;
	}
}));

vi.mock('$lib/urls', () => ({
	buildURL: vi.fn((...args) => `${args[0]}/${args[1]}`)
}));

import { buildURL } from '$lib/urls';
import { POST } from '../../routes/api/oba/surveys/update-survey/[id]/+server.js';

const SIDECAR_BASE = 'http://sidecar.test/api/v1';

function makeRequest(id) {
	return new Request(`http://localhost/api/oba/surveys/update-survey/${encodeURIComponent(id)}`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ answers: [] })
	});
}

describe('POST /api/oba/surveys/update-survey/[id]', () => {
	beforeEach(() => {
		mockEnv.PRIVATE_SIDECAR_API_BASE_URL = '';
		vi.restoreAllMocks();
		vi.mocked(buildURL).mockImplementation((...args) => `${args[0]}/${args[1]}`);
		global.fetch = vi.fn();
	});

	it('returns 503 when PRIVATE_SIDECAR_API_BASE_URL is not set', async () => {
		mockEnv.PRIVATE_SIDECAR_API_BASE_URL = '';

		const response = await POST({ request: makeRequest('42'), params: { id: '42' } });
		const data = await response.json();

		expect(response.status).toBe(503);
		expect(data).toEqual({ error: 'Survey service not configured' });
	});

	it('returns 503 when PRIVATE_SIDECAR_API_BASE_URL is undefined', async () => {
		mockEnv.PRIVATE_SIDECAR_API_BASE_URL = undefined;

		const response = await POST({ request: makeRequest('42'), params: { id: '42' } });
		const data = await response.json();

		expect(response.status).toBe(503);
		expect(data).toEqual({ error: 'Survey service not configured' });
	});

	it('posts a valid id to the survey_responses endpoint and returns the Sidecar body', async () => {
		mockEnv.PRIVATE_SIDECAR_API_BASE_URL = SIDECAR_BASE;
		const payload = { survey_response: { id: 42, responses: '[]' } };
		global.fetch = vi.fn().mockResolvedValue({
			ok: true,
			json: () => Promise.resolve(payload)
		});

		const response = await POST({ request: makeRequest('42'), params: { id: '42' } });

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual(payload);
		expect(buildURL).toHaveBeenCalledWith(SIDECAR_BASE, '/survey_responses/42');
		expect(global.fetch).toHaveBeenCalledTimes(1);
		expect(global.fetch).toHaveBeenCalledWith(
			expect.stringContaining('/survey_responses/42'),
			expect.objectContaining({ method: 'POST' })
		);
	});

	it('accepts UUID-style ids unchanged', async () => {
		mockEnv.PRIVATE_SIDECAR_API_BASE_URL = SIDECAR_BASE;
		global.fetch = vi.fn().mockResolvedValue({
			ok: true,
			json: () =>
				Promise.resolve({ survey_response: { id: 'a1b2c3d4-0000-4000-8000-000000000000' } })
		});

		const id = 'a1b2c3d4-0000-4000-8000-000000000000';
		const response = await POST({ request: makeRequest(id), params: { id } });

		expect(response.status).toBe(200);
		expect(buildURL).toHaveBeenCalledWith(SIDECAR_BASE, `/survey_responses/${id}`);
	});

	// The id reaches the Sidecar path, so a value carrying a separator would move
	// the request to another endpoint once fetch() normalises it. None of these
	// may reach buildURL or fetch at all.
	it.each([
		'../admin/probe',
		'..%2Fadmin%2Fprobe',
		'%2e%2e%2Fadmin%2Fprobe',
		'..%2F..%2Fadmin%2Fv1%2Fregions%2F1%2Fsurveys',
		'42/../admin',
		'42/..',
		'..',
		'.',
		'42?x=1',
		'42#frag',
		'42%00',
		''
	])('rejects %j with a 400 before any Sidecar request', async (id) => {
		mockEnv.PRIVATE_SIDECAR_API_BASE_URL = SIDECAR_BASE;
		global.fetch = vi.fn();

		const response = await POST({ request: makeRequest(id), params: { id } });
		const data = await response.json();

		expect(response.status).toBe(400);
		expect(data).toEqual({ error: 'Invalid survey response id' });
		// Ordering, not just the status: nothing was built and nothing was sent.
		expect(buildURL).not.toHaveBeenCalled();
		expect(global.fetch).not.toHaveBeenCalled();
	});
});
