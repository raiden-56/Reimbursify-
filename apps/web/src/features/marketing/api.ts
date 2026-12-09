import { api } from '@/services/api';

export interface ContactRequest {
  name: string;
  email: string;
  company?: string;
  teamSize?: '1-10' | '11-50' | '51-200' | '201-1000' | '1000+';
  topic: 'DEMO' | 'PRICING' | 'SUPPORT' | 'PARTNERSHIP' | 'OTHER';
  message: string;
}

export const marketingApi = api.injectEndpoints({
  endpoints: (b) => ({
    sendContact: b.mutation<{ ok: true }, ContactRequest>({ query: (body) => ({ url: '/public/contact', method: 'POST', body }) }),
  }),
});

export const { useSendContactMutation } = marketingApi;
