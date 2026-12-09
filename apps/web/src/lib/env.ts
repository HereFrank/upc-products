const DEFAULT_API_URL = "http://localhost:3000";

/**
 * Returns the backend API base URL for server-side BFF requests.
 */
export function getApiUrl(): string {
  const configuredUrl = process.env.API_URL?.trim();

  if (!configuredUrl) {
    return DEFAULT_API_URL;
  }

  return configuredUrl.replace(/\/+$/, "");
}
