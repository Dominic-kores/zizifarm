import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  afterEach,
} from "vitest";

describe("Zizifarm API client", () => {
  let api;

  // Isolate API configuration and mocked HTTP requests.
  beforeEach(async () => {
    vi.stubEnv("VITE_API_BASE_URL", "http://localhost:5001/api");
    vi.resetModules();

    ({ api } = await import("../api.js"));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("attaches the JWT authorization header", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => [],
    });

    vi.stubGlobal("fetch", fetchMock);

    await api("/farms", { token: "test-token" });

    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:5001/api/farms",
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: "Bearer test-token",
        }),
      })
    );
  });

  it("serializes JSON request bodies", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({}),
    });

    vi.stubGlobal("fetch", fetchMock);

    await api("/farms", {
      method: "POST",
      body: { name: "Test Farm" },
    });

    expect(fetchMock).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ name: "Test Farm" }),
      })
    );
  });

  it("preserves unauthorized access errors", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({ message: "Farm access denied" }),
    }));

    await expect(api("/farms")).rejects.toMatchObject({
      status: 403,
      message: "Farm access denied",
    });
  });

  it("leaves multipart headers to the browser", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({}),
    });

    vi.stubGlobal("fetch", fetchMock);

    const formData = new FormData();

    formData.append("photo", new Blob(["test"]), "photo.jpg");

    await api("/proof", {
      method: "POST",
      body: formData,
    });

    expect(fetchMock.mock.calls[0][1].body).toBe(formData);

    expect(fetchMock.mock.calls[0][1].headers["Content-Type"])
      .toBeUndefined();
  });

  it("retrieves PDF binary responses", async () => {
    const pdf = new Blob(["%PDF-test"], { type: "application/pdf" });

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: { get: () => "application/pdf" },
      blob: async () => pdf,
    }));

    expect(await api("/reports/farm.pdf", { binary: true })).toBe(pdf);
  });

  it("rejects incorrect PDF content types", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: { get: () => "text/html" },
    }));

    await expect(api("/reports/farm.pdf", { binary: true }))
      .rejects.toThrow("The server did not return a PDF");
  });
});