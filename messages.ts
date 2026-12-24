// The texts people read. What the model reads is in `worker.ts`, in English only.

import { askPlugin } from "./plugin.ts";

export const messages = askPlugin.messages({
	en: {
		title: "Question",
		step: (at: number, of: number) => `Question ${at} of ${of}`,
		recommended: "Recommended",
		several: "Pick any that apply",
		yes: "Yes",
		no: "No",
		other: "Something else",
		otherField: "Your own answer",
		answer: "Your answer",
		inChat: "Reply in chat",
		back: "Back",
		next: "Next",
		send: "Send",
		sending: "Sending…",
		failed: "That didn't reach the agent. Try again.",
		asked: "Asked you",
		askedTimes: (count: number, place: "first" | "later") =>
			`${place === "first" ? "Asked" : "asked"} you${count === 1 ? "" : ` ${count} times`}`,
		asking: "Asking you",
	},
});
