export type SSEMessage = {
  event: string;
  data: string;
};

export class SSEParser {
  private buffer = "";
  private dataBuffer = "";
  private eventType = "";

  feed(chunk: string): SSEMessage[] {
    this.buffer += chunk;

    const messages: SSEMessage[] = [];
    let lineStart = 0;

    for (let i = 0; i < this.buffer.length; i += 1) {
      const character = this.buffer[i];

      if (character === "\r") {
        // Wait for the next chunk if CR might be followed by LF.
        if (i + 1 === this.buffer.length) {
          break;
        }

        const line = this.buffer.slice(lineStart, i);

        // Treat CRLF as one line ending.
        if (this.buffer[i + 1] === "\n") {
          i += 1;
        }

        this.processLine(line, messages);
        lineStart = i + 1;
      } else if (character === "\n") {
        const line = this.buffer.slice(lineStart, i);

        this.processLine(line, messages);
        lineStart = i + 1;
      }
    }

    // Keep only text that hasn't formed a complete line.
    this.buffer = this.buffer.slice(lineStart);

    return messages;
  }

  finish(): void {
    // SSE discards an unfinished event at end-of-stream.
    this.buffer = "";
    this.dataBuffer = "";
    this.eventType = "";
  }

  private processLine(line: string, messages: SSEMessage[]): void {
    // An empty line terminates the current event.
    if (line === "") {
      this.dispatch(messages);
      return;
    }

    // Comment lines are ignored.
    if (line.startsWith(":")) {
      return;
    }

    const colonIndex = line.indexOf(":");

    const field = colonIndex === -1 ? line : line.slice(0, colonIndex);

    let value = colonIndex === -1 ? "" : line.slice(colonIndex + 1);

    // Remove exactly one leading space after the colon.
    if (value.startsWith(" ")) {
      value = value.slice(1);
    }

    switch (field) {
      case "data":
        this.dataBuffer += `${value}\n`;
        break;

      case "event":
        this.eventType = value;
        break;

      // id, retry and unknown fields are intentionally ignored.
      default:
        break;
    }
  }

  private dispatch(messages: SSEMessage[]): void {
    if (this.dataBuffer.length > 0) {
      messages.push({
        event: this.eventType || "message",
        data: this.dataBuffer.slice(0, -1),
      });
    }

    // Reset event-specific state, whether dispatched or not.
    this.dataBuffer = "";
    this.eventType = "";
  }
}
