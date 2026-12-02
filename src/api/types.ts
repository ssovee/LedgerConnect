export type AuthenticatorSetup = {
  secret: string;
  otpauth_uri: string;
  expires_in: number;
  digits: number;
  period: number;
};

export type BusinessAuthResponse = {
  token: string;
  token_type: 'Bearer';
  expires_in: number;
  business: {
    id: string;
    mobile: string;
    created_at: string;
    updated_at: string;
  };
};
