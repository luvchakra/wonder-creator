import type { Instrumentation } from "next";

/** What breaks on the server is counted and the administrators are told (docs/app-errors.md). */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const [{ setErrorSink }, { reportLogged }] = await Promise.all([import("@wonder/core"), import("./lib/app-errors/report")]);
  setErrorSink(reportLogged);
}

export const onRequestError: Instrumentation.onRequestError = async (error, _request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { reportRequestError } = await import("./lib/app-errors/report");
  await reportRequestError(error, context);
};
