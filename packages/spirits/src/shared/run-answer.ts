/**
 * The final answer of a run, read out of the messages `agent_end` carries.
 *
 * Two layers need exactly this and neither may reach into the other: `verify/register.ts` files a
 * verification's body by it, and the review page is made from it. Those are sibling layers, so while the
 * reading lived in one of them the other wrote its own loop and the two could drift apart on the question
 * of which message a run ends with (design Decision 7 of the review HTML change).
 *
 * Deliberately not the longest text of the run and not the run's texts joined (verify design Decision 3):
 * a progress report in the middle of a run is not the report, and joining puts one inside the other. When
 * that last message carries no text, nothing is returned: an earlier message is not reached, so a run that
 * ends on a tool call hands over nothing.
 */

import type { AgentMessage, AssistantMessage } from "../types/host.ts";

/** The last assistant message of a run's messages, or undefined when it holds none. */
export function lastAssistantMessage(messages: readonly AgentMessage[]): AssistantMessage | undefined {
	for (let index = messages.length - 1; index >= 0; index -= 1) {
		const message = messages[index];
		if (message?.role === "assistant") return message;
	}
	return undefined;
}

/** The text blocks of {@link lastAssistantMessage}, or undefined when there is nothing to show. */
export function lastAssistantText(messages: readonly AgentMessage[]): string | undefined {
	const message = lastAssistantMessage(messages);
	if (message?.role !== "assistant") return undefined;
	const text = message.content
		.filter((part) => part.type === "text")
		.map((part) => part.text)
		.join("");
	return text.trim() === "" ? undefined : text;
}
