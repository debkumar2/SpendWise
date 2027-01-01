export interface UserDto {
  id: string;
  name: string;
  email: string;
  currency: string;
  createdAt: string;
}

export interface AuthResponse {
  user: UserDto;
  token: string;
  refreshToken?: string;
}

export interface AuthTokenPayload {
  sub: string;
  email: string;
}
