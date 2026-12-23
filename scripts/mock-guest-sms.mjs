// Only preloaded by integration-test.mjs into its disposable Next process.
import {writeFileSync} from 'node:fs';
if (process.env.SEMAPHORE_API_KEY !== 'mock-only' || !process.env.MOCK_GUEST_SMS) throw Error('Test environment missing');
const original = globalThis.fetch;
globalThis.fetch = async (url, options) => {
  if (String(url) === 'https://api.semaphore.co/api/v4/otp' || url?.url === 'https://api.semaphore.co/api/v4/otp') {
    const fields = new URLSearchParams(options?.body ?? await url.text());
    if (fields.get('apikey') !== 'mock-only' || !fields.get('message')?.includes('{otp}')) return Response.json([], {status:400});
    writeFileSync(process.env.MOCK_GUEST_SMS, fields.get('code'), {mode:0o600});
    return Response.json([{message_id:1, status:'Pending'}]);
  }
  return original(url, options);
};
