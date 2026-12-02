// @vitest-environment node

import { describe, expect, it } from "vitest";
import { SSEParser } from "./sse-parser";

describe("SSEParser", () => {
  it("parses a complete event", () => {
    const parser = new SSEParser();

    expect(parser.feed('event: step\ndata: {"id":"retrieve"}\n\n')).toEqual([
      {
        event: "step",
        data: '{"id":"retrieve"}',
      },
    ]);
  });

  it("parses several events in one chunk", () => {
    const parser = new SSEParser();

    expect(parser.feed("event: step\ndata: first\n\nevent: answer\ndata: second\n\n")).toEqual([
      { event: "step", data: "first" },
      { event: "answer", data: "second" },
    ]);
  });

  it("buffers an event split across chunks", () => {
    const parser = new SSEParser();

    expect(parser.feed("event: step\ndata: fir")).toEqual([]);

    expect(parser.feed("st\n\n")).toEqual([{ event: "step", data: "first" }]);
  });

  it("handles a CRLF pair split across chunks", () => {
    const parser = new SSEParser();

    expect(parser.feed("event: step\r")).toEqual([]);

    expect(parser.feed("\ndata: first\r\n\r")).toEqual([]);

    expect(parser.feed("\n")).toEqual([{ event: "step", data: "first" }]);
  });

  it("removes only one space after the colon", () => {
    const parser = new SSEParser();

    expect(parser.feed("data:  x\n\n")).toEqual([{ event: "message", data: " x" }]);
  });

  it('defaults the event type to "message"', () => {
    const parser = new SSEParser();

    expect(parser.feed("data: hello\n\n")).toEqual([{ event: "message", data: "hello" }]);
  });

  it("joins multiple data fields with newlines", () => {
    const parser = new SSEParser();

    expect(parser.feed("data: first\ndata: second\ndata: third\n\n")).toEqual([
      { event: "message", data: "first\nsecond\nthird" },
    ]);
  });

  it("does not dispatch an event without data fields", () => {
    const parser = new SSEParser();

    expect(parser.feed("event: step\n\n")).toEqual([]);
  });

  it("ignores comments", () => {
    const parser = new SSEParser();

    expect(parser.feed(": keep-alive\ndata: hello\n\n")).toEqual([
      { event: "message", data: "hello" },
    ]);
  });

  it("ignores unknown fields and accepts fields without a colon", () => {
    const parser = new SSEParser();

    expect(parser.feed("unknown-field\nid: 123\nretry: 5000\ndata: hello\n\n")).toEqual([
      { event: "message", data: "hello" },
    ]);
  });

  it("discards an unfinished event when the stream ends", () => {
    const parser = new SSEParser();

    expect(parser.feed("event: step\ndata: unfinished")).toEqual([]);

    parser.finish();

    expect(parser.feed("data: next\n\n")).toEqual([
      {
        event: "message",
        data: "next",
      },
    ]);
  });

  it("discards an event whose final line has no terminator", () => {
    const parser = new SSEParser();

    expect(parser.feed("data: unfinished")).toEqual([]);

    parser.finish();

    expect(parser.feed("data: next\n\n")).toEqual([
      {
        event: "message",
        data: "next",
      },
    ]);
  });

  it("produces the same result one character at a time as in one chunk", () => {
    const input =
      ": heartbeat\r\n" +
      "event: step\r\n" +
      'data: {"id":"retrieve","status":"started"}\r\n' +
      'data: {"extra":"value"}\r\n' +
      "\r\n" +
      "data: answer\r\n" +
      "\r\n";

    const wholeParser = new SSEParser();
    const wholeResult = wholeParser.feed(input);

    const characterParser = new SSEParser();
    const characterResult = [...input].flatMap((character) => characterParser.feed(character));

    expect(characterResult).toEqual(wholeResult);
    expect(characterResult).toEqual([
      {
        event: "step",
        data: '{"id":"retrieve","status":"started"}\n{"extra":"value"}',
      },
      {
        event: "message",
        data: "answer",
      },
    ]);
  });
});
