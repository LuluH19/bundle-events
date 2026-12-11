import { captureEvent } from "@/src/lib/consent";
import { feedbackConfig } from "@/src/config/feedback";

export type QuizSource = "floating_button" | "end_popup";

export function quizSeen(): boolean {
  try {
    return localStorage.getItem(feedbackConfig.answeredKey) === "1";
  } catch {
    return false;
  }
}

export function markQuizSeen() {
  try {
    localStorage.setItem(feedbackConfig.answeredKey, "1");
  } catch {
    return;
  }
}

export function trackQuizOpened(source: QuizSource) {
  captureEvent("feedback_quiz_opened", { source });
  markQuizSeen();
}
