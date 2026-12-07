const BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || ""
).replace(/\/$/, "");

// Preserve HTTP status codes for centralized error handling.
export class ApiError extends Error {
  constructor(message, status, details = []) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    // Validation issues, e.g. one entry per rejected row of a bulk upload.
    this.details = details;
  }
}

// Centralized HTTP client for JSON requests, uploads and downloads.
export async function api(
  endpoint,
  {
    method = "GET",
    token,
    body,
    signal,
    binary = false,
  } = {}
) {
  if (!BASE_URL) {
    throw new Error("Backend URL is not configured");
  }

  const headers = {
    Accept: binary ? "application/pdf" : "application/json",
  };

  // Attach authentication and determine the request format.
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const multipart = body instanceof FormData;

  if (body !== undefined && !multipart) {
    headers["Content-Type"] = "application/json";
  }

  const response = await fetch(`${BASE_URL}${endpoint}`, {
    method,
    headers,
    signal,
    body:
      body === undefined
        ? undefined
        : multipart
          ? body
          : JSON.stringify(body),
  });

  // Handle HTTP errors and backend validation messages.
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    const detail = error?.details?.[0]?.message;

    throw new ApiError(
      detail
        ? `${error.message}: ${detail}`
        : error?.message || `Request failed (${response.status})`,
      response.status,
      Array.isArray(error?.details) ? error.details : []
    );
  }

  // PDF responses must be handled as binary data.
  if (binary) {
    const contentType = response.headers.get("content-type") || "";

    if (!contentType.includes("application/pdf")) {
      throw new Error("The server did not return a PDF");
    }

    return response.blob();
  }

  if (response.status === 204) return null;

  return response.json();
}