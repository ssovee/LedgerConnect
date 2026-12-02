import { apiClient, setBusinessToken } from './client';
import type { AuthenticatorSetup, BusinessAuthResponse } from './types';

const CLIENT_APP = 'ledgerconnect';

export async function setupAuthenticator(mobile: string) {
  const { data } = await apiClient.post<AuthenticatorSetup>('/business/auth/totp/setup', {
    mobile,
    client_app: CLIENT_APP,
  });
  return data;
}

export async function verifyAuthenticator(mobile: string, code: string) {
  const { data } = await apiClient.post<BusinessAuthResponse>('/business/auth/verify', {
    mobile,
    client_app: CLIENT_APP,
    code,
  });
  setBusinessToken(data.token);
  return data;
}
