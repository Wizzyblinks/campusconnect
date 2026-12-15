import { API_URL, expireSession, getTokenExpiration } from "./api.js";

const readErrorMessage = async (response) => {
  try {
    const body = await response.json();
    return body.message || "The study assistant request could not be completed.";
  } catch {
    return "The study assistant request could not be completed.";
  }
};

export const streamStudyMessage = async ({
  conversationId,
  message,
  mode,
  resourceId,
  onDelta,
  signal,
}) => {
  const token = localStorage.getItem("token");
  if (!token) throw new Error("Please log in again to use the study assistant.");
  const expiration = getTokenExpiration(token);
  if (expiration === null || expiration <= Date.now()) {
    expireSession(token);
    throw new Error("Your session has expired. Please log in again.");
  }

  let response;
  try {
    response = await fetch(
      `${API_URL.replace(/\/+$/, "")}/api/study/ai/conversations/${encodeURIComponent(conversationId)}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        },
        body: JSON.stringify({ message, mode, ...(resourceId ? { resourceId } : {}) }),
        signal,
      },
    );
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error("Could not reach the study assistant. Check your connection and try again.", { cause: error });
  }

  if (response.status === 401) {
    expireSession(token);
    throw new Error(await readErrorMessage(response));
  }
  if (!response.ok) throw new Error(await readErrorMessage(response));
  if (!response.body) throw new Error("The browser could not open the study assistant stream.");

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let completed = null;
  let streamError = "";
  const dispatch = (block) => {
    const lines = block.split(/\r?\n/);
    const event = lines.find((line) => line.startsWith("event:"))?.slice(6).trim() || "message";
    const data = lines
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trimStart())
      .join("\n");
    if (!data) return;
    let payload;
    try {
      payload = JSON.parse(data);
    } catch (error) {
      throw new Error("The study assistant sent an invalid response.", { cause: error });
    }
    if (event === "delta") onDelta?.(String(payload.text || ""));
    if (event === "done") completed = payload;
    if (event === "error") streamError = payload.message || "The study assistant could not complete this request.";
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      let boundary;
      while ((boundary = buffer.match(/\r?\n\r?\n/))) {
        const index = boundary.index;
        const block = buffer.slice(0, index);
        buffer = buffer.slice(index + boundary[0].length);
        dispatch(block);
      }
      if (done) break;
    }
    if (buffer.trim()) dispatch(buffer);
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }

  if (streamError) throw new Error(streamError);
  if (!completed) throw new Error("The study assistant connection ended before the answer was saved.");
  return completed;
};
