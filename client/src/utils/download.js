// Retrieve an authenticated PDF and initiate a browser download.
export async function downloadPdf(request, endpoint, filename) {
  const blob = await request(endpoint, { binary: true });
  const url = URL.createObjectURL(blob);

  const link = document.createElement("a");

  link.href = url;
  link.download = filename;

  document.body.appendChild(link);
  link.click();
  link.remove();

  // Release the temporary browser URL after the download starts.
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}