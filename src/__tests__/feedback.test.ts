import { describe, expect, it } from "vitest";
import { feedbackConfig } from "@/src/config/feedback";

describe("feedbackConfig", () => {
  it("sends users to the public form, never to the editor", () => {
    const url = new URL(feedbackConfig.quizUrl);
    expect(url.hostname).toBe("docs.google.com");
    expect(url.pathname.endsWith("/viewform")).toBe(true);
    expect(url.pathname).not.toContain("/edit");
  });
});
