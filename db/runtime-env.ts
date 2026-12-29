import { AsyncLocalStorage } from "node:async_hooks";

export type R2BucketBinding = {
  list?(options?: { cursor?: string; limit?: number }): Promise<{
    objects: { key: string }[]; truncated: boolean; cursor?: string;
  }>;
  put(
    key: string,
    value: ReadableStream | ArrayBuffer | Blob,
    options?: {
      httpMetadata?: { contentType?: string; cacheControl?: string };
      customMetadata?: Record<string, string>;
    },
  ): Promise<unknown>;
  get(key: string): Promise<{
    body: ReadableStream;
    httpMetadata?: { contentType?: string };
  } | null>;
  delete(key: string): Promise<unknown>;
};

type RuntimeBindings = {
  requestUrl?: string;
  requestMethod?: string;
  visitorExpectedRevision?: number;
  visitorDrive?: import('../app/lib/visitor-drive-runtime').VisitorDriveRuntime;
  routedDB?: D1Database;
  DB?: D1Database;
  BUCKET?: R2BucketBinding;
  AUTH_SECRET?: string;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GOOGLE_CREDENTIALS_SECRET?: string;
  MERCADO_PAGO_ACCESS_TOKEN?: string;
  MERCADO_PAGO_WEBHOOK_SECRET?: string;
  SYSTEM_OWNER_EMAIL?: string;
  SYSTEM_OWNER_LOCKED_BEFORE?: string;
  EMAIL_PROVIDER?: string;
  EMAIL_API_KEY?: string;
  EMAIL_FROM?: string;
  EMAIL_FROM_NAME?: string;
  VINKULO_PUBLIC_ORIGIN?: string;
  executionContext?: {
    waitUntil(promise: Promise<unknown>): void;
  };
};

const runtime = new AsyncLocalStorage<RuntimeBindings>();

export function runWithRuntimeEnv<T>(bindings: RuntimeBindings, callback: () => T): T {
  return runtime.run(bindings, callback);
}

export function getRuntimeEnv(): RuntimeBindings {
  return runtime.getStore() ?? {};
}
