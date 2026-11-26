export function requestOrigin(request: Request): string {
  const url = new URL(request.url);
  return `${url.protocol}//${url.host}`;
}

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function jsonError(message: string, status = 400): Response {
  return Response.json({ error: message }, { status });
}

export async function handle(run: () => Promise<Response>): Promise<Response> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof HttpError) return jsonError(error.message, error.status);
    if (error instanceof Error && /stl|3mf|triangle|filament|quote|sandbox|stripe|paypal/i.test(error.message)) {
      return jsonError(error.message, 400);
    }
    console.error(error);
    return jsonError("Something went wrong on the shop server.", 500);
  }
}
