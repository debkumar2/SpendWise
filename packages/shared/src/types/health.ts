export type ServiceStatus = 'ok' | 'degraded';

export type RuntimeEnvironment = 'development' | 'test' | 'production';

export interface HealthCheckResponse {
  status: ServiceStatus;
  service: string;
  version: string;
  apiVersion: string;
  environment: RuntimeEnvironment;
  timestamp: string;
  uptimeSeconds: number;
}

export interface ApiErrorResponse {
  error: {
    code: string;
    message: string;
    statusCode: number;
    timestamp: string;
  };
}
